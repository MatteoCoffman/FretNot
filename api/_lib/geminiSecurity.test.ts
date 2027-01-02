import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseServiceAccount, verifyIdTokenWithKey } from "./firebaseAdmin";
import {
  FREE_MONTHLY_AI_CALLS,
  MAX_PROMPT_CHARS,
  PRO_MONTHLY_AI_CALLS,
  extractBearerToken,
  getCurrentUsageMonth,
  getGeminiModelChain,
  isRetryableGeminiError,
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

  it("builds deduplicated Gemini fallback model chain and identifies retryable overload errors", () => {
    expect(getGeminiModelChain({})).toEqual([
      "gemini-3.5-flash",
      "gemini-2.5-flash",
      "gemini-3.5-flash-lite",
    ]);
    expect(
      getGeminiModelChain({
        GEMINI_MODEL: "gemini-2.5-flash",
        GEMINI_FALLBACK_MODELS: "gemini-3.5-flash-lite, gemini-2.5-flash",
      })
    ).toEqual(["gemini-2.5-flash", "gemini-3.5-flash-lite"]);

    expect(isRetryableGeminiError(503, "Model is overloaded")).toBe(true);
    expect(isRetryableGeminiError(404, "Model not found")).toBe(true);
    expect(isRetryableGeminiError(429, "High demand — try again later")).toBe(true);
    expect(isRetryableGeminiError(429, "Quota exceeded for project")).toBe(false);
    expect(isRetryableGeminiError(400, "Invalid request")).toBe(false);
  });
});

function signTestJwt(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  header: Record<string, unknown> = { alg: "RS256", kid: "test-key" }
): string {
  const b64u = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), "utf8")
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  const signingInput = `${b64u(header)}.${b64u(payload)}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const sig = signer
    .sign(privateKeyPem)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${signingInput}.${sig}`;
}

describe("firebaseAdmin native RS256 verification & service account parsing", () => {
  it("parses raw and base64-encoded service account JSON", () => {
    const rawJson = JSON.stringify({
      project_id: "theorycoach-e003e",
      client_email: "firebase-adminsdk@theorycoach-e003e.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n",
    });

    const parsedDirect = parseServiceAccount(rawJson);
    expect(parsedDirect?.projectId).toBe("theorycoach-e003e");
    expect(parsedDirect?.privateKey).toContain("\nABC\n");

    const b64 = Buffer.from(rawJson, "utf8").toString("base64");
    const parsedB64 = parseServiceAccount(b64);
    expect(parsedB64?.clientEmail).toBe(
      "firebase-adminsdk@theorycoach-e003e.iam.gserviceaccount.com"
    );
  });

  it("verifies valid RS256 Firebase ID tokens and rejects expired or wrong-audience tokens", () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    const nowSec = 1_800_000_000;
    const validToken = signTestJwt(
      {
        aud: "theorycoach-e003e",
        iss: "https://securetoken.google.com/theorycoach-e003e",
        sub: "user-123",
        email: "player@example.com",
        iat: nowSec - 60,
        exp: nowSec + 3600,
      },
      privateKey
    );

    expect(
      verifyIdTokenWithKey(validToken, "theorycoach-e003e", publicKey, nowSec)
    ).toEqual({
      uid: "user-123",
      email: "player@example.com",
    });

    // Wrong project audience
    expect(
      verifyIdTokenWithKey(validToken, "other-project", publicKey, nowSec)
    ).toBeNull();

    // Expired token
    expect(
      verifyIdTokenWithKey(validToken, "theorycoach-e003e", publicKey, nowSec + 4000)
    ).toBeNull();
  });
});
