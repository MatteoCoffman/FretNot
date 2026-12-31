import { Midi } from '@tonejs/midi';

export type SongHand = 'RH' | 'LH' | 'backing' | 'muted';

export interface SongNote {
  id: string;
  midi: number;
  name: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  velocity: number; // 0..1
  trackIndex: number;
  hand: SongHand;
  measure: number; // 1-indexed
}

export interface SongTrack {
  index: number;
  name: string;
  instrument: string;
  channel: number;
  isPercussion: boolean;
  hand: SongHand;
  noteCount: number;
  minMidi: number;
  maxMidi: number;
}

export interface MeasureMarker {
  measure: number; // 1-indexed
  startSec: number;
  endSec: number;
  beatsPerMeasure: number;
  beatUnit: number;
  bpm: number;
}

export interface BeatMarker {
  beatIndex: number;
  measure: number;
  beatInMeasure: number; // 1-indexed
  timeSec: number;
  isDownbeat: boolean;
}

export interface ParsedSong {
  title: string;
  durationSec: number;
  bpm: number;
  timeSignature: [number, number];
  ppq: number;
  tracks: SongTrack[];
  notes: SongNote[];
  measures: MeasureMarker[];
  beats: BeatMarker[];
  minMidi: number;
  maxMidi: number;
  singleTrackSplitC4: boolean;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNumberToName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${octave}`;
}

function isPercussionTrack(track: {
  channel?: number;
  name?: string;
  instrument?: { percussion?: boolean; name?: string };
}): boolean {
  if (track.channel === 9) return true;
  if (track.instrument?.percussion) return true;
  const combined = `${track.name ?? ''} ${track.instrument?.name ?? ''}`.toLowerCase();
  if (/\b(drum|drums|drum\s*kit|percussion|perc|hi-?hat|snare|cymbal|timpani|click\s*track)\b/.test(combined)) {
    return true;
  }
  return false;
}

function inferTrackHandFromName(name: string): SongHand | null {
  const lower = name.toLowerCase();
  if (/\bright\b|\brh\b|melody|treble|soprano|lead/.test(lower)) return 'RH';
  if (/\bleft\b|\blh\b|bass|chord|accomp|harmony/.test(lower)) return 'LH';
  if (/backing|pad|string|brass|synth|choir|organ|guitar/.test(lower)) return 'backing';
  return null;
}

function computeActiveMidiBounds(notes: SongNote[]): { minMidi: number; maxMidi: number } {
  let minMidi = 127;
  let maxMidi = 0;
  let found = false;

  for (const n of notes) {
    if (n.hand === 'muted') continue;
    found = true;
    if (n.midi < minMidi) minMidi = n.midi;
    if (n.midi > maxMidi) maxMidi = n.midi;
  }

  if (!found) {
    return { minMidi: 48, maxMidi: 72 };
  }
  return { minMidi, maxMidi };
}

function findMeasureForTime(measures: MeasureMarker[], timeSec: number): number {
  if (measures.length === 0) return 1;
  let lo = 0;
  let hi = measures.length - 1;
  const eps = 0.002;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (measures[mid].startSec <= timeSec + eps) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const idx = Math.max(0, Math.min(measures.length - 1, hi));
  return measures[idx].measure;
}

function buildMeterGrid(midi: Midi, totalDurationSec: number): {
  measures: MeasureMarker[];
  beats: BeatMarker[];
  initialBpm: number;
  initialTimeSig: [number, number];
} {
  const ppq = midi.header.ppq || 480;
  const tempos = [...midi.header.tempos].sort((a, b) => a.ticks - b.ticks);
  const timeSigs = [...midi.header.timeSignatures].sort((a, b) => a.ticks - b.ticks);

  const initialBpm = Math.round(tempos[0]?.bpm ?? 120);
  const firstSig = timeSigs[0]?.timeSignature ?? [4, 4];
  const initialTimeSig: [number, number] = [firstSig[0] || 4, firstSig[1] || 4];

  const getBpmAtTick = (tick: number): number => {
    let bpm = tempos[0]?.bpm ?? 120;
    for (const t of tempos) {
      if (t.ticks <= tick) bpm = t.bpm;
      else break;
    }
    return Math.round(bpm);
  };

  const getTimeSigAtTick = (tick: number): [number, number] => {
    let sig: [number, number] = initialTimeSig;
    for (const ts of timeSigs) {
      if (ts.ticks <= tick && ts.timeSignature.length >= 2) {
        sig = [ts.timeSignature[0], ts.timeSignature[1]];
      } else if (ts.ticks > tick) {
        break;
      }
    }
    return sig;
  };

  let maxTick = 0;
  for (const track of midi.tracks) {
    for (const n of track.notes) {
      const endTick = n.ticks + n.durationTicks;
      if (endTick > maxTick) maxTick = endTick;
    }
  }
  if (maxTick === 0) {
    maxTick = ppq * 4;
  }

  const measures: MeasureMarker[] = [];
  const beats: BeatMarker[] = [];

  let currentTick = 0;
  let measureNum = 1;
  let beatIndex = 0;
  const maxMeasuresSafety = 2000;

  while (currentTick < maxTick + ppq * 0.25 && measureNum <= maxMeasuresSafety) {
    const [num, den] = getTimeSigAtTick(currentTick);
    const ticksPerBeat = Math.round(ppq * (4 / den));
    const ticksPerMeasure = Math.max(ticksPerBeat, ticksPerBeat * num);
    const startSec = midi.header.ticksToSeconds(currentTick);
    const endSec = midi.header.ticksToSeconds(currentTick + ticksPerMeasure);
    const bpm = getBpmAtTick(currentTick);

    measures.push({
      measure: measureNum,
      startSec,
      endSec,
      beatsPerMeasure: num,
      beatUnit: den,
      bpm,
    });

    for (let b = 0; b < num; b++) {
      const bTick = currentTick + b * ticksPerBeat;
      beats.push({
        beatIndex,
        measure: measureNum,
        beatInMeasure: b + 1,
        timeSec: midi.header.ticksToSeconds(bTick),
        isDownbeat: b === 0,
      });
      beatIndex++;
    }

    currentTick += ticksPerMeasure;
    measureNum++;

    if (startSec > totalDurationSec + 4) break;
  }

  return { measures, beats, initialBpm, initialTimeSig };
}

export function parseMidiArrayBuffer(
  buffer: ArrayBuffer,
  fallbackTitle = 'Untitled MIDI Song'
): ParsedSong {
  const midi = new Midi(buffer);

  const nonEmptyTracks = midi.tracks
    .map((track, originalIndex) => ({ track, originalIndex }))
    .filter(({ track }) => track.notes.length > 0);

  // Compute pitch & percussion stats per track
  const trackMeta = nonEmptyTracks.map(({ track, originalIndex }) => {
    let sum = 0;
    let min = 127;
    let max = 0;
    for (const n of track.notes) {
      sum += n.midi;
      if (n.midi < min) min = n.midi;
      if (n.midi > max) max = n.midi;
    }
    const avgMidi = sum / track.notes.length;
    const isPerc = isPercussionTrack(track);
    return {
      track,
      originalIndex,
      avgMidi,
      minMidi: min,
      maxMidi: max,
      isPercussion: isPerc,
      inferredHand: isPerc ? ('muted' as SongHand) : inferTrackHandFromName(track.name || ''),
    };
  });

  // Resolve ambiguous hand assignments among pitched tracks only (percussion stays 'muted')
  const pitchedTracks = trackMeta.filter((t) => !t.isPercussion);
  const unresolvedPitched = pitchedTracks.filter((t) => t.inferredHand === null);

  if (unresolvedPitched.length > 0) {
    const hasRh = pitchedTracks.some((t) => t.inferredHand === 'RH');
    const hasLh = pitchedTracks.some((t) => t.inferredHand === 'LH');

    if (pitchedTracks.length === 1) {
      unresolvedPitched[0].inferredHand = 'RH';
    } else {
      const sorted = [...unresolvedPitched].sort((a, b) => b.avgMidi - a.avgMidi);
      let assignedRh = hasRh;
      let assignedLh = hasLh;
      for (const item of sorted) {
        if (!assignedRh) {
          item.inferredHand = 'RH';
          assignedRh = true;
        } else if (!assignedLh) {
          item.inferredHand = 'LH';
          assignedLh = true;
        } else {
          item.inferredHand = 'backing';
        }
      }
    }
  }

  // Ensure at least one pitched track is playable if every pitched track matched 'backing'
  if (
    pitchedTracks.length > 0 &&
    !pitchedTracks.some((t) => t.inferredHand === 'RH' || t.inferredHand === 'LH')
  ) {
    const sorted = [...pitchedTracks].sort((a, b) => b.avgMidi - a.avgMidi);
    sorted[0].inferredHand = 'RH';
    if (sorted.length > 1) {
      sorted[1].inferredHand = 'LH';
    }
  }

  // Single pitched track piano auto-split around Middle C (MIDI 60) if wide range
  const splitSingleTrackByMiddleC =
    pitchedTracks.length === 1 &&
    pitchedTracks[0].minMidi < 55 &&
    pitchedTracks[0].maxMidi > 64;

  // Compute total duration
  let durationSec = midi.duration || 0;
  for (const { track } of trackMeta) {
    for (const n of track.notes) {
      const end = n.time + n.duration;
      if (end > durationSec) durationSec = end;
    }
  }

  const { measures, beats, initialBpm, initialTimeSig } = buildMeterGrid(midi, durationSec);

  const tracks: SongTrack[] = trackMeta.map((meta, idx) => ({
    index: idx,
    name:
      meta.track.name?.trim() ||
      (meta.isPercussion
        ? 'Drums / Percussion'
        : meta.inferredHand === 'RH'
          ? 'Right Hand'
          : meta.inferredHand === 'LH'
            ? 'Left Hand'
            : `Track ${idx + 1}`),
    instrument: meta.isPercussion
      ? meta.track.instrument.name || 'Percussion Kit'
      : meta.track.instrument.name || 'Acoustic Grand Piano',
    channel: meta.track.channel ?? 0,
    isPercussion: meta.isPercussion,
    hand: meta.inferredHand ?? 'backing',
    noteCount: meta.track.notes.length,
    minMidi: meta.minMidi,
    maxMidi: meta.maxMidi,
  }));

  const notes: SongNote[] = [];

  trackMeta.forEach((meta, idx) => {
    const trackHand = meta.inferredHand ?? 'backing';
    const shouldSplitThisTrack = splitSingleTrackByMiddleC && !meta.isPercussion;
    meta.track.notes.forEach((n, noteIdx) => {
      const startSec = Math.max(0, n.time);
      const durSec = Math.max(0.04, n.duration);
      const endSec = startSec + durSec;
      const hand: SongHand = shouldSplitThisTrack
        ? n.midi >= 60
          ? 'RH'
          : 'LH'
        : trackHand;

      notes.push({
        id: `t${idx}-n${noteIdx}-${n.midi}`,
        midi: n.midi,
        name: n.name || midiNumberToName(n.midi),
        startSec,
        endSec,
        durationSec: durSec,
        velocity: Math.max(0.05, Math.min(1, n.velocity ?? 0.75)),
        trackIndex: idx,
        hand,
        measure: findMeasureForTime(measures, startSec),
      });
    });
  });

  notes.sort((a, b) => {
    const diff = a.startSec - b.startSec;
    if (Math.abs(diff) > 1e-6) return diff;
    return a.midi - b.midi;
  });

  const { minMidi, maxMidi } = computeActiveMidiBounds(notes);
  const cleanTitle = (midi.name || '').trim() || fallbackTitle;

  return {
    title: cleanTitle,
    durationSec,
    bpm: initialBpm,
    timeSignature: initialTimeSig,
    ppq: midi.header.ppq || 480,
    tracks,
    notes,
    measures,
    beats,
    minMidi,
    maxMidi,
    singleTrackSplitC4: splitSingleTrackByMiddleC,
  };
}

/**
 * Pure helper: reassigns a track's role ('RH' | 'LH' | 'backing' | 'muted'),
 * updates all notes belonging to that track, and refreshes playable min/max MIDI bounds.
 */
export function reassignTrackHand(
  song: ParsedSong,
  trackIndex: number,
  hand: SongHand
): ParsedSong {
  const targetExists = song.tracks.some((t) => t.index === trackIndex);
  if (!targetExists) return song;

  const tracks = song.tracks.map((t) =>
    t.index === trackIndex ? { ...t, hand } : t
  );
  const notes = song.notes.map((n) =>
    n.trackIndex === trackIndex ? { ...n, hand } : n
  );

  const { minMidi, maxMidi } = computeActiveMidiBounds(notes);

  return {
    ...song,
    tracks,
    notes,
    minMidi,
    maxMidi,
    singleTrackSplitC4: false,
  };
}

/**
 * Pure helper: splits (or unsplits) a single-piano-track song at Middle C (MIDI 60):
 * notes >= 60 -> 'RH', notes < 60 -> 'LH'.
 */
export function setSingleTrackSplitAtC4(
  song: ParsedSong,
  enabled: boolean,
  trackIndex?: number
): ParsedSong {
  const pitchedTracks = song.tracks.filter((t) => !t.isPercussion);
  const targetTrack =
    trackIndex !== undefined
      ? song.tracks.find((t) => t.index === trackIndex)
      : pitchedTracks[0];
  if (!targetTrack) return song;

  const fallbackHand: SongHand =
    targetTrack.hand === 'muted' || targetTrack.hand === 'backing'
      ? 'RH'
      : targetTrack.hand;

  const tracks = song.tracks.map((t) =>
    t.index === targetTrack.index ? { ...t, hand: fallbackHand } : t
  );

  const notes = song.notes.map((n) => {
    if (n.trackIndex !== targetTrack.index) return n;
    return {
      ...n,
      hand: enabled ? (n.midi >= 60 ? 'RH' : 'LH') : fallbackHand,
    };
  });

  const { minMidi, maxMidi } = computeActiveMidiBounds(notes);

  return {
    ...song,
    tracks,
    notes,
    minMidi,
    maxMidi,
    singleTrackSplitC4: enabled,
  };
}
