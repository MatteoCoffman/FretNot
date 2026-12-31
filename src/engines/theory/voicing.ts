import { Note } from "@tonaljs/tonal";

export const FRET_COUNT = 15;
export const STRING_COUNT = 6;
export const MAX_FRET_SPAN = 4;
export const MAX_FRETTED_STRINGS = 4;

export const NO_PLAYABLE_VOICING_MSG =
  "No playable voicing found within a comfortable hand stretch.";

const NOTE_SEQUENCE = [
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

// Index 0 = high E4 (string 1), Index 5 = low E2 (string 6)
export const OPEN_STRING_LABELS = ["E", "B", "G", "D", "A", "E"] as const;
export const STRING_REGISTERS = ["E4", "B3", "G3", "D3", "A2", "E2"] as const;
export const STRING_BASE_MIDI = STRING_REGISTERS.map(
  (register) => Note.midi(register) ?? 0
);
const OPEN_STRING_PCS = [4, 11, 7, 2, 9, 4] as const; // E, B, G, D, A, E

export type VoicingTier = "standard" | "alternate";

export type VoicingCandidate = {
  layout: number[];
  tier: VoicingTier;
  label: string;
};

export type FindVoicingsOptions = {
  chordSymbol?: string;
};

export type PickVoicingOptions = {
  variantIndex?: number;
  avoidLayout?: number[];
  chordSymbol?: string;
};

export const emptySelection = () => Array(STRING_COUNT).fill(-1);

export const normalizeNote = (note: string) => {
  const normalized = note.replace(/♯/g, "#").replace(/♭/g, "b");
  if (!/\d/.test(normalized)) {
    const chroma = Note.chroma(normalized);
    if (typeof chroma === "number") {
      return NOTE_SEQUENCE[chroma];
    }
  }
  if (normalized.includes("b")) {
    const enharmonic = Note.enharmonic(normalized);
    return enharmonic.replace(/♯/g, "#");
  }
  return normalized;
};

export const pitchClass = (note: string): number | null => {
  const chroma = Note.chroma(normalizeNote(note));
  return chroma ?? null;
};

export const chordPitchClasses = (notes: string[]): Set<number> => {
  const pcs = new Set<number>();
  for (const note of notes) {
    const pc = pitchClass(note);
    if (pc !== null) pcs.add(pc);
  }
  return pcs;
};

export const getNoteName = (stringIndex: number, fret: number): string => {
  const openNote = OPEN_STRING_LABELS[stringIndex];
  const startIndex = NOTE_SEQUENCE.indexOf(openNote);
  const noteIndex = (startIndex + fret) % NOTE_SEQUENCE.length;
  return NOTE_SEQUENCE[noteIndex];
};

export const getFretMidi = (stringIndex: number, fret: number): number => {
  return (STRING_BASE_MIDI[stringIndex] ?? 0) + fret;
};

export const layoutKey = (layout: number[]) => layout.join("|");

/**
 * Helper converting standard guitarist tab order [str6..str1] (low E -> high E)
 * to internal layout order [str1..str6] (high E -> low E).
 */
const fromLowToHigh = (
  lowToHigh: [number, number, number, number, number, number]
): number[] => [
  lowToHigh[5],
  lowToHigh[4],
  lowToHigh[3],
  lowToHigh[2],
  lowToHigh[1],
  lowToHigh[0],
];

/**
 * Counts interior muted strings between the lowest and highest sounded string.
 */
const countInteriorMutedStrings = (layout: number[]): number => {
  let first = -1;
  let last = -1;
  for (let i = 0; i < STRING_COUNT; i++) {
    if (layout[i] >= 0) {
      if (first === -1) first = i;
      last = i;
    }
  }
  if (first === -1 || first === last) return 0;
  let muted = 0;
  for (let i = first + 1; i < last; i++) {
    if (layout[i] < 0) muted++;
  }
  return muted;
};

/**
 * Evaluates how many fingers a layout requires (modeling index barre + contiguous mini-barres).
 * Returns null if the layout requires an impossible barre (e.g., open string under/treble of barre)
 * or more than 4 fingers.
 */
const estimateRequiredFingers = (layout: number[]): number | null => {
  const frettedEntries: Array<{ str: number; fret: number }> = [];
  const openStrings: number[] = [];

  for (let i = 0; i < STRING_COUNT; i++) {
    const f = layout[i];
    if (f > 0) frettedEntries.push({ str: i, fret: f });
    else if (f === 0) openStrings.push(i);
  }

  const totalFretted = frettedEntries.length;
  if (totalFretted === 0) return 0;

  const minFret = Math.min(...frettedEntries.map((e) => e.fret));

  // Up to 4 individual fretted notes can always be fingered one finger per note
  // (unless a barre is even more economical, which still gives <= 4 fingers).
  if (totalFretted <= 4) {
    // Still detect whether a clean index barre reduces finger count (used for span checks)
    const onMin = frettedEntries.filter((e) => e.fret === minFret);
    if (onMin.length >= 2) {
      const maxBarredStr = Math.max(...onMin.map((e) => e.str));
      const blockedOpen = openStrings.some((s) => s <= maxBarredStr);
      if (!blockedOpen) {
        return Math.min(totalFretted, 1 + (totalFretted - onMin.length));
      }
    }
    return totalFretted;
  }

  // 5 or 6 fretted notes: MUST use a physically valid barre
  const onMin = frettedEntries.filter((e) => e.fret === minFret);
  const aboveMin = frettedEntries.filter((e) => e.fret > minFret);

  // Case A: Index-finger barre at minFret (covers >= 2 notes at minFret)
  if (onMin.length >= 2) {
    const maxBarredStr = Math.max(...onMin.map((e) => e.str));
    // Index finger cannot barre a bass string while letting a higher/interior string ring open (0)
    if (openStrings.some((s) => s <= maxBarredStr)) {
      return null;
    }

    // Standard E/Em/E7/Am/Dm-style barre: index barre + <= 3 notes above minFret
    if (aboveMin.length <= 3) {
      return 1 + aboveMin.length;
    }

    // Classic A-shape / double-barre: ring or pinky mini-barre on a single higher fret
    // across contiguous strings (e.g., x-1-3-3-3-1 or x-3-5-5-5-5)
    const byFret = new Map<number, number[]>();
    for (const entry of aboveMin) {
      const list = byFret.get(entry.fret) ?? [];
      list.push(entry.str);
      byFret.set(entry.fret, list);
    }

    for (const [miniFret, strs] of byFret.entries()) {
      if (strs.length < 2) continue;
      if (miniFret - minFret > 2) continue;
      const minS = Math.min(...strs);
      const maxS = Math.max(...strs);
      // Mini-barre strings must be contiguous and not cover an open string
      const isContiguous = maxS - minS + 1 === strs.length;
      if (!isContiguous) continue;
      if (openStrings.some((s) => s >= minS && s <= maxS)) continue;
      // No note on a string inside the mini-barre can be lower than miniFret
      let blocked = false;
      for (let s = minS; s <= maxS; s++) {
        if (layout[s] >= 0 && layout[s] < miniFret) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const remainingAbove = aboveMin.length - strs.length;
      const fingers = 1 + 1 + remainingAbove;
      if (fingers <= 4) return fingers;
    }
  }

  // Case B: Single note at minFret + contiguous multi-string mini-barre on one higher fret
  if (onMin.length === 1 && aboveMin.length >= 4) {
    const byFret = new Map<number, number[]>();
    for (const entry of aboveMin) {
      const list = byFret.get(entry.fret) ?? [];
      list.push(entry.str);
      byFret.set(entry.fret, list);
    }
    for (const [miniFret, strs] of byFret.entries()) {
      if (strs.length < 3) continue;
      if (miniFret - minFret > 2) continue;
      const minS = Math.min(...strs);
      const maxS = Math.max(...strs);
      const isContiguous = maxS - minS + 1 === strs.length;
      if (!isContiguous) continue;
      if (openStrings.some((s) => s <= maxS)) continue;
      const remaining = aboveMin.length - strs.length;
      const fingers = 1 + 1 + remaining;
      if (fingers <= 4) return fingers;
    }
  }

  return null;
};

/**
 * Strict human-hand playability validator for 6-string guitar layouts.
 */
export const isPlayableLayout = (layout: number[]): boolean => {
  if (layout.length !== STRING_COUNT) return false;

  const fretted: Array<{ str: number; fret: number }> = [];
  let hasOpen = false;

  for (let i = 0; i < STRING_COUNT; i++) {
    const fret = layout[i];
    if (!Number.isInteger(fret) || fret < -1 || fret > FRET_COUNT) return false;
    if (fret === 0) hasOpen = true;
    else if (fret > 0) fretted.push({ str: i, fret });
  }

  // Rule 1: Contiguous string grouping — at most 1 muted interior string
  if (countInteriorMutedStrings(layout) > 1) return false;

  if (fretted.length === 0) return true;

  const minFret = Math.min(...fretted.map((e) => e.fret));
  const maxFret = Math.max(...fretted.map((e) => e.fret));
  const span = maxFret - minFret;

  // Rule 2: No open-string + high-fret impossibility (open string requires frets <= 4)
  if (hasOpen && maxFret > 4) return false;

  // Rule 3: Position-aware fret span
  if (fretted.length >= 2) {
    if (minFret <= 3) {
      // Wide low frets: 4-fret window max (e.g. 1..4, NEVER 1..5)
      if (span > 3) return false;
    } else {
      // Upper neck (minFret >= 4): 5-fret window max
      if (span > 4) return false;
    }
  }

  // Rule 4: Realistic 4-finger / barre model (also catches open string under barre)
  const requiredFingers = estimateRequiredFingers(layout);
  if (requiredFingers === null || requiredFingers > 4) return false;

  // Rule 5: No extreme 4-fret stretch with 4 separate fingers on upper neck
  if (span >= 4 && requiredFingers >= 4) return false;

  // Rule 6: Reject extreme reverse-diagonal wrist contortions across 5-6 strings
  // (e.g., 4 independent fingers spanning 3+ frets with highest fret on bass & lowest on treble)
  if (span >= 3 && requiredFingers >= 4) {
    const lowestStrIdx = Math.min(...fretted.map((e) => e.str));
    const highestStrIdx = Math.max(...fretted.map((e) => e.str));
    if (highestStrIdx - lowestStrIdx >= 4) {
      const bassHighFret = fretted.some(
        (e) => e.str >= 4 && e.fret === maxFret
      );
      const trebleLowFret = fretted.some(
        (e) => e.str <= 1 && e.fret === minFret
      );
      if (bassHighFret && trebleLowFret) return false;
    }
  }

  return true;
};

// ---------------------------------------------------------------------------
// Curated Tier 1 Database: Iconic Open Shapes + Movable Standard Templates
// ---------------------------------------------------------------------------

type QualityId =
  | "maj"
  | "min"
  | "sus2"
  | "sus4"
  | "dim"
  | "aug"
  | "7"
  | "maj7"
  | "m7"
  | "dim7"
  | "m7b5"
  | "maj6"
  | "m6"
  | "mb6"
  | "9"
  | "13"
  | "7b9"
  | "maj9"
  | "maj13"
  | "m9"
  | "m11"
  | "m13";

const QUALITY_SEMITONES: Record<QualityId, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  maj6: [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  mb6: [0, 3, 7, 8],
  "9": [0, 2, 4, 7, 10],
  "13": [0, 2, 4, 7, 9, 10],
  "7b9": [0, 1, 4, 7, 10],
  maj9: [0, 2, 4, 7, 11],
  maj13: [0, 2, 4, 7, 9, 11],
  m9: [0, 2, 3, 7, 10],
  m11: [0, 2, 3, 5, 7, 10],
  m13: [0, 2, 3, 7, 9, 10],
};

// Characteristic intervals that MUST appear in a voiced extended chord if possible
const QUALITY_GUIDE_SEMITONES: Partial<Record<QualityId, number[]>> = {
  "9": [0, 4, 10, 2],
  "13": [0, 4, 10, 9],
  "7b9": [0, 4, 10, 1],
  maj9: [0, 4, 11, 2],
  maj13: [0, 4, 11, 9],
  m9: [0, 3, 10, 2],
  m11: [0, 3, 10, 5],
  m13: [0, 3, 10, 9],
};

interface OpenShapeTemplate {
  root: string;
  quality: QualityId;
  lowToHigh: [number, number, number, number, number, number];
  label: string;
  priority: number;
}

const OPEN_SHAPES: OpenShapeTemplate[] = [
  // Open Major
  { root: "C", quality: "maj", lowToHigh: [-1, 3, 2, 0, 1, 0], label: "Open", priority: 0 },
  { root: "A", quality: "maj", lowToHigh: [-1, 0, 2, 2, 2, 0], label: "Open", priority: 0 },
  { root: "G", quality: "maj", lowToHigh: [3, 2, 0, 0, 0, 3], label: "Open", priority: 0 },
  { root: "G", quality: "maj", lowToHigh: [3, 2, 0, 0, 3, 3], label: "Open · Folk", priority: 1 },
  { root: "E", quality: "maj", lowToHigh: [0, 2, 2, 1, 0, 0], label: "Open", priority: 0 },
  { root: "D", quality: "maj", lowToHigh: [-1, -1, 0, 2, 3, 2], label: "Open", priority: 0 },

  // Open Minor
  { root: "A", quality: "min", lowToHigh: [-1, 0, 2, 2, 1, 0], label: "Open", priority: 0 },
  { root: "E", quality: "min", lowToHigh: [0, 2, 2, 0, 0, 0], label: "Open", priority: 0 },
  { root: "D", quality: "min", lowToHigh: [-1, -1, 0, 2, 3, 1], label: "Open", priority: 0 },

  // Open Sus2 / Sus4
  { root: "A", quality: "sus2", lowToHigh: [-1, 0, 2, 2, 0, 0], label: "Open", priority: 0 },
  { root: "D", quality: "sus2", lowToHigh: [-1, -1, 0, 2, 3, 0], label: "Open", priority: 0 },
  { root: "A", quality: "sus4", lowToHigh: [-1, 0, 2, 2, 3, 0], label: "Open", priority: 0 },
  { root: "D", quality: "sus4", lowToHigh: [-1, -1, 0, 2, 3, 3], label: "Open", priority: 0 },
  { root: "E", quality: "sus4", lowToHigh: [0, 2, 2, 2, 0, 0], label: "Open", priority: 0 },

  // Open Major 7
  { root: "C", quality: "maj7", lowToHigh: [-1, 3, 2, 0, 0, 0], label: "Open", priority: 0 },
  { root: "A", quality: "maj7", lowToHigh: [-1, 0, 2, 1, 2, 0], label: "Open", priority: 0 },
  { root: "G", quality: "maj7", lowToHigh: [3, 2, 0, 0, 0, 2], label: "Open", priority: 0 },
  { root: "E", quality: "maj7", lowToHigh: [0, 2, 1, 1, 0, 0], label: "Open", priority: 0 },
  { root: "D", quality: "maj7", lowToHigh: [-1, -1, 0, 2, 2, 2], label: "Open", priority: 0 },
  { root: "F", quality: "maj7", lowToHigh: [-1, -1, 3, 2, 1, 0], label: "Open · Root-4", priority: 0 },

  // Open Minor 7
  { root: "A", quality: "m7", lowToHigh: [-1, 0, 2, 0, 1, 0], label: "Open", priority: 0 },
  { root: "E", quality: "m7", lowToHigh: [0, 2, 0, 0, 0, 0], label: "Open", priority: 0 },
  { root: "E", quality: "m7", lowToHigh: [0, 2, 2, 0, 3, 0], label: "Open · Full", priority: 1 },
  { root: "D", quality: "m7", lowToHigh: [-1, -1, 0, 2, 1, 1], label: "Open", priority: 0 },

  // Open Dominant 7
  { root: "C", quality: "7", lowToHigh: [-1, 3, 2, 3, 1, 0], label: "Open", priority: 0 },
  { root: "A", quality: "7", lowToHigh: [-1, 0, 2, 0, 2, 0], label: "Open", priority: 0 },
  { root: "G", quality: "7", lowToHigh: [3, 2, 0, 0, 0, 1], label: "Open", priority: 0 },
  { root: "E", quality: "7", lowToHigh: [0, 2, 0, 1, 0, 0], label: "Open", priority: 0 },
  { root: "D", quality: "7", lowToHigh: [-1, -1, 0, 2, 1, 2], label: "Open", priority: 0 },
  { root: "B", quality: "7", lowToHigh: [-1, 2, 1, 2, 0, 2], label: "Open", priority: 0 },

  // Open Sixths
  { root: "C", quality: "maj6", lowToHigh: [-1, 3, 2, 2, 1, 0], label: "Open", priority: 0 },
  { root: "G", quality: "maj6", lowToHigh: [3, 2, 0, 0, 0, 0], label: "Open", priority: 0 },
  { root: "D", quality: "maj6", lowToHigh: [-1, -1, 0, 2, 0, 2], label: "Open", priority: 0 },
  { root: "A", quality: "maj6", lowToHigh: [-1, 0, 2, 2, 2, 2], label: "Open", priority: 0 },
  { root: "E", quality: "m6", lowToHigh: [0, 2, 2, 0, 2, 0], label: "Open", priority: 0 },
  { root: "D", quality: "m6", lowToHigh: [-1, -1, 0, 2, 0, 1], label: "Open", priority: 0 },
  { root: "A", quality: "m6", lowToHigh: [-1, 0, 2, 2, 1, 2], label: "Open", priority: 0 },
  { root: "A", quality: "mb6", lowToHigh: [-1, 0, 2, 2, 1, 1], label: "Open", priority: 0 },

  // Open Extensions
  { root: "E", quality: "7b9", lowToHigh: [0, 2, 0, 1, 0, 1], label: "Open · Jazz", priority: 0 },
  { root: "E", quality: "9", lowToHigh: [0, 2, 0, 1, 0, 2], label: "Open · Jazz", priority: 0 },
  { root: "E", quality: "maj9", lowToHigh: [0, 2, 1, 1, 0, 2], label: "Open · Jazz", priority: 0 },
  { root: "E", quality: "m9", lowToHigh: [0, 2, 0, 0, 0, 2], label: "Open · Jazz", priority: 0 },
  { root: "E", quality: "m11", lowToHigh: [0, 0, 0, 0, 0, 0], label: "Open", priority: 0 },
  { root: "A", quality: "m11", lowToHigh: [-1, 0, 0, 0, 1, 0], label: "Open", priority: 0 },
];

interface MovableTemplate {
  quality: QualityId;
  rootString: 6 | 5 | 4; // human string number: 6 = low E, 5 = A, 4 = D
  // Offsets in low-to-high order [str6, str5, str4, str3, str2, str1]; null = muted
  offsets: [
    number | null,
    number | null,
    number | null,
    number | null,
    number | null,
    number | null,
  ];
  label: string;
  priority: number;
}

const MOVABLE_TEMPLATES: MovableTemplate[] = [
  // Major
  { quality: "maj", rootString: 6, offsets: [0, 2, 2, 1, 0, 0], label: "Root-6 Barre", priority: 1 },
  { quality: "maj", rootString: 5, offsets: [null, 0, 2, 2, 2, 0], label: "Root-5 Barre", priority: 2 },
  { quality: "maj", rootString: 5, offsets: [null, 0, 2, 2, 2, null], label: "Root-5 Power/Triad", priority: 3 },
  { quality: "maj", rootString: 5, offsets: [null, 0, -1, -3, -2, null], label: "C-Shape", priority: 4 },
  { quality: "maj", rootString: 4, offsets: [null, null, 0, -1, -2, -2], label: "Root-4 F-Shape", priority: 3 },
  { quality: "maj", rootString: 4, offsets: [null, null, 0, 2, 3, 2], label: "Root-4 D-Shape", priority: 4 },

  // Minor
  { quality: "min", rootString: 6, offsets: [0, 2, 2, 0, 0, 0], label: "Root-6 Barre", priority: 1 },
  { quality: "min", rootString: 5, offsets: [null, 0, 2, 2, 1, 0], label: "Root-5 Barre", priority: 2 },
  { quality: "min", rootString: 4, offsets: [null, null, 0, 2, 3, 1], label: "Root-4 Dm-Shape", priority: 3 },

  // Sus2
  { quality: "sus2", rootString: 5, offsets: [null, 0, 2, 2, 0, 0], label: "Root-5 Barre", priority: 1 },
  { quality: "sus2", rootString: 5, offsets: [null, 0, 2, 2, 0, null], label: "Root-5 Shape", priority: 2 },
  { quality: "sus2", rootString: 4, offsets: [null, null, 0, 2, 3, 0], label: "Root-4 Shape", priority: 3 },

  // Sus4
  { quality: "sus4", rootString: 6, offsets: [0, 2, 2, 2, 0, 0], label: "Root-6 Barre", priority: 1 },
  { quality: "sus4", rootString: 5, offsets: [null, 0, 2, 2, 3, 0], label: "Root-5 Barre", priority: 2 },
  { quality: "sus4", rootString: 4, offsets: [null, null, 0, 2, 3, 3], label: "Root-4 Shape", priority: 3 },

  // Diminished triad
  { quality: "dim", rootString: 5, offsets: [null, 0, 1, 2, 1, null], label: "Root-5 Triad", priority: 1 },
  { quality: "dim", rootString: 6, offsets: [0, 1, 2, 0, null, null], label: "Root-6 Triad", priority: 2 },
  { quality: "dim", rootString: 4, offsets: [null, null, 0, 1, 3, 1], label: "Root-4 Triad", priority: 3 },

  // Augmented triad
  { quality: "aug", rootString: 5, offsets: [null, 0, -1, -2, -2, null], label: "Root-5 Aug", priority: 1 },
  { quality: "aug", rootString: 4, offsets: [null, null, 0, -1, -1, -2], label: "Root-4 Aug", priority: 2 },
  { quality: "aug", rootString: 6, offsets: [0, 3, 2, 1, null, null], label: "Root-6 Aug", priority: 3 },

  // Dominant 7
  { quality: "7", rootString: 6, offsets: [0, 2, 0, 1, 0, 0], label: "Root-6 Barre", priority: 1 },
  { quality: "7", rootString: 6, offsets: [0, null, 0, 1, 0, null], label: "Jazz Root-6", priority: 2 },
  { quality: "7", rootString: 5, offsets: [null, 0, 2, 0, 2, 0], label: "Root-5 Barre", priority: 2 },
  { quality: "7", rootString: 5, offsets: [null, 0, -1, 0, -2, null], label: "C7-Shape", priority: 3 },
  { quality: "7", rootString: 4, offsets: [null, null, 0, 2, 1, 2], label: "Root-4 Shape", priority: 4 },

  // Major 7
  { quality: "maj7", rootString: 6, offsets: [0, null, 1, 1, 0, null], label: "Jazz Root-6", priority: 1 },
  { quality: "maj7", rootString: 5, offsets: [null, 0, 2, 1, 2, 0], label: "Root-5 Barre", priority: 2 },
  { quality: "maj7", rootString: 4, offsets: [null, null, 0, -1, -2, -3], label: "Root-4 Drop-2", priority: 2 },
  { quality: "maj7", rootString: 4, offsets: [null, null, 0, 2, 2, 2], label: "Root-4 Shape", priority: 3 },

  // Minor 7
  { quality: "m7", rootString: 6, offsets: [0, null, 0, 0, 0, null], label: "Jazz Root-6", priority: 1 },
  { quality: "m7", rootString: 5, offsets: [null, 0, 2, 0, 1, 0], label: "Root-5 Barre", priority: 2 },
  { quality: "m7", rootString: 6, offsets: [0, 2, 0, 0, 0, 0], label: "Root-6 Barre", priority: 3 },
  { quality: "m7", rootString: 4, offsets: [null, null, 0, 2, 1, 1], label: "Root-4 Shape", priority: 3 },

  // Diminished 7
  { quality: "dim7", rootString: 6, offsets: [0, null, -1, 0, -1, null], label: "Jazz Root-6", priority: 1 },
  { quality: "dim7", rootString: 5, offsets: [null, 0, 1, -1, 1, null], label: "Jazz Root-5", priority: 2 },
  { quality: "dim7", rootString: 4, offsets: [null, null, 0, 1, 0, 1], label: "Root-4 Drop-2", priority: 3 },

  // Half-diminished (m7b5)
  { quality: "m7b5", rootString: 5, offsets: [null, 0, 1, 0, 1, null], label: "Jazz Root-5", priority: 1 },
  { quality: "m7b5", rootString: 6, offsets: [0, null, 0, 0, -1, null], label: "Jazz Root-6", priority: 2 },
  { quality: "m7b5", rootString: 4, offsets: [null, null, 0, 1, 1, 1], label: "Root-4 Shape", priority: 3 },

  // Major 6
  { quality: "maj6", rootString: 6, offsets: [0, null, -1, 1, 0, null], label: "Jazz Root-6", priority: 1 },
  { quality: "maj6", rootString: 4, offsets: [null, null, 0, 2, 0, 2], label: "Root-4 Shape", priority: 2 },
  { quality: "maj6", rootString: 5, offsets: [null, 0, 2, 2, 2, 2], label: "Root-5 Barre", priority: 3 },

  // Minor 6
  { quality: "m6", rootString: 6, offsets: [0, null, -1, 0, 0, null], label: "Jazz Root-6", priority: 1 },
  { quality: "m6", rootString: 4, offsets: [null, null, 0, 2, 0, 1], label: "Root-4 Shape", priority: 2 },
  { quality: "m6", rootString: 5, offsets: [null, 0, 2, -1, 1, null], label: "Jazz Root-5", priority: 3 },

  // Minor b6
  { quality: "mb6", rootString: 6, offsets: [0, null, -2, 0, 0, null], label: "Jazz Root-6", priority: 1 },
  { quality: "mb6", rootString: 6, offsets: [0, 2, null, 0, 1, null], label: "Root-6 Spread", priority: 2 },
  { quality: "mb6", rootString: 4, offsets: [null, null, 0, 2, -1, 1], label: "Root-4 Shape", priority: 3 },

  // Dominant 9
  { quality: "9", rootString: 5, offsets: [null, 0, -1, 0, 0, null], label: "Jazz Root-5", priority: 1 },
  { quality: "9", rootString: 5, offsets: [null, 0, -1, 0, 0, 0], label: "Funk Root-5", priority: 2 },
  { quality: "9", rootString: 6, offsets: [0, -1, 0, -1, null, null], label: "Shell Root-6", priority: 3 },
  { quality: "9", rootString: 6, offsets: [0, null, 0, 1, 0, 2], label: "Root-6 Barre", priority: 4 },

  // Dominant 13
  { quality: "13", rootString: 6, offsets: [0, null, 0, 1, 2, null], label: "Jazz Root-6", priority: 1 },
  { quality: "13", rootString: 6, offsets: [0, null, 0, 1, 2, 2], label: "Full Jazz Root-6", priority: 2 },
  { quality: "13", rootString: 5, offsets: [null, 0, null, 0, 2, 2], label: "Jazz Root-5", priority: 3 },

  // Dominant 7(b9)
  { quality: "7b9", rootString: 5, offsets: [null, 0, -1, 0, -1, null], label: "Jazz Root-5", priority: 1 },
  { quality: "7b9", rootString: 4, offsets: [null, null, 0, -1, 1, -1], label: "Root-4 Drop-2", priority: 2 },
  { quality: "7b9", rootString: 6, offsets: [0, null, 0, 1, 0, 1], label: "Jazz Root-6", priority: 3 },

  // Major 9
  { quality: "maj9", rootString: 5, offsets: [null, 0, -1, 1, 0, null], label: "Jazz Root-5", priority: 1 },
  { quality: "maj9", rootString: 6, offsets: [0, -1, 1, -1, null, null], label: "Shell Root-6", priority: 2 },
  { quality: "maj9", rootString: 6, offsets: [0, null, 1, 1, 0, 2], label: "Root-6 Barre", priority: 3 },
  { quality: "maj9", rootString: 4, offsets: [null, null, 0, -1, 2, 0], label: "Root-4 Shape", priority: 4 },

  // Major 13
  { quality: "maj13", rootString: 6, offsets: [0, null, 1, 1, 2, null], label: "Jazz Root-6", priority: 1 },
  { quality: "maj13", rootString: 5, offsets: [null, 0, null, 1, 2, 2], label: "Jazz Root-5", priority: 2 },
  { quality: "maj13", rootString: 5, offsets: [null, 0, -1, 1, null, 2], label: "Root-5 Spread", priority: 3 },

  // Minor 9
  { quality: "m9", rootString: 5, offsets: [null, 0, -2, 0, 0, null], label: "Jazz Root-5", priority: 1 },
  { quality: "m9", rootString: 6, offsets: [0, null, 0, 0, 0, 2], label: "Jazz Root-6", priority: 2 },
  { quality: "m9", rootString: 6, offsets: [0, -2, 0, -1, null, null], label: "Shell Root-6", priority: 3 },

  // Minor 11
  { quality: "m11", rootString: 5, offsets: [null, 0, 0, 0, 1, null], label: "Jazz Root-5", priority: 1 },
  { quality: "m11", rootString: 6, offsets: [0, null, 0, 0, -2, null], label: "Jazz Root-6", priority: 2 },
  { quality: "m11", rootString: 5, offsets: [null, 0, 0, 0, 1, 0], label: "Root-5 Barre", priority: 3 },
  { quality: "m11", rootString: 6, offsets: [0, 0, 0, 0, 0, null], label: "Root-6 Barre", priority: 4 },

  // Minor 13
  { quality: "m13", rootString: 6, offsets: [0, null, 0, 0, 2, null], label: "Jazz Root-6", priority: 1 },
  { quality: "m13", rootString: 5, offsets: [null, 0, null, 0, 1, 2], label: "Jazz Root-5", priority: 2 },
  { quality: "m13", rootString: 6, offsets: [0, null, 0, 0, 2, 2], label: "Full Jazz Root-6", priority: 3 },
];

// ---------------------------------------------------------------------------
// Quality & Symbol Inference
// ---------------------------------------------------------------------------

function parseSymbolQuality(chordSymbol?: string): {
  quality: QualityId | null;
  slashBassPC: number | null;
} {
  if (!chordSymbol) return { quality: null, slashBassPC: null };
  const trimmed = chordSymbol.trim();
  const [head, bassPart] = trimmed.split("/");
  const slashBassPC = bassPart ? pitchClass(bassPart.trim()) : null;

  const match = head.match(/^[A-Ga-g](?:#|b|♯|♭)?(.*)$/);
  if (!match) return { quality: null, slashBassPC };

  const suffix = match[1].replace(/\s+/g, "").toLowerCase();

  const aliasMap: Record<string, QualityId> = {
    "": "maj",
    maj: "maj",
    major: "maj",
    m: "min",
    min: "min",
    minor: "min",
    "-": "min",
    sus2: "sus2",
    "2": "sus2",
    sus4: "sus4",
    sus: "sus4",
    dim: "dim",
    o: "dim",
    "°": "dim",
    aug: "aug",
    "+": "aug",
    "7": "7",
    dom7: "7",
    maj7: "maj7",
    ma7: "maj7",
    "Δ7": "maj7",
    "Δ": "maj7",
    m7: "m7",
    min7: "m7",
    "-7": "m7",
    dim7: "dim7",
    o7: "dim7",
    "°7": "dim7",
    m7b5: "m7b5",
    min7b5: "m7b5",
    "ø": "m7b5",
    "ø7": "m7b5",
    "6": "maj6",
    maj6: "maj6",
    m6: "m6",
    min6: "m6",
    mb6: "mb6",
    "m(b6)": "mb6",
    "m♭6": "mb6",
    "9": "9",
    dom9: "9",
    "13": "13",
    dom13: "13",
    "7b9": "7b9",
    "7(b9)": "7b9",
    "7♭9": "7b9",
    maj9: "maj9",
    ma9: "maj9",
    "Δ9": "maj9",
    maj13: "maj13",
    ma13: "maj13",
    m9: "m9",
    min9: "m9",
    "-9": "m9",
    m11: "m11",
    min11: "m11",
    "-11": "m11",
    m13: "m13",
    min13: "m13",
    "-13": "m13",
  };

  // Handle case-sensitive "M" = maj
  if (match[1].trim() === "M") {
    return { quality: "maj", slashBassPC };
  }
  if (match[1].trim() === "M7") {
    return { quality: "maj7", slashBassPC };
  }
  if (match[1].trim() === "M9") {
    return { quality: "maj9", slashBassPC };
  }
  if (match[1].trim() === "M13") {
    return { quality: "maj13", slashBassPC };
  }

  return { quality: aliasMap[suffix] ?? null, slashBassPC };
}

function inferQualityFromPitchClasses(
  rootPC: number,
  chordPCs: Set<number>
): QualityId | null {
  const rel = new Set<number>();
  for (const pc of chordPCs) {
    rel.add((pc - rootPC + 12) % 12);
  }

  // Exact match against all 22 FretNot qualities
  for (const [q, intervals] of Object.entries(QUALITY_SEMITONES) as Array<
    [QualityId, number[]]
  >) {
    if (intervals.length === rel.size && intervals.every((s) => rel.has(s))) {
      return q;
    }
  }

  // Guide-tone match for 5th-omitted extensions (e.g. Tonal's Chord.get("Cmaj9") or "G13")
  for (const [q, guides] of Object.entries(QUALITY_GUIDE_SEMITONES) as Array<
    [QualityId, number[]]
  >) {
    if (!guides) continue;
    const allowed = new Set(QUALITY_SEMITONES[q]);
    const allGuidesPresent = guides.every((g) => rel.has(g));
    const allInAllowed = [...rel].every((r) => allowed.has(r));
    if (allGuidesPresent && allInAllowed) {
      return q;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Voicing Validation & Scoring Helpers
// ---------------------------------------------------------------------------

const matchedPitchClasses = (
  layout: number[],
  chordPCs: Set<number>
): Set<number> => {
  const matched = new Set<number>();
  layout.forEach((fret, stringIdx) => {
    if (fret < 0) return;
    const pc = pitchClass(getNoteName(stringIdx, fret));
    if (pc !== null && chordPCs.has(pc)) matched.add(pc);
  });
  return matched;
};

const allSoundedNotesInChord = (
  layout: number[],
  chordPCs: Set<number>
): boolean => {
  for (let i = 0; i < STRING_COUNT; i++) {
    const fret = layout[i];
    if (fret < 0) continue;
    const pc = pitchClass(getNoteName(i, fret));
    if (pc === null || !chordPCs.has(pc)) return false;
  }
  return true;
};

const minRequiredPitchClasses = (chordPCs: Set<number>): number => {
  const count = chordPCs.size;
  if (count >= 4) return Math.min(count, MAX_FRETTED_STRINGS);
  if (count === 3) return 3;
  return 2;
};

const bassPitchClass = (layout: number[]): number | null => {
  let lowestMidi = Infinity;
  let bassPC: number | null = null;

  layout.forEach((fret, stringIdx) => {
    if (fret < 0) return;
    const midi = (STRING_BASE_MIDI[stringIdx] ?? 0) + fret;
    if (midi < lowestMidi) {
      lowestMidi = midi;
      bassPC = pitchClass(getNoteName(stringIdx, fret));
    }
  });

  return bassPC;
};

const isValidVoicing = (
  layout: number[],
  chordPCs: Set<number>,
  rootPC: number
): boolean => {
  const placedCount = layout.filter((fret) => fret >= 0).length;
  if (placedCount < 2 || !isPlayableLayout(layout)) return false;
  if (!allSoundedNotesInChord(layout, chordPCs)) return false;

  const matched = matchedPitchClasses(layout, chordPCs);
  if (!matched.has(rootPC)) return false;
  if (matched.size < minRequiredPitchClasses(chordPCs)) return false;

  return true;
};

function generateTier1Voicings(
  rootPC: number,
  chordPCs: Set<number>,
  quality: QualityId | null,
  slashBassPC: number | null
): Array<{ candidate: VoicingCandidate; score: number }> {
  if (!quality) return [];

  const results: Array<{ candidate: VoicingCandidate; score: number }> = [];
  const bestByKey = new Map<string, { candidate: VoicingCandidate; score: number }>();

  const consider = (layout: number[], label: string, score: number) => {
    if (!isValidVoicing(layout, chordPCs, rootPC)) return;
    const key = layoutKey(layout);
    const existing = bestByKey.get(key);
    if (!existing || score < existing.score) {
      bestByKey.set(key, {
        candidate: { layout, tier: "standard", label },
        score,
      });
    }
  };

  // 1. Open Position Shapes (highest priority when matching root & not overridden by slash bass)
  for (const shape of OPEN_SHAPES) {
    if (shape.quality !== quality) continue;
    if (pitchClass(shape.root) !== rootPC) continue;

    const layout = fromLowToHigh(shape.lowToHigh);
    const bassPC = bassPitchClass(layout);
    const slashPenalty =
      slashBassPC !== null && bassPC !== slashBassPC ? 120 : 0;
    consider(layout, shape.label, shape.priority * 10 + slashPenalty);
  }

  // 2. Movable Transposable Templates (transposed across frets 0..12)
  for (const tmpl of MOVABLE_TEMPLATES) {
    if (tmpl.quality !== quality) continue;

    const rootInternalIdx = tmpl.rootString - 1; // 6->5 (low E), 5->4 (A), 4->3 (D)
    const openPC = OPEN_STRING_PCS[rootInternalIdx];
    const baseRootFret = (rootPC - openPC + 12) % 12;

    const candidateRoots = [baseRootFret];
    if (baseRootFret + 12 <= FRET_COUNT) {
      candidateRoots.push(baseRootFret + 12);
    }

    for (const rootFret of candidateRoots) {
      const lowToHigh: [number, number, number, number, number, number] = [
        -1, -1, -1, -1, -1, -1,
      ];
      let outOfBounds = false;

      for (let i = 0; i < STRING_COUNT; i++) {
        const offset = tmpl.offsets[i];
        if (offset === null) {
          lowToHigh[i] = -1;
        } else {
          const fret = rootFret + offset;
          if (fret < 0 || fret > FRET_COUNT) {
            outOfBounds = true;
            break;
          }
          lowToHigh[i] = fret;
        }
      }

      if (outOfBounds) continue;

      const layout = fromLowToHigh(lowToHigh);
      const fretted = layout.filter((f) => f > 0);
      const avgFret =
        fretted.length === 0
          ? 0
          : fretted.reduce((s, f) => s + f, 0) / fretted.length;

      const bassPC = bassPitchClass(layout);
      const slashPenalty =
        slashBassPC !== null && bassPC !== slashBassPC ? 120 : 0;

      // Prefer standard lower/mid-neck positions (frets 1..9) over high-neck octave repeats
      const highNeckPenalty = rootFret >= 10 ? 85 : 0;
      const openBonus = layout.some((f) => f === 0) ? -8 : 0;
      const label =
        rootFret >= 10 ? `${tmpl.label} · High` : tmpl.label;

      const score =
        25 +
        tmpl.priority * 14 +
        avgFret * 4.5 +
        highNeckPenalty +
        openBonus +
        slashPenalty;

      consider(layout, label, score);
    }
  }

  for (const entry of bestByKey.values()) {
    results.push(entry);
  }
  results.sort((a, b) => a.score - b.score);
  return results;
}

const scoreAlternateLayout = (
  layout: number[],
  chordPCs: Set<number>,
  rootPC: number,
  guidePCs: Set<number> | null,
  slashBassPC: number | null
): number => {
  const matched = matchedPitchClasses(layout, chordPCs);
  const placed = layout.filter((fret) => fret >= 0);
  const fretted = placed.filter((fret) => fret > 0);
  const minFret = fretted.length > 0 ? Math.min(...fretted) : 0;
  const maxFret = fretted.length > 0 ? Math.max(...fretted) : 0;
  const avgFret =
    placed.length === 0
      ? 0
      : placed.reduce((sum, fret) => sum + fret, 0) / placed.length;
  const span = fretted.length > 1 ? maxFret - minFret : 0;
  const interiorMuted = countInteriorMutedStrings(layout);
  const fingers = estimateRequiredFingers(layout) ?? 4;

  const bassPC = bassPitchClass(layout);
  let bassAlignment = 0;
  const targetBassPC = slashBassPC ?? rootPC;
  if (bassPC !== null) {
    if (bassPC === targetBassPC) {
      bassAlignment = -65;
    } else if (bassPC === rootPC) {
      bassAlignment = -20;
    } else if (chordPCs.has(bassPC)) {
      bassAlignment = 28;
    }
  }

  let guidePenalty = 0;
  if (guidePCs) {
    for (const g of guidePCs) {
      if (!matched.has(g)) guidePenalty += 45;
    }
  }

  const toneCoverage = (chordPCs.size - matched.size) * 75;
  const noteCountPenalty = Math.max(0, 4 - placed.length) * 18;
  const barrePenalty = fretted.length >= 5 ? 18 : 0;

  return (
    avgFret * 11 +
    span * 10 +
    fingers * 6 +
    interiorMuted * 14 +
    barrePenalty +
    toneCoverage +
    guidePenalty +
    noteCountPenalty +
    bassAlignment -
    matched.size * 24
  );
};

function labelAlternateLayout(layout: number[], rootPC: number): string {
  const fretted = layout.filter((f) => f > 0);
  const hasOpen = layout.some((f) => f === 0);
  const minFret = fretted.length > 0 ? Math.min(...fretted) : 0;
  const bassPC = bassPitchClass(layout);
  const isInversion = bassPC !== null && bassPC !== rootPC;

  let pos: string;
  if (hasOpen) pos = "Open Position";
  else if (minFret <= 4) pos = "Lower Neck";
  else if (minFret <= 8) pos = "Mid Neck";
  else pos = "Upper Neck";

  return isInversion ? `Inversion · ${pos}` : pos;
}

const MAX_ALTERNATE_RESULTS = 28;

export const findPlayableVoicingsWithMeta = (
  notes: string[],
  options: FindVoicingsOptions = {}
): VoicingCandidate[] => {
  const chordTones = [
    ...new Set(notes.map((note) => normalizeNote(note)).filter(Boolean)),
  ];
  if (chordTones.length === 0) return [];

  const root = chordTones[0];
  const rootPC = pitchClass(root);
  if (rootPC === null) return [];

  const chordPCs = chordPitchClasses(chordTones);
  const { quality: symbolQuality, slashBassPC } = parseSymbolQuality(
    options.chordSymbol
  );
  const quality =
    symbolQuality ?? inferQualityFromPitchClasses(rootPC, chordPCs);

  const guideSemitones = quality ? QUALITY_GUIDE_SEMITONES[quality] : undefined;
  const guidePCs = guideSemitones
    ? new Set(guideSemitones.map((s) => (rootPC + s) % 12))
    : null;

  // Tier 1: Curated Standard Voicings (Open + Movable)
  const tier1Entries = generateTier1Voicings(
    rootPC,
    chordPCs,
    quality,
    slashBassPC
  );

  const seen = new Set<string>();
  const finalCandidates: VoicingCandidate[] = [];

  for (const entry of tier1Entries) {
    const key = layoutKey(entry.candidate.layout);
    if (!seen.has(key)) {
      seen.add(key);
      finalCandidates.push(entry.candidate);
    }
  }

  // Tier 2: Algorithmic Human-Playable Search (strictly obeying isPlayableLayout)
  const tier2Results: Array<{ layout: number[]; score: number }> = [];
  const layout = emptySelection();

  const search = (
    stringIdx: number,
    hasOpen: boolean,
    minFret: number,
    maxFret: number,
    firstSounded: number,
    lastSounded: number,
    interiorMuted: number
  ) => {
    if (stringIdx >= STRING_COUNT) {
      if (!isValidVoicing(layout, chordPCs, rootPC)) return;
      const key = layoutKey(layout);
      if (seen.has(key)) return;
      seen.add(key);

      tier2Results.push({
        layout: [...layout],
        score: scoreAlternateLayout(
          layout,
          chordPCs,
          rootPC,
          guidePCs,
          slashBassPC
        ),
      });
      return;
    }

    // Option 1: Mute this string
    layout[stringIdx] = -1;
    search(
      stringIdx + 1,
      hasOpen,
      minFret,
      maxFret,
      firstSounded,
      lastSounded,
      interiorMuted
    );

    // Option 2: Sound a chord tone on this string
    const addedInteriorMuted =
      firstSounded !== -1 ? stringIdx - lastSounded - 1 : 0;
    const nextInteriorMuted = interiorMuted + addedInteriorMuted;
    if (nextInteriorMuted > 1) return;

    const nextFirst = firstSounded === -1 ? stringIdx : firstSounded;

    for (let fret = 0; fret <= FRET_COUNT; fret++) {
      // Early pruning for open-string + high-fret rule
      if (fret === 0 && maxFret > 4) continue;
      if (hasOpen && fret > 4) break;

      const note = getNoteName(stringIdx, fret);
      const pc = pitchClass(note);
      if (pc === null || !chordPCs.has(pc)) continue;

      const nextHasOpen = hasOpen || fret === 0;
      const nextMinFret =
        fret > 0 ? (minFret === Infinity ? fret : Math.min(minFret, fret)) : minFret;
      const nextMaxFret =
        fret > 0 ? Math.max(maxFret, fret) : maxFret;

      // Early span pruning (full position-aware check runs in isPlayableLayout)
      if (nextMinFret !== Infinity && nextMaxFret - nextMinFret > MAX_FRET_SPAN) {
        continue;
      }

      layout[stringIdx] = fret;
      search(
        stringIdx + 1,
        nextHasOpen,
        nextMinFret,
        nextMaxFret,
        nextFirst,
        stringIdx,
        nextInteriorMuted
      );
      layout[stringIdx] = -1;
    }
  };

  search(0, false, Infinity, 0, -1, -1, 0);

  tier2Results.sort((a, b) => a.score - b.score);

  for (const entry of tier2Results.slice(0, MAX_ALTERNATE_RESULTS)) {
    finalCandidates.push({
      layout: entry.layout,
      tier: "alternate",
      label: labelAlternateLayout(entry.layout, rootPC),
    });
  }

  return finalCandidates;
};

export const findPlayableVoicings = (
  notes: string[],
  options: FindVoicingsOptions = {}
): number[][] => {
  return findPlayableVoicingsWithMeta(notes, options).map(
    (candidate) => candidate.layout
  );
};

export const pickVoicing = (
  notes: string[],
  options: PickVoicingOptions = {}
): number[] | null => {
  const { variantIndex = 0, avoidLayout, chordSymbol } = options;
  let voicings = findPlayableVoicings(notes, { chordSymbol });

  if (avoidLayout) {
    const avoidKey = layoutKey(avoidLayout);
    voicings = voicings.filter((layout) => layoutKey(layout) !== avoidKey);
  }

  if (voicings.length === 0) return null;
  return voicings[variantIndex % voicings.length];
};
