import { Chord, Note } from '@tonaljs/tonal';
import {
  db,
  type PracticeSessionRecord,
  type QuizProgressRecord,
} from '../storage/db';
import { detectChordFromMidi } from '../theory/chordDetector';
import { useLiveMidiStore } from '../../store/useLiveMidiStore';
import {
  generateGeminiContent,
  parseJsonResponse,
  GeminiRequestError,
} from './geminiClient';

export type CoachActionKind =
  | 'analyze'
  | 'jazz_ii_v_i'
  | 'explain_chord'
  | 'custom';

export type CoachDrillMode = 'chords' | 'progression' | 'scale';

export interface CoachDrill {
  title: string;
  description: string;
  chords: string[];
  /** Beat duration per chord in 4/4 time (sum is a multiple of 4 beats). */
  beats?: number[];
  targetBpm?: number;
  mode?: CoachDrillMode;
}

export interface CoachResponse {
  id: string;
  action: CoachActionKind;
  promptSummary?: string;
  headline: string;
  feedback: string;
  tips: string[];
  drill?: CoachDrill;
  source: 'gemini' | 'offline';
  notice?: string;
  createdAt: number;
}

export interface PracticeTelemetrySnapshot {
  recentSessions: PracticeSessionRecord[];
  songSessions: PracticeSessionRecord[];
  quizSessions: PracticeSessionRecord[];
  quizProgress: QuizProgressRecord[];
  earProgress: QuizProgressRecord[];
  avgSongAccuracy: number | null;
  avgQuizAccuracy: number | null;
  avgTimingDeltaMs: number | null;
  weakMeasures: number[];
  weakCategories: string[];
  strongCategories: string[];
  latestFluencySession: PracticeSessionRecord | null;
  fluencyWeakSpots: string[];
  totalSessions: number;
  totalPracticeSec: number;
  liveMidiNumbers: number[];
  liveChordSymbol: string | null;
  liveChordNotes: string[];
  liveChordQuality: string | null;
}

type SessionWithWeakSpots = PracticeSessionRecord & {
  weakSpots?: string[];
};

const CATEGORY_LABEL_MAP: Record<string, string> = {
  chords: 'Chord Builder',
  inversions: 'Inversions',
  scale: 'Scale / Mode Runner',
  progression: 'Progression Drills',
  'sight-reading': 'Staff Sight-Reading',
  'ear-intervals': 'Ear: Intervals',
  'ear-chords': 'Ear: Chords',
  'ear-inversions': 'Ear: Inversions',
  'ear-progressions': 'Ear: Progressions',
  fluency: 'Daily Fluency Test',
  'fluency-test': 'Daily Fluency Test',
};

export function formatCategoryLabel(category: string): string {
  const trimmed = category.trim();
  if (!trimmed) return 'General Practice';
  const lower = trimmed.toLowerCase();
  if (CATEGORY_LABEL_MAP[lower]) {
    return CATEGORY_LABEL_MAP[lower];
  }
  if (lower.startsWith('ear-')) {
    const rest = trimmed
      .slice(4)
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    return rest ? `Ear: ${rest}` : 'Ear Training';
  }
  return trimmed;
}

function extractSessionWeakSpots(session: PracticeSessionRecord): string[] {
  const withSpots = session as SessionWithWeakSpots;
  const raw = [
    ...(Array.isArray(session.weakCategories) ? session.weakCategories : []),
    ...(Array.isArray(withSpots.weakSpots) ? withSpots.weakSpots : []),
  ];
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

function isFluencySession(session: PracticeSessionRecord): boolean {
  const modeLower = session.mode?.toLowerCase() ?? '';
  const titleLower = session.songTitle?.toLowerCase() ?? '';
  return modeLower.includes('fluency') || titleLower.includes('fluency');
}

export interface AskCoachOptions {
  action: CoachActionKind;
  question?: string;
  selectedChord?: string | null;
  telemetry?: PracticeTelemetrySnapshot;
}

export const OFFLINE_COACH_NOTICE =
  'Offline Coach Mode — add GEMINI_API_KEY in .env.local for live Gemini AI';

function makeResponseId(): string {
  return `coach-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function summarizeTelemetry(
  recentSessions: PracticeSessionRecord[],
  quizProgress: QuizProgressRecord[],
  liveMidiNumbers: number[],
): PracticeTelemetrySnapshot {
  const songSessions = recentSessions.filter((s) => s.tool === 'songs');
  const quizSessions = recentSessions.filter((s) => s.tool === 'quizzer');

  const avgSongAccuracy =
    songSessions.length > 0
      ? Math.round(
          (songSessions.reduce((acc, s) => acc + (s.accuracy ?? 0), 0) /
            songSessions.length) *
            10,
        ) / 10
      : null;

  const avgQuizAccuracy =
    quizSessions.length > 0
      ? Math.round(
          (quizSessions.reduce((acc, s) => acc + (s.accuracy ?? 0), 0) /
            quizSessions.length) *
            10,
        ) / 10
      : null;

  const timedSessions = songSessions.filter(
    (s) => typeof s.avgTimingDeltaMs === 'number' && Number.isFinite(s.avgTimingDeltaMs),
  );
  const avgTimingDeltaMs =
    timedSessions.length > 0
      ? Math.round(
          timedSessions.reduce((acc, s) => acc + (s.avgTimingDeltaMs ?? 0), 0) /
            timedSessions.length,
        )
      : null;

  const measureCounts = new Map<number, number>();
  for (const session of songSessions) {
    for (const measure of session.weakMeasures ?? []) {
      if (Number.isFinite(measure) && measure > 0) {
        measureCounts.set(measure, (measureCounts.get(measure) ?? 0) + 1);
      }
    }
  }
  const weakMeasures = Array.from(measureCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 6)
    .map(([m]) => m);

  const weakCategorySet = new Set<string>();
  const sortedQuiz = [...quizProgress].sort((a, b) => a.mastery - b.mastery);
  for (const item of sortedQuiz) {
    if (item.attempts > 0 && item.mastery < 75) {
      weakCategorySet.add(item.category);
    }
  }
  for (const session of recentSessions) {
    for (const cat of extractSessionWeakSpots(session)) {
      weakCategorySet.add(cat);
    }
  }

  const earProgress = [...quizProgress]
    .filter((item) => item.category.toLowerCase().startsWith('ear-'))
    .sort((a, b) => a.mastery - b.mastery);

  const latestFluencySession =
    quizSessions.find((s) => isFluencySession(s)) ?? null;

  const fluencyWeakSpotSet = new Set<string>();
  for (const session of quizSessions) {
    if (isFluencySession(session) || extractSessionWeakSpots(session).length > 0) {
      for (const spot of extractSessionWeakSpots(session)) {
        fluencyWeakSpotSet.add(formatCategoryLabel(spot));
      }
    }
  }

  const strongCategories = [...quizProgress]
    .filter((item) => item.attempts > 0 && item.mastery >= 80)
    .sort((a, b) => b.mastery - a.mastery)
    .map((item) => item.category);

  const totalPracticeSec = recentSessions.reduce(
    (acc, s) => acc + (s.durationSec ?? 0),
    0,
  );

  const detected = detectChordFromMidi(liveMidiNumbers);

  return {
    recentSessions,
    songSessions,
    quizSessions,
    quizProgress: [...quizProgress].sort((a, b) => b.updatedAt - a.updatedAt),
    earProgress,
    avgSongAccuracy,
    avgQuizAccuracy,
    avgTimingDeltaMs,
    weakMeasures,
    weakCategories: Array.from(weakCategorySet),
    strongCategories,
    latestFluencySession,
    fluencyWeakSpots: Array.from(fluencyWeakSpotSet).slice(0, 6),
    totalSessions: recentSessions.length,
    totalPracticeSec,
    liveMidiNumbers,
    liveChordSymbol: detected.symbol,
    liveChordNotes: detected.pitchClasses,
    liveChordQuality: detected.quality,
  };
}

export async function gatherPracticeTelemetry(): Promise<PracticeTelemetrySnapshot> {
  let recentSessions: PracticeSessionRecord[] = [];
  let quizProgress: QuizProgressRecord[] = [];

  try {
    recentSessions = await db.practiceSessions
      .orderBy('createdAt')
      .reverse()
      .limit(15)
      .toArray();
  } catch {
    recentSessions = [];
  }

  try {
    quizProgress = await db.quizProgress.toArray();
  } catch {
    quizProgress = [];
  }

  const liveMidiNumbers = useLiveMidiStore.getState().activeMidiNumbers;
  return summarizeTelemetry(recentSessions, quizProgress, liveMidiNumbers);
}

export function chordSymbolToMidiNotes(
  symbol: string,
  baseOctave = 4,
): number[] {
  const cleaned = symbol.trim();
  if (!cleaned) return [60, 64, 67];

  const [chordPart, slashBass] = cleaned.split('/');
  const info = Chord.get(chordPart);

  let noteNames = info.notes;
  if (!noteNames || noteNames.length === 0) {
    // Try normalizing common jazz shorthand like "maj" or "min"
    const normalized = chordPart
      .replace(/Δ/g, 'maj')
      .replace(/ø/g, 'm7b5')
      .replace(/°/g, 'dim');
    noteNames = Chord.get(normalized).notes;
  }

  if (!noteNames || noteNames.length === 0) {
    // Last resort: try single note name
    const single = Note.midi(`${chordPart}${baseOctave}`);
    return single !== null ? [single] : [60, 64, 67];
  }

  const midis: number[] = [];

  // Optional slash bass placed cleanly in the left-hand register (octave 3)
  if (slashBass) {
    const bassMidi = Note.midi(`${slashBass.trim()}${Math.max(2, baseOctave - 1)}`);
    if (bassMidi !== null) {
      midis.push(bassMidi);
    }
  }

  let prevMidi = (baseOctave + 1) * 12; // e.g., C4 = 60 when baseOctave = 4
  const firstNoteMidi = Note.midi(`${noteNames[0]}${baseOctave}`);
  if (firstNoteMidi !== null) {
    prevMidi = firstNoteMidi;
    // Place root in a warm middle register (C3..B4)
    while (prevMidi < 48) prevMidi += 12;
    while (prevMidi > 64) prevMidi -= 12;
    midis.push(prevMidi);
  }

  for (let i = 1; i < noteNames.length; i++) {
    let candidate = Note.midi(`${noteNames[i]}${baseOctave}`);
    if (candidate === null) continue;
    while (candidate <= prevMidi) {
      candidate += 12;
    }
    while (candidate > 81) {
      candidate -= 12;
    }
    midis.push(candidate);
    prevMidi = candidate;
  }

  return [...new Set(midis)].sort((a, b) => a - b);
}

function chordRootPitchClass(symbol: string): number | null {
  const base = symbol.split('/')[0]?.trim() ?? '';
  const info = Chord.get(base);
  const tonic = info.tonic || base.match(/^([A-G][#b]?)/)?.[1] || null;
  if (!tonic) return null;
  const midi = Note.midi(`${tonic}4`);
  return midi !== null ? midi % 12 : null;
}

function passingChordPriority(chords: string[], idx: number): number {
  const sym = chords[idx]?.trim() ?? '';
  if (!sym) return 0;

  // Priority 3: unmistakable passing sonorities (diminished, half-diminished, slash-bass inversions)
  if (/dim|°|m7b5|ø|\//i.test(sym)) {
    return 3;
  }

  const next = chords[idx + 1]?.trim();
  if (!next) return 0;

  // Altered dominants (7#9, 7b9, 7#5, 7alt) strongly function as passing pull chords
  if (/7[#b](5|9)|7alt/i.test(sym)) {
    return 3;
  }

  const curPc = chordRootPitchClass(sym);
  const nextPc = chordRootPitchClass(next);
  if (curPc === null || nextPc === null) return 0;

  // Priority 3: chromatic side-slip by semitone into next chord (e.g. Abm9 -> Gm9)
  const diff = (nextPc - curPc + 12) % 12;
  if (diff === 1 || diff === 11) {
    return 3;
  }

  // Secondary dominant resolving up a 4th / down a 5th (e.g. E7 -> Am9)
  const symSuffix = sym.replace(/^[A-G][#b]?/, '');
  const isDom = !/(maj|m(?!aj)|dim|°|ø)/i.test(symSuffix) && /(7|9|11|13)/.test(symSuffix);
  if (isDom && diff === 5) {
    const nextSuffix = next.replace(/^[A-G][#b]?/, '');
    const resolvesToMinor = /^m(?!aj)/i.test(nextSuffix);
    // Secondary dominant into minor (V/vi -> vi, V/ii -> ii) outranks diatonic V -> Imaj
    return resolvesToMinor ? 2 : 1;
  }

  return 0;
}

/**
 * Resolves a musically natural 4/4 beat duration for every chord in a drill
 * so playback always aligns to full 4-beat bars (never sounding like 5/4).
 */
export function resolveDrillBeats(
  chords: string[],
  explicitBeats?: number[],
): number[] {
  const n = chords.length;
  if (n === 0) return [];

  if (
    Array.isArray(explicitBeats) &&
    explicitBeats.length === n &&
    explicitBeats.every((b) => typeof b === 'number' && Number.isFinite(b) && b >= 0.5 && b <= 8)
  ) {
    const total = explicitBeats.reduce((sum, b) => sum + b, 0);
    if (total > 0 && Math.abs(total % 4) < 1e-6) {
      return explicitBeats;
    }
  }

  if (n === 1) return [4];
  if (n === 2) return [2, 2];
  if (n === 3) {
    return passingChordPriority(chords, 1) >= 2 ? [1, 1, 2] : [2, 1, 1];
  }
  if (n === 4) return [2, 2, 2, 2];

  if (n === 5) {
    // Fit 5 chords cleanly into 2 bars of 4/4 (8 beats) by pairing the strongest
    // passing chord (1 beat) with the chord preceding it (1 beat), so the target
    // chord lands squarely on a strong beat for 2 full beats.
    let passingIdx = -1;
    let bestScore = 0;
    for (let i = 1; i <= 3; i++) {
      const score = passingChordPriority(chords, i);
      if (score > bestScore) {
        bestScore = score;
        passingIdx = i;
      }
    }
    if (passingIdx === -1) passingIdx = 3;

    const beats = [2, 2, 2, 2, 2];
    beats[passingIdx - 1] = 1;
    beats[passingIdx] = 1;
    return beats;
  }

  if (n === 6) return [1, 1, 2, 1, 1, 2];
  if (n === 7) return [1, 1, 1, 1, 1, 1, 2];
  return chords.map(() => 1);
}

function formatTelemetryForPrompt(
  telemetry: PracticeTelemetrySnapshot,
  selectedChord?: string | null,
): string {
  const lines: string[] = [];

  if (telemetry.songSessions.length > 0) {
    const latestSong = telemetry.songSessions[0];
    lines.push(
      `Song Trainer (${telemetry.songSessions.length} recent runs): latest "${latestSong.songTitle ?? 'Song'}" at ${Math.round(latestSong.accuracy)}% accuracy; average accuracy ${telemetry.avgSongAccuracy ?? 0}%.`,
    );
    if (telemetry.avgTimingDeltaMs !== null) {
      const bias =
        telemetry.avgTimingDeltaMs < -10
          ? `rushing by ${Math.abs(telemetry.avgTimingDeltaMs)}ms`
          : telemetry.avgTimingDeltaMs > 10
            ? `dragging by ${telemetry.avgTimingDeltaMs}ms`
            : `well-centered (${telemetry.avgTimingDeltaMs}ms)`;
      lines.push(`Timing tendency: ${bias}.`);
    }
    if (telemetry.weakMeasures.length > 0) {
      lines.push(
        `Weak measures needing loops: ${telemetry.weakMeasures.map((m) => `m.${m}`).join(', ')}.`,
      );
    }
  } else {
    lines.push('Song Trainer: No completed song sessions recorded yet.');
  }

  const nonEarProgress = telemetry.quizProgress.filter(
    (q) => !q.category.toLowerCase().startsWith('ear-'),
  );
  if (nonEarProgress.length > 0) {
    const summary = nonEarProgress
      .slice(0, 6)
      .map(
        (q) =>
          `${formatCategoryLabel(q.category)}: ${Math.round(q.mastery)}% mastery (${q.correct}/${q.attempts}, avg ${Math.round(q.avgResponseMs)}ms)`,
      )
      .join('; ');
    lines.push(`Theory Quizzer mastery: ${summary}.`);
  } else {
    lines.push('Theory Quizzer: No MIDI quiz categories attempted yet.');
  }

  if (telemetry.earProgress.length > 0) {
    const earSummary = telemetry.earProgress
      .map(
        (q) =>
          `${formatCategoryLabel(q.category)}: ${Math.round(q.mastery)}% mastery (${q.correct}/${q.attempts})`,
      )
      .join('; ');
    lines.push(`Ear Training mastery: ${earSummary}.`);
  }

  if (telemetry.latestFluencySession) {
    const f = telemetry.latestFluencySession;
    const scorePart =
      typeof f.score === 'number' ? `score ${Math.round(f.score)}/1000, ` : '';
    const spots = extractSessionWeakSpots(f).map(formatCategoryLabel);
    const spotPart =
      spots.length > 0 ? ` Weak spots: ${spots.join(', ')}.` : '';
    lines.push(
      `Latest Daily Fluency Test: ${scorePart}${Math.round(f.accuracy)}% accuracy.${spotPart}`,
    );
  } else if (telemetry.quizSessions.length > 0) {
    const latestQuiz = telemetry.quizSessions[0];
    const spots = telemetry.fluencyWeakSpots;
    const spotPart =
      spots.length > 0 ? ` Weak areas: ${spots.join(', ')}.` : '';
    lines.push(
      `Recent Quizzer / Ear Training runs (${telemetry.quizSessions.length}): avg ${telemetry.avgQuizAccuracy ?? Math.round(latestQuiz.accuracy)}% accuracy (latest: ${latestQuiz.songTitle ?? formatCategoryLabel(latestQuiz.mode ?? 'quizzer')}).${spotPart}`,
    );
  }

  if (telemetry.liveChordSymbol) {
    lines.push(
      `Live MIDI chord currently held: ${telemetry.liveChordSymbol} (notes: ${telemetry.liveChordNotes.join(', ')}).`,
    );
  } else if (telemetry.liveChordNotes.length > 0) {
    lines.push(
      `Live MIDI notes currently held: ${telemetry.liveChordNotes.join(', ')}.`,
    );
  } else if (selectedChord) {
    lines.push(`Selected reference chord: ${selectedChord}.`);
  }

  return lines.join('\n');
}

export function buildCoachPrompt(
  action: CoachActionKind,
  telemetry: PracticeTelemetrySnapshot,
  customQuestion?: string,
  selectedChord?: string | null,
): string {
  const telemetryBlock = formatTelemetryForPrompt(telemetry, selectedChord);

  let taskInstruction = '';
  switch (action) {
    case 'analyze':
      taskInstruction =
        'Analyze the musician\'s recent Song Trainer and Theory Quizzer telemetry. Call out specific strengths, timing tendencies, weak measures, or low-mastery categories, and prescribe one targeted 4-chord practice drill.';
      break;
    case 'jazz_ii_v_i': {
      const targetKey = telemetry.liveChordSymbol
        ? Chord.get(telemetry.liveChordSymbol.split('/')[0]).tonic || 'C'
        : 'C';
      taskInstruction = `Design a lush Jazz ii-V-I voice-leading drill in the key of ${targetKey} major (with rich 7th/9th/13th extensions and optional turnaround chord). Explain smooth 3rd-to-7th guide-tone motion.`;
      break;
    }
    case 'explain_chord': {
      const chordTarget =
        telemetry.liveChordSymbol ?? selectedChord ?? 'Cmaj7';
      taskInstruction = `Explain the chord ${chordTarget} clearly for a piano and guitar player: cover its chord tones, guide tones, harmonic function, ideal voicing approach, and give a 4-chord drill putting ${chordTarget} in musical context.`;
      break;
    }
    case 'custom':
      taskInstruction = `Answer the musician's question with deep, genre-authentic piano/guitar theory guidance and a playable 4-to-6 chord drill that genuinely sounds like the requested genre: "${customQuestion?.trim() || 'Give me a focused harmonic practice routine.'}"`;
      break;
  }

  return `You are FretNot, a versatile master piano & guitar music theory coach fluent across R&B, Neo-Soul, Gospel, Pop, Rock, Funk, Blues, Classical, and Jazz.

PLAYER TELEMETRY:
${telemetryBlock}

TASK:
${taskInstruction}

GENRE AUTHENTICITY RULES:
- Match the EXACT musical style asked for. Do NOT default to vintage jazz ii-V-I clichés unless the user asks for jazz.
- For R&B / Neo-Soul: use lush maj9, m9, m11, 9sus4, 7#9, 7#5, #Vdim7 → vi, gospel 7-3-6 (viiø7 → III7#9 → vi9), secondary ii-V into IV, or chromatic minor-9 side-slipping (e.g. Fmaj9 → G#dim7 → Am9 → Gm9 → C13 or Fmaj9 → E7#9 → Am9 → Abm9 → Gm9 → C9sus4).
- For Gospel: emphasize 7-3-6-2-5-1 movement, 6/9 tonics, altered dominants, and stepwise slash-bass walkups.
- For Pop / Singer-Songwriter: use add9, sus2, and smooth first-inversion slash-bass passing chords (like C → G/B → Am7 → Fmaj7).
- Explain WHY each passing or color chord works (bass line, voice-leading semitone pulls, and emotional feel).

Return ONLY valid JSON matching this exact schema (no markdown fences or extra text):
{
  "headline": "Short punchy coaching title (max 10 words)",
  "feedback": "3-4 concise, musically specific sentences grounded in the exact genre, voice leading, or player telemetry.",
  "tips": ["Actionable tip 1", "Actionable tip 2", "Actionable tip 3"],
  "drill": {
    "title": "Short genre-authentic drill title",
    "description": "One clear sentence explaining the progression and feel.",
    "chords": ["Fmaj9", "G#dim7", "Am9", "Gm9", "C13"],
    "beats": [1, 1, 2, 2, 2],
    "targetBpm": 76,
    "mode": "progression"
  }
}

Rules for drill.chords & drill.beats:
- Provide 4 to 6 chords using standard chord symbols parseable by Tonal.js (e.g. Fmaj9, G#dim7, Am9, Gm9, C13, E7#9, Bm7b5, Cadd9, G/B).
- ALWAYS provide "beats" (same length as "chords") in 4/4 time so the total beats is a clean multiple of 4 (usually 8 beats = 2 bars, or 16 beats = 4 bars).
- Passing chords should be shorter (e.g. 1 beat sharing a 2-beat slot with the chord before them, like [2, 2, 1, 1, 2] or [1, 1, 2, 2, 2]) so the target chord lands on a strong beat and the progression grooves naturally in 4/4—NEVER 5 equal beats.
- mode must be "chords", "progression", or "scale". targetBpm must be between 50 and 140.`;
}

interface RawCoachJson {
  headline?: unknown;
  feedback?: unknown;
  tips?: unknown;
  drill?: {
    title?: unknown;
    description?: unknown;
    chords?: unknown;
    beats?: unknown;
    targetBpm?: unknown;
    mode?: unknown;
  };
}

export function normalizeCoachPayload(
  raw: unknown,
): Omit<CoachResponse, 'id' | 'action' | 'source' | 'createdAt' | 'notice'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as RawCoachJson;

  const headline =
    typeof obj.headline === 'string' && obj.headline.trim().length > 0
      ? obj.headline.trim()
      : null;
  const feedback =
    typeof obj.feedback === 'string' && obj.feedback.trim().length > 0
      ? obj.feedback.trim()
      : null;

  if (!headline || !feedback) return null;

  const tips = Array.isArray(obj.tips)
    ? obj.tips
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim())
        .slice(0, 5)
    : [];

  let drill: CoachDrill | undefined;
  if (obj.drill && typeof obj.drill === 'object') {
    const rawChords = Array.isArray(obj.drill.chords)
      ? obj.drill.chords
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          .map((c) => c.trim())
          .slice(0, 8)
      : [];

    if (rawChords.length > 0) {
      const modeCandidate = obj.drill.mode;
      const mode: CoachDrillMode =
        modeCandidate === 'chords' ||
        modeCandidate === 'progression' ||
        modeCandidate === 'scale'
          ? modeCandidate
          : 'progression';

      const bpmCandidate = Number(obj.drill.targetBpm);
      const targetBpm =
        Number.isFinite(bpmCandidate) && bpmCandidate >= 40 && bpmCandidate <= 200
          ? Math.round(bpmCandidate)
          : 80;

      const rawBeats = Array.isArray(obj.drill.beats)
        ? obj.drill.beats
            .map((b) => Number(b))
            .filter((b) => Number.isFinite(b) && b >= 0.5 && b <= 8)
        : undefined;
      const beats = resolveDrillBeats(
        rawChords,
        rawBeats && rawBeats.length === rawChords.length ? rawBeats : undefined,
      );

      drill = {
        title:
          typeof obj.drill.title === 'string' && obj.drill.title.trim()
            ? obj.drill.title.trim()
            : 'Guided Practice Drill',
        description:
          typeof obj.drill.description === 'string' && obj.drill.description.trim()
            ? obj.drill.description.trim()
            : 'Play each chord cleanly in time, listening for smooth voice leading.',
        chords: rawChords,
        beats,
        targetBpm,
        mode,
      };
    }
  }

  return {
    headline,
    feedback,
    tips:
      tips.length > 0
        ? tips
        : [
            'Keep wrists relaxed and listen for balanced chord voicings.',
            'Practice slowly at 70–80% tempo before raising the metronome.',
          ],
    drill,
  };
}

const JAZZ_II_V_I_BY_KEY: Record<
  string,
  { keyLabel: string; chords: string[]; guideToneNote: string }
> = {
  C: {
    keyLabel: 'C Major',
    chords: ['Dm9', 'G13', 'Cmaj9', 'A7'],
    guideToneNote:
      'Listen for F→F→E and C→B→B as the 3rd of Dm9 resolves smoothly to the 7th of G13 and into the 3rd of Cmaj9.',
  },
  F: {
    keyLabel: 'F Major',
    chords: ['Gm9', 'C13', 'Fmaj9', 'D7'],
    guideToneNote:
      'Track the inner voice Bb→Bb→A and F→E→E across Gm9 → C13 → Fmaj9 for effortless jazz comping.',
  },
  Bb: {
    keyLabel: 'Bb Major',
    chords: ['Cm9', 'F13', 'Bbmaj9', 'G7'],
    guideToneNote:
      'Hold the common tone Eb→Eb→D and Bb→A→A between Cm9, F13, and Bbmaj9.',
  },
  G: {
    keyLabel: 'G Major',
    chords: ['Am9', 'D13', 'Gmaj9', 'E7'],
    guideToneNote:
      'Keep C→C→B and G→F#→F# moving by half-step in the middle register.',
  },
  Eb: {
    keyLabel: 'Eb Major',
    chords: ['Fm9', 'Bb13', 'Ebmaj9', 'C7'],
    guideToneNote:
      'Guide tones Ab→Ab→G and Eb→D→D anchor the whole progression with minimal hand movement.',
  },
};

function buildChordExplanationOffline(
  chordSymbol: string,
  action: CoachActionKind,
  promptSummary?: string,
): CoachResponse {
  const cleanSymbol = chordSymbol.trim() || 'Cmaj7';
  const [baseChord, bass] = cleanSymbol.split('/');
  const info = Chord.get(baseChord);
  const tonic = info.tonic || 'C';
  const notes = info.notes.length > 0 ? info.notes : ['C', 'E', 'G', 'B'];
  const intervals =
    info.intervals.length > 0 ? info.intervals : ['1P', '3M', '5P', '7M'];
  const quality =
    info.quality && info.quality !== 'Unknown' ? info.quality : 'Harmonic';

  const isMinor =
    quality.toLowerCase() === 'minor' ||
    /m(?!aj)/i.test(baseChord.slice(tonic.length));
  const isDim = /dim|°|m7b5|ø/i.test(baseChord);
  const isDom =
    !isMinor &&
    !isDim &&
    !baseChord.toLowerCase().includes('maj') &&
    /(7|9|11|13)/.test(baseChord);

  let contextChords: string[];
  let harmonicRole: string;

  if (isDim) {
    const resolvedRoot = Note.transpose(tonic, '2m') || 'D';
    const simpleResolved = Note.simplify(resolvedRoot);
    contextChords = [cleanSymbol, `${simpleResolved}m7`, 'G7', 'Cmaj7'];
    harmonicRole = `Acts as a tense chromatic passing or rootless dominant voicing that pulls strongly up by half-step toward ${simpleResolved}.`;
  } else if (isDom) {
    const targetTonic = Note.simplify(Note.transpose(tonic, '4P') || 'C');
    const iiRoot = Note.simplify(Note.transpose(targetTonic, '2M') || 'D');
    contextChords = [`${iiRoot}m7`, cleanSymbol, `${targetTonic}maj7`, `${targetTonic}6`];
    harmonicRole = `Functions as a dominant V chord creating tritone tension between its 3rd and b7th that resolves cleanly into ${targetTonic} major.`;
  } else if (isMinor) {
    const vRoot = Note.simplify(Note.transpose(tonic, '4P') || 'G');
    const iRoot = Note.simplify(Note.transpose(tonic, '7m') || 'C');
    contextChords = [cleanSymbol, `${vRoot}7`, `${iRoot}maj7`, cleanSymbol];
    harmonicRole = `Works naturally as a warm minor tonic (i) or jazz pre-dominant (ii) leading smoothly into ${vRoot}7.`;
  } else {
    const viRoot = Note.simplify(Note.transpose(tonic, '6M') || 'A');
    const iiRoot = Note.simplify(Note.transpose(tonic, '2M') || 'D');
    const vRoot = Note.simplify(Note.transpose(tonic, '5P') || 'G');
    contextChords = [cleanSymbol, `${viRoot}m7`, `${iiRoot}m7`, `${vRoot}7`];
    harmonicRole = `Serves as a bright, stable tonic (I) or lush subdominant (IV) chord with clear harmonic color.`;
  }

  const slashNoteText = bass
    ? ` With ${bass} in the bass, this inversion creates a smoother stepwise bass line.`
    : '';

  return {
    id: makeResponseId(),
    action,
    promptSummary,
    headline: `Inside ${cleanSymbol}: Structure & Voice Leading`,
    feedback: `${cleanSymbol} (${quality}) is built from ${notes.join(' – ')} using intervals ${intervals.join(', ')}.${slashNoteText} ${harmonicRole}`,
    tips: [
      `Locate the guide tones (${notes[1] ?? notes[0]}${notes[3] ? ` and ${notes[3]}` : ''}) first—they define the chord's color even without the 5th.`,
      `Try playing ${cleanSymbol} in root position, then move the bottom note up an octave to explore first inversion.`,
      `Inspect ${cleanSymbol} in Guitar Studio to connect this piano harmony with playable guitar shapes.`,
    ],
    drill: {
      title: `${cleanSymbol} Harmonic Context Drill`,
      description: `Cycle through ${contextChords.join(' → ')} at a relaxed tempo, keeping common tones tied between changes.`,
      chords: contextChords,
      targetBpm: 76,
      mode: 'progression',
    },
    source: 'offline',
    notice: OFFLINE_COACH_NOTICE,
    createdAt: Date.now(),
  };
}

export function buildOfflineCoachResponse(
  action: CoachActionKind,
  telemetry: PracticeTelemetrySnapshot,
  customQuestion?: string,
  selectedChord?: string | null,
): CoachResponse {
  if (action === 'jazz_ii_v_i') {
    const detectedRoot = telemetry.liveChordSymbol
      ? Chord.get(telemetry.liveChordSymbol.split('/')[0]).tonic
      : null;
    const chosen =
      (detectedRoot && JAZZ_II_V_I_BY_KEY[detectedRoot]) ||
      JAZZ_II_V_I_BY_KEY.C;

    return {
      id: makeResponseId(),
      action,
      promptSummary: 'Build a Jazz ii-V-I Drill',
      headline: `Smooth Jazz ii–V–I Turnaround in ${chosen.keyLabel}`,
      feedback: `Practice this 4-bar jazz turnaround (${chosen.chords.join(' → ')}) to master guide-tone voice leading and modern 9th/13th color. ${chosen.guideToneNote}`,
      tips: [
        'Play left-hand root + 7th shells (or bass notes) while voicing 3rd, 7th, and 9th/13th in the right hand.',
        'Keep your hand anchored around middle C—no chord change should jump more than a whole step.',
        'Once comfortable at 80 BPM, loop the turnaround and add light swing phrasing.',
      ],
      drill: {
        title: `Jazz ii–V–I–VI in ${chosen.keyLabel}`,
        description: `Voice-lead cleanly through ${chosen.chords.join(' → ')} focusing on 3rd-to-7th resolution.`,
        chords: chosen.chords,
        targetBpm: 80,
        mode: 'progression',
      },
      source: 'offline',
      notice: OFFLINE_COACH_NOTICE,
      createdAt: Date.now(),
    };
  }

  if (action === 'explain_chord') {
    const targetChord =
      telemetry.liveChordSymbol ?? selectedChord ?? 'Cmaj7';
    return buildChordExplanationOffline(
      targetChord,
      action,
      `Explain ${targetChord}`,
    );
  }

  if (action === 'custom' && customQuestion?.trim()) {
    const q = customQuestion.trim();
    const lower = q.toLowerCase();

    // Check if user asked about a specific chord symbol (e.g. "F#m7b5", "G13", "Bbmaj7")
    const chordTokenMatch = q.match(
      /\b([A-G][#b]?(?:maj7|maj9|min7|m7b5|dim7|dim|aug|sus2|sus4|m9|m7|m6|m|7b9|13|11|9|7|6)(?:\/[A-G][#b]?)?)\b/,
    );
    if (
      chordTokenMatch &&
      (lower.includes('explain') ||
        lower.includes('what is') ||
        lower.includes('how to play') ||
        lower.includes('voice'))
    ) {
      return buildChordExplanationOffline(chordTokenMatch[1], action, q);
    }

    const isRnbOrNeoSoul =
      /\br\s*&\s*b\b|\brnb\b|neo[\s-]?soul|\bsoul\b/i.test(q);
    const isGospel = /\bgospel\b|7[\s-]?3[\s-]?6/i.test(q);
    const isPassing =
      lower.includes('passing') ||
      lower.includes('walkup') ||
      lower.includes('walk-up') ||
      lower.includes('side-slip') ||
      lower.includes('turnaround');

    if (isRnbOrNeoSoul && isPassing) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'R&B & Neo-Soul Passing Chords (IV → #Vdim7 → vi)',
        feedback:
          'Modern R&B passing chords create silky tension by targeting the vi chord (Am9) or looping smoothly back to IV (Fmaj9). Moving Fmaj9 → G#dim7 → Am9 gives a soulful chromatic bass walk-up (G# → A), while dropping through Gm9 → C13 acts as a lush secondary ii–V that pulls right back into Fmaj9.',
        tips: [
          'Keep a smooth top melody note (like G or B) singing across Fmaj9 → G#dim7 → Am9 while the bass climbs.',
          'Try chromatic m9 side-slipping (Am9 → Abm9 → Gm9 → C13) on beat 4 for that signature Erykah Badu / D\'Angelo pocket.',
          'Swap G#dim7 for E7#9 (or add Bm7b5 → E7#9 → Am9) whenever you want a heavier Gospel 7–3–6 pull into the vi chord.',
        ],
        drill: {
          title: 'R&B Passing Chord Loop in C (IV–#V°7–vi–ii/IV–V/IV)',
          description:
            'Groove in 4/4: Fmaj9 glides through G#dim7 into a strong 2-beat Am9, then Gm9 → C13 loops smoothly back.',
          chords: ['Fmaj9', 'G#dim7', 'Am9', 'Gm9', 'C13'],
          beats: [1, 1, 2, 2, 2],
          targetBpm: 74,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (isGospel) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Gospel 7–3–6 Passing Turnaround',
        feedback:
          'The Gospel 7–3–6 progression (Bm7b5 → E7#9 → Am9) is one of the richest passing movements in R&B and Gospel. It treats the vi chord (Am9) as a temporary minor home using a gritty altered dominant (E7#9), then glides smoothly into Dm9 → G13 → Cmaj9.',
        tips: [
          'Accent the #9 (G natural) on top of E7#9 so it resolves cleanly down or holds as the b7 of Am9.',
          'Play Bm7b5 and E7#9 as quick 2-beat passing chords leading into a lush, held Am9.',
          'Use light arpeggiation (rolling the chord bottom-to-top) on Am9 and Cmaj9 for authentic Gospel phrasing.',
        ],
        drill: {
          title: 'Gospel 7–3–6–2–5–1 in C',
          description:
            'Practice crisp 7–3–6 passing motion (1 beat each) into a 2-beat Am9, then Dm9 → G13 → Cmaj9 in clean 4/4.',
          chords: ['Bm7b5', 'E7#9', 'Am9', 'Dm9', 'G13', 'Cmaj9'],
          beats: [1, 1, 2, 1, 1, 2],
          targetBpm: 72,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (isRnbOrNeoSoul) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Neo-Soul & R&B Extended Chord Pocket',
        feedback:
          'Neo-Soul harmony centers around warm major 9th and minor 9th voicings anchored on IV (Fmaj9) and vi (Am9) rather than a bright I chord. Linking them with an altered III7 (E7#9) and chromatic minor-9 passing motion (Am9 → Abm9 → Gm9 → C13) creates effortless late-night R&B movement.',
        tips: [
          'Play rootless 3–5–7–9 right-hand shapes over single bass notes (or octaves) in the left hand.',
          'Squeeze Abm9 in on the "and of 4" between Am9 and Gm9 for instant neo-soul glide.',
          'Keep your tempo unhurried (70–78 BPM) and lay slightly behind the click for an authentic R&B feel.',
        ],
        drill: {
          title: 'Late-Night Neo-Soul Chromatic Loop',
          description:
            'Flow in 4/4 through Fmaj9 → E7#9 (2 beats each), then chromatic walkdown Am9 → Abm9 → Gm9 → C13 (1 beat each).',
          chords: ['Fmaj9', 'E7#9', 'Am9', 'Abm9', 'Gm9', 'C13'],
          beats: [2, 2, 1, 1, 1, 1],
          targetBpm: 74,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (lower.includes('pop') && isPassing) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Pop Slash-Bass Passing Chords',
        feedback:
          'Pop passing chords shine through smooth stepwise bass lines rather than heavy chromatic tension. Inserting first-inversion chords like G/B between Cadd9 and Am7 creates an instantly singable descending bass line (C → B → A → G → F).',
        tips: [
          'Keep the top two notes (D and G) steady while the left hand walks down C → B → A.',
          'Use C/E as a bright ascending passing chord to connect Dm7 up into Fmaj7.',
          'Try gentle eighth-note pulsing in the right hand with sustained bass octaves underneath.',
        ],
        drill: {
          title: 'Stepwise Pop Slash-Bass Progression',
          description:
            'Connect Cadd9 to Fmaj7 in 4/4 using quick 1-beat G/B and C/G passing bass inversions.',
          chords: ['Cadd9', 'G/B', 'Am7', 'C/G', 'Fmaj7'],
          beats: [1, 1, 2, 2, 2],
          targetBpm: 84,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (lower.includes('diminished') || lower.includes('passing')) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Chromatic Passing Diminished Chords',
        feedback:
          'Diminished 7th chords bridge diatonic chords a whole step apart (like Cmaj7 → C#dim7 → Dm7). Because a dim7 chord is symmetrical (stacked minor thirds), every chord tone can act as a leading tone resolving up by half-step.',
        tips: [
          'Connect I → #Idim7 → ii (Cmaj7 → C#dim7 → Dm7) with stepwise chromatic bass motion.',
          'Think of C#dim7 as a rootless A7b9—it naturally pulls your ear right into Dm7.',
          'Practice voicing the top melody note smoothly while the bass climbs C → C# → D.',
        ],
        drill: {
          title: 'Passing Diminished Ballad Cadence',
          description:
            'Play the classic vintage jazz ballad chromatic walk-up through C#dim7 into ii–V.',
          chords: ['Cmaj7', 'C#dim7', 'Dm7', 'G13'],
          targetBpm: 74,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (lower.includes('blues')) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Jazz-Blues Dominant Turnaround',
        feedback:
          'A rich blues progression relies on dominant 7th and 9th voicings where the guide tones (3rd and b7th) drop smoothly by half-step from I7 to IV7. Emphasize beat 2 and 4 comping for an authentic pocket.',
        tips: [
          'Notice how E and Bb in C7 drop just one semitone to Eb and A in F9.',
          'Keep voicings crisp in the middle register (F3–G4) so chords never sound muddy.',
          'Try arpeggiating the final G13 chord to set up the turnaround back to C7.',
        ],
        drill: {
          title: 'C Jazz-Blues Turnaround',
          description:
            'Practice tight dominant guide-tone transitions across I7 → IV9 → ii7 → V13.',
          chords: ['C7', 'F9', 'Dm7', 'G13'],
          targetBpm: 88,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (lower.includes('inversion') || lower.includes('voice lead')) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Close-Position Inversions & Voice Leading',
        feedback:
          'Smooth voice leading means keeping shared tones in the same finger while moving the remaining notes by step. Using first and second inversions turns jumpy block chords into flowing musical phrases.',
        tips: [
          'Connect C → F/C → G/B → C without shifting your hand position away from middle C.',
          'Always identify the lowest sounding pitch class first when practicing slash chords.',
          'Switch to the Quizzer Inversions mode to test exact bass-note accuracy on your MIDI keyboard.',
        ],
        drill: {
          title: 'Stepwise Inversion Cycle in C',
          description:
            'Move cleanly across root position and slash inversions keeping common tones steady.',
          chords: ['C', 'F/C', 'G/B', 'C'],
          targetBpm: 72,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (
      lower.includes('timing') ||
      lower.includes('rhythm') ||
      lower.includes('rush') ||
      lower.includes('drag') ||
      lower.includes('tempo')
    ) {
      const timingNote =
        telemetry.avgTimingDeltaMs !== null
          ? ` Your recent Song Trainer telemetry averages ${telemetry.avgTimingDeltaMs > 0 ? `+${telemetry.avgTimingDeltaMs}` : telemetry.avgTimingDeltaMs}ms.`
          : '';
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Locking Into the Metronome Pocket',
        feedback: `Consistent timing starts with internalizing subdivisions before your fingers strike the keys.${timingNote} Practicing chord changes slowly with a steady click eliminates rushed transitions.`,
        tips: [
          'Set Song Trainer to 70–75% tempo and loop your trickiest 2-measure transition 5 times cleanly.',
          'Prepare the next hand shape on beat 4 before the downbeat arrives so transitions never lag.',
          'Toggle the built-in metronome and aim to land squarely inside the ±45ms Perfect window.',
        ],
        drill: {
          title: 'Steady-Pulse 4-Chord Metronome Drill',
          description:
            'Land each chord right on beat 1 at 72 BPM with zero rushing into the changes.',
          chords: ['Cmaj7', 'Am7', 'Dm7', 'G7'],
          targetBpm: 72,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }

    if (lower.includes('minor') || lower.includes('dorian') || lower.includes('scale')) {
      return {
        id: makeResponseId(),
        action,
        promptSummary: q,
        headline: 'Minor Harmony & Dorian Color',
        feedback:
          'Minor progressions gain immediate lift when you pair a minor tonic (i7) with a major IV7 (Dorian flavor) or a harmonic-minor V7b9 resolution. Listen closely to how the raised 6th or raised 7th changes the mood.',
        tips: [
          'Contrast Aeolian (Dm7 → Bbmaj7) with Dorian (Dm7 → G7) to hear the bright natural 6th (B).',
          'Use A7 before returning to Dm7 to create classic leading-tone pull (C# → D).',
          'Practice each chord slowly as both blocked voicings and broken arpeggios.',
        ],
        drill: {
          title: 'D Minor Dorian & Harmonic Cadence',
          description:
            'Explore minor 7th voicings moving through Dorian IV and dominant V resolution.',
          chords: ['Dm7', 'G9', 'Bbmaj7', 'A7'],
          targetBpm: 78,
          mode: 'progression',
        },
        source: 'offline',
        notice: OFFLINE_COACH_NOTICE,
        createdAt: Date.now(),
      };
    }
  }

  // Default / 'analyze' path: analyze actual telemetry from Song Trainer + Quizzer + Ear Training + Fluency Test
  const hasSongData = telemetry.songSessions.length > 0;
  const hasQuizData = telemetry.quizProgress.some((q) => q.attempts > 0);
  const hasQuizSessions = telemetry.quizSessions.length > 0;

  if (!hasSongData && !hasQuizData && !hasQuizSessions) {
    return {
      id: makeResponseId(),
      action,
      promptSummary:
        customQuestion?.trim() || 'Analyze My Practice',
      headline: 'Ready to Build Your Practice Baseline',
      feedback:
        'You haven\'t logged a Song Trainer, Ear Training, or Daily Fluency Test session yet, so let\'s start with a foundational diatonic 7th-chord warm-up. Play one Song Trainer run or a 10-question Fluency Test and I\'ll pinpoint your exact timing bias, ear-training gaps, and chord mastery opportunities.',
      tips: [
        'Start with the Cmaj7 → Am7 → Dm7 → G7 drill below to calibrate your MIDI keyboard and ear.',
        'Take the 10-question Daily Fluency Test in Theory Quizzer to benchmark Sight-Reading, Harmony, and Ear Training.',
        'Visit Guitar Studio anytime to map any piano chord directly onto playable guitar voicings.',
      ],
      drill: {
        title: 'Foundational Diatonic 7th Warm-Up',
        description:
          'Play each 7th chord smoothly around middle C to establish clean voicing habits.',
        chords: ['Cmaj7', 'Am7', 'Dm7', 'G7'],
        targetBpm: 76,
        mode: 'progression',
      },
      source: 'offline',
      notice: OFFLINE_COACH_NOTICE,
      createdAt: Date.now(),
    };
  }

  const insights: string[] = [];
  const tips: string[] = [];

  if (hasSongData) {
    const latest = telemetry.songSessions[0];
    const songName = latest.songTitle || 'your latest song';
    insights.push(
      `Across ${telemetry.songSessions.length} Song Trainer ${telemetry.songSessions.length === 1 ? 'run' : 'runs'}, you\'re averaging ${telemetry.avgSongAccuracy ?? Math.round(latest.accuracy)}% accuracy (latest: "${songName}" at ${Math.round(latest.accuracy)}%).`,
    );

    if (telemetry.avgTimingDeltaMs !== null) {
      if (telemetry.avgTimingDeltaMs <= -18) {
        insights.push(
          `Your timing skews early by ${Math.abs(telemetry.avgTimingDeltaMs)}ms (rushing).`,
        );
        tips.push(
          'Count eighth-note subdivisions aloud and drop Song Trainer tempo by 10–15% to settle back into the pocket.',
        );
      } else if (telemetry.avgTimingDeltaMs >= 18) {
        insights.push(
          `Your timing skews late by +${telemetry.avgTimingDeltaMs}ms (dragging slightly on chord changes).`,
        );
        tips.push(
          'Read one beat ahead and pre-shape your fingers before the bar line so downbeats land crisply.',
        );
      } else {
        insights.push(
          `Your timing pocket is solid (avg ${telemetry.avgTimingDeltaMs >= 0 ? `+${telemetry.avgTimingDeltaMs}` : telemetry.avgTimingDeltaMs}ms).`,
        );
      }
    }

    if (telemetry.weakMeasures.length > 0) {
      const mList = telemetry.weakMeasures.map((m) => `m.${m}`).join(', ');
      insights.push(`Focus your A–B loop on ${mList} where misses clustered.`);
      tips.push(
        `Use Song Trainer Wait Mode on ${mList} until you play 3 clean passes in a row, then switch back to Rhythm Mode.`,
      );
    }
  }

  if (telemetry.latestFluencySession) {
    const f = telemetry.latestFluencySession;
    const fSpots = extractSessionWeakSpots(f).map(formatCategoryLabel);
    const scoreText =
      typeof f.score === 'number'
        ? `scored ${Math.round(f.score)}/1000 (${Math.round(f.accuracy)}% accuracy)`
        : `logged ${Math.round(f.accuracy)}% accuracy`;
    insights.push(
      `On your latest Daily Fluency Test, you ${scoreText}${fSpots.length > 0 ? `, with focus areas in ${fSpots.join(', ')}` : ''}.`,
    );
    if (fSpots.length > 0) {
      tips.push(
        `Target ${fSpots[0]} for 5 focused minutes today, then re-test in the Daily Fluency Test to track your score jump.`,
      );
    }
  } else if (hasQuizSessions && !hasQuizData) {
    const latestQuiz = telemetry.quizSessions[0];
    insights.push(
      `Across ${telemetry.quizSessions.length} recent Quizzer ${telemetry.quizSessions.length === 1 ? 'session' : 'sessions'}, you\'re averaging ${telemetry.avgQuizAccuracy ?? Math.round(latestQuiz.accuracy)}% accuracy.`,
    );
  }

  let drill: CoachDrill;
  const weakestCategory = telemetry.weakCategories[0];
  const weakestLabel = weakestCategory ? formatCategoryLabel(weakestCategory) : null;

  if (hasQuizData) {
    const sorted = [...telemetry.quizProgress]
      .filter((q) => q.attempts > 0)
      .sort((a, b) => a.mastery - b.mastery);
    const lowest = sorted[0];
    const highest = sorted[sorted.length - 1];

    if (lowest && lowest.mastery < 75) {
      const lowestLabel = formatCategoryLabel(lowest.category);
      const isEar = lowest.category.toLowerCase().startsWith('ear-');
      insights.push(
        `In ${isEar ? 'Ear Training' : 'Theory Quizzer'}, "${lowestLabel}" is your biggest opportunity at ${Math.round(lowest.mastery)}% mastery.`,
      );
      tips.push(
        isEar
          ? `Hear each chord slowly in ${lowestLabel}, sing the root and 3rd aloud, and compare contrasting qualities back-to-back.`
          : `Run a short 5-minute drill targeting ${lowestLabel} before returning to full songs.`,
      );
    } else if (highest) {
      insights.push(
        `Strong Theory Quizzer work—"${formatCategoryLabel(highest.category)}" is up to ${Math.round(highest.mastery)}% mastery!`,
      );
    }
  }

  const weakLower = (weakestLabel ?? weakestCategory ?? '').toLowerCase();

  if (
    weakLower.includes('ear') ||
    weakLower.includes('interval')
  ) {
    drill = {
      title: 'Ear-to-Keyboard Quality & Function Drill',
      description:
        'Audition each chord first with "Hear Progression", then match the major, minor, diminished, and dominant colors on your keyboard.',
      chords: ['Cmaj7', 'C#dim7', 'Dm7', 'G7'],
      targetBpm: 72,
      mode: 'progression',
    };
  } else if (weakLower.includes('inversion')) {
    drill = {
      title: 'Targeted Inversion Mastery Drill',
      description:
        'Strengthen bass-note recognition and close-position voice leading across slash inversions.',
      chords: ['C/E', 'F/A', 'G/B', 'C'],
      targetBpm: 72,
      mode: 'chords',
    };
  } else if (
    weakLower.includes('sight')
  ) {
    drill = {
      title: 'Grand-Staff Harmony Recognition Drill',
      description:
        'Build instant chord-shape recognition on the staff with clean diatonic triads and 7ths.',
      chords: ['C', 'Am', 'F', 'G7'],
      targetBpm: 70,
      mode: 'chords',
    };
  } else if (
    weakLower.includes('7') ||
    weakLower.includes('jazz') ||
    weakLower.includes('extension')
  ) {
    drill = {
      title: '7th & Extended Guide-Tone Drill',
      description:
        'Build instant recall on minor 7th, dominant 13th, and major 9th voicings.',
      chords: ['Dm7', 'G13', 'Cmaj9', 'Fmaj7'],
      targetBpm: 78,
      mode: 'progression',
    };
  } else if (
    telemetry.avgSongAccuracy !== null &&
    telemetry.avgSongAccuracy >= 85
  ) {
    drill = {
      title: 'Next-Level Jazz Ballad Harmony Drill',
      description:
        'Level up your harmonic vocabulary with passing diminished and dominant extensions.',
      chords: ['Cmaj7', 'C#dim7', 'Dm7', 'G13'],
      targetBpm: 84,
      mode: 'progression',
    };
  } else {
    drill = {
      title: 'Precision Harmony & Timing Reset',
      description:
        'Reinforce steady chord transitions and clean note accuracy at a controlled tempo.',
      chords: ['Cmaj7', 'Fmaj7', 'Dm7', 'G7'],
      targetBpm: 74,
      mode: 'progression',
    };
  }

  if (tips.length < 3) {
    tips.push(
      'Listen for smooth common tones between consecutive chords rather than jumping your whole hand.',
    );
  }
  if (tips.length < 3) {
    tips.push(
      'Preview the drill with "Hear Progression" first so your ear anticipates every harmony before you play.',
    );
  }

  return {
    id: makeResponseId(),
    action,
    promptSummary: customQuestion?.trim() || 'Analyze My Practice',
    headline:
      telemetry.avgSongAccuracy !== null && telemetry.avgSongAccuracy >= 85
        ? 'Strong Momentum — Ready for Deeper Voicings'
        : 'Focused Practice Diagnosis & Drill Plan',
    feedback: insights.join(' '),
    tips: tips.slice(0, 4),
    drill,
    source: 'offline',
    notice: OFFLINE_COACH_NOTICE,
    createdAt: Date.now(),
  };
}

export async function askCoach(
  options: AskCoachOptions,
): Promise<CoachResponse> {
  const telemetry = options.telemetry ?? (await gatherPracticeTelemetry());
  const promptSummary =
    options.action === 'analyze'
      ? 'Analyze My Practice'
      : options.action === 'jazz_ii_v_i'
        ? 'Build a Jazz ii-V-I Drill'
        : options.action === 'explain_chord'
          ? `Explain ${telemetry.liveChordSymbol ?? options.selectedChord ?? 'Current Chord'}`
          : options.question?.trim() || 'Music Coach Advice';

  const prompt = buildCoachPrompt(
    options.action,
    telemetry,
    options.question,
    options.selectedChord,
  );

  try {
    const rawText = await generateGeminiContent(prompt);
    const parsed = parseJsonResponse<unknown>(rawText);
    const normalized = normalizeCoachPayload(parsed);

    if (normalized) {
      return {
        id: makeResponseId(),
        action: options.action,
        promptSummary,
        ...normalized,
        source: 'gemini',
        createdAt: Date.now(),
      };
    }

    if (rawText.trim().length > 0) {
      const offlineFallback = buildOfflineCoachResponse(
        options.action,
        telemetry,
        options.question,
        options.selectedChord,
      );
      return {
        id: makeResponseId(),
        action: options.action,
        promptSummary,
        headline: offlineFallback.headline,
        feedback: rawText.trim(),
        tips: offlineFallback.tips,
        drill: offlineFallback.drill,
        source: 'gemini',
        createdAt: Date.now(),
      };
    }

    return buildOfflineCoachResponse(
      options.action,
      telemetry,
      options.question,
      options.selectedChord,
    );
  } catch (err) {
    const offline = buildOfflineCoachResponse(
      options.action,
      telemetry,
      options.question,
      options.selectedChord,
    );

    if (
      err instanceof GeminiRequestError &&
      (err.code === 'AUTH_REQUIRED' || err.status === 401)
    ) {
      return {
        ...offline,
        notice:
          'Offline Coach Mode — sign in free to unlock 5 live Gemini AI calls/month.',
      };
    }

    if (err instanceof GeminiRequestError && err.code === 'QUOTA_EXCEEDED') {
      return {
        ...offline,
        notice: err.message,
      };
    }

    if (err instanceof GeminiRequestError && err.status === 429) {
      return {
        ...offline,
        notice: `${OFFLINE_COACH_NOTICE} (Live Gemini rate limit reached)`,
      };
    }

    if (
      err instanceof GeminiRequestError &&
      !err.rawMessage.includes('GEMINI_API_KEY')
    ) {
      return {
        ...offline,
        notice: `Offline Coach Mode — ${err.message}`,
      };
    }

    return offline;
  }
}
