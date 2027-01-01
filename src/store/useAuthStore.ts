import { doc, getDoc } from "firebase/firestore";
import { create } from "zustand";
import {
  authService,
  type AuthProviderMode,
  type AuthUser,
} from "../engines/auth/authService";
import { getFirebaseDb } from "../engines/auth/firebaseConfig";

export const FREE_MONTHLY_AI_LIMIT = 5;
export const PRO_MONTHLY_AI_LIMIT = 500;

export type AiPlanTier = "free" | "pro";

export interface AiUsageInfo {
  plan: AiPlanTier;
  used: number;
  limit: number;
  month: string;
}

export function getCurrentUsageMonthUtc(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export interface AuthState {
  user: AuthUser | null;
  authLoading: boolean;
  authMode: AuthProviderMode;
  authModalOpen: boolean;
  authModalPrompt: string | null;
  aiUsage: AiUsageInfo | null;
  aiUsageLoading: boolean;

  setAuthState: (user: AuthUser | null, authLoading: boolean) => void;
  setAiUsage: (usage: AiUsageInfo | null) => void;
  refreshAiUsage: (uid: string) => Promise<void>;
  openAuthModal: (prompt?: string | null) => void;
  closeAuthModal: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  authLoading: true,
  authMode: authService.getAuthMode(),
  authModalOpen: false,
  authModalPrompt: null,
  aiUsage: null,
  aiUsageLoading: false,

  setAuthState: (user, authLoading) =>
    set((state) => ({
      user,
      authLoading,
      authMode: authService.getAuthMode(),
      aiUsage: user ? state.aiUsage : null,
      aiUsageLoading: user ? state.aiUsageLoading : false,
    })),

  setAiUsage: (aiUsage) =>
    set({
      aiUsage,
      aiUsageLoading: false,
    }),

  refreshAiUsage: async (uid: string) => {
    const db = getFirebaseDb();
    const month = getCurrentUsageMonthUtc();
    if (!db) {
      set({ aiUsage: null, aiUsageLoading: false });
      return;
    }

    set({ aiUsageLoading: true });
    try {
      const subRef = doc(db, "users", uid, "billing", "subscription");
      const usageRef = doc(db, "users", uid, "usage", month);
      const [subSnap, usageSnap] = await Promise.all([
        getDoc(subRef).catch(() => null),
        getDoc(usageRef).catch(() => null),
      ]);

      const rawStatus =
        subSnap?.exists() && typeof subSnap.data()?.status === "string"
          ? (subSnap.data().status as string).toLowerCase()
          : "";
      const isPro = rawStatus === "active" || rawStatus === "trialing";
      const plan: AiPlanTier = isPro ? "pro" : "free";
      const limit = isPro ? PRO_MONTHLY_AI_LIMIT : FREE_MONTHLY_AI_LIMIT;

      const rawUsed = usageSnap?.exists() ? usageSnap.data()?.aiCalls : 0;
      const used =
        typeof rawUsed === "number" && Number.isFinite(rawUsed)
          ? Math.max(0, Math.floor(rawUsed))
          : 0;

      set({
        aiUsage: { plan, used, limit, month },
        aiUsageLoading: false,
      });
    } catch {
      set({
        aiUsage: {
          plan: "free",
          used: 0,
          limit: FREE_MONTHLY_AI_LIMIT,
          month,
        },
        aiUsageLoading: false,
      });
    }
  },

  openAuthModal: (prompt = null) =>
    set({
      authModalOpen: true,
      authModalPrompt: prompt,
    }),

  closeAuthModal: () =>
    set({
      authModalOpen: false,
      authModalPrompt: null,
    }),
}));
