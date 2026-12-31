import type { SongNote } from './midiParser';

export type HitRating = 'perfect' | 'great' | 'good' | 'miss' | 'wrong';
export type NoteGradeState = 'pending' | 'perfect' | 'great' | 'good' | 'miss';
export type PlayMode = 'rhythm' | 'wait';
export type HandFilter = 'both' | 'RH' | 'LH';
export type TimingStrictness = 'normal' | 'strict';

export interface TimingWindows {
  /** Early side (negative deltaMs) windows */
  perfectMs: number;
  greatMs: number;
  goodMs: number;
  /** Late side (positive deltaMs) windows */
  latePerfectMs: number;
  lateGreatMs: number;
  lateGoodMs: number;
  /** Grace tail after lateGoodMs where tapping a just-missed note is NOT flagged as an extra WRONG NOTE */
  missGraceMs: number;
}

export const TIMING_WINDOW_PRESETS: Record<TimingStrictness, TimingWindows> = {
  normal: {
    perfectMs: 55,
    greatMs: 105,
    goodMs: 160,
    latePerfectMs: 80,
    lateGreatMs: 160,
    lateGoodMs: 280,
    missGraceMs: 160,
  },
  strict: {
    perfectMs: 35,
    greatMs: 75,
    goodMs: 115,
    latePerfectMs: 60,
    lateGreatMs: 125,
    lateGoodMs: 220,
    missGraceMs: 140,
  },
};

export const DEFAULT_TIMING_WINDOWS: TimingWindows = TIMING_WINDOW_PRESETS.normal;

export interface HitEvent {
  rating: HitRating;
  midi: number;
  noteId: string | null;
  measure: number;
  deltaMs: number; // negative = early, positive = late
  scoreDelta: number;
  combo: number;
  timestamp: number;
}

export interface MeasureStats {
  measure: number;
  total: number;
  hit: number;
  perfect: number;
  great: number;
  good: number;
  missed: number;
  wrongNotes: number;
  avgDeltaMs: number;
  accuracyPct: number;
}

export interface ScoreSnapshot {
  score: number;
  combo: number;
  maxCombo: number;
  accuracyPct: number;
  perfectCount: number;
  greatCount: number;
  goodCount: number;
  missCount: number;
  wrongNoteCount: number;
  totalTargetNotes: number;
  gradedCount: number;
  avgDeltaMs: number;
  lastHit: HitEvent | null;
}

export interface ScoreTelemetry {
  songTitle: string;
  mode: PlayMode;
  handFilter: HandFilter;
  tempoScale: number;
  score: number;
  accuracyPct: number;
  maxCombo: number;
  perfectCount: number;
  greatCount: number;
  goodCount: number;
  missCount: number;
  wrongNoteCount: number;
  totalTargetNotes: number;
  avgDeltaMs: number;
  timingBias: 'early' | 'on-time' | 'late';
  measureBreakdown: MeasureStats[];
  weakMeasures: number[];
}

export interface RhythmScorerOptions {
  strictness?: TimingStrictness;
  windows?: Partial<TimingWindows>;
  latencyOffsetMs?: number;
  songTitle?: string;
  mode?: PlayMode;
  handFilter?: HandFilter;
  tempoScale?: number;
}

interface InternalMeasureAccum {
  total: number;
  hit: number;
  perfect: number;
  great: number;
  good: number;
  missed: number;
  wrongNotes: number;
  deltaSumMs: number;
  deltaCount: number;
}

const BASE_POINTS: Record<'perfect' | 'great' | 'good', number> = {
  perfect: 300,
  great: 200,
  good: 100,
};

export class RhythmScorer {
  private windows: TimingWindows;
  private latencyOffsetMs: number;
  private songTitle: string;
  private mode: PlayMode;
  private handFilter: HandFilter;
  private tempoScale: number;

  private targetNotes: SongNote[] = [];
  private noteStates = new Map<string, NoteGradeState>();
  private lateMissAcknowledgedIds = new Set<string>();
  private measureStats = new Map<number, InternalMeasureAccum>();

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfectCount = 0;
  private greatCount = 0;
  private goodCount = 0;
  private missCount = 0;
  private wrongNoteCount = 0;
  private totalDeltaMs = 0;
  private deltaCount = 0;
  private lastHit: HitEvent | null = null;

  constructor(targetNotes: SongNote[], options: RhythmScorerOptions = {}) {
    const basePreset = TIMING_WINDOW_PRESETS[options.strictness ?? 'normal'];
    this.windows = {
      ...basePreset,
      ...options.windows,
    };
    this.latencyOffsetMs = options.latencyOffsetMs ?? 0;
    this.songTitle = options.songTitle ?? 'Untitled Song';
    this.mode = options.mode ?? 'rhythm';
    this.handFilter = options.handFilter ?? 'both';
    this.tempoScale = options.tempoScale ?? 1;
    this.reset(targetNotes);
  }

  public setStrictness(strictness: TimingStrictness): void {
    this.windows = { ...TIMING_WINDOW_PRESETS[strictness] };
  }

  public setLatencyOffsetMs(ms: number): void {
    this.latencyOffsetMs = ms;
  }

  public setContext(ctx: Partial<Pick<RhythmScorerOptions, 'songTitle' | 'mode' | 'handFilter' | 'tempoScale'>>): void {
    if (ctx.songTitle !== undefined) this.songTitle = ctx.songTitle;
    if (ctx.mode !== undefined) this.mode = ctx.mode;
    if (ctx.handFilter !== undefined) this.handFilter = ctx.handFilter;
    if (ctx.tempoScale !== undefined) this.tempoScale = ctx.tempoScale;
  }

  public reset(targetNotes?: SongNote[]): void {
    if (targetNotes) {
      this.targetNotes = [...targetNotes].sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
    }
    this.noteStates.clear();
    this.lateMissAcknowledgedIds.clear();
    this.measureStats.clear();

    for (const n of this.targetNotes) {
      this.noteStates.set(n.id, 'pending');
      const m = this.ensureMeasure(n.measure);
      m.total += 1;
    }

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfectCount = 0;
    this.greatCount = 0;
    this.goodCount = 0;
    this.missCount = 0;
    this.wrongNoteCount = 0;
    this.totalDeltaMs = 0;
    this.deltaCount = 0;
    this.lastHit = null;
  }

  private ensureMeasure(measure: number): InternalMeasureAccum {
    let m = this.measureStats.get(measure);
    if (!m) {
      m = {
        total: 0,
        hit: 0,
        perfect: 0,
        great: 0,
        good: 0,
        missed: 0,
        wrongNotes: 0,
        deltaSumMs: 0,
        deltaCount: 0,
      };
      this.measureStats.set(measure, m);
    }
    return m;
  }

  private getComboMultiplier(): number {
    return 1 + Math.min(3, Math.floor(this.combo / 10)) * 0.25;
  }

  private findCurrentMeasure(songTimeSec: number): number {
    let lastMeasure = 1;
    for (const n of this.targetNotes) {
      if (n.startSec <= songTimeSec + 0.15) {
        lastMeasure = n.measure;
      } else {
        break;
      }
    }
    return lastMeasure;
  }

  /**
   * Grade an incoming MIDI Note On against pending target notes.
   * Delta is computed in real-world milliseconds (adjusted for tempoScale & latencyOffsetMs).
   * Negative deltaMs = early, Positive deltaMs = late.
   */
  public gradeNoteInput(
    midi: number,
    songTimeSec: number,
    tempoScale = this.tempoScale,
    nowTimestamp = Date.now()
  ): HitEvent {
    const safeTempo = Math.max(0.2, tempoScale);
    const earlyMaxMs = this.windows.goodMs;
    const lateMaxMs = this.windows.lateGoodMs;

    let bestNote: SongNote | null = null;
    let bestDeltaMs = Number.POSITIVE_INFINITY;
    let bestAbsDelta = Number.POSITIVE_INFINITY;

    for (const note of this.targetNotes) {
      if (note.midi !== midi) continue;
      if (this.noteStates.get(note.id) !== 'pending') continue;

      const deltaMs = ((songTimeSec - note.startSec) * 1000) / safeTempo - this.latencyOffsetMs;
      const absDelta = Math.abs(deltaMs);

      if (deltaMs >= -earlyMaxMs - 1e-6 && deltaMs <= lateMaxMs + 1e-6) {
        // Prefer closest note; break ties by earlier startSec (list is sorted)
        if (absDelta < bestAbsDelta - 0.5) {
          bestNote = note;
          bestDeltaMs = deltaMs;
          bestAbsDelta = absDelta;
        }
      } else if (deltaMs < -earlyMaxMs - 1e-6) {
        // Future notes beyond the early window — since notes are sorted by startSec, we can stop scanning
        break;
      }
    }

    if (!bestNote) {
      // Check if this tap landed right after a same-pitch note expired into 'miss'
      // so we don't double-penalize a slightly-too-late press with an extra WRONG NOTE.
      const graceEndMs = lateMaxMs + this.windows.missGraceMs;
      let justMissed: SongNote | null = null;
      let justMissedDelta = 0;

      for (const note of this.targetNotes) {
        if (note.midi !== midi) continue;
        if (this.noteStates.get(note.id) !== 'miss') continue;
        if (this.lateMissAcknowledgedIds.has(note.id)) continue;

        const deltaMs = ((songTimeSec - note.startSec) * 1000) / safeTempo - this.latencyOffsetMs;
        if (deltaMs > lateMaxMs && deltaMs <= graceEndMs) {
          justMissed = note;
          justMissedDelta = deltaMs;
        } else if (deltaMs < 0) {
          break;
        }
      }

      if (justMissed) {
        this.lateMissAcknowledgedIds.add(justMissed.id);
        this.combo = 0;
        const event: HitEvent = {
          rating: 'miss',
          midi,
          noteId: justMissed.id,
          measure: justMissed.measure,
          deltaMs: Math.round(justMissedDelta),
          scoreDelta: 0,
          combo: 0,
          timestamp: nowTimestamp,
        };
        this.lastHit = event;
        return event;
      }

      this.combo = 0;
      this.wrongNoteCount += 1;
      const measure = this.findCurrentMeasure(songTimeSec);
      this.ensureMeasure(measure).wrongNotes += 1;
      const event: HitEvent = {
        rating: 'wrong',
        midi,
        noteId: null,
        measure,
        deltaMs: 0,
        scoreDelta: 0,
        combo: 0,
        timestamp: nowTimestamp,
      };
      this.lastHit = event;
      return event;
    }

    const perfectLimit = bestDeltaMs < 0 ? this.windows.perfectMs : this.windows.latePerfectMs;
    const greatLimit = bestDeltaMs < 0 ? this.windows.greatMs : this.windows.lateGreatMs;

    let rating: 'perfect' | 'great' | 'good';
    if (bestAbsDelta <= perfectLimit + 1e-6) {
      rating = 'perfect';
      this.perfectCount += 1;
    } else if (bestAbsDelta <= greatLimit + 1e-6) {
      rating = 'great';
      this.greatCount += 1;
    } else {
      rating = 'good';
      this.goodCount += 1;
    }

    this.noteStates.set(bestNote.id, rating);
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const scoreDelta = Math.round(BASE_POINTS[rating] * this.getComboMultiplier());
    this.score += scoreDelta;

    const roundedDelta = Math.round(bestDeltaMs);
    this.totalDeltaMs += roundedDelta;
    this.deltaCount += 1;

    const m = this.ensureMeasure(bestNote.measure);
    m.hit += 1;
    m[rating] += 1;
    m.deltaSumMs += roundedDelta;
    m.deltaCount += 1;

    const event: HitEvent = {
      rating,
      midi,
      noteId: bestNote.id,
      measure: bestNote.measure,
      deltaMs: roundedDelta,
      scoreDelta,
      combo: this.combo,
      timestamp: nowTimestamp,
    };
    this.lastHit = event;
    return event;
  }

  /**
   * Used in Wait Mode when the player matches a required note while waiting.
   */
  public markWaitModeHit(
    noteId: string,
    midi: number,
    measure: number,
    nowTimestamp = Date.now()
  ): HitEvent {
    const prev = this.noteStates.get(noteId);
    if (prev && prev !== 'pending') {
      return {
        rating: prev === 'miss' ? 'miss' : prev,
        midi,
        noteId,
        measure,
        deltaMs: 0,
        scoreDelta: 0,
        combo: this.combo,
        timestamp: nowTimestamp,
      };
    }

    this.noteStates.set(noteId, 'perfect');
    this.perfectCount += 1;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const scoreDelta = Math.round(BASE_POINTS.perfect * this.getComboMultiplier());
    this.score += scoreDelta;

    const m = this.ensureMeasure(measure);
    m.hit += 1;
    m.perfect += 1;

    const event: HitEvent = {
      rating: 'perfect',
      midi,
      noteId,
      measure,
      deltaMs: 0,
      scoreDelta,
      combo: this.combo,
      timestamp: nowTimestamp,
    };
    this.lastHit = event;
    return event;
  }

  /**
   * Mark any pending target notes whose timing window has expired as 'miss'.
   */
  public sweepMissedNotes(
    currentSongTimeSec: number,
    tempoScale = this.tempoScale,
    nowTimestamp = Date.now()
  ): HitEvent[] {
    const safeTempo = Math.max(0.2, tempoScale);
    const missedEvents: HitEvent[] = [];

    for (const note of this.targetNotes) {
      if (this.noteStates.get(note.id) !== 'pending') continue;
      const deltaMs = ((currentSongTimeSec - note.startSec) * 1000) / safeTempo - this.latencyOffsetMs;
      if (deltaMs > this.windows.lateGoodMs) {
        this.noteStates.set(note.id, 'miss');
        this.missCount += 1;
        this.combo = 0;
        this.ensureMeasure(note.measure).missed += 1;
        const ev: HitEvent = {
          rating: 'miss',
          midi: note.midi,
          noteId: note.id,
          measure: note.measure,
          deltaMs: Math.round(deltaMs),
          scoreDelta: 0,
          combo: 0,
          timestamp: nowTimestamp,
        };
        missedEvents.push(ev);
        this.lastHit = ev;
      } else if (deltaMs < 0) {
        break;
      }
    }

    return missedEvents;
  }

  public getNoteState(noteId: string): NoteGradeState {
    return this.noteStates.get(noteId) ?? 'pending';
  }

  public getAccuracyPct(): number {
    const graded = this.perfectCount + this.greatCount + this.goodCount + this.missCount;
    if (graded === 0) return 100;
    // Weighted accuracy: Perfect=100%, Great=85%, Good=65%, Miss=0%, small penalty for extra wrong notes
    const weightedHits = this.perfectCount * 1.0 + this.greatCount * 0.85 + this.goodCount * 0.65;
    const denom = graded + this.wrongNoteCount * 0.35;
    return Math.max(0, Math.min(100, Math.round((weightedHits / denom) * 1000) / 10));
  }

  public getSnapshot(): ScoreSnapshot {
    const gradedCount = this.perfectCount + this.greatCount + this.goodCount + this.missCount;
    return {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      accuracyPct: this.getAccuracyPct(),
      perfectCount: this.perfectCount,
      greatCount: this.greatCount,
      goodCount: this.goodCount,
      missCount: this.missCount,
      wrongNoteCount: this.wrongNoteCount,
      totalTargetNotes: this.targetNotes.length,
      gradedCount,
      avgDeltaMs: this.deltaCount > 0 ? Math.round(this.totalDeltaMs / this.deltaCount) : 0,
      lastHit: this.lastHit,
    };
  }

  public exportTelemetry(): ScoreTelemetry {
    const avgDeltaMs = this.deltaCount > 0 ? Math.round(this.totalDeltaMs / this.deltaCount) : 0;
    const timingBias: 'early' | 'on-time' | 'late' =
      avgDeltaMs <= -15 ? 'early' : avgDeltaMs >= 15 ? 'late' : 'on-time';

    const measureBreakdown: MeasureStats[] = [...this.measureStats.entries()]
      .sort(([a], [b]) => a - b)
      .map(([measure, m]) => {
        const graded = m.hit + m.missed;
        const acc =
          graded > 0
            ? Math.max(
                0,
                Math.min(
                  100,
                  Math.round(
                    ((m.perfect * 1.0 + m.great * 0.85 + m.good * 0.65) /
                      (graded + m.wrongNotes * 0.35)) *
                      1000
                  ) / 10
                )
              )
            : 100;
        return {
          measure,
          total: m.total,
          hit: m.hit,
          perfect: m.perfect,
          great: m.great,
          good: m.good,
          missed: m.missed,
          wrongNotes: m.wrongNotes,
          avgDeltaMs: m.deltaCount > 0 ? Math.round(m.deltaSumMs / m.deltaCount) : 0,
          accuracyPct: acc,
        };
      });

    const weakMeasures = measureBreakdown
      .filter((m) => (m.hit + m.missed > 0 && m.accuracyPct < 80) || m.missed >= 2 || m.wrongNotes >= 2)
      .map((m) => m.measure);

    return {
      songTitle: this.songTitle,
      mode: this.mode,
      handFilter: this.handFilter,
      tempoScale: this.tempoScale,
      score: this.score,
      accuracyPct: this.getAccuracyPct(),
      maxCombo: this.maxCombo,
      perfectCount: this.perfectCount,
      greatCount: this.greatCount,
      goodCount: this.goodCount,
      missCount: this.missCount,
      wrongNoteCount: this.wrongNoteCount,
      totalTargetNotes: this.targetNotes.length,
      avgDeltaMs,
      timingBias,
      measureBreakdown,
      weakMeasures,
    };
  }
}
