import type { QuizMode } from "./challengeMatcher";

export interface LessonExampleChord {
  label: string;
  midis: number[];
}

export interface LessonCard {
  id: string;
  heading: string;
  body: string;
  formula?: string;
  tip?: string;
  exampleLabel: string;
  /** Single chord or interval to hear via audioEngine.playChord */
  exampleMidis?: number[];
  /** Multi-chord progression played sequentially when "Hear Example" is clicked */
  exampleProgression?: LessonExampleChord[];
  /** Preset launched when user clicks "Practice This on MIDI" */
  practiceAction: {
    label: string;
    mode: QuizMode;
    chords?: string[];
    scaleRoot?: string;
    scaleType?: string;
    chordTier?: "triads" | "sevenths" | "extensions" | "diminished";
    title: string;
    description: string;
  };
}

export interface TheoryLesson {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  estimatedMinutes: number;
  cards: LessonCard[];
}

export const THEORY_LESSONS: TheoryLesson[] = [
  {
    id: "intervals",
    title: "Intervals & Ear Anchors",
    subtitle: "Measure distance between notes to build chords and read faster.",
    category: "intervals",
    difficulty: "Beginner",
    estimatedMinutes: 4,
    cards: [
      {
        id: "intervals-thirds",
        heading: "Major vs. Minor 3rds — The Emotional Core",
        body: "A Minor 3rd spans 3 semitones (C to Eb) and creates a warm, introspective color. A Major 3rd spans 4 semitones (C to E) and sounds bright and settled. Stacking 3rds is how almost every Western chord is built.",
        formula: "m3 = 3 semitones  •  M3 = 4 semitones",
        tip: "Hear the contrast: lower only the top note by one half-step to flip happy to melancholic.",
        exampleLabel: "C → E (Major 3rd) & C → Eb (Minor 3rd)",
        exampleProgression: [
          { label: "Major 3rd (C–E)", midis: [60, 64] },
          { label: "Minor 3rd (C–Eb)", midis: [60, 63] },
        ],
        practiceAction: {
          label: "Practice Intervals on Staff",
          mode: "sight-reading",
          title: "Interval Sight-Reading Drill",
          description: "Read and play treble & bass intervals directly on your keyboard.",
        },
      },
      {
        id: "intervals-fifth-seventh",
        heading: "Perfect 5ths & Colorful 7ths",
        body: "The Perfect 5th (7 semitones, C to G) acts as a stable harmonic pillar. Adding a Minor 7th (10 semitones, C to Bb) injects forward blues/jazz tension, while a Major 7th (11 semitones, C to B) shimmers with lush warmth.",
        formula: "P5 = 7  •  m7 = 10  •  M7 = 11 semitones",
        exampleLabel: "P5 → m7 → M7 over C",
        exampleProgression: [
          { label: "Perfect 5th (C–G)", midis: [60, 67] },
          { label: "Minor 7th (C–Bb)", midis: [60, 70] },
          { label: "Major 7th (C–B)", midis: [60, 71] },
        ],
        practiceAction: {
          label: "Practice 7th Chords on MIDI",
          mode: "chords",
          chordTier: "sevenths",
          title: "7th Chord Interval Drill",
          description: "Build Major 7, Dominant 7, and Minor 7 chords from root intervals.",
        },
      },
    ],
  },
  {
    id: "triads-inversions",
    title: "Triads & Inversions",
    subtitle: "Unlock smooth basslines by putting the 3rd or 5th in the bass.",
    category: "inversions",
    difficulty: "Beginner",
    estimatedMinutes: 5,
    cards: [
      {
        id: "triads-qualities",
        heading: "The Four Core Triad Qualities",
        body: "Every triad stacks two 3rds: Major (M3+m3), Minor (m3+M3), Diminished (m3+m3 — tense & compact), and Augmented (M3+M3 — dreamy & symmetrical).",
        formula: "Maj: 1–3–5  •  Min: 1–b3–5  •  Dim: 1–b3–b5  •  Aug: 1–3–#5",
        exampleLabel: "C → Cm → Cdim → Caug",
        exampleProgression: [
          { label: "C Major", midis: [60, 64, 67] },
          { label: "C Minor", midis: [60, 63, 67] },
          { label: "C Diminished", midis: [60, 63, 66] },
          { label: "C Augmented", midis: [60, 64, 68] },
        ],
        practiceAction: {
          label: "Practice Triads on MIDI",
          mode: "chords",
          chordTier: "triads",
          title: "Triad Mastery Drill",
          description: "Play Major, Minor, Diminished, and Augmented triads across keys.",
        },
      },
      {
        id: "triads-inversions-card",
        heading: "Root, 1st & 2nd Inversions",
        body: "An inversion keeps the exact same three pitch classes, but changes which tone sits at the bottom. First inversion (C/E) puts the 3rd in the bass for a singing, lighter sound; second inversion (C/G) puts the 5th in the bass for cadential lift.",
        formula: "Root: C–E–G  •  1st (C/E): E–G–C  •  2nd (C/G): G–C–E",
        tip: "In FretNot Inversions mode, the lowest key you press MUST match the slash bass note!",
        exampleLabel: "C → C/E → C/G",
        exampleProgression: [
          { label: "Root (C)", midis: [60, 64, 67] },
          { label: "1st Inv (C/E)", midis: [64, 67, 72] },
          { label: "2nd Inv (C/G)", midis: [67, 72, 76] },
        ],
        practiceAction: {
          label: "Practice Inversions on MIDI",
          mode: "inversions",
          title: "Triad Inversion Drill",
          description: "Play exact 1st and 2nd inversions with verified bass notes.",
        },
      },
    ],
  },
  {
    id: "seventh-guide-tones",
    title: "7th Chords & Guide Tones",
    subtitle: "Why the 3rd and 7th carry 90% of a chord's harmonic identity.",
    category: "chords",
    difficulty: "Intermediate",
    estimatedMinutes: 5,
    cards: [
      {
        id: "guide-tones-shells",
        heading: "Meet the Guide Tones (3rd & 7th)",
        body: "The root names the chord, the 5th reinforces stability, but the 3rd and 7th define whether a chord is Major 7, Dominant 7, or Minor 7. Pianists call Root + 3rd + 7th a 'shell voicing' — lightweight, punchy, and crystal clear.",
        formula: "Maj7: 1–3–5–7  •  Dom7: 1–3–5–b7  •  Min7: 1–b3–5–b7  •  m7b5: 1–b3–b5–b7",
        exampleLabel: "Cmaj7 → C7 → Cm7 → Cm7b5",
        exampleProgression: [
          { label: "Cmaj7", midis: [48, 64, 67, 71] },
          { label: "C7", midis: [48, 64, 67, 70] },
          { label: "Cm7", midis: [48, 63, 67, 70] },
          { label: "Cm7b5", midis: [48, 63, 66, 70] },
        ],
        practiceAction: {
          label: "Practice 7th Chords on MIDI",
          mode: "chords",
          chordTier: "sevenths",
          title: "7th Chords & Guide Tones",
          description: "Master Maj7, Dom7, Min7, and Half-Diminished voicings.",
        },
      },
    ],
  },
  {
    id: "jazz-extensions",
    title: "Jazz Extensions (9 / 11 / 13)",
    subtitle: "Add upper-structure color tones while keeping voicings uncluttered.",
    category: "extensions",
    difficulty: "Intermediate",
    estimatedMinutes: 6,
    cards: [
      {
        id: "extensions-upper-structure",
        heading: "Color Tones Beyond the Octave",
        body: "Keep stacking 3rds above the 7th and you unlock the 9th (2nd an octave up), 11th (4th), and 13th (6th). On piano, pros routinely drop the 5th so a lush G13 (G–F–A–B–E) fits effortlessly under two hands without muddiness.",
        formula: "9th = +2nd  •  11th = +4th  •  13th = +6th  (5th is optional!)",
        tip: "Our Quizzer accepts both full 5-note extensions AND authentic jazz voicings that omit the 5th.",
        exampleLabel: "Cmaj9 → Dm11 → G13",
        exampleProgression: [
          { label: "Cmaj9", midis: [48, 64, 67, 71, 74] },
          { label: "Dm11", midis: [50, 60, 65, 67, 69] },
          { label: "G13", midis: [43, 59, 64, 65, 69] },
        ],
        practiceAction: {
          label: "Practice 9th & 13th Voicings",
          mode: "chords",
          chordTier: "extensions",
          title: "Jazz Extensions Drill",
          description: "Voice Cmaj9, Dm9, G13, and Fmaj9 chords cleanly on MIDI.",
        },
      },
    ],
  },
  {
    id: "ii-v-i-voice-leading",
    title: "ii–V–I Voice Leading",
    subtitle: "The backbone of jazz & pop harmony — minimal finger movement, maximum flow.",
    category: "progression",
    difficulty: "Intermediate",
    estimatedMinutes: 6,
    cards: [
      {
        id: "ii-v-i-guide-resolution",
        heading: "Half-Step Guide Tone Resolution",
        body: "Watch the magic of Dm7 → G7 → Cmaj7: the 7th of Dm7 (C) glides down a single half-step to become the 3rd of G7 (B), while F stays put as G7's 7th. Next, F drops a half-step to E (3rd of Cmaj7) while B remains as Cmaj7's 7th!",
        formula: "Dm7 (F–C)  →  G7 (F–B)  →  Cmaj7 (E–B)",
        tip: "Play the roots in your Left Hand (D → G → C) and move just ONE finger at a time in your Right Hand.",
        exampleLabel: "Voice-Led Dm9 → G13 → Cmaj9",
        exampleProgression: [
          { label: "Dm9", midis: [50, 60, 64, 65, 69] },
          { label: "G13", midis: [43, 59, 64, 65, 69] },
          { label: "Cmaj9", midis: [48, 59, 62, 64, 67] },
        ],
        practiceAction: {
          label: "Practice ii–V–I Progression",
          mode: "progression",
          chords: ["Dm7", "G7", "Cmaj7", "A7"],
          title: "Jazz ii–V–I–VI Turnaround (Key of C)",
          description: "Connect Dm7 → G7 → Cmaj7 → A7 with smooth voice leading.",
        },
      },
      {
        id: "ii-v-i-dorian-mixolydian",
        heading: "Improvising Over ii–V–I (Modes)",
        body: "Over Dm7, play D Dorian (all white keys from D to D with that bright natural 6th B). Over G7, G Mixolydian flows seamlessly into C Major. Practice these scales in Scale Runner to hear each mode's signature tension.",
        formula: "D Dorian: D–E–F–G–A–B–C  •  G Mixolydian: G–A–B–C–D–E–F",
        exampleLabel: "D Dorian Scale Fragment",
        exampleMidis: [62, 64, 65, 67, 69, 71, 72],
        practiceAction: {
          label: "Run D Dorian Scale",
          mode: "scale",
          scaleRoot: "D",
          scaleType: "dorian",
          title: "D Dorian Mode Runner",
          description: "Play D Dorian ascending note-by-note on your keyboard.",
        },
      },
    ],
  },
  {
    id: "passing-diminished",
    title: "Passing Diminished Chords",
    subtitle: "Chromatic dim7 bridges that give ballads & gospel progressions liquid motion.",
    category: "progression",
    difficulty: "Advanced",
    estimatedMinutes: 5,
    cards: [
      {
        id: "dim7-symmetry",
        heading: "Chromatic Bass & Symmetrical Dim7",
        body: "A fully diminished 7th chord stacks three minor 3rds (C#–E–G–Bb). Because it divides the 12-note octave into four equal slices, sliding it between diatonic chords — like Cmaj7 → C#dim7 → Dm7 → G13 — creates irresistible vintage-ballad gravity.",
        formula: "dim7 = 1–b3–b5–bb7  (every tone is a minor 3rd apart!)",
        tip: "Notice how C#dim7 behaves like an A7b9 without the root, pulling straight into Dm7!",
        exampleLabel: "Cmaj7 → C#dim7 → Dm7 → G13",
        exampleProgression: [
          { label: "Cmaj7", midis: [48, 64, 67, 71] },
          { label: "C#dim7", midis: [49, 64, 67, 70] },
          { label: "Dm7", midis: [50, 65, 69, 72] },
          { label: "G13", midis: [43, 59, 64, 65, 69] },
        ],
        practiceAction: {
          label: "Practice Passing Dim7 Drill",
          mode: "progression",
          chords: ["Cmaj7", "C#dim7", "Dm7", "G13"],
          title: "Vintage Ballad Passing Dim7",
          description: "Play Cmaj7 → C#dim7 → Dm7 → G13 smoothly on your MIDI keyboard.",
        },
      },
    ],
  },
];
