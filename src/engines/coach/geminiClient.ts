const proxyUrl = import.meta.env.VITE_GEMINI_PROXY_URL ?? '/api/gemini';

export const AI_UNAVAILABLE_MESSAGE =
  "Oops, we're out of credits today! Check back soon for AI feature access.";

export const GEMINI_BUSY_MESSAGE =
  "Google's Gemini AI is temporarily overloaded. FretNot is working fine — please try again in a few minutes.";

export class GeminiRequestError extends Error {
  readonly status: number;
  readonly rawMessage: string;

  constructor(userMessage: string, status: number, rawMessage: string) {
    super(userMessage);
    this.name = 'GeminiRequestError';
    this.status = status;
    this.rawMessage = rawMessage;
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

export function formatAiErrorForUser(status: number, message: string): string {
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
  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let message =
      errorText || `Gemini request failed with status ${response.status}`;
    try {
      const parsed = JSON.parse(errorText) as {
        error?: string;
        hint?: string;
      };
      if (parsed.error) {
        message = parsed.hint
          ? `${parsed.error} (${parsed.hint})`
          : parsed.error;
      }
    } catch {
      // keep raw text
    }
    throw new GeminiRequestError(
      formatAiErrorForUser(response.status, message),
      response.status,
      message,
    );
  }

  const data = (await response.json()) as { text?: string };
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
