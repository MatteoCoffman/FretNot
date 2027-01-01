import { getFirebaseAuth, isFirebaseConfigured } from '../auth/firebaseConfig';
import { useAuthStore, type AiUsageInfo } from '../../store/useAuthStore';

const proxyUrl = import.meta.env.VITE_GEMINI_PROXY_URL ?? '/api/gemini';

export const AI_UNAVAILABLE_MESSAGE =
  "Oops, we're out of credits today! Check back soon for AI feature access.";

export const GEMINI_BUSY_MESSAGE =
  "Google's Gemini AI is temporarily overloaded. FretNot is working fine — please try again in a few minutes.";

export const AI_AUTH_REQUIRED_MESSAGE =
  'Sign in free to unlock 5 live Gemini AI calls per month (Offline Coach is always free).';

export const AI_QUOTA_EXCEEDED_MESSAGE =
  "You've reached your monthly live AI limit. Your counter resets next month — Offline Coach remains free and unlimited.";

export class GeminiRequestError extends Error {
  readonly status: number;
  readonly rawMessage: string;
  readonly code?: string;
  readonly usage?: AiUsageInfo;

  constructor(
    userMessage: string,
    status: number,
    rawMessage: string,
    code?: string,
    usage?: AiUsageInfo,
  ) {
    super(userMessage);
    this.name = 'GeminiRequestError';
    this.status = status;
    this.rawMessage = rawMessage;
    this.code = code;
    this.usage = usage;
  }
}

const stripCodeFence = (text: string): string =>
  text.replace(/```json/gi, '').replace(/```/g, '').trim();

const isGeminiCapacityError = (status: number, message: string): boolean => {
  const lower = message.toLowerCase();
  return (
    lower.includes('high demand') ||
    lower.includes('spikes in demand') ||
    lower.includes('model is overloaded') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    (status === 503 && !lower.includes('quota')) ||
    (status === 429 &&
      (lower.includes('high demand') ||
        lower.includes('try again later') ||
        lower.includes('overloaded')))
  );
};

const isQuotaOrRateLimitError = (status: number, message: string): boolean => {
  const lower = message.toLowerCase();
  return (
    lower.includes('quota exceeded') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('rate limit') ||
    (lower.includes('resource_exhausted') && lower.includes('quota')) ||
    lower.includes('limit: 0') ||
    (status === 429 &&
      (lower.includes('quota') || lower.includes('resource_exhausted'))) ||
    (status === 403 &&
      (lower.includes('quota') ||
        lower.includes('billing') ||
        lower.includes('permission')))
  );
};

export function formatAiErrorForUser(
  status: number,
  message: string,
  code?: string,
): string {
  if (code === 'AUTH_REQUIRED' || status === 401) {
    return AI_AUTH_REQUIRED_MESSAGE;
  }
  if (code === 'QUOTA_EXCEEDED') {
    return message || AI_QUOTA_EXCEEDED_MESSAGE;
  }
  if (isGeminiCapacityError(status, message)) {
    return GEMINI_BUSY_MESSAGE;
  }
  if (isQuotaOrRateLimitError(status, message)) {
    return AI_UNAVAILABLE_MESSAGE;
  }
  if (status === 404 && message.includes('<!DOCTYPE')) {
    return "AI features aren't available right now. Please try again later.";
  }
  if (status >= 500) {
    return "AI features aren't available right now. Please try again later.";
  }
  return message;
}

export async function generateGeminiContent(prompt: string): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (isFirebaseConfigured()) {
    const fbUser = getFirebaseAuth()?.currentUser ?? null;
    if (!fbUser) {
      useAuthStore
        .getState()
        .openAuthModal(
          'Sign in free to unlock 5 live Gemini AI calls per month. Offline Coach is always free.',
        );
      throw new GeminiRequestError(
        AI_AUTH_REQUIRED_MESSAGE,
        401,
        'AUTH_REQUIRED',
        'AUTH_REQUIRED',
      );
    }

    try {
      const idToken = await fbUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      useAuthStore
        .getState()
        .openAuthModal(
          'Please sign in again to continue using live Gemini AI features.',
        );
      throw new GeminiRequestError(
        AI_AUTH_REQUIRED_MESSAGE,
        401,
        'AUTH_REQUIRED',
        'AUTH_REQUIRED',
      );
    }
  }

  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let message =
      errorText || `Gemini request failed with status ${response.status}`;
    let code: string | undefined;
    let usage: AiUsageInfo | undefined;

    try {
      const parsed = JSON.parse(errorText) as {
        error?: string;
        hint?: string;
        code?: string;
        usage?: AiUsageInfo;
      };
      if (parsed.error) {
        message = parsed.hint
          ? `${parsed.error} (${parsed.hint})`
          : parsed.error;
      }
      code = parsed.code;
      usage = parsed.usage;
    } catch {
      // keep raw text
    }

    if (usage) {
      useAuthStore.getState().setAiUsage(usage);
    }

    if (response.status === 401 || code === 'AUTH_REQUIRED') {
      useAuthStore
        .getState()
        .openAuthModal(
          'Sign in free to unlock 5 live Gemini AI calls per month. Offline Coach is always free.',
        );
    }

    throw new GeminiRequestError(
      formatAiErrorForUser(response.status, message, code),
      response.status,
      message,
      code,
      usage,
    );
  }

  const data = (await response.json()) as {
    text?: string;
    usage?: AiUsageInfo;
  };
  if (data.usage) {
    useAuthStore.getState().setAiUsage(data.usage);
  }
  return data.text ?? '';
}

export function parseJsonResponse<T = unknown>(text: string): T | null {
  const cleaned = stripCodeFence(text);
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Fallback: extract first JSON object or array if surrounded by commentary
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1)) as T;
      } catch {
        // continue
      }
    }
    return null;
  }
}
