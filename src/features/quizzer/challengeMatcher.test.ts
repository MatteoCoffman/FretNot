import { describe, expect, it } from "vitest";
import {
  computeMasteryScore,
  evaluateChallenge,
  evaluateChordMatch,
  evaluateExactMidiMatch,
  evaluateScaleStep,
  type QuizChallenge,
  type TargetTone,
} from "./challengeMatcher";
import {
  createChallengeFromPendingDrill,
  generateChordChallenge,
  generateInversionChallenge,
  generateProgressionChallenge,
  generateScaleChallenge,
  generateSightReadingChallenge,
  parseChordSymbolToStep,
} from "./challengeGenerator";

describe("challengeMatcher", () => {
  describe("evaluateChordMatch (octave-flexible chords & optional 5ths)", () => {
    const cMajorTones: TargetTone[] = [
      { pitchClass: 0, label: "C", role: "Root" },
      { pitchClass: 4, label: "E", role: "3rd" },
      { pitchClass: 7, label: "G", role: "5th" },
    ];

    it("matches a triad across any octave or doubling", () => {
      // C3 + G4 + E5 + C6
      const res = evaluateChordMatch([48, 67, 76, 84], {
        targetTones: cMajorTones,
      });
      expect(res.matched).toBe(true);
      expect(res.missingPitchClasses).toEqual([]);
      expect(res.extraPitchClasses).toEqual([]);
    });

    it("reports missing tones when chord is incomplete", () => {
      const res = evaluateChordMatch([60, 64], { targetTones: cMajorTones });
      expect(res.matched).toBe(false);
      expect(res.hitPitchClasses).toEqual([0, 4]);
      expect(res.missingPitchClasses).toEqual([7]);
      expect(res.feedback).toContain("G");
    });

    it("rejects outside/wrong tones when strictNoWrongNotes is enabled", () => {
      // C, E, G + F# (wrong)
      const res = evaluateChordMatch([60, 64, 66, 67], {
        targetTones: cMajorTones,
      });
      expect(res.matched).toBe(false);
      expect(res.extraPitchClasses).toEqual([6]);
      expect(res.feedback).toContain("Outside tone");
    });

    it("accepts jazz 9th/13th chords both with and without the optional 5th", () => {
      const cmaj9 = parseChordSymbolToStep("Cmaj9");
      // Without G (5th): C3, E4, B4, D5
      const shellRes = evaluateChordMatch([48, 64, 71, 74], {
        targetTones: cmaj9.targetTones,
      });
      expect(shellRes.matched).toBe(true);

      // With G (5th): C3, E4, G4, B4, D5
      const fullRes = evaluateChordMatch([48, 64, 67, 71, 74], {
        targetTones: cmaj9.targetTones,
      });
      expect(fullRes.matched).toBe(true);
    });
  });

  describe("Inversion & slash chord bass verification", () => {
    it("rejects root position when 1st inversion (C/E) is required", () => {
      const step = parseChordSymbolToStep("C/E");
      // Root position C4-E4-G4 -> bass is C, not E
      const res = evaluateChordMatch([60, 64, 67], {
        targetTones: step.targetTones,
        requiredBassPitchClass: step.requiredBassPitchClass,
        bassLabel: step.bassLabel,
      });
      expect(res.matched).toBe(false);
      expect(res.wrongBassOnly).toBe(true);
      expect(res.feedback).toContain("Move E to the lowest bass note");
    });

    it("accepts 1st inversion (C/E) in any octave when E is the lowest sounding note", () => {
      const step = parseChordSymbolToStep("C/E");
      // E3 (52), G4 (67), C5 (72)
      const res = evaluateChordMatch([52, 67, 72], {
        targetTones: step.targetTones,
        requiredBassPitchClass: step.requiredBassPitchClass,
        bassLabel: step.bassLabel,
      });
      expect(res.matched).toBe(true);
      expect(res.wrongBassOnly).toBe(false);
    });
  });

  describe("evaluateExactMidiMatch (Grand Staff Sight-Reading)", () => {
    it("matches exact MIDI pitch for single-note sight-reading", () => {
      const target: TargetTone[] = [{ midi: 65, pitchClass: 5, label: "F4" }];
      const res = evaluateExactMidiMatch([65], target);
      expect(res.matched).toBe(true);
      expect(res.wrongOctaveOnly).toBe(false);
    });

    it("flags wrongOctaveOnly when pitch class is right but octave differs", () => {
      const target: TargetTone[] = [{ midi: 65, pitchClass: 5, label: "F4" }];
      const res = evaluateExactMidiMatch([53], target); // F3 instead of F4
      expect(res.matched).toBe(false);
      expect(res.wrongOctaveOnly).toBe(true);
      expect(res.feedback).toContain("higher");
      expect(res.feedback).toContain("F4");
    });

    it("matches exact multi-note grand staff chords", () => {
      const target: TargetTone[] = [
        { midi: 48, pitchClass: 0, label: "C3" },
        { midi: 55, pitchClass: 7, label: "G3" },
        { midi: 64, pitchClass: 4, label: "E4" },
        { midi: 71, pitchClass: 11, label: "B4" },
      ];
      expect(evaluateExactMidiMatch([48, 55, 64, 71], target).matched).toBe(true);
      expect(evaluateExactMidiMatch([48, 55, 64], target).matched).toBe(false);
    });
  });

  describe("evaluateScaleStep (Scale / Mode Runner)", () => {
    const scale = generateScaleChallenge("D", "dorian");
    const steps = scale.scaleSteps!;

    it("advances step-by-step and tolerates legato overlap with previous note", () => {
      // Step 0: D
      expect(evaluateScaleStep([62], steps, 0).stepMatched).toBe(true);
      // Step 1: still holding D only -> not wrong, waiting for E
      const holdingPrev = evaluateScaleStep([62], steps, 1);
      expect(holdingPrev.stepMatched).toBe(false);
      expect(holdingPrev.wrongNote).toBe(false);
      // Step 1: overlapping D + E -> matches E!
      expect(evaluateScaleStep([62, 64], steps, 1).stepMatched).toBe(true);
      // Step 1: wrong note F# -> flags wrongNote
      expect(evaluateScaleStep([66], steps, 1).wrongNote).toBe(true);
    });
  });

  describe("challengeGenerator & AI Coach PendingDrill integration", () => {
    it("generates valid challenges for all 5 modes", () => {
      const chord = generateChordChallenge("diminished");
      expect(chord.targetTones.length).toBeGreaterThanOrEqual(4);

      const inv = generateInversionChallenge();
      expect(inv.requiredBassPitchClass).not.toBeNull();

      const scale = generateScaleChallenge("C", "blues");
      expect(scale.scaleSteps?.length).toBe(7);

      const prog = generateProgressionChallenge("jazz-251-c");
      expect(prog.progressionSteps?.length).toBe(4);
      // Verify step 0 (Dm7: D, F, A, C) evaluates cleanly via evaluateChallenge
      expect(evaluateChallenge(prog, [50, 65, 69, 72], 0).matched).toBe(true);

      const sight = generateSightReadingChallenge("single", "treble");
      expect(sight.exactPitch).toBe(true);
      expect(sight.displayMidis.length).toBe(1);
    });

    it("converts an AI Coach PendingDrill into a playable progression challenge", () => {
      const challenge: QuizChallenge = createChallengeFromPendingDrill({
        id: "coach-1",
        title: "ii-V-I Smooth Voice Leading",
        description: "Practice guide tones",
        chords: ["Dm7", "G13", "Cmaj9"],
        targetBpm: 80,
        mode: "progression",
      });
      expect(challenge.mode).toBe("progression");
      expect(challenge.progressionSteps).toHaveLength(3);
      expect(challenge.sourceLabel).toBe("AI Coach Drill");
      // Step 1 is G13 -> verify G + B + F + E + A matches (5th D omitted)
      expect(evaluateChallenge(challenge, [43, 59, 64, 65, 69], 1).matched).toBe(
        true
      );
    });

    it("computes mastery scores smoothly from 0 to 100", () => {
      expect(computeMasteryScore(0, 0, 0)).toBe(0);
      expect(computeMasteryScore(1, 1, 1)).toBeGreaterThan(0);
      expect(computeMasteryScore(1, 1, 1)).toBeLessThan(35);
      expect(computeMasteryScore(10, 10, 6)).toBe(100);
    });
  });
});
