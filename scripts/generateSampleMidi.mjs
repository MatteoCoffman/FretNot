#!/usr/bin/env node
/**
 * Generates 10 authentic, expressive, 100% globally copyright-safe Standard MIDI Files (.mid)
 * in public/songs/ using @tonejs/midi, spanning Levels 1 to 5:
 *
 * Level 1 (Beginner):
 *  1. minuet-in-g-bach.mid        — Christian Petzold / Bach Notebook (d. 1733), 32 bars, 3/4, 112 BPM, G major
 *  2. ode-to-joy-beethoven.mid    — Ludwig van Beethoven (d. 1827), 16 bars, 4/4, 100 BPM, C major
 * Level 2 (Early Intermediate):
 *  3. gymnopedie-no-1-satie.mid   — Erik Satie (d. 1925), 39 bars, 3/4, 72 BPM, D major
 *  4. jazz-blues-in-f.mid         — TheoryCoach Original Etude, 24 bars, 4/4, 108 BPM, F major
 * Level 3 (Intermediate):
 *  5. bach-prelude-c-major.mid    — J.S. Bach (d. 1750), 35 bars Urtext, 4/4, 76 BPM, C major
 *  6. fur-elise-beethoven.mid     — Ludwig van Beethoven (d. 1827), 39 bars A-B-A-C-A, 3/8, 64 BPM (eighth=128), A minor
 *  7. midnight-ballad-c.mid       — TheoryCoach Original Etude, 33 bars AABA + Coda, 4/4, 88 BPM, C major
 * Level 4 (Upper Intermediate):
 *  8. moonlight-sonata-mvt1.mid   — Ludwig van Beethoven (d. 1827), 24 bars, 4/4 (triplets), 56 BPM, C# minor
 *  9. chopin-prelude-e-minor.mid  — Frédéric Chopin (d. 1849), 25 bars complete, 4/4 (2/2), 60 BPM, E minor
 * Level 5 (Advanced):
 * 10. the-entertainer-joplin.mid  — Scott Joplin (d. 1917), 36 bars (Intro + Strains A & B), 2/4, 84 BPM, C major
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pkg from '@tonejs/midi';

const { Midi } = pkg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_DIR = path.resolve(__dirname, '../public/songs');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// Remove legacy copyrighted-title filename if present
const legacyConfessinPath = path.join(OUTPUT_DIR, 'confessin-jazz-ballad.mid');
if (fs.existsSync(legacyConfessinPath)) {
  fs.unlinkSync(legacyConfessinPath);
}

const NOTE_MAP = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

function noteToMidi(name) {
  const m = /^([A-G])(#|b)?(-?\d+)$/.exec(name.trim());
  if (!m) {
    throw new Error(`Invalid note name: ${name}`);
  }
  const [, letter, accidental, octStr] = m;
  let semi = NOTE_MAP[letter];
  if (accidental === '#') semi += 1;
  if (accidental === 'b') semi -= 1;
  const octave = parseInt(octStr, 10);
  return (octave + 1) * 12 + semi;
}

function clampVel(v) {
  return Math.max(0.15, Math.min(0.98, v));
}

/**
 * Create a clean 2-track piano Midi instance with tempo, time signature, and key signature.
 * Note: For minor keys in SMF, pass the relative major key name (e.g. 'C' for A minor,
 * 'G' for E minor, 'E' for C# minor) with scale: 'minor'.
 */
function createPianoMidi({ name, bpm, timeSignature, key, scale = 'major' }) {
  const midi = new Midi();
  midi.name = name;
  midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature });
  if (key) {
    midi.header.keySignatures.push({ ticks: 0, key, scale });
  }

  const rhTrack = midi.addTrack();
  rhTrack.name = 'Right Hand';
  rhTrack.instrument.number = 0; // Acoustic Grand Piano
  rhTrack.channel = 0;

  const lhTrack = midi.addTrack();
  lhTrack.name = 'Left Hand';
  lhTrack.instrument.number = 0; // Acoustic Grand Piano
  lhTrack.channel = 1;

  return { midi, rhTrack, lhTrack, ppq: midi.header.ppq };
}

/**
 * Writes the SMF bytes to disk, correcting @tonejs/midi's upstream keySignature
 * encoding offset bug (it writes keyIndex + 7 instead of keyIndex - 7) so the
 * emitted FF 59 02 <sf> <mi> meta event is 100% Standard MIDI File compliant.
 */
function writeMidiFile(midi, filename, measures) {
  const bytes = Uint8Array.from(midi.toArray());
  for (let i = 0; i < bytes.length - 4; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x59 && bytes[i + 2] === 0x02) {
      bytes[i + 3] = (bytes[i + 3] - 14) & 0xff;
    }
  }
  const outPath = path.join(OUTPUT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(bytes));
  return {
    file: filename,
    measures,
    rhNotes: midi.tracks[0].notes.length,
    lhNotes: midi.tracks[1].notes.length,
    durationSec: Number(midi.duration.toFixed(2)),
  };
}

function addNoteHelper(track, ppq, barTicks, bar, beatOffset, durBeats, noteName, velocity = 0.78, releaseGap = 14) {
  const startTick = Math.round((bar - 1) * barTicks + beatOffset * ppq);
  const durTicks = Math.max(48, Math.round(durBeats * ppq) - releaseGap);
  track.addNote({
    midi: noteToMidi(noteName),
    ticks: startTick,
    durationTicks: durTicks,
    velocity: clampVel(velocity),
  });
}

function addChordHelper(track, ppq, barTicks, bar, beatOffset, durBeats, noteNames, velocity = 0.65, releaseGap = 18) {
  const startTick = Math.round((bar - 1) * barTicks + beatOffset * ppq);
  const durTicks = Math.max(60, Math.round(durBeats * ppq) - releaseGap);
  noteNames.forEach((n, idx) => {
    const spread = idx === 0 ? 0.03 : idx === noteNames.length - 1 ? 0.02 : -0.02;
    track.addNote({
      midi: noteToMidi(n),
      ticks: startTick,
      durationTicks: durTicks,
      velocity: clampVel(velocity + spread),
    });
  });
}

// ============================================================================
// 1. Level 1 — Ode to Joy (Symphony No. 9), Ludwig van Beethoven (d. 1827)
//    16 bars, 4/4, 100 BPM, C major
// ============================================================================
function buildOdeToJoy() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Ode to Joy (Symphony No. 9)',
    bpm: 100,
    timeSignature: [4, 4],
    key: 'C',
    scale: 'major',
  });
  const barTicks = ppq * 4;
  const rh = (bar, beat, dur, n, v = 0.78) => addNoteHelper(rhTrack, ppq, barTicks, bar, beat, dur, n, v);
  const lh = (bar, beat, dur, notes, v = 0.62) => addChordHelper(lhTrack, ppq, barTicks, bar, beat, dur, notes, v);

  // Melody phrases (16 bars: A, A', B, A')
  const rhBars = [
    // Phrase A (bars 1-4)
    [[0, 1, 'E4', 0.76], [1, 1, 'E4', 0.74], [2, 1, 'F4', 0.78], [3, 1, 'G4', 0.82]],
    [[0, 1, 'G4', 0.82], [1, 1, 'F4', 0.78], [2, 1, 'E4', 0.76], [3, 1, 'D4', 0.74]],
    [[0, 1, 'C4', 0.76], [1, 1, 'C4', 0.74], [2, 1, 'D4', 0.78], [3, 1, 'E4', 0.80]],
    [[0, 1.5, 'E4', 0.80], [1.5, 0.5, 'D4', 0.72], [2, 2, 'D4', 0.74]],
    // Phrase A' (bars 5-8)
    [[0, 1, 'E4', 0.78], [1, 1, 'E4', 0.76], [2, 1, 'F4', 0.80], [3, 1, 'G4', 0.84]],
    [[0, 1, 'G4', 0.84], [1, 1, 'F4', 0.80], [2, 1, 'E4', 0.78], [3, 1, 'D4', 0.75]],
    [[0, 1, 'C4', 0.78], [1, 1, 'C4', 0.76], [2, 1, 'D4', 0.80], [3, 1, 'E4', 0.82]],
    [[0, 1.5, 'D4', 0.78], [1.5, 0.5, 'C4', 0.74], [2, 2, 'C4', 0.78]],
    // Phrase B (bars 9-12)
    [[0, 1, 'D4', 0.74], [1, 1, 'D4', 0.74], [2, 1, 'E4', 0.78], [3, 1, 'C4', 0.75]],
    [[0, 1, 'D4', 0.76], [1, 0.5, 'E4', 0.78], [1.5, 0.5, 'F4', 0.80], [2, 1, 'E4', 0.78], [3, 1, 'C4', 0.74]],
    [[0, 1, 'D4', 0.78], [1, 0.5, 'E4', 0.80], [1.5, 0.5, 'F4', 0.82], [2, 1, 'E4', 0.80], [3, 1, 'D4', 0.76]],
    [[0, 1, 'C4', 0.76], [1, 1, 'D4', 0.78], [2, 2, 'G3', 0.72]],
    // Phrase A' finale (bars 13-16)
    [[0, 1, 'E4', 0.82], [1, 1, 'E4', 0.80], [2, 1, 'F4', 0.84], [3, 1, 'G4', 0.88]],
    [[0, 1, 'G4', 0.88], [1, 1, 'F4', 0.84], [2, 1, 'E4', 0.82], [3, 1, 'D4', 0.78]],
    [[0, 1, 'C4', 0.82], [1, 1, 'C4', 0.80], [2, 1, 'D4', 0.84], [3, 1, 'E4', 0.86]],
    [[0, 1.5, 'D4', 0.82], [1.5, 0.5, 'C4', 0.78], [2, 2, 'C4', 0.84]],
  ];

  // Simple beginner LH open-5th & bass foundation
  const lhBars = [
    [[0, 2, ['C3', 'G3'], 0.62], [2, 2, ['C3', 'G3'], 0.58]],
    [[0, 2, ['G2', 'G3'], 0.60], [2, 2, ['G2', 'D3'], 0.58]],
    [[0, 2, ['C3', 'G3'], 0.62], [2, 2, ['A2', 'E3'], 0.58]],
    [[0, 4, ['G2', 'D3'], 0.62]],
    [[0, 2, ['C3', 'G3'], 0.64], [2, 2, ['C3', 'G3'], 0.60]],
    [[0, 2, ['G2', 'G3'], 0.62], [2, 2, ['G2', 'D3'], 0.60]],
    [[0, 2, ['C3', 'G3'], 0.64], [2, 2, ['F2', 'C3'], 0.62]],
    [[0, 2, ['G2', 'D3'], 0.62], [2, 2, ['C3', 'G3'], 0.64]],
    [[0, 2, ['G2', 'D3'], 0.60], [2, 2, ['C3', 'G3'], 0.60]],
    [[0, 2, ['G2', 'D3'], 0.60], [2, 2, ['C3', 'G3'], 0.60]],
    [[0, 2, ['G2', 'D3'], 0.62], [2, 2, ['G2', 'F3'], 0.62]],
    [[0, 2, ['A2', 'E3'], 0.60], [2, 2, ['G2', 'D3'], 0.62]],
    [[0, 2, ['C3', 'G3'], 0.66], [2, 2, ['C3', 'G3'], 0.64]],
    [[0, 2, ['G2', 'G3'], 0.66], [2, 2, ['B2', 'G3'], 0.64]],
    [[0, 2, ['C3', 'G3'], 0.66], [2, 2, ['A2', 'E3'], 0.64]],
    [[0, 2, ['G2', 'D3'], 0.64], [2, 2, ['C3', 'G3'], 0.68]],
  ];

  rhBars.forEach((events, i) => {
    events.forEach(([beat, dur, note, vel]) => rh(i + 1, beat, dur, note, vel));
  });
  lhBars.forEach((events, i) => {
    events.forEach(([beat, dur, notes, vel]) => lh(i + 1, beat, dur, notes, vel));
  });

  return writeMidiFile(midi, 'ode-to-joy-beethoven.mid', 16);
}

// ============================================================================
// 2. Level 1 — Minuet in G Major (BWV Anh. 114), Christian Petzold (d. 1733)
//    Complete 32 bars, 3/4, 112 BPM, G major — authentic two-voice counterpoint
// ============================================================================
function buildMinuetInG() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Minuet in G Major (BWV Anh. 114)',
    bpm: 112,
    timeSignature: [3, 4],
    key: 'G',
    scale: 'major',
  });
  const barTicks = ppq * 3;
  const rh = (bar, beat, dur, n, v = 0.78) => addNoteHelper(rhTrack, ppq, barTicks, bar, beat, dur, n, v);
  const lh = (bar, beat, dur, n, v = 0.66) => addNoteHelper(lhTrack, ppq, barTicks, bar, beat, dur, n, v);

  // [barNumber]: RH events [beat, dur, note, vel], LH events [beat, dur, note, vel]
  const bars = [
    // ---- Section A (Bars 1-16) ----
    {
      rh: [[0, 1, 'D5', 0.80], [1, 0.5, 'G4', 0.72], [1.5, 0.5, 'A4', 0.74], [2, 0.5, 'B4', 0.76], [2.5, 0.5, 'C5', 0.78]],
      lh: [[0, 2, 'G3', 0.68], [0, 2, 'B3', 0.60], [2, 1, 'A3', 0.64]],
    },
    {
      rh: [[0, 1, 'D5', 0.82], [1, 1, 'G4', 0.72], [2, 1, 'G4', 0.70]],
      lh: [[0, 3, 'B3', 0.66]],
    },
    {
      rh: [[0, 1, 'E5', 0.82], [1, 0.5, 'C5', 0.74], [1.5, 0.5, 'D5', 0.76], [2, 0.5, 'E5', 0.78], [2.5, 0.5, 'F#5', 0.80]],
      lh: [[0, 3, 'C4', 0.66]],
    },
    {
      rh: [[0, 1, 'G5', 0.84], [1, 1, 'G4', 0.72], [2, 1, 'G4', 0.70]],
      lh: [[0, 3, 'B3', 0.66]],
    },
    {
      rh: [[0, 1, 'C5', 0.80], [1, 0.5, 'D5', 0.76], [1.5, 0.5, 'C5', 0.74], [2, 0.5, 'B4', 0.72], [2.5, 0.5, 'A4', 0.72]],
      lh: [[0, 3, 'A3', 0.66]],
    },
    {
      rh: [[0, 1, 'B4', 0.78], [1, 0.5, 'C5', 0.74], [1.5, 0.5, 'B4', 0.72], [2, 0.5, 'A4', 0.70], [2.5, 0.5, 'G4', 0.70]],
      lh: [[0, 3, 'G3', 0.66]],
    },
    {
      rh: [[0, 1, 'F#4', 0.76], [1, 0.5, 'G4', 0.74], [1.5, 0.5, 'A4', 0.76], [2, 0.5, 'B4', 0.78], [2.5, 0.5, 'G4', 0.74]],
      lh: [[0, 2, 'D3', 0.68], [2, 1, 'B3', 0.64]],
    },
    {
      rh: [[0, 3, 'A4', 0.78]],
      lh: [[0, 1, 'D3', 0.68], [1, 0.5, 'D4', 0.66], [1.5, 0.5, 'C4', 0.64], [2, 0.5, 'B3', 0.62], [2.5, 0.5, 'A3', 0.60]],
    },
    {
      rh: [[0, 1, 'D5', 0.80], [1, 0.5, 'G4', 0.72], [1.5, 0.5, 'A4', 0.74], [2, 0.5, 'B4', 0.76], [2.5, 0.5, 'C5', 0.78]],
      lh: [[0, 2, 'B3', 0.66], [2, 1, 'A3', 0.64]],
    },
    {
      rh: [[0, 1, 'D5', 0.82], [1, 1, 'G4', 0.72], [2, 1, 'G4', 0.70]],
      lh: [[0, 1, 'G3', 0.68], [1, 1, 'B3', 0.64], [2, 1, 'G3', 0.62]],
    },
    {
      rh: [[0, 1, 'E5', 0.84], [1, 0.5, 'C5', 0.76], [1.5, 0.5, 'D5', 0.78], [2, 0.5, 'E5', 0.80], [2.5, 0.5, 'F#5', 0.82]],
      lh: [[0, 3, 'C4', 0.68]],
    },
    {
      rh: [[0, 1, 'G5', 0.86], [1, 1, 'G4', 0.72], [2, 1, 'G4', 0.70]],
      lh: [[0, 1, 'B3', 0.68], [1, 0.5, 'C4', 0.66], [1.5, 0.5, 'B3', 0.64], [2, 0.5, 'A3', 0.62], [2.5, 0.5, 'G3', 0.62]],
    },
    {
      rh: [[0, 1, 'C5', 0.80], [1, 0.5, 'D5', 0.76], [1.5, 0.5, 'C5', 0.74], [2, 0.5, 'B4', 0.72], [2.5, 0.5, 'A4', 0.72]],
      lh: [[0, 3, 'A3', 0.66]],
    },
    {
      rh: [[0, 1, 'B4', 0.78], [1, 0.5, 'C5', 0.74], [1.5, 0.5, 'B4', 0.72], [2, 0.5, 'A4', 0.70], [2.5, 0.5, 'G4', 0.70]],
      lh: [[0, 3, 'G3', 0.66]],
    },
    {
      rh: [[0, 1, 'A4', 0.78], [1, 0.5, 'B4', 0.76], [1.5, 0.5, 'A4', 0.74], [2, 0.5, 'G4', 0.72], [2.5, 0.5, 'F#4', 0.74]],
      lh: [[0, 1, 'D3', 0.68], [1, 1, 'F#3', 0.66], [2, 1, 'D3', 0.64]],
    },
    {
      rh: [[0, 3, 'G4', 0.78]],
      lh: [[0, 1, 'G3', 0.68], [1, 1, 'D3', 0.64], [2, 1, 'G2', 0.66]],
    },

    // ---- Section B (Bars 17-32) ----
    {
      rh: [[0, 1, 'B5', 0.84], [1, 0.5, 'G5', 0.78], [1.5, 0.5, 'A5', 0.80], [2, 0.5, 'B5', 0.82], [2.5, 0.5, 'G5', 0.78]],
      lh: [[0, 3, 'G3', 0.68]],
    },
    {
      rh: [[0, 1, 'A5', 0.82], [1, 0.5, 'D5', 0.74], [1.5, 0.5, 'E5', 0.76], [2, 0.5, 'F#5', 0.78], [2.5, 0.5, 'D5', 0.74]],
      lh: [[0, 3, 'F#3', 0.66]],
    },
    {
      rh: [[0, 1, 'G5', 0.82], [1, 0.5, 'E5', 0.76], [1.5, 0.5, 'F#5', 0.78], [2, 0.5, 'G5', 0.80], [2.5, 0.5, 'D5', 0.74]],
      lh: [[0, 1, 'E3', 0.66], [1, 1, 'G3', 0.64], [2, 1, 'E3', 0.62]],
    },
    {
      rh: [[0, 1, 'C#5', 0.78], [1, 0.5, 'B4', 0.74], [1.5, 0.5, 'C#5', 0.76], [2, 1, 'A4', 0.72]],
      lh: [[0, 2, 'A3', 0.66], [2, 1, 'A2', 0.64]],
    },
    {
      rh: [[0, 0.5, 'A4', 0.72], [0.5, 0.5, 'B4', 0.74], [1, 0.5, 'C#5', 0.76], [1.5, 0.5, 'D5', 0.78], [2, 0.5, 'E5', 0.80], [2.5, 0.5, 'F#5', 0.82]],
      lh: [[0, 3, 'A3', 0.66]],
    },
    {
      rh: [[0, 1, 'G5', 0.84], [1, 1, 'F#5', 0.80], [2, 1, 'E5', 0.78]],
      lh: [[0, 1, 'G3', 0.66], [1, 1, 'D3', 0.66], [2, 1, 'A3', 0.66]],
    },
    {
      rh: [[0, 1, 'F#5', 0.80], [1, 1, 'A4', 0.74], [2, 1, 'C#5', 0.76]],
      lh: [[0, 1, 'D3', 0.68], [1, 1, 'F#3', 0.64], [2, 1, 'A3', 0.66]],
    },
    {
      rh: [[0, 3, 'D5', 0.80]],
      lh: [[0, 1, 'D3', 0.68], [1, 1, 'D4', 0.66], [2, 1, 'C4', 0.64]],
    },
    {
      rh: [[0, 1, 'D5', 0.80], [1, 0.5, 'G4', 0.74], [1.5, 0.5, 'F#4', 0.72], [2, 1, 'G4', 0.76]],
      lh: [[0, 1, 'B3', 0.66], [1, 1, 'D4', 0.64], [2, 1, 'B3', 0.62]],
    },
    {
      rh: [[0, 1, 'E5', 0.82], [1, 0.5, 'G4', 0.74], [1.5, 0.5, 'F#4', 0.72], [2, 1, 'G4', 0.76]],
      lh: [[0, 1, 'C4', 0.66], [1, 1, 'E4', 0.64], [2, 1, 'C4', 0.62]],
    },
    {
      rh: [[0, 1, 'D5', 0.80], [1, 1, 'C5', 0.76], [2, 1, 'B4', 0.74]],
      lh: [[0, 1, 'B3', 0.66], [1, 1, 'A3', 0.64], [2, 1, 'G3', 0.64]],
    },
    {
      rh: [[0, 0.5, 'A4', 0.74], [0.5, 0.5, 'G4', 0.72], [1, 0.5, 'F#4', 0.72], [1.5, 0.5, 'G4', 0.74], [2, 1, 'A4', 0.76]],
      lh: [[0, 2, 'D3', 0.68], [2, 1, 'D4', 0.64]],
    },
    {
      rh: [[0, 0.5, 'D4', 0.72], [0.5, 0.5, 'E4', 0.74], [1, 0.5, 'F#4', 0.76], [1.5, 0.5, 'G4', 0.78], [2, 0.5, 'A4', 0.80], [2.5, 0.5, 'B4', 0.82]],
      lh: [[0, 2, 'D3', 0.68], [2, 1, 'F#3', 0.64]],
    },
    {
      rh: [[0, 1, 'C5', 0.82], [1, 1, 'B4', 0.78], [2, 1, 'A4', 0.76]],
      lh: [[0, 1, 'E3', 0.66], [1, 1, 'G3', 0.64], [2, 1, 'F#3', 0.64]],
    },
    {
      rh: [[0, 0.5, 'B4', 0.78], [0.5, 0.5, 'D5', 0.80], [1, 1, 'G4', 0.76], [2, 1, 'F#4', 0.74]],
      lh: [[0, 1, 'G3', 0.68], [1, 1, 'B2', 0.66], [2, 1, 'D3', 0.68]],
    },
    {
      rh: [[0, 3, 'G4', 0.80]],
      lh: [[0, 3, 'G2', 0.70], [0, 3, 'G3', 0.64]],
    },
  ];

  bars.forEach((b, idx) => {
    const barNum = idx + 1;
    b.rh.forEach(([beat, dur, note, vel]) => rh(barNum, beat, dur, note, vel));
    b.lh.forEach(([beat, dur, note, vel]) => lh(barNum, beat, dur, note, vel));
  });

  return writeMidiFile(midi, 'minuet-in-g-bach.mid', 32);
}

// ============================================================================
// 3. Level 2 — Gymnopédie No. 1, Erik Satie (d. 1925)
//    39 bars (A + B sections), 3/4, 72 BPM, D major
// ============================================================================
function buildGymnopedieNo1() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Gymnopédie No. 1',
    bpm: 72,
    timeSignature: [3, 4],
    key: 'D',
    scale: 'major',
  });
  const barTicks = ppq * 3;
  const rh = (bar, beat, dur, n, v = 0.68) => addNoteHelper(rhTrack, ppq, barTicks, bar, beat, dur, n, v, 10);

  // Swaying waltz LH: deep bass on beat 1 (sustained 3 beats), warm triad/7th on beats 2-3
  function lhWaltz(bar, bass, chord, vel = 0.54) {
    addNoteHelper(lhTrack, ppq, barTicks, bar, 0, 3, bass, vel + 0.04, 16);
    addChordHelper(lhTrack, ppq, barTicks, bar, 1, 2, chord, vel, 18);
  }

  const W = {
    Gmaj7: ['G2', ['B3', 'D4', 'F#4']],
    Dmaj7: ['D2', ['A3', 'C#4', 'F#4']],
    Fsm7:  ['F#2', ['A3', 'C#4', 'F#4']],
    Bm7:   ['B2', ['B3', 'D4', 'F#4']],
    Em:    ['E2', ['G3', 'B3', 'E4']],
    Em7:   ['E2', ['G3', 'B3', 'D4']],
    Dm7:   ['D2', ['A3', 'C4', 'F4']],
    Gmaj:  ['G2', ['B3', 'D4', 'G4']],
    G7:    ['G2', ['B3', 'D4', 'F4']],
    Am:    ['A2', ['A3', 'C4', 'E4']],
    Cmaj:  ['C3', ['G3', 'C4', 'E4']],
    Fmaj:  ['F2', ['A3', 'C4', 'F4']],
    A7:    ['A2', ['G3', 'C#4', 'E4']],
    Dmaj:  ['D2', ['A3', 'D4', 'F#4']],
  };

  // 39-bar harmonic roadmap (A section bars 1-21, B section bars 22-39)
  const harmony = [
    // Bars 1-4: Iconic swaying intro
    W.Gmaj7, W.Dmaj7, W.Gmaj7, W.Dmaj7,
    // Bars 5-12: Main theme phrase 1
    W.Gmaj7, W.Dmaj7, W.Gmaj7, W.Dmaj7,
    W.Gmaj7, W.Dmaj7, W.Gmaj7, W.Dmaj7,
    // Bars 13-21: Main theme phrase 2 + F#m/Bm/Em turn
    W.Gmaj7, W.Dmaj7, W.Gmaj7, W.Dmaj7,
    W.Fsm7,  W.Bm7,   W.Em,    W.Em7,   W.Em7,
    // Bars 22-39: Lyrical modal B-section & serene return
    W.Dm7,   W.Gmaj,  W.Am,    W.Dm7,
    W.G7,    W.Cmaj,  W.Dm7,   W.Gmaj,
    W.Am,    W.Em,    W.Am,    W.Dm7,
    W.Fmaj,  W.Em,    W.Dm7,   W.Em7,
    W.A7,    W.Dmaj,
  ];

  harmony.forEach(([bass, chord], idx) => {
    const bar = idx + 1;
    // Gentle swell in B section (bars 22-34), fading to ppp at bar 39
    let dyn = 0.52;
    if (bar >= 22 && bar <= 34) dyn = 0.57;
    if (bar >= 36) dyn = 0.50 - (bar - 36) * 0.02;
    lhWaltz(bar, bass, chord, dyn);
  });

  // Iconic lyrical RH melody
  // Bars 5-12 (Phrase 1)
  rh(5, 1, 1, 'F#5', 0.68); rh(5, 2, 1, 'A5', 0.72);
  rh(6, 0, 1, 'G5', 0.70);  rh(6, 1, 1, 'F#5', 0.66); rh(6, 2, 1, 'C#5', 0.64);
  rh(7, 0, 1, 'B4', 0.64);  rh(7, 1, 1, 'C#5', 0.66); rh(7, 2, 1, 'D5', 0.68);
  rh(8, 0, 3, 'A4', 0.65);
  rh(9, 0, 6, 'F#4', 0.60); // sustained serenely across bars 9-10
  rh(11, 0, 6, 'F#4', 0.55); // gentle echo across bars 11-12

  // Bars 13-21 (Phrase 2)
  rh(13, 1, 1, 'F#5', 0.70); rh(13, 2, 1, 'A5', 0.74);
  rh(14, 0, 1, 'G5', 0.72);  rh(14, 1, 1, 'F#5', 0.68); rh(14, 2, 1, 'C#5', 0.65);
  rh(15, 0, 1, 'B4', 0.66);  rh(15, 1, 1, 'C#5', 0.68); rh(15, 2, 1, 'D5', 0.70);
  rh(16, 0, 3, 'A4', 0.68);
  rh(17, 0, 3, 'C#5', 0.72);
  rh(18, 0, 3, 'F#5', 0.75);
  rh(19, 0, 3, 'E5', 0.68);
  rh(20, 0, 3, 'E5', 0.62);
  rh(21, 0, 3, 'E5', 0.58);

  // Bars 22-39 (Section B)
  rh(22, 0, 1, 'A4', 0.66); rh(22, 1, 1, 'B4', 0.68); rh(22, 2, 1, 'C5', 0.72);
  rh(23, 0, 1, 'E5', 0.76); rh(23, 1, 1, 'D5', 0.72); rh(23, 2, 1, 'B4', 0.68);
  rh(24, 0, 1, 'D5', 0.72); rh(24, 1, 1, 'C5', 0.68); rh(24, 2, 1, 'B4', 0.66);
  rh(25, 0, 3, 'D5', 0.70);

  rh(26, 0, 1, 'D5', 0.70); rh(26, 1, 1, 'E5', 0.74); rh(26, 2, 1, 'F5', 0.76);
  rh(27, 0, 1, 'G5', 0.78); rh(27, 1, 1, 'E5', 0.74); rh(27, 2, 1, 'C5', 0.70);
  rh(28, 0, 1, 'D5', 0.72); rh(28, 1, 1, 'E5', 0.74); rh(28, 2, 1, 'F5', 0.74);
  rh(29, 0, 3, 'D5', 0.68);

  rh(30, 0, 1, 'A4', 0.68); rh(30, 1, 1, 'B4', 0.70); rh(30, 2, 1, 'C5', 0.74);
  rh(31, 0, 1, 'E5', 0.78); rh(31, 1, 1, 'D5', 0.74); rh(31, 2, 1, 'B4', 0.70);
  rh(32, 0, 1, 'D5', 0.72); rh(32, 1, 1, 'C5', 0.70); rh(32, 2, 1, 'B4', 0.66);
  rh(33, 0, 3, 'D5', 0.70);

  rh(34, 0, 1, 'D5', 0.70); rh(34, 1, 1, 'E5', 0.72); rh(34, 2, 1, 'F5', 0.74);
  rh(35, 0, 1, 'G5', 0.72); rh(35, 1, 1, 'F5', 0.68); rh(35, 2, 1, 'E5', 0.66);
  rh(36, 0, 1, 'D5', 0.66); rh(36, 1, 1, 'C5', 0.64); rh(36, 2, 1, 'B4', 0.62);
  rh(37, 0, 3, 'A4', 0.60);
  rh(38, 0, 3, 'A4', 0.58);
  rh(39, 0, 3, 'D5', 0.56);

  return writeMidiFile(midi, 'gymnopedie-no-1-satie.mid', 39);
}

// ============================================================================
// 4. Level 2 — 12-Bar Jazz Blues in F, TheoryCoach Original Etude
//    24 bars (2 complete choruses), 4/4, 108 BPM, F major
// ============================================================================
function buildJazzBluesInF() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: '12-Bar Jazz Blues in F',
    bpm: 108,
    timeSignature: [4, 4],
    key: 'F',
    scale: 'major',
  });
  const barTicks = ppq * 4;
  const rh = (bar, beat, dur, n, v = 0.80) => addNoteHelper(rhTrack, ppq, barTicks, bar, beat, dur, n, v);
  const lh = (bar, beat, dur, notes, v = 0.64) => addChordHelper(lhTrack, ppq, barTicks, bar, beat, dur, notes, v);

  // Comfortable jazz shell voicings (Root + 3rd + 7th / 9th)
  const C = {
    F7:    ['F2', 'A2', 'Eb3'],
    Bb7:   ['Bb2', 'D3', 'Ab3'],
    Bdim7: ['B2', 'D3', 'F3', 'Ab3'],
    Cm7:   ['C3', 'Eb3', 'Bb3'],
    Am7:   ['A2', 'C3', 'G3'],
    D7:    ['D3', 'F#3', 'C4'],
    Gm7:   ['G2', 'Bb2', 'F3'],
    C9:    ['C3', 'E3', 'Bb3', 'D4'],
    F13:   ['F2', 'A2', 'Eb3', 'D4'],
  };

  function compBar(bar, chord1, chord2, style = 'charleston') {
    if (chord2) {
      lh(bar, 0, 1.5, chord1, 0.65);
      lh(bar, 2, 1.5, chord2, 0.63);
    } else if (style === 'charleston') {
      lh(bar, 0, 1.5, chord1, 0.66);
      lh(bar, 1.5, 2.0, chord1, 0.60);
    } else {
      lh(bar, 0, 2.0, chord1, 0.64);
      lh(bar, 2.5, 1.5, chord1, 0.62);
    }
  }

  // ---- CHORUS 1 (Bars 1-12): Classic head melody ----
  compBar(1, C.F7);
  compBar(2, C.Bb7);
  compBar(3, C.F7);
  compBar(4, C.Cm7, C.F7);
  compBar(5, C.Bb7);
  compBar(6, C.Bdim7);
  compBar(7, C.F7);
  compBar(8, C.Am7, C.D7);
  compBar(9, C.Gm7);
  compBar(10, C.C9);
  compBar(11, C.F7, C.D7);
  compBar(12, C.Gm7, C.C9);

  // Chorus 1 RH swinging blues riff melody
  // m1 (F7)
  rh(1, 0, 0.5, 'C5', 0.78); rh(1, 0.5, 0.5, 'Eb5', 0.82); rh(1, 1, 1.0, 'F5', 0.86);
  rh(1, 2.5, 0.5, 'Eb5', 0.78); rh(1, 3, 1.0, 'C5', 0.76);
  // m2 (Bb7)
  rh(2, 0, 1.5, 'D5', 0.82); rh(2, 1.5, 0.5, 'C5', 0.76); rh(2, 2, 1.0, 'Bb4', 0.78); rh(2, 3, 1.0, 'Ab4', 0.76);
  // m3 (F7)
  rh(3, 0, 1.5, 'A4', 0.82); rh(3, 1.5, 0.5, 'C5', 0.78); rh(3, 2, 2.0, 'F4', 0.76);
  // m4 (Cm7 -> F7)
  rh(4, 0, 1.0, 'G4', 0.76); rh(4, 1, 0.5, 'Bb4', 0.78); rh(4, 1.5, 0.5, 'C5', 0.80);
  rh(4, 2, 1.0, 'Eb5', 0.84); rh(4, 3, 1.0, 'D5', 0.80);
  // m5 (Bb7)
  rh(5, 0, 0.5, 'D5', 0.82); rh(5, 0.5, 0.5, 'F5', 0.84); rh(5, 1, 1.0, 'Ab5', 0.88);
  rh(5, 2.5, 0.5, 'F5', 0.82); rh(5, 3, 1.0, 'D5', 0.78);
  // m6 (Bdim7)
  rh(6, 0, 1.0, 'F5', 0.84); rh(6, 1, 0.5, 'Eb5', 0.80); rh(6, 1.5, 0.5, 'D5', 0.78);
  rh(6, 2, 1.0, 'B4', 0.80); rh(6, 3, 1.0, 'D5', 0.78);
  // m7 (F7)
  rh(7, 0, 1.5, 'C5', 0.82); rh(7, 1.5, 0.5, 'A4', 0.78); rh(7, 2, 2.0, 'F4', 0.76);
  // m8 (Am7 -> D7)
  rh(8, 0, 1.0, 'G4', 0.76); rh(8, 1, 1.0, 'A4', 0.80);
  rh(8, 2, 1.0, 'C5', 0.82); rh(8, 3, 1.0, 'F#4', 0.78);
  // m9 (Gm7)
  rh(9, 0, 1.0, 'G4', 0.80); rh(9, 1, 0.5, 'Bb4', 0.82); rh(9, 1.5, 0.5, 'D5', 0.84);
  rh(9, 2, 1.5, 'F5', 0.86); rh(9, 3.5, 0.5, 'D5', 0.80);
  // m10 (C9)
  rh(10, 0, 1.0, 'E5', 0.84); rh(10, 1, 0.5, 'D5', 0.80); rh(10, 1.5, 0.5, 'C5', 0.78);
  rh(10, 2, 1.0, 'Bb4', 0.80); rh(10, 3, 1.0, 'G4', 0.76);
  // m11 (F7 -> D7)
  rh(11, 0, 1.5, 'A4', 0.82); rh(11, 1.5, 0.5, 'C5', 0.80);
  rh(11, 2, 1.0, 'F#4', 0.78); rh(11, 3, 1.0, 'A4', 0.80);
  // m12 (Gm7 -> C9 turnaround)
  rh(12, 0, 1.0, 'Bb4', 0.80); rh(12, 1, 1.0, 'D5', 0.82);
  rh(12, 2, 1.0, 'E5', 0.84); rh(12, 3, 1.0, 'G5', 0.86);

  // ---- CHORUS 2 (Bars 13-24): Expressive solo chorus ----
  compBar(13, C.F7, null, 'sync');
  compBar(14, C.Bb7, null, 'charleston');
  compBar(15, C.F7, null, 'sync');
  compBar(16, C.Cm7, C.F7);
  compBar(17, C.Bb7, null, 'sync');
  compBar(18, C.Bdim7, null, 'charleston');
  compBar(19, C.F7, null, 'sync');
  compBar(20, C.Am7, C.D7);
  compBar(21, C.Gm7, null, 'charleston');
  compBar(22, C.C9, null, 'sync');
  compBar(23, C.F7, C.D7);
  lh(24, 0, 1.5, C.Gm7, 0.64);
  lh(24, 1.5, 0.5, C.C9, 0.66);
  lh(24, 2, 2.0, C.F13, 0.70);

  // m13 (F7 — blues climb)
  rh(13, 0, 0.5, 'A5', 0.86); rh(13, 0.5, 0.5, 'G5', 0.82); rh(13, 1, 0.5, 'F5', 0.84); rh(13, 1.5, 0.5, 'Eb5', 0.80);
  rh(13, 2, 1.0, 'C5', 0.82); rh(13, 3, 1.0, 'A4', 0.78);
  // m14 (Bb7)
  rh(14, 0, 0.5, 'Bb4', 0.80); rh(14, 0.5, 0.5, 'D5', 0.82); rh(14, 1, 0.5, 'F5', 0.84); rh(14, 1.5, 0.5, 'Ab5', 0.86);
  rh(14, 2, 1.5, 'G5', 0.84); rh(14, 3.5, 0.5, 'F5', 0.80);
  // m15 (F7)
  rh(15, 0, 1.0, 'Eb5', 0.82); rh(15, 1, 0.5, 'D5', 0.78); rh(15, 1.5, 0.5, 'C5', 0.80);
  rh(15, 2, 1.0, 'A4', 0.78); rh(15, 3, 1.0, 'C5', 0.80);
  // m16 (Cm7 -> F7)
  rh(16, 0, 0.5, 'Eb5', 0.82); rh(16, 0.5, 0.5, 'D5', 0.80); rh(16, 1, 0.5, 'C5', 0.78); rh(16, 1.5, 0.5, 'Bb4', 0.78);
  rh(16, 2, 1.0, 'A4', 0.80); rh(16, 3, 0.5, 'C5', 0.80); rh(16, 3.5, 0.5, 'Eb5', 0.84);
  // m17 (Bb7 — blues bend motif)
  rh(17, 0, 1.0, 'F5', 0.86); rh(17, 1, 0.5, 'E5', 0.82); rh(17, 1.5, 0.5, 'F5', 0.86);
  rh(17, 2, 1.0, 'Ab5', 0.88); rh(17, 3, 1.0, 'F5', 0.82);
  // m18 (Bdim7)
  rh(18, 0, 0.5, 'G5', 0.84); rh(18, 0.5, 0.5, 'F5', 0.82); rh(18, 1, 0.5, 'D5', 0.80); rh(18, 1.5, 0.5, 'B4', 0.78);
  rh(18, 2, 1.0, 'D5', 0.82); rh(18, 3, 1.0, 'F5', 0.84);
  // m19 (F7)
  rh(19, 0, 1.0, 'E5', 0.82); rh(19, 1, 0.5, 'Eb5', 0.82); rh(19, 1.5, 0.5, 'C5', 0.80);
  rh(19, 2, 1.5, 'A4', 0.80); rh(19, 3.5, 0.5, 'C5', 0.78);
  // m20 (Am7 -> D7)
  rh(20, 0, 1.0, 'E5', 0.82); rh(20, 1, 0.5, 'D5', 0.80); rh(20, 1.5, 0.5, 'C5', 0.78);
  rh(20, 2, 1.0, 'A4', 0.80); rh(20, 3, 1.0, 'C5', 0.82);
  // m21 (Gm7)
  rh(21, 0, 0.5, 'D5', 0.84); rh(21, 0.5, 0.5, 'F5', 0.86); rh(21, 1, 0.5, 'A5', 0.88); rh(21, 1.5, 0.5, 'G5', 0.84);
  rh(21, 2, 1.0, 'F5', 0.82); rh(21, 3, 1.0, 'D5', 0.80);
  // m22 (C9)
  rh(22, 0, 0.5, 'E5', 0.84); rh(22, 0.5, 0.5, 'G5', 0.86); rh(22, 1, 0.5, 'Bb5', 0.88); rh(22, 1.5, 0.5, 'G5', 0.84);
  rh(22, 2, 1.0, 'E5', 0.82); rh(22, 3, 1.0, 'D5', 0.80);
  // m23 (F7 -> D7)
  rh(23, 0, 1.0, 'C5', 0.82); rh(23, 1, 0.5, 'B4', 0.80); rh(23, 1.5, 0.5, 'Bb4', 0.80);
  rh(23, 2, 1.0, 'A4', 0.80); rh(23, 3, 1.0, 'F#4', 0.78);
  // m24 (Gm7 -> C9 -> F13 crisp ending)
  rh(24, 0, 1.0, 'G4', 0.80); rh(24, 1, 0.5, 'Bb4', 0.82); rh(24, 1.5, 0.5, 'E5', 0.84);
  addChordHelper(rhTrack, ppq, barTicks, 24, 2, 2.0, ['G4', 'D5', 'F5'], 0.84);

  return writeMidiFile(midi, 'jazz-blues-in-f.mid', 24);
}

// ============================================================================
// 5. Level 3 — J.S. Bach — Prelude in C Major, BWV 846 (Complete 35 measures, Urtext)
// ============================================================================
function buildBachPrelude() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Prelude in C Major (BWV 846)',
    bpm: 76,
    timeSignature: [4, 4],
    key: 'C',
    scale: 'major',
  });

  const sixteenthTicks = ppq / 4; // 120 ticks
  const measureTicks = ppq * 4;   // 1920 ticks

  // Urtext 5-note broken chord patterns for measures 1..32
  // [LH bass, LH tenor, RH1, RH2, RH3]
  const measures1to32 = [
    ['C4', 'E4', 'G4', 'C5', 'E5'],   // 1: C
    ['C4', 'D4', 'A4', 'D5', 'F5'],   // 2: Dm7/C
    ['B3', 'D4', 'G4', 'D5', 'F5'],   // 3: G7/B
    ['C4', 'E4', 'G4', 'C5', 'E5'],   // 4: C
    ['C4', 'E4', 'A4', 'E5', 'A5'],   // 5: Am/C
    ['C4', 'D4', 'F#4', 'A4', 'D5'],  // 6: D7/C
    ['B3', 'D4', 'G4', 'D5', 'G5'],   // 7: G/B
    ['B3', 'C4', 'E4', 'G4', 'C5'],   // 8: Cmaj7/B
    ['A3', 'C4', 'E4', 'G4', 'C5'],   // 9: Am7
    ['D3', 'A3', 'D4', 'F#4', 'C5'],  // 10: D7
    ['G3', 'B3', 'D4', 'G4', 'B4'],   // 11: G
    ['G3', 'Bb3', 'E4', 'G4', 'C#5'], // 12: C#dim7/G
    ['F3', 'A3', 'D4', 'A4', 'D5'],   // 13: Dm/F
    ['F3', 'Ab3', 'D4', 'F4', 'B4'],  // 14: Bdim7/F
    ['E3', 'G3', 'C4', 'G4', 'C5'],   // 15: C/E
    ['E3', 'F3', 'A3', 'C4', 'F4'],   // 16: Fmaj7/E
    ['D3', 'F3', 'A3', 'C4', 'F4'],   // 17: Dm7
    ['G2', 'D3', 'G3', 'B3', 'F4'],   // 18: G7
    ['C3', 'E3', 'G3', 'C4', 'E4'],   // 19: C
    ['C3', 'G3', 'Bb3', 'C4', 'E4'],  // 20: C7
    ['F2', 'F3', 'A3', 'C4', 'E4'],   // 21: Fmaj7
    ['F#2', 'C3', 'A3', 'C4', 'Eb4'], // 22: F#dim7
    ['Ab2', 'F3', 'B3', 'C4', 'D4'],  // 23: Ab/Bdim7 (Urtext m.23)
    ['G2', 'F3', 'G3', 'B3', 'D4'],   // 24: G7 (pedal point begins)
    ['G2', 'E3', 'G3', 'C4', 'E4'],   // 25: C/G
    ['G2', 'D3', 'G3', 'C4', 'F4'],   // 26: G7sus4
    ['G2', 'D3', 'G3', 'B3', 'F4'],   // 27: G7
    ['G2', 'Eb3', 'A3', 'C4', 'F#4'], // 28: F#dim7/G
    ['G2', 'E3', 'G3', 'C4', 'G4'],   // 29: C/G
    ['G2', 'D3', 'G3', 'C4', 'F4'],   // 30: G7sus4
    ['G2', 'D3', 'G3', 'B3', 'F4'],   // 31: G7
    ['C2', 'C3', 'G3', 'Bb3', 'E4'],  // 32: C7/C
  ];

  function phraseDynamic(measureIndex) {
    if (measureIndex < 7) return 0.62 + measureIndex * 0.025;
    if (measureIndex < 15) return 0.72 - (measureIndex - 7) * 0.012;
    if (measureIndex < 20) return 0.62 + (measureIndex - 15) * 0.015;
    if (measureIndex < 29) return 0.68 + (measureIndex - 20) * 0.018;
    return 0.80 - (measureIndex - 29) * 0.025;
  }

  measures1to32.forEach((chord, idx) => {
    const baseTick = idx * measureTicks;
    const dyn = phraseDynamic(idx);
    const [n1, n2, n3, n4, n5] = chord.map(noteToMidi);

    for (let half = 0; half < 2; half++) {
      const halfTick = baseTick + half * 8 * sixteenthTicks;
      const halfScale = half === 0 ? 1.0 : 0.94;

      lhTrack.addNote({
        midi: n1,
        ticks: halfTick,
        durationTicks: 8 * sixteenthTicks - 12,
        velocity: Math.min(0.95, dyn * halfScale * 1.02),
      });
      lhTrack.addNote({
        midi: n2,
        ticks: halfTick + 1 * sixteenthTicks,
        durationTicks: 7 * sixteenthTicks - 12,
        velocity: Math.min(0.9, dyn * halfScale * 0.84),
      });

      const rhSeq = [n3, n4, n5, n3, n4, n5];
      const rhVelShape = [0.80, 0.86, 0.94, 0.78, 0.84, 0.90];
      rhSeq.forEach((midiNum, step) => {
        rhTrack.addNote({
          midi: midiNum,
          ticks: halfTick + (2 + step) * sixteenthTicks,
          durationTicks: Math.round(sixteenthTicks * 1.15),
          velocity: Math.min(0.95, dyn * halfScale * rhVelShape[step]),
        });
      });
    }
  });

  // Measure 33 (index 32)
  {
    const baseTick = 32 * measureTicks;
    const dyn = phraseDynamic(32);
    lhTrack.addNote({
      midi: noteToMidi('C2'),
      ticks: baseTick,
      durationTicks: 16 * sixteenthTicks - 12,
      velocity: dyn * 1.02,
    });
    lhTrack.addNote({
      midi: noteToMidi('C3'),
      ticks: baseTick + sixteenthTicks,
      durationTicks: 15 * sixteenthTicks - 12,
      velocity: dyn * 0.86,
    });
    const m33Rh = [
      'F3', 'A3', 'C4', 'F4',
      'C4', 'A3', 'C4', 'A3',
      'F3', 'A3', 'F3', 'D3',
      'F3', 'D3',
    ];
    m33Rh.forEach((noteName, i) => {
      rhTrack.addNote({
        midi: noteToMidi(noteName),
        ticks: baseTick + (2 + i) * sixteenthTicks,
        durationTicks: Math.round(sixteenthTicks * 1.15),
        velocity: Math.min(0.92, dyn * (0.82 + (i === 3 ? 0.12 : 0) - i * 0.01)),
      });
    });
  }

  // Measure 34 (index 33)
  {
    const baseTick = 33 * measureTicks;
    const dyn = phraseDynamic(33);
    lhTrack.addNote({
      midi: noteToMidi('C2'),
      ticks: baseTick,
      durationTicks: 16 * sixteenthTicks - 12,
      velocity: dyn * 1.04,
    });
    lhTrack.addNote({
      midi: noteToMidi('B2'),
      ticks: baseTick + sixteenthTicks,
      durationTicks: 15 * sixteenthTicks - 12,
      velocity: dyn * 0.88,
    });
    const m34Rh = [
      'G4', 'B4', 'D5', 'F5',
      'D5', 'B4', 'D5', 'B4',
      'G4', 'B4', 'D4', 'F4',
      'E4', 'D4',
    ];
    m34Rh.forEach((noteName, i) => {
      rhTrack.addNote({
        midi: noteToMidi(noteName),
        ticks: baseTick + (2 + i) * sixteenthTicks,
        durationTicks: Math.round(sixteenthTicks * 1.15),
        velocity: Math.min(0.94, dyn * (0.88 + (i === 3 ? 0.10 : 0) - i * 0.014)),
      });
    });
  }

  // Measure 35 (index 34)
  {
    const baseTick = 34 * measureTicks;
    ['C2', 'C3'].forEach((noteName, i) => {
      lhTrack.addNote({
        midi: noteToMidi(noteName),
        ticks: baseTick,
        durationTicks: measureTicks,
        velocity: i === 0 ? 0.78 : 0.70,
      });
    });
    ['E4', 'G4', 'C5'].forEach((noteName, i) => {
      rhTrack.addNote({
        midi: noteToMidi(noteName),
        ticks: baseTick,
        durationTicks: measureTicks,
        velocity: 0.70 + i * 0.04,
      });
    });
  }

  return writeMidiFile(midi, 'bach-prelude-c-major.mid', 35);
}

// ============================================================================
// 6. Level 3 — Für Elise (WoO 59), Ludwig van Beethoven (d. 1827)
//    39 bars (A - B(C maj) - A - C(F/C maj) - A), 3/8, 64 BPM (eighth = 128 BPM), A minor
// ============================================================================
function buildFurElise() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Für Elise (WoO 59)',
    bpm: 64, // Quarter = 64 BPM => Eighth-note pulse = 128 BPM (authentic Poco moto in 3/8)
    timeSignature: [3, 8],
    key: 'C',
    scale: 'minor', // A minor (0 sharps/flats)
  });

  const sixteenth = ppq / 4; // 120 ticks
  const barTicks = sixteenth * 6; // 720 ticks = 3/8 measure

  function rh16(bar, slot, durSlots, noteName, vel = 0.76) {
    rhTrack.addNote({
      midi: noteToMidi(noteName),
      ticks: (bar - 1) * barTicks + slot * sixteenth,
      durationTicks: Math.max(48, durSlots * sixteenth - 10),
      velocity: clampVel(vel),
    });
  }

  function lh16(bar, slot, durSlots, noteName, vel = 0.62) {
    lhTrack.addNote({
      midi: noteToMidi(noteName),
      ticks: (bar - 1) * barTicks + slot * sixteenth,
      durationTicks: Math.max(48, durSlots * sixteenth - 10),
      velocity: clampVel(vel),
    });
  }

  function lhArp(bar, n1, n2, n3, vel = 0.62) {
    lh16(bar, 0, 2, n1, vel + 0.04);
    lh16(bar, 1, 2, n2, vel);
    lh16(bar, 2, 2, n3, vel - 0.02);
  }

  // Reusable 8-bar iconic A-minor section (bars startBar .. startBar+7)
  function writeASection(startBar, ending) {
    // Bar +0: E5 D#5 E5 B4 D5 C5
    ['E5', 'D#5', 'E5', 'B4', 'D5', 'C5'].forEach((n, i) => rh16(startBar, i, 1, n, 0.78 - i * 0.01));
    // Bar +1: A4 (dur 2), rest, C4 E4 A4 | LH A2 E3 A3
    rh16(startBar + 1, 0, 2, 'A4', 0.74);
    rh16(startBar + 1, 3, 1, 'C4', 0.68);
    rh16(startBar + 1, 4, 1, 'E4', 0.72);
    rh16(startBar + 1, 5, 1, 'A4', 0.76);
    lhArp(startBar + 1, 'A2', 'E3', 'A3', 0.62);
    // Bar +2: B4 (dur 2), rest, E4 G#4 B4 | LH E2 E3 G#3
    rh16(startBar + 2, 0, 2, 'B4', 0.78);
    rh16(startBar + 2, 3, 1, 'E4', 0.68);
    rh16(startBar + 2, 4, 1, 'G#4', 0.72);
    rh16(startBar + 2, 5, 1, 'B4', 0.76);
    lhArp(startBar + 2, 'E2', 'E3', 'G#3', 0.62);
    // Bar +3: C5 (dur 2), rest, E4 E5 D#5 | LH A2 E3 A3
    rh16(startBar + 3, 0, 2, 'C5', 0.80);
    rh16(startBar + 3, 3, 1, 'E4', 0.68);
    rh16(startBar + 3, 4, 1, 'E5', 0.76);
    rh16(startBar + 3, 5, 1, 'D#5', 0.74);
    lhArp(startBar + 3, 'A2', 'E3', 'A3', 0.62);
    // Bar +4: E5 D#5 E5 B4 D5 C5
    ['E5', 'D#5', 'E5', 'B4', 'D5', 'C5'].forEach((n, i) => rh16(startBar + 4, i, 1, n, 0.78 - i * 0.01));
    // Bar +5: A4 (dur 2), rest, C4 E4 A4 | LH A2 E3 A3
    rh16(startBar + 5, 0, 2, 'A4', 0.74);
    rh16(startBar + 5, 3, 1, 'C4', 0.68);
    rh16(startBar + 5, 4, 1, 'E4', 0.72);
    rh16(startBar + 5, 5, 1, 'A4', 0.76);
    lhArp(startBar + 5, 'A2', 'E3', 'A3', 0.62);
    // Bar +6: B4 (dur 2), rest, E4 C5 B4 | LH E2 E3 G#3
    rh16(startBar + 6, 0, 2, 'B4', 0.78);
    rh16(startBar + 6, 3, 1, 'E4', 0.68);
    rh16(startBar + 6, 4, 1, 'C5', 0.78);
    rh16(startBar + 6, 5, 1, 'B4', 0.74);
    lhArp(startBar + 6, 'E2', 'E3', 'G#3', 0.62);
    // Bar +7: ending
    lhArp(startBar + 7, 'A2', 'E3', 'A3', 0.62);
    if (ending === 'toB') {
      rh16(startBar + 7, 0, 2, 'A4', 0.76);
      rh16(startBar + 7, 3, 1, 'B4', 0.74);
      rh16(startBar + 7, 4, 1, 'C5', 0.76);
      rh16(startBar + 7, 5, 1, 'D5', 0.78);
    } else if (ending === 'toF') {
      rh16(startBar + 7, 0, 2, 'A4', 0.76);
      rh16(startBar + 7, 3, 1, 'C5', 0.74);
      rh16(startBar + 7, 4, 1, 'D5', 0.76);
      rh16(startBar + 7, 5, 1, 'E5', 0.78);
    } else {
      // Final serene A minor cadence
      rh16(startBar + 7, 0, 6, 'A4', 0.72);
      lh16(startBar + 7, 0, 6, 'A2', 0.66);
      lh16(startBar + 7, 1, 5, 'E3', 0.60);
      lh16(startBar + 7, 2, 4, 'A3', 0.58);
    }
  }

  // Bar 1: Iconic pickup (E5 D#5)
  rh16(1, 4, 1, 'E5', 0.74);
  rh16(1, 5, 1, 'D#5', 0.72);

  // Bars 2-9: Section A1
  writeASection(2, 'toB');

  // Bars 10-15: Section B (C major -> G major -> A minor -> E major octave echoes)
  // Bar 10 (C)
  lhArp(10, 'C3', 'G3', 'C4', 0.64);
  rh16(10, 0, 3, 'E5', 0.82); rh16(10, 3, 1, 'G4', 0.72); rh16(10, 4, 1, 'F5', 0.80); rh16(10, 5, 1, 'E5', 0.76);
  // Bar 11 (G)
  lhArp(11, 'G2', 'G3', 'B3', 0.64);
  rh16(11, 0, 3, 'D5', 0.80); rh16(11, 3, 1, 'F4', 0.70); rh16(11, 4, 1, 'E5', 0.78); rh16(11, 5, 1, 'D5', 0.74);
  // Bar 12 (Am)
  lhArp(12, 'A2', 'E3', 'A3', 0.64);
  rh16(12, 0, 3, 'C5', 0.80); rh16(12, 3, 1, 'E4', 0.70); rh16(12, 4, 1, 'D5', 0.78); rh16(12, 5, 1, 'C5', 0.74);
  // Bar 13 (E major + octave echo)
  lhArp(13, 'E2', 'E3', 'E4', 0.64);
  rh16(13, 0, 2, 'B4', 0.78); rh16(13, 3, 1, 'E4', 0.68); rh16(13, 4, 1, 'E5', 0.74);
  // Bar 14 (E octave climb)
  lh16(14, 0, 2, 'E3', 0.58);
  rh16(14, 0, 1, 'E5', 0.74); rh16(14, 1, 1, 'E6', 0.78); rh16(14, 4, 1, 'D#5', 0.72); rh16(14, 5, 1, 'E5', 0.74);
  // Bar 15 (chromatic E5-D#5 suspension back to A2)
  lh16(15, 0, 3, 'E2', 0.56);
  rh16(15, 0, 1, 'D#5', 0.72); rh16(15, 1, 1, 'E5', 0.74); rh16(15, 2, 1, 'D#5', 0.72);
  rh16(15, 3, 1, 'E5', 0.74); rh16(15, 4, 1, 'E5', 0.76); rh16(15, 5, 1, 'D#5', 0.74);

  // Bars 16-23: Section A2 (return to A minor -> leads into F major lyrical episode)
  writeASection(16, 'toF');

  // Bars 24-31: F Major / C Major lyrical cantabile B-episode
  // Bar 24 (F major)
  ['F2', 'C3', 'A3', 'C3', 'F2', 'C3'].forEach((n, i) => lh16(24, i, 1, n, 0.58 + (i === 0 ? 0.05 : 0)));
  rh16(24, 0, 3, 'F5', 0.80); rh16(24, 3, 1, 'E5', 0.76); rh16(24, 4, 1, 'F5', 0.78); rh16(24, 5, 1, 'G5', 0.80);
  // Bar 25 (C7/E -> F)
  ['E2', 'C3', 'Bb3', 'C3', 'F2', 'C3'].forEach((n, i) => lh16(25, i, 1, n, 0.58 + (i === 0 ? 0.05 : 0)));
  rh16(25, 0, 2, 'A5', 0.84); rh16(25, 2, 1, 'G5', 0.80); rh16(25, 3, 1, 'F5', 0.78); rh16(25, 4, 2, 'E5', 0.76);
  // Bar 26 (Dm -> G7)
  ['D2', 'A2', 'F3', 'G2', 'B2', 'F3'].forEach((n, i) => lh16(26, i, 1, n, 0.58 + (i === 0 ? 0.05 : 0)));
  rh16(26, 0, 2, 'D5', 0.78); rh16(26, 2, 1, 'E5', 0.76); rh16(26, 3, 1, 'F5', 0.80); rh16(26, 4, 2, 'D5', 0.76);
  // Bar 27 (C major)
  ['C3', 'G3', 'E4', 'G3', 'C3', 'G3'].forEach((n, i) => lh16(27, i, 1, n, 0.58 + (i === 0 ? 0.05 : 0)));
  rh16(27, 0, 3, 'C5', 0.78); rh16(27, 3, 1, 'G4', 0.72); rh16(27, 4, 1, 'C5', 0.76); rh16(27, 5, 1, 'E5', 0.80);
  // Bar 28 (F major)
  ['F2', 'C3', 'A3', 'C3', 'F2', 'C3'].forEach((n, i) => lh16(28, i, 1, n, 0.60 + (i === 0 ? 0.05 : 0)));
  rh16(28, 0, 3, 'F5', 0.82); rh16(28, 3, 1, 'A5', 0.86); rh16(28, 4, 1, 'G5', 0.82); rh16(28, 5, 1, 'F5', 0.78);
  // Bar 29 (C/G -> G7)
  ['G2', 'C3', 'E3', 'G2', 'B2', 'F3'].forEach((n, i) => lh16(29, i, 1, n, 0.60 + (i === 0 ? 0.05 : 0)));
  rh16(29, 0, 2, 'E5', 0.80); rh16(29, 2, 1, 'D5', 0.76); rh16(29, 3, 1, 'C5', 0.74); rh16(29, 4, 2, 'D5', 0.76);
  // Bar 30 (C major -> E7/B transition back to A minor)
  ['C3', 'G3', 'E4', 'B2', 'E3', 'G#3'].forEach((n, i) => lh16(30, i, 1, n, 0.58));
  rh16(30, 0, 3, 'C5', 0.78); rh16(30, 3, 3, 'B4', 0.74);
  // Bar 31 (E7 dominant preparation + pickup E5 D#5)
  lhArp(31, 'E2', 'B2', 'G#3', 0.60);
  rh16(31, 0, 2, 'E5', 0.72);
  rh16(31, 4, 1, 'E5', 0.74);
  rh16(31, 5, 1, 'D#5', 0.72);

  // Bars 32-39: Final complete Section A3 return & cadence
  writeASection(32, 'final');

  return writeMidiFile(midi, 'fur-elise-beethoven.mid', 39);
}

// ============================================================================
// 7. Level 3 — Midnight Ballad in C, TheoryCoach Original Etude
//    Complete 32-bar AABA + Bar 33 Cmaj9 Coda, 4/4, 88 BPM, C major
// ============================================================================
function buildMidnightBallad() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Midnight Ballad in C',
    bpm: 88,
    timeSignature: [4, 4],
    key: 'C',
    scale: 'major',
  });
  const barTicks = ppq * 4;

  function addRh(bar, beat, durBeats, noteName, velocity = 0.78) {
    addNoteHelper(rhTrack, ppq, barTicks, bar, beat, durBeats, noteName, velocity, 18);
  }

  function addLhChord(bar, beat, durBeats, noteNames, velocity = 0.62) {
    addChordHelper(lhTrack, ppq, barTicks, bar, beat, durBeats, noteNames, velocity, 24);
  }

  const CHORDS = {
    Cmaj7:  ['C3', 'E3', 'G3', 'B3'],
    C6:     ['C3', 'E3', 'G3', 'A3'],
    Cmaj9:  ['C3', 'E3', 'B3', 'D4'],
    Csdim7: ['C#3', 'E3', 'G3', 'Bb3'],
    Dm7:    ['D3', 'F3', 'A3', 'C4'],
    Dm9:    ['D3', 'F3', 'C4', 'E4'],
    G13:    ['F3', 'A3', 'B3', 'E4'],
    G7:     ['B2', 'D3', 'F3', 'G3'],
    G7s5:   ['B2', 'Eb3', 'F3', 'G3'],
    G13b9:  ['B2', 'Eb3', 'F3', 'Ab3'],
    A7:     ['A2', 'C#3', 'E3', 'G3'],
    Fmaj7:  ['F3', 'A3', 'C4', 'E4'],
    Fsdim7: ['F#3', 'A3', 'C4', 'Eb4'],
    Fm6:    ['F3', 'Ab3', 'C4', 'D4'],
    Gm7:    ['G2', 'Bb2', 'D3', 'F3'],
    C9:     ['Bb2', 'D3', 'E3', 'G3'],
    CG:     ['G2', 'C3', 'E3', 'G3'],
    Em7:    ['E3', 'G3', 'B3', 'D4'],
    Am7:    ['A2', 'C3', 'E3', 'G3'],
    D7:     ['C3', 'D3', 'F#3', 'A3'],
    D9:     ['C3', 'E3', 'F#3', 'A3'],
    Gmaj7:  ['G2', 'B2', 'D3', 'F#3'],
  };

  function addASectionLh(startBar, endingType) {
    addLhChord(startBar + 0, 0, 2, CHORDS.Cmaj7, 0.64);
    addLhChord(startBar + 0, 2, 2, CHORDS.Csdim7, 0.62);
    addLhChord(startBar + 1, 0, 2, CHORDS.Dm7, 0.63);
    addLhChord(startBar + 1, 2, 2, CHORDS.G13, 0.65);
    addLhChord(startBar + 2, 0, 2, CHORDS.Cmaj7, 0.62);
    addLhChord(startBar + 2, 2, 2, CHORDS.A7, 0.64);
    addLhChord(startBar + 3, 0, 2, CHORDS.Dm7, 0.62);
    addLhChord(startBar + 3, 2, 2, CHORDS.G7, 0.63);
    addLhChord(startBar + 4, 0, 2, CHORDS.Fmaj7, 0.66);
    addLhChord(startBar + 4, 2, 2, CHORDS.Fsdim7, 0.68);
    addLhChord(startBar + 5, 0, 2, CHORDS.CG, 0.64);
    addLhChord(startBar + 5, 2, 2, CHORDS.A7, 0.65);

    if (endingType === 'turnaround') {
      addLhChord(startBar + 6, 0, 2, CHORDS.D9, 0.64);
      addLhChord(startBar + 6, 2, 2, CHORDS.G13, 0.66);
      addLhChord(startBar + 7, 0, 2, CHORDS.Cmaj7, 0.62);
      addLhChord(startBar + 7, 2, 2, CHORDS.G7s5, 0.64);
    } else if (endingType === 'toBridge') {
      addLhChord(startBar + 6, 0, 2, CHORDS.Dm7, 0.64);
      addLhChord(startBar + 6, 2, 2, CHORDS.G7, 0.65);
      addLhChord(startBar + 7, 0, 2, CHORDS.C6, 0.62);
      addLhChord(startBar + 7, 2, 1, CHORDS.Gm7, 0.64);
      addLhChord(startBar + 7, 3, 1, CHORDS.C9, 0.66);
    } else {
      addLhChord(startBar + 6, 0, 2, CHORDS.Dm9, 0.65);
      addLhChord(startBar + 6, 2, 2, CHORDS.G13, 0.64);
      addLhChord(startBar + 7, 0, 2, CHORDS.C6, 0.60);
      addLhChord(startBar + 7, 2, 2, CHORDS.Fm6, 0.58);
    }
  }

  // ---- SECTION A1 (Bars 1-8) ----
  addASectionLh(1, 'turnaround');
  addRh(1, 0.0, 1.5, 'E5', 0.80); addRh(1, 1.5, 0.5, 'G5', 0.76); addRh(1, 2.0, 1.0, 'Bb5', 0.82); addRh(1, 3.0, 0.5, 'A5', 0.78); addRh(1, 3.5, 0.5, 'G5', 0.75);
  addRh(2, 0.0, 1.5, 'F5', 0.80); addRh(2, 1.5, 0.5, 'D5', 0.74); addRh(2, 2.0, 1.5, 'E5', 0.78); addRh(2, 3.5, 0.5, 'D5', 0.72);
  addRh(3, 0.0, 1.5, 'C5', 0.78); addRh(3, 1.5, 0.5, 'B4', 0.72); addRh(3, 2.0, 1.0, 'C#5', 0.80); addRh(3, 3.0, 1.0, 'E5', 0.78);
  addRh(4, 0.0, 1.5, 'F5', 0.80); addRh(4, 1.5, 0.5, 'E5', 0.74); addRh(4, 2.0, 2.0, 'D5', 0.76);
  addRh(5, 0.0, 1.0, 'A4', 0.74); addRh(5, 1.0, 0.5, 'C5', 0.76); addRh(5, 1.5, 0.5, 'E5', 0.82); addRh(5, 2.0, 1.5, 'Eb5', 0.84); addRh(5, 3.5, 0.5, 'C5', 0.76);
  addRh(6, 0.0, 1.5, 'E5', 0.82); addRh(6, 1.5, 0.5, 'G5', 0.80); addRh(6, 2.0, 1.0, 'G5', 0.82); addRh(6, 3.0, 1.0, 'E5', 0.76);
  addRh(7, 0.0, 1.5, 'F#5', 0.82); addRh(7, 1.5, 0.5, 'E5', 0.76); addRh(7, 2.0, 1.0, 'E5', 0.78); addRh(7, 3.0, 1.0, 'D5', 0.74);
  addRh(8, 0.0, 2.5, 'C5', 0.78); addRh(8, 2.5, 0.5, 'D5', 0.72); addRh(8, 3.0, 0.5, 'Eb5', 0.75); addRh(8, 3.5, 0.5, 'D5', 0.74);

  // ---- SECTION A2 (Bars 9-16) ----
  addASectionLh(9, 'toBridge');
  addRh(9, 0.0, 1.5, 'E5', 0.82); addRh(9, 1.5, 0.5, 'G5', 0.78); addRh(9, 2.0, 1.0, 'Bb5', 0.84); addRh(9, 3.0, 0.5, 'A5', 0.80); addRh(9, 3.5, 0.5, 'G5', 0.76);
  addRh(10, 0.0, 1.0, 'F5', 0.80); addRh(10, 1.0, 0.5, 'E5', 0.76); addRh(10, 1.5, 0.5, 'D5', 0.74); addRh(10, 2.0, 1.5, 'E5', 0.78); addRh(10, 3.5, 0.5, 'D5', 0.74);
  addRh(11, 0.0, 1.5, 'C5', 0.78); addRh(11, 1.5, 0.5, 'G4', 0.72); addRh(11, 2.0, 1.0, 'C#5', 0.80); addRh(11, 3.0, 0.5, 'E5', 0.78); addRh(11, 3.5, 0.5, 'G5', 0.80);
  addRh(12, 0.0, 1.5, 'F5', 0.82); addRh(12, 1.5, 0.5, 'D5', 0.74); addRh(12, 2.0, 2.0, 'B4', 0.74);
  addRh(13, 0.0, 1.0, 'A4', 0.76); addRh(13, 1.0, 0.5, 'C5', 0.78); addRh(13, 1.5, 0.5, 'E5', 0.84); addRh(13, 2.0, 1.5, 'Eb5', 0.84); addRh(13, 3.5, 0.5, 'C5', 0.76);
  addRh(14, 0.0, 1.5, 'E5', 0.82); addRh(14, 1.5, 0.5, 'C5', 0.76); addRh(14, 2.0, 1.0, 'G5', 0.82); addRh(14, 3.0, 1.0, 'E5', 0.78);
  addRh(15, 0.0, 1.5, 'D5', 0.80); addRh(15, 1.5, 0.5, 'F5', 0.82); addRh(15, 2.0, 1.0, 'E5', 0.78); addRh(15, 3.0, 1.0, 'D5', 0.76);
  addRh(16, 0.0, 2.0, 'C5', 0.78); addRh(16, 2.0, 1.0, 'D5', 0.76); addRh(16, 3.0, 1.0, 'E5', 0.80);

  // ---- SECTION B — BRIDGE (Bars 17-24) ----
  addLhChord(17, 0, 4, CHORDS.Fmaj7, 0.66);
  addRh(17, 0.0, 1.5, 'A5', 0.86); addRh(17, 1.5, 0.5, 'G5', 0.82); addRh(17, 2.0, 1.0, 'E5', 0.80); addRh(17, 3.0, 1.0, 'C5', 0.78);

  addLhChord(18, 0, 4, CHORDS.Fm6, 0.66);
  addRh(18, 0.0, 1.5, 'Ab5', 0.86); addRh(18, 1.5, 0.5, 'G5', 0.80); addRh(18, 2.0, 1.0, 'F5', 0.78); addRh(18, 3.0, 1.0, 'D5', 0.76);

  addLhChord(19, 0, 2, CHORDS.Cmaj7, 0.64); addLhChord(19, 2, 2, CHORDS.Csdim7, 0.64);
  addRh(19, 0.0, 1.5, 'E5', 0.80); addRh(19, 1.5, 0.5, 'G5', 0.82); addRh(19, 2.0, 1.5, 'G5', 0.80); addRh(19, 3.5, 0.5, 'E5', 0.76);

  addLhChord(20, 0, 2, CHORDS.Dm7, 0.62); addLhChord(20, 2, 2, CHORDS.G7, 0.62);
  addRh(20, 0.0, 2.0, 'F5', 0.80); addRh(20, 2.0, 1.0, 'D5', 0.74); addRh(20, 3.0, 1.0, 'B4', 0.72);

  addLhChord(21, 0, 2, CHORDS.Am7, 0.64); addLhChord(21, 2, 2, CHORDS.D7, 0.66);
  addRh(21, 0.0, 1.5, 'E5', 0.82); addRh(21, 1.5, 0.5, 'G5', 0.84); addRh(21, 2.0, 1.5, 'F#5', 0.84); addRh(21, 3.5, 0.5, 'D5', 0.78);

  addLhChord(22, 0, 2, CHORDS.Gmaj7, 0.64); addLhChord(22, 2, 2, CHORDS.Em7, 0.62);
  addRh(22, 0.0, 2.0, 'B4', 0.78); addRh(22, 2.0, 1.0, 'D5', 0.78); addRh(22, 3.0, 1.0, 'G5', 0.82);

  addLhChord(23, 0, 2, CHORDS.Am7, 0.64); addLhChord(23, 2, 2, CHORDS.D9, 0.66);
  addRh(23, 0.0, 1.5, 'G5', 0.82); addRh(23, 1.5, 0.5, 'E5', 0.78); addRh(23, 2.0, 1.5, 'F#5', 0.82); addRh(23, 3.5, 0.5, 'E5', 0.78);

  addLhChord(24, 0, 2, CHORDS.Dm7, 0.64); addLhChord(24, 2, 2, CHORDS.G13b9, 0.68);
  addRh(24, 0.0, 1.5, 'F5', 0.80); addRh(24, 1.5, 0.5, 'D5', 0.76); addRh(24, 2.0, 1.0, 'Eb5', 0.82); addRh(24, 3.0, 1.0, 'D5', 0.78);

  // ---- SECTION A3 (Bars 25-32 + Bar 33 Resolution) ----
  addASectionLh(25, 'final');
  addRh(25, 0.0, 1.5, 'E5', 0.82); addRh(25, 1.5, 0.5, 'G5', 0.80); addRh(25, 2.0, 1.0, 'Bb5', 0.86); addRh(25, 3.0, 0.5, 'A5', 0.82); addRh(25, 3.5, 0.5, 'G5', 0.78);
  addRh(26, 0.0, 1.5, 'F5', 0.82); addRh(26, 1.5, 0.5, 'D5', 0.76); addRh(26, 2.0, 1.5, 'E5', 0.80); addRh(26, 3.5, 0.5, 'D5', 0.74);
  addRh(27, 0.0, 1.5, 'C5', 0.78); addRh(27, 1.5, 0.5, 'B4', 0.74); addRh(27, 2.0, 1.0, 'C#5', 0.80); addRh(27, 3.0, 1.0, 'E5', 0.82);
  addRh(28, 0.0, 1.5, 'F5', 0.82); addRh(28, 1.5, 0.5, 'G5', 0.84); addRh(28, 2.0, 2.0, 'F5', 0.80);
  addRh(29, 0.0, 1.0, 'A5', 0.88); addRh(29, 1.0, 0.5, 'G5', 0.84); addRh(29, 1.5, 0.5, 'E5', 0.82); addRh(29, 2.0, 1.5, 'Eb5', 0.86); addRh(29, 3.5, 0.5, 'C5', 0.78);
  addRh(30, 0.0, 1.5, 'E5', 0.84); addRh(30, 1.5, 0.5, 'G5', 0.84); addRh(30, 2.0, 1.0, 'G5', 0.82); addRh(30, 3.0, 1.0, 'E5', 0.78);
  addRh(31, 0.0, 1.0, 'E5', 0.80); addRh(31, 1.0, 0.5, 'D5', 0.78); addRh(31, 1.5, 0.5, 'C5', 0.76); addRh(31, 2.0, 1.0, 'E5', 0.78); addRh(31, 3.0, 1.0, 'D5', 0.74);
  addRh(32, 0.0, 2.0, 'C5', 0.76); addRh(32, 2.0, 1.0, 'Ab4', 0.72); addRh(32, 3.0, 1.0, 'B4', 0.74);

  addLhChord(33, 0, 4, CHORDS.Cmaj9, 0.62);
  addRh(33, 0.0, 4.0, 'E5', 0.74);
  addRh(33, 0.0, 4.0, 'G5', 0.72);

  return writeMidiFile(midi, 'midnight-ballad-c.mid', 33);
}

// ============================================================================
// 8. Level 4 — Moonlight Sonata, Mvt. 1 (Op. 27 No. 2), Ludwig van Beethoven (d. 1827)
//    24-bar atmospheric opening & main theme in C# minor, 4/4 (triplets), 56 BPM
// ============================================================================
function buildMoonlightSonata() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Moonlight Sonata, Mvt. 1 (Op. 27 No. 2)',
    bpm: 56,
    timeSignature: [4, 4],
    key: 'E',
    scale: 'minor', // C# minor (4 sharps)
  });
  const barTicks = ppq * 4; // 1920
  const tripletTicks = ppq / 3; // 160 ticks exact!

  function addBassOctave(bar, beat, durBeats, lowNote, highNote, vel = 0.64) {
    const startTick = Math.round((bar - 1) * barTicks + beat * ppq);
    const durTicks = Math.round(durBeats * ppq) - 20;
    lhTrack.addNote({ midi: noteToMidi(lowNote), ticks: startTick, durationTicks: durTicks, velocity: clampVel(vel + 0.03) });
    lhTrack.addNote({ midi: noteToMidi(highNote), ticks: startTick, durationTicks: durTicks, velocity: clampVel(vel - 0.02) });
  }

  function addTripletBeat(bar, beatIndex, notes3, baseVel = 0.50) {
    const beatStart = (bar - 1) * barTicks + beatIndex * ppq;
    const shape = [0.02, -0.02, 0.00];
    notes3.forEach((n, i) => {
      rhTrack.addNote({
        midi: noteToMidi(n),
        ticks: beatStart + i * tripletTicks,
        durationTicks: tripletTicks + 24, // soft legato overlap
        velocity: clampVel(baseVel + shape[i]),
      });
    });
  }

  function addMelody(bar, beat, durBeats, noteName, vel = 0.78) {
    addNoteHelper(rhTrack, ppq, barTicks, bar, beat, durBeats, noteName, vel, 16);
  }

  const bars = [
    // m1: C#m
    { bass: [[0, 4, 'C#2', 'C#3', 0.62]], trips: [['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4']], mel: [] },
    // m2: C#m/B
    { bass: [[0, 4, 'B1', 'B2', 0.60]], trips: [['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4']], mel: [] },
    // m3: A -> D/F# (Neapolitan color)
    { bass: [[0, 2, 'A1', 'A2', 0.62], [2, 2, 'F#1', 'F#2', 0.64]], trips: [['A3', 'C#4', 'E4'], ['A3', 'C#4', 'E4'], ['A3', 'D4', 'F#4'], ['A3', 'D4', 'F#4']], mel: [] },
    // m4: G#7sus4 -> G#7
    { bass: [[0, 2, 'G#1', 'G#2', 0.64], [2, 2, 'G#1', 'G#2', 0.62]], trips: [['G#3', 'C4', 'F#4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'D#4'], ['F#3', 'C4', 'D#4']], mel: [] },
    // m5: C#m (singing melody enters on beat 4!)
    { bass: [[0, 4, 'C#2', 'C#3', 0.64]], trips: [['E3', 'G#3', 'C#4'], ['E3', 'G#3', 'C#4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4']], mel: [[3.0, 0.75, 'G#4', 0.76], [3.75, 0.25, 'G#4', 0.72]] },
    // m6: D#ø7/C#
    { bass: [[0, 4, 'C#2', 'C#3', 0.64]], trips: [['G#3', 'D#4', 'F#4'], ['G#3', 'D#4', 'F#4'], ['G#3', 'D#4', 'F#4'], ['G#3', 'D#4', 'F#4']], mel: [[0.0, 3.0, 'G#4', 0.78], [3.0, 0.75, 'G#4', 0.76], [3.75, 0.25, 'G#4', 0.72]] },
    // m7: C#m -> A
    { bass: [[0, 2, 'C#2', 'C#3', 0.64], [2, 2, 'A1', 'A2', 0.64]], trips: [['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['A3', 'C#4', 'E4'], ['A3', 'C#4', 'E4']], mel: [[0.0, 2.0, 'G#4', 0.78], [2.0, 2.0, 'A4', 0.80]] },
    // m8: F#m/A -> B7
    { bass: [[0, 2, 'A1', 'A2', 0.64], [2, 2, 'B1', 'B2', 0.64]], trips: [['A3', 'D#4', 'F#4'], ['A3', 'D#4', 'F#4'], ['A3', 'B3', 'D#4'], ['A3', 'B3', 'D#4']], mel: [[0.0, 2.0, 'G#4', 0.78], [2.0, 2.0, 'F#4', 0.76]] },
    // m9: E major -> modal shift setup
    { bass: [[0, 4, 'E2', 'E3', 0.64]], trips: [['G#3', 'B3', 'E4'], ['G#3', 'B3', 'E4'], ['G#3', 'B3', 'E4'], ['G#3', 'B3', 'E4']], mel: [[0.0, 2.0, 'E4', 0.74], [3.0, 0.75, 'G4', 0.76], [3.75, 0.25, 'G4', 0.72]] },
    // m10: E minor (haunting minor inflection)
    { bass: [[0, 4, 'E2', 'E3', 0.64]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['G3', 'B3', 'E4']], mel: [[0.0, 3.0, 'G4', 0.78], [3.0, 0.75, 'G4', 0.76], [3.75, 0.25, 'G4', 0.74]] },
    // m11: Em -> B7/D#
    { bass: [[0, 2, 'E2', 'E3', 0.64], [2, 2, 'D#2', 'D#3', 0.64]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['F#3', 'B3', 'D#4'], ['F#3', 'B3', 'D#4']], mel: [[0.0, 2.0, 'G4', 0.78], [2.0, 2.0, 'F#4', 0.76]] },
    // m12: Em -> C
    { bass: [[0, 2, 'E2', 'E3', 0.64], [2, 2, 'C2', 'C3', 0.66]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['G3', 'C4', 'E4'], ['G3', 'C4', 'E4']], mel: [[0.0, 2.0, 'G4', 0.78], [2.0, 2.0, 'A4', 0.82]] },
    // m13: F#ø7/A -> B7
    { bass: [[0, 2, 'A1', 'A2', 0.64], [2, 2, 'B1', 'B2', 0.66]], trips: [['A3', 'C4', 'F#4'], ['A3', 'C4', 'F#4'], ['A3', 'B3', 'D#4'], ['A3', 'B3', 'D#4']], mel: [[0.0, 2.0, 'F#4', 0.80], [2.0, 2.0, 'D#4', 0.76]] },
    // m14: Em -> B7
    { bass: [[0, 2, 'E2', 'E3', 0.64], [2, 2, 'B1', 'B2', 0.64]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['F#3', 'B3', 'D#4'], ['F#3', 'B3', 'D#4']], mel: [[0.0, 2.0, 'E4', 0.76], [2.0, 1.0, 'F#4', 0.78], [3.0, 0.75, 'B4', 0.82], [3.75, 0.25, 'B4', 0.78]] },
    // m15: Em -> C#dim7
    { bass: [[0, 2, 'E2', 'E3', 0.66], [2, 2, 'E2', 'E3', 0.68]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['G3', 'Bb3', 'C#4'], ['G3', 'Bb3', 'C#4']], mel: [[0.0, 2.0, 'B4', 0.84], [2.0, 2.0, 'C#5', 0.86]] },
    // m16: Bm/F# -> F#7 (emotional peak)
    { bass: [[0, 2, 'F#1', 'F#2', 0.68], [2, 2, 'F#1', 'F#2', 0.68]], trips: [['F#3', 'B3', 'D4'], ['F#3', 'B3', 'D4'], ['F#3', 'A#3', 'E4'], ['F#3', 'A#3', 'E4']], mel: [[0.0, 2.0, 'D5', 0.88], [2.0, 1.0, 'C#5', 0.84], [3.0, 0.75, 'F#4', 0.78], [3.75, 0.25, 'F#4', 0.74]] },
    // m17: Bm
    { bass: [[0, 4, 'B1', 'B2', 0.66]], trips: [['F#3', 'B3', 'D4'], ['F#3', 'B3', 'D4'], ['F#3', 'B3', 'D4'], ['F#3', 'B3', 'D4']], mel: [[0.0, 3.0, 'B4', 0.82], [3.0, 0.75, 'B4', 0.78], [3.75, 0.25, 'B4', 0.74]] },
    // m18: Em -> F#7
    { bass: [[0, 2, 'E2', 'E3', 0.64], [2, 2, 'F#1', 'F#2', 0.66]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['F#3', 'A#3', 'C#4'], ['F#3', 'A#3', 'C#4']], mel: [[0.0, 2.0, 'B4', 0.80], [2.0, 2.0, 'A#4', 0.78]] },
    // m19: Bm -> G
    { bass: [[0, 2, 'B1', 'B2', 0.64], [2, 2, 'G1', 'G2', 0.66]], trips: [['F#3', 'B3', 'D4'], ['F#3', 'B3', 'D4'], ['G3', 'B3', 'D4'], ['G3', 'B3', 'D4']], mel: [[0.0, 2.0, 'B4', 0.80], [2.0, 2.0, 'D5', 0.84]] },
    // m20: Em -> F#7
    { bass: [[0, 2, 'E2', 'E3', 0.64], [2, 2, 'F#1', 'F#2', 0.64]], trips: [['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], ['F#3', 'A#3', 'C#4'], ['F#3', 'A#3', 'C#4']], mel: [[0.0, 2.0, 'C#5', 0.82], [2.0, 2.0, 'A#4', 0.78]] },
    // m21: Bm -> G#7 returning to C# minor
    { bass: [[0, 2, 'B1', 'B2', 0.62], [2, 2, 'G#1', 'G#2', 0.64]], trips: [['F#3', 'B3', 'D4'], ['F#3', 'B3', 'D4'], ['G#3', 'C4', 'D#4'], ['G#3', 'C4', 'D#4']], mel: [[0.0, 2.0, 'B4', 0.78], [2.0, 1.0, 'G#4', 0.74], [3.0, 0.75, 'G#4', 0.74], [3.75, 0.25, 'G#4', 0.70]] },
    // m22: C#m reprise
    { bass: [[0, 4, 'C#2', 'C#3', 0.62]], trips: [['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4']], mel: [[0.0, 3.0, 'G#4', 0.76], [3.0, 0.75, 'G#4', 0.72], [3.75, 0.25, 'G#4', 0.68]] },
    // m23: F#m -> G#7
    { bass: [[0, 2, 'F#1', 'F#2', 0.62], [2, 2, 'G#1', 'G#2', 0.62]], trips: [['A3', 'C#4', 'F#4'], ['A3', 'C#4', 'F#4'], ['G#3', 'C4', 'D#4'], ['G#3', 'C4', 'D#4']], mel: [[0.0, 2.0, 'F#4', 0.74], [2.0, 2.0, 'D#4', 0.70]] },
    // m24: C#m final hushed resolution
    { bass: [[0, 4, 'C#2', 'C#3', 0.58]], trips: [['G#3', 'C#4', 'E4'], ['G#3', 'C#4', 'E4']], mel: [[0.0, 4.0, 'E4', 0.68], [2.0, 2.0, 'G#3', 0.52], [2.0, 2.0, 'C#4', 0.56]] },
  ];

  bars.forEach((b, idx) => {
    const barNum = idx + 1;
    const tripVel = barNum >= 14 && barNum <= 19 ? 0.54 : barNum >= 22 ? 0.46 : 0.49;
    b.bass.forEach(([beat, dur, lo, hi, v]) => addBassOctave(barNum, beat, dur, lo, hi, v));
    b.trips.forEach((t, beatIdx) => addTripletBeat(barNum, beatIdx, t, tripVel));
    b.mel.forEach(([beat, dur, n, v]) => addMelody(barNum, beat, dur, n, v));
  });

  return writeMidiFile(midi, 'moonlight-sonata-mvt1.mid', 24);
}

// ============================================================================
// 9. Level 4 — Prelude in E Minor (Op. 28 No. 4), Frédéric Chopin (d. 1849)
//    Complete 25 bars, 4/4 (Largo 2/2), 60 BPM, E minor
// ============================================================================
function buildChopinPreludeEMinor() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'Prelude in E Minor (Op. 28 No. 4)',
    bpm: 60,
    timeSignature: [4, 4],
    key: 'G',
    scale: 'minor', // E minor (1 sharp)
  });
  const barTicks = ppq * 4;
  const rh = (bar, beat, dur, n, v = 0.74) => addNoteHelper(rhTrack, ppq, barTicks, bar, beat, dur, n, v, 14);

  // Expressive chromatic descending LH eighth-note chords (8 chords/bar)
  function lhPulse(bar, chordFirstHalf, chordSecondHalf = chordFirstHalf, baseVel = 0.54) {
    const shape = [0.03, -0.02, 0.01, -0.03, 0.02, -0.02, 0.00, -0.03];
    for (let i = 0; i < 8; i++) {
      const chord = i < 4 ? chordFirstHalf : chordSecondHalf;
      addChordHelper(lhTrack, ppq, barTicks, bar, i * 0.5, 0.5, chord, baseVel + shape[i], 14);
    }
  }

  // Bar 1: Pulsing Em/G accompaniment + iconic B4 upbeat into Bar 2
  lhPulse(1, ['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], 0.52);
  rh(1, 3.0, 1.0, 'B4', 0.72);

  // Bar 2: Em/G
  lhPulse(2, ['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], 0.54);
  rh(2, 0.0, 3.0, 'C5', 0.76); rh(2, 3.0, 1.0, 'B4', 0.70);

  // Bar 3: F#ø7 -> B7/F#
  lhPulse(3, ['F#3', 'A3', 'E4'], ['F#3', 'A3', 'D#4'], 0.54);
  rh(3, 0.0, 3.0, 'B4', 0.72); rh(3, 3.0, 1.0, 'C5', 0.74);

  // Bar 4: Dm6/F -> F#ø7
  lhPulse(4, ['F3', 'A3', 'D4'], ['F3', 'A3', 'D4'], 0.54);
  rh(4, 0.0, 3.0, 'B4', 0.72); rh(4, 3.0, 1.0, 'A4', 0.68);

  // Bar 5: E7/F -> Am/E
  lhPulse(5, ['F3', 'A3', 'D4'], ['E3', 'A3', 'D4'], 0.52);
  rh(5, 0.0, 3.0, 'A4', 0.70); rh(5, 3.0, 1.0, 'B4', 0.72);

  // Bar 6: C/E -> Am6/E
  lhPulse(6, ['E3', 'G3', 'C4'], ['E3', 'G3', 'C4'], 0.52);
  rh(6, 0.0, 3.0, 'A4', 0.70); rh(6, 3.0, 1.0, 'G4', 0.66);

  // Bar 7: C/E -> D#dim7
  lhPulse(7, ['E3', 'G3', 'C4'], ['D#3', 'F#3', 'C4'], 0.52);
  rh(7, 0.0, 3.0, 'G4', 0.68); rh(7, 3.0, 1.0, 'A4', 0.70);

  // Bar 8: D7 -> G/D
  lhPulse(8, ['D3', 'F#3', 'C4'], ['D3', 'F#3', 'B3'], 0.50);
  rh(8, 0.0, 3.0, 'G4', 0.68); rh(8, 3.0, 1.0, 'F#4', 0.66);

  // Bar 9: Am6/C -> Cmaj7
  lhPulse(9, ['C3', 'F#3', 'B3'], ['C3', 'E3', 'B3'], 0.50);
  rh(9, 0.0, 3.0, 'F#4', 0.68); rh(9, 3.0, 1.0, 'G4', 0.70);

  // Bar 10: Am/C -> Am/B (expressive descending turn)
  lhPulse(10, ['C3', 'E3', 'A3'], ['B2', 'E3', 'A3'], 0.52);
  rh(10, 0.0, 1.5, 'A4', 0.74); rh(10, 1.5, 0.5, 'F#4', 0.70); rh(10, 2.0, 2.0, 'E4', 0.68);

  // Bar 11: B7 -> E7/B
  lhPulse(11, ['B2', 'D#3', 'A3'], ['B2', 'D3', 'G#3'], 0.54);
  rh(11, 0.0, 1.5, 'B4', 0.76); rh(11, 1.5, 0.5, 'A4', 0.72); rh(11, 2.0, 1.0, 'G#4', 0.70); rh(11, 3.0, 1.0, 'A4', 0.72);

  // Bar 12: Am -> B7 half cadence (leading to reprise)
  lhPulse(12, ['A2', 'C3', 'G3'], ['B2', 'D#3', 'A3'], 0.54);
  rh(12, 0.0, 2.0, 'B4', 0.74); rh(12, 2.0, 1.0, 'F#4', 0.70); rh(12, 3.0, 1.0, 'B4', 0.74);

  // Bar 13: Reprise Em/G
  lhPulse(13, ['G3', 'B3', 'E4'], ['G3', 'B3', 'E4'], 0.56);
  rh(13, 0.0, 3.0, 'C5', 0.78); rh(13, 3.0, 1.0, 'B4', 0.74);

  // Bar 14: F#ø7 -> B7/F#
  lhPulse(14, ['F#3', 'A3', 'E4'], ['F#3', 'A3', 'D#4'], 0.58);
  rh(14, 0.0, 3.0, 'B4', 0.76); rh(14, 3.0, 1.0, 'C5', 0.80);

  // Bar 15: Dm6/F -> E7/F (building stretto intensity!)
  lhPulse(15, ['F3', 'A3', 'D4'], ['E3', 'A3', 'D4'], 0.62);
  rh(15, 0.0, 2.0, 'B4', 0.80); rh(15, 2.0, 1.0, 'A4', 0.82); rh(15, 3.0, 1.0, 'C5', 0.84);

  // Bar 16: C/E -> Am/E (passionate climax!)
  lhPulse(16, ['E3', 'G3', 'C4'], ['E3', 'A3', 'C4'], 0.68);
  rh(16, 0.0, 1.0, 'E5', 0.88); rh(16, 1.0, 0.5, 'D5', 0.84); rh(16, 1.5, 0.5, 'C5', 0.82);
  rh(16, 2.0, 1.0, 'B4', 0.84); rh(16, 3.0, 1.0, 'A4', 0.86);

  // Bar 17: B7/D# -> Em/D (fortissimo apex & cascading sigh)
  lhPulse(17, ['D#3', 'A3', 'B3'], ['D3', 'G3', 'B3'], 0.72);
  rh(17, 0.0, 1.5, 'C5', 0.90); rh(17, 1.5, 0.5, 'B4', 0.86);
  rh(17, 2.0, 0.5, 'A4', 0.84); rh(17, 2.5, 0.5, 'G4', 0.82); rh(17, 3.0, 1.0, 'F#4', 0.80);

  // Bar 18: Cmaj7 -> Am6/C (subsiding)
  lhPulse(18, ['C3', 'E3', 'B3'], ['C3', 'E3', 'A3'], 0.64);
  rh(18, 0.0, 2.0, 'G4', 0.78); rh(18, 2.0, 1.0, 'F#4', 0.74); rh(18, 3.0, 1.0, 'E4', 0.72);

  // Bar 19: B7/B -> Em/B
  lhPulse(19, ['B2', 'D#3', 'A3'], ['B2', 'E3', 'G3'], 0.58);
  rh(19, 0.0, 2.0, 'F#4', 0.74); rh(19, 2.0, 2.0, 'E4', 0.70);

  // Bar 20: C/A -> B7/A
  lhPulse(20, ['A2', 'E3', 'G3'], ['A2', 'D#3', 'F#3'], 0.54);
  rh(20, 0.0, 3.0, 'E4', 0.68); rh(20, 3.0, 1.0, 'F#4', 0.66);

  // Bar 21: Em/G -> C/G
  lhPulse(21, ['G2', 'B2', 'E3'], ['G2', 'C3', 'E3'], 0.50);
  rh(21, 0.0, 2.0, 'G4', 0.68); rh(21, 2.0, 2.0, 'E4', 0.64);

  // Bar 22: F#ø7 -> B7
  lhPulse(22, ['F#2', 'C3', 'E3'], ['B2', 'D#3', 'A3'], 0.48);
  rh(22, 0.0, 2.0, 'F#4', 0.64); rh(22, 2.0, 2.0, 'D#4', 0.62);

  // Bar 23: Dramatic fermata / hushed B7 resonance
  addChordHelper(lhTrack, ppq, barTicks, 23, 0.0, 3.0, ['B1', 'F#2', 'B2', 'D#3'], 0.58);
  rh(23, 0.0, 3.0, 'A4', 0.66);

  // Bar 24: Solemn closing cadence chords (Am6/C -> B7)
  addChordHelper(lhTrack, ppq, barTicks, 24, 0.0, 2.0, ['C2', 'A2', 'C3', 'E3'], 0.56);
  addChordHelper(rhTrack, ppq, barTicks, 24, 0.0, 2.0, ['F#4', 'A4'], 0.62);
  addChordHelper(lhTrack, ppq, barTicks, 24, 2.0, 2.0, ['B1', 'B2', 'D#3', 'A3'], 0.54);
  addChordHelper(rhTrack, ppq, barTicks, 24, 2.0, 2.0, ['F#4', 'B4'], 0.60);

  // Bar 25: Final tolled E minor chord
  addChordHelper(lhTrack, ppq, barTicks, 25, 0.0, 4.0, ['E1', 'E2', 'B2', 'E3'], 0.60);
  addChordHelper(rhTrack, ppq, barTicks, 25, 0.0, 4.0, ['G3', 'B3', 'E4'], 0.58);

  return writeMidiFile(midi, 'chopin-prelude-e-minor.mid', 25);
}

// ============================================================================
// 10. Level 5 — The Entertainer (Intro + Strain A + Strain B), Scott Joplin (d. 1917)
//     36 bars, 2/4, 84 BPM, C major — authentic syncopated ragtime + stride LH
// ============================================================================
function buildTheEntertainer() {
  const { midi, rhTrack, lhTrack, ppq } = createPianoMidi({
    name: 'The Entertainer',
    bpm: 84,
    timeSignature: [2, 4],
    key: 'C',
    scale: 'major',
  });

  const s16 = ppq / 4; // 120 ticks
  const barTicks = s16 * 8; // 960 ticks = 2/4 measure

  function rh16(bar, slot, durSlots, notes, vel = 0.80) {
    const arr = Array.isArray(notes) ? notes : [notes];
    const startTick = (bar - 1) * barTicks + slot * s16;
    const durTicks = Math.max(48, durSlots * s16 - 10);
    arr.forEach((n, idx) => {
      rhTrack.addNote({
        midi: noteToMidi(n),
        ticks: startTick,
        durationTicks: durTicks,
        velocity: clampVel(vel + (idx === arr.length - 1 ? 0.03 : -0.02)),
      });
    });
  }

  function lh16(bar, slot, durSlots, notes, vel = 0.68) {
    const arr = Array.isArray(notes) ? notes : [notes];
    const startTick = (bar - 1) * barTicks + slot * s16;
    const durTicks = Math.max(48, durSlots * s16 - 14);
    arr.forEach((n) => {
      lhTrack.addNote({
        midi: noteToMidi(n),
        ticks: startTick,
        durationTicks: durTicks,
        velocity: clampVel(vel),
      });
    });
  }

  // Classic ragtime stride LH in 2/4: bass1 (0), chord1 (2), bass2 (4), chord2 (6)
  function stride(bar, bass1, chord1, bass2, chord2 = chord1, vel = 0.66) {
    lh16(bar, 0, 1.5, bass1, vel + 0.05);
    lh16(bar, 2, 1.5, chord1, vel - 0.02);
    lh16(bar, 4, 1.5, bass2, vel + 0.03);
    lh16(bar, 6, 1.5, chord2, vel - 0.02);
  }

  const S = {
    C:     ['E3', 'G3', 'C4'],
    C7:    ['E3', 'G3', 'Bb3', 'C4'],
    F:     ['F3', 'A3', 'C4'],
    Fm6:   ['F3', 'Ab3', 'D4'],
    Fsd:   ['F#3', 'A3', 'C4', 'Eb4'],
    CG:    ['G3', 'C4', 'E4'],
    G7:    ['F3', 'G3', 'B3'],
    D7:    ['F#3', 'A3', 'C4'],
    Dm:    ['F3', 'A3', 'D4'],
    A7:    ['G3', 'C#4', 'E4'],
  };

  // ---- INTRO (Bars 1-4): Iconic octave unison cascade ----
  // Bar 1
  [[0, 1, 'D6', 'D5'], [1, 1, 'E6', 'E5'], [2, 1, 'C6', 'C5'], [3, 2, 'A5', 'A4'], [5, 1, 'B5', 'B4'], [6, 2, 'G5', 'G4']].forEach(
    ([sl, d, r, l]) => { rh16(1, sl, d, r, 0.82); lh16(1, sl, d, l, 0.74); }
  );
  // Bar 2
  [[0, 1, 'D5', 'D4'], [1, 1, 'E5', 'E4'], [2, 1, 'C5', 'C4'], [3, 2, 'A4', 'A3'], [5, 1, 'B4', 'B3'], [6, 2, 'G4', 'G3']].forEach(
    ([sl, d, r, l]) => { rh16(2, sl, d, r, 0.80); lh16(2, sl, d, l, 0.72); }
  );
  // Bar 3
  [[0, 1, 'D4', 'D3'], [1, 1, 'E4', 'E3'], [2, 1, 'C4', 'C3'], [3, 2, 'A3', 'A2'], [5, 1, 'B3', 'B2'], [6, 1, 'A3', 'A2'], [7, 1, 'Ab3', 'Ab2']].forEach(
    ([sl, d, r, l]) => { rh16(3, sl, d, r, 0.78); lh16(3, sl, d, l, 0.72); }
  );
  // Bar 4: G resolution + G7 punch + chromatic pickup into Strain A
  rh16(4, 0, 2, 'G3', 0.78); lh16(4, 0, 2, 'G2', 0.74);
  rh16(4, 4, 1, ['G4', 'B4', 'D5', 'F5'], 0.84); lh16(4, 4, 2, ['G2', 'G3'], 0.76);
  rh16(4, 5, 1, 'D4', 0.76); rh16(4, 6, 1, 'D#4', 0.78); rh16(4, 7, 1, 'E4', 0.80);

  // ---- STRAIN A (Bars 5-20): 16-bar classic syncopated C major theme ----
  // Bar 5 (C)
  stride(5, 'C2', S.C, 'G2', S.C);
  rh16(5, 0, 2, 'C5', 0.82); rh16(5, 2, 1, 'E4', 0.76); rh16(5, 3, 2, 'C5', 0.84); rh16(5, 5, 1, 'E4', 0.76); rh16(5, 6, 2, 'C5', 0.84);
  // Bar 6 (C -> C7)
  stride(6, 'C2', S.C, 'G2', S.C7);
  rh16(6, 0, 4, ['E4', 'G4', 'C5'], 0.80); rh16(6, 5, 1, 'C5', 0.78); rh16(6, 6, 1, 'D5', 0.80); rh16(6, 7, 1, 'D#5', 0.82);
  // Bar 7 (F -> F#dim7)
  stride(7, 'F2', S.F, 'F#2', S.Fsd);
  rh16(7, 0, 1, 'E5', 0.84); rh16(7, 1, 1, 'C5', 0.78); rh16(7, 2, 1, 'D5', 0.80); rh16(7, 3, 2, 'E5', 0.86); rh16(7, 5, 1, 'B4', 0.78); rh16(7, 6, 2, 'D5', 0.82);
  // Bar 8 (C/G -> G7)
  stride(8, 'G2', S.CG, 'G2', S.G7);
  rh16(8, 0, 4, ['E4', 'G4', 'C5'], 0.82); rh16(8, 5, 1, 'D4', 0.74); rh16(8, 6, 1, 'D#4', 0.76); rh16(8, 7, 1, 'E4', 0.78);

  // Bar 9 (C)
  stride(9, 'C2', S.C, 'G2', S.C);
  rh16(9, 0, 2, 'C5', 0.82); rh16(9, 2, 1, 'E4', 0.76); rh16(9, 3, 2, 'C5', 0.84); rh16(9, 5, 1, 'E4', 0.76); rh16(9, 6, 2, 'C5', 0.84);
  // Bar 10 (C)
  stride(10, 'C2', S.C, 'E2', S.C);
  rh16(10, 0, 4, ['E4', 'G4', 'C5'], 0.80); rh16(10, 5, 1, 'A4', 0.78); rh16(10, 6, 1, 'G4', 0.76); rh16(10, 7, 1, 'F#4', 0.78);
  // Bar 11 (D7)
  stride(11, 'D2', S.D7, 'A2', S.D7);
  rh16(11, 0, 1, 'A4', 0.82); rh16(11, 1, 1, 'C5', 0.82); rh16(11, 2, 1, 'E5', 0.86); rh16(11, 3, 2, 'D5', 0.84); rh16(11, 5, 1, 'C5', 0.80); rh16(11, 6, 2, 'A4', 0.80);
  // Bar 12 (G7)
  stride(12, 'G2', S.G7, 'D2', S.G7);
  rh16(12, 0, 4, ['G4', 'B4', 'D5'], 0.82); rh16(12, 5, 1, 'D4', 0.74); rh16(12, 6, 1, 'D#4', 0.76); rh16(12, 7, 1, 'E4', 0.78);

  // Bar 13 (C)
  stride(13, 'C2', S.C, 'G2', S.C);
  rh16(13, 0, 2, 'C5', 0.82); rh16(13, 2, 1, 'E4', 0.76); rh16(13, 3, 2, 'C5', 0.84); rh16(13, 5, 1, 'E4', 0.76); rh16(13, 6, 2, 'C5', 0.84);
  // Bar 14 (C -> C7)
  stride(14, 'C2', S.C, 'Bb2', S.C7);
  rh16(14, 0, 4, ['E4', 'G4', 'C5'], 0.80); rh16(14, 5, 1, 'C5', 0.78); rh16(14, 6, 1, 'D5', 0.80); rh16(14, 7, 1, 'D#5', 0.82);
  // Bar 15 (F -> F#dim7)
  stride(15, 'F2', S.F, 'F#2', S.Fsd);
  rh16(15, 0, 1, 'E5', 0.84); rh16(15, 1, 1, 'C5', 0.78); rh16(15, 2, 1, 'D5', 0.80); rh16(15, 3, 2, 'E5', 0.86); rh16(15, 5, 1, 'B4', 0.78); rh16(15, 6, 2, 'D5', 0.82);
  // Bar 16 (C/G)
  stride(16, 'G2', S.CG, 'E2', S.CG);
  rh16(16, 0, 4, ['E4', 'G4', 'C5'], 0.82); rh16(16, 5, 1, 'C5', 0.78); rh16(16, 6, 1, 'D5', 0.80); rh16(16, 7, 1, 'E5', 0.84);

  // Bar 17 (F)
  stride(17, 'F2', S.F, 'C3', S.F);
  rh16(17, 0, 1, 'C5', 0.82); rh16(17, 1, 1, 'D5', 0.82); rh16(17, 2, 1, 'E5', 0.86); rh16(17, 3, 2, 'C5', 0.84); rh16(17, 5, 1, 'D5', 0.82); rh16(17, 6, 2, 'E5', 0.86);
  // Bar 18 (Fm6 -> C/G)
  stride(18, 'F2', S.Fm6, 'G2', S.CG);
  rh16(18, 0, 1, 'C5', 0.82); rh16(18, 1, 1, 'D5', 0.82); rh16(18, 2, 1, 'C5', 0.80); rh16(18, 3, 2, 'E5', 0.86); rh16(18, 5, 1, 'C5', 0.80); rh16(18, 6, 2, 'D5', 0.82);
  // Bar 19 (C/G -> G7)
  stride(19, 'G2', S.CG, 'G2', S.G7);
  rh16(19, 0, 1, 'E5', 0.86); rh16(19, 1, 1, 'C5', 0.80); rh16(19, 2, 1, 'D5', 0.82); rh16(19, 3, 2, 'E5', 0.86); rh16(19, 5, 1, 'B4', 0.80); rh16(19, 6, 2, 'D5', 0.82);
  // Bar 20 (C cadence + chromatic pickup into Strain B)
  lh16(20, 0, 1.5, 'C2', 0.72); lh16(20, 2, 1.5, S.C, 0.66); lh16(20, 4, 2, 'C2', 0.70);
  rh16(20, 0, 4, ['E4', 'G4', 'C5'], 0.84); rh16(20, 5, 1, 'E4', 0.76); rh16(20, 6, 1, 'F4', 0.78); rh16(20, 7, 1, 'F#4', 0.80);

  // ---- STRAIN B (Bars 21-36): Bright ragtime octave/chord syncopations ----
  // Bar 21 (C)
  stride(21, 'C2', S.C, 'G2', S.C, 0.68);
  rh16(21, 0, 1, ['G4', 'E5'], 0.84); rh16(21, 1, 1, ['A4', 'F5'], 0.84); rh16(21, 2, 1, ['G4', 'E5'], 0.82);
  rh16(21, 3, 2, 'C5', 0.82); rh16(21, 5, 1, ['E4', 'C5'], 0.80); rh16(21, 6, 2, ['G4', 'E5'], 0.86);
  // Bar 22 (C)
  stride(22, 'C2', S.C, 'E2', S.C, 0.68);
  rh16(22, 0, 1, ['E4', 'C5'], 0.80); rh16(22, 1, 1, ['G4', 'E5'], 0.84); rh16(22, 2, 1, ['E4', 'C5'], 0.80);
  rh16(22, 3, 2, ['G4', 'E5'], 0.86); rh16(22, 5, 1, ['A4', 'F5'], 0.84); rh16(22, 6, 2, ['G4', 'E5'], 0.84);
  // Bar 23 (F)
  stride(23, 'F2', S.F, 'C3', S.F, 0.68);
  rh16(23, 0, 1, ['A4', 'F5'], 0.86); rh16(23, 1, 1, ['C5', 'A5'], 0.88); rh16(23, 2, 1, ['A4', 'F5'], 0.84);
  rh16(23, 3, 2, ['C5', 'A5'], 0.88); rh16(23, 5, 1, ['G4', 'E5'], 0.84); rh16(23, 6, 2, ['A4', 'F5'], 0.86);
  // Bar 24 (C)
  stride(24, 'C2', S.C, 'G2', S.C, 0.68);
  rh16(24, 0, 4, ['G4', 'C5', 'E5'], 0.84); rh16(24, 5, 1, 'E4', 0.76); rh16(24, 6, 1, 'F4', 0.78); rh16(24, 7, 1, 'F#4', 0.80);

  // Bar 25 (C -> A7)
  stride(25, 'C2', S.C, 'A2', S.A7, 0.68);
  rh16(25, 0, 1, ['G4', 'E5'], 0.84); rh16(25, 1, 1, ['A4', 'F5'], 0.84); rh16(25, 2, 1, ['G4', 'E5'], 0.82);
  rh16(25, 3, 2, 'C5', 0.82); rh16(25, 5, 1, ['E4', 'C#5'], 0.82); rh16(25, 6, 2, ['G4', 'E5'], 0.86);
  // Bar 26 (Dm -> D7)
  stride(26, 'D2', S.Dm, 'D2', S.D7, 0.68);
  rh16(26, 0, 1, ['F4', 'D5'], 0.84); rh16(26, 1, 1, ['A4', 'F5'], 0.86); rh16(26, 2, 1, ['F4', 'D5'], 0.82);
  rh16(26, 3, 2, ['A4', 'F5'], 0.86); rh16(26, 5, 1, ['F#4', 'D5'], 0.84); rh16(26, 6, 2, ['A4', 'F#5'], 0.88);
  // Bar 27 (G7)
  stride(27, 'G2', S.G7, 'D2', S.G7, 0.68);
  rh16(27, 0, 1, ['G4', 'G5'], 0.88); rh16(27, 1, 1, ['F4', 'F5'], 0.86); rh16(27, 2, 1, ['E4', 'E5'], 0.84);
  rh16(27, 3, 2, ['D4', 'D5'], 0.84); rh16(27, 5, 1, 'B4', 0.80); rh16(27, 6, 2, 'D5', 0.82);
  // Bar 28 (G7 turnaround)
  stride(28, 'G2', S.G7, 'G2', S.G7, 0.68);
  rh16(28, 0, 4, ['G4', 'B4', 'D5'], 0.84); rh16(28, 5, 1, 'E4', 0.76); rh16(28, 6, 1, 'F4', 0.78); rh16(28, 7, 1, 'F#4', 0.80);

  // Bar 29 (C)
  stride(29, 'C2', S.C, 'G2', S.C, 0.70);
  rh16(29, 0, 1, ['G4', 'E5'], 0.86); rh16(29, 1, 1, ['A4', 'F5'], 0.86); rh16(29, 2, 1, ['G4', 'E5'], 0.84);
  rh16(29, 3, 2, 'C5', 0.84); rh16(29, 5, 1, ['E4', 'C5'], 0.82); rh16(29, 6, 2, ['G4', 'E5'], 0.86);
  // Bar 30 (C7)
  stride(30, 'C2', S.C7, 'E2', S.C7, 0.70);
  rh16(30, 0, 1, ['E4', 'C5'], 0.82); rh16(30, 1, 1, ['G4', 'E5'], 0.84); rh16(30, 2, 1, ['G4', 'E5'], 0.84);
  rh16(30, 3, 2, ['Bb4', 'G5'], 0.88); rh16(30, 5, 1, ['A4', 'F5'], 0.86); rh16(30, 6, 2, ['G4', 'E5'], 0.84);
  // Bar 31 (F)
  stride(31, 'F2', S.F, 'C3', S.F, 0.70);
  rh16(31, 0, 1, ['A4', 'F5'], 0.86); rh16(31, 1, 1, ['C5', 'A5'], 0.88); rh16(31, 2, 1, ['A4', 'F5'], 0.84);
  rh16(31, 3, 2, ['C5', 'A5'], 0.88); rh16(31, 5, 1, ['G4', 'E5'], 0.84); rh16(31, 6, 2, ['A4', 'F5'], 0.86);
  // Bar 32 (F#dim7 -> C/G)
  stride(32, 'F#2', S.Fsd, 'G2', S.CG, 0.72);
  rh16(32, 0, 1, ['A4', 'F#5'], 0.88); rh16(32, 1, 1, ['C5', 'A5'], 0.88); rh16(32, 2, 1, ['Eb5', 'C6'], 0.90);
  rh16(32, 3, 2, ['C5', 'A5'], 0.88); rh16(32, 5, 1, ['G4', 'E5'], 0.84); rh16(32, 6, 2, ['C5', 'G5'], 0.88);

  // Bar 33 (C -> A7)
  stride(33, 'C2', S.C, 'A2', S.A7, 0.70);
  rh16(33, 0, 1, ['E5', 'C6'], 0.88); rh16(33, 1, 1, ['D5', 'B5'], 0.86); rh16(33, 2, 1, ['C5', 'A5'], 0.86);
  rh16(33, 3, 2, ['G4', 'E5'], 0.84); rh16(33, 5, 1, ['E4', 'C#5'], 0.84); rh16(33, 6, 2, ['G4', 'E5'], 0.86);
  // Bar 34 (Dm -> G7)
  stride(34, 'D2', S.Dm, 'G2', S.G7, 0.70);
  rh16(34, 0, 1, ['F4', 'D5'], 0.84); rh16(34, 1, 1, ['A4', 'F5'], 0.86); rh16(34, 2, 1, ['G4', 'E5'], 0.84);
  rh16(34, 3, 2, ['F4', 'D5'], 0.84); rh16(34, 5, 1, ['B4', 'D5'], 0.82); rh16(34, 6, 2, ['D5', 'F5'], 0.86);
  // Bar 35 (C/G -> G7)
  stride(35, 'G2', S.CG, 'G2', S.G7, 0.72);
  rh16(35, 0, 1, ['E4', 'C5'], 0.86); rh16(35, 1, 1, ['G4', 'E5'], 0.88); rh16(35, 2, 1, ['D4', 'B4'], 0.84);
  rh16(35, 3, 2, ['F4', 'D5'], 0.86); rh16(35, 5, 1, ['G4', 'B4'], 0.84); rh16(35, 6, 2, ['F4', 'D5'], 0.86);
  // Bar 36 (C triumphant ragtime finale)
  lh16(36, 0, 2, ['C2', 'C3'], 0.76); lh16(36, 2, 2, ['G2', 'G3'], 0.74); lh16(36, 4, 4, ['C2', 'C3'], 0.80);
  rh16(36, 0, 2, ['E4', 'G4', 'C5'], 0.86); rh16(36, 2, 2, ['G4', 'C5', 'E5'], 0.88); rh16(36, 4, 4, ['C5', 'E5', 'G5', 'C6'], 0.92);

  return writeMidiFile(midi, 'the-entertainer-joplin.mid', 36);
}

// Generate all 10 graded MIDI files
const results = [
  buildMinuetInG(),
  buildOdeToJoy(),
  buildGymnopedieNo1(),
  buildJazzBluesInF(),
  buildBachPrelude(),
  buildFurElise(),
  buildMidnightBallad(),
  buildMoonlightSonata(),
  buildChopinPreludeEMinor(),
  buildTheEntertainer(),
];

console.log('Generated 10 Graded Standard MIDI Files in public/songs/:');
for (const r of results) {
  console.log(
    ` - ${r.file.padEnd(28)} | ${String(r.measures).padStart(2)} bars | RH: ${String(r.rhNotes).padStart(3)} | LH: ${String(r.lhNotes).padStart(3)} | ${r.durationSec}s`
  );
}
