export type VoicingStylePackId = "jazz" | "neo-soul" | "pop" | "gospel";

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
  /** Roman numeral / harmonic function in the current key */
  roman: string;
  /** Short evocative feel label */
  vibe: string;
  /** Voicing offsets in semitones relative to tonic C3 (MIDI 48) */
  c3Offsets: number[];
  /** Optional override for accidental spelling (e.g. passing #i° uses sharp even in C, bVII uses flat) */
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

// Keys that conventionally prefer flats vs sharps
const FLAT_KEYS = new Set(["F", "Bb", "Eb", "Ab", "Db", "Gb"]);

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

function spellPitchClass(
  pc: number,
  keyName: string,
  preferAccidental?: "sharp" | "flat"
): string {
  const norm = ((pc % 12) + 12) % 12;
  if (preferAccidental === "sharp") return SHARP_NAMES[norm];
  if (preferAccidental === "flat") return FLAT_NAMES[norm];
  return FLAT_KEYS.has(keyName) ? FLAT_NAMES[norm] : SHARP_NAMES[norm];
}

const PACK_TEMPLATES: Record<VoicingStylePackId, PresetTemplate[]> = {
  jazz: [
    {
      rootOffset: 0,
      quality: "maj7",
      roman: "I",
      vibe: "Warm Tonic",
      c3Offsets: [0, 7, 11, 16], // C3 G3 B3 E4
    },
    {
      rootOffset: 2,
      quality: "m9",
      roman: "ii",
      vibe: "Jazz ii",
      c3Offsets: [2, 5, 9, 12, 16], // D3 F3 A3 C4 E4
    },
    {
      rootOffset: 7,
      quality: "13",
      roman: "V",
      vibe: "Dominant V",
      c3Offsets: [-5, 5, 11, 16, 21], // G2 F3 B3 E4 A4
    },
    {
      rootOffset: 9,
      quality: "m11",
      roman: "vi",
      vibe: "Lush Minor",
      c3Offsets: [-3, 4, 7, 12, 14], // A2 E3 G3 C4 D4
    },
    {
      rootOffset: 1,
      quality: "dim7",
      roman: "#i°7",
      vibe: "Passing Dim",
      c3Offsets: [1, 4, 7, 10], // C#3 E3 G3 Bb3
      preferAccidental: "sharp",
    },
    {
      rootOffset: 5,
      quality: "maj7#11",
      roman: "IV",
      vibe: "Lydian IV",
      c3Offsets: [5, 9, 12, 16, 23], // F3 A3 C4 E4 B4
    },
    {
      rootOffset: 10,
      quality: "9sus4",
      roman: "bVII",
      vibe: "Soul / Backdoor",
      c3Offsets: [-2, 5, 8, 12, 15], // Bb2 F3 Ab3 C4 Eb4
      preferAccidental: "flat",
    },
    {
      rootOffset: 4,
      quality: "7#9",
      roman: "V/vi",
      vibe: "Altered V",
      c3Offsets: [-8, 2, 8, 12, 19], // E2 D3 G#3 C4 G4 -> wait C4 is b13, use B3(11) or G3(7)+G#3(8)!
    },
  ],
  "neo-soul": [
    {
      rootOffset: 0,
      quality: "maj9",
      roman: "I",
      vibe: "Velvet Tonic",
      c3Offsets: [0, 4, 7, 11, 14], // C3 E3 G3 B3 D4
    },
    {
      rootOffset: 2,
      quality: "m11",
      roman: "ii",
      vibe: "Floating ii",
      c3Offsets: [2, 9, 12, 16, 17, 19], // D3 A3 C4 E4 F4 G4
    },
    {
      rootOffset: 4,
      quality: "m9",
      roman: "iii",
      vibe: "Dreamy iii",
      c3Offsets: [4, 7, 11, 14, 18], // E3 G3 B3 D4 F#4
    },
    {
      rootOffset: 5,
      quality: "maj9",
      roman: "IV",
      vibe: "Warm IV",
      c3Offsets: [5, 9, 12, 16, 19], // F3 A3 C4 E4 G4
    },
    {
      rootOffset: 7,
      quality: "9sus4",
      roman: "V",
      vibe: "Suspended V",
      c3Offsets: [-5, 5, 9, 12, 14], // G2 F3 A3 C4 D4
    },
    {
      rootOffset: 9,
      quality: "m9",
      roman: "vi",
      vibe: "Deep vi",
      c3Offsets: [-3, 0, 4, 7, 11], // A2 C3 E3 G3 B3
    },
    {
      rootOffset: 5,
      quality: "m9",
      roman: "iv",
      vibe: "Borrowed iv",
      c3Offsets: [5, 8, 12, 15, 19], // F3 Ab3 C4 Eb4 G4
    },
    {
      rootOffset: 8,
      quality: "maj9",
      roman: "bVI",
      vibe: "Chromatic bVI",
      c3Offsets: [-4, 0, 3, 7, 10], // Ab2 C3 Eb3 G3 Bb3
      preferAccidental: "flat",
    },
  ],
  pop: [
    {
      rootOffset: 0,
      quality: "",
      roman: "I",
      vibe: "Home Tonic",
      c3Offsets: [0, 7, 12, 16], // C3 G3 C4 E4
    },
    {
      rootOffset: 2,
      quality: "m7",
      roman: "ii",
      vibe: "Pre-Dominant",
      c3Offsets: [2, 9, 12, 17], // D3 A3 C4 F4
    },
    {
      rootOffset: 4,
      quality: "m7",
      roman: "iii",
      vibe: "Mediant",
      c3Offsets: [4, 11, 14, 19], // E3 B3 D4 G4
    },
    {
      rootOffset: 5,
      quality: "maj7",
      roman: "IV",
      vibe: "Subdominant",
      c3Offsets: [5, 9, 12, 16], // F3 A3 C4 E4
    },
    {
      rootOffset: 7,
      quality: "",
      roman: "V",
      vibe: "Dominant",
      c3Offsets: [-5, 2, 7, 11], // G2 D3 G3 B3
    },
    {
      rootOffset: 9,
      quality: "m",
      roman: "vi",
      vibe: "Relative Minor",
      c3Offsets: [-3, 4, 9, 12], // A2 E3 A3 C4
    },
    {
      rootOffset: 5,
      quality: "m",
      roman: "iv",
      vibe: "Bittersweet iv",
      c3Offsets: [5, 8, 12, 17], // F3 Ab3 C4 F4
    },
    {
      rootOffset: 0,
      quality: "add9",
      roman: "I(add9)",
      vibe: "Bright Tonic",
      c3Offsets: [0, 7, 14, 16], // C3 G3 D4 E4
    },
  ],
  gospel: [
    {
      rootOffset: 0,
      quality: "6/9",
      roman: "I",
      vibe: "Gospel Home",
      c3Offsets: [0, 4, 9, 14, 19], // C3 E3 A3 D4 G4
    },
    {
      rootOffset: 1,
      quality: "dim7",
      roman: "#i°7",
      vibe: "Climb to ii",
      c3Offsets: [1, 4, 7, 10], // C#3 E3 G3 Bb3
      preferAccidental: "sharp",
    },
    {
      rootOffset: 2,
      quality: "m9",
      roman: "ii",
      vibe: "Warm ii",
      c3Offsets: [2, 5, 9, 12, 16], // D3 F3 A3 C4 E4
    },
    {
      rootOffset: 6,
      quality: "dim7",
      roman: "#iv°7",
      vibe: "Climb to V",
      c3Offsets: [6, 9, 12, 15], // F#3 A3 C4 Eb4
      preferAccidental: "sharp",
    },
    {
      rootOffset: 7,
      quality: "13",
      roman: "V",
      vibe: "Gospel V",
      c3Offsets: [-5, 5, 11, 16, 21], // G2 F3 B3 E4 A4
    },
    {
      rootOffset: 9,
      quality: "7b9",
      roman: "V/ii",
      vibe: "Turnaround VI",
      c3Offsets: [-3, 1, 7, 10, 16], // A2 C#3 G3 Bb3 E4
    },
    {
      rootOffset: 11,
      quality: "m7b5",
      roman: "viiø7",
      vibe: "Half-Dim vii",
      c3Offsets: [-1, 2, 5, 9], // B2 D3 F3 A3
    },
    {
      rootOffset: 4,
      quality: "7b9",
      roman: "V/vi",
      vibe: "Dominant III",
      c3Offsets: [-8, 2, 5, 8, 11], // E2 D3 F3 G#3 B3
    },
  ],
};

// Keep E7#9 authentic (E2 D3 G#3 B3 G4)
PACK_TEMPLATES.jazz[7].c3Offsets = [-8, 2, 8, 11, 19];

/**
 * Generates key-transposed voicing presets for a given key & style pack,
 * keeping every voicing in a warm, comfortable middle register (around C3–F5).
 */
export function getVoicingPresetsForKey(
  keyName: string,
  packId: VoicingStylePackId = "jazz"
): VoicingPreset[] {
  const keyPc = KEY_TO_PC[keyName] ?? 0;
  // Transpose within [-5, +6] semitones around C3 so high keys (G, A, Bb, B) stay warm & centered
  const semitoneShift = keyPc <= 6 ? keyPc : keyPc - 12;
  const templates = PACK_TEMPLATES[packId] ?? PACK_TEMPLATES.jazz;

  return templates.map((tpl, idx) => {
    const chordRootPc = (keyPc + tpl.rootOffset) % 12;
    const rootName = spellPitchClass(chordRootPc, keyName, tpl.preferAccidental);
    const symbol = `${rootName}${tpl.quality}`;
    const midis = tpl.c3Offsets.map((offset) => 48 + offset + semitoneShift);

    return {
      id: `${packId}-${keyName}-${idx}-${symbol}`,
      label: symbol,
      symbol,
      roman: tpl.roman,
      vibe: tpl.vibe,
      midis,
    };
  });
}
