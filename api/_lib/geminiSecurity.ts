export const MAX_PROMPT_CHARS = 8000;
export const FREE_MONTHLY_AI_CALLS = 5;
export const PRO_MONTHLY_AI_CALLS = 500;

export const DEFAULT_ALLOWED_ORIGINS = ["https://fret-not.vercel.app"];

export type AiPlanTier = "free" | "pro";

export interface AiUsageSnapshot {
  plan: AiPlanTier;
  used: number;
  limit: number;
  month: string;
}

export function getCurrentUsageMonth(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function isLocalhostOrigin(origin: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

export function parseAllowedOrigins(
  env: Record<string, string | undefined>
): string[] {
  const origins = new Set<string>(DEFAULT_ALLOWED_ORIGINS);

  const rawCors = env.CORS_ORIGIN ?? "";
  for (const part of rawCors.split(",")) {
    const cleaned = normalizeOrigin(part);
    if (cleaned && cleaned !== "*") {
      origins.add(cleaned);
    }
  }

  if (env.APP_URL) {
    const cleaned = normalizeOrigin(env.APP_URL);
    if (cleaned && cleaned !== "*") {
      origins.add(cleaned);
    }
  }

  // Allow Vercel preview deployment URLs when VERCEL_URL is present
  if (env.VERCEL_URL) {
    const vercelHost = env.VERCEL_URL.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
    if (vercelHost) {
      origins.add(`https://${vercelHost}`);
    }
  }

  return Array.from(origins);
}

export function resolveAllowedCorsOrigin(
  requestOrigin: string | string[] | undefined,
  env: Record<string, string | undefined>
): string | null {
  const raw = Array.isArray(requestOrigin) ? requestOrigin[0] : requestOrigin;
  if (!raw || typeof raw !== "string") return null;

  const normalized = normalizeOrigin(raw);
  if (!normalized) return null;

  const allowed = parseAllowedOrigins(env);
  if (allowed.includes(normalized)) {
    return normalized;
  }

  // Allow localhost origins only outside production
  if (env.VERCEL_ENV !== "production" && isLocalhostOrigin(normalized)) {
    return normalized;
  }

  return null;
}

export function extractBearerToken(
  authHeader: string | string[] | undefined
): string | null {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!raw || typeof raw !== "string") return null;
  const match = raw.trim().match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

export type PromptValidationResult =
  | { ok: true; prompt: string }
  | { ok: false; code: "MISSING_PROMPT" | "PROMPT_TOO_LONG"; error: string };

export function validatePrompt(body: unknown): PromptValidationResult {
  let rawPrompt: unknown;
  if (typeof body === "string") {
    rawPrompt = body;
  } else if (body && typeof body === "object" && "prompt" in body) {
    rawPrompt = (body as { prompt?: unknown }).prompt;
  }

  if (typeof rawPrompt !== "string" || rawPrompt.trim().length === 0) {
    return {
      ok: false,
      code: "MISSING_PROMPT",
      error: "Missing prompt.",
    };
  }

  const trimmed = rawPrompt.trim();
  if (trimmed.length > MAX_PROMPT_CHARS) {
    return {
      ok: false,
      code: "PROMPT_TOO_LONG",
      error: `Prompt exceeds the ${MAX_PROMPT_CHARS}-character limit.`,
    };
  }

  return { ok: true, prompt: trimmed };
}

export function resolvePlanLimit(
  subscriptionData: Record<string, unknown> | undefined | null
): { plan: AiPlanTier; limit: number } {
  const status =
    typeof subscriptionData?.status === "string"
      ? subscriptionData.status.toLowerCase()
      : "";
  if (status === "active" || status === "trialing") {
    return { plan: "pro", limit: PRO_MONTHLY_AI_CALLS };
  }
  return { plan: "free", limit: FREE_MONTHLY_AI_CALLS };
}

export const DEFAULT_PRIMARY_MODEL = "gemini-3.5-flash";
export const DEFAULT_FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
];

export function getGeminiModelChain(
  env: Record<string, string | undefined>
): string[] {
  const primary = env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const customFallbacks = (env.GEMINI_FALLBACK_MODELS ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const chain = [
    primary,
    ...(customFallbacks.length > 0 ? customFallbacks : DEFAULT_FALLBACK_MODELS),
  ];

  return Array.from(new Set(chain));
}

export function isRetryableGeminiError(
  status: number,
  bodyText: string
): boolean {
  if (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    status === 500 ||
    status === 404
  ) {
    return true;
  }
  if (status === 429) {
    const lower = bodyText.toLowerCase();
    return (
      lower.includes("high demand") ||
      lower.includes("overloaded") ||
      lower.includes("try again") ||
      lower.includes("temporarily unavailable")
    );
  }
  return false;
}
