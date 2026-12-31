import { describe, it, expect } from 'vitest';
import {
  RhythmScorer,
  DEFAULT_TIMING_WINDOWS,
  TIMING_WINDOW_PRESETS,
} from './rhythmScorer';
import type { SongNote } from './midiParser';

function makeNote(id: string, midi: number, startSec: number, measure = 1): SongNote {
  return {
    id,
    midi,
    name: `N${midi}`,
    startSec,
    endSec: startSec + 0.4,
    durationSec: 0.4,
    velocity: 0.8,
    trackIndex: 0,
    hand: 'RH',
    measure,
  };
}

describe('RhythmScorer', () => {
  it('grades Perfect, Great, and Good hits within default (normal) windows', () => {
    const notes = [
      makeNote('n1', 60, 1.0, 1),
      makeNote('n2', 64, 2.0, 1),
      makeNote('n3', 67, 3.0, 2),
    ];
    const scorer = new RhythmScorer(notes, { songTitle: 'Test Song' });

    // Perfect: +20ms (within +60ms late perfect)
    const h1 = scorer.gradeNoteInput(60, 1.02);
    expect(h1.rating).toBe('perfect');
    expect(h1.deltaMs).toBe(20);
    expect(h1.combo).toBe(1);

    // Great: -70ms (within -90ms early great)
    const h2 = scorer.gradeNoteInput(64, 1.93);
    expect(h2.rating).toBe('great');
    expect(h2.deltaMs).toBe(-70);
    expect(h2.combo).toBe(2);

    // Good: +175ms (within +220ms widened late good)
    const h3 = scorer.gradeNoteInput(67, 3.175);
    expect(h3.rating).toBe('good');
    expect(h3.deltaMs).toBe(175);
    expect(h3.combo).toBe(3);

    const snap = scorer.getSnapshot();
    expect(snap.perfectCount).toBe(1);
    expect(snap.greatCount).toBe(1);
    expect(snap.goodCount).toBe(1);
    expect(snap.missCount).toBe(0);
    expect(snap.maxCombo).toBe(3);
    expect(snap.score).toBe(600);
    expect(snap.accuracyPct).toBeCloseTo(83.3, 1);
  });

  it('keeps early windows strictly unchanged while widening only the late side in Normal mode', () => {
    const notes = [
      makeNote('e1', 60, 1.0, 1),
      makeNote('e2', 62, 2.0, 1),
      makeNote('e3', 64, 3.0, 1),
      makeNote('e4', 65, 4.0, 1),
      makeNote('l1', 67, 5.0, 2),
      makeNote('l2', 69, 6.0, 2),
      makeNote('l3', 71, 7.0, 2),
    ];
    const scorer = new RhythmScorer(notes, { strictness: 'normal' });

    // Early side stays strictly -45 / -90 / -140
    expect(scorer.gradeNoteInput(60, 0.955).rating).toBe('perfect'); // -45ms
    expect(scorer.gradeNoteInput(62, 1.95).rating).toBe('great'); // -50ms (would be perfect if early had widened)
    expect(scorer.gradeNoteInput(64, 2.86).rating).toBe('good'); // -140ms
    expect(scorer.gradeNoteInput(65, 3.85).rating).toBe('wrong'); // -150ms early -> out of window

    // Late side is widened to +60 / +125 / +220
    expect(scorer.gradeNoteInput(67, 5.055).rating).toBe('perfect'); // +55ms
    expect(scorer.gradeNoteInput(69, 6.115).rating).toBe('great'); // +115ms
    expect(scorer.gradeNoteInput(71, 7.21).rating).toBe('good'); // +210ms
  });

  it('supports Strict timing mode with symmetric ±45 / ±90 / ±140 windows', () => {
    const notes = [
      makeNote('s1', 60, 1.0, 1),
      makeNote('s2', 64, 2.0, 1),
    ];
    const scorer = new RhythmScorer(notes, { strictness: 'strict' });
    expect(scorer.gradeNoteInput(60, 1.055).rating).toBe('great'); // +55ms is great in strict, not perfect
    expect(scorer.gradeNoteInput(64, 2.135).rating).toBe('good'); // +135ms is good in strict
  });

  it('does not double-penalize a just-missed note as an extra WRONG NOTE', () => {
    const notes = [makeNote('n1', 60, 1.0, 1)];
    const scorer = new RhythmScorer(notes, { strictness: 'normal' });

    // Sweep expires the note right past +220ms lateGoodMs
    const missed = scorer.sweepMissedNotes(1.23);
    expect(missed).toHaveLength(1);
    expect(scorer.getNoteState('n1')).toBe('miss');

    // Player's finger lands at +260ms (within the missGraceMs tail after +220ms)
    const lateTap = scorer.gradeNoteInput(60, 1.26);
    expect(lateTap.rating).toBe('miss');
    expect(lateTap.noteId).toBe('n1');
    expect(scorer.getSnapshot().wrongNoteCount).toBe(0);
    expect(scorer.getSnapshot().missCount).toBe(1);
  });

  it('applies latencyOffsetMs accurately when grading', () => {
    const notes = [makeNote('n1', 60, 2.0, 1)];
    // User's audio/MIDI has +60ms system latency; input arrives 60ms late -> adjusted delta = 0ms
    const scorer = new RhythmScorer(notes, { latencyOffsetMs: 60 });
    const hit = scorer.gradeNoteInput(60, 2.06);
    expect(hit.rating).toBe('perfect');
    expect(hit.deltaMs).toBe(0);
  });

  it('keeps timing windows in real-world milliseconds under tempo scaling', () => {
    const notes = [makeNote('n1', 60, 1.0, 1)];
    const scorer = new RhythmScorer(notes, { tempoScale: 0.5 });
    // At 50% speed, 0.02s of song time equals 40ms of real time -> Perfect (<= 45ms/60ms)
    const hit = scorer.gradeNoteInput(60, 1.02, 0.5);
    expect(hit.rating).toBe('perfect');
    expect(hit.deltaMs).toBe(40);
  });

  it('detects wrong notes and resets combo', () => {
    const notes = [
      makeNote('n1', 60, 1.0, 1),
      makeNote('n2', 64, 2.0, 1),
    ];
    const scorer = new RhythmScorer(notes);
    scorer.gradeNoteInput(60, 1.0);
    expect(scorer.getSnapshot().combo).toBe(1);

    // Wrong pitch C#4 (61)
    const wrong = scorer.gradeNoteInput(61, 1.5);
    expect(wrong.rating).toBe('wrong');
    expect(wrong.noteId).toBeNull();
    expect(scorer.getSnapshot().combo).toBe(0);
    expect(scorer.getSnapshot().wrongNoteCount).toBe(1);
  });

  it('sweeps missed notes after lateGoodMs window passes and reports weak measures', () => {
    const notes = [
      makeNote('n1', 60, 1.0, 1),
      makeNote('n2', 64, 1.5, 1),
      makeNote('n3', 67, 2.5, 2),
      makeNote('n4', 72, 3.0, 2),
    ];
    const scorer = new RhythmScorer(notes, { songTitle: 'Bach Prelude' });

    // Hit both notes in measure 1 cleanly
    scorer.gradeNoteInput(60, 1.01);
    scorer.gradeNoteInput(64, 1.51);

    // Miss both notes in measure 2
    const missed = scorer.sweepMissedNotes(
      3.0 + (DEFAULT_TIMING_WINDOWS.lateGoodMs + 50) / 1000
    );
    expect(missed).toHaveLength(2);
    expect(missed.every((e) => e.rating === 'miss')).toBe(true);
    expect(scorer.getNoteState('n3')).toBe('miss');
    expect(scorer.getNoteState('n4')).toBe('miss');

    const telemetry = scorer.exportTelemetry();
    expect(telemetry.songTitle).toBe('Bach Prelude');
    expect(telemetry.weakMeasures).toContain(2);
    expect(telemetry.weakMeasures).not.toContain(1);
    expect(telemetry.measureBreakdown).toHaveLength(2);
    expect(telemetry.measureBreakdown[0].accuracyPct).toBe(100);
    expect(telemetry.measureBreakdown[1].accuracyPct).toBe(0);
    expect(TIMING_WINDOW_PRESETS.normal.lateGoodMs).toBeGreaterThan(
      TIMING_WINDOW_PRESETS.strict.lateGoodMs
    );
  });

  it('supports Wait Mode clean hits and exports timing bias', () => {
    const notes = [
      makeNote('n1', 60, 1.0, 1),
      makeNote('n2', 64, 1.0, 1),
    ];
    const scorer = new RhythmScorer(notes, { mode: 'wait' });
    const h1 = scorer.markWaitModeHit('n1', 60, 1);
    const h2 = scorer.markWaitModeHit('n2', 64, 1);

    expect(h1.rating).toBe('perfect');
    expect(h2.combo).toBe(2);

    const telemetry = scorer.exportTelemetry();
    expect(telemetry.mode).toBe('wait');
    expect(telemetry.accuracyPct).toBe(100);
    expect(telemetry.timingBias).toBe('on-time');
  });

  it('calculates early vs late timing bias correctly', () => {
    const notes = [
      makeNote('n1', 60, 1.0, 1),
      makeNote('n2', 64, 2.0, 1),
    ];
    const scorer = new RhythmScorer(notes);
    scorer.gradeNoteInput(60, 0.96); // -40ms
    scorer.gradeNoteInput(64, 1.97); // -30ms
    const telemetry = scorer.exportTelemetry();
    expect(telemetry.avgDeltaMs).toBe(-35);
    expect(telemetry.timingBias).toBe('early');
  });
});
