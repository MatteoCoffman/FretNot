import { describe, expect, it } from "vitest";
import {
  STUDIO_SCALE_MODES,
  VOICING_KEYS,
  VOICING_STYLE_PACKS,
  getVoicingPaletteForKey,
  getVoicingPresetsForKey,
} from "./voicingPresets";

describe("voicingPresets", () => {
  it("generates ordered diatonic degrees + 4 color chords for every key, mode, and style pack", () => {
    for (const mode of STUDIO_SCALE_MODES) {
      const expectedDiatonic =
        mode.id === "minor pentatonic" ? 5 : mode.id === "blues" ? 6 : 7;

      for (const pack of VOICING_STYLE_PACKS) {
        for (const key of VOICING_KEYS) {
          const palette = getVoicingPaletteForKey(key, pack.id, mode.id);
          expect(palette.diatonic).toHaveLength(expectedDiatonic);
          expect(palette.color).toHaveLength(4);

          const all = getVoicingPresetsForKey(key, pack.id, mode.id);
          expect(all).toHaveLength(expectedDiatonic + 4);

          for (const p of palette.diatonic) {
            expect(p.category).toBe("diatonic");
            expect(p.symbol.length).toBeGreaterThan(0);
            expect(p.roman.length).toBeGreaterThan(0);
            expect(p.vibe.length).toBeGreaterThan(0);
            expect(p.midis.length).toBeGreaterThanOrEqual(4);
            expect(Math.min(...p.midis)).toBeGreaterThanOrEqual(31);
            expect(Math.max(...p.midis)).toBeLessThanOrEqual(84);
          }

          for (const p of palette.color) {
            expect(p.category).toBe("color");
            expect(p.symbol.length).toBeGreaterThan(0);
            expect(p.roman.length).toBeGreaterThan(0);
            expect(p.vibe.length).toBeGreaterThan(0);
            expect(p.midis.length).toBeGreaterThanOrEqual(4);
            expect(Math.min(...p.midis)).toBeGreaterThanOrEqual(31);
            expect(Math.max(...p.midis)).toBeLessThanOrEqual(84);
          }
        }
      }
    }
  });

  it("keeps strict 1→7 diatonic order across Major Jazz in G and F with genre color chords separated", () => {
    const gJazz = getVoicingPaletteForKey("G", "jazz", "major");
    expect(gJazz.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "I:Gmaj7",
      "ii:Am9",
      "iii:Bm7",
      "IV:Cmaj7#11",
      "V:D13",
      "vi:Em11",
      "viiø7:F#m7b5",
    ]);
    expect(gJazz.color.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "#i°7:G#dim7",
      "bVII:F9sus4",
      "V/vi:B7#9",
      "bII:Ab9",
    ]);

    const fJazz = getVoicingPaletteForKey("F", "jazz", "major");
    expect(fJazz.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "I:Fmaj7",
      "ii:Gm9",
      "iii:Am7",
      "IV:Bbmaj7#11",
      "V:C13",
      "vi:Dm11",
      "viiø7:Em7b5",
    ]);
    expect(fJazz.color.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "#i°7:F#dim7",
      "bVII:Eb9sus4",
      "V/vi:A7#9",
      "bII:Gb9",
    ]);
  });

  it("adapts strict 1→7 diatonic harmony + color chords across Dorian, Mixolydian, Harmonic Minor, Phrygian, and Locrian", () => {
    const dDorian = getVoicingPaletteForKey("D", "jazz", "dorian");
    expect(dDorian.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "i:Dm9",
      "ii:Em7",
      "bIII:Fmaj7",
      "IV:G13",
      "v:Am9",
      "viø7:Bm7b5",
      "bVII:Cmaj7",
    ]);

    const fMixo = getVoicingPaletteForKey("F", "jazz", "mixolydian");
    expect(fMixo.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "I:F13",
      "ii:Gm9",
      "iiiø7:Am7b5",
      "IV:Bbmaj7",
      "v:Cm9",
      "vi:Dm7",
      "bVII:Ebmaj7",
    ]);

    const aHarmMin = getVoicingPaletteForKey("A", "jazz", "harmonic minor");
    expect(aHarmMin.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "i:Am6",
      "iiø7:Bm7b5",
      "bIII+:Caug",
      "iv:Dm9",
      "V:E7b9",
      "bVI:Fmaj7",
      "vii°7:G#dim7",
    ]);

    const ePhrygian = getVoicingPaletteForKey("E", "jazz", "phrygian");
    expect(ePhrygian.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "i:Em7",
      "bII:Fmaj7",
      "bIII:G9",
      "iv:Am9",
      "vø7:Bm7b5",
      "bVI:Cmaj7",
      "bvii:Dm7",
    ]);

    const bLocrian = getVoicingPaletteForKey("B", "jazz", "locrian");
    expect(bLocrian.diatonic.map((p) => `${p.roman}:${p.symbol}`)).toEqual([
      "iø7:Bm7b5",
      "bII:Cmaj7",
      "biii:Dm9",
      "iv:Em7",
      "bV:Fmaj7#11",
      "bVI:G13",
      "bvii:Am9",
    ]);
  });
});
