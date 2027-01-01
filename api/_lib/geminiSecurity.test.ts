import { describe, expect, it } from "vitest";
import {
  FREE_MONTHLY_AI_CALLS,
  MAX_PROMPT_CHARS,
  PRO_MONTHLY_AI_CALLS,
  extractBearerToken,
  getCurrentUsageMonth,
  parseAllowedOrigins,
  resolveAllowedCorsOrigin,
  resolvePlanLimit,
  validatePrompt,
} from "./geminiSecurity";

describe("geminiSecurity CORS allowlist", () => {
  it("allows the production FretNot origin and blocks unknown origins", () => {
    const env = { VERCEL_ENV: "production" };
    expect(
      resolveAllowedCorsOrigin("https://fret-not.vercel.app", env)
    ).toBe("https://fret-not.vercel.app");
    expect(
      resolveAllowedCorsOrigin("https://fret-not.vercel.app/", env)
    ).toBe("https://fret-not.vercel.app");
    expect(resolveAllowedCorsOrigin("https://evil-site.example", env)).toBeNull();
  });

  it("never allows wildcard '*' even if CORS_ORIGIN is set to '*'", () => {
    const env = { VERCEL_ENV: "production", CORS_ORIGIN: "*" };
    expect(parseAllowedOrigins(env)).not.toContain("*");
    expect(resolveAllowedCorsOrigin("https://random-origin.test", env)).toBeNull();
  });

  it("supports comma-separated custom origins and Vercel preview URLs", () => {
    const env = {
      VERCEL_ENV: "preview",
      CORS_ORIGIN: "https://fretnot.app, https://www.fretnot.app/",
      VERCEL_URL: "fret-not-git-feat-matteo.vercel.app",
    };
    expect(resolveAllowedCorsOrigin("https://fretnot.app", env)).toBe(
      "https://fretnot.app"
    );
    expect(resolveAllowedCorsOrigin("https://www.fretnot.app", env)).toBe(
      "https://www.fretnot.app"
    );
    expect(
      resolveAllowedCorsOrigin(
        "https://fret-not-git-feat-matteo.vercel.app",
        env
      )
    ).toBe("https://fret-not-git-feat-matteo.vercel.app");
  });

  it("allows localhost only outside production", () => {
    expect(
      resolveAllowedCorsOrigin("http://localhost:5173", {
        VERCEL_ENV: "development",
      })
    ).toBe("http://localhost:5173");
    expect(
      resolveAllowedCorsOrigin("http://127.0.0.1:4173", {
        VERCEL_ENV: "preview",
      })
    ).toBe("http://127.0.0.1:4173");
    expect(
      resolveAllowedCorsOrigin("http://localhost:5173", {
        VERCEL_ENV: "production",
      })
    ).toBeNull();
  });
});

describe("geminiSecurity Bearer token & prompt validation", () => {
  it("extracts Bearer JWT tokens case-insensitively and rejects malformed headers", () => {
    expect(extractBearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(extractBearerToken("bearer   token-123  ")).toBe("token-123");
    expect(extractBearerToken("Basic dXNlcjpwYXNz")).toBeNull();
    expect(extractBearerToken("")).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it("accepts prompts up to MAX_PROMPT_CHARS and rejects empty or oversized prompts", () => {
    expect(validatePrompt({ prompt: "  Explain Dm9  " })).toEqual({
      ok: true,
      prompt: "Explain Dm9",
    });
    expect(validatePrompt({ prompt: "   " })).toMatchObject({
      ok: false,
      code: "MISSING_PROMPT",
    });
    expect(validatePrompt({})).toMatchObject({
      ok: false,
      code: "MISSING_PROMPT",
    });

    const atLimit = "a".repeat(MAX_PROMPT_CHARS);
    expect(validatePrompt({ prompt: atLimit }).ok).toBe(true);

    const overLimit = "a".repeat(MAX_PROMPT_CHARS + 1);
    expect(validatePrompt({ prompt: overLimit })).toMatchObject({
      ok: false,
      code: "PROMPT_TOO_LONG",
    });
  });
});

describe("geminiSecurity quota & plan resolution", () => {
  it("formats UTC usage months as YYYY-MM", () => {
    expect(getCurrentUsageMonth(new Date("2026-04-05T12:00:00Z"))).toBe(
      "2026-04"
    );
    expect(getCurrentUsageMonth(new Date("2026-12-31T23:59:59Z"))).toBe(
      "2026-12"
    );
  });

  it("assigns Free (5) vs Pro (500) limits based on subscription status", () => {
    expect(resolvePlanLimit(null)).toEqual({
      plan: "free",
      limit: FREE_MONTHLY_AI_CALLS,
    });
    expect(resolvePlanLimit({ status: "canceled" })).toEqual({
      plan: "free",
      limit: FREE_MONTHLY_AI_CALLS,
    });
    expect(resolvePlanLimit({ status: "active" })).toEqual({
      plan: "pro",
      limit: PRO_MONTHLY_AI_CALLS,
    });
    expect(resolvePlanLimit({ status: "trialing" })).toEqual({
      plan: "pro",
      limit: PRO_MONTHLY_AI_CALLS,
    });
  });
});
