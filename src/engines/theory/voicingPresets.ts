export type VoicingStylePackId = "jazz" | "neo-soul" | "pop" | "gospel";

export type StudioScaleMode =
  | "major"
  | "minor"
  | "dorian"
  | "phrygian"
  | "lydian"
  | "mixolydian"
  | "locrian"
  | "harmonic minor"
  | "minor pentatonic"
  | "blues";

export interface StudioScaleModeMeta {
  id: StudioScaleMode;
  label: string;
  shortLabel: string;
}

export const STUDIO_SCALE_MODES: StudioScaleModeMeta[] = [
  { id: "major", label: "Major (Ionian)", shortLabel: "Major" },
  { id: "minor", label: "Natural Minor (Aeolian)", shortLabel: "Minor" },
  { id: "dorian", label: "Dorian", shortLabel: "Dorian" },
  { id: "phrygian", label: "Phrygian", shortLabel: "Phrygian" },
  { id: "lydian", label: "Lydian", shortLabel: "Lydian" },
  { id: "mixolydian", label: "Mixolydian", shortLabel: "Mixolydian" },
  { id: "locrian", label: "Locrian", shortLabel: "Locrian" },
  { id: "harmonic minor", label: "Harmonic Minor", shortLabel: "Harmonic Min" },
  { id: "minor pentatonic", label: "Minor Pentatonic", shortLabel: "Min Pent" },
  { id: "blues", label: "Blues", shortLabel: "Blues" },
];

export interface VoicingPreset {
  id: string;
  label: string;
  symbol: string;
  roman: string;
  vibe: string;
  midis: number[];
}

export interface VoicingStylePackMeta {
  id: VoicingStylePackId;
  label: string;
}

export const VOICING_KEYS = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

export type VoicingKey = (typeof VOICING_KEYS)[number];

export const VOICING_STYLE_PACKS: VoicingStylePackMeta[] = [
  { id: "jazz", label: "Jazz" },
  { id: "neo-soul", label: "Neo-Soul" },
  { id: "pop", label: "Pop" },
  { id: "gospel", label: "Gospel" },
];

interface PresetTemplate {
  /** Semitone offset of chord root relative to tonic key (0..11) */
  rootOffset: number;
  /** Chord quality suffix (e.g. "maj7", "m9", "13", "dim7", "") */
  quality: string;
  /** Roman numeral / harmonic function in the current key & mode */
  roman: string;
  /** Short evocative feel label */
  vibe: string;
  /** Voicing offsets in semitones relative to tonic C3 (MIDI 48) */
  c3Offsets: number[];
  /** Optional override for accidental spelling */
  preferAccidental?: "sharp" | "flat";
}

const KEY_TO_PC: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

// Keys that conventionally prefer flats in Major
const FLAT_MAJOR_KEYS = new Set(["F", "Bb", "Eb", "Ab", "Db", "Gb"]);
// Keys that conventionally prefer flats in minor/modal flat-side centers
const FLAT_MINOR_KEYS = new Set(["C", "D", "F", "G", "Bb", "Eb", "Ab", "Db"]);

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

function spellPitchClass(
  pc: number,
  keyName: string,
  scaleMode: StudioScaleMode,
  preferAccidental?: "sharp" | "flat"
): string {
  const norm = ((pc % 12) + 12) % 12;
  if (preferAccidental === "sharp") return SHARP_NAMES[norm];
  if (preferAccidental === "flat") return FLAT_NAMES[norm];
  const minorish =
    scaleMode === "minor" ||
    scaleMode === "dorian" ||
    scaleMode === "phrygian" ||
    scaleMode === "locrian" ||
    scaleMode === "harmonic minor" ||
    scaleMode === "minor pentatonic" ||
    scaleMode === "blues";
  const useFlats = minorish
    ? FLAT_MINOR_KEYS.has(keyName)
    : FLAT_MAJOR_KEYS.has(keyName);
  return useFlats ? FLAT_NAMES[norm] : SHARP_NAMES[norm];
}

/**
 * Helper to build clean, well-voiced middle-register chord offsets (relative to C3 = 48)
 * from a rootOffset (0..11) and chord quality so every chord across all 32 mode×style packs
 * stays warm, accurate, and inside standard piano range.
 */
const QUALITY_VOICINGS: Record<string, number[]> = {
  "": [0, 7, 12, 16], // 1 5 1 3
  m: [0, 7, 12, 15], // 1 5 1 b3
  add9: [0, 7, 14, 16], // 1 5 9 3
  sus4: [0, 7, 12, 17], // 1 5 1 4
  aug: [0, 4, 8, 12], // 1 3 #5 1
  maj7: [0, 7, 11, 16], // 1 5 7 3
  maj9: [0, 4, 7, 11, 14], // 1 3 5 7 9
  "maj7#11": [0, 4, 7, 11, 18], // 1 3 5 7 #11
  "6/9": [0, 4, 9, 14, 19], // 1 3 6 9 5
  m6: [0, 3, 7, 9, 14], // 1 b3 5 6 9 -> wait keep pure m6: 1 b3 5 6 1
  m7: [0, 7, 10, 15], // 1 5 b7 b3
  m9: [0, 3, 7, 10, 14], // 1 b3 5 b7 9
  m11: [0, 7, 10, 14, 15, 17], // 1 5 b7 9 b3 11
  m7b5: [0, 3, 6, 10], // 1 b3 b5 b7
  dim7: [0, 3, 6, 9], // 1 b3 b5 bb7
  "7": [0, 7, 10, 16], // 1 5 b7 3
  "9": [0, 4, 10, 14, 19], // 1 3 b7 9 5
  "13": [0, 10, 16, 21, 26], // 1 b7 3 13 9
  "7b9": [0, 4, 10, 13, 19], // 1 3 b7 b9 5
  "7#9": [0, 10, 16, 19, 27], // 1 b7 3 5 #9 -> tighten below
  "9sus4": [0, 7, 10, 14, 17], // 1 5 b7 9 4
};
// Keep m6 strictly chord tones (1 b3 5 6 1) and 7#9 compact (1 3 b7 #9)
QUALITY_VOICINGS["m6"] = [0, 3, 7, 9, 12];
QUALITY_VOICINGS["7#9"] = [0, 4, 10, 15, 19];

function tpl(
  rootOffset: number,
  quality: string,
  roman: string,
  vibe: string,
  preferAccidental?: "sharp" | "flat",
  customC3Offsets?: number[]
): PresetTemplate {
  if (customC3Offsets) {
    return {
      rootOffset,
      quality,
      roman,
      vibe,
      c3Offsets: customC3Offsets,
      preferAccidental,
    };
  }
  const base = QUALITY_VOICINGS[quality] ?? QUALITY_VOICINGS[""];
  // Fold roots above F# (rootOffset >= 7) down an octave so bass stays around G2–F#3
  const bassOffset = rootOffset >= 7 ? rootOffset - 12 : rootOffset;
  const raw = base.map((interval) => bassOffset + interval);
  // Keep top notes below MIDI 76 (offset +28) when possible
  const maxOff = Math.max(...raw);
  const c3Offsets =
    maxOff > 25 ? raw.map((o) => o - 12) : raw;

  return {
    rootOffset,
    quality,
    roman,
    vibe,
    c3Offsets,
    preferAccidental,
  };
}

const MAJOR_PACKS: Record<VoicingStylePackId, PresetTemplate[]> = {
  jazz: [
    tpl(0, "maj7", "I", "Warm Tonic", undefined, [0, 7, 11, 16]),
    tpl(2, "m9", "ii", "Jazz ii", undefined, [2, 5, 9, 12, 16]),
    tpl(7, "13", "V", "Dominant V", undefined, [-5, 5, 11, 16, 21]),
    tpl(9, "m11", "vi", "Lush Minor", undefined, [-3, 4, 7, 12, 14]),
    tpl(1, "dim7", "#i°7", "Passing Dim", "sharp", [1, 4, 7, 10]),
    tpl(5, "maj7#11", "IV", "Lydian IV", undefined, [5, 9, 12, 16, 23]),
    tpl(10, "9sus4", "bVII", "Soul / Backdoor", "flat", [-2, 5, 8, 12, 15]),
    tpl(4, "7#9", "V/vi", "Altered V", undefined, [-8, 2, 8, 11, 19]),
  ],
  "neo-soul": [
    tpl(0, "maj9", "I", "Velvet Tonic", undefined, [0, 4, 7, 11, 14]),
    tpl(2, "m11", "ii", "Floating ii", undefined, [2, 9, 12, 16, 17, 19]),
    tpl(4, "m9", "iii", "Dreamy iii", undefined, [4, 7, 11, 14, 18]),
    tpl(5, "maj9", "IV", "Warm IV", undefined, [5, 9, 12, 16, 19]),
    tpl(7, "9sus4", "V", "Suspended V", undefined, [-5, 5, 9, 12, 14]),
    tpl(9, "m9", "vi", "Deep vi", undefined, [-3, 0, 4, 7, 11]),
    tpl(5, "m9", "iv", "Borrowed iv", undefined, [5, 8, 12, 15, 19]),
    tpl(8, "maj9", "bVI", "Chromatic bVI", "flat", [-4, 0, 3, 7, 10]),
  ],
  pop: [
    tpl(0, "", "I", "Home Tonic", undefined, [0, 7, 12, 16]),
    tpl(2, "m7", "ii", "Pre-Dominant", undefined, [2, 9, 12, 17]),
    tpl(4, "m7", "iii", "Mediant", undefined, [4, 11, 14, 19]),
    tpl(5, "maj7", "IV", "Subdominant", undefined, [5, 9, 12, 16]),
    tpl(7, "", "V", "Dominant", undefined, [-5, 2, 7, 11]),
    tpl(9, "m", "vi", "Relative Minor", undefined, [-3, 4, 9, 12]),
    tpl(5, "m", "iv", "Bittersweet iv", undefined, [5, 8, 12, 17]),
    tpl(0, "add9", "I(add9)", "Bright Tonic", undefined, [0, 7, 14, 16]),
  ],
  gospel: [
    tpl(0, "6/9", "I", "Gospel Home", undefined, [0, 4, 9, 14, 19]),
    tpl(1, "dim7", "#i°7", "Climb to ii", "sharp", [1, 4, 7, 10]),
    tpl(2, "m9", "ii", "Warm ii", undefined, [2, 5, 9, 12, 16]),
    tpl(6, "dim7", "#iv°7", "Climb to V", "sharp", [6, 9, 12, 15]),
    tpl(7, "13", "V", "Gospel V", undefined, [-5, 5, 11, 16, 21]),
    tpl(9, "7b9", "V/ii", "Turnaround VI", undefined, [-3, 1, 7, 10, 16]),
    tpl(11, "m7b5", "viiø7", "Half-Dim vii", undefined, [-1, 2, 5, 9]),
    tpl(4, "7b9", "V/vi", "Dominant III", undefined, [-8, 2, 5, 8, 11]),
  ],
};

const MODE_PACKS: Record<StudioScaleMode, Record<VoicingStylePackId, PresetTemplate[]>> = {
  major: MAJOR_PACKS,

  minor: {
    jazz: [
      tpl(0, "m9", "i", "Minor Home"),
      tpl(2, "m7b5", "iiø7", "Minor ii"),
      tpl(3, "maj7", "bIII", "Relative Major", "flat"),
      tpl(5, "m9", "iv", "Subdominant iv"),
      tpl(7, "m7", "v", "Modal Minor v"),
      tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
      tpl(10, "9", "bVII", "Backdoor bVII", "flat"),
      tpl(7, "7b9", "V", "Harmonic Pull"),
    ],
    "neo-soul": [
      tpl(0, "m11", "i", "Velvet Minor"),
      tpl(3, "maj9", "bIII", "Lush bIII", "flat"),
      tpl(5, "m9", "iv", "Smooth iv"),
      tpl(7, "m9", "v", "Moody v"),
      tpl(8, "maj9", "bVI", "Dreamy bVI", "flat"),
      tpl(10, "9sus4", "bVII", "Floating bVII", "flat"),
      tpl(2, "m7b5", "iiø7", "Soul Tension"),
      tpl(7, "7#9", "V", "Altered Pull"),
    ],
    pop: [
      tpl(0, "m", "i", "Minor Home"),
      tpl(3, "", "bIII", "Relative Major", "flat"),
      tpl(5, "m7", "iv", "Emotional iv"),
      tpl(7, "m", "v", "Soft v"),
      tpl(8, "", "bVI", "Anthem bVI", "flat"),
      tpl(10, "", "bVII", "Lift bVII", "flat"),
      tpl(7, "7", "V", "Cadence V"),
      tpl(0, "m9", "i9", "Modern Tonic"),
    ],
    gospel: [
      tpl(0, "m9", "i", "Gospel Minor"),
      tpl(2, "m7b5", "iiø7", "Pre-Dominant"),
      tpl(3, "maj9", "bIII", "Bright bIII", "flat"),
      tpl(5, "m11", "iv", "Deep iv"),
      tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
      tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
      tpl(10, "13", "bVII", "Gospel bVII", "flat"),
      tpl(7, "7b9", "V", "Turnaround V"),
    ],
  },

  dorian: {
    jazz: [
      tpl(0, "m9", "i", "Dorian Home"),
      tpl(2, "m7", "ii", "Dorian ii"),
      tpl(3, "maj7", "bIII", "Bright bIII", "flat"),
      tpl(5, "13", "IV", "Signature IV"),
      tpl(7, "m9", "v", "Cool v"),
      tpl(9, "m7b5", "viø7", "Dorian viø7"),
      tpl(10, "maj7", "bVII", "Modal bVII", "flat"),
      tpl(0, "m6", "i6", "So-What Color"),
    ],
    "neo-soul": [
      tpl(0, "m11", "i", "Floating Dorian"),
      tpl(2, "m9", "ii", "Stepwise ii"),
      tpl(3, "maj9", "bIII", "Velvet bIII", "flat"),
      tpl(5, "13", "IV", "Soulful IV"),
      tpl(5, "9sus4", "IVsus", "Suspended IV"),
      tpl(7, "m9", "v", "Warm v"),
      tpl(10, "maj9", "bVII", "Lush bVII", "flat"),
      tpl(0, "m6", "i6", "Natural-6 Tonic"),
    ],
    pop: [
      tpl(0, "m7", "i", "Dorian Groove"),
      tpl(2, "m7", "ii", "Passing ii"),
      tpl(3, "", "bIII", "Open bIII", "flat"),
      tpl(5, "", "IV", "Bright Dorian IV"),
      tpl(7, "m7", "v", "Chill v"),
      tpl(10, "", "bVII", "Modal bVII", "flat"),
      tpl(5, "9", "IV9", "Funky IV"),
      tpl(0, "m9", "i9", "Modern Tonic"),
    ],
    gospel: [
      tpl(0, "m9", "i", "Dorian Home"),
      tpl(2, "m9", "ii", "Warm ii"),
      tpl(3, "maj9", "bIII", "Lifted bIII", "flat"),
      tpl(5, "13", "IV", "Gospel Dorian IV"),
      tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
      tpl(7, "m9", "v", "Minor v"),
      tpl(10, "maj7", "bVII", "Resolution bVII", "flat"),
      tpl(7, "7b9", "V", "Turnaround V"),
    ],
  },

  phrygian: {
    jazz: [
      tpl(0, "m7", "i", "Phrygian Home"),
      tpl(1, "maj7", "bII", "Signature bII", "flat"),
      tpl(1, "maj7#11", "bII#11", "Neapolitan Lift", "flat"),
      tpl(3, "9", "bIII", "Warm bIII", "flat"),
      tpl(5, "m9", "iv", "Dark iv"),
      tpl(7, "m7b5", "vø7", "Tense vø7"),
      tpl(8, "maj7", "bVI", "Lush bVI", "flat"),
      tpl(10, "m7", "bvii", "Modal bvii", "flat"),
    ],
    "neo-soul": [
      tpl(0, "m7", "i", "Dark Tonic"),
      tpl(1, "maj9", "bII", "Velvet bII", "flat"),
      tpl(1, "maj7#11", "bII#11", "Floating bII", "flat"),
      tpl(3, "9sus4", "bIII", "Soul bIII", "flat"),
      tpl(5, "m11", "iv", "Deep iv"),
      tpl(8, "maj9", "bVI", "Dreamy bVI", "flat"),
      tpl(10, "m7", "bvii", "Smooth bvii", "flat"),
      tpl(1, "6/9", "bII6/9", "Warm Resolve", "flat"),
    ],
    pop: [
      tpl(0, "m", "i", "Phrygian Home"),
      tpl(1, "", "bII", "Signature bII", "flat"),
      tpl(3, "", "bIII", "Bright bIII", "flat"),
      tpl(5, "m", "iv", "Subdominant iv"),
      tpl(8, "", "bVI", "Dramatic bVI", "flat"),
      tpl(10, "m", "bvii", "Modal bvii", "flat"),
      tpl(1, "maj7", "bIImaj7", "Cinematic bII", "flat"),
      tpl(0, "sus4", "isus4", "Tense Lift"),
    ],
    gospel: [
      tpl(0, "m7", "i", "Phrygian Home"),
      tpl(1, "maj9", "bII", "Neapolitan bII", "flat"),
      tpl(3, "13", "bIII", "Lifted bIII", "flat"),
      tpl(5, "m11", "iv", "Deep iv"),
      tpl(7, "m7b5", "vø7", "Half-Dim v"),
      tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
      tpl(10, "m7", "bvii", "Passing bvii", "flat"),
      tpl(7, "7b9", "V", "Cadence Pull"),
    ],
  },

  locrian: {
    jazz: [
      tpl(0, "m7b5", "iø7", "Locrian Home"),
      tpl(1, "maj7", "bII", "Grounding bII", "flat"),
      tpl(3, "m9", "biii", "Cool biii", "flat"),
      tpl(5, "m7", "iv", "Dark iv"),
      tpl(6, "maj7#11", "bV", "Bright bV", "flat"),
      tpl(8, "13", "bVI", "Dominant bVI", "flat"),
      tpl(10, "m9", "bvii", "Modal bvii", "flat"),
      tpl(0, "dim7", "i°7", "Dim Tonic"),
    ],
    "neo-soul": [
      tpl(0, "m7b5", "iø7", "Moody Locrian"),
      tpl(1, "maj9", "bII", "Velvet bII", "flat"),
      tpl(3, "m11", "biii", "Floating biii", "flat"),
      tpl(5, "m7", "iv", "Deep iv"),
      tpl(6, "maj7#11", "bV", "Dreamy bV", "flat"),
      tpl(8, "9sus4", "bVI", "Soul bVI", "flat"),
      tpl(10, "m9", "bvii", "Warm bvii", "flat"),
      tpl(6, "maj9", "bV9", "Shimmer bV", "flat"),
    ],
    pop: [
      tpl(0, "m7b5", "iø7", "Locrian Tonic"),
      tpl(1, "", "bII", "Lift bII", "flat"),
      tpl(3, "m", "biii", "Minor biii", "flat"),
      tpl(5, "m", "iv", "Dark iv"),
      tpl(6, "", "bV", "Bright bV", "flat"),
      tpl(8, "", "bVI", "Anthem bVI", "flat"),
      tpl(10, "m", "bvii", "Passing bvii", "flat"),
      tpl(1, "maj7", "bIImaj7", "Lush bII", "flat"),
    ],
    gospel: [
      tpl(0, "m7b5", "iø7", "Half-Dim Home"),
      tpl(1, "6/9", "bII", "Warm bII", "flat"),
      tpl(3, "m9", "biii", "Smooth biii", "flat"),
      tpl(5, "m7", "iv", "Deep iv"),
      tpl(6, "maj7#11", "bV", "Lifted bV", "flat"),
      tpl(8, "13", "bVI", "Gospel bVI", "flat"),
      tpl(10, "m9", "bvii", "Resolve bvii", "flat"),
      tpl(0, "dim7", "i°7", "Dim Tension"),
    ],
  },

  mixolydian: {
    jazz: [
      tpl(0, "13", "I", "Mixolydian Home"),
      tpl(2, "m9", "ii", "Smooth ii"),
      tpl(4, "m7b5", "iiiø7", "Modal iiiø7"),
      tpl(5, "maj7", "IV", "Warm IV"),
      tpl(7, "m9", "v", "Minor v"),
      tpl(9, "m7", "vi", "Relative vi"),
      tpl(10, "maj7", "bVII", "Signature bVII", "flat"),
      tpl(0, "9sus4", "Isus", "Floating Tonic"),
    ],
    "neo-soul": [
      tpl(0, "9sus4", "Isus", "Soul Tonic"),
      tpl(0, "9", "I", "Warm Dom I"),
      tpl(2, "m11", "ii", "Floating ii"),
      tpl(5, "maj9", "IV", "Lush IV"),
      tpl(7, "m9", "v", "Smooth v"),
      tpl(9, "m9", "vi", "Deep vi"),
      tpl(10, "maj9", "bVII", "Backdoor bVII", "flat"),
      tpl(10, "6/9", "bVII6/9", "Velvet bVII", "flat"),
    ],
    pop: [
      tpl(0, "", "I", "Bright Home"),
      tpl(0, "7", "I7", "Bluesy Tonic"),
      tpl(2, "m7", "ii", "Pre-Dominant"),
      tpl(5, "", "IV", "Subdominant"),
      tpl(7, "m7", "v", "Modal v"),
      tpl(9, "m", "vi", "Relative vi"),
      tpl(10, "", "bVII", "Anthem bVII", "flat"),
      tpl(0, "sus4", "Isus4", "Open Lift"),
    ],
    gospel: [
      tpl(0, "13", "I", "Gospel Dom I"),
      tpl(1, "dim7", "#i°7", "Climb to ii", "sharp"),
      tpl(2, "m9", "ii", "Warm ii"),
      tpl(5, "6/9", "IV", "Gospel IV"),
      tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
      tpl(7, "m9", "v", "Modal v"),
      tpl(10, "9", "bVII", "Soul bVII", "flat"),
      tpl(0, "9sus4", "Isus", "Vamp Tonic"),
    ],
  },

  lydian: {
    jazz: [
      tpl(0, "maj7#11", "I", "Lydian Home"),
      tpl(2, "13", "II", "Bright Major II"),
      tpl(4, "m9", "iii", "Dreamy iii"),
      tpl(6, "m7b5", "#ivø7", "Lydian #ivø7", "sharp"),
      tpl(7, "maj7", "V", "Luminous V"),
      tpl(9, "m9", "vi", "Warm vi"),
      tpl(11, "m7", "vii", "Color vii"),
      tpl(0, "6/9", "I6/9", "Floating Home"),
    ],
    "neo-soul": [
      tpl(0, "maj7#11", "I", "Shimmering Tonic"),
      tpl(2, "9", "II", "Lifted II"),
      tpl(4, "m11", "iii", "Cloudy iii"),
      tpl(6, "m7b5", "#ivø7", "Tension #iv", "sharp"),
      tpl(7, "maj9", "V", "Velvet V"),
      tpl(9, "m9", "vi", "Deep vi"),
      tpl(11, "m9", "vii", "Airy vii"),
      tpl(0, "maj9", "I9", "Warm Home"),
    ],
    pop: [
      tpl(0, "maj7", "I", "Dreamy Home"),
      tpl(2, "", "II", "Cinematic II"),
      tpl(4, "m7", "iii", "Mediant iii"),
      tpl(7, "", "V", "Open V"),
      tpl(9, "m7", "vi", "Relative vi"),
      tpl(0, "add9", "I(add9)", "Sparkling Tonic"),
      tpl(2, "9", "II9", "Soaring II"),
      tpl(0, "maj7#11", "I#11", "Signature #4"),
    ],
    gospel: [
      tpl(0, "6/9", "I", "Gospel Home"),
      tpl(0, "maj7#11", "I#11", "Lydian Glow"),
      tpl(2, "13", "II", "Bright II"),
      tpl(4, "m9", "iii", "Warm iii"),
      tpl(6, "m7b5", "#ivø7", "Pivot #iv", "sharp"),
      tpl(7, "maj9", "V", "Lifted V"),
      tpl(9, "m11", "vi", "Deep vi"),
      tpl(4, "7b9", "V/vi", "Turnaround III"),
    ],
  },

  "harmonic minor": {
    jazz: [
      tpl(0, "m6", "i", "Harmonic Tonic"),
      tpl(2, "m7b5", "iiø7", "Minor ii"),
      tpl(3, "aug", "bIII+", "Dramatic Aug", "flat"),
      tpl(5, "m9", "iv", "Dark iv"),
      tpl(7, "7b9", "V", "Signature V7b9"),
      tpl(8, "maj7", "bVI", "Lush bVI", "flat"),
      tpl(11, "dim7", "vii°7", "Leading Dim7"),
      tpl(0, "m9", "i9", "Brooding Home"),
    ],
    "neo-soul": [
      tpl(0, "m11", "i", "Velvet Minor"),
      tpl(2, "m7b5", "iiø7", "Tension ii"),
      tpl(5, "m9", "iv", "Deep iv"),
      tpl(7, "7b9", "V", "Dark Pull V"),
      tpl(7, "7#9", "V#9", "Altered V"),
      tpl(8, "maj9", "bVI", "Lush bVI", "flat"),
      tpl(11, "dim7", "vii°7", "Chromatic vii°7"),
      tpl(0, "m6", "i6", "Cinematic Home"),
    ],
    pop: [
      tpl(0, "m", "i", "Dramatic Home"),
      tpl(2, "m7b5", "iiø7", "Half-Dim ii"),
      tpl(5, "m", "iv", "Subdominant iv"),
      tpl(7, "", "V", "Strong Major V"),
      tpl(7, "7", "V7", "Pulling V7"),
      tpl(8, "", "bVI", "Epic bVI", "flat"),
      tpl(11, "dim7", "vii°7", "Suspense vii°7"),
      tpl(0, "m7", "i7", "Smooth Tonic"),
    ],
    gospel: [
      tpl(0, "m9", "i", "Minor Home"),
      tpl(2, "m7b5", "iiø7", "Gospel iiø7"),
      tpl(5, "m11", "iv", "Soulful iv"),
      tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
      tpl(7, "7b9", "V", "Harmonic V"),
      tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
      tpl(11, "dim7", "vii°7", "Passing vii°7"),
      tpl(7, "7#9", "V#9", "Shout Cadence"),
    ],
  },

  "minor pentatonic": {
    jazz: [
      tpl(0, "m11", "i", "Pentatonic Home"),
      tpl(3, "maj7", "bIII", "Warm bIII", "flat"),
      tpl(5, "m9", "iv", "Smooth iv"),
      tpl(7, "m7", "v", "Cool v"),
      tpl(10, "9", "bVII", "Groovy bVII", "flat"),
      tpl(0, "m6", "i6", "Jazz Minor 6"),
      tpl(5, "13", "IV", "Dorian Lift"),
      tpl(7, "7#9", "V", "Turnaround V"),
    ],
    "neo-soul": [
      tpl(0, "m11", "i", "Neo-Soul Home"),
      tpl(3, "maj9", "bIII", "Velvet bIII", "flat"),
      tpl(5, "m9", "iv", "Warm iv"),
      tpl(7, "m9", "v", "Deep v"),
      tpl(10, "9sus4", "bVIIsus", "Floating bVII", "flat"),
      tpl(10, "maj9", "bVII", "Lush bVII", "flat"),
      tpl(0, "m9", "i9", "Smooth Tonic"),
      tpl(7, "7#9", "V", "Altered Pull"),
    ],
    pop: [
      tpl(0, "m", "i", "Minor Home"),
      tpl(3, "", "bIII", "Bright bIII", "flat"),
      tpl(5, "m", "iv", "Subdominant iv"),
      tpl(7, "m", "v", "Minor v"),
      tpl(10, "", "bVII", "Rock bVII", "flat"),
      tpl(0, "m7", "i7", "Open Tonic"),
      tpl(5, "m7", "iv7", "Smooth iv"),
      tpl(3, "add9", "bIII(9)", "Shimmer bIII", "flat"),
    ],
    gospel: [
      tpl(0, "m9", "i", "Gospel Home"),
      tpl(3, "6/9", "bIII", "Rich bIII", "flat"),
      tpl(5, "m11", "iv", "Deep iv"),
      tpl(7, "m9", "v", "Soulful v"),
      tpl(10, "13", "bVII", "Gospel bVII", "flat"),
      tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
      tpl(7, "7b9", "V", "Turnaround V"),
      tpl(0, "m11", "i11", "Lush Resolve"),
    ],
  },

  blues: {
    jazz: [
      tpl(0, "13", "I", "Jazz Blues I"),
      tpl(5, "9", "IV", "Blues IV"),
      tpl(6, "dim7", "#iv°7", "Passing #iv°7", "sharp"),
      tpl(7, "13", "V", "Jazz Blues V"),
      tpl(2, "m9", "ii", "Blues ii"),
      tpl(7, "7#9", "V#9", "Gritty Turnaround"),
      tpl(9, "m7", "vi", "vi–ii–V Start"),
      tpl(1, "9", "bII", "Tritone Sub", "flat"),
    ],
    "neo-soul": [
      tpl(0, "9", "I", "Soul Blues I"),
      tpl(0, "m11", "i", "Minor Blues i"),
      tpl(5, "13", "IV", "Warm IV"),
      tpl(6, "dim7", "#iv°7", "Walk to V", "sharp"),
      tpl(7, "9sus4", "Vsus", "Floating V"),
      tpl(10, "9", "bVII", "Backdoor bVII", "flat"),
      tpl(3, "maj9", "bIII", "Blues bIII", "flat"),
      tpl(7, "7#9", "V#9", "Altered Pull"),
    ],
    pop: [
      tpl(0, "7", "I7", "Classic Blues I"),
      tpl(5, "7", "IV7", "Classic Blues IV"),
      tpl(7, "7", "V7", "Classic Blues V"),
      tpl(0, "m7", "i7", "Minor Blues i"),
      tpl(3, "", "bIII", "Rock bIII", "flat"),
      tpl(10, "", "bVII", "Rock bVII", "flat"),
      tpl(5, "9", "IV9", "Funky IV"),
      tpl(0, "9", "I9", "Groovy Tonic"),
    ],
    gospel: [
      tpl(0, "13", "I", "Gospel Blues I"),
      tpl(5, "9", "IV", "Shout IV"),
      tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
      tpl(7, "13", "V", "Gospel V"),
      tpl(10, "9", "bVII", "Backdoor bVII", "flat"),
      tpl(9, "7b9", "V/ii", "Turnaround VI"),
      tpl(2, "m9", "ii", "Warm ii"),
      tpl(7, "7#9", "V#9", "Blues Cadence"),
    ],
  },
};

export function getScaleModeMeta(scaleMode: StudioScaleMode): StudioScaleModeMeta {
  return (
    STUDIO_SCALE_MODES.find((m) => m.id === scaleMode) ?? STUDIO_SCALE_MODES[0]
  );
}

/**
 * Generates key- and mode-transposed voicing presets for a given key, style pack,
 * and scale/mode, keeping every voicing in a warm, comfortable middle register (C3–F5).
 */
export function getVoicingPresetsForKey(
  keyName: string,
  packId: VoicingStylePackId = "jazz",
  scaleMode: StudioScaleMode = "major"
): VoicingPreset[] {
  const keyPc = KEY_TO_PC[keyName] ?? 0;
  // Transpose within [-5, +6] semitones around C3 so high keys (G, A, Bb, B) stay warm & centered
  const semitoneShift = keyPc <= 6 ? keyPc : keyPc - 12;
  const modePacks = MODE_PACKS[scaleMode] ?? MODE_PACKS.major;
  const templates = modePacks[packId] ?? modePacks.jazz;

  return templates.map((t, idx) => {
    const chordRootPc = (keyPc + t.rootOffset) % 12;
    const rootName = spellPitchClass(
      chordRootPc,
      keyName,
      scaleMode,
      t.preferAccidental
    );
    const symbol = `${rootName}${t.quality}`;
    const midis = t.c3Offsets.map((offset) => 48 + offset + semitoneShift);

    return {
      id: `${scaleMode}-${packId}-${keyName}-${idx}-${symbol}`,
      label: symbol,
      symbol,
      roman: t.roman,
      vibe: t.vibe,
      midis,
    };
  });
}
