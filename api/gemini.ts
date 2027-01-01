import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  checkAndIncrementAiQuota,
  isFirebaseAdminConfigured,
  refundAiQuotaCall,
  verifyBearerUser,
} from "./_lib/firebaseAdmin.js";
import {
  resolveAllowedCorsOrigin,
  validatePrompt,
} from "./_lib/geminiSecurity.js";

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

function applyCors(
  req: VercelRequest,
  res: VercelResponse
): { originBlocked: boolean } {
  const requestOrigin = req.headers.origin;
  const allowedOrigin = resolveAllowedCorsOrigin(requestOrigin, process.env);

  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    return { originBlocked: false };
  }

  return { originBlocked: Boolean(requestOrigin) };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  const { originBlocked } = applyCors(req, res);

  if (req.method === "OPTIONS") {
    if (originBlocked) {
      return res.status(403).json({
        error: "Origin not allowed.",
        code: "CORS_FORBIDDEN",
      });
    }
    return res.status(204).end();
  }

  if (originBlocked) {
    return res.status(403).json({
      error: "Origin not allowed.",
      code: "CORS_FORBIDDEN",
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res
      .status(500)
      .json({ error: "GEMINI_API_KEY is not configured on the server" });
  }

  if (!isFirebaseAdminConfigured()) {
    return res.status(503).json({
      error:
        "Server authentication is not configured yet (FIREBASE_SERVICE_ACCOUNT_JSON).",
      code: "AUTH_NOT_CONFIGURED",
    });
  }

  const verifiedUser = await verifyBearerUser(req.headers.authorization);
  if (!verifiedUser) {
    return res.status(401).json({
      error: "Sign in to use live AI Coach features (5 free calls/month).",
      code: "AUTH_REQUIRED",
    });
  }

  const validation = validatePrompt(req.body);
  if (!validation.ok) {
    return res.status(400).json({
      error: validation.error,
      code: validation.code,
    });
  }

  let quota;
  try {
    quota = await checkAndIncrementAiQuota(verifiedUser.uid);
  } catch (err) {
    return res.status(503).json({
      error:
        err instanceof Error
          ? `Unable to verify AI quota: ${err.message}`
          : "Unable to verify AI quota.",
      code: "QUOTA_CHECK_FAILED",
    });
  }

  if (!quota.allowed) {
    return res.status(429).json({
      error:
        quota.usage.plan === "pro"
          ? `You've reached your monthly fair-use AI limit (${quota.usage.limit} calls in ${quota.usage.month}). Offline Coach stays available anytime.`
          : `You've used all ${quota.usage.limit} free live AI calls for ${quota.usage.month}. Your counter resets next month — Offline Coach stays free and unlimited.`,
      code: "QUOTA_EXCEEDED",
      usage: quota.usage,
    });
  }

  const model = DEFAULT_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  let upstream: Response;
  try {
    upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: validation.prompt }] }],
        generationConfig: { temperature: 0.65 },
      }),
    });
  } catch (err) {
    await refundAiQuotaCall(verifiedUser.uid, quota.usage.month);
    return res.status(502).json({
      error:
        err instanceof Error ? err.message : "Failed to reach Gemini upstream.",
    });
  }

  if (!upstream.ok) {
    await refundAiQuotaCall(verifiedUser.uid, quota.usage.month);
    const message = await upstream.text();
    let detail = message || "Gemini request failed.";
    try {
      const parsed = JSON.parse(message) as {
        error?: { message?: string; status?: string };
      };
      if (parsed.error?.message) {
        detail = parsed.error.message;
      }
    } catch {
      // keep raw text
    }
    return res.status(upstream.status).json({
      error: detail,
      model,
      hint:
        upstream.status === 404
          ? `Model not found — check GEMINI_MODEL or use ${DEFAULT_MODEL}.`
          : upstream.status === 429
            ? "Quota or rate limit exceeded"
            : undefined,
    });
  }

  const data = (await upstream.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join(" ")
      .trim() ?? "";

  return res.status(200).json({
    text,
    usage: quota.usage,
  });
}
