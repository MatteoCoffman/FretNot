import crypto from "node:crypto";
import {
  extractBearerToken,
  getCurrentUsageMonth,
  resolvePlanLimit,
  type AiUsageSnapshot,
} from "./geminiSecurity.js";

export interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const SECURE_TOKEN_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null =
  null;
let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecodeToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  return Buffer.from(normalized, "base64");
}

export function parseServiceAccount(
  raw: string | undefined
): ParsedServiceAccount | null {
  if (!raw || !raw.trim()) return null;
  let trimmed = raw.trim();
  // Strip accidental wrapping quotes from env copy/paste
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"') && !trimmed.startsWith('{"'))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  const tryParseJson = (text: string): ParsedServiceAccount | null => {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const projectId =
        (parsed.project_id as string | undefined) ??
        (parsed.projectId as string | undefined);
      const clientEmail =
        (parsed.client_email as string | undefined) ??
        (parsed.clientEmail as string | undefined);
      const privateKeyRaw =
        (parsed.private_key as string | undefined) ??
        (parsed.privateKey as string | undefined);

      if (!projectId || !clientEmail || !privateKeyRaw) {
        return null;
      }

      return {
        projectId: projectId.trim(),
        clientEmail: clientEmail.trim(),
        privateKey: privateKeyRaw.replace(/\\n/g, "\n"),
      };
    } catch {
      return null;
    }
  };

  // 1. Direct JSON string
  const direct = tryParseJson(trimmed);
  if (direct) return direct;

  // 2. Base64-encoded JSON string fallback
  try {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    return tryParseJson(decoded);
  } catch {
    return null;
  }
}

function requireServiceAccount(): ParsedServiceAccount {
  const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (!sa) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is missing or invalid on the server."
    );
  }
  return sa;
}

export function isFirebaseAdminConfigured(): boolean {
  return parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) !== null;
}

async function fetchGooglePublicCerts(
  forceRefresh = false
): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAtMs > now + 30_000) {
    return cachedCerts.certs;
  }

  const res = await fetch(SECURE_TOKEN_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certs (${res.status}).`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get("cache-control") ?? "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = {
    certs,
    expiresAtMs: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

export interface VerifiedUser {
  uid: string;
  email: string | null;
}

export function verifyIdTokenWithKey(
  token: string,
  projectId: string,
  publicKeyOrCert: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): VerifiedUser | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;

  try {
    header = JSON.parse(
      base64UrlDecodeToBuffer(headerB64).toString("utf8")
    ) as Record<string, unknown>;
    payload = JSON.parse(
      base64UrlDecodeToBuffer(payloadB64).toString("utf8")
    ) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (header.alg !== "RS256") return null;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;

  const sub = payload.sub;
  if (typeof sub !== "string" || sub.length === 0 || sub.length > 128) {
    return null;
  }

  const exp = payload.exp;
  const iat = payload.iat;
  if (typeof exp !== "number" || exp <= nowSec) return null;
  if (typeof iat !== "number" || iat > nowSec + 300) return null;
  if (
    typeof payload.auth_time === "number" &&
    payload.auth_time > nowSec + 300
  ) {
    return null;
  }

  try {
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = base64UrlDecodeToBuffer(signatureB64);
    if (!verifier.verify(publicKeyOrCert, signature)) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    uid: sub,
    email: typeof payload.email === "string" ? payload.email : null,
  };
}

export async function verifyBearerUser(
  authHeader: string | string[] | undefined
): Promise<VerifiedUser | null> {
  const token = extractBearerToken(authHeader);
  if (!token) return null;

  const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (!sa) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  let kid: string | undefined;
  try {
    const header = JSON.parse(
      base64UrlDecodeToBuffer(parts[0]).toString("utf8")
    ) as { kid?: unknown; alg?: unknown };
    if (header.alg !== "RS256" || typeof header.kid !== "string") {
      return null;
    }
    kid = header.kid;
  } catch {
    return null;
  }

  try {
    let certs = await fetchGooglePublicCerts(false);
    let certPem = certs[kid];
    if (!certPem) {
      certs = await fetchGooglePublicCerts(true);
      certPem = certs[kid];
    }
    if (!certPem) return null;

    return verifyIdTokenWithKey(token, sa.projectId, certPem);
  } catch {
    return null;
  }
}

async function getGoogleAccessToken(sa: ParsedServiceAccount): Promise<string> {
  const nowMs = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAtMs > nowMs + 60_000) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimB64 = base64UrlEncode(
    JSON.stringify({
      iss: sa.clientEmail,
      scope: DATASTORE_SCOPE,
      aud: GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${headerB64}.${claimB64}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signatureB64 = base64UrlEncode(signer.sign(sa.privateKey));
  const assertion = `${signingInput}.${signatureB64}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google OAuth token exchange failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("Google OAuth response missing access_token.");
  }

  cachedAccessToken = {
    token: data.access_token,
    expiresAtMs: nowMs + (data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
}

interface FirestoreBatchGetItem {
  found?: {
    name?: string;
    fields?: Record<string, FirestoreFieldValue>;
  };
  missing?: string;
}

function readIntField(
  fields: Record<string, FirestoreFieldValue> | undefined,
  key: string
): number {
  const val = fields?.[key];
  if (!val) return 0;
  if (typeof val.integerValue === "string") {
    const n = Number.parseInt(val.integerValue, 10);
    return Number.isFinite(n) ? Math.max(0, n) : 0;
  }
  if (typeof val.doubleValue === "number" && Number.isFinite(val.doubleValue)) {
    return Math.max(0, Math.floor(val.doubleValue));
  }
  return 0;
}

async function firestorePost<T>(
  url: string,
  accessToken: string,
  payload: unknown
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Firestore API error (${res.status}): ${detail}`);
  }

  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export interface QuotaCheckResult {
  allowed: boolean;
  usage: AiUsageSnapshot;
}

export async function checkAndIncrementAiQuota(
  uid: string
): Promise<QuotaCheckResult> {
  const sa = requireServiceAccount();
  const accessToken = await getGoogleAccessToken(sa);
  const month = getCurrentUsageMonth();

  const docsBase = `https://firestore.googleapis.com/v1/projects/${sa.projectId}/databases/(default)/documents`;
  const docPrefix = `projects/${sa.projectId}/databases/(default)/documents`;
  const subPath = `${docPrefix}/users/${uid}/billing/subscription`;
  const usagePath = `${docPrefix}/users/${uid}/usage/${month}`;

  const { transaction } = await firestorePost<{ transaction: string }>(
    `${docsBase}:beginTransaction`,
    accessToken,
    { options: { readWrite: {} } }
  );

  try {
    const results = await firestorePost<FirestoreBatchGetItem[]>(
      `${docsBase}:batchGet`,
      accessToken,
      {
        documents: [subPath, usagePath],
        transaction,
      }
    );

    const subItem = results.find((r) => r.found?.name === subPath);
    const usageItem = results.find((r) => r.found?.name === usagePath);

    const subStatus = subItem?.found?.fields?.status?.stringValue;
    const { plan, limit } = resolvePlanLimit(
      subStatus ? { status: subStatus } : null
    );
    const currentUsed = readIntField(usageItem?.found?.fields, "aiCalls");

    if (currentUsed >= limit) {
      await firestorePost(`${docsBase}:rollback`, accessToken, {
        transaction,
      }).catch(() => {});
      return {
        allowed: false,
        usage: {
          plan,
          used: currentUsed,
          limit,
          month,
        },
      };
    }

    const nextUsed = currentUsed + 1;
    await firestorePost(`${docsBase}:commit`, accessToken, {
      transaction,
      writes: [
        {
          update: {
            name: usagePath,
            fields: {
              aiCalls: { integerValue: String(nextUsed) },
              plan: { stringValue: plan },
              limit: { integerValue: String(limit) },
              month: { stringValue: month },
              updatedAt: { timestampValue: new Date().toISOString() },
            },
          },
        },
      ],
    });

    return {
      allowed: true,
      usage: {
        plan,
        used: nextUsed,
        limit,
        month,
      },
    };
  } catch (err) {
    await firestorePost(`${docsBase}:rollback`, accessToken, {
      transaction,
    }).catch(() => {});
    throw err;
  }
}

export async function refundAiQuotaCall(
  uid: string,
  month: string
): Promise<void> {
  try {
    const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!sa) return;
    const accessToken = await getGoogleAccessToken(sa);

    const docsBase = `https://firestore.googleapis.com/v1/projects/${sa.projectId}/databases/(default)/documents`;
    const usagePath = `projects/${sa.projectId}/databases/(default)/documents/users/${uid}/usage/${month}`;

    const { transaction } = await firestorePost<{ transaction: string }>(
      `${docsBase}:beginTransaction`,
      accessToken,
      { options: { readWrite: {} } }
    );

    const results = await firestorePost<FirestoreBatchGetItem[]>(
      `${docsBase}:batchGet`,
      accessToken,
      {
        documents: [usagePath],
        transaction,
      }
    );

    const existing = results.find((r) => r.found?.name === usagePath)?.found;
    const current = readIntField(existing?.fields, "aiCalls");
    if (!existing || current <= 0) {
      await firestorePost(`${docsBase}:rollback`, accessToken, {
        transaction,
      }).catch(() => {});
      return;
    }

    await firestorePost(`${docsBase}:commit`, accessToken, {
      transaction,
      writes: [
        {
          update: {
            name: usagePath,
            fields: {
              ...(existing.fields ?? {}),
              aiCalls: { integerValue: String(current - 1) },
              updatedAt: { timestampValue: new Date().toISOString() },
            },
          },
        },
      ],
    });
  } catch {
    // Best-effort refund; never mask the upstream error
  }
}
