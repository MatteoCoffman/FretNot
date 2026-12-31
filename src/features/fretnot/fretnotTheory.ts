import { Chord, Interval, Note } from "@tonaljs/tonal";
import { formatSlashLabel } from "../../engines/theory/chordDetection";
import {
  FRET_COUNT,
  getNoteName,
  normalizeNote,
} from "../../engines/theory/voicing";

export const NOTE_SEQUENCE = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export const STRINGS = [
  { id: "string-1", label: "E", register: "E4" },
  { id: "string-2", label: "B", register: "B3" },
  { id: "string-3", label: "G", register: "G3" },
  { id: "string-4", label: "D", register: "D3" },
  { id: "string-5", label: "A", register: "A2" },
  { id: "string-6", label: "E", register: "E2" },
] as const;

export const STRING_BASE_MIDI = STRINGS.map(
  (stringMeta) => Note.midi(stringMeta.register) ?? 0
);

export { FRET_COUNT };
export const MARKER_FRETS = [3, 5, 7, 9, 12, 15] as const;
export const ROOT_NOTES = NOTE_SEQUENCE;

export type ChordQuality = {
  label: string;
  id: string;
  intervals: string[];
  group: "Triads & basics" | "Sevenths" | "Sixths" | "Extensions";
};

export const CHORD_QUALITIES: ChordQuality[] = [
  {
    label: "Major",
    id: "maj",
    intervals: ["1P", "3M", "5P"],
    group: "Triads & basics",
  },
  {
    label: "Minor",
    id: "min",
    intervals: ["1P", "3m", "5P"],
    group: "Triads & basics",
  },
  {
    label: "Sus2",
    id: "sus2",
    intervals: ["1P", "2M", "5P"],
    group: "Triads & basics",
  },
  {
    label: "Sus4",
    id: "sus4",
    intervals: ["1P", "4P", "5P"],
    group: "Triads & basics",
  },
  {
    label: "Diminished",
    id: "dim",
    intervals: ["1P", "3m", "5d"],
    group: "Triads & basics",
  },
  {
    label: "Augmented",
    id: "aug",
    intervals: ["1P", "3M", "5A"],
    group: "Triads & basics",
  },
  {
    label: "Dominant 7",
    id: "7",
    intervals: ["1P", "3M", "5P", "7m"],
    group: "Sevenths",
  },
  {
    label: "Major 7",
    id: "maj7",
    intervals: ["1P", "3M", "5P", "7M"],
    group: "Sevenths",
  },
  {
    label: "Minor 7",
    id: "m7",
    intervals: ["1P", "3m", "5P", "7m"],
    group: "Sevenths",
  },
  {
    label: "Diminished 7",
    id: "dim7",
    intervals: ["1P", "3m", "5d", "6M"],
    group: "Sevenths",
  },
  {
    label: "Half-diminished (m7b5)",
    id: "m7b5",
    intervals: ["1P", "3m", "5d", "7m"],
    group: "Sevenths",
  },
  {
    label: "Major 6",
    id: "maj6",
    intervals: ["1P", "3M", "5P", "6M"],
    group: "Sixths",
  },
  {
    label: "Minor 6",
    id: "m6",
    intervals: ["1P", "3m", "5P", "6M"],
    group: "Sixths",
  },
  {
    label: "Minor ♭6",
    id: "mb6",
    intervals: ["1P", "3m", "5P", "6m"],
    group: "Sixths",
  },
  {
    label: "Dominant 9",
    id: "9",
    intervals: ["1P", "3M", "5P", "7m", "9M"],
    group: "Extensions",
  },
  {
    label: "Dominant 13",
    id: "13",
    intervals: ["1P", "3M", "5P", "7m", "9M", "13M"],
    group: "Extensions",
  },
  {
    label: "Dominant 7(b9)",
    id: "7b9",
    intervals: ["1P", "3M", "5P", "7m", "9m"],
    group: "Extensions",
  },
  {
    label: "Major 9",
    id: "maj9",
    intervals: ["1P", "3M", "5P", "7M", "9M"],
    group: "Extensions",
  },
  {
    label: "Major 13",
    id: "maj13",
    intervals: ["1P", "3M", "5P", "7M", "9M", "13M"],
    group: "Extensions",
  },
  {
    label: "Minor 9",
    id: "m9",
    intervals: ["1P", "3m", "5P", "7m", "9M"],
    group: "Extensions",
  },
  {
    label: "Minor 11",
    id: "m11",
    intervals: ["1P", "3m", "5P", "7m", "9M", "11P"],
    group: "Extensions",
  },
  {
    label: "Minor 13",
    id: "m13",
    intervals: ["1P", "3m", "5P", "7m", "9M", "13M"],
    group: "Extensions",
  },
];

export type FretNotVoicingPreset = {
  label: string;
  symbol: string;
  vibe: string;
};

export const FRETNOT_VOICING_PRESETS: FretNotVoicingPreset[] = [
  { label: "Cmaj9", symbol: "Cmaj9", vibe: "Warm Tonic" },
  { label: "Dm9", symbol: "Dm9", vibe: "Jazz ii" },
  { label: "G13", symbol: "G13", vibe: "Dominant V" },
  { label: "Am7", symbol: "Am7", vibe: "Smooth vi" },
  { label: "Fmaj7", symbol: "Fmaj7", vibe: "Lush IV" },
  { label: "Gm7", symbol: "Gm7", vibe: "Minor 7" },
  { label: "F#dim7", symbol: "F#dim7", vibe: "Passing Dim" },
  { label: "E7b9", symbol: "E7b9", vibe: "Altered V" },
  { label: "Bm7b5", symbol: "Bm7b5", vibe: "Half-Dim" },
];

export const QUALITY_GROUPS: ChordQuality["group"][] = [
  "Triads & basics",
  "Sevenths",
  "Sixths",
  "Extensions",
];

const QUALITY_ALIAS_MAP: Array<{ regex: RegExp; id: string }> = [
  { regex: /m7b5|ø|half[-\s]?dim/i, id: "m7b5" },
  { regex: /dim7|°7/i, id: "dim7" },
  { regex: /maj13/i, id: "maj13" },
  { regex: /maj9/i, id: "maj9" },
  { regex: /maj7/i, id: "maj7" },
  { regex: /mb6|m♭6|mflat6/i, id: "mb6" },
  { regex: /^m6|min6/i, id: "m6" },
  { regex: /^maj6|^M6|^6(?=$|\s|\/)/, id: "maj6" },
  { regex: /(Δ|major)/i, id: "maj7" },
  { regex: /^M$/, id: "maj" },
  { regex: /maj/i, id: "maj" },
  { regex: /m13/i, id: "m13" },
  { regex: /m11/i, id: "m11" },
  { regex: /m9/i, id: "m9" },
  { regex: /m7/i, id: "m7" },
  { regex: /(min|−)/i, id: "min" },
  { regex: /^m$/, id: "min" },
  { regex: /13\(b9\)/i, id: "13" },
  { regex: /13/i, id: "13" },
  { regex: /b13/i, id: "13" },
  { regex: /#11/i, id: "13" },
  { regex: /add13/i, id: "13" },
  { regex: /add11/i, id: "m11" },
  { regex: /add9/i, id: "maj9" },
  { regex: /7\(b9\)/i, id: "7b9" },
  { regex: /b9/i, id: "7b9" },
  { regex: /alt/i, id: "7" },
  { regex: /9/i, id: "9" },
  { regex: /7/i, id: "7" },
  { regex: /sus2/i, id: "sus2" },
  { regex: /sus4/i, id: "sus4" },
  { regex: /sus/i, id: "sus4" },
  { regex: /dim|°/i, id: "dim" },
  { regex: /aug|\+/i, id: "aug" },
  { regex: /^$/, id: "maj" },
];

type ChordFormula = {
  name: string;
  intervals: string[];
  optional?: string[];
  aliases?: string[];
};

const CUSTOM_CHORD_LIBRARY: ChordFormula[] = [
  { name: "major", intervals: ["1P", "3M", "5P"], optional: [], aliases: ["M"] },
  {
    name: "maj6",
    intervals: ["1P", "3M", "5P", "6M"],
    optional: ["5P"],
    aliases: ["maj6", "M6", "6"],
  },
  { name: "minor", intervals: ["1P", "3m", "5P"], optional: [], aliases: ["m"] },
  {
    name: "m6",
    intervals: ["1P", "3m", "5P", "6M"],
    optional: ["5P"],
    aliases: ["m6"],
  },
  {
    name: "mb6",
    intervals: ["1P", "3m", "5P", "6m"],
    optional: ["5P"],
    aliases: ["mb6", "mb♭6", "mflat6"],
  },
  { name: "maj7", intervals: ["1P", "3M", "5P", "7M"], optional: [] },
  { name: "m7", intervals: ["1P", "3m", "5P", "7m"], optional: [] },
  { name: "7", intervals: ["1P", "3M", "5P", "7m"], optional: [] },
  { name: "dim7", intervals: ["1P", "3m", "5d", "6M"], optional: [] },
  { name: "m7b5", intervals: ["1P", "3m", "5d", "7m"], optional: [] },
  { name: "sus2", intervals: ["1P", "2M", "5P"], optional: [] },
  { name: "sus4", intervals: ["1P", "4P", "5P"], optional: [] },
  { name: "dim", intervals: ["1P", "3m", "5d"], optional: [] },
  { name: "aug", intervals: ["1P", "3M", "5A"], optional: [] },
  {
    name: "m11",
    intervals: ["1P", "3m", "5P", "7m", "9M", "11P"],
    optional: ["5P", "9M"],
    aliases: ["m11", "min11"],
  },
  {
    name: "m11 (no9)",
    intervals: ["1P", "3m", "5P", "7m", "11P"],
    optional: ["5P"],
    aliases: ["m11"],
  },
  {
    name: "m11 (shell)",
    intervals: ["1P", "3m", "7m", "11P"],
    optional: [],
    aliases: ["m11"],
  },
  { name: "m9", intervals: ["1P", "3m", "5P", "7m", "9M"], optional: ["5P"] },
  { name: "maj9", intervals: ["1P", "3M", "5P", "7M", "9M"], optional: ["5P"] },
  { name: "7sus4", intervals: ["1P", "4P", "5P", "7m"], optional: [] },
];

const SEMITONE_TO_INTERVAL: Record<number, string> = {
  0: "1P",
  1: "2m",
  2: "2M",
  3: "3m",
  4: "3M",
  5: "4P",
  6: "5d",
  7: "5P",
  8: "6m",
  9: "6M",
  10: "7m",
  11: "7M",
  12: "8P",
};

const intervalToSemitone = (interval: string) => {
  const semitones = Interval.semitones(interval);
  if (typeof semitones !== "number") return null;
  return ((semitones % 12) + 12) % 12;
};

export type SelectedNote = {
  note: string;
  fret: number;
  stringLabel: string;
  stringIndex: number;
  midi: number;
};

export type SavedProgressionChord = {
  id: string;
  label: string;
  notes: string[];
  frets: { string: string; fret: number }[];
  selectedFrets: number[];
  midiNotes: number[];
};

export const extractChordToken = (symbol: string): string => {
  const head = symbol.trim().split(/[\s(]+/)[0] ?? symbol.trim();
  // Strip slash bass notes (e.g. Cmaj7/E -> Cmaj7) while preserving 6/9 chords (e.g. C6/9)
  return head.replace(/\/[A-Ga-g](?:#|b|♯|♭)?$/, "");
};

export const mapSymbolToQuality = (
  symbol: string
): { root?: string; quality?: ChordQuality } | null => {
  const cleaned = extractChordToken(symbol);
  const match = cleaned.match(/^([A-Ga-g](?:#|b|♯|♭)?)/);
  if (!match) return null;

  const rawRoot = match[1].replace("♯", "#").replace("♭", "b");
  const normalizedRoot = normalizeNote(
    rawRoot.length === 1
      ? rawRoot.toUpperCase()
      : rawRoot[0].toUpperCase() + rawRoot.slice(1)
  );
  const qualityToken = cleaned.slice(rawRoot.length).trim();
  const alias = QUALITY_ALIAS_MAP.find(({ regex }) => regex.test(qualityToken));
  const quality = alias
    ? CHORD_QUALITIES.find((entry) => entry.id === alias.id)
    : undefined;

  return {
    root: normalizedRoot,
    quality,
  };
};

export const getChordNotesFromSymbol = (symbol: string): string[] => {
  const cleaned = extractChordToken(symbol);
  const chord = Chord.get(cleaned);
  const mapped = mapSymbolToQuality(symbol);
  let chordNotes = chord.notes ?? [];

  if (chordNotes.length === 0 && mapped?.root && mapped?.quality) {
    chordNotes = mapped.quality.intervals.map((interval) =>
      normalizeNote(Note.transpose(mapped.root!, interval))
    );
  }

  return chordNotes.map((note) => normalizeNote(note));
};

export const enrichChordLabel = (
  root: string | null,
  baseLabel: string,
  intervals: { interval: string }[]
): string => {
  if (!root) return baseLabel;
  const hasInterval = (targets: string[]) =>
    intervals.some(
      (entry) => entry.interval && targets.includes(entry.interval)
    );
  const hasMajorThird = hasInterval(["3M"]);
  const hasMinorThird = hasInterval(["3m"]);
  const hasSix = hasInterval(["6M", "13M"]);

  const lower = baseLabel.toLowerCase();
  if (
    hasMajorThird &&
    hasSix &&
    !lower.includes("6") &&
    !lower.includes("13")
  ) {
    return `${root}maj6`;
  }

  if (
    hasMinorThird &&
    hasSix &&
    !lower.includes("6") &&
    !lower.includes("13")
  ) {
    return `${root}m6`;
  }

  return baseLabel;
};

export const selectedFretsToNotes = (
  selectedFrets: number[]
): SelectedNote[] => {
  const result: SelectedNote[] = [];
  selectedFrets.forEach((fret, idx) => {
    if (fret >= 0 && STRINGS[idx]) {
      result.push({
        note: getNoteName(idx, fret),
        fret,
        stringLabel: STRINGS[idx].register,
        stringIndex: idx,
        midi: (STRING_BASE_MIDI[idx] ?? 0) + fret,
      });
    }
  });
  return result;
};

export const selectedFretsToMidi = (selectedFrets: number[]): number[] => {
  // Low-to-high string order (string 6 -> string 1) for natural guitar strum order
  const midis: number[] = [];
  for (let idx = STRINGS.length - 1; idx >= 0; idx--) {
    const fret = selectedFrets[idx];
    if (fret !== undefined && fret >= 0) {
      midis.push((STRING_BASE_MIDI[idx] ?? 0) + fret);
    }
  }
  return midis;
};

type CustomChordCandidate = {
  label: string;
  symbol: string;
  completionScore: number;
};

export const detectFretboardChords = (
  selectedNotes: SelectedNote[]
): {
  uniqueNotes: string[];
  lowestPitchNote: SelectedNote | null;
  detectedChords: string[];
} => {
  const lowestPitchNote =
    selectedNotes.length === 0
      ? null
      : selectedNotes.reduce((lowest, current) =>
          current.midi < lowest.midi ? current : lowest
        );

  const uniqueMap = new Map<string, { midi: number | null; priority: number }>();
  selectedNotes.forEach((note) => {
    const existing = uniqueMap.get(note.note);
    const candidate = { midi: note.midi ?? null, priority: note.stringIndex };
    if (
      !existing ||
      (candidate.midi ?? Infinity) < (existing.midi ?? Infinity) ||
      candidate.priority > existing.priority
    ) {
      uniqueMap.set(note.note, candidate);
    }
  });

  const uniqueNoteObjects = Array.from(uniqueMap.entries()).map(
    ([name, data]) => ({
      name,
      midi: data.midi,
    })
  );

  const activeNotes = uniqueNoteObjects
    .filter((item) => item.midi !== null)
    .map((item) => item.name);
  const uniqueNotes = uniqueNoteObjects.map((item) => item.name);

  if (activeNotes.length < 2) {
    return { uniqueNotes, lowestPitchNote, detectedChords: [] };
  }

  const computeIntervalsFromRoot = (rootNote: string) => {
    const rootMidi =
      selectedNotes.find((note) => note.note === rootNote)?.midi ??
      Note.midi(rootNote) ??
      null;
    if (rootMidi === null) return [];

    return uniqueNoteObjects
      .filter((item) => item.name !== rootNote)
      .map((item) => {
        const targetMidi = item.midi;
        if (targetMidi === null) {
          return {
            note: item.name,
            interval: Interval.distance(rootNote, item.name),
            semitone: null,
          };
        }

        const diff = (((targetMidi - rootMidi) % 12) + 12) % 12;
        return {
          note: item.name,
          interval:
            SEMITONE_TO_INTERVAL[diff] ?? Interval.distance(rootNote, item.name),
          semitone: diff,
        };
      });
  };

  // Custom chord matching (FretNot v1)
  const customCandidatesRaw: CustomChordCandidate[] = [];
  activeNotes.forEach((rootCandidate) => {
    const normalizedRoot = normalizeNote(rootCandidate);
    const intervalsFromRoot = computeIntervalsFromRoot(normalizedRoot);

    CUSTOM_CHORD_LIBRARY.forEach((formula) => {
      const essentialIntervals = formula.intervals
        .filter((interval) => interval !== "1P")
        .filter((interval) => !formula.optional?.includes(interval));

      const hasEssentials = essentialIntervals.every((interval) => {
        const targetSemitone = intervalToSemitone(interval);
        if (targetSemitone === null) return false;
        return intervalsFromRoot.some(
          (entry) =>
            entry.semitone === targetSemitone || entry.interval === interval
        );
      });

      if (!hasEssentials) return;

      const missingOptional =
        formula.optional?.filter(
          (optionalInterval) =>
            !intervalsFromRoot.some((entry) => {
              const targetSemitone = intervalToSemitone(optionalInterval);
              if (targetSemitone === null) return false;
              return (
                entry.semitone === targetSemitone ||
                entry.interval === optionalInterval
              );
            })
        ) ?? [];

      const completionScore =
        (formula.intervals.length - missingOptional.length) /
        formula.intervals.length;

      const symbol = `${normalizedRoot}${formula.aliases?.[0] ?? formula.name}`;
      const label = completionScore < 1 ? `${symbol} (partial)` : symbol;

      customCandidatesRaw.push({ label, symbol, completionScore });
    });
  });

  const uniqueCandidatesMap = new Map<string, CustomChordCandidate>();
  customCandidatesRaw.forEach((candidate) => {
    const existing = uniqueCandidatesMap.get(candidate.symbol);
    if (!existing || candidate.completionScore > existing.completionScore) {
      uniqueCandidatesMap.set(candidate.symbol, candidate);
    }
  });
  const customCandidates = Array.from(uniqueCandidatesMap.values());

  const tonalCandidates = Chord.detect(uniqueNotes).map((name) => ({
    label: name,
    symbol: name,
    completionScore: 1,
  }));

  const combined = [...customCandidates, ...tonalCandidates];

  const ranked = combined
    .map((candidate) => {
      const chord = Chord.get(candidate.symbol);
      const normalizedRoot = chord.tonic ? normalizeNote(chord.tonic) : null;
      const intervalsFromRoot = normalizedRoot
        ? computeIntervalsFromRoot(normalizedRoot)
        : [];
      let score = 0;

      if (
        normalizedRoot &&
        lowestPitchNote &&
        normalizedRoot === lowestPitchNote.note
      ) {
        score += 4;
      }

      const hasExtendedStructure =
        Array.isArray(chord.intervals) && chord.intervals.length >= 4;
      if (hasExtendedStructure) score += 1;

      if (normalizedRoot && uniqueNotes.includes(normalizedRoot)) score += 1;

      const hasSeventh = intervalsFromRoot.some(
        (entry) => entry.interval === "7m" || entry.interval === "7M"
      );
      if (hasSeventh) score += 2;

      const hasExtension = intervalsFromRoot.some((entry) =>
        ["9m", "9M", "11P", "11A", "13M", "13m"].includes(entry.interval)
      );
      if (hasExtension) score += 1;

      score += candidate.completionScore ?? 0;

      const baseLabel = enrichChordLabel(
        normalizedRoot,
        candidate.label,
        intervalsFromRoot
      );

      return {
        label: formatSlashLabel(
          baseLabel,
          normalizedRoot,
          lowestPitchNote?.note ?? null
        ),
        symbol: candidate.symbol,
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.label);

  const deduped: string[] = [];
  ranked.forEach((label) => {
    if (!deduped.includes(label)) {
      deduped.push(label);
    }
  });

  // Heuristics from FretNot v1
  const heuristics = new Set<string>();
  activeNotes.forEach((rootCandidate) => {
    const normalizedRoot = normalizeNote(rootCandidate);
    const intervals = computeIntervalsFromRoot(normalizedRoot);
    const hasInterval = (targets: string[]) =>
      intervals.some(
        (entry) => entry.interval && targets.includes(entry.interval)
      );
    const hasMajorThird = hasInterval(["3M"]);
    const hasMinorThird = hasInterval(["3m"]);
    const hasMajorSeventh = hasInterval(["7M"]);
    const hasMinorSeventh = hasInterval(["7m"]);
    const hasSixth = hasInterval(["6M", "13M"]);
    const hasFlatSix = hasInterval(["6m", "13m"]);

    if (hasMajorThird && hasMajorSeventh) {
      heuristics.add(`${normalizedRoot}maj7`);
    } else if (hasMinorThird && hasMinorSeventh) {
      heuristics.add(`${normalizedRoot}m7`);
    } else if (hasMajorThird && hasMinorSeventh) {
      heuristics.add(`${normalizedRoot}7`);
    }

    if (hasMajorThird && hasSixth && !hasMajorSeventh && !hasMinorSeventh) {
      heuristics.add(`${normalizedRoot}maj6`);
    }
    if (hasMinorThird && hasSixth && !hasMajorSeventh && !hasMinorSeventh) {
      heuristics.add(`${normalizedRoot}m6`);
    }
    if (hasMinorThird && hasFlatSix && !hasMajorSeventh && !hasMinorSeventh) {
      heuristics.add(`${normalizedRoot}mb6`);
    }
  });

  heuristics.forEach((label) => {
    const slashRoot = label.match(/^([A-Ga-g](?:#|b)?)/)?.[1];
    const normalizedSlashRoot = slashRoot
      ? normalizeNote(
          slashRoot.length === 1
            ? slashRoot.toUpperCase()
            : slashRoot[0].toUpperCase() + slashRoot.slice(1)
        )
      : null;
    const formatted = formatSlashLabel(
      label,
      normalizedSlashRoot,
      lowestPitchNote?.note ?? null
    );
    if (!deduped.includes(formatted)) {
      deduped.push(formatted);
    }
  });

  return { uniqueNotes, lowestPitchNote, detectedChords: deduped };
};
