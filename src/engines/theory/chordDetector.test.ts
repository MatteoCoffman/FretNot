import { describe, expect, it } from "vitest";
import { detectChordFromMidi } from "./chordDetector";
import { formatSlashLabel } from "./chordDetection";
import { findPlayableVoicings, isPlayableLayout } from "./voicing";
import { buildChordToneRoleMap } from "./chordToneRoles";

describe("detectChordFromMidi", () => {
  it("returns empty state for empty array", () => {
    const res = detectChordFromMidi([]);
    expect(res.symbol).toBeNull();
    expect(res.root).toBeNull();
    expect(res.bassNote).toBeNull();
    expect(res.notes).toEqual([]);
    expect(res.toneRoles.size).toBe(0);
  });

  it("handles a single MIDI note", () => {
    const res = detectChordFromMidi([60]);
    expect(res.symbol).toBeNull();
    expect(res.root).toBe("C");
    expect(res.bassNote).toBe("C");
    expect(res.notes).toEqual(["C4"]);
    expect(res.toneRoles.get(60)?.role).toBe("root");
  });

  it("detects C major triad and assigns root, Maj 3, 5th roles", () => {
    const res = detectChordFromMidi([60, 64, 67]);
    expect(res.symbol).toBe("C");
    expect(res.root).toBe("C");
    expect(res.bassNote).toBe("C");
    expect(res.toneRoles.get(60)?.role).toBe("root");
    expect(res.toneRoles.get(64)?.role).toBe("thirdMajor");
    expect(res.toneRoles.get(67)?.role).toBe("fifth");
  });

  it("detects first inversion slash chord C/E", () => {
    const res = detectChordFromMidi([52, 60, 67]); // E3, C4, G4
    expect(res.symbol).toBe("C/E");
    expect(res.root).toBe("C");
    expect(res.bassNote).toBe("E");
    expect(res.toneRoles.get(52)?.role).toBe("thirdMajor");
    expect(res.toneRoles.get(60)?.role).toBe("root");
  });

  it("detects jazz 7th and 9th chords with compound interval roles", () => {
    // D3 (50), F3 (53), A3 (57), C4 (60), E4 (64) -> Dm9
    const res = detectChordFromMidi([50, 53, 57, 60, 64]);
    expect(res.root).toBe("D");
    expect(res.symbol).toMatch(/^Dm9/);
    expect(res.toneRoles.get(50)?.role).toBe("root");
    expect(res.toneRoles.get(53)?.role).toBe("thirdMinor");
    expect(res.toneRoles.get(60)?.role).toBe("seventhMinor");
    expect(res.toneRoles.get(64)?.role).toBe("ninthMajor");
  });

  it("deduplicates repeated MIDI notes and orders from lowest to highest", () => {
    const res = detectChordFromMidi([67, 60, 64, 60]);
    expect(res.notes).toEqual(["C4", "E4", "G4"]);
    expect(res.symbol).toBe("C");
  });
});

describe("ported FretNot theory helpers", () => {
  it("formats slash chord labels cleanly", () => {
    expect(formatSlashLabel("C", "C", "E")).toBe("C/E");
    expect(formatSlashLabel("C", "C", "C")).toBe("C");
    expect(formatSlashLabel("C/E", "C", "E")).toBe("C/E");
  });

  it("finds playable guitar voicings for C major within 5-fret stretch", () => {
    const voicings = findPlayableVoicings(["C", "E", "G"]);
    expect(voicings.length).toBeGreaterThan(0);
    expect(isPlayableLayout(voicings[0])).toBe(true);
  });

  it("builds chord tone role maps for extended chords", () => {
    const map = buildChordToneRoleMap("Cmaj7");
    expect(map.get(0)).toBe("root");
    expect(map.get(4)).toBe("thirdMajor");
    expect(map.get(7)).toBe("fifth");
    expect(map.get(11)).toBe("seventhMajor");
  });
});
