import { describe, it, expect } from 'vitest';
import { RhythmScorer, DEFAULT_TIMING_WINDOWS } from './rhythmScorer';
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
  it('grades Perfect, Great, and Good hits within default windows', () => {
    const notes = [
      makeNote('n1', 60, 1.0, 1),
      makeNote('n2', 64, 2.0, 1),
      makeNote('n3', 67, 3.0, 2),
    ];
    const scorer = new RhythmScorer(notes, { songTitle: 'Test Song' });

    // Perfect: +20ms
    const h1 = scorer.gradeNoteInput(60, 1.02);
    expect(h1.rating).toBe('perfect');
    expect(h1.deltaMs).toBe(20);
    expect(h1.combo).toBe(1);

    // Great: -70ms
    const h2 = scorer.gradeNoteInput(64, 1.93);
    expect(h2.rating).toBe('great');
    expect(h2.deltaMs).toBe(-70);
    expect(h2.combo).toBe(2);

    // Good: +120ms
    const h3 = scorer.gradeNoteInput(67, 3.12);
    expect(h3.rating).toBe('good');
    expect(h3.deltaMs).toBe(120);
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
    // At 50% speed, 0.02s of song time equals 40ms of real time -> Perfect (<= 45ms)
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

  it('sweeps missed notes after goodMs window passes and reports weak measures', () => {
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
    const missed = scorer.sweepMissedNotes(3.0 + (DEFAULT_TIMING_WINDOWS.goodMs + 50) / 1000);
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
