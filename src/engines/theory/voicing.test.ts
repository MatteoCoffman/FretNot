import { Chord, Note } from "@tonaljs/tonal";
import { describe, expect, it } from "vitest";
import {
  chordPitchClasses,
  findPlayableVoicings,
  findPlayableVoicingsWithMeta,
  getNoteName,
  isPlayableLayout,
  normalizeNote,
  pickVoicing,
  pitchClass,
} from "./voicing";

// Helper matching standard guitarist tab order [str6..str1] -> internal [str1..str6]
const tab = (
  str6: number,
  str5: number,
  str4: number,
  str3: number,
  str2: number,
  str1: number
): number[] => [str1, str2, str3, str4, str5, str6];

const notesForChord = (root: string, intervals: string[]): string[] =>
  intervals.map((iv) => normalizeNote(Note.transpose(root, iv)));

describe("isPlayableLayout strict human-hand rules", () => {
  it("accepts classic open shapes, barres, and jazz grips", () => {
    expect(isPlayableLayout(tab(-1, 3, 2, 0, 1, 0))).toBe(true); // Open C
    expect(isPlayableLayout(tab(3, 2, 0, 0, 0, 3))).toBe(true); // Open G
    expect(isPlayableLayout(tab(-1, 0, 2, 0, 1, 0))).toBe(true); // Open Am7
    expect(isPlayableLayout(tab(-1, -1, 3, 2, 1, 0))).toBe(true); // Open Fmaj7
    expect(isPlayableLayout(tab(1, 3, 3, 2, 1, 1))).toBe(true); // F E-shape barre
    expect(isPlayableLayout(tab(-1, 2, 4, 4, 4, 2))).toBe(true); // B A-shape barre
    expect(isPlayableLayout(tab(-1, 3, 2, 4, 3, -1))).toBe(true); // Cmaj9
    expect(isPlayableLayout(tab(-1, 5, 3, 5, 5, -1))).toBe(true); // Dm9
    expect(isPlayableLayout(tab(3, -1, 3, 4, 5, -1))).toBe(true); // G13
    expect(isPlayableLayout(tab(2, -1, 1, 2, 1, -1))).toBe(true); // F#dim7
    expect(isPlayableLayout(tab(3, -1, 3, 3, 3, -1))).toBe(true); // Gm7
    expect(isPlayableLayout(tab(-1, 2, 3, 2, 3, -1))).toBe(true); // Bm7b5
    expect(isPlayableLayout(tab(0, 2, 0, 1, 0, 1))).toBe(true); // Open E7b9
  });

  it("rejects open-string + high-fret impossibilities (fret > 4 with any open string)", () => {
    expect(isPlayableLayout(tab(0, 12, 12, -1, -1, -1))).toBe(false);
    expect(isPlayableLayout(tab(-1, 0, 7, 7, 5, -1))).toBe(false);
    expect(isPlayableLayout(tab(-1, -1, 0, 5, 5, 5))).toBe(false);
  });

  it("enforces position-aware fret span (max span 3 when minFret <= 3, max span 4 upper neck)", () => {
    // Fret 1 to fret 5 (span 4 on low frets) MUST be rejected
    expect(isPlayableLayout(tab(-1, 1, 2, 5, -1, -1))).toBe(false);
    expect(isPlayableLayout(tab(1, -1, 2, 3, 5, -1))).toBe(false);
    expect(isPlayableLayout(tab(-1, 3, 5, 7, -1, -1))).toBe(false); // minFret 3, span 4

    // Upper neck (minFret >= 5) allows 4-fret span with <= 3 fingers
    expect(isPlayableLayout(tab(-1, 5, 7, 9, -1, -1))).toBe(true);
    // Upper neck rejects span > 4
    expect(isPlayableLayout(tab(-1, 5, 7, 10, -1, -1))).toBe(false);
  });

  it("rejects 2+ interior muted strings and disconnected string islands", () => {
    expect(isPlayableLayout(tab(3, -1, -1, 4, 5, -1))).toBe(false);
    expect(isPlayableLayout(tab(-1, 3, -1, 4, -1, 5))).toBe(false);
    expect(isPlayableLayout(tab(3, -1, -1, -1, -1, 3))).toBe(false);
    expect(isPlayableLayout(tab(3, -1, 4, -1, 5, -1))).toBe(false);
  });

  it("rejects barres that span across an open string or require 5+ fingers", () => {
    // Index barre at fret 1 on str6 & str2, but str1 is open (0) -> impossible
    expect(isPlayableLayout(tab(1, 3, 3, 2, 1, 0))).toBe(false);
    // 5 notes on 4 different frets (only 1 at minFret, no valid mini-barre) -> 5 fingers
    expect(isPlayableLayout(tab(5, 6, 7, 8, 7, -1))).toBe(false);
  });
});

describe("Two-tier standard-first voicing selection", () => {
  const STANDARD_CHECKS: Array<{
    symbol: string;
    notes: string[];
    expectedFirst?: number[];
  }> = [
    { symbol: "C", notes: ["C", "E", "G"], expectedFirst: tab(-1, 3, 2, 0, 1, 0) },
    { symbol: "G", notes: ["G", "B", "D"], expectedFirst: tab(3, 2, 0, 0, 0, 3) },
    { symbol: "Am", notes: ["A", "C", "E"], expectedFirst: tab(-1, 0, 2, 2, 1, 0) },
    { symbol: "Dm", notes: ["D", "F", "A"], expectedFirst: tab(-1, -1, 0, 2, 3, 1) },
    { symbol: "F", notes: ["F", "A", "C"], expectedFirst: tab(1, 3, 3, 2, 1, 1) },
    { symbol: "E", notes: ["E", "G#", "B"], expectedFirst: tab(0, 2, 2, 1, 0, 0) },
    { symbol: "Cmaj7", notes: ["C", "E", "G", "B"], expectedFirst: tab(-1, 3, 2, 0, 0, 0) },
    { symbol: "Cmaj9", notes: ["C", "E", "G", "B", "D"], expectedFirst: tab(-1, 3, 2, 4, 3, -1) },
    { symbol: "Dm9", notes: ["D", "F", "A", "C", "E"], expectedFirst: tab(-1, 5, 3, 5, 5, -1) },
    { symbol: "G13", notes: ["G", "B", "D", "F", "A", "E"], expectedFirst: tab(3, -1, 3, 4, 5, -1) },
    { symbol: "F#dim7", notes: ["F#", "A", "C", "D#"], expectedFirst: tab(2, -1, 1, 2, 1, -1) },
    { symbol: "Gm7", notes: ["G", "A#", "D", "F"], expectedFirst: tab(3, -1, 3, 3, 3, -1) },
    { symbol: "Am7", notes: ["A", "C", "E", "G"], expectedFirst: tab(-1, 0, 2, 0, 1, 0) },
    { symbol: "Fmaj7", notes: ["F", "A", "C", "E"], expectedFirst: tab(-1, -1, 3, 2, 1, 0) },
    { symbol: "E7b9", notes: ["E", "G#", "B", "D", "F"], expectedFirst: tab(0, 2, 0, 1, 0, 1) },
    { symbol: "Bm7b5", notes: ["B", "D", "F", "A"], expectedFirst: tab(-1, 2, 3, 2, 3, -1) },
    { symbol: "Dsus4", notes: ["D", "G", "A"], expectedFirst: tab(-1, -1, 0, 2, 3, 3) },
    { symbol: "Asus2", notes: ["A", "B", "E"], expectedFirst: tab(-1, 0, 2, 2, 0, 0) },
  ];

  it("returns recognizable tier:'standard' first voicings for common & jazz chords (with and without chordSymbol)", () => {
    for (const check of STANDARD_CHECKS) {
      const withSymbol = findPlayableVoicingsWithMeta(check.notes, {
        chordSymbol: check.symbol,
      });
      const withoutSymbol = findPlayableVoicingsWithMeta(check.notes);

      expect(withSymbol.length, `${check.symbol} withSymbol`).toBeGreaterThan(0);
      expect(withoutSymbol.length, `${check.symbol} withoutSymbol`).toBeGreaterThan(0);

      expect(withSymbol[0].tier, `${check.symbol} tier`).toBe("standard");
      expect(withoutSymbol[0].tier, `${check.symbol} inferred tier`).toBe("standard");

      if (check.expectedFirst) {
        expect(withSymbol[0].layout, `${check.symbol} first layout`).toEqual(
          check.expectedFirst
        );
        expect(withoutSymbol[0].layout, `${check.symbol} inferred layout`).toEqual(
          check.expectedFirst
        );
      }
    }
  });

  it("verifies EVERY returned voicing across all 22 chord qualities contains only valid chord tones and passes isPlayableLayout", () => {
    const ALL_22_QUALITIES: Array<{ id: string; intervals: string[] }> = [
      { id: "maj", intervals: ["1P", "3M", "5P"] },
      { id: "min", intervals: ["1P", "3m", "5P"] },
      { id: "sus2", intervals: ["1P", "2M", "5P"] },
      { id: "sus4", intervals: ["1P", "4P", "5P"] },
      { id: "dim", intervals: ["1P", "3m", "5d"] },
      { id: "aug", intervals: ["1P", "3M", "5A"] },
      { id: "7", intervals: ["1P", "3M", "5P", "7m"] },
      { id: "maj7", intervals: ["1P", "3M", "5P", "7M"] },
      { id: "m7", intervals: ["1P", "3m", "5P", "7m"] },
      { id: "dim7", intervals: ["1P", "3m", "5d", "6M"] },
      { id: "m7b5", intervals: ["1P", "3m", "5d", "7m"] },
      { id: "maj6", intervals: ["1P", "3M", "5P", "6M"] },
      { id: "m6", intervals: ["1P", "3m", "5P", "6M"] },
      { id: "mb6", intervals: ["1P", "3m", "5P", "6m"] },
      { id: "9", intervals: ["1P", "3M", "5P", "7m", "9M"] },
      { id: "13", intervals: ["1P", "3M", "5P", "7m", "9M", "13M"] },
      { id: "7b9", intervals: ["1P", "3M", "5P", "7m", "9m"] },
      { id: "maj9", intervals: ["1P", "3M", "5P", "7M", "9M"] },
      { id: "maj13", intervals: ["1P", "3M", "5P", "7M", "9M", "13M"] },
      { id: "m9", intervals: ["1P", "3m", "5P", "7m", "9M"] },
      { id: "m11", intervals: ["1P", "3m", "5P", "7m", "9M", "11P"] },
      { id: "m13", intervals: ["1P", "3m", "5P", "7m", "9M", "13M"] },
    ];

    const TEST_ROOTS = ["C", "E", "G", "A", "D", "F#"];

    for (const root of TEST_ROOTS) {
      for (const q of ALL_22_QUALITIES) {
        const notes = notesForChord(root, q.intervals);
        const pcs = chordPitchClasses(notes);
        const symbol = q.id === "maj" ? root : q.id === "min" ? `${root}m` : `${root}${q.id}`;
        const candidates = findPlayableVoicingsWithMeta(notes, { chordSymbol: symbol });

        expect(candidates.length, `${symbol} should have voicings`).toBeGreaterThan(0);
        expect(candidates[0].tier, `${symbol} first voicing should be standard`).toBe("standard");

        for (const c of candidates) {
          expect(isPlayableLayout(c.layout), `${symbol} (${c.label}) must be playable`).toBe(true);
          c.layout.forEach((fret, strIdx) => {
            if (fret >= 0) {
              const note = getNoteName(strIdx, fret);
              const pc = pitchClass(note);
              expect(
                pc !== null && pcs.has(pc),
                `${symbol} (${c.label}) string ${6 - strIdx} fret ${fret} (${note}) must belong to chord`
              ).toBe(true);
            }
          });
        }
      }
    }
  });

  it("transitions cleanly from standard tier to alternate tier without duplicates when cycling", () => {
    const candidates = findPlayableVoicingsWithMeta(["C", "E", "G"], {
      chordSymbol: "C",
    });

    const firstAlternateIdx = candidates.findIndex((c) => c.tier === "alternate");
    expect(firstAlternateIdx).toBeGreaterThan(0);

    // Every item before firstAlternateIdx is standard; every item from firstAlternateIdx onward is alternate
    for (let i = 0; i < candidates.length; i++) {
      expect(candidates[i].tier).toBe(
        i < firstAlternateIdx ? "standard" : "alternate"
      );
    }

    // Backwards-compatible findPlayableVoicings & pickVoicing match order
    const raw = findPlayableVoicings(["C", "E", "G"], { chordSymbol: "C" });
    expect(raw[0]).toEqual(candidates[0].layout);
    expect(pickVoicing(["C", "E", "G"], { variantIndex: 0, chordSymbol: "C" })).toEqual(
      candidates[0].layout
    );
    expect(pickVoicing(["C", "E", "G"], { variantIndex: 1, chordSymbol: "C" })).toEqual(
      candidates[1].layout
    );
  });

  it("works smoothly with Tonal Chord.get notes (including 5th-omitted chords)", () => {
    const cmaj9Notes = Chord.get("Cmaj9").notes;
    const candidates = findPlayableVoicingsWithMeta(cmaj9Notes, {
      chordSymbol: "Cmaj9",
    });
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].tier).toBe("standard");
    expect(candidates[0].layout).toEqual(tab(-1, 3, 2, 4, 3, -1));
  });
});
