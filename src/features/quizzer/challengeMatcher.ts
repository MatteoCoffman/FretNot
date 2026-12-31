import { Note } from "@tonaljs/tonal";

export type QuizMode =
  | "chords"
  | "inversions"
  | "scale"
  | "progression"
  | "sight-reading";

export type StaffClefMode = "treble" | "bass" | "grand";

export interface TargetTone {
  /** Pitch class 0..11 (C=0, C#=1, ..., B=11) */
  pitchClass: number;
  /** Display note name such as "C", "Eb", "F#" */
  label: string;
  /** Musical role such as "Root", "3rd", "b7", "9th", "Bass" */
  role?: string;
  /** Optional exact MIDI number (used in sight-reading & scale runner) */
  midi?: number;
  /** Whether this tone may be omitted (e.g. 5th in 9th/13th jazz voicings) */
  optional?: boolean;
}

export interface ProgressionStep {
  symbol: string;
  label: string;
  roman?: string;
  targetTones: TargetTone[];
  displayMidis: number[];
  requiredBassPitchClass?: number | null;
  bassLabel?: string | null;
}

export interface QuizChallenge {
  id: string;
  mode: QuizMode;
  category: string;
  title: string;
  subtitle: string;
  prompt: string;
  hintText: string;
  /** Primary chord/scale symbol if applicable (e.g. "Dm7", "C/E", "D Dorian") */
  symbol?: string;
  /** Target tones for single-step challenges (chords, inversions, sight-reading) */
  targetTones: TargetTone[];
  /** Suggested playable MIDI numbers for audio preview, staff rendering, and piano hints */
  displayMidis: number[];
  /** For inversions / slash chords: lowest played MIDI note must have this pitch class */
  requiredBassPitchClass?: number | null;
  bassLabel?: string | null;
  /** For sight-reading: require exact MIDI pitch (including octave) */
  exactPitch?: boolean;
  /** Preferred clef for StaffNotation */
  clef?: StaffClefMode;
  /** Whether to show note names on the challenge prompt (hidden in pure sight-reading until matched/hinted) */
  hideNoteNames?: boolean;
  /** For scale runner: ordered sequence of single notes to play */
  scaleSteps?: {
    midi: number;
    pitchClass: number;
    label: string;
    degree: string;
  }[];
  /** For progression drills: ordered sequence of chords to play */
  progressionSteps?: ProgressionStep[];
  /** Optional tag when launched from AI Coach or Theory Lesson */
  sourceLabel?: string;
}

export interface ToneMatchStatus {
  tone: TargetTone;
  hit: boolean;
}

export interface MatchEvaluation {
  matched: boolean;
  /** Tones hit vs remaining for UI badges */
  toneStatuses: ToneMatchStatus[];
  hitPitchClasses: number[];
  missingPitchClasses: number[];
  extraPitchClasses: number[];
  /** For exact-pitch sight-reading */
  hitMidis: number[];
  missingMidis: number[];
  extraMidis: number[];
  /** True when all chord tones are present, but bass note is wrong for an inversion */
  wrongBassOnly: boolean;
  /** True when right pitch class(es) are played in the wrong octave (sight-reading) */
  wrongOctaveOnly: boolean;
  /** Human-readable coaching hint for current held notes */
  feedback: string | null;
}

const SHARP_NAMES = [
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
];

const FLAT_NAMES = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

export function normalizePitchClass(pc: number): number {
  return ((Math.round(pc) % 12) + 12) % 12;
}

export function midiToPitchClass(midi: number): number {
  return normalizePitchClass(midi);
}

export function noteNameToPitchClass(name: string): number | null {
  const chroma = Note.chroma(name);
  return typeof chroma === "number" && Number.isFinite(chroma) ? chroma : null;
}

export function formatPitchClassName(pc: number, preferFlats = false): string {
  const idx = normalizePitchClass(pc);
  return preferFlats ? FLAT_NAMES[idx] : SHARP_NAMES[idx];
}

export function formatMidiNoteName(midi: number, preferFlats = false): string {
  const pc = midiToPitchClass(midi);
  const octave = Math.floor(midi / 12) - 1;
  return `${formatPitchClassName(pc, preferFlats)}${octave}`;
}

export interface ChordMatchOptions {
  targetTones: TargetTone[];
  requiredBassPitchClass?: number | null;
  bassLabel?: string | null;
  /** If true, disallow unrelated wrong pitch classes from being held simultaneously */
  strictNoWrongNotes?: boolean;
}

/**
 * Evaluates active MIDI notes against a chord/inversion target (octave-flexible pitch classes,
 * with optional exact bass pitch class for inversions/slash chords).
 */
export function evaluateChordMatch(
  activeMidiNumbers: number[],
  options: ChordMatchOptions
): MatchEvaluation {
  const {
    targetTones,
    requiredBassPitchClass = null,
    bassLabel = null,
    strictNoWrongNotes = true,
  } = options;

  const sortedMidis = [...new Set(activeMidiNumbers.filter(Number.isFinite))].sort(
    (a, b) => a - b
  );
  const activePitchClasses = new Set(sortedMidis.map(midiToPitchClass));

  const requiredPcs = new Set<number>();
  const allowedPcs = new Set<number>();

  for (const tone of targetTones) {
    const pc = normalizePitchClass(tone.pitchClass);
    allowedPcs.add(pc);
    if (!tone.optional) {
      requiredPcs.add(pc);
    }
  }
  if (requiredBassPitchClass !== null && requiredBassPitchClass !== undefined) {
    const bassPc = normalizePitchClass(requiredBassPitchClass);
    requiredPcs.add(bassPc);
    allowedPcs.add(bassPc);
  }

  const toneStatuses: ToneMatchStatus[] = targetTones.map((tone) => ({
    tone,
    hit: activePitchClasses.has(normalizePitchClass(tone.pitchClass)),
  }));

  const hitPitchClasses: number[] = [];
  const missingPitchClasses: number[] = [];
  for (const pc of requiredPcs) {
    if (activePitchClasses.has(pc)) {
      hitPitchClasses.push(pc);
    } else {
      missingPitchClasses.push(pc);
    }
  }

  const extraPitchClasses = [...activePitchClasses].filter(
    (pc) => !allowedPcs.has(pc)
  );

  const allRequiredPresent = missingPitchClasses.length === 0 && requiredPcs.size > 0;
  const noWrongNotes = !strictNoWrongNotes || extraPitchClasses.length === 0;

  let bassOk = true;
  let wrongBassOnly = false;
  if (
    requiredBassPitchClass !== null &&
    requiredBassPitchClass !== undefined
  ) {
    const expectedBass = normalizePitchClass(requiredBassPitchClass);
    const lowestPc = sortedMidis.length > 0 ? midiToPitchClass(sortedMidis[0]) : null;
    bassOk = lowestPc === expectedBass;
    if (allRequiredPresent && noWrongNotes && !bassOk) {
      wrongBassOnly = true;
    }
  }

  const matched = allRequiredPresent && noWrongNotes && bassOk;

  let feedback: string | null = null;
  if (matched) {
    feedback = "Clean match!";
  } else if (sortedMidis.length === 0) {
    feedback = null;
  } else if (wrongBassOnly) {
    const expectedName =
      bassLabel ?? formatPitchClassName(requiredBassPitchClass ?? 0);
    const actualName = formatPitchClassName(midiToPitchClass(sortedMidis[0]));
    feedback = `Right chord tones! Move ${expectedName} to the lowest bass note (currently ${actualName}).`;
  } else if (extraPitchClasses.length > 0) {
    const wrongNames = extraPitchClasses
      .map((pc) => formatPitchClassName(pc))
      .join(", ");
    feedback = `Outside tone${extraPitchClasses.length > 1 ? "s" : ""}: ${wrongNames}`;
  } else if (missingPitchClasses.length > 0) {
    const stillNeeded = toneStatuses
      .filter((s) => !s.hit && !s.tone.optional)
      .map((s) => s.tone.label)
      .join(", ");
    feedback = stillNeeded ? `Still need: ${stillNeeded}` : null;
  }

  return {
    matched,
    toneStatuses,
    hitPitchClasses,
    missingPitchClasses,
    extraPitchClasses,
    hitMidis: [],
    missingMidis: [],
    extraMidis: [],
    wrongBassOnly,
    wrongOctaveOnly: false,
    feedback,
  };
}

/**
 * Evaluates active MIDI notes against exact MIDI targets (used in Grand Staff Sight-Reading).
 */
export function evaluateExactMidiMatch(
  activeMidiNumbers: number[],
  targetTones: TargetTone[],
  strictNoWrongNotes = true
): MatchEvaluation {
  const sortedActive = [...new Set(activeMidiNumbers.filter(Number.isFinite))].sort(
    (a, b) => a - b
  );
  const activeSet = new Set(sortedActive);
  const activePcSet = new Set(sortedActive.map(midiToPitchClass));

  const targetMidis = targetTones
    .map((t) => t.midi)
    .filter((m): m is number => typeof m === "number" && Number.isFinite(m));
  const targetMidiSet = new Set(targetMidis);
  const targetPcSet = new Set(targetTones.map((t) => normalizePitchClass(t.pitchClass)));

  const toneStatuses: ToneMatchStatus[] = targetTones.map((tone) => ({
    tone,
    hit: typeof tone.midi === "number" ? activeSet.has(tone.midi) : activePcSet.has(normalizePitchClass(tone.pitchClass)),
  }));

  const hitMidis = targetMidis.filter((m) => activeSet.has(m));
  const missingMidis = targetMidis.filter((m) => !activeSet.has(m));
  const extraMidis = sortedActive.filter((m) => !targetMidiSet.has(m));

  const hitPitchClasses = [...targetPcSet].filter((pc) => activePcSet.has(pc));
  const missingPitchClasses = [...targetPcSet].filter((pc) => !activePcSet.has(pc));
  const extraPitchClasses = [...activePcSet].filter((pc) => !targetPcSet.has(pc));

  const matched =
    targetMidis.length > 0 &&
    missingMidis.length === 0 &&
    (!strictNoWrongNotes || extraMidis.length === 0);

  const wrongOctaveOnly =
    !matched &&
    sortedActive.length > 0 &&
    missingPitchClasses.length === 0 &&
    extraPitchClasses.length === 0 &&
    missingMidis.length > 0;

  let feedback: string | null = null;
  if (matched) {
    feedback = "Spot on!";
  } else if (sortedActive.length === 0) {
    feedback = null;
  } else if (wrongOctaveOnly) {
    const firstMissing = missingMidis[0];
    const firstActive = sortedActive[0];
    const direction = firstActive < firstMissing ? "higher" : "lower";
    feedback = `Right pitch class, wrong octave — try playing ${direction} (${formatMidiNoteName(firstMissing)}).`;
  } else if (extraMidis.length > 0 && extraPitchClasses.length > 0) {
    feedback = `Played ${sortedActive.map((m) => formatMidiNoteName(m)).join(" + ")} — check the staff carefully.`;
  } else if (missingMidis.length > 0 && hitMidis.length > 0) {
    feedback = `Hold all ${targetMidis.length} notes together (${hitMidis.length}/${targetMidis.length} matched).`;
  }

  return {
    matched,
    toneStatuses,
    hitPitchClasses,
    missingPitchClasses,
    extraPitchClasses,
    hitMidis,
    missingMidis,
    extraMidis,
    wrongBassOnly: false,
    wrongOctaveOnly,
    feedback,
  };
}

export interface ScaleStepEvaluation {
  stepMatched: boolean;
  wrongNote: boolean;
  feedback: string | null;
}

/**
 * Evaluates a single step of the Scale / Mode Runner.
 * Accepts any sounding note matching the current step's pitch class
 * (so legato overlap with the immediately previous scale tone still feels natural!).
 */
export function evaluateScaleStep(
  activeMidiNumbers: number[],
  scaleSteps: NonNullable<QuizChallenge["scaleSteps"]>,
  stepIndex: number,
  exactPitch = false
): ScaleStepEvaluation {
  const currentStep = scaleSteps[stepIndex];
  if (!currentStep) {
    return { stepMatched: false, wrongNote: false, feedback: null };
  }

  const prevStep = stepIndex > 0 ? scaleSteps[stepIndex - 1] : null;
  const uniqueActive = [...new Set(activeMidiNumbers.filter(Number.isFinite))];
  if (uniqueActive.length === 0) {
    return { stepMatched: false, wrongNote: false, feedback: null };
  }

  const targetPc = normalizePitchClass(currentStep.pitchClass);
  const hitCurrent = exactPitch
    ? uniqueActive.includes(currentStep.midi)
    : uniqueActive.some((m) => midiToPitchClass(m) === targetPc);

  if (hitCurrent) {
    return {
      stepMatched: true,
      wrongNote: false,
      feedback: `Hit ${currentStep.label} (${currentStep.degree})`,
    };
  }

  // Ignore if user is solely still releasing the previous scale note
  const onlyHoldingPrev =
    prevStep !== null &&
    uniqueActive.every((m) =>
      exactPitch
        ? m === prevStep.midi
        : midiToPitchClass(m) === normalizePitchClass(prevStep.pitchClass)
    );

  if (onlyHoldingPrev) {
    return {
      stepMatched: false,
      wrongNote: false,
      feedback: `Next note: ${currentStep.label} (${currentStep.degree})`,
    };
  }

  const playedNames = uniqueActive.map((m) => formatMidiNoteName(m)).join(", ");
  return {
    stepMatched: false,
    wrongNote: true,
    feedback: `Played ${playedNames} — looking for ${currentStep.label} (${currentStep.degree})`,
  };
}

/**
 * Unified challenge evaluator for single-step and progression challenges.
 */
export function evaluateChallenge(
  challenge: QuizChallenge,
  activeMidiNumbers: number[],
  stepIndex = 0
): MatchEvaluation {
  if (challenge.mode === "progression" && challenge.progressionSteps) {
    const step = challenge.progressionSteps[stepIndex];
    if (!step) {
      return {
        matched: false,
        toneStatuses: [],
        hitPitchClasses: [],
        missingPitchClasses: [],
        extraPitchClasses: [],
        hitMidis: [],
        missingMidis: [],
        extraMidis: [],
        wrongBassOnly: false,
        wrongOctaveOnly: false,
        feedback: null,
      };
    }
    return evaluateChordMatch(activeMidiNumbers, {
      targetTones: step.targetTones,
      requiredBassPitchClass: step.requiredBassPitchClass,
      bassLabel: step.bassLabel,
      strictNoWrongNotes: true,
    });
  }

  if (challenge.mode === "sight-reading" && challenge.exactPitch) {
    return evaluateExactMidiMatch(activeMidiNumbers, challenge.targetTones, true);
  }

  return evaluateChordMatch(activeMidiNumbers, {
    targetTones: challenge.targetTones,
    requiredBassPitchClass: challenge.requiredBassPitchClass,
    bassLabel: challenge.bassLabel,
    strictNoWrongNotes: true,
  });
}

/**
 * Computes updated Dexie mastery score (0..100) blending historical accuracy and recent streak.
 */
export function computeMasteryScore(
  attempts: number,
  correct: number,
  streak: number
): number {
  if (attempts <= 0) return 0;
  const accuracyRatio = Math.max(0, Math.min(1, correct / attempts));
  // Confidence ramps up over first 8 attempts so 1/1 doesn't instantly show 100%
  const confidence = Math.min(1, attempts / 8);
  const streakBonus = Math.min(12, streak * 2);
  const raw = accuracyRatio * 88 * confidence + streakBonus;
  return Math.max(0, Math.min(100, Math.round(raw)));
}
