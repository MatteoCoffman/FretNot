import { create } from "zustand";
import {
  authService,
  type AuthProviderMode,
  type AuthUser,
} from "../engines/auth/authService";

export interface AuthState {
  user: AuthUser | null;
  authLoading: boolean;
  authMode: AuthProviderMode;
  authModalOpen: boolean;
  authModalPrompt: string | null;

  setAuthState: (user: AuthUser | null, authLoading: boolean) => void;
  openAuthModal: (prompt?: string | null) => void;
  closeAuthModal: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  authLoading: true,
  authMode: authService.getAuthMode(),
  authModalOpen: false,
  authModalPrompt: null,

  setAuthState: (user, authLoading) =>
    set({
      user,
      authLoading,
      authMode: authService.getAuthMode(),
    }),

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
