import { useEffect, useState, type FormEvent } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { CheckCircle2, Mail, MessageSquarePlus, Send, X } from "lucide-react";
import { getFirebaseDb } from "../engines/auth/firebaseConfig";
import { useAppStore } from "../store/useAppStore";
import { useAuthStore } from "../store/useAuthStore";

export interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
}

type FeedbackCategory = "bug" | "feature" | "midi-audio" | "general";

const CATEGORIES: Array<{ id: FeedbackCategory; label: string }> = [
  { id: "bug", label: "Bug Report" },
  { id: "feature", label: "Feature Idea" },
  { id: "midi-audio", label: "MIDI / Audio" },
  { id: "general", label: "General" },
];

const CONTACT_EMAIL = "matteo.coffman@gmail.com";
const MAX_FEEDBACK_CHARS = 2000;

export function FeedbackModal({ open, onClose }: FeedbackModalProps) {
  const user = useAuthStore((s) => s.user);
  const activeTab = useAppStore((s) => s.activeTab);

  const [category, setCategory] = useState<FeedbackCategory>("feature");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setError(null);
      setSubmitted(false);
      setSubmitting(false);
      return;
    }
    if (user?.email) {
      setEmail((prev) => prev || user.email);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, user?.email]);

  if (!open) return null;

  const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    `[FretNot Feedback - ${category}]`
  )}&body=${encodeURIComponent(
    `${message.trim()}\n\n---\nTab: ${activeTab}\nEmail: ${email.trim() || "not provided"}`
  )}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError("Please enter a short message before sending.");
      return;
    }
    if (trimmed.length > MAX_FEEDBACK_CHARS) {
      setError(`Message must be under ${MAX_FEEDBACK_CHARS} characters.`);
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const db = getFirebaseDb();
      if (!db) {
        window.location.href = mailtoHref;
        setSubmitted(true);
        setMessage("");
        return;
      }

      await addDoc(collection(db, "feedback"), {
        category,
        message: trimmed,
        email: email.trim().slice(0, 160) || null,
        uid: user?.uid ?? null,
        activeTab,
        userAgent:
          typeof navigator !== "undefined"
            ? navigator.userAgent.slice(0, 240)
            : "",
        createdAt: serverTimestamp(),
      });

      setSubmitted(true);
      setMessage("");
    } catch {
      setError(
        "Couldn't save feedback directly right now — you can click 'Email Instead' below."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Send Feedback"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-300/25 bg-[#15120f] p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display m-0 flex items-center gap-2 text-xl font-semibold text-[var(--ivory)]">
              <MessageSquarePlus className="h-5 w-5 text-[var(--brass)]" />
              Send Feedback
            </h2>
            <p className="mt-1 text-xs text-[var(--ivory-muted)]">
              Report a bug, MIDI quirk, or feature idea — every note goes
              straight to the builder.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback dialog"
            className="rounded-lg p-1 text-stone-400 hover:bg-white/10 hover:text-stone-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submitted ? (
          <div className="mt-5 space-y-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-300" />
            <div>
              <h3 className="text-sm font-semibold text-emerald-200">
                Thanks for the feedback!
              </h3>
              <p className="mt-1 text-xs text-stone-300">
                Your note was received and helps make FretNot better for
                musicians.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] px-4 py-2 text-xs font-bold text-[#1a130c] cursor-pointer"
            >
              Back to Studio
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            {/* Category Pills */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-stone-300">
                Category
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {CATEGORIES.map((item) => {
                  const active = category === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategory(item.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                          : "border-white/10 bg-[#0e0c0a] text-stone-400 hover:text-stone-200"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Message */}
            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-stone-300">
                <span>Message</span>
                <span className="text-stone-500">
                  {message.length}/{MAX_FEEDBACK_CHARS}
                </span>
              </div>
              <textarea
                required
                rows={4}
                maxLength={MAX_FEEDBACK_CHARS}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="What happened, or what would make FretNot more useful for your practice?"
                className="w-full resize-none rounded-xl border border-white/15 bg-[#0e0c0a] p-3 text-xs text-stone-100 placeholder:text-stone-600 focus:border-amber-400 focus:outline-none"
              />
            </label>

            {/* Optional Reply Email */}
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-stone-300">
                Email (optional — only if you&apos;d like a reply)
              </span>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-white/15 bg-[#0e0c0a] py-2 pr-3 pl-9 text-xs text-stone-100 placeholder:text-stone-600 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </label>

            {error && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <a
                href={mailtoHref}
                className="text-[11px] font-medium text-stone-400 underline hover:text-amber-300"
              >
                Email instead
              </a>
              <button
                type="submit"
                disabled={submitting || !message.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] px-4 py-2 text-xs font-bold text-[#1a130c] shadow-sm transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? "Sending..." : "Send Feedback"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
