import { audioEngine } from "../../engines/audio/webAudioEngine";
import {
  evaluateChordMatch,
  formatMidiNoteName,
  formatPitchClassName,
  midiToPitchClass,
  normalizePitchClass,
  type MatchEvaluation,
  type TargetTone,
} from "./challengeMatcher";

export type EarMode = "intervals" | "chords" | "inversions" | "progressions";
export type EarInstrument = "piano" | "guitar";
export type IntervalPlaybackStyle = "ascending" | "descending" | "harmonic";
export type IntervalDifficulty = "basic" | "chromatic";
export type ChordPlaybackStyle = "blocked" | "arpeggiated";
export type InversionPool = "triads" | "sevenths" | "mixed";

export type EarCategoryKey =
  | "ear-intervals"
  | "ear-chords"
  | "ear-inversions"
  | "ear-progressions";

export interface EarOption {
  id: string;
  label: string;
  shortLabel?: string;
  sublabel?: string;
}

export interface ProgressionChordAudio {
  symbol: string;
  roman: string;
  midis: number[];
}

export interface EarQuestion {
  id: string;
  mode: EarMode;
  category: EarCategoryKey;
  prompt: string;
  subtitle: string;
  referenceRootMidi: number;
  referenceRootName: string;
  correctOptionId: string;
  correctLabel: string;
  options: EarOption[];
  explanation: string;
  supportsMidiAnswer: boolean;
  /** Intervals payload */
  intervalNotes?: [number, number];
  intervalSemitones?: number;
  intervalStyle?: IntervalPlaybackStyle;
  /** Chords & inversions payload */
  chordMidis?: number[];
  chordSymbol?: string;
  chordStyle?: ChordPlaybackStyle;
  inversionBaseQuality?: "major" | "minor" | "maj7" | "dom7" | "min7";
  targetTones?: TargetTone[];
  requiredBassPitchClass?: number | null;
  bassLabel?: string | null;
  /** Progressions payload */
  progressionKeyRoot?: string;
  progressionKeyMidi?: number;
  tonicMidis?: number[];
  progressionChords?: ProgressionChordAudio[];
}

export interface EarAnswerResult {
  correct: boolean;
  guessedOptionId: string;
  guessedLabel: string;
  correctOptionId: string;
  correctLabel: string;
  explanation: string;
}

export interface IntervalSpec {
  id: string;
  label: string;
  shortLabel: string;
  semitones: number;
  basic: boolean;
  songHint: string;
}

export const INTERVAL_SPECS: IntervalSpec[] = [
  { id: "m2", label: "Minor 2nd", shortLabel: "m2", semitones: 1, basic: false, songHint: "Jaws theme (1 semitone)" },
  { id: "M2", label: "Major 2nd", shortLabel: "M2", semitones: 2, basic: true, songHint: "Happy Birthday opening (2 semitones)" },
  { id: "m3", label: "Minor 3rd", shortLabel: "m3", semitones: 3, basic: true, songHint: "Greensleeves / warm minor color (3 semitones)" },
  { id: "M3", label: "Major 3rd", shortLabel: "M3", semitones: 4, basic: true, songHint: "When the Saints Go Marching In (4 semitones)" },
  { id: "P4", label: "Perfect 4th", shortLabel: "P4", semitones: 5, basic: true, songHint: "Here Comes the Bride (5 semitones)" },
  { id: "TT", label: "Tritone", shortLabel: "TT", semitones: 6, basic: false, songHint: "The Simpsons / Maria (6 semitones)" },
  { id: "P5", label: "Perfect 5th", shortLabel: "P5", semitones: 7, basic: true, songHint: "Star Wars / Twinkle Twinkle (7 semitones)" },
  { id: "m6", label: "Minor 6th", shortLabel: "m6", semitones: 8, basic: false, songHint: "The Entertainer leap (8 semitones)" },
  { id: "M6", label: "Major 6th", shortLabel: "M6", semitones: 9, basic: true, songHint: "My Bonnie Lies Over the Ocean (9 semitones)" },
  { id: "m7", label: "Minor 7th", shortLabel: "m7", semitones: 10, basic: false, songHint: "Somewhere (West Side Story) (10 semitones)" },
  { id: "M7", label: "Major 7th", shortLabel: "M7", semitones: 11, basic: false, songHint: "Take On Me leap (11 semitones)" },
  { id: "P8", label: "Octave", shortLabel: "P8", semitones: 12, basic: true, songHint: "Somewhere Over the Rainbow (12 semitones)" },
];

export interface EarChordSpec {
  id: string;
  label: string;
  shortLabel: string;
  suffix: string;
  semitones: number[];
  optionalFifth?: boolean;
  hint: string;
}

export const EAR_CHORD_SPECS: EarChordSpec[] = [
  { id: "major", label: "Major", shortLabel: "Maj", suffix: "", semitones: [0, 4, 7], hint: "Bright, settled major 3rd + perfect 5th." },
  { id: "minor", label: "Minor", shortLabel: "Min", suffix: "m", semitones: [0, 3, 7], hint: "Warm, reflective minor 3rd + perfect 5th." },
  { id: "diminished", label: "Diminished", shortLabel: "Dim", suffix: "dim", semitones: [0, 3, 6], hint: "Compact, tense stacked minor 3rds with b5." },
  { id: "augmented", label: "Augmented", shortLabel: "Aug", suffix: "aug", semitones: [0, 4, 8], hint: "Dreamy, floating stacked major 3rds with #5." },
  { id: "maj7", label: "Major 7th", shortLabel: "Maj7", suffix: "maj7", semitones: [0, 4, 7, 11], hint: "Lush major triad topped with a shimmering major 7th." },
  { id: "min7", label: "Minor 7th", shortLabel: "Min7", suffix: "m7", semitones: [0, 3, 7, 10], hint: "Smooth jazz minor triad with a relaxed minor 7th." },
  { id: "dom7", label: "Dominant 7th", shortLabel: "Dom7", suffix: "7", semitones: [0, 4, 7, 10], hint: "Major 3rd + b7 tritone pull wanting to resolve." },
  { id: "m7b5", label: "Half-Diminished", shortLabel: "m7b5", suffix: "m7b5", semitones: [0, 3, 6, 10], hint: "Diminished triad with a minor 7th (jazz minor ii)." },
  { id: "dim7", label: "Diminished 7th", shortLabel: "Dim7", suffix: "dim7", semitones: [0, 3, 6, 9], hint: "Symmetrical minor-3rd stack with tense pull." },
  { id: "maj9", label: "Major 9th", shortLabel: "Maj9", suffix: "maj9", semitones: [0, 4, 7, 11, 14], optionalFifth: true, hint: "Open major 7th color crowned with a bright 9th." },
  { id: "min9", label: "Minor 9th", shortLabel: "Min9", suffix: "m9", semitones: [0, 3, 7, 10, 14], optionalFifth: true, hint: "Velvety minor 7th enriched with a 9th." },
];

export interface EarInversionOptionSpec {
  id: string;
  label: string;
  shortLabel: string;
  inversionIndex: number;
  hint: string;
}

export const INVERSION_OPTIONS: EarInversionOptionSpec[] = [
  { id: "root", label: "Root Position", shortLabel: "Root", inversionIndex: 0, hint: "Root sits firmly in the bass." },
  { id: "1st", label: "1st Inversion", shortLabel: "1st Inv", inversionIndex: 1, hint: "3rd sits in the bass for a lighter, singing lift." },
  { id: "2nd", label: "2nd Inversion", shortLabel: "2nd Inv", inversionIndex: 2, hint: "5th sits in the bass with an open 4th on the bottom." },
  { id: "3rd", label: "3rd Inversion", shortLabel: "3rd Inv", inversionIndex: 3, hint: "7th sits in the bass, creating a close 2nd rub above it." },
];

export interface FunctionalProgressionSpec {
  id: string;
  label: string;
  sublabel: string;
  isMinorKey?: boolean;
  /** Each chord defined by semitone offset from key root + chord intervals */
  steps: {
    roman: string;
    rootOffset: number;
    suffix: string;
    intervals: number[];
  }[];
  hint: string;
}

export const FUNCTIONAL_PROGRESSIONS: FunctionalProgressionSpec[] = [
  {
    id: "I-V-vi-IV",
    label: "I–V–vi–IV",
    sublabel: "Pop Anthem",
    steps: [
      { roman: "I", rootOffset: 0, suffix: "", intervals: [0, 4, 7] },
      { roman: "V", rootOffset: 7, suffix: "", intervals: [0, 4, 7] },
      { roman: "vi", rootOffset: 9, suffix: "m", intervals: [0, 3, 7] },
      { roman: "IV", rootOffset: 5, suffix: "", intervals: [0, 4, 7] },
    ],
    hint: "Starts on bright I, climbs to V, dips to minor vi, and settles on IV.",
  },
  {
    id: "ii-V-I-vi",
    label: "ii–V–I–vi",
    sublabel: "Jazz Turnaround",
    steps: [
      { roman: "ii7", rootOffset: 2, suffix: "m7", intervals: [0, 3, 7, 10] },
      { roman: "V7", rootOffset: 7, suffix: "7", intervals: [0, 4, 7, 10] },
      { roman: "Imaj7", rootOffset: 0, suffix: "maj7", intervals: [0, 4, 7, 11] },
      { roman: "vi7", rootOffset: 9, suffix: "m7", intervals: [0, 3, 7, 10] },
    ],
    hint: "Opens off-tonic on minor ii7, resolves V7 → Imaj7, then pivots to vi7.",
  },
  {
    id: "I-IV-V-I",
    label: "I–IV–V–I",
    sublabel: "Classic Cadence",
    steps: [
      { roman: "I", rootOffset: 0, suffix: "", intervals: [0, 4, 7] },
      { roman: "IV", rootOffset: 5, suffix: "", intervals: [0, 4, 7] },
      { roman: "V", rootOffset: 7, suffix: "", intervals: [0, 4, 7] },
      { roman: "I", rootOffset: 0, suffix: "", intervals: [0, 4, 7] },
    ],
    hint: "All major chords: home (I) → subdominant lift (IV) → tension (V) → home (I).",
  },
  {
    id: "I-vi-IV-V",
    label: "I–vi–IV–V",
    sublabel: "50s Doo-Wop",
    steps: [
      { roman: "I", rootOffset: 0, suffix: "", intervals: [0, 4, 7] },
      { roman: "vi", rootOffset: 9, suffix: "m", intervals: [0, 3, 7] },
      { roman: "IV", rootOffset: 5, suffix: "", intervals: [0, 4, 7] },
      { roman: "V", rootOffset: 7, suffix: "", intervals: [0, 4, 7] },
    ],
    hint: "Classic heart-and-soul drop from I down to relative minor vi, then IV → V.",
  },
  {
    id: "i-VI-III-VII",
    label: "i–VI–III–VII",
    sublabel: "Epic Minor",
    isMinorKey: true,
    steps: [
      { roman: "i", rootOffset: 0, suffix: "m", intervals: [0, 3, 7] },
      { roman: "VI", rootOffset: 8, suffix: "", intervals: [0, 4, 7] },
      { roman: "III", rootOffset: 3, suffix: "", intervals: [0, 4, 7] },
      { roman: "VII", rootOffset: 10, suffix: "", intervals: [0, 4, 7] },
    ],
    hint: "Opens in minor (i), then lifts through three heroic major chords (bVI → bIII → bVII).",
  },
  {
    id: "I-vi-ii-V",
    label: "I–vi–ii–V",
    sublabel: "Rhythm Changes",
    steps: [
      { roman: "Imaj7", rootOffset: 0, suffix: "maj7", intervals: [0, 4, 7, 11] },
      { roman: "vi7", rootOffset: 9, suffix: "m7", intervals: [0, 3, 7, 10] },
      { roman: "ii7", rootOffset: 2, suffix: "m7", intervals: [0, 3, 7, 10] },
      { roman: "V7", rootOffset: 7, suffix: "7", intervals: [0, 4, 7, 10] },
    ],
    hint: "Starts on I, moves through two minor chords in a row (vi7 → ii7), and lands on V7.",
  },
  {
    id: "I-#Idim7-ii-V",
    label: "I–#Idim7–ii–V",
    sublabel: "Passing Dim7",
    steps: [
      { roman: "Imaj7", rootOffset: 0, suffix: "maj7", intervals: [0, 4, 7, 11] },
      { roman: "#I°7", rootOffset: 1, suffix: "dim7", intervals: [0, 3, 6, 9] },
      { roman: "ii7", rootOffset: 2, suffix: "m7", intervals: [0, 3, 7, 10] },
      { roman: "V7", rootOffset: 7, suffix: "7", intervals: [0, 4, 7, 10] },
    ],
    hint: "Listen for the chromatic rising bass (1 → #1 → 2) with a shimmering dim7 bridge.",
  },
];

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function pickRandom<T>(items: T[], exclude?: T): T {
  if (items.length <= 1) return items[0];
  const filtered = exclude !== undefined ? items.filter((x) => x !== exclude) : items;
  const pool = filtered.length > 0 ? filtered : items;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function buildIntervalMidisForOption(
  rootMidi: number,
  optionId: string,
  style: IntervalPlaybackStyle
): [number, number] {
  const spec = INTERVAL_SPECS.find((s) => s.id === optionId) ?? INTERVAL_SPECS[4];
  if (style === "descending") {
    return [rootMidi + spec.semitones, rootMidi];
  }
  return [rootMidi, rootMidi + spec.semitones];
}

export function buildChordMidisForOption(
  rootMidi: number,
  optionId: string
): number[] {
  const spec = EAR_CHORD_SPECS.find((c) => c.id === optionId) ?? EAR_CHORD_SPECS[0];
  return spec.semitones.map((s) => rootMidi + s);
}

const INVERSION_BASE_INTERVALS: Record<
  "major" | "minor" | "maj7" | "dom7" | "min7",
  { label: string; suffix: string; intervals: number[] }
> = {
  major: { label: "Major Triad", suffix: "", intervals: [0, 4, 7] },
  minor: { label: "Minor Triad", suffix: "m", intervals: [0, 3, 7] },
  maj7: { label: "Major 7th", suffix: "maj7", intervals: [0, 4, 7, 11] },
  dom7: { label: "Dominant 7th", suffix: "7", intervals: [0, 4, 7, 10] },
  min7: { label: "Minor 7th", suffix: "m7", intervals: [0, 3, 7, 10] },
};

export function buildInversionMidisForOption(
  rootMidi: number,
  baseQuality: "major" | "minor" | "maj7" | "dom7" | "min7",
  optionId: string
): number[] {
  const base = INVERSION_BASE_INTERVALS[baseQuality];
  const invSpec = INVERSION_OPTIONS.find((o) => o.id === optionId) ?? INVERSION_OPTIONS[0];
  const idx = Math.min(invSpec.inversionIndex, base.intervals.length - 1);

  const rotated = [
    ...base.intervals.slice(idx),
    ...base.intervals.slice(0, idx).map((iv) => iv + 12),
  ];
  // Keep inversion centered comfortably around middle register
  const shift = rotated[0] >= 7 ? -12 : 0;
  return rotated.map((iv) => rootMidi + iv + shift);
}

export function buildProgressionAudioForOption(
  keyRootMidi: number,
  optionId: string
): { tonicMidis: number[]; chords: ProgressionChordAudio[] } {
  const spec =
    FUNCTIONAL_PROGRESSIONS.find((p) => p.id === optionId) ??
    FUNCTIONAL_PROGRESSIONS[0];

  const tonicIntervals = spec.isMinorKey ? [0, 3, 7] : [0, 4, 7];
  const tonicMidis = [keyRootMidi - 12, ...tonicIntervals.map((iv) => keyRootMidi + iv)];

  const chords: ProgressionChordAudio[] = spec.steps.map((step) => {
    // Keep bass in comfortable range around C3-B3 (48-59)
    let bass = keyRootMidi - 12 + step.rootOffset;
    if (bass > 60) bass -= 12;
    if (bass < 43) bass += 12;

    // Keep upper voicing compact near C4-C5 (57-74) for smooth voice-leading sound
    const upperMidis = step.intervals.map((iv) => {
      let note = keyRootMidi + step.rootOffset + iv;
      while (note > 74) note -= 12;
      while (note < 56) note += 12;
      return note;
    });

    const combined = [...new Set([bass, ...upperMidis])].sort((a, b) => a - b);
    const chordRootName = formatPitchClassName(
      normalizePitchClass(keyRootMidi + step.rootOffset),
      [5, 10, 3, 8].includes(midiToPitchClass(keyRootMidi))
    );

    return {
      symbol: `${chordRootName}${step.suffix}`,
      roman: step.roman,
      midis: combined,
    };
  });

  return { tonicMidis, chords };
}

export function generateEarIntervalQuestion(
  difficulty: IntervalDifficulty = "basic",
  style: IntervalPlaybackStyle = "ascending",
  previousId?: string
): EarQuestion {
  const pool =
    difficulty === "basic"
      ? INTERVAL_SPECS.filter((s) => s.basic)
      : INTERVAL_SPECS;

  const chosen = pickRandom(
    pool,
    pool.find((s) => s.id === previousId)
  );

  // Choose comfortable root between C4 (60) and G4 (67) so both ascending/descending sound clear
  const rootMidi = 57 + Math.floor(Math.random() * 11); // A3..G4
  const intervalNotes = buildIntervalMidisForOption(rootMidi, chosen.id, style);
  const rootName = formatMidiNoteName(intervalNotes[0]);
  const secondName = formatMidiNoteName(intervalNotes[1]);

  const targetTones: TargetTone[] = [
    {
      midi: intervalNotes[0],
      pitchClass: midiToPitchClass(intervalNotes[0]),
      label: formatPitchClassName(midiToPitchClass(intervalNotes[0])),
      role: "Root",
    },
    {
      midi: intervalNotes[1],
      pitchClass: midiToPitchClass(intervalNotes[1]),
      label: formatPitchClassName(midiToPitchClass(intervalNotes[1])),
      role: chosen.shortLabel,
    },
  ];

  return {
    id: uid("ear-int"),
    mode: "intervals",
    category: "ear-intervals",
    prompt: `Identify this ${style} interval`,
    subtitle: `${difficulty === "basic" ? "Basic Diatonic" : "Full Chromatic"} • ${style[0].toUpperCase() + style.slice(1)}`,
    referenceRootMidi: intervalNotes[0],
    referenceRootName: rootName,
    correctOptionId: chosen.id,
    correctLabel: `${chosen.label} (${chosen.shortLabel})`,
    options: pool.map((s) => ({
      id: s.id,
      label: s.label,
      shortLabel: s.shortLabel,
      sublabel: `${s.semitones} st`,
    })),
    explanation: `${rootName} → ${secondName} is a ${chosen.label} (${chosen.shortLabel}). ${chosen.songHint}.`,
    supportsMidiAnswer: true,
    intervalNotes,
    intervalSemitones: chosen.semitones,
    intervalStyle: style,
    targetTones,
  };
}

export function generateEarChordQuestion(
  style: ChordPlaybackStyle = "blocked",
  previousId?: string
): EarQuestion {
  const chosen = pickRandom(
    EAR_CHORD_SPECS,
    EAR_CHORD_SPECS.find((c) => c.id === previousId)
  );
  // Root between C3 (48) and F4 (65) -> choose C4-G4 (55..65) so 9ths stay sweet
  const rootMidi = 55 + Math.floor(Math.random() * 10); // G3..E4
  const chordMidis = buildChordMidisForOption(rootMidi, chosen.id);
  const rootPcName = formatPitchClassName(midiToPitchClass(rootMidi));
  const chordSymbol = `${rootPcName}${chosen.suffix}`;

  const targetTones: TargetTone[] = chosen.semitones.map((semi, idx) => ({
    midi: rootMidi + semi,
    pitchClass: normalizePitchClass(rootMidi + semi),
    label: formatPitchClassName(normalizePitchClass(rootMidi + semi)),
    role: idx === 0 ? "Root" : semi === 7 ? "5th" : undefined,
    optional: Boolean(chosen.optionalFifth && semi === 7),
  }));

  return {
    id: uid("ear-chord"),
    mode: "chords",
    category: "ear-chords",
    prompt: "Identify the chord quality by ear",
    subtitle: `${style === "blocked" ? "Blocked Voicing" : "Arpeggiated"} • 11 Qualities`,
    referenceRootMidi: rootMidi,
    referenceRootName: formatMidiNoteName(rootMidi),
    correctOptionId: chosen.id,
    correctLabel: chosen.label,
    options: EAR_CHORD_SPECS.map((c) => ({
      id: c.id,
      label: c.label,
      shortLabel: c.shortLabel,
    })),
    explanation: `${chordSymbol} (${chosen.label}): ${chosen.hint}`,
    supportsMidiAnswer: true,
    chordMidis,
    chordSymbol,
    chordStyle: style,
    targetTones,
  };
}

export function generateEarInversionQuestion(
  poolType: InversionPool = "mixed",
  previousId?: string
): EarQuestion {
  const baseQualities: ("major" | "minor" | "maj7" | "dom7" | "min7")[] =
    poolType === "triads"
      ? ["major", "minor"]
      : poolType === "sevenths"
        ? ["maj7", "dom7", "min7"]
        : ["major", "minor", "maj7", "dom7", "min7"];

  const baseQuality = pickRandom(baseQualities);
  const isSeventh = baseQuality === "maj7" || baseQuality === "dom7" || baseQuality === "min7";
  const availableOptions = isSeventh
    ? INVERSION_OPTIONS
    : INVERSION_OPTIONS.slice(0, 3);

  const chosen = pickRandom(
    availableOptions,
    availableOptions.find((o) => o.id === previousId)
  );

  const rootMidi = 57 + Math.floor(Math.random() * 8); // A3..E4
  const chordMidis = buildInversionMidisForOption(rootMidi, baseQuality, chosen.id);
  const baseSpec = INVERSION_BASE_INTERVALS[baseQuality];
  const rootPcName = formatPitchClassName(midiToPitchClass(rootMidi));
  const bassMidi = chordMidis[0];
  const bassPc = midiToPitchClass(bassMidi);
  const bassName = formatPitchClassName(bassPc);
  const chordSymbol =
    chosen.inversionIndex === 0
      ? `${rootPcName}${baseSpec.suffix}`
      : `${rootPcName}${baseSpec.suffix}/${bassName}`;

  const targetTones: TargetTone[] = chordMidis.map((midi, idx) => ({
    midi,
    pitchClass: midiToPitchClass(midi),
    label: formatPitchClassName(midiToPitchClass(midi)),
    role: idx === 0 ? "Bass" : undefined,
  }));

  return {
    id: uid("ear-inv"),
    mode: "inversions",
    category: "ear-inversions",
    prompt: `Identify the inversion of this ${baseSpec.label}`,
    subtitle: `${baseSpec.label} • Listen closely to the lowest bass tone`,
    referenceRootMidi: rootMidi,
    referenceRootName: formatMidiNoteName(rootMidi),
    correctOptionId: chosen.id,
    correctLabel: chosen.label,
    options: availableOptions.map((o) => ({
      id: o.id,
      label: o.label,
      shortLabel: o.shortLabel,
    })),
    explanation: `${chordSymbol} is in ${chosen.label} (${bassName} in the bass). ${chosen.hint}`,
    supportsMidiAnswer: true,
    chordMidis,
    chordSymbol,
    chordStyle: "blocked",
    inversionBaseQuality: baseQuality,
    targetTones,
    requiredBassPitchClass: bassPc,
    bassLabel: bassName,
  };
}

const PROGRESSION_KEYS = [
  { root: "C", midi: 60 },
  { root: "F", midi: 65 },
  { root: "G", midi: 67 },
  { root: "D", midi: 62 },
  { root: "Bb", midi: 58 },
  { root: "Eb", midi: 63 },
];

export function generateEarProgressionQuestion(
  previousId?: string
): EarQuestion {
  const chosen = pickRandom(
    FUNCTIONAL_PROGRESSIONS,
    FUNCTIONAL_PROGRESSIONS.find((p) => p.id === previousId)
  );
  const key = pickRandom(PROGRESSION_KEYS);
  const { tonicMidis, chords } = buildProgressionAudioForOption(key.midi, chosen.id);

  return {
    id: uid("ear-prog"),
    mode: "progressions",
    category: "ear-progressions",
    prompt: "Hear the tonic chord, then identify the 4-chord progression",
    subtitle: `Reference Tonic: ${key.root} ${chosen.isMinorKey ? "Minor" : "Major"}`,
    referenceRootMidi: key.midi,
    referenceRootName: `${key.root} ${chosen.isMinorKey ? "m" : "Maj"}`,
    correctOptionId: chosen.id,
    correctLabel: chosen.label,
    options: FUNCTIONAL_PROGRESSIONS.map((p) => ({
      id: p.id,
      label: p.label,
      sublabel: p.sublabel,
    })),
    explanation: `${chosen.label} (${chosen.sublabel}) in ${key.root}: ${chords
      .map((c) => c.symbol)
      .join(" → ")}. ${chosen.hint}`,
    supportsMidiAnswer: false,
    progressionKeyRoot: key.root,
    progressionKeyMidi: key.midi,
    tonicMidis,
    progressionChords: chords,
  };
}

export function generateEarQuestion(
  mode: EarMode,
  opts?: {
    intervalDifficulty?: IntervalDifficulty;
    intervalStyle?: IntervalPlaybackStyle;
    chordStyle?: ChordPlaybackStyle;
    inversionPool?: InversionPool;
    previousId?: string;
  }
): EarQuestion {
  switch (mode) {
    case "intervals":
      return generateEarIntervalQuestion(
        opts?.intervalDifficulty ?? "basic",
        opts?.intervalStyle ?? "ascending",
        opts?.previousId
      );
    case "chords":
      return generateEarChordQuestion(
        opts?.chordStyle ?? "blocked",
        opts?.previousId
      );
    case "inversions":
      return generateEarInversionQuestion(
        opts?.inversionPool ?? "mixed",
        opts?.previousId
      );
    case "progressions":
      return generateEarProgressionQuestion(opts?.previousId);
  }
}

export function validateEarChoice(
  question: EarQuestion,
  selectedOptionId: string
): EarAnswerResult {
  const correct = selectedOptionId === question.correctOptionId;
  const guessedOpt = question.options.find((o) => o.id === selectedOptionId);
  const guessedLabel = guessedOpt?.shortLabel ?? guessedOpt?.label ?? selectedOptionId;

  return {
    correct,
    guessedOptionId: selectedOptionId,
    guessedLabel,
    correctOptionId: question.correctOptionId,
    correctLabel: question.correctLabel,
    explanation: correct
      ? `Correct! ${question.explanation}`
      : `You guessed ${guessedLabel}, it was ${question.correctLabel} — hear the difference! ${question.explanation}`,
  };
}

/**
 * Validates live MIDI/virtual keyboard playback for Ear Training questions
 * (Intervals, Chord Qualities, and Chord Inversions).
 */
export function evaluateEarMidiAnswer(
  question: EarQuestion,
  activeMidiNumbers: number[]
): MatchEvaluation | null {
  if (!question.supportsMidiAnswer || !question.targetTones) return null;

  if (question.mode === "intervals" && question.intervalNotes) {
    // Allow octave-flexible match of the two interval pitch classes,
    // or if Octave (P8), require two distinct MIDI keys 12 semitones apart on that pitch class!
    const sorted = [...new Set(activeMidiNumbers.filter(Number.isFinite))].sort(
      (a, b) => a - b
    );
    if (question.intervalSemitones === 12) {
      const rootPc = midiToPitchClass(question.intervalNotes[0]);
      const matchingRoots = sorted.filter((m) => midiToPitchClass(m) === rootPc);
      const hasOutside = sorted.some((m) => midiToPitchClass(m) !== rootPc);
      const hasOctaveSpan =
        matchingRoots.length >= 2 &&
        matchingRoots[matchingRoots.length - 1] - matchingRoots[0] >= 12;
      const matched = hasOctaveSpan && !hasOutside;

      return {
        matched,
        toneStatuses: question.targetTones.map((tone, idx) => ({
          tone,
          hit: idx === 0 ? matchingRoots.length >= 1 : hasOctaveSpan,
        })),
        hitPitchClasses: matchingRoots.length > 0 ? [rootPc] : [],
        missingPitchClasses: matched ? [] : [rootPc],
        extraPitchClasses: hasOutside
          ? sorted
              .map(midiToPitchClass)
              .filter((pc) => pc !== rootPc)
          : [],
        hitMidis: [],
        missingMidis: [],
        extraMidis: [],
        wrongBassOnly: false,
        wrongOctaveOnly: false,
        feedback: matched
          ? "Played back the exact octave!"
          : sorted.length === 0
            ? null
            : hasOutside
              ? "Play only the two octave notes."
              : "Play the root AND the note one octave higher together.",
      };
    }

    return evaluateChordMatch(activeMidiNumbers, {
      targetTones: question.targetTones,
      strictNoWrongNotes: true,
    });
  }

  return evaluateChordMatch(activeMidiNumbers, {
    targetTones: question.targetTones,
    requiredBassPitchClass: question.requiredBassPitchClass,
    bassLabel: question.bassLabel,
    strictNoWrongNotes: true,
  });
}

/**
 * Plays an EarQuestion (or a comparison option) via audioEngine using Piano or Guitar.
 * Returns a cleanup function that cancels any pending setTimeout steps.
 */
export function playEarAudio(
  question: EarQuestion,
  instrument: EarInstrument,
  overrideOptionId?: string
): () => void {
  const timers: number[] = [];
  const channel = instrument === "guitar" ? "guitar" : "piano";

  void audioEngine.init().then(() => {
    if (question.mode === "intervals" && question.intervalNotes) {
      const style = question.intervalStyle ?? "ascending";
      const notes = overrideOptionId
        ? buildIntervalMidisForOption(
            style === "descending"
              ? Math.min(question.intervalNotes[0], question.intervalNotes[1])
              : question.intervalNotes[0],
            overrideOptionId,
            style
          )
        : question.intervalNotes;

      if (style === "harmonic") {
        audioEngine.playChord(notes, 1.5, 0, channel);
      } else {
        audioEngine.playChord([notes[0]], 0.9, 0, channel);
        const t = window.setTimeout(() => {
          audioEngine.playChord([notes[1]], 1.2, 0, channel);
        }, 560);
        timers.push(t);
      }
      return;
    }

    if (question.mode === "chords") {
      const midis = overrideOptionId
        ? buildChordMidisForOption(question.referenceRootMidi, overrideOptionId)
        : question.chordMidis ?? [];
      const arp = question.chordStyle === "arpeggiated" ? 135 : 18;
      audioEngine.playChord(midis, 1.7, arp, channel);
      return;
    }

    if (question.mode === "inversions") {
      const midis =
        overrideOptionId && question.inversionBaseQuality
          ? buildInversionMidisForOption(
              question.referenceRootMidi,
              question.inversionBaseQuality,
              overrideOptionId
            )
          : question.chordMidis ?? [];
      audioEngine.playChord(midis, 1.8, 32, channel);
      return;
    }

    if (question.mode === "progressions") {
      const payload =
        overrideOptionId && question.progressionKeyMidi
          ? buildProgressionAudioForOption(
              question.progressionKeyMidi,
              overrideOptionId
            )
          : {
              tonicMidis: question.tonicMidis ?? [],
              chords: question.progressionChords ?? [],
            };

      // Step 0: Reference tonic chord
      if (payload.tonicMidis.length > 0) {
        audioEngine.playChord(payload.tonicMidis, 0.9, 16, channel);
      }
      // Steps 1..4: Progression chords after a clear beat
      payload.chords.forEach((chord, idx) => {
        const t = window.setTimeout(() => {
          audioEngine.playChord(chord.midis, 0.92, 18, channel);
        }, 1050 + idx * 820);
        timers.push(t);
      });
    }
  });

  return () => {
    timers.forEach((id) => window.clearTimeout(id));
  };
}

export function playReferenceRoot(
  question: EarQuestion,
  instrument: EarInstrument
): void {
  const channel = instrument === "guitar" ? "guitar" : "piano";
  void audioEngine.init().then(() => {
    if (question.mode === "progressions" && question.tonicMidis) {
      audioEngine.playChord(question.tonicMidis, 1.2, 16, channel);
    } else {
      audioEngine.playChord([question.referenceRootMidi], 1.1, 0, channel);
    }
  });
}
