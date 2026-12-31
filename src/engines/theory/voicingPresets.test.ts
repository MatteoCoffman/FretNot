import { describe, expect, it } from "vitest";
import {
  STUDIO_SCALE_MODES,
  VOICING_KEYS,
  VOICING_STYLE_PACKS,
  getVoicingPresetsForKey,
} from "./voicingPresets";

describe("voicingPresets", () => {
  it("generates 8 key- and mode-accurate presets with Roman numerals for every key, mode, and style pack", () => {
    for (const mode of STUDIO_SCALE_MODES) {
      for (const pack of VOICING_STYLE_PACKS) {
        for (const key of VOICING_KEYS) {
          const presets = getVoicingPresetsForKey(key, pack.id, mode.id);
          expect(presets).toHaveLength(8);
          for (const p of presets) {
            expect(p.symbol.length).toBeGreaterThan(0);
            expect(p.roman.length).toBeGreaterThan(0);
            expect(p.vibe.length).toBeGreaterThan(0);
            expect(p.midis.length).toBeGreaterThanOrEqual(4);
            // All transposed voicings stay comfortably inside standard piano range
            expect(Math.min(...p.midis)).toBeGreaterThanOrEqual(31);
            expect(Math.max(...p.midis)).toBeLessThanOrEqual(84);
          }
        }
      }
    }
  });

  it("transposes Jazz pack accurately into G major and F major with proper enharmonics", () => {
    const gJazz = getVoicingPresetsForKey("G", "jazz", "major");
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

    const fJazz = getVoicingPresetsForKey("F", "jazz", "major");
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

  it("adapts chords and Roman numerals authentically for D Dorian, F Mixolydian, and A Harmonic Minor", () => {
    const dDorian = getVoicingPresetsForKey("D", "jazz", "dorian");
    expect(dDorian.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "i:Dm9",
      "ii:Em7",
      "bIII:Fmaj7",
      "IV:G13",
      "v:Am9",
      "viø7:Bm7b5",
      "bVII:Cmaj7",
      "i6:Dm6",
    ]);

    const fMixo = getVoicingPresetsForKey("F", "jazz", "mixolydian");
    expect(fMixo.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "I:F13",
      "ii:Gm9",
      "iiiø7:Am7b5",
      "IV:Bbmaj7",
      "v:Cm9",
      "vi:Dm7",
      "bVII:Ebmaj7",
      "Isus:F9sus4",
    ]);

    const aHarmMin = getVoicingPresetsForKey("A", "jazz", "harmonic minor");
    expect(aHarmMin.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "i:Am6",
      "iiø7:Bm7b5",
      "bIII+:Caug",
      "iv:Dm9",
      "V:E7b9",
      "bVI:Fmaj7",
      "vii°7:G#dim7",
      "i9:Am9",
    ]);
  });
});
