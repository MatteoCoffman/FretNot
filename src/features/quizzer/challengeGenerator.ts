import { Chord, Note, Scale } from "@tonaljs/tonal";
import type { PendingDrill } from "../../store/useAppStore";
import {
  formatMidiNoteName,
  formatPitchClassName,
  normalizePitchClass,
  noteNameToPitchClass,
  type ProgressionStep,
  type QuizChallenge,
  type StaffClefMode,
  type TargetTone,
} from "./challengeMatcher";

export type ChordTier = "all" | "triads" | "sevenths" | "extensions" | "diminished";
export type SightReadingLevel = "single" | "interval" | "chord";

export interface ScaleDefinition {
  id: string;
  label: string;
  tonalName: string;
  degrees: string[];
  colorNote: string;
}

export const SCALE_DEFINITIONS: ScaleDefinition[] = [
  {
    id: "major",
    label: "Major (Ionian)",
    tonalName: "major",
    degrees: ["1", "2", "3", "4", "5", "6", "7", "8"],
    colorNote: "Bright major 3rd & leading tone 7th",
  },
  {
    id: "natural-minor",
    label: "Natural Minor (Aeolian)",
    tonalName: "minor",
    degrees: ["1", "2", "b3", "4", "5", "b6", "b7", "8"],
    colorNote: "Expressive b3, b6, and b7",
  },
  {
    id: "harmonic-minor",
    label: "Harmonic Minor",
    tonalName: "harmonic minor",
    degrees: ["1", "2", "b3", "4", "5", "b6", "7", "8"],
    colorNote: "Raised natural 7th creates dramatic pull to root",
  },
  {
    id: "dorian",
    label: "Dorian Mode",
    tonalName: "dorian",
    degrees: ["1", "2", "b3", "4", "5", "6", "b7", "8"],
    colorNote: "Minor feel brightened by the natural 6th",
  },
  {
    id: "mixolydian",
    label: "Mixolydian Mode",
    tonalName: "mixolydian",
    degrees: ["1", "2", "3", "4", "5", "6", "b7", "8"],
    colorNote: "Dominant 7th sound with flat 7th",
  },
  {
    id: "blues",
    label: "Minor Blues",
    tonalName: "blues",
    degrees: ["1", "b3", "4", "b5", "5", "b7", "8"],
    colorNote: "Iconic b5 'blue note' tension",
  },
];

const PRACTICE_ROOTS = ["C", "D", "Eb", "E", "F", "G", "Ab", "A", "Bb"];
const EASY_ROOTS = ["C", "D", "F", "G", "A", "Bb", "Eb"];

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function pickRandom<T>(items: T[], exclude?: T): T {
  if (items.length <= 1) return items[0];
  const filtered = exclude !== undefined ? items.filter((i) => i !== exclude) : items;
  const pool = filtered.length > 0 ? filtered : items;
  return pool[Math.floor(Math.random() * pool.length)];
}

function shouldPreferFlats(root: string): boolean {
  return root.includes("b") || root === "F";
}

function intervalLabel(interval: string): string {
  const map: Record<string, string> = {
    "1P": "Root",
    "2m": "b2",
    "2M": "2nd",
    "3m": "b3",
    "3M": "3rd",
    "4P": "4th",
    "4A": "#4",
    "5d": "b5",
    "5P": "5th",
    "5A": "#5",
    "6m": "b6",
    "6M": "6th",
    "7d": "bb7",
    "7m": "b7",
    "7M": "Maj7",
    "9m": "b9",
    "9M": "9th",
    "9A": "#9",
    "11P": "11th",
    "11A": "#11",
    "13m": "b13",
    "13M": "13th",
  };
  return map[interval] ?? interval;
}

/**
 * Builds playable ascending MIDI voicings from pitch-class note names starting near baseOctave.
 */
function buildVoicingMidis(
  noteNames: string[],
  baseOctave = 4,
  bassNoteName?: string | null
): number[] {
  if (noteNames.length === 0) return [];

  const result: number[] = [];
  let cursorMidi: number;

  if (bassNoteName) {
    const bassMidi = Note.midi(`${bassNoteName}${baseOctave - 1}`);
    cursorMidi = bassMidi ?? 48;
    result.push(cursorMidi);
    const bassPc = noteNameToPitchClass(bassNoteName);
    let upperCursor = Math.max(58, cursorMidi + 5);
    for (const rawName of noteNames) {
      const pc = noteNameToPitchClass(rawName);
      if (pc === null) continue;
      if (pc === bassPc && result.length === 1 && noteNames.length > 3) {
        continue;
      }
      let midi = Math.floor(upperCursor / 12) * 12 + pc;
      while (midi < upperCursor) midi += 12;
      if (midi > 81) midi -= 12;
      result.push(midi);
      upperCursor = midi + 1;
    }
    return [...new Set(result)].sort((a, b) => a - b);
  }

  const firstPc = noteNameToPitchClass(noteNames[0]) ?? 0;
  // Keep root comfortably around C4 (60) - B4 (71), or C3-B3 for extended chords
  const startOct = noteNames.length >= 5 ? baseOctave - 1 : baseOctave;
  cursorMidi = (startOct + 1) * 12 + firstPc;
  if (cursorMidi > 69) cursorMidi -= 12;
  if (cursorMidi < 48) cursorMidi += 12;

  result.push(cursorMidi);
  for (let i = 1; i < noteNames.length; i++) {
    const pc = noteNameToPitchClass(noteNames[i]);
    if (pc === null) continue;
    let midi = Math.floor(cursorMidi / 12) * 12 + pc;
    while (midi <= cursorMidi) midi += 12;
    result.push(midi);
    cursorMidi = midi;
  }

  return result;
}

/**
 * Parses a chord symbol (including slash chords like "C/E" or "Dm9" or "G13")
 * into TargetTones, displayMidis, and optional required bass pitch class.
 */
export function parseChordSymbolToStep(
  rawSymbol: string,
  roman?: string
): ProgressionStep {
  const trimmed = rawSymbol.trim();
  const [chordPart, slashBassRaw] = trimmed.split("/");
  const chordInfo = Chord.get(chordPart);

  const notes =
    chordInfo.notes.length > 0
      ? chordInfo.notes
      : Chord.get(`${chordPart.replace(/maj$/i, "M")}`).notes;

  const intervals = chordInfo.intervals ?? [];
  const hasExtension = intervals.some(
    (iv) => iv.startsWith("9") || iv.startsWith("11") || iv.startsWith("13")
  );

  // Fallback to C major if completely unrecognized so UI never crashes
  const safeNotes = notes.length > 0 ? notes : ["C", "E", "G"];
  const safeIntervals =
    notes.length > 0 && intervals.length === notes.length
      ? intervals
      : ["1P", "3M", "5P"];

  const targetTones: TargetTone[] = [];
  const seenPcs = new Set<number>();

  safeNotes.forEach((n, idx) => {
    const pc = noteNameToPitchClass(n);
    if (pc === null || seenPcs.has(pc)) return;
    seenPcs.add(pc);
    const iv = safeIntervals[idx] ?? "";
    // Allow omitting perfect 5th in 9th/11th/13th chords (standard jazz piano practice)
    const isOmitableFifth = hasExtension && iv === "5P";
    targetTones.push({
      pitchClass: pc,
      label: n,
      role: intervalLabel(iv),
      optional: isOmitableFifth,
    });
  });

  let requiredBassPitchClass: number | null = null;
  let bassLabel: string | null = null;
  if (slashBassRaw) {
    const bassPc = noteNameToPitchClass(slashBassRaw.trim());
    if (bassPc !== null) {
      requiredBassPitchClass = bassPc;
      bassLabel = slashBassRaw.trim();
      if (!seenPcs.has(bassPc)) {
        targetTones.unshift({
          pitchClass: bassPc,
          label: bassLabel,
          role: "Bass",
          optional: false,
        });
      }
    }
  }

  const displayMidis = buildVoicingMidis(
    safeNotes,
    4,
    bassLabel
  );

  return {
    symbol: trimmed,
    label: chordInfo.name ? `${trimmed}` : trimmed,
    roman,
    targetTones,
    displayMidis,
    requiredBassPitchClass,
    bassLabel,
  };
}

interface ChordQualitySpec {
  suffix: string;
  name: string;
  tier: Exclude<ChordTier, "all">;
  tip: string;
}

const CHORD_SPECS: ChordQualitySpec[] = [
  // Triads
  { suffix: "", name: "Major Triad", tier: "triads", tip: "Stack a Major 3rd + Minor 3rd (1 – 3 – 5)." },
  { suffix: "m", name: "Minor Triad", tier: "triads", tip: "Stack a Minor 3rd + Major 3rd (1 – b3 – 5)." },
  { suffix: "dim", name: "Diminished Triad", tier: "triads", tip: "Two stacked Minor 3rds (1 – b3 – b5)." },
  { suffix: "aug", name: "Augmented Triad", tier: "triads", tip: "Two stacked Major 3rds (1 – 3 – #5)." },
  { suffix: "sus4", name: "Suspended 4th", tier: "triads", tip: "Replace the 3rd with a Perfect 4th (1 – 4 – 5)." },
  // 7ths
  { suffix: "maj7", name: "Major 7th", tier: "sevenths", tip: "Major triad + Major 7th (1 – 3 – 5 – 7)." },
  { suffix: "7", name: "Dominant 7th", tier: "sevenths", tip: "Major triad + Minor 7th (1 – 3 – 5 – b7)." },
  { suffix: "m7", name: "Minor 7th", tier: "sevenths", tip: "Minor triad + Minor 7th (1 – b3 – 5 – b7)." },
  { suffix: "m7b5", name: "Half-Diminished 7th", tier: "sevenths", tip: "Diminished triad + Minor 7th (1 – b3 – b5 – b7)." },
  // Diminished 7th
  { suffix: "dim7", name: "Fully Diminished 7th", tier: "diminished", tip: "Four stacked Minor 3rds (1 – b3 – b5 – bb7)." },
  // Jazz Extensions
  { suffix: "maj9", name: "Major 9th", tier: "extensions", tip: "Maj7 + 9th. You may omit the 5th for a sleek jazz voicing." },
  { suffix: "m9", name: "Minor 9th", tier: "extensions", tip: "Min7 + 9th. Perfect 5th is optional." },
  { suffix: "9", name: "Dominant 9th", tier: "extensions", tip: "Dom7 + 9th. Try Root + 3rd + b7 + 9th." },
  { suffix: "13", name: "Dominant 13th", tier: "extensions", tip: "Dom7 + 9th + 13th (5th optional). Classic jazz dominant color!" },
];

export function generateChordChallenge(
  tier: ChordTier = "all",
  previousSymbol?: string
): QuizChallenge {
  const pool =
    tier === "all"
      ? CHORD_SPECS
      : CHORD_SPECS.filter((s) => s.tier === tier);

  let symbol = "";
  let spec = pickRandom(pool);
  for (let attempt = 0; attempt < 8; attempt++) {
    spec = pickRandom(pool);
    const root = pickRandom(tier === "triads" ? EASY_ROOTS : PRACTICE_ROOTS);
    symbol = `${root}${spec.suffix}`;
    if (symbol !== previousSymbol) break;
  }

  const parsed = parseChordSymbolToStep(symbol);
  const clef: StaffClefMode =
    parsed.displayMidis.length > 0 && parsed.displayMidis[0] < 57
      ? "grand"
      : "treble";

  return {
    id: uid("chord"),
    mode: "chords",
    category: "chords",
    title: symbol,
    subtitle: spec.name,
    prompt: `Play ${symbol} (${spec.name}) in any octave`,
    hintText: spec.tip,
    symbol,
    targetTones: parsed.targetTones,
    displayMidis: parsed.displayMidis,
    requiredBassPitchClass: null,
    exactPitch: false,
    clef,
  };
}

export function generateInversionChallenge(
  previousSymbol?: string
): QuizChallenge {
  const qualities = [
    { suffix: "", name: "Major", maxInv: 2 },
    { suffix: "m", name: "Minor", maxInv: 2 },
    { suffix: "maj7", name: "Major 7th", maxInv: 3 },
    { suffix: "7", name: "Dominant 7th", maxInv: 3 },
    { suffix: "m7", name: "Minor 7th", maxInv: 3 },
  ];

  let root = pickRandom(EASY_ROOTS);
  let qual = pickRandom(qualities);
  let invIndex = 1;
  let slashSymbol = "";

  for (let tries = 0; tries < 8; tries++) {
    root = pickRandom(EASY_ROOTS);
    qual = pickRandom(qualities);
    invIndex = 1 + Math.floor(Math.random() * qual.maxInv); // 1st, 2nd, or 3rd inversion
    const baseInfo = Chord.get(`${root}${qual.suffix}`);
    const bassNote = baseInfo.notes[invIndex];
    if (!bassNote) continue;
    slashSymbol = `${root}${qual.suffix}/${bassNote}`;
    if (slashSymbol !== previousSymbol) break;
  }

  const baseSymbol = `${root}${qual.suffix}`;
  const baseInfo = Chord.get(baseSymbol);
  const bassNote = baseInfo.notes[invIndex] ?? baseInfo.notes[1] ?? "E";
  const bassPc = noteNameToPitchClass(bassNote) ?? 0;
  const invOrdinal =
    invIndex === 1 ? "1st Inversion" : invIndex === 2 ? "2nd Inversion" : "3rd Inversion";

  const parsed = parseChordSymbolToStep(`${baseSymbol}/${bassNote}`);

  // Build exact inversion voicing starting from bassNote around octave 3-4
  const orderedNotes = [
    ...baseInfo.notes.slice(invIndex),
    ...baseInfo.notes.slice(0, invIndex),
  ];
  const displayMidis = buildVoicingMidis(orderedNotes, 4);

  return {
    id: uid("inv"),
    mode: "inversions",
    category: "inversions",
    title: `${baseSymbol}/${bassNote}`,
    subtitle: `${baseSymbol} — ${invOrdinal}`,
    prompt: `Play ${baseSymbol} in ${invOrdinal} (${bassNote} in the bass)`,
    hintText: `Put ${bassNote} as your lowest sounding key, with the remaining tones of ${baseSymbol} above it.`,
    symbol: `${baseSymbol}/${bassNote}`,
    targetTones: parsed.targetTones,
    displayMidis,
    requiredBassPitchClass: bassPc,
    bassLabel: bassNote,
    exactPitch: false,
    clef: displayMidis[0] < 58 ? "grand" : "treble",
  };
}

export function generateScaleChallenge(
  rootName?: string,
  scaleId?: string
): QuizChallenge {
  const root = rootName ?? pickRandom(EASY_ROOTS);
  const def =
    SCALE_DEFINITIONS.find((s) => s.id === scaleId) ??
    pickRandom(SCALE_DEFINITIONS);

  const scaleInfo = Scale.get(`${root} ${def.tonalName}`);
  const preferFlats = shouldPreferFlats(root);
  const baseNotes =
    scaleInfo.notes.length > 0
      ? scaleInfo.notes
      : ["C", "D", "E", "F", "G", "A", "B"];

  // Start root around C4 (60) or C3-B3 if root is high
  const rootPc = noteNameToPitchClass(root) ?? 0;
  let startMidi = 60 + rootPc;
  if (startMidi > 67) startMidi -= 12;

  const scaleSteps: NonNullable<QuizChallenge["scaleSteps"]> = [];
  let cursor = startMidi;

  baseNotes.forEach((n, idx) => {
    const pc = noteNameToPitchClass(n) ?? 0;
    if (idx > 0) {
      let nextMidi = Math.floor(cursor / 12) * 12 + pc;
      while (nextMidi <= cursor) nextMidi += 12;
      cursor = nextMidi;
    }
    scaleSteps.push({
      midi: cursor,
      pitchClass: pc,
      label: n,
      degree: def.degrees[idx] ?? String(idx + 1),
    });
  });

  // Add octave tonic at the top
  scaleSteps.push({
    midi: startMidi + 12,
    pitchClass: rootPc,
    label: formatPitchClassName(rootPc, preferFlats),
    degree: "8",
  });

  const targetTones: TargetTone[] = scaleSteps.map((s) => ({
    pitchClass: s.pitchClass,
    label: s.label,
    role: s.degree,
    midi: s.midi,
  }));

  return {
    id: uid("scale"),
    mode: "scale",
    category: "scale",
    title: `${root} ${def.label}`,
    subtitle: `${scaleSteps.length}-Note Ascending Scale`,
    prompt: `Play ${root} ${def.label} ascending note-by-note`,
    hintText: def.colorNote,
    symbol: `${root} ${def.label}`,
    targetTones,
    displayMidis: scaleSteps.map((s) => s.midi),
    exactPitch: false,
    clef: startMidi < 57 ? "grand" : "treble",
    scaleSteps,
  };
}

export interface ProgressionPreset {
  id: string;
  title: string;
  subtitle: string;
  keyLabel: string;
  chords: { symbol: string; roman: string }[];
  tip: string;
}

export const PROGRESSION_PRESETS: ProgressionPreset[] = [
  {
    id: "jazz-251-c",
    title: "Jazz ii–V–I–VI Turnaround (C)",
    subtitle: "Essential jazz cadence with smooth guide-tone voice leading",
    keyLabel: "Key of C",
    chords: [
      { symbol: "Dm7", roman: "ii7" },
      { symbol: "G7", roman: "V7" },
      { symbol: "Cmaj7", roman: "Imaj7" },
      { symbol: "A7", roman: "VI7" },
    ],
    tip: "Keep common tones still and move 7ths down by a half-step to the next 3rd.",
  },
  {
    id: "passing-dim-ballad",
    title: "Vintage Ballad Passing Diminished",
    subtitle: "Chromatic dim7 connector from classic 1930s standards",
    keyLabel: "Key of C",
    chords: [
      { symbol: "Cmaj7", roman: "Imaj7" },
      { symbol: "C#dim7", roman: "#i°7" },
      { symbol: "Dm7", roman: "ii7" },
      { symbol: "G13", roman: "V13" },
    ],
    tip: "Walk the bass chromatically C → C# → D, then drop cleanly to G.",
  },
  {
    id: "jazz-251-f",
    title: "Jazz ii–V–I in F Major",
    subtitle: "Lush 9th & 13th extensions in a horn-friendly key",
    keyLabel: "Key of F",
    chords: [
      { symbol: "Gm7", roman: "ii7" },
      { symbol: "C9", roman: "V9" },
      { symbol: "Fmaj9", roman: "Imaj9" },
      { symbol: "D7", roman: "VI7" },
    ],
    tip: "Remember: you can omit the 5th on C9 and Fmaj9 for effortless voicings.",
  },
  {
    id: "pop-1564-g",
    title: "Pop Anthem I–V–vi–IV (G)",
    subtitle: "Smooth inversion-ready progression with singing bassline",
    keyLabel: "Key of G",
    chords: [
      { symbol: "G", roman: "I" },
      { symbol: "D/F#", roman: "V/3" },
      { symbol: "Em7", roman: "vi7" },
      { symbol: "Cadd9", roman: "IVadd9" },
    ],
    tip: "Notice the descending bass on D/F# connecting G down to E!",
  },
  {
    id: "minor-251-c",
    title: "Minor iiø–V7–i Cadence (Cm)",
    subtitle: "Dramatic minor-key resolution with half-diminished ii",
    keyLabel: "Key of Cm",
    chords: [
      { symbol: "Dm7b5", roman: "iiø7" },
      { symbol: "G7", roman: "V7" },
      { symbol: "Cm7", roman: "i7" },
      { symbol: "Fm7", roman: "iv7" },
    ],
    tip: "Highlight the Ab in Dm7b5 resolving to G and F in G7 → Cm7.",
  },
];

export function generateProgressionChallenge(
  presetId?: string,
  previousId?: string
): QuizChallenge {
  const preset =
    PROGRESSION_PRESETS.find((p) => p.id === presetId) ??
    pickRandom(
      PROGRESSION_PRESETS,
      PROGRESSION_PRESETS.find((p) => p.id === previousId)
    );

  const steps = preset.chords.map((c) => parseChordSymbolToStep(c.symbol, c.roman));
  const first = steps[0];

  return {
    id: uid("prog"),
    mode: "progression",
    category: "progression",
    title: preset.title,
    subtitle: preset.subtitle,
    prompt: `Play the 4-chord progression: ${preset.chords.map((c) => c.symbol).join(" → ")}`,
    hintText: preset.tip,
    symbol: first.symbol,
    targetTones: first.targetTones,
    displayMidis: first.displayMidis,
    requiredBassPitchClass: first.requiredBassPitchClass,
    bassLabel: first.bassLabel,
    clef: "grand",
    progressionSteps: steps,
  };
}

/**
 * Converts an AI Coach `PendingDrill` (or Theory Lesson custom drill) into an executable QuizChallenge.
 */
export function createChallengeFromPendingDrill(
  drill: PendingDrill
): QuizChallenge {
  const cleanChords = (drill.chords ?? [])
    .map((c) => c.trim())
    .filter(Boolean);

  if (drill.mode === "scale") {
    const firstToken = cleanChords[0] ?? "C major";
    const parts = firstToken.split(/\s+/);
    const root = parts[0] || "C";
    const scaleKey = parts.slice(1).join(" ").toLowerCase();
    const matchedScale =
      SCALE_DEFINITIONS.find(
        (s) =>
          s.id === scaleKey ||
          s.tonalName.toLowerCase() === scaleKey ||
          s.label.toLowerCase().includes(scaleKey)
      )?.id ?? "dorian";
    const challenge = generateScaleChallenge(root, matchedScale);
    return {
      ...challenge,
      title: drill.title || challenge.title,
      subtitle: drill.description || challenge.subtitle,
      sourceLabel: "AI Coach Drill",
    };
  }

  const chordList = cleanChords.length > 0 ? cleanChords : ["Dm7", "G7", "Cmaj7"];
  const steps = chordList.map((symbol) => parseChordSymbolToStep(symbol));
  const first = steps[0];

  return {
    id: drill.id || uid("coach-drill"),
    mode: "progression",
    category: "progression",
    title: drill.title || "AI Coach Custom Drill",
    subtitle: drill.description || "Targeted progression built from your practice telemetry",
    prompt: `Play each chord in order: ${chordList.join(" → ")}`,
    hintText: drill.targetBpm
      ? `Target tempo: ${drill.targetBpm} BPM. Focus on smooth hand transitions between chords.`
      : "Listen to the progression first, then lock in each chord cleanly on your MIDI keyboard.",
    symbol: first.symbol,
    targetTones: first.targetTones,
    displayMidis: first.displayMidis,
    requiredBassPitchClass: first.requiredBassPitchClass,
    bassLabel: first.bassLabel,
    clef: "grand",
    progressionSteps: steps,
    sourceLabel: "AI Coach Drill",
  };
}

// Comfortable diatonic + light chromatic ranges for sight-reading
const TREBLE_SINGLE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 61, 63, 66, 70];
const BASS_SINGLE_MIDIS = [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 46, 51, 54, 58];

const INTERVAL_SIZES = [
  { semitones: 3, label: "Minor 3rd" },
  { semitones: 4, label: "Major 3rd" },
  { semitones: 5, label: "Perfect 4th" },
  { semitones: 7, label: "Perfect 5th" },
  { semitones: 9, label: "Major 6th" },
];

const SIGHT_CHORD_TEMPLATES: { name: string; midis: number[]; clef: StaffClefMode }[] = [
  { name: "C Major (Treble)", midis: [60, 64, 67], clef: "treble" },
  { name: "F Major (Treble)", midis: [65, 69, 72], clef: "treble" },
  { name: "G Major (Treble)", midis: [67, 71, 74], clef: "treble" },
  { name: "D Minor (Treble)", midis: [62, 65, 69], clef: "treble" },
  { name: "A Minor (Treble)", midis: [69, 72, 76], clef: "treble" },
  { name: "C Major (Bass)", midis: [48, 52, 55], clef: "bass" },
  { name: "F Major (Bass)", midis: [41, 45, 48], clef: "bass" },
  { name: "G Major (Bass)", midis: [43, 47, 50], clef: "bass" },
  { name: "Cmaj7 (Grand Staff)", midis: [48, 55, 64, 71], clef: "grand" },
  { name: "Dm7 (Grand Staff)", midis: [50, 57, 65, 72], clef: "grand" },
  { name: "G7 (Grand Staff)", midis: [43, 55, 59, 65], clef: "grand" },
  { name: "Fmaj7 (Grand Staff)", midis: [41, 53, 60, 64], clef: "grand" },
  { name: "Am7 (Grand Staff)", midis: [45, 52, 60, 64], clef: "grand" },
];

export function generateSightReadingChallenge(
  level: SightReadingLevel = "single",
  clef: StaffClefMode = "grand",
  previousKey?: string
): QuizChallenge {
  if (level === "chord") {
    const matching =
      clef === "grand"
        ? SIGHT_CHORD_TEMPLATES
        : SIGHT_CHORD_TEMPLATES.filter((t) => t.clef === clef);
    const pool = matching.length > 0 ? matching : SIGHT_CHORD_TEMPLATES;
    const chosen = pickRandom(
      pool,
      pool.find((t) => t.name === previousKey)
    );
    const targetTones: TargetTone[] = chosen.midis.map((midi) => ({
      midi,
      pitchClass: normalizePitchClass(midi),
      label: formatMidiNoteName(midi),
    }));

    return {
      id: uid("sight-chord"),
      mode: "sight-reading",
      category: "sight-reading",
      title: "Read the Chord",
      subtitle: `${chosen.clef === "grand" ? "Grand Staff" : chosen.clef === "treble" ? "Treble Clef" : "Bass Clef"} • Exact Octave`,
      prompt: "Play the exact notated chord shown on the staff",
      hintText: `Target notes: ${chosen.midis.map((m) => formatMidiNoteName(m)).join(" – ")} (${chosen.name})`,
      symbol: chosen.name,
      targetTones,
      displayMidis: chosen.midis,
      exactPitch: true,
      clef: chosen.clef,
      hideNoteNames: true,
    };
  }

  if (level === "interval") {
    const useBass =
      clef === "bass" || (clef === "grand" && Math.random() < 0.45);
    const basePool = useBass ? BASS_SINGLE_MIDIS.slice(0, 8) : TREBLE_SINGLE_MIDIS.slice(0, 8);
    const lowMidi = pickRandom(basePool);
    const interval = pickRandom(INTERVAL_SIZES);
    const highMidi = lowMidi + interval.semitones;
    const midis = [lowMidi, highMidi];
    const targetTones: TargetTone[] = midis.map((midi) => ({
      midi,
      pitchClass: normalizePitchClass(midi),
      label: formatMidiNoteName(midi),
    }));

    return {
      id: uid("sight-int"),
      mode: "sight-reading",
      category: "sight-reading",
      title: "Read the Interval",
      subtitle: `${useBass ? "Bass Clef" : "Treble Clef"} • Exact Pitch`,
      prompt: "Play both notes shown on the staff simultaneously",
      hintText: `${interval.label}: ${formatMidiNoteName(lowMidi)} + ${formatMidiNoteName(highMidi)}`,
      symbol: `${formatMidiNoteName(lowMidi)}-${formatMidiNoteName(highMidi)}`,
      targetTones,
      displayMidis: midis,
      exactPitch: true,
      clef: clef === "grand" ? "grand" : useBass ? "bass" : "treble",
      hideNoteNames: true,
    };
  }

  // Single note sight-reading
  const useBass =
    clef === "bass" || (clef === "grand" && Math.random() < 0.48);
  const pool = useBass ? BASS_SINGLE_MIDIS : TREBLE_SINGLE_MIDIS;
  let targetMidi = pickRandom(pool);
  for (let i = 0; i < 6; i++) {
    targetMidi = pickRandom(pool);
    if (String(targetMidi) !== previousKey) break;
  }

  const preferFlats = [63, 70, 46, 51, 58].includes(targetMidi);
  const noteName = formatMidiNoteName(targetMidi, preferFlats);

  return {
    id: uid("sight-note"),
    mode: "sight-reading",
    category: "sight-reading",
    title: "Read the Note",
    subtitle: `${useBass ? "Bass Clef" : "Treble Clef"} • Exact Pitch`,
    prompt: "Play the exact pitch shown on the staff",
    hintText: `Look closely at the clef & ledger lines — this note is ${noteName}.`,
    symbol: String(targetMidi),
    targetTones: [
      {
        midi: targetMidi,
        pitchClass: normalizePitchClass(targetMidi),
        label: noteName,
      },
    ],
    displayMidis: [targetMidi],
    exactPitch: true,
    clef: clef === "grand" ? "grand" : useBass ? "bass" : "treble",
    hideNoteNames: true,
  };
}
