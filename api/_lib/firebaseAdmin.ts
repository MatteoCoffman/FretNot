import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import {
  FieldValue,
  getFirestore,
  type Firestore,
} from "firebase-admin/firestore";
import {
  extractBearerToken,
  getCurrentUsageMonth,
  resolvePlanLimit,
  type AiUsageSnapshot,
} from "./geminiSecurity.js";

let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();

  const tryParseJson = (text: string): ServiceAccount | null => {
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
        projectId,
        clientEmail,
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

export function isFirebaseAdminConfigured(): boolean {
  return parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) !== null;
}

function getAdminApp(): App {
  if (cachedApp) return cachedApp;
  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    return cachedApp;
  }

  const serviceAccount = parseServiceAccount(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  );
  if (!serviceAccount) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is missing or invalid on the server."
    );
  }

  cachedApp = initializeApp({
    credential: cert(serviceAccount),
  });
  return cachedApp;
}

export function getAdminAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(getAdminApp());
  }
  return cachedAuth;
}

export function getAdminDb(): Firestore {
  if (!cachedDb) {
    cachedDb = getFirestore(getAdminApp());
  }
  return cachedDb;
}

export interface VerifiedUser {
  uid: string;
  email: string | null;
}

export async function verifyBearerUser(
  authHeader: string | string[] | undefined
): Promise<VerifiedUser | null> {
  const token = extractBearerToken(authHeader);
  if (!token) return null;

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
    };
  } catch {
    return null;
  }
}

export interface QuotaCheckResult {
  allowed: boolean;
  usage: AiUsageSnapshot;
}

export async function checkAndIncrementAiQuota(
  uid: string
): Promise<QuotaCheckResult> {
  const db = getAdminDb();
  const month = getCurrentUsageMonth();
  const subRef = db
    .collection("users")
    .doc(uid)
    .collection("billing")
    .doc("subscription");
  const usageRef = db
    .collection("users")
    .doc(uid)
    .collection("usage")
    .doc(month);

  return db.runTransaction(async (tx) => {
    const [subSnap, usageSnap] = await Promise.all([
      tx.get(subRef),
      tx.get(usageRef),
    ]);

    const { plan, limit } = resolvePlanLimit(
      subSnap.exists ? (subSnap.data() as Record<string, unknown>) : null
    );
    const currentUsedRaw = usageSnap.exists ? usageSnap.data()?.aiCalls : 0;
    const currentUsed =
      typeof currentUsedRaw === "number" && Number.isFinite(currentUsedRaw)
        ? Math.max(0, Math.floor(currentUsedRaw))
        : 0;

    if (currentUsed >= limit) {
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
    tx.set(
      usageRef,
      {
        aiCalls: nextUsed,
        plan,
        limit,
        month,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return {
      allowed: true,
      usage: {
        plan,
        used: nextUsed,
        limit,
        month,
      },
    };
  });
}

export async function refundAiQuotaCall(
  uid: string,
  month: string
): Promise<void> {
  try {
    const db = getAdminDb();
    const usageRef = db
      .collection("users")
      .doc(uid)
      .collection("usage")
      .doc(month);

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(usageRef);
      if (!snap.exists) return;
      const current = snap.data()?.aiCalls;
      if (typeof current === "number" && current > 0) {
        tx.update(usageRef, {
          aiCalls: current - 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });
  } catch {
    // Best-effort refund; never mask the upstream error
  }
}
