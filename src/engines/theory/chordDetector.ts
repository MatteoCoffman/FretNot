import { Chord, Note } from "@tonaljs/tonal";
import { formatSlashLabel } from "./chordDetection";
import {
  extractChordToken,
  getToneRoleInfoFromRoot,
  parseChordRoot,
  type ChordToneRole,
  type ToneRoleInfo,
} from "./chordToneRoles";
import { normalizeNote, pitchClass } from "./voicing";

export interface DetectedNoteDetail {
  midi: number;
  name: string;
  pitchClass: string;
  role: ChordToneRole | null;
  interval: string | null;
  shortLabel: string | null;
}

export interface DetectedChordResult {
  symbol: string | null;
  alternatives: string[];
  root: string | null;
  bassNote: string | null;
  quality: string | null;
  notes: string[];
  pitchClasses: string[];
  toneRoles: Map<number, ToneRoleInfo>;
  roleByPitchClass: Map<number, ChordToneRole>;
  noteDetails: DetectedNoteDetail[];
}

function cleanTonalSymbol(raw: string): string {
  // Tonal formats plain major triads as "CM" or "CM/E"; display cleanly as "C" or "C/E"
  return raw.replace(/^([A-G][#b]?)M(\/.*)?$/, "$1$2");
}

export function detectChordFromMidi(midis: number[]): DetectedChordResult {
  const sortedMidis = [...new Set(midis.filter((m) => Number.isFinite(m) && m >= 0 && m <= 127))].sort(
    (a, b) => a - b
  );

  if (sortedMidis.length === 0) {
    return {
      symbol: null,
      alternatives: [],
      root: null,
      bassNote: null,
      quality: null,
      notes: [],
      pitchClasses: [],
      toneRoles: new Map(),
      roleByPitchClass: new Map(),
      noteDetails: [],
    };
  }

  const notes = sortedMidis.map((m) => Note.fromMidiSharps(m));
  const uniquePitchClasses: string[] = [];
  const seenPcs = new Set<number>();

  for (const noteName of notes) {
    const pcName = normalizeNote(Note.pitchClass(noteName));
    const pcNum = pitchClass(pcName);
    if (pcNum !== null && !seenPcs.has(pcNum)) {
      seenPcs.add(pcNum);
      uniquePitchClasses.push(pcName);
    }
  }

  const bassNote = uniquePitchClasses[0] ?? null;

  // Single note (or octave doublings)
  if (uniquePitchClasses.length === 1 && bassNote) {
    const rootMidi = sortedMidis[0];
    const toneRoles = new Map<number, ToneRoleInfo>();
    const roleByPitchClass = new Map<number, ChordToneRole>();
    const noteDetails: DetectedNoteDetail[] = sortedMidis.map((midi, idx) => {
      const name = notes[idx];
      const pcName = normalizeNote(Note.pitchClass(name));
      const info = getToneRoleInfoFromRoot(bassNote, pcName, {
        rootMidi,
        noteMidi: midi,
      });
      if (info) {
        toneRoles.set(midi, info);
        const pcNum = pitchClass(pcName);
        if (pcNum !== null) roleByPitchClass.set(pcNum, info.role);
      }
      return {
        midi,
        name,
        pitchClass: pcName,
        role: info?.role ?? null,
        interval: info?.interval ?? null,
        shortLabel: info?.shortLabel ?? null,
      };
    });

    return {
      symbol: null,
      alternatives: [],
      root: bassNote,
      bassNote,
      quality: null,
      notes,
      pitchClasses: uniquePitchClasses,
      toneRoles,
      roleByPitchClass,
      noteDetails,
    };
  }

  const rawDetected = Chord.detect(uniquePitchClasses);
  const formattedCandidates: string[] = [];
  const seenSymbols = new Set<string>();

  for (const candidate of rawDetected) {
    const cleaned = cleanTonalSymbol(candidate);
    const candidateRoot = parseChordRoot(cleaned);
    const withSlash = formatSlashLabel(cleaned, candidateRoot, bassNote);
    if (!seenSymbols.has(withSlash)) {
      seenSymbols.add(withSlash);
      formattedCandidates.push(withSlash);
    }
  }

  // Tonal orders candidates by harmonic simplicity (e.g. C/E before Em#5).
  const primarySymbol: string | null = formattedCandidates[0] ?? null;

  const alternatives = formattedCandidates.filter((s) => s !== primarySymbol);
  const root = primarySymbol ? parseChordRoot(primarySymbol) : bassNote;

  let quality: string | null = null;
  if (primarySymbol) {
    const chordInfo = Chord.get(extractChordToken(primarySymbol));
    quality = chordInfo.quality && chordInfo.quality !== "Unknown"
      ? chordInfo.quality
      : chordInfo.name || null;
  }

  // Determine lowest MIDI matching the detected root for compound interval labels
  const rootPc = root ? pitchClass(root) : null;
  let rootMidi: number | null = sortedMidis[0] ?? null;
  if (rootPc !== null) {
    const matchingRootMidi = sortedMidis.find((m) => m % 12 === rootPc);
    if (matchingRootMidi !== undefined) {
      rootMidi = matchingRootMidi;
    }
  }

  const toneRoles = new Map<number, ToneRoleInfo>();
  const roleByPitchClass = new Map<number, ChordToneRole>();
  const noteDetails: DetectedNoteDetail[] = sortedMidis.map((midi, idx) => {
    const name = notes[idx];
    const pcName = normalizeNote(Note.pitchClass(name));
    const info = root
      ? getToneRoleInfoFromRoot(root, pcName, { rootMidi, noteMidi: midi })
      : null;

    if (info) {
      toneRoles.set(midi, info);
      const pcNum = pitchClass(pcName);
      if (pcNum !== null && !roleByPitchClass.has(pcNum)) {
        roleByPitchClass.set(pcNum, info.role);
      }
    }

    return {
      midi,
      name,
      pitchClass: pcName,
      role: info?.role ?? null,
      interval: info?.interval ?? null,
      shortLabel: info?.shortLabel ?? null,
    };
  });

  return {
    symbol: primarySymbol,
    alternatives,
    root,
    bassNote,
    quality,
    notes,
    pitchClasses: uniquePitchClasses,
    toneRoles,
    roleByPitchClass,
    noteDetails,
  };
}
