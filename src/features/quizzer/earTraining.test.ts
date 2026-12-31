import { describe, expect, it } from "vitest";
import {
  buildChordMidisForOption,
  buildIntervalMidisForOption,
  buildInversionMidisForOption,
  buildProgressionAudioForOption,
  EAR_CHORD_SPECS,
  evaluateEarMidiAnswer,
  FUNCTIONAL_PROGRESSIONS,
  generateEarChordQuestion,
  generateEarIntervalQuestion,
  generateEarInversionQuestion,
  generateEarProgressionQuestion,
  INTERVAL_SPECS,
  validateEarChoice,
} from "./earTraining";
import {
  computeFluencyScore,
  generateFluencySprint,
  type FluencyQuestionOutcome,
} from "./fluencyEngine";

describe("earTraining engine", () => {
  it("generates interval questions across basic (7) and full chromatic (12) difficulties", () => {
    expect(INTERVAL_SPECS).toHaveLength(12);

    const basic = generateEarIntervalQuestion("basic", "ascending");
    expect(basic.category).toBe("ear-intervals");
    expect(basic.options).toHaveLength(7);
    expect(basic.intervalNotes).toHaveLength(2);
    expect(basic.intervalNotes![1]).toBeGreaterThan(basic.intervalNotes![0]);

    const desc = generateEarIntervalQuestion("chromatic", "descending");
    expect(desc.options).toHaveLength(12);
    expect(desc.intervalNotes![0]).toBeGreaterThan(desc.intervalNotes![1]);

    // Check comparison helper builds exact semitone spans
    const p5 = buildIntervalMidisForOption(60, "P5", "ascending");
    expect(p5).toEqual([60, 67]);
    const m6Desc = buildIntervalMidisForOption(60, "m6", "descending");
    expect(m6Desc).toEqual([68, 60]);
  });

  it("generates all 11 chord qualities with accurate MIDI voicings", () => {
    expect(EAR_CHORD_SPECS).toHaveLength(11);
    const q = generateEarChordQuestion("arpeggiated");
    expect(q.category).toBe("ear-chords");
    expect(q.options).toHaveLength(11);
    expect(q.chordStyle).toBe("arpeggiated");
    expect(q.chordMidis!.length).toBeGreaterThanOrEqual(3);

    expect(buildChordMidisForOption(60, "maj7")).toEqual([60, 64, 67, 71]);
    expect(buildChordMidisForOption(60, "dim7")).toEqual([60, 63, 66, 69]);
    expect(buildChordMidisForOption(60, "maj9")).toEqual([60, 64, 67, 71, 74]);
  });

  it("generates chord inversions with exact expected bass pitch class", () => {
    const tri = generateEarInversionQuestion("triads");
    expect(tri.category).toBe("ear-inversions");
    expect(tri.options).toHaveLength(3);
    expect(tri.requiredBassPitchClass).not.toBeNull();

    const sev = generateEarInversionQuestion("sevenths");
    expect(sev.options).toHaveLength(4);

    // 1st inversion of C major triad should have E (pc=4) in bass
    const inv1 = buildInversionMidisForOption(60, "major", "1st");
    expect(inv1[0] % 12).toBe(4);
    // 3rd inversion of Cmaj7 should have B (pc=11) in bass
    const inv3 = buildInversionMidisForOption(60, "maj7", "3rd");
    expect(inv3[0] % 12).toBe(11);
  });

  it("generates all 7 functional progressions with tonic reference + 4 chords", () => {
    expect(FUNCTIONAL_PROGRESSIONS).toHaveLength(7);
    const q = generateEarProgressionQuestion();
    expect(q.category).toBe("ear-progressions");
    expect(q.options).toHaveLength(7);
    expect(q.tonicMidis!.length).toBeGreaterThanOrEqual(3);
    expect(q.progressionChords).toHaveLength(4);

    const passingDim = buildProgressionAudioForOption(60, "I-#Idim7-ii-V");
    expect(passingDim.chords.map((c) => c.roman)).toEqual([
      "Imaj7",
      "#I°7",
      "ii7",
      "V7",
    ]);
  });

  it("validates multiple-choice answers and builds helpful wrong-answer explanations", () => {
    const q = generateEarIntervalQuestion("chromatic", "ascending");
    const right = validateEarChoice(q, q.correctOptionId);
    expect(right.correct).toBe(true);

    const wrongOpt = q.options.find((o) => o.id !== q.correctOptionId)!;
    const wrong = validateEarChoice(q, wrongOpt.id);
    expect(wrong.correct).toBe(false);
    expect(wrong.explanation).toContain("hear the difference");
    expect(wrong.guessedOptionId).toBe(wrongOpt.id);
  });

  it("validates live MIDI playback answers for intervals, chords, and inversions", () => {
    const intervalQ = generateEarIntervalQuestion("basic", "harmonic");
    const resInt = evaluateEarMidiAnswer(intervalQ, intervalQ.intervalNotes!);
    expect(resInt?.matched).toBe(true);

    const chordQ = generateEarChordQuestion("blocked");
    const resChord = evaluateEarMidiAnswer(chordQ, chordQ.chordMidis!);
    expect(resChord?.matched).toBe(true);

    const invQ = generateEarInversionQuestion("triads");
    expect(evaluateEarMidiAnswer(invQ, invQ.chordMidis!)?.matched).toBe(true);
  });
});

describe("fluencyEngine (Daily Diagnostic Fluency Test)", () => {
  it("generates a 10-question mixed sprint: 4 Sight-Reading, 3 Harmony, 3 Ear", () => {
    const sprint = generateFluencySprint();
    expect(sprint).toHaveLength(10);
    expect(sprint.filter((q) => q.pillar === "sight-reading")).toHaveLength(4);
    expect(sprint.filter((q) => q.pillar === "harmony")).toHaveLength(3);
    expect(sprint.filter((q) => q.pillar === "ear")).toHaveLength(3);
  });

  it("computes 0-1000 Fluency Score weighted by accuracy + response speed and finds weakest pillar", () => {
    const perfectFast: FluencyQuestionOutcome[] = Array.from({ length: 10 }, (_, idx) => ({
      questionIndex: idx,
      pillar: idx < 4 ? "sight-reading" : idx < 7 ? "harmony" : "ear",
      category: idx < 4 ? "sight-reading" : idx < 7 ? "chords" : "ear-intervals",
      label: `Q${idx + 1}`,
      correct: true,
      responseMs: 1800,
    }));
    const perfectReport = computeFluencyScore(perfectFast);
    expect(perfectReport.totalScore).toBe(1000);
    expect(perfectReport.grade).toBe("Virtuoso");
    expect(perfectReport.overallAccuracy).toBe(100);

    // Slow correct answers earn lower score than fast correct answers
    const perfectSlow: FluencyQuestionOutcome[] = perfectFast.map((o) => ({
      ...o,
      responseMs: 12000,
    }));
    const slowReport = computeFluencyScore(perfectSlow);
    expect(slowReport.totalScore).toBeLessThan(perfectReport.totalScore);
    expect(slowReport.totalScore).toBeGreaterThan(700);

    // Weak ear pillar should be identified as weakestPillar & recorded in weakCategories
    const weakEar: FluencyQuestionOutcome[] = perfectFast.map((o) =>
      o.pillar === "ear" ? { ...o, correct: false, category: "ear-chords" } : o
    );
    const weakReport = computeFluencyScore(weakEar);
    expect(weakReport.weakestPillar.id).toBe("ear");
    expect(weakReport.weakestPillar.accuracy).toBe(0);
    expect(weakReport.weakCategories).toContain("ear-chords");
    expect(weakReport.missedItems).toHaveLength(3);
  });
});
