import { useEffect, useState } from "react";
import { Cloud, HardDrive, Lock, LogIn, Mail, User, UserPlus, X } from "lucide-react";
import {
  authService,
  getEnabledOAuthProviders,
  type OAuthProviderId,
} from "../engines/auth/authService";
import { useAuthStore } from "../store/useAuthStore";

type AuthTab = "signin" | "signup";

export function AuthModal() {
  const open = useAuthStore((s) => s.authModalOpen);
  const prompt = useAuthStore((s) => s.authModalPrompt);
  const authMode = useAuthStore((s) => s.authMode);
  const closeAuthModal = useAuthStore((s) => s.closeAuthModal);

  const [tab, setTab] = useState<AuthTab>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setError(null);
      setPassword("");
      setSubmitting(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAuthModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeAuthModal]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === "signup") {
        await authService.signUpWithEmail(email, password, displayName);
      } else {
        await authService.signInWithEmail(email, password);
      }
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuth = async (providerId: OAuthProviderId) => {
    setError(null);
    setSubmitting(true);
    try {
      await authService.signInWithOAuth(providerId);
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Social sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const oauthProviders = getEnabledOAuthProviders();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Account Sign In"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-300/25 bg-[#15120f] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display m-0 text-xl font-semibold text-[var(--ivory)]">
                {tab === "signin" ? "Sign in to FretNot" : "Create your account"}
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--ivory-muted)]">
              {prompt ??
                "Optional — sign in to upload and keep your own private .mid & .musicxml songs."}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign in dialog"
            className="rounded-lg p-1 text-stone-400 hover:bg-white/10 hover:text-stone-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Badge */}
        <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e0c0a] px-3 py-2 text-[11px] text-stone-400">
          {authMode === "firebase" ? (
            <>
              <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong className="text-emerald-300">Firebase Cloud Sync</strong> — your uploaded
                songs sync privately across devices.
              </span>
            </>
          ) : (
            <>
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong className="text-amber-200">Local Account Mode</strong> — private per-user
                storage on this browser (add Firebase keys in <code className="font-mono">.env.local</code> for cloud sync).
              </span>
            </>
          )}
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#0e0c0a] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("signin");
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "signin"
                ? "bg-amber-400/20 text-amber-200"
                : "text-stone-400 hover:text-stone-200"
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("signup");
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "signup"
                ? "bg-amber-400/20 text-amber-200"
                : "text-stone-400 hover:text-stone-200"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Create Account
          </button>
        </div>

        {/* Social OAuth Buttons (Google always enabled w/ Firebase; GitHub & Facebook opt-in via env) */}
        {oauthProviders.length > 0 && (
          <div className="mt-4 space-y-2">
            {oauthProviders.includes("google") && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleOAuth("google")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-stone-100 transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
                  />
                </svg>
                Continue with Google
              </button>
            )}

            {oauthProviders.includes("github") && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleOAuth("github")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-stone-100 transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.48 0-.24-.01-.87-.01-1.71-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.37-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.31.1-2.73 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.27 10.27 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
                </svg>
                Continue with GitHub
              </button>
            )}

            {oauthProviders.includes("facebook") && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleOAuth("facebook")}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-stone-100 transition hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#1877F2"
                    d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.88h2.77l-.44 2.91h-2.33V22c4.78-.76 8.43-4.92 8.43-9.94z"
                  />
                </svg>
                Continue with Facebook
              </button>
            )}

            <div className="my-3 flex items-center gap-2 text-[11px] text-stone-500">
              <div className="h-px flex-1 bg-white/10" />
              <span>or with email</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>
          </div>
        )}

        {/* Email / Password Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {tab === "signup" && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-stone-300">
                Display Name (optional)
              </span>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex"
                  className="w-full rounded-xl border border-white/15 bg-[#0e0c0a] py-2 pr-3 pl-9 text-xs text-stone-100 placeholder:text-stone-600 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-300">Email</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/15 bg-[#0e0c0a] py-2 pr-3 pl-9 text-xs text-stone-100 placeholder:text-stone-600 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-300">Password</span>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
              <input
                type="password"
                required
                minLength={6}
                autoComplete={tab === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-white/15 bg-[#0e0c0a] py-2 pr-3 pl-9 text-xs text-stone-100 placeholder:text-stone-600 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </label>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] px-4 py-2.5 text-xs font-bold text-[#1a130c] shadow-sm transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? "Please wait..."
              : tab === "signin"
                ? "Sign In"
                : "Create Account"}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-stone-400">
          <span>All 10 built-in songs work without an account.</span>
          <button
            type="button"
            onClick={closeAuthModal}
            className="font-semibold text-amber-300 hover:underline cursor-pointer"
          >
            Continue as Guest
          </button>
        </div>
      </div>
    </div>
  );
}
