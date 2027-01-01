import { useEffect } from "react";
import { FileText, ShieldCheck, X } from "lucide-react";

export type LegalDocTab = "terms" | "privacy";

export interface LegalModalProps {
  open: boolean;
  tab: LegalDocTab;
  onChangeTab: (tab: LegalDocTab) => void;
  onClose: () => void;
}

const CONTACT_EMAIL = "matteo.coffman@gmail.com";

export function LegalModal({
  open,
  tab,
  onChangeTab,
  onClose,
}: LegalModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tab === "terms" ? "Terms of Service" : "Privacy Policy"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-amber-300/25 bg-[#15120f] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display m-0 text-xl font-semibold text-[var(--ivory)]">
              {tab === "terms" ? "Terms of Service" : "Privacy Policy"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ivory-muted)]">
              Effective April 2026 · FretNot Studio (fret-not.vercel.app)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal dialog"
            className="rounded-lg p-1 text-stone-400 hover:bg-white/10 hover:text-stone-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-6 pt-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#0e0c0a] p-1">
            <button
              type="button"
              onClick={() => onChangeTab("terms")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                tab === "terms"
                  ? "bg-amber-400/20 text-amber-200"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => onChangeTab("privacy")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                tab === "privacy"
                  ? "bg-amber-400/20 text-amber-200"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy Policy
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4 text-xs leading-relaxed text-stone-300">
          {tab === "terms" ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  1. Using FretNot
                </h3>
                <p>
                  FretNot provides interactive piano, guitar, music theory, ear
                  training, song practice, and AI coaching tools for personal
                  educational use. By accessing or creating an account on
                  FretNot, you agree to these terms.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  2. Built-In Library &amp; User-Uploaded Files
                </h3>
                <p>
                  Built-in Song Trainer repertoire consists of public-domain
                  works and original educational exercises. When you upload your
                  own <code className="font-mono">.mid</code> or{" "}
                  <code className="font-mono">.musicxml</code> files, those
                  files remain private to your account for personal practice and
                  are never shared publicly or redistributed by FretNot. You are
                  responsible for ensuring you have the right to use any files
                  you upload.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  3. AI Coach &amp; Fair-Use Limits
                </h3>
                <p>
                  Live AI coaching is powered by Google Gemini and subject to
                  monthly usage allowances (currently 5 free live calls per
                  month for signed-in accounts; Offline Coach remains free and
                  unlimited). AI responses are educational suggestions and may
                  occasionally contain musical inaccuracies. Automated scraping
                  or abuse of the API is prohibited.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  4. Availability &amp; Disclaimer
                </h3>
                <p>
                  FretNot is provided &ldquo;as is&rdquo; without warranties of
                  uninterrupted uptime. We may update features, free allowances,
                  or terms over time and will update the effective date above
                  when material changes are made.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  5. Contact
                </h3>
                <p>
                  Questions about these Terms or copyright inquiries can be sent
                  to{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="text-amber-300 underline hover:text-amber-200"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  1. What We Collect
                </h3>
                <p>
                  You can use FretNot as a guest without an account; local
                  practice history stays in your browser&apos;s IndexedDB. If
                  you create an account, we store your email address, display
                  name, Firebase user ID, monthly AI usage counter, and any
                  private songs you choose to sync in Google Firebase
                  Authentication and Cloud Firestore.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  2. Live AI Coaching Prompts
                </h3>
                <p>
                  When you click a live AI coaching action, your prompt (such as
                  your question, selected chord, or summarized practice stats)
                  is sent to our server and processed by the Google Gemini API
                  to generate your response. We do not sell your personal data
                  or practice history.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  3. Privacy-Friendly Analytics
                </h3>
                <p>
                  FretNot uses Vercel Web Analytics to understand aggregate page
                  views and feature usage. Vercel Analytics is privacy-focused
                  and does not set cross-site advertising cookies.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  4. Feedback Submissions
                </h3>
                <p>
                  If you submit feedback through the Send Feedback form, we
                  store your message, selected category, active tab, and
                  optional email address in Firestore so we can fix bugs and
                  follow up if you request a reply.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[var(--ivory)]">
                  5. Account &amp; Data Deletion
                </h3>
                <p>
                  You can delete individual uploaded songs inside Song Trainer
                  at any time. To request complete deletion of your account and
                  synced cloud data, email{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}?subject=FretNot%20Data%20Deletion%20Request`}
                    className="text-amber-300 underline hover:text-amber-200"
                  >
                    {CONTACT_EMAIL}
                  </a>{" "}
                  from your account email address.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-white/10 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] px-4 py-2 text-xs font-bold text-[#1a130c] shadow-sm transition hover:brightness-105 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
