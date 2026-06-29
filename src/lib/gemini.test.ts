import { describe, expect, it } from "vitest";
import {
  AI_UNAVAILABLE_MESSAGE,
  formatAiErrorForUser,
  GEMINI_BUSY_MESSAGE,
} from "./gemini";

describe("formatAiErrorForUser", () => {
  it("maps Gemini high-demand errors to a Google-side message", () => {
    const googleMessage =
      "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.";

    expect(formatAiErrorForUser(503, googleMessage)).toBe(GEMINI_BUSY_MESSAGE);
    expect(formatAiErrorForUser(429, googleMessage)).toBe(GEMINI_BUSY_MESSAGE);
  });

  it("maps quota errors to the credits message", () => {
    expect(
      formatAiErrorForUser(429, "You exceeded your current quota, please check your plan.")
    ).toBe(AI_UNAVAILABLE_MESSAGE);
    expect(formatAiErrorForUser(403, "Quota exceeded for metric")).toBe(
      AI_UNAVAILABLE_MESSAGE
    );
  });

  it("maps missing API route HTML 404 to a generic unavailable message", () => {
    expect(
      formatAiErrorForUser(404, "<!DOCTYPE html><html>Not found</html>")
    ).toBe("AI features aren't available right now. Please try again later.");
  });

  it("maps server errors to a generic unavailable message", () => {
    expect(
      formatAiErrorForUser(500, "GEMINI_API_KEY is not configured on the server")
    ).toBe("AI features aren't available right now. Please try again later.");
  });

  it("passes through other errors unchanged", () => {
    expect(formatAiErrorForUser(400, "API key not valid.")).toBe(
      "API key not valid."
    );
  });
});
