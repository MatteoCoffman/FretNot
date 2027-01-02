import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGetFirebaseAuth, mockIsFirebaseConfigured } = vi.hoisted(() => ({
  mockGetFirebaseAuth: vi.fn(),
  mockIsFirebaseConfigured: vi.fn(() => true),
}));

vi.mock('../auth/firebaseConfig', () => ({
  isFirebaseConfigured: () => mockIsFirebaseConfigured(),
  getFirebaseAuth: () => mockGetFirebaseAuth(),
  getFirebaseDb: () => null,
}));

import {
  formatAiErrorForUser,
  parseJsonResponse,
  AI_UNAVAILABLE_MESSAGE,
  GEMINI_BUSY_MESSAGE,
} from './geminiClient';
import {
  askCoach,
  buildCoachPrompt,
  buildOfflineCoachResponse,
  chordSymbolToMidiNotes,
  formatCategoryLabel,
  normalizeCoachPayload,
  OFFLINE_COACH_NOTICE,
  resolveDrillBeats,
  summarizeTelemetry,
} from './coachService';
import type {
  PracticeSessionRecord,
  QuizProgressRecord,
} from '../storage/db';

describe('geminiClient helpers', () => {
  it('parses fenced and raw JSON responses cleanly', () => {
    const fenced = '```json\n{"headline":"Great job","tips":["Keep steady"]}\n```';
    expect(parseJsonResponse<{ headline: string; tips: string[] }>(fenced)).toEqual({
      headline: 'Great job',
      tips: ['Keep steady'],
    });

    const withCommentary = 'Here is your plan: {"headline":"Plan","feedback":"Play slow"} Hope it helps!';
    expect(parseJsonResponse<{ headline: string }>(withCommentary)?.headline).toBe('Plan');
    expect(parseJsonResponse('not json at all')).toBeNull();
  });

  it('formats quota, capacity, and server errors into friendly messages', () => {
    expect(formatAiErrorForUser(503, 'Model is overloaded right now')).toBe(
      GEMINI_BUSY_MESSAGE,
    );
    expect(formatAiErrorForUser(429, 'Quota exceeded for project')).toBe(
      AI_UNAVAILABLE_MESSAGE,
    );
    expect(formatAiErrorForUser(500, 'GEMINI_API_KEY is not configured')).toContain(
      "aren't available",
    );
  });
});

describe('coachService telemetry & chord voicing', () => {
  const sampleSessions: PracticeSessionRecord[] = [
    {
      id: 1,
      tool: 'songs',
      songTitle: 'Bach Prelude in C Major',
      accuracy: 78.4,
      avgTimingDeltaMs: -24,
      weakMeasures: [12, 16, 22],
      durationSec: 120,
      createdAt: 2000,
    },
    {
      id: 2,
      tool: 'songs',
      songTitle: 'Confessin Jazz Ballad',
      accuracy: 86.2,
      avgTimingDeltaMs: -16,
      weakMeasures: [12, 8],
      durationSec: 150,
      createdAt: 1000,
    },
  ];

  const sampleQuiz: QuizProgressRecord[] = [
    {
      category: 'Inversions',
      attempts: 10,
      correct: 5,
      streak: 1,
      bestStreak: 3,
      avgResponseMs: 3200,
      mastery: 50,
      updatedAt: 2000,
    },
    {
      category: 'Triads',
      attempts: 12,
      correct: 11,
      streak: 6,
      bestStreak: 8,
      avgResponseMs: 1400,
      mastery: 92,
      updatedAt: 1800,
    },
  ];

  it('summarizes song accuracy, timing bias, weak measures, quiz mastery, and live chord', () => {
    const snapshot = summarizeTelemetry(sampleSessions, sampleQuiz, [60, 64, 67, 71]);

    expect(snapshot.avgSongAccuracy).toBe(82.3);
    expect(snapshot.avgTimingDeltaMs).toBe(-20);
    expect(snapshot.weakMeasures[0]).toBe(12);
    expect(snapshot.weakCategories).toContain('Inversions');
    expect(snapshot.strongCategories).toContain('Triads');
    expect(snapshot.totalPracticeSec).toBe(270);
    expect(snapshot.liveChordSymbol).toBe('Cmaj7');
  });

  it('converts standard and slash chord symbols into ascending MIDI voicings', () => {
    const cmaj7 = chordSymbolToMidiNotes('Cmaj7');
    expect(cmaj7.length).toBe(4);
    expect(cmaj7.every((m, idx) => idx === 0 || m > cmaj7[idx - 1])).toBe(true);
    expect(cmaj7.map((m) => m % 12)).toEqual([0, 4, 7, 11]);

    const slash = chordSymbolToMidiNotes('C/E');
    expect(slash[0] % 12).toBe(4); // E in bass
  });

  it('builds structured prompts containing telemetry details', () => {
    const snapshot = summarizeTelemetry(sampleSessions, sampleQuiz, [60, 64, 67]);
    const prompt = buildCoachPrompt('analyze', snapshot);

    expect(prompt).toContain('Bach Prelude in C Major');
    expect(prompt).toContain('rushing by 20ms');
    expect(prompt).toContain('m.12');
    expect(prompt).toContain('Inversions: 50% mastery');
    expect(prompt).toContain('"drill"');
  });

  it('normalizes valid Gemini JSON payloads and rejects malformed ones', () => {
    const valid = normalizeCoachPayload({
      headline: 'Tighten Measure 12',
      feedback: 'You rushed slightly into the modulation.',
      tips: ['Count subdivisions', 'Loop m.12'],
      drill: {
        title: 'ii-V-I Polish',
        description: 'Voice lead smoothly',
        chords: ['Dm9', 'G13', 'Cmaj9'],
        targetBpm: 84,
        mode: 'progression',
      },
    });

    expect(valid?.headline).toBe('Tighten Measure 12');
    expect(valid?.drill?.chords).toEqual(['Dm9', 'G13', 'Cmaj9']);
    expect(valid?.drill?.targetBpm).toBe(84);
    expect(normalizeCoachPayload({ headline: 'Missing feedback' })).toBeNull();
  });

  it('generates targeted offline telemetry analysis and drills when API is unavailable', () => {
    const snapshot = summarizeTelemetry(sampleSessions, sampleQuiz, [62, 65, 69, 72]);
    const response = buildOfflineCoachResponse('analyze', snapshot);

    expect(response.source).toBe('offline');
    expect(response.notice).toBe(OFFLINE_COACH_NOTICE);
    expect(response.feedback).toContain('rushing');
    expect(response.feedback).toContain('m.12');
    expect(response.feedback).toContain('Inversions');
    expect(response.drill?.chords.length).toBeGreaterThanOrEqual(3);
  });

  it('generates chord explanations dynamically from Tonal chord data', () => {
    const snapshot = summarizeTelemetry([], [], [62, 65, 69, 72]); // Dm7
    const response = buildOfflineCoachResponse('explain_chord', snapshot);

    expect(response.headline).toContain('Dm7');
    expect(response.feedback).toContain('D');
    expect(response.drill?.chords).toContain('Dm7');
  });

  it('formats Ear Training & Quizzer category slugs into clean human-readable labels', () => {
    expect(formatCategoryLabel('ear-intervals')).toBe('Ear: Intervals');
    expect(formatCategoryLabel('ear-chords')).toBe('Ear: Chords');
    expect(formatCategoryLabel('ear-inversions')).toBe('Ear: Inversions');
    expect(formatCategoryLabel('ear-progressions')).toBe('Ear: Progressions');
    expect(formatCategoryLabel('sight-reading')).toBe('Staff Sight-Reading');
    expect(formatCategoryLabel('ear-melodic-dictation')).toBe('Ear: Melodic Dictation');
  });

  it('surfaces Ear Training mastery and Daily Fluency Test weak spots in prompts and offline coaching', () => {
    const fluencySession = {
      id: 9,
      tool: 'quizzer' as const,
      mode: 'fluency',
      songTitle: 'Daily Fluency Test',
      score: 685,
      accuracy: 70,
      weakSpots: ['Ear Training', 'ear-intervals'],
      durationSec: 180,
      createdAt: 5000,
    };

    const earProgress: QuizProgressRecord[] = [
      {
        category: 'ear-intervals',
        attempts: 8,
        correct: 4,
        streak: 0,
        bestStreak: 2,
        avgResponseMs: 2800,
        mastery: 48,
        updatedAt: 5000,
      },
      {
        category: 'ear-progressions',
        attempts: 6,
        correct: 5,
        streak: 3,
        bestStreak: 4,
        avgResponseMs: 3100,
        mastery: 84,
        updatedAt: 4900,
      },
    ];

    const snapshot = summarizeTelemetry([fluencySession], earProgress, []);

    expect(snapshot.earProgress).toHaveLength(2);
    expect(snapshot.latestFluencySession?.score).toBe(685);
    expect(snapshot.fluencyWeakSpots).toContain('Ear Training');
    expect(snapshot.fluencyWeakSpots).toContain('Ear: Intervals');
    expect(snapshot.avgQuizAccuracy).toBe(70);

    const prompt = buildCoachPrompt('analyze', snapshot);
    expect(prompt).toContain('Ear: Intervals: 48% mastery');
    expect(prompt).toContain('Daily Fluency Test: score 685/1000, 70% accuracy');

    const offline = buildOfflineCoachResponse('analyze', snapshot);
    expect(offline.source).toBe('offline');
    expect(offline.feedback).toContain('685/1000');
    expect(offline.feedback).toContain('Ear: Intervals');
    expect(offline.drill?.title).toContain('Ear-to-Keyboard');
  });

  it('serves genre-authentic R&B passing chords and Gospel 7-3-6 drills instead of vintage jazz', () => {
    const empty = summarizeTelemetry([], [], []);
    const rnb = buildOfflineCoachResponse(
      'custom',
      empty,
      'How to use passing chords in r&b',
    );
    expect(rnb.headline).toContain('R&B');
    expect(rnb.drill?.chords).toEqual(['Fmaj9', 'G#dim7', 'Am9', 'Gm9', 'C13']);
    for (const sym of rnb.drill!.chords) {
      expect(chordSymbolToMidiNotes(sym).length).toBeGreaterThanOrEqual(3);
    }

    const gospel = buildOfflineCoachResponse(
      'custom',
      empty,
      'Give me a Gospel 7-3-6 turnaround in C',
    );
    expect(gospel.headline).toContain('Gospel');
    expect(gospel.drill?.chords).toContain('Bm7b5');
    expect(gospel.drill?.chords).toContain('E7#9');
    for (const sym of gospel.drill!.chords) {
      expect(chordSymbolToMidiNotes(sym).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('aligns 5-chord and 6-chord passing progressions into clean 4/4 bars (multiple of 4 beats)', () => {
    // User's exact R&B secondary dominant passing progression: E7 -> Am9
    const rnbBeats = resolveDrillBeats(['Dm9', 'G13', 'Cmaj9', 'E7', 'Am9']);
    expect(rnbBeats).toEqual([2, 2, 1, 1, 2]);
    expect(rnbBeats.reduce((a, b) => a + b, 0) % 4).toBe(0);

    // Passing diminished on beat 2 into strong-beat Am9
    const dimBeats = resolveDrillBeats(['Fmaj9', 'G#dim7', 'Am9', 'Gm9', 'C13']);
    expect(dimBeats).toEqual([1, 1, 2, 2, 2]);
    expect(dimBeats.reduce((a, b) => a + b, 0) % 4).toBe(0);

    // Respects valid explicit 4/4 beats from Gemini and rejects invalid 5/4 beats
    expect(
      resolveDrillBeats(['Dm9', 'G13', 'Cmaj9', 'E7', 'Am9'], [4, 4, 2, 2, 4]),
    ).toEqual([4, 4, 2, 2, 4]);
    expect(
      resolveDrillBeats(['Dm9', 'G13', 'Cmaj9', 'E7', 'Am9'], [2, 2, 2, 2, 2]),
    ).toEqual([2, 2, 1, 1, 2]);
  });
});

describe('askCoach end-to-end with mocked fetch', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockIsFirebaseConfigured.mockReturnValue(true);
    mockGetFirebaseAuth.mockReturnValue({
      currentUser: {
        uid: 'test-uid',
        getIdToken: vi.fn().mockResolvedValue('mock-firebase-id-token'),
      },
    });
  });

  it('returns live Gemini response with Bearer token when proxy succeeds with valid JSON', async () => {
    const mockPayload = {
      headline: 'Lock In Your Jazz Pocket',
      feedback: 'Your accuracy is climbing steadily. Focus on relaxed left-hand shells.',
      tips: ['Keep 3rds and 7ths connected', 'Use a 78 BPM metronome'],
      drill: {
        title: 'Lush C Major Turnaround',
        description: 'Voice lead smoothly through ii-V-I-VI.',
        chords: ['Dm9', 'G13', 'Cmaj9', 'A7'],
        targetBpm: 78,
        mode: 'progression',
      },
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        text: JSON.stringify(mockPayload),
        usage: { plan: 'free', used: 1, limit: 5, month: '2026-04' },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const telemetry = summarizeTelemetry([], [], []);
    const res = await askCoach({ action: 'jazz_ii_v_i', telemetry });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/gemini',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer mock-firebase-id-token',
        }),
      }),
    );
    expect(res.source).toBe('gemini');
    expect(res.headline).toBe('Lock In Your Jazz Pocket');
    expect(res.drill?.chords).toEqual(['Dm9', 'G13', 'Cmaj9', 'A7']);
    expect(res.notice).toBeUndefined();
  });

  it('falls back cleanly to Offline Coach Mode with sign-in prompt when guest is signed out', async () => {
    mockGetFirebaseAuth.mockReturnValue({ currentUser: null });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const telemetry = summarizeTelemetry([], [], [60, 64, 67]);
    const res = await askCoach({ action: 'analyze', telemetry });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.source).toBe('offline');
    expect(res.notice).toContain('sign in free');
    expect(res.drill?.chords.length).toBeGreaterThan(0);
  });

  it('falls back cleanly to Offline Coach Mode when GEMINI_API_KEY is missing (500)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: async () =>
          JSON.stringify({ error: 'GEMINI_API_KEY is not configured on the server' }),
      }),
    );

    const telemetry = summarizeTelemetry([], [], [60, 64, 67, 71]);
    const res = await askCoach({ action: 'explain_chord', telemetry });

    expect(res.source).toBe('offline');
    expect(res.notice).toBe(OFFLINE_COACH_NOTICE);
    expect(res.headline).toContain('Cmaj7');
    expect(res.drill?.chords.length).toBeGreaterThan(0);
  });

  it('falls back gracefully with quota notice when monthly AI limit (429 QUOTA_EXCEEDED) is hit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: async () =>
          JSON.stringify({
            error: "You've used all 5 free live AI calls for 2026-04.",
            code: 'QUOTA_EXCEEDED',
            usage: { plan: 'free', used: 5, limit: 5, month: '2026-04' },
          }),
      }),
    );

    const telemetry = summarizeTelemetry([], [], [60, 64, 67]);
    const res = await askCoach({ action: 'analyze', telemetry });

    expect(res.source).toBe('offline');
    expect(res.notice).toContain('5 free live AI calls');
    expect(res.drill?.chords.length).toBeGreaterThan(0);
  });
});
