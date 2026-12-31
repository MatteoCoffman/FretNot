import { describe, expect, it } from "vitest";
import {
  getVoicingPresetsForKey,
  VOICING_KEYS,
  VOICING_STYLE_PACKS,
} from "./voicingPresets";

describe("voicingPresets", () => {
  it("generates 8 key-accurate presets with Roman numerals for every key and style pack", () => {
    for (const pack of VOICING_STYLE_PACKS) {
      for (const key of VOICING_KEYS) {
        const presets = getVoicingPresetsForKey(key, pack.id);
        expect(presets).toHaveLength(8);
        for (const p of presets) {
          expect(p.symbol.length).toBeGreaterThan(0);
          expect(p.roman.length).toBeGreaterThan(0);
          expect(p.vibe.length).toBeGreaterThan(0);
          expect(p.midis.length).toBeGreaterThanOrEqual(4);
          // All transposed voicings stay comfortably inside standard piano range
          expect(Math.min(...p.midis)).toBeGreaterThanOrEqual(34);
          expect(Math.max(...p.midis)).toBeLessThanOrEqual(82);
        }
      }
    }
  });

  it("transposes Jazz pack accurately into G major and F major with proper enharmonics", () => {
    const gJazz = getVoicingPresetsForKey("G", "jazz");
    expect(gJazz.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "I:Gmaj7",
      "ii:Am9",
      "V:D13",
      "vi:Em11",
      "#i°7:G#dim7",
      "IV:Cmaj7#11",
      "bVII:F9sus4",
      "V/vi:B7#9",
    ]);

    const fJazz = getVoicingPresetsForKey("F", "jazz");
    expect(fJazz.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "I:Fmaj7",
      "ii:Gm9",
      "V:C13",
      "vi:Dm11",
      "#i°7:F#dim7",
      "IV:Bbmaj7#11",
      "bVII:Eb9sus4",
      "V/vi:A7#9",
    ]);
  });
});
