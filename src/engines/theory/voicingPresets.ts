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

export type VoicingPresetCategory = "diatonic" | "color";

export interface VoicingPreset {
  id: string;
  label: string;
  symbol: string;
  roman: string;
  vibe: string;
  category: VoicingPresetCategory;
  midis: number[];
}

export interface VoicingPalette {
  /** Strictly ordered scale-degree chords (1→7 for 7-note modes, 1→5 for pentatonic, 1→6 for blues) */
  diatonic: VoicingPreset[];
  /** Genre-signature borrowed, passing, and secondary-dominant color chords */
  color: VoicingPreset[];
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

interface ModePackTemplate {
  diatonic: PresetTemplate[];
  color: PresetTemplate[];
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

// Keys that conventionally prefer flats in Major / Lydian / Mixolydian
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
  m6: [0, 3, 7, 9, 12], // 1 b3 5 6 1
  m7: [0, 7, 10, 15], // 1 5 b7 b3
  m9: [0, 3, 7, 10, 14], // 1 b3 5 b7 9
  m11: [0, 7, 10, 14, 15, 17], // 1 5 b7 9 b3 11
  m7b5: [0, 3, 6, 10], // 1 b3 b5 b7
  dim7: [0, 3, 6, 9], // 1 b3 b5 bb7
  "7": [0, 7, 10, 16], // 1 5 b7 3
  "9": [0, 4, 10, 14, 19], // 1 3 b7 9 5
  "13": [0, 10, 16, 21, 26], // 1 b7 3 13 9
  "7b9": [0, 4, 10, 13, 19], // 1 3 b7 b9 5
  "7#9": [0, 4, 10, 15, 19], // 1 3 b7 #9 5
  "9sus4": [0, 7, 10, 14, 17], // 1 5 b7 9 4
};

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
  const bassOffset = rootOffset >= 7 ? rootOffset - 12 : rootOffset;
  const raw = base.map((interval) => bassOffset + interval);
  const maxOff = Math.max(...raw);
  const c3Offsets = maxOff > 25 ? raw.map((o) => o - 12) : raw;

  return {
    rootOffset,
    quality,
    roman,
    vibe,
    c3Offsets,
    preferAccidental,
  };
}

const MODE_PACKS: Record<StudioScaleMode, Record<VoicingStylePackId, ModePackTemplate>> = {
  major: {
    jazz: {
      diatonic: [
        tpl(0, "maj7", "I", "Warm Tonic", undefined, [0, 7, 11, 16]),
        tpl(2, "m9", "ii", "Jazz ii", undefined, [2, 5, 9, 12, 16]),
        tpl(4, "m7", "iii", "Cool iii"),
        tpl(5, "maj7#11", "IV", "Lydian IV", undefined, [5, 9, 12, 16, 23]),
        tpl(7, "13", "V", "Dominant V", undefined, [-5, 5, 11, 16, 21]),
        tpl(9, "m11", "vi", "Lush Minor", undefined, [-3, 4, 7, 12, 14]),
        tpl(11, "m7b5", "viiø7", "Half-Dim vii"),
      ],
      color: [
        tpl(1, "dim7", "#i°7", "Passing Dim", "sharp", [1, 4, 7, 10]),
        tpl(10, "9sus4", "bVII", "Soul Backdoor", "flat", [-2, 5, 8, 12, 15]),
        tpl(4, "7#9", "V/vi", "Altered V", undefined, [-8, 2, 8, 11, 19]),
        tpl(1, "9", "bII", "Tritone Sub", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "maj9", "I", "Velvet Tonic", undefined, [0, 4, 7, 11, 14]),
        tpl(2, "m11", "ii", "Floating ii", undefined, [2, 9, 12, 16, 17, 19]),
        tpl(4, "m9", "iii", "Dreamy iii", undefined, [4, 7, 11, 14, 18]),
        tpl(5, "maj9", "IV", "Warm IV", undefined, [5, 9, 12, 16, 19]),
        tpl(7, "9sus4", "V", "Suspended V", undefined, [-5, 5, 9, 12, 14]),
        tpl(9, "m9", "vi", "Deep vi", undefined, [-3, 0, 4, 7, 11]),
        tpl(11, "m7b5", "viiø7", "Tension vii"),
      ],
      color: [
        tpl(5, "m9", "iv", "Borrowed iv", undefined, [5, 8, 12, 15, 19]),
        tpl(8, "maj9", "bVI", "Chromatic bVI", "flat", [-4, 0, 3, 7, 10]),
        tpl(10, "9sus4", "bVII", "Soul Backdoor", "flat", [-2, 5, 8, 12, 15]),
        tpl(4, "7#9", "V/vi", "Neo-Soul Pull", undefined, [-8, 2, 8, 11, 19]),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "", "I", "Home Tonic", undefined, [0, 7, 12, 16]),
        tpl(2, "m7", "ii", "Pre-Dominant", undefined, [2, 9, 12, 17]),
        tpl(4, "m7", "iii", "Mediant", undefined, [4, 11, 14, 19]),
        tpl(5, "maj7", "IV", "Subdominant", undefined, [5, 9, 12, 16]),
        tpl(7, "", "V", "Dominant", undefined, [-5, 2, 7, 11]),
        tpl(9, "m", "vi", "Relative Minor", undefined, [-3, 4, 9, 12]),
        tpl(11, "m7b5", "viiø7", "Leading vii"),
      ],
      color: [
        tpl(5, "m", "iv", "Bittersweet iv", undefined, [5, 8, 12, 17]),
        tpl(10, "", "bVII", "Anthem bVII", "flat"),
        tpl(0, "add9", "I(add9)", "Bright Tonic", undefined, [0, 7, 14, 16]),
        tpl(4, "7", "V/vi", "Lift to vi"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "6/9", "I", "Gospel Home", undefined, [0, 4, 9, 14, 19]),
        tpl(2, "m9", "ii", "Warm ii", undefined, [2, 5, 9, 12, 16]),
        tpl(4, "m9", "iii", "Smooth iii"),
        tpl(5, "maj9", "IV", "Gospel IV"),
        tpl(7, "13", "V", "Gospel V", undefined, [-5, 5, 11, 16, 21]),
        tpl(9, "m11", "vi", "Soulful vi"),
        tpl(11, "m7b5", "viiø7", "Half-Dim vii", undefined, [-1, 2, 5, 9]),
      ],
      color: [
        tpl(1, "dim7", "#i°7", "Climb to ii", "sharp", [1, 4, 7, 10]),
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp", [6, 9, 12, 15]),
        tpl(9, "7b9", "V/ii", "Turnaround VI", undefined, [-3, 1, 7, 10, 16]),
        tpl(4, "7b9", "V/vi", "Dominant III", undefined, [-8, 2, 5, 8, 11]),
      ],
    },
  },

  minor: {
    jazz: {
      diatonic: [
        tpl(0, "m9", "i", "Minor Home"),
        tpl(2, "m7b5", "iiø7", "Minor ii"),
        tpl(3, "maj7", "bIII", "Relative Major", "flat"),
        tpl(5, "m9", "iv", "Subdominant iv"),
        tpl(7, "m7", "v", "Modal Minor v"),
        tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
        tpl(10, "9", "bVII", "Backdoor bVII", "flat"),
      ],
      color: [
        tpl(7, "7b9", "V", "Harmonic Pull"),
        tpl(11, "dim7", "vii°7", "Leading Dim"),
        tpl(5, "13", "IV", "Dorian Lift"),
        tpl(1, "9", "bII", "Tritone Sub", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "m11", "i", "Velvet Minor"),
        tpl(2, "m7b5", "iiø7", "Soul Tension"),
        tpl(3, "maj9", "bIII", "Lush bIII", "flat"),
        tpl(5, "m9", "iv", "Smooth iv"),
        tpl(7, "m9", "v", "Moody v"),
        tpl(8, "maj9", "bVI", "Dreamy bVI", "flat"),
        tpl(10, "9sus4", "bVII", "Floating bVII", "flat"),
      ],
      color: [
        tpl(7, "7#9", "V", "Altered Pull"),
        tpl(0, "m6", "i6", "Soulful 6"),
        tpl(5, "13", "IV", "Dorian Color"),
        tpl(1, "maj9", "bII", "Phrygian bII", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "m", "i", "Minor Home"),
        tpl(2, "m7b5", "iiø7", "Half-Dim ii"),
        tpl(3, "", "bIII", "Relative Major", "flat"),
        tpl(5, "m7", "iv", "Emotional iv"),
        tpl(7, "m", "v", "Soft v"),
        tpl(8, "", "bVI", "Anthem bVI", "flat"),
        tpl(10, "", "bVII", "Lift bVII", "flat"),
      ],
      color: [
        tpl(7, "7", "V", "Cadence V"),
        tpl(0, "m9", "i9", "Modern Tonic"),
        tpl(5, "", "IV", "Bright IV"),
        tpl(11, "dim7", "vii°7", "Drama vii°7"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "m9", "i", "Gospel Minor"),
        tpl(2, "m7b5", "iiø7", "Pre-Dominant"),
        tpl(3, "maj9", "bIII", "Bright bIII", "flat"),
        tpl(5, "m11", "iv", "Deep iv"),
        tpl(7, "m9", "v", "Minor v"),
        tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
        tpl(10, "13", "bVII", "Gospel bVII", "flat"),
      ],
      color: [
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
        tpl(7, "7b9", "V", "Turnaround V"),
        tpl(11, "dim7", "vii°7", "Passing vii°7"),
        tpl(7, "7#9", "V#9", "Shout Cadence"),
      ],
    },
  },

  dorian: {
    jazz: {
      diatonic: [
        tpl(0, "m9", "i", "Dorian Home"),
        tpl(2, "m7", "ii", "Dorian ii"),
        tpl(3, "maj7", "bIII", "Bright bIII", "flat"),
        tpl(5, "13", "IV", "Signature IV"),
        tpl(7, "m9", "v", "Cool v"),
        tpl(9, "m7b5", "viø7", "Dorian viø7"),
        tpl(10, "maj7", "bVII", "Modal bVII", "flat"),
      ],
      color: [
        tpl(0, "m6", "i6", "So-What Tonic"),
        tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
        tpl(7, "7b9", "V", "Harmonic Pull"),
        tpl(1, "9", "bII", "Tritone Sub", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "m11", "i", "Floating Dorian"),
        tpl(2, "m9", "ii", "Stepwise ii"),
        tpl(3, "maj9", "bIII", "Velvet bIII", "flat"),
        tpl(5, "13", "IV", "Soulful IV"),
        tpl(7, "m9", "v", "Warm v"),
        tpl(9, "m7b5", "viø7", "Color viø7"),
        tpl(10, "maj9", "bVII", "Lush bVII", "flat"),
      ],
      color: [
        tpl(5, "9sus4", "IVsus", "Suspended IV"),
        tpl(0, "m6", "i6", "Natural-6 Tonic"),
        tpl(7, "7#9", "V", "Altered Pull"),
        tpl(8, "maj9", "bVI", "Borrowed bVI", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "m7", "i", "Dorian Groove"),
        tpl(2, "m7", "ii", "Passing ii"),
        tpl(3, "", "bIII", "Open bIII", "flat"),
        tpl(5, "", "IV", "Bright Dorian IV"),
        tpl(7, "m7", "v", "Chill v"),
        tpl(9, "m7b5", "viø7", "Pivot viø7"),
        tpl(10, "", "bVII", "Modal bVII", "flat"),
      ],
      color: [
        tpl(5, "9", "IV9", "Funky IV"),
        tpl(0, "m9", "i9", "Modern Tonic"),
        tpl(7, "7", "V", "Turnaround V"),
        tpl(0, "sus4", "isus4", "Open Lift"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "m9", "i", "Dorian Home"),
        tpl(2, "m9", "ii", "Warm ii"),
        tpl(3, "maj9", "bIII", "Lifted bIII", "flat"),
        tpl(5, "13", "IV", "Gospel Dorian IV"),
        tpl(7, "m9", "v", "Minor v"),
        tpl(9, "m7b5", "viø7", "Half-Dim vi"),
        tpl(10, "maj7", "bVII", "Resolve bVII", "flat"),
      ],
      color: [
        tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
        tpl(7, "7b9", "V", "Turnaround V"),
        tpl(0, "m6", "i6", "Gospel Minor 6"),
        tpl(10, "9sus4", "bVIIsus", "Vamp bVII", "flat"),
      ],
    },
  },

  phrygian: {
    jazz: {
      diatonic: [
        tpl(0, "m7", "i", "Phrygian Home"),
        tpl(1, "maj7", "bII", "Signature bII", "flat"),
        tpl(3, "9", "bIII", "Warm bIII", "flat"),
        tpl(5, "m9", "iv", "Dark iv"),
        tpl(7, "m7b5", "vø7", "Tense vø7"),
        tpl(8, "maj7", "bVI", "Lush bVI", "flat"),
        tpl(10, "m7", "bvii", "Modal bvii", "flat"),
      ],
      color: [
        tpl(1, "maj7#11", "bII#11", "Neapolitan Lift", "flat"),
        tpl(7, "7b9", "V", "Spanish Cadence"),
        tpl(0, "7b9", "I7b9", "Phrygian Dom"),
        tpl(4, "dim7", "#iii°7", "Passing Dim"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "m7", "i", "Dark Tonic"),
        tpl(1, "maj9", "bII", "Velvet bII", "flat"),
        tpl(3, "9sus4", "bIII", "Soul bIII", "flat"),
        tpl(5, "m11", "iv", "Deep iv"),
        tpl(7, "m7b5", "vø7", "Moody vø7"),
        tpl(8, "maj9", "bVI", "Dreamy bVI", "flat"),
        tpl(10, "m7", "bvii", "Smooth bvii", "flat"),
      ],
      color: [
        tpl(1, "maj7#11", "bII#11", "Floating bII", "flat"),
        tpl(1, "6/9", "bII6/9", "Warm Resolve", "flat"),
        tpl(0, "7b9", "I7b9", "Phrygian Dom"),
        tpl(7, "7#9", "V", "Altered Pull"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "m", "i", "Phrygian Home"),
        tpl(1, "", "bII", "Signature bII", "flat"),
        tpl(3, "", "bIII", "Bright bIII", "flat"),
        tpl(5, "m", "iv", "Subdominant iv"),
        tpl(7, "m7b5", "vø7", "Tense vø7"),
        tpl(8, "", "bVI", "Dramatic bVI", "flat"),
        tpl(10, "m", "bvii", "Modal bvii", "flat"),
      ],
      color: [
        tpl(1, "maj7", "bIImaj7", "Cinematic bII", "flat"),
        tpl(0, "sus4", "isus4", "Tense Lift"),
        tpl(0, "", "I", "Picardy Major"),
        tpl(7, "7", "V", "Cadence V"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "m7", "i", "Phrygian Home"),
        tpl(1, "maj9", "bII", "Neapolitan bII", "flat"),
        tpl(3, "13", "bIII", "Lifted bIII", "flat"),
        tpl(5, "m11", "iv", "Deep iv"),
        tpl(7, "m7b5", "vø7", "Half-Dim v"),
        tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
        tpl(10, "m7", "bvii", "Passing bvii", "flat"),
      ],
      color: [
        tpl(7, "7b9", "V", "Cadence Pull"),
        tpl(1, "6/9", "bII6/9", "Gospel bII", "flat"),
        tpl(0, "7b9", "I7b9", "Phrygian Dom"),
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
      ],
    },
  },

  lydian: {
    jazz: {
      diatonic: [
        tpl(0, "maj7#11", "I", "Lydian Home"),
        tpl(2, "13", "II", "Bright Major II"),
        tpl(4, "m9", "iii", "Dreamy iii"),
        tpl(6, "m7b5", "#ivø7", "Lydian #ivø7", "sharp"),
        tpl(7, "maj7", "V", "Luminous V"),
        tpl(9, "m9", "vi", "Warm vi"),
        tpl(11, "m7", "vii", "Color vii"),
      ],
      color: [
        tpl(0, "6/9", "I6/9", "Floating Home"),
        tpl(5, "maj7", "IV", "Borrowed IV"),
        tpl(4, "7#9", "V/vi", "Altered III"),
        tpl(10, "maj7", "bVII", "Modal Shift", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "maj7#11", "I", "Shimmering Home"),
        tpl(2, "9", "II", "Lifted II"),
        tpl(4, "m11", "iii", "Cloudy iii"),
        tpl(6, "m7b5", "#ivø7", "Tension #iv", "sharp"),
        tpl(7, "maj9", "V", "Velvet V"),
        tpl(9, "m9", "vi", "Deep vi"),
        tpl(11, "m9", "vii", "Airy vii"),
      ],
      color: [
        tpl(0, "maj9", "I9", "Warm Home"),
        tpl(2, "9sus4", "IIsus", "Floating II"),
        tpl(5, "m9", "iv", "Dark Borrowed iv"),
        tpl(8, "maj9", "bVI", "Chromatic bVI", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "maj7", "I", "Dreamy Home"),
        tpl(2, "", "II", "Cinematic II"),
        tpl(4, "m7", "iii", "Mediant iii"),
        tpl(6, "m7b5", "#ivø7", "Lydian #iv", "sharp"),
        tpl(7, "", "V", "Open V"),
        tpl(9, "m7", "vi", "Relative vi"),
        tpl(11, "m", "vii", "Soft vii"),
      ],
      color: [
        tpl(0, "add9", "I(add9)", "Sparkling Tonic"),
        tpl(2, "9", "II9", "Soaring II"),
        tpl(0, "maj7#11", "I#11", "Signature #4"),
        tpl(5, "", "IV", "Grounded IV"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "6/9", "I", "Gospel Home"),
        tpl(2, "13", "II", "Bright II"),
        tpl(4, "m9", "iii", "Warm iii"),
        tpl(6, "m7b5", "#ivø7", "Pivot #iv", "sharp"),
        tpl(7, "maj9", "V", "Lifted V"),
        tpl(9, "m11", "vi", "Deep vi"),
        tpl(11, "m7", "vii", "Passing vii"),
      ],
      color: [
        tpl(0, "maj7#11", "I#11", "Lydian Glow"),
        tpl(4, "7b9", "V/vi", "Turnaround III"),
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
        tpl(7, "13", "V13", "Gospel V"),
      ],
    },
  },

  mixolydian: {
    jazz: {
      diatonic: [
        tpl(0, "13", "I", "Mixolydian Home"),
        tpl(2, "m9", "ii", "Smooth ii"),
        tpl(4, "m7b5", "iiiø7", "Modal iiiø7"),
        tpl(5, "maj7", "IV", "Warm IV"),
        tpl(7, "m9", "v", "Minor v"),
        tpl(9, "m7", "vi", "Relative vi"),
        tpl(10, "maj7", "bVII", "Signature bVII", "flat"),
      ],
      color: [
        tpl(0, "9sus4", "Isus", "Floating Tonic"),
        tpl(5, "9", "IV9", "Bluesy IV"),
        tpl(7, "13", "V", "Strong V"),
        tpl(1, "dim7", "#i°7", "Passing Dim", "sharp"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "9", "I", "Warm Dom I"),
        tpl(2, "m11", "ii", "Floating ii"),
        tpl(4, "m7b5", "iiiø7", "Color iiiø7"),
        tpl(5, "maj9", "IV", "Lush IV"),
        tpl(7, "m9", "v", "Smooth v"),
        tpl(9, "m9", "vi", "Deep vi"),
        tpl(10, "maj9", "bVII", "Backdoor bVII", "flat"),
      ],
      color: [
        tpl(0, "9sus4", "Isus", "Soul Tonic"),
        tpl(10, "6/9", "bVII6/9", "Velvet bVII", "flat"),
        tpl(5, "m9", "iv", "Borrowed iv"),
        tpl(8, "maj9", "bVI", "Chromatic bVI", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "", "I", "Bright Home"),
        tpl(2, "m7", "ii", "Pre-Dominant"),
        tpl(4, "m7b5", "iiiø7", "Modal iii"),
        tpl(5, "", "IV", "Subdominant"),
        tpl(7, "m7", "v", "Modal v"),
        tpl(9, "m", "vi", "Relative vi"),
        tpl(10, "", "bVII", "Anthem bVII", "flat"),
      ],
      color: [
        tpl(0, "7", "I7", "Bluesy Tonic"),
        tpl(0, "sus4", "Isus4", "Open Lift"),
        tpl(5, "m", "iv", "Bittersweet iv"),
        tpl(7, "", "V", "Major V"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "13", "I", "Gospel Dom I"),
        tpl(2, "m9", "ii", "Warm ii"),
        tpl(4, "m7b5", "iiiø7", "Half-Dim iii"),
        tpl(5, "6/9", "IV", "Gospel IV"),
        tpl(7, "m9", "v", "Modal v"),
        tpl(9, "m11", "vi", "Soulful vi"),
        tpl(10, "9", "bVII", "Soul bVII", "flat"),
      ],
      color: [
        tpl(1, "dim7", "#i°7", "Climb to ii", "sharp"),
        tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
        tpl(0, "9sus4", "Isus", "Vamp Tonic"),
        tpl(7, "13", "V13", "Turnaround V"),
      ],
    },
  },

  locrian: {
    jazz: {
      diatonic: [
        tpl(0, "m7b5", "iø7", "Locrian Home"),
        tpl(1, "maj7", "bII", "Grounding bII", "flat"),
        tpl(3, "m9", "biii", "Cool biii", "flat"),
        tpl(5, "m7", "iv", "Dark iv"),
        tpl(6, "maj7#11", "bV", "Bright bV", "flat"),
        tpl(8, "13", "bVI", "Dominant bVI", "flat"),
        tpl(10, "m9", "bvii", "Modal bvii", "flat"),
      ],
      color: [
        tpl(0, "dim7", "i°7", "Dim Tonic"),
        tpl(1, "6/9", "bII6/9", "Warm bII", "flat"),
        tpl(7, "7b9", "V", "Tension Pull"),
        tpl(8, "9sus4", "bVIsus", "Floating bVI", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "m7b5", "iø7", "Moody Locrian"),
        tpl(1, "maj9", "bII", "Velvet bII", "flat"),
        tpl(3, "m11", "biii", "Floating biii", "flat"),
        tpl(5, "m7", "iv", "Deep iv"),
        tpl(6, "maj7#11", "bV", "Dreamy bV", "flat"),
        tpl(8, "9sus4", "bVI", "Soul bVI", "flat"),
        tpl(10, "m9", "bvii", "Warm bvii", "flat"),
      ],
      color: [
        tpl(6, "maj9", "bV9", "Shimmer bV", "flat"),
        tpl(0, "dim7", "i°7", "Dim Color"),
        tpl(1, "6/9", "bII6/9", "Soft Resolve", "flat"),
        tpl(8, "13", "bVI13", "Lifted bVI", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "m7b5", "iø7", "Locrian Tonic"),
        tpl(1, "", "bII", "Lift bII", "flat"),
        tpl(3, "m", "biii", "Minor biii", "flat"),
        tpl(5, "m", "iv", "Dark iv"),
        tpl(6, "", "bV", "Bright bV", "flat"),
        tpl(8, "", "bVI", "Anthem bVI", "flat"),
        tpl(10, "m", "bvii", "Passing bvii", "flat"),
      ],
      color: [
        tpl(1, "maj7", "bIImaj7", "Lush bII", "flat"),
        tpl(0, "dim7", "i°7", "Tense Dim"),
        tpl(6, "maj7", "bVmaj7", "Open bV", "flat"),
        tpl(8, "7", "bVI7", "Pulling bVI", "flat"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "m7b5", "iø7", "Half-Dim Home"),
        tpl(1, "6/9", "bII", "Warm bII", "flat"),
        tpl(3, "m9", "biii", "Smooth biii", "flat"),
        tpl(5, "m7", "iv", "Deep iv"),
        tpl(6, "maj7#11", "bV", "Lifted bV", "flat"),
        tpl(8, "13", "bVI", "Gospel bVI", "flat"),
        tpl(10, "m9", "bvii", "Resolve bvii", "flat"),
      ],
      color: [
        tpl(0, "dim7", "i°7", "Dim Tension"),
        tpl(1, "maj9", "bII9", "Gospel bII", "flat"),
        tpl(7, "7b9", "V", "Cadence Pull"),
        tpl(8, "9sus4", "bVIsus", "Vamp bVI", "flat"),
      ],
    },
  },

  "harmonic minor": {
    jazz: {
      diatonic: [
        tpl(0, "m6", "i", "Harmonic Tonic"),
        tpl(2, "m7b5", "iiø7", "Minor ii"),
        tpl(3, "aug", "bIII+", "Dramatic Aug", "flat"),
        tpl(5, "m9", "iv", "Dark iv"),
        tpl(7, "7b9", "V", "Signature V7b9"),
        tpl(8, "maj7", "bVI", "Lush bVI", "flat"),
        tpl(11, "dim7", "vii°7", "Leading Dim7"),
      ],
      color: [
        tpl(0, "m9", "i9", "Brooding Home"),
        tpl(7, "7#9", "V#9", "Altered V"),
        tpl(1, "maj7", "bII", "Neapolitan bII", "flat"),
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "m11", "i", "Velvet Minor"),
        tpl(2, "m7b5", "iiø7", "Tension ii"),
        tpl(3, "aug", "bIII+", "Color Aug", "flat"),
        tpl(5, "m9", "iv", "Deep iv"),
        tpl(7, "7b9", "V", "Dark Pull V"),
        tpl(8, "maj9", "bVI", "Lush bVI", "flat"),
        tpl(11, "dim7", "vii°7", "Chromatic vii°7"),
      ],
      color: [
        tpl(7, "7#9", "V#9", "Altered V"),
        tpl(0, "m6", "i6", "Cinematic Home"),
        tpl(10, "9sus4", "bVII", "Soul bVII", "flat"),
        tpl(1, "maj9", "bII", "Phrygian bII", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "m", "i", "Dramatic Home"),
        tpl(2, "m7b5", "iiø7", "Half-Dim ii"),
        tpl(3, "aug", "bIII+", "Tense Aug", "flat"),
        tpl(5, "m", "iv", "Subdominant iv"),
        tpl(7, "", "V", "Strong Major V"),
        tpl(8, "", "bVI", "Epic bVI", "flat"),
        tpl(11, "dim7", "vii°7", "Suspense vii°7"),
      ],
      color: [
        tpl(7, "7", "V7", "Pulling V7"),
        tpl(0, "m7", "i7", "Smooth Tonic"),
        tpl(3, "", "bIII", "Natural bIII", "flat"),
        tpl(10, "", "bVII", "Anthem bVII", "flat"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "m9", "i", "Minor Home"),
        tpl(2, "m7b5", "iiø7", "Gospel iiø7"),
        tpl(3, "aug", "bIII+", "Passing Aug", "flat"),
        tpl(5, "m11", "iv", "Soulful iv"),
        tpl(7, "7b9", "V", "Harmonic V"),
        tpl(8, "maj7", "bVI", "Warm bVI", "flat"),
        tpl(11, "dim7", "vii°7", "Passing vii°7"),
      ],
      color: [
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
        tpl(7, "7#9", "V#9", "Shout Cadence"),
        tpl(0, "m6", "i6", "Gospel Minor 6"),
        tpl(10, "13", "bVII", "Backdoor bVII", "flat"),
      ],
    },
  },

  "minor pentatonic": {
    jazz: {
      diatonic: [
        tpl(0, "m11", "i", "Pentatonic Home"),
        tpl(3, "maj7", "bIII", "Warm bIII", "flat"),
        tpl(5, "m9", "iv", "Smooth iv"),
        tpl(7, "m7", "v", "Cool v"),
        tpl(10, "9", "bVII", "Groovy bVII", "flat"),
      ],
      color: [
        tpl(0, "m6", "i6", "Jazz Minor 6"),
        tpl(5, "13", "IV", "Dorian Lift"),
        tpl(7, "7#9", "V", "Turnaround V"),
        tpl(1, "9", "bII", "Tritone Sub", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "m11", "i", "Neo-Soul Home"),
        tpl(3, "maj9", "bIII", "Velvet bIII", "flat"),
        tpl(5, "m9", "iv", "Warm iv"),
        tpl(7, "m9", "v", "Deep v"),
        tpl(10, "maj9", "bVII", "Lush bVII", "flat"),
      ],
      color: [
        tpl(10, "9sus4", "bVIIsus", "Floating bVII", "flat"),
        tpl(0, "m9", "i9", "Smooth Tonic"),
        tpl(5, "13", "IV", "Dorian Color"),
        tpl(7, "7#9", "V", "Altered Pull"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "m", "i", "Minor Home"),
        tpl(3, "", "bIII", "Bright bIII", "flat"),
        tpl(5, "m", "iv", "Subdominant iv"),
        tpl(7, "m", "v", "Minor v"),
        tpl(10, "", "bVII", "Rock bVII", "flat"),
      ],
      color: [
        tpl(0, "m7", "i7", "Open Tonic"),
        tpl(5, "m7", "iv7", "Smooth iv"),
        tpl(3, "add9", "bIII(9)", "Shimmer bIII", "flat"),
        tpl(7, "7", "V7", "Cadence V"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "m9", "i", "Gospel Home"),
        tpl(3, "6/9", "bIII", "Rich bIII", "flat"),
        tpl(5, "m11", "iv", "Deep iv"),
        tpl(7, "m9", "v", "Soulful v"),
        tpl(10, "13", "bVII", "Gospel bVII", "flat"),
      ],
      color: [
        tpl(6, "dim7", "#iv°7", "Climb to v", "sharp"),
        tpl(7, "7b9", "V", "Turnaround V"),
        tpl(0, "m11", "i11", "Lush Resolve"),
        tpl(5, "13", "IV", "Dorian Shout"),
      ],
    },
  },

  blues: {
    jazz: {
      diatonic: [
        tpl(0, "13", "I", "Jazz Blues I"),
        tpl(3, "maj7", "bIII", "Blue bIII", "flat"),
        tpl(5, "9", "IV", "Blues IV"),
        tpl(6, "dim7", "#iv°7", "Blue Note #iv°7", "sharp"),
        tpl(7, "13", "V", "Jazz Blues V"),
        tpl(10, "9", "bVII", "Backdoor bVII", "flat"),
      ],
      color: [
        tpl(2, "m9", "ii", "Blues ii"),
        tpl(9, "m7", "vi", "vi–ii–V Start"),
        tpl(7, "7#9", "V#9", "Gritty Turnaround"),
        tpl(1, "9", "bII", "Tritone Sub", "flat"),
      ],
    },
    "neo-soul": {
      diatonic: [
        tpl(0, "9", "I", "Soul Blues I"),
        tpl(3, "maj9", "bIII", "Blues bIII", "flat"),
        tpl(5, "13", "IV", "Warm IV"),
        tpl(6, "dim7", "#iv°7", "Walk to V", "sharp"),
        tpl(7, "9sus4", "Vsus", "Floating V"),
        tpl(10, "9", "bVII", "Soul bVII", "flat"),
      ],
      color: [
        tpl(0, "m11", "i", "Minor Blues i"),
        tpl(2, "m11", "ii", "Smooth ii"),
        tpl(7, "7#9", "V#9", "Altered Pull"),
        tpl(8, "maj9", "bVI", "Neo-Soul bVI", "flat"),
      ],
    },
    pop: {
      diatonic: [
        tpl(0, "7", "I7", "Classic Blues I"),
        tpl(3, "", "bIII", "Rock bIII", "flat"),
        tpl(5, "7", "IV7", "Classic Blues IV"),
        tpl(6, "dim7", "#iv°7", "Passing #iv°7", "sharp"),
        tpl(7, "7", "V7", "Classic Blues V"),
        tpl(10, "", "bVII", "Rock bVII", "flat"),
      ],
      color: [
        tpl(0, "m7", "i7", "Minor Blues i"),
        tpl(5, "9", "IV9", "Funky IV"),
        tpl(0, "9", "I9", "Groovy Tonic"),
        tpl(7, "7#9", "V#9", "Hendrix Pull"),
      ],
    },
    gospel: {
      diatonic: [
        tpl(0, "13", "I", "Gospel Blues I"),
        tpl(3, "6/9", "bIII", "Blue bIII", "flat"),
        tpl(5, "9", "IV", "Shout IV"),
        tpl(6, "dim7", "#iv°7", "Climb to V", "sharp"),
        tpl(7, "13", "V", "Gospel V"),
        tpl(10, "9", "bVII", "Backdoor bVII", "flat"),
      ],
      color: [
        tpl(2, "m9", "ii", "Warm ii"),
        tpl(9, "7b9", "V/ii", "Turnaround VI"),
        tpl(1, "dim7", "#i°7", "Climb to ii", "sharp"),
        tpl(7, "7#9", "V#9", "Blues Cadence"),
      ],
    },
  },
};

export function getScaleModeMeta(scaleMode: StudioScaleMode): StudioScaleModeMeta {
  return (
    STUDIO_SCALE_MODES.find((m) => m.id === scaleMode) ?? STUDIO_SCALE_MODES[0]
  );
}

function materializeTemplates(
  templates: PresetTemplate[],
  category: VoicingPresetCategory,
  keyName: string,
  packId: VoicingStylePackId,
  scaleMode: StudioScaleMode
): VoicingPreset[] {
  const keyPc = KEY_TO_PC[keyName] ?? 0;
  // Transpose within [-5, +6] semitones around C3 so high keys (G, A, Bb, B) stay warm & centered
  const semitoneShift = keyPc <= 6 ? keyPc : keyPc - 12;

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
      id: `${scaleMode}-${packId}-${category}-${keyName}-${idx}-${symbol}`,
      label: symbol,
      symbol,
      roman: t.roman,
      vibe: t.vibe,
      category,
      midis,
    };
  });
}

/**
 * Returns the two-part Instant Voicing Palette for a key, style pack, and scale/mode:
 * - `diatonic`: strictly ordered scale-degree chords (1→7 for 7-note modes)
 * - `color`: genre-signature borrowed, passing, and secondary-dominant chords
 */
export function getVoicingPaletteForKey(
  keyName: string,
  packId: VoicingStylePackId = "jazz",
  scaleMode: StudioScaleMode = "major"
): VoicingPalette {
  const modePacks = MODE_PACKS[scaleMode] ?? MODE_PACKS.major;
  const pack = modePacks[packId] ?? modePacks.jazz;
  return {
    diatonic: materializeTemplates(
      pack.diatonic,
      "diatonic",
      keyName,
      packId,
      scaleMode
    ),
    color: materializeTemplates(
      pack.color,
      "color",
      keyName,
      packId,
      scaleMode
    ),
  };
}

/**
 * Flat list of all presets (`[...diatonic, ...color]`) for a key, style pack, and scale/mode.
 */
export function getVoicingPresetsForKey(
  keyName: string,
  packId: VoicingStylePackId = "jazz",
  scaleMode: StudioScaleMode = "major"
): VoicingPreset[] {
  const palette = getVoicingPaletteForKey(keyName, packId, scaleMode);
  return [...palette.diatonic, ...palette.color];
}
