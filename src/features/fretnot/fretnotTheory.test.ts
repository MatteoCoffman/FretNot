import { describe, expect, it } from "vitest";
import {
  findPlayableVoicingsWithMeta,
  isPlayableLayout,
} from "../../engines/theory/voicing";
import {
  STUDIO_SCALE_MODES,
  VOICING_KEYS,
  VOICING_STYLE_PACKS,
  getVoicingPresetsForKey,
} from "../../engines/theory/voicingPresets";
import {
  CHORD_QUALITIES,
  FRETNOT_VOICING_PRESETS,
  detectFretboardChords,
  getChordNotesFromSymbol,
  mapSymbolToQuality,
  selectedFretsToMidi,
  selectedFretsToNotes,
} from "./fretnotTheory";

describe("fretnotTheory", () => {
  it("detects open E major chord from standard guitar frets [0,0,1,2,2,0]", () => {
    const notes = selectedFretsToNotes([0, 0, 1, 2, 2, 0]);
    const result = detectFretboardChords(notes);
    expect(result.lowestPitchNote?.note).toBe("E");
    expect(result.uniqueNotes).toEqual(expect.arrayContaining(["E", "G#", "B"]));
    expect(result.detectedChords[0]).toMatch(/^E(M|maj)?$/);
  });

  it("formats slash/inversion chord labels when bass note is not root", () => {
    // C/E: open E4(0), C4(1 on B), G3(0), E3(2 on D), C3(3 on A), E2(0 on low E)
    const notes = selectedFretsToNotes([0, 1, 0, 2, 3, 0]);
    const result = detectFretboardChords(notes);
    expect(result.lowestPitchNote?.note).toBe("E");
    expect(result.detectedChords.some((label) => label.includes("/E"))).toBe(
      true
    );
  });

  it("maps chord symbols to roots and FretNot qualities including 6ths, m7b5, dim7, extensions", () => {
    expect(mapSymbolToQuality("Cmaj7")?.quality?.id).toBe("maj7");
    expect(mapSymbolToQuality("Dm7b5")?.quality?.id).toBe("m7b5");
    expect(mapSymbolToQuality("F#dim7")?.quality?.id).toBe("dim7");
    expect(mapSymbolToQuality("G13")?.quality?.id).toBe("13");
    expect(mapSymbolToQuality("Am6")?.quality?.id).toBe("m6");
    expect(mapSymbolToQuality("Bb7b9")?.root).toBe("A#");
    expect(mapSymbolToQuality("Bb7b9")?.quality?.id).toBe("7b9");
  });

  it("resolves chord notes from symbol including custom qualities", () => {
    const notes = getChordNotesFromSymbol("Amaj7");
    expect(notes).toEqual(["A", "C#", "E", "G#"]);
    const mb6 = getChordNotesFromSymbol("Amb6");
    expect(mb6).toEqual(["A", "C", "E", "F"]);
  });

  it("converts selected frets into low-to-high MIDI notes for natural guitar strumming", () => {
    // Open E major [0, 0, 1, 2, 2, 0] -> low E2(40), B2(47), E3(52), G#3(56), B3(59), E4(64)
    const midis = selectedFretsToMidi([0, 0, 1, 2, 2, 0]);
    expect(midis).toEqual([40, 47, 52, 56, 59, 64]);
  });

  it("exposes all essential FretNot v1 chord qualities", () => {
    const ids = CHORD_QUALITIES.map((q) => q.id);
    for (const expected of [
      "maj",
      "min",
      "7",
      "9",
      "13",
      "7b9",
      "maj7",
      "maj6",
      "maj9",
      "maj13",
      "m7",
      "m9",
      "m11",
      "m13",
      "m6",
      "mb6",
      "m7b5",
      "dim",
      "dim7",
      "aug",
      "sus2",
      "sus4",
    ]) {
      expect(ids).toContain(expected);
    }
  });

  it("maps every Instant Voicing Preset to a standard human-playable first voicing", () => {
    expect(FRETNOT_VOICING_PRESETS.length).toBeGreaterThanOrEqual(8);
    for (const preset of FRETNOT_VOICING_PRESETS) {
      const mapped = mapSymbolToQuality(preset.symbol);
      expect(mapped?.root, `root for ${preset.symbol}`).toBeTruthy();
      expect(mapped?.quality, `quality for ${preset.symbol}`).toBeTruthy();

      const notes = getChordNotesFromSymbol(preset.symbol);
      expect(notes.length, `notes for ${preset.symbol}`).toBeGreaterThanOrEqual(3);

      const voicings = findPlayableVoicingsWithMeta(notes, {
        chordSymbol: preset.symbol,
      });
      expect(
        voicings.length,
        `playable guitar voicings for ${preset.symbol}`
      ).toBeGreaterThan(0);
      expect(
        voicings[0].tier,
        `first voicing tier for ${preset.symbol}`
      ).toBe("standard");
      expect(
        voicings.every((v) => isPlayableLayout(v.layout)),
        `all voicings human-playable for ${preset.symbol}`
      ).toBe(true);
    }
  });

  it("ranks standard open/movable voicings first for classic guitar chords", () => {
    for (const symbol of ["C", "G", "Am", "Dm", "E", "Fmaj7", "Dsus4", "Asus2"]) {
      const notes = getChordNotesFromSymbol(symbol);
      const voicings = findPlayableVoicingsWithMeta(notes, {
        chordSymbol: symbol,
      });
      expect(voicings.length, `voicings for ${symbol}`).toBeGreaterThan(0);
      expect(voicings[0].tier, `standard tier for ${symbol}`).toBe("standard");
      expect(isPlayableLayout(voicings[0].layout)).toBe(true);
    }
  });

  it(
    "maps every mode and style pack voicing across all 12 keys to playable guitar voicings",
    () => {
      const checkedSymbols = new Set<string>();
      for (const mode of STUDIO_SCALE_MODES) {
        for (const pack of VOICING_STYLE_PACKS) {
          for (const key of VOICING_KEYS) {
            const presets = getVoicingPresetsForKey(key, pack.id, mode.id);
            for (const preset of presets) {
              if (checkedSymbols.has(preset.symbol)) continue;
              checkedSymbols.add(preset.symbol);
              const notes = getChordNotesFromSymbol(preset.symbol);
              expect(
                notes.length,
                `notes for ${mode.id} ${pack.id} ${key} ${preset.symbol}`
              ).toBeGreaterThanOrEqual(3);
              const voicings = findPlayableVoicingsWithMeta(notes, {
                chordSymbol: preset.symbol,
              });
              expect(
                voicings.length,
                `playable guitar voicings for ${mode.id} ${pack.id} ${key} ${preset.symbol}`
              ).toBeGreaterThan(0);
            }
          }
        }
      }
      expect(checkedSymbols.size).toBeGreaterThan(150);
    },
    30000
  );
});
