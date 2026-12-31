import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../engines/coach/geminiClient", () => ({
  generateGeminiContent: vi.fn(),
  parseJsonResponse: vi.fn((text: string) => {
    try {
      return JSON.parse(text.replace(/```json/gi, "").replace(/```/g, "").trim());
    } catch {
      return null;
    }
  }),
}));

import { generateGeminiContent } from "../../engines/coach/geminiClient";
import {
  fetchChordInsight,
  fetchPracticePrompt,
  fetchProgressionSuggestions,
} from "./fretnotAiService";

const mockGenerate = vi.mocked(generateGeminiContent);

const sampleSummary = {
  label: "Emaj7",
  notes: ["E", "G#", "B", "D#"],
  frets: [
    { string: "E", fret: 0 },
    { string: "B", fret: 0 },
    { string: "G", fret: 1 },
    { string: "D", fret: 1 },
    { string: "A", fret: 2 },
    { string: "E", fret: 0 },
  ],
};

describe("fretnotAiService", () => {
  beforeEach(() => {
    mockGenerate.mockReset();
  });

  it("parses structured chord insight JSON with tips", async () => {
    mockGenerate.mockResolvedValueOnce(
      JSON.stringify({
        insight: "Lush open-position major 7th voicing.",
        tips: ["Keep the D# clean on the D string", "Strum softly from low E"],
      })
    );

    const result = await fetchChordInsight(sampleSummary);
    expect(result.insight).toBe("Lush open-position major 7th voicing.");
    expect(result.tips).toHaveLength(2);
  });

  it("falls back to raw text when chord insight is not JSON", async () => {
    mockGenerate.mockResolvedValueOnce("Warm open voicing.");
    const result = await fetchChordInsight(sampleSummary);
    expect(result.insight).toBe("Warm open voicing.");
    expect(result.tips).toEqual([]);
  });

  it("parses progression reharmonization suggestions", async () => {
    mockGenerate.mockResolvedValueOnce(
      JSON.stringify({
        suggestions: [
          { name: "C#m7", reason: "Relative minor keeps common tones." },
          { name: "Amaj7", reason: "Smooth IVmaj7 lift." },
        ],
      })
    );

    const suggestions = await fetchProgressionSuggestions([sampleSummary]);
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0].name).toBe("C#m7");
  });

  it("parses practice assignment prompt", async () => {
    mockGenerate.mockResolvedValueOnce(
      JSON.stringify({
        prompt: "Arpeggiate at 72 BPM focusing on clean finger arches.",
      })
    );

    const prompt = await fetchPracticePrompt(sampleSummary);
    expect(prompt).toContain("72 BPM");
  });
});
