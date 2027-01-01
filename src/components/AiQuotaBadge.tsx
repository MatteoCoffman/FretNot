import { Lock, Sparkles } from "lucide-react";
import {
  FREE_MONTHLY_AI_LIMIT,
  useAuthStore,
} from "../store/useAuthStore";

export interface AiQuotaBadgeProps {
  compact?: boolean;
}

export function AiQuotaBadge({ compact = false }: AiQuotaBadgeProps) {
  const user = useAuthStore((s) => s.user);
  const authMode = useAuthStore((s) => s.authMode);
  const aiUsage = useAuthStore((s) => s.aiUsage);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  if (authMode !== "firebase") {
    return null;
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={() =>
          openAuthModal(
            "Sign in free to unlock 5 live Gemini AI calls per month. Offline Coach is always free."
          )
        }
        className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--brass)]/40 bg-[var(--brass)]/10 font-medium text-[var(--ember)] transition hover:border-[var(--brass)] hover:bg-[var(--brass)]/20 cursor-pointer ${
          compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1 text-xs"
        }`}
        title="Sign in free to use live Gemini AI coaching"
      >
        <Lock className="h-3 w-3 shrink-0" />
        <span>
          Sign in · {FREE_MONTHLY_AI_LIMIT} free AI calls/mo
        </span>
      </button>
    );
  }

  const limit = aiUsage?.limit ?? FREE_MONTHLY_AI_LIMIT;
  const used = aiUsage?.used ?? 0;
  const remaining = Math.max(0, limit - used);
  const isPro = aiUsage?.plan === "pro";
  const isExhausted = remaining === 0;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${
        compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1 text-xs"
      } ${
        isExhausted
          ? "border-rose-400/40 bg-rose-500/10 text-rose-200"
          : isPro
            ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
            : "border-[var(--line-strong)] bg-[var(--panel-raised)] text-[var(--ivory-muted)]"
      }`}
      title={
        isExhausted
          ? "Monthly live AI allowance reached — resets next month. Offline Coach stays free."
          : `${remaining} of ${limit} live Gemini AI calls remaining this month`
      }
    >
      <Sparkles className="h-3 w-3 shrink-0 text-[var(--brass)]" />
      <span>
        {isPro
          ? `Pro · ${remaining}/${limit} AI left`
          : isExhausted
            ? `0/${limit} free AI left · Offline ready`
            : `${remaining}/${limit} free AI calls left`}
      </span>
    </span>
  );
}
