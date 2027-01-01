import { useState, type ReactNode } from "react";
import {
  GraduationCap,
  Guitar,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Music,
  Piano,
  Sparkles,
} from "lucide-react";
import { authService } from "../engines/auth/authService";
import { useAppStore, type TabId } from "../store/useAppStore";
import { useAuthStore } from "../store/useAuthStore";
import { AuthModal } from "./AuthModal";
import { FeedbackModal } from "./FeedbackModal";
import { LegalModal, type LegalDocTab } from "./LegalModal";
import { MidiStatusBar } from "./MidiStatusBar";

const NAV_TABS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: typeof Piano;
}> = [
  { id: "piano", label: "Piano Studio", shortLabel: "Piano", icon: Piano },
  { id: "songs", label: "Song Trainer", shortLabel: "Songs", icon: Music },
  {
    id: "quizzer",
    label: "Theory Quizzer",
    shortLabel: "Quizzer",
    icon: GraduationCap,
  },
  { id: "fretnot", label: "Guitar Studio", shortLabel: "Guitar", icon: Guitar },
  { id: "coach", label: "AI Coach", shortLabel: "Coach", icon: Sparkles },
];

export interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const user = useAuthStore((s) => s.user);
  const authLoading = useAuthStore((s) => s.authLoading);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalDocTab>("terms");
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const openLegal = (tab: LegalDocTab) => {
    setLegalTab(tab);
    setLegalOpen(true);
  };

  const initial = (user?.displayName || user?.email || "U").charAt(0).toUpperCase();

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-6 sm:py-4 lg:px-8">
      {/* Top Studio Header */}
      <header className="flex flex-col gap-2.5 border-b border-[var(--line)] pb-3 sm:gap-3 sm:pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ivory)] m-0">
              Fret<span className="text-[var(--brass)]">Not</span>
            </h1>
            <span className="hidden sm:inline-block text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--ivory-muted)]/75">
              Piano, Guitar &amp; Theory Studio
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Desktop & Tablet Primary Navigation (hidden on <sm phones where bottom bar takes over) */}
            <nav
              aria-label="Primary tools"
              className="hidden sm:flex sm:flex-wrap sm:items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-1"
            >
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs md:text-sm font-semibold transition cursor-pointer ${
                      isActive
                        ? "bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] text-[#1a130c] shadow-sm"
                        : "text-[var(--ivory-muted)] hover:bg-white/5 hover:text-[var(--ivory)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="hidden md:inline">{tab.label}</span>
                    <span className="md:hidden">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </nav>

            {/* Optional Account Pill */}
            {!authLoading &&
              (user ? (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-xs">
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400/20 font-semibold text-amber-200"
                  >
                    {initial}
                  </span>
                  <span
                    title={user.email}
                    className="hidden max-w-[120px] truncate font-medium text-[var(--ivory)] sm:inline"
                  >
                    {user.displayName}
                  </span>
                  <button
                    type="button"
                    onClick={() => void authService.signOut()}
                    title="Sign out"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-[var(--ivory-muted)] transition hover:border-rose-400/40 hover:text-rose-200 cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="header-sign-in-btn"
                  onClick={() => openAuthModal()}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--line-strong)] bg-[var(--panel)] px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-semibold text-[var(--ivory)] transition hover:border-[var(--brass)] hover:text-[var(--ember)] cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5 text-[var(--brass)]" />
                  <span>Sign In</span>
                </button>
              ))}
          </div>
        </div>

        <MidiStatusBar />
      </header>

      {/* Main Feature Content (extra bottom padding on mobile for sticky tab bar) */}
      <main className="flex-1 pb-4 sm:pb-6">{children}</main>

      {/* Compact Legal & Feedback Footer */}
      <footer className="mb-20 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 pb-1 text-[11px] text-[var(--ivory-muted)]/75 sm:mb-0">
        <span>FretNot · Piano, Guitar &amp; Theory Studio</span>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => openLegal("terms")}
            className="transition hover:text-[var(--ivory)] cursor-pointer"
          >
            Terms
          </button>
          <span aria-hidden="true" className="text-[var(--line-strong)]">
            ·
          </span>
          <button
            type="button"
            onClick={() => openLegal("privacy")}
            className="transition hover:text-[var(--ivory)] cursor-pointer"
          >
            Privacy
          </button>
          <span aria-hidden="true" className="text-[var(--line-strong)]">
            ·
          </span>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="inline-flex items-center gap-1 font-medium text-[var(--brass)] transition hover:text-[var(--ember)] cursor-pointer"
          >
            <MessageSquarePlus className="h-3 w-3" />
            Send Feedback
          </button>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Tab Bar (phones < sm only; never shown on desktop/tablet) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 gap-1 border-t border-[var(--line-strong)] bg-[#110e0b]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-8px_24px_rgba(0,0,0,0.5)] sm:hidden"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={`mobile-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              style={{ WebkitTapHighlightColor: "transparent" }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                isActive
                  ? "bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] text-[#1a130c] shadow-sm"
                  : "text-[var(--ivory-muted)] active:bg-white/10"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-Mandatory Sign-In / Sign-Up Modal */}
      <AuthModal />

      {/* Legal (Terms & Privacy) & Feedback Modals */}
      <LegalModal
        open={legalOpen}
        tab={legalTab}
        onChangeTab={setLegalTab}
        onClose={() => setLegalOpen(false)}
      />
      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
      />
    </div>
  );
}
