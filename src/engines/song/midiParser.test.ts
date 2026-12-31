import fs from 'node:fs';
import path from 'node:path';
import { Midi } from '@tonejs/midi';
import { describe, it, expect } from 'vitest';
import { BUNDLED_SONGS } from '../../features/songs/sampleSongs';
import {
  parseMidiArrayBuffer,
  reassignTrackHand,
  setSingleTrackSplitAtC4,
} from './midiParser';

function loadMidiArrayBuffer(relPath: string): ArrayBuffer {
  const fullPath = path.resolve(process.cwd(), relPath);
  const buf = fs.readFileSync(fullPath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function toArrayBuffer(midi: Midi): ArrayBuffer {
  const bytes = midi.toArray();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe('midiParser with all 10 graded bundled SMF .mid files', () => {
  it('validates all bundled songs in BUNDLED_SONGS parse cleanly with RH & LH tracks', () => {
    expect(BUNDLED_SONGS.length).toBe(10);

    for (const song of BUNDLED_SONGS) {
      const relPath = path.join('public', song.url.replace(/^\//, ''));
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath), `Missing bundled MIDI file: ${relPath}`).toBe(true);

      const ab = loadMidiArrayBuffer(relPath);
      const parsed = parseMidiArrayBuffer(ab, song.title);

      expect(parsed.tracks.length, `${song.id} should have 2 piano tracks`).toBe(2);
      expect(parsed.durationSec, `${song.id} durationSec`).toBeGreaterThan(15);
      expect(parsed.bpm, `${song.id} bpm`).toBeGreaterThan(30);
      expect(parsed.measures.length, `${song.id} measures`).toBeGreaterThanOrEqual(song.measures);

      const rhNotes = parsed.notes.filter((n) => n.hand === 'RH');
      const lhNotes = parsed.notes.filter((n) => n.hand === 'LH');
      expect(rhNotes.length, `${song.id} RH notes`).toBeGreaterThan(20);
      expect(lhNotes.length, `${song.id} LH notes`).toBeGreaterThan(20);

      // Verify chronological sorting
      for (let i = 1; i < parsed.notes.length; i++) {
        expect(parsed.notes[i].startSec).toBeGreaterThanOrEqual(
          parsed.notes[i - 1].startSec - 1e-6
        );
      }
    }
  });

  it('parses bach-prelude-c-major.mid with all 35 Urtext measures and RH/LH separation', () => {
    const ab = loadMidiArrayBuffer('public/songs/bach-prelude-c-major.mid');
    const parsed = parseMidiArrayBuffer(ab, 'Bach Prelude');

    expect(parsed.title).toContain('Prelude in C Major');
    expect(parsed.bpm).toBe(76);
    expect(parsed.timeSignature).toEqual([4, 4]);
    expect(parsed.measures.length).toBeGreaterThanOrEqual(35);

    const rhNotes = parsed.notes.filter((n) => n.hand === 'RH');
    const lhNotes = parsed.notes.filter((n) => n.hand === 'LH');
    expect(rhNotes.length).toBe(415);
    expect(lhNotes.length).toBe(134);

    expect(parsed.notes[0].midi).toBe(60);
    expect(parsed.notes[0].measure).toBe(1);
    expect(parsed.notes[parsed.notes.length - 1].measure).toBe(35);
  });

  it('parses midnight-ballad-c.mid cleanly and confirms confessin-jazz-ballad.mid was removed', () => {
    const legacyPath = path.resolve(process.cwd(), 'public/songs/confessin-jazz-ballad.mid');
    expect(fs.existsSync(legacyPath)).toBe(false);

    const ab = loadMidiArrayBuffer('public/songs/midnight-ballad-c.mid');
    const parsed = parseMidiArrayBuffer(ab, 'Midnight Ballad in C');

    expect(parsed.title).toContain('Midnight Ballad');
    expect(parsed.bpm).toBe(88);
    expect(parsed.timeSignature).toEqual([4, 4]);
    expect(parsed.measures.length).toBeGreaterThanOrEqual(33);
    expect(parsed.tracks.length).toBe(2);

    const rhNotes = parsed.notes.filter((n) => n.hand === 'RH');
    const lhNotes = parsed.notes.filter((n) => n.hand === 'LH');
    expect(rhNotes.length).toBeGreaterThan(100);
    expect(lhNotes.length).toBeGreaterThan(200);
  });
});

describe('midiParser multi-track robustness & percussion filtering', () => {
  it('auto-mutes channel 10 (channel === 9) percussion tracks so drums never fall onto piano keys', () => {
    const midi = new Midi();
    midi.name = 'Pop Band Arrangement';
    midi.header.setTempo(110);

    const melody = midi.addTrack();
    melody.name = 'Piano Lead';
    melody.channel = 0;
    melody.addNote({ midi: 72, time: 0, duration: 0.5, velocity: 0.8 });
    melody.addNote({ midi: 76, time: 0.5, duration: 0.5, velocity: 0.8 });

    const drums = midi.addTrack();
    drums.name = 'Kit';
    drums.channel = 9;
    drums.addNote({ midi: 27, time: 0, duration: 0.1, velocity: 0.9 });
    drums.addNote({ midi: 36, time: 0.25, duration: 0.1, velocity: 0.9 });
    drums.addNote({ midi: 42, time: 0.5, duration: 0.1, velocity: 0.7 });
    drums.addNote({ midi: 87, time: 0.75, duration: 0.1, velocity: 0.8 });

    const parsed = parseMidiArrayBuffer(toArrayBuffer(midi), 'Pop Band');

    const drumTrack = parsed.tracks.find((t) => t.channel === 9);
    expect(drumTrack).toBeDefined();
    expect(drumTrack?.isPercussion).toBe(true);
    expect(drumTrack?.hand).toBe('muted');

    const drumNotes = parsed.notes.filter((n) => n.trackIndex === drumTrack!.index);
    expect(drumNotes.length).toBe(4);
    expect(drumNotes.every((n) => n.hand === 'muted')).toBe(true);

    expect(parsed.minMidi).toBe(72);
    expect(parsed.maxMidi).toBe(76);
  });

  it('parses arbitrary multi-track .mid files and accurately re-routes notes via reassignTrackHand', () => {
    const midi = new Midi();
    midi.name = 'Four Track Song';
    midi.header.setTempo(96);

    const t0 = midi.addTrack();
    t0.name = 'Synth Lead';
    t0.channel = 0;
    t0.addNote({ midi: 74, time: 0, duration: 0.5 });

    const t1 = midi.addTrack();
    t1.name = 'Electric Piano';
    t1.channel = 1;
    t1.addNote({ midi: 60, time: 0, duration: 1.0 });

    const t2 = midi.addTrack();
    t2.name = 'Upright Bass';
    t2.channel = 2;
    t2.addNote({ midi: 40, time: 0, duration: 1.0 });

    const t3 = midi.addTrack();
    t3.name = 'Standard Drums';
    t3.channel = 9;
    t3.addNote({ midi: 36, time: 0, duration: 0.1 });

    const parsed = parseMidiArrayBuffer(toArrayBuffer(midi), 'Four Track');
    expect(parsed.tracks).toHaveLength(4);
    expect(parsed.tracks[0].hand).toBe('RH');
    expect(parsed.tracks[2].hand).toBe('LH');
    expect(parsed.tracks[1].hand).toBe('backing');
    expect(parsed.tracks[3].hand).toBe('muted');

    let updated = reassignTrackHand(parsed, 1, 'LH');
    updated = reassignTrackHand(updated, 2, 'backing');

    expect(updated.tracks[1].hand).toBe('LH');
    expect(updated.tracks[2].hand).toBe('backing');
    expect(updated.notes.filter((n) => n.trackIndex === 1).every((n) => n.hand === 'LH')).toBe(true);
    expect(updated.notes.filter((n) => n.trackIndex === 2).every((n) => n.hand === 'backing')).toBe(true);

    const mutedBass = reassignTrackHand(updated, 2, 'muted');
    expect(mutedBass.tracks[2].hand).toBe('muted');
    expect(mutedBass.notes.filter((n) => n.trackIndex === 2).every((n) => n.hand === 'muted')).toBe(true);
    expect(mutedBass.minMidi).toBe(60);
    expect(mutedBass.maxMidi).toBe(74);
  });

  it('supports toggling Split Single Track at C4 for Type-0 single-track piano .mid files', () => {
    const midi = new Midi();
    midi.name = 'Solo Piano Single Track';
    const piano = midi.addTrack();
    piano.name = 'Piano';
    piano.channel = 0;
    piano.addNote({ midi: 48, time: 0, duration: 0.5 });
    piano.addNote({ midi: 55, time: 0.5, duration: 0.5 });
    piano.addNote({ midi: 60, time: 1.0, duration: 0.5 });
    piano.addNote({ midi: 72, time: 1.5, duration: 0.5 });

    const parsed = parseMidiArrayBuffer(toArrayBuffer(midi));
    expect(parsed.singleTrackSplitC4).toBe(true);
    expect(parsed.notes.filter((n) => n.hand === 'LH').map((n) => n.midi)).toEqual([48, 55]);
    expect(parsed.notes.filter((n) => n.hand === 'RH').map((n) => n.midi)).toEqual([60, 72]);

    const unified = setSingleTrackSplitAtC4(parsed, false);
    expect(unified.singleTrackSplitC4).toBe(false);
    expect(unified.notes.every((n) => n.hand === 'RH')).toBe(true);

    const resplit = setSingleTrackSplitAtC4(unified, true);
    expect(resplit.singleTrackSplitC4).toBe(true);
    expect(resplit.notes.filter((n) => n.hand === 'LH').map((n) => n.midi)).toEqual([48, 55]);
    expect(resplit.notes.filter((n) => n.hand === 'RH').map((n) => n.midi)).toEqual([60, 72]);
  });
});
