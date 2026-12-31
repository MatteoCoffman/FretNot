import { describe, it, expect } from 'vitest';
import {
  isMusicXmlBuffer,
  isMusicXmlFileName,
  parseMusicXml,
  parseSongArrayBuffer,
} from './musicXmlParser';

const SAMPLE_PIANO_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work>
    <work-title>C Major Study</work-title>
  </work>
  <part-list>
    <score-part id="P1">
      <part-name>Piano</part-name>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <time>
          <beats>4</beats>
          <beat-type>4</beat-type>
        </time>
        <staves>2</staves>
      </attributes>
      <direction>
        <direction-type>
          <metronome>
            <beat-unit>quarter</beat-unit>
            <per-minute>120</per-minute>
          </metronome>
        </direction-type>
        <sound tempo="120"/>
      </direction>
      <!-- Staff 1 (RH): C5+E5 chord (half note = 4 divs) + G5 tied to m.2 (half note = 4 divs) -->
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>4</duration>
        <staff>1</staff>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>5</octave></pitch>
        <duration>4</duration>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>G</step><octave>5</octave></pitch>
        <duration>4</duration>
        <tie type="start"/>
        <staff>1</staff>
      </note>
      <!-- Backup whole measure (8 divs) to Staff 2 (LH) -->
      <backup><duration>8</duration></backup>
      <note>
        <pitch><step>C</step><octave>3</octave></pitch>
        <duration>4</duration>
        <staff>2</staff>
      </note>
      <note>
        <rest/>
        <duration>2</duration>
        <staff>2</staff>
      </note>
      <note>
        <pitch><step>G</step><octave>3</octave></pitch>
        <duration>2</duration>
        <staff>2</staff>
      </note>
    </measure>
    <measure number="2">
      <!-- Staff 1 (RH): G5 tie stop (quarter = 2 divs) + F#5 (quarter = 2 divs) + rest (half = 4 divs) -->
      <note>
        <pitch><step>G</step><octave>5</octave></pitch>
        <duration>2</duration>
        <tie type="stop"/>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>F</step><alter>1</alter><octave>5</octave></pitch>
        <duration>2</duration>
        <staff>1</staff>
      </note>
      <note>
        <rest/>
        <duration>4</duration>
        <staff>1</staff>
      </note>
      <backup><duration>8</duration></backup>
      <note>
        <pitch><step>B</step><alter>-1</alter><octave>2</octave></pitch>
        <duration>8</duration>
        <staff>2</staff>
      </note>
    </measure>
  </part>
</score-partwise>`;

describe('musicXmlParser', () => {
  it('parses piano grand-staff MusicXML with divisions, tempo, chords, rests, accidentals, backup, and ties', () => {
    const parsed = parseMusicXml(SAMPLE_PIANO_MUSICXML, 'Fallback');

    expect(parsed.title).toBe('C Major Study');
    expect(parsed.bpm).toBe(120);
    expect(parsed.timeSignature).toEqual([4, 4]);
    expect(parsed.measures).toHaveLength(2);
    expect(parsed.measures[0].startSec).toBeCloseTo(0, 4);
    expect(parsed.measures[1].startSec).toBeCloseTo(2.0, 4);
    expect(parsed.tracks).toHaveLength(2);

    const rhNotes = parsed.notes.filter((n) => n.hand === 'RH');
    const lhNotes = parsed.notes.filter((n) => n.hand === 'LH');

    // RH: C5 (72), E5 (76) simultaneous chord at t=0, G5 (79) tied across barline (1.0s + 0.5s = 1.5s), F#5 (78) at t=2.5s
    expect(rhNotes).toHaveLength(4);
    const c5 = rhNotes.find((n) => n.midi === 72)!;
    const e5 = rhNotes.find((n) => n.midi === 76)!;
    const g5 = rhNotes.find((n) => n.midi === 79)!;
    const fs5 = rhNotes.find((n) => n.midi === 78)!;

    expect(c5.startSec).toBeCloseTo(0, 4);
    expect(e5.startSec).toBeCloseTo(0, 4);
    expect(c5.durationSec).toBeCloseTo(1.0, 4);

    // Tied G5 merges m.1 beat 3-4 (1.0s) + m.2 beat 1 (0.5s) = 1.5s!
    expect(g5.startSec).toBeCloseTo(1.0, 4);
    expect(g5.durationSec).toBeCloseTo(1.5, 4);
    expect(g5.endSec).toBeCloseTo(2.5, 4);

    // F#5 (alter +1) starts at m.2 beat 2 = 2.5s
    expect(fs5.startSec).toBeCloseTo(2.5, 4);
    expect(fs5.measure).toBe(2);

    // LH: C3 (48) at 0s, rest at 1.0s..1.5s, G3 (55) at 1.5s, Bb2 (46, alter -1) at 2.0s
    expect(lhNotes).toHaveLength(3);
    expect(lhNotes.map((n) => n.midi)).toEqual([48, 55, 46]);
    expect(lhNotes[1].startSec).toBeCloseTo(1.5, 4);
    expect(lhNotes[2].startSec).toBeCloseTo(2.0, 4);
    expect(lhNotes[2].durationSec).toBeCloseTo(2.0, 4);
  });

  it('detects MusicXML filenames & buffers cleanly via parseSongArrayBuffer', () => {
    expect(isMusicXmlFileName('minuet.musicxml')).toBe(true);
    expect(isMusicXmlFileName('score.xml')).toBe(true);
    expect(isMusicXmlFileName('bach.mid')).toBe(false);

    const bytes = new TextEncoder().encode(SAMPLE_PIANO_MUSICXML);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    expect(isMusicXmlBuffer(ab)).toBe(true);

    const parsed = parseSongArrayBuffer(ab, 'study.musicxml');
    expect(parsed.title).toBe('C Major Study');
    expect(parsed.notes.length).toBe(7);
  });
});
