import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Loader2,
  MessageSquare,
  Music,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  askCoach,
  buildOfflineCoachResponse,
  gatherPracticeTelemetry,
  summarizeTelemetry,
  type CoachActionKind,
  type PracticeTelemetrySnapshot,
} from '../../engines/coach/coachService';
import { useAppStore } from '../../store/useAppStore';
import { useCoachStore } from '../../store/useCoachStore';
import { useLiveMidiStore } from '../../store/useLiveMidiStore';
import { AiQuotaBadge } from '../../components/AiQuotaBadge';
import { DrillCard } from './DrillCard';
import { TelemetrySummary } from './TelemetrySummary';

const SUGGESTED_QUESTIONS = [
  'How do I use passing chords in R&B and Neo-Soul?',
  'Give me a Gospel 7-3-6 turnaround in C',
  'How do I use passing diminished chords in a jazz ballad?',
  'Explain close-position inversions and voice leading',
];

const EMPTY_TELEMETRY: PracticeTelemetrySnapshot = summarizeTelemetry([], [], []);

export function AiCoachView() {
  const activeMidiNumbers = useLiveMidiStore((s) => s.activeMidiNumbers);
  const selectedChordSymbol = useAppStore((s) => s.selectedChordSymbol);

  const [storedTelemetry, setStoredTelemetry] =
    useState<PracticeTelemetrySnapshot>(EMPTY_TELEMETRY);
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [coachLoading, setCoachLoading] = useState(false);
  const [activeAction, setActiveAction] = useState<CoachActionKind | null>(null);
  const [question, setQuestion] = useState('');
  const responses = useCoachStore((s) => s.responses);
  const addResponse = useCoachStore((s) => s.addResponse);
  const ensureInitialResponse = useCoachStore((s) => s.ensureInitialResponse);
  const keepLatestOnly = useCoachStore((s) => s.keepLatestOnly);

  const loadTelemetry = useCallback(async () => {
    setTelemetryLoading(true);
    try {
      const snap = await gatherPracticeTelemetry();
      setStoredTelemetry(snap);
      return snap;
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadTelemetry().then((snap) => {
      if (!active || !snap) return;
      ensureInitialResponse(buildOfflineCoachResponse('analyze', snap));
    });
    return () => {
      active = false;
    };
  }, [loadTelemetry, ensureInitialResponse]);

  // Combine persisted Dexie telemetry with real-time live MIDI chord updates
  const liveTelemetry = useMemo(
    () =>
      summarizeTelemetry(
        storedTelemetry.recentSessions,
        storedTelemetry.quizProgress,
        activeMidiNumbers,
      ),
    [storedTelemetry.recentSessions, storedTelemetry.quizProgress, activeMidiNumbers],
  );

  const runCoachAction = useCallback(
    async (action: CoachActionKind, customText?: string) => {
      setCoachLoading(true);
      setActiveAction(action);
      try {
        const freshDbSnap = await gatherPracticeTelemetry();
        setStoredTelemetry(freshDbSnap);
        const mergedTelemetry = summarizeTelemetry(
          freshDbSnap.recentSessions,
          freshDbSnap.quizProgress,
          useLiveMidiStore.getState().activeMidiNumbers,
        );

        const result = await askCoach({
          action,
          question: customText,
          selectedChord: useAppStore.getState().selectedChordSymbol,
          telemetry: mergedTelemetry,
        });

        addResponse(result);
      } finally {
        setCoachLoading(false);
        setActiveAction(null);
      }
    },
    [addResponse],
  );

  const handleSubmitQuestion = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || coachLoading) return;
    setQuestion('');
    void runCoachAction('custom', trimmed);
  };

  const handleInspectOnFretNot = (symbol: string) => {
    const store = useAppStore.getState();
    store.setSelectedChordSymbol(symbol);
    store.setActiveTab('fretnot');
  };

  const explainTargetLabel =
    liveTelemetry.liveChordSymbol ?? selectedChordSymbol ?? null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brass)]/35 bg-[var(--brass)]/10 px-3 py-0.5 text-xs font-medium text-[var(--brass)]">
            <Sparkles className="h-3.5 w-3.5" />
            Adaptive Harmony &amp; Practice Mentor
          </div>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[var(--ivory)] sm:text-3xl">
            AI Music Coach
          </h1>
          <p className="mt-1 text-sm text-[var(--ivory-muted)]">
            Analyzes your Song Trainer timing, Quizzer mastery, and live MIDI
            chords to build 1-click playable drills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AiQuotaBadge />
          {responses.length > 1 && (
            <button
              type="button"
              onClick={keepLatestOnly}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-xs font-medium text-[var(--ivory-muted)] transition hover:border-[var(--line-strong)] hover:text-[var(--ivory)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Older Cards
            </button>
          )}
        </div>
      </header>

      {/* Practice Telemetry Dashboard */}
      <TelemetrySummary
        telemetry={liveTelemetry}
        loading={telemetryLoading}
        onRefresh={() => void loadTelemetry()}
        onExplainLiveChord={() => void runCoachAction('explain_chord')}
        onInspectChord={handleInspectOnFretNot}
      />

      {/* Quick Actions & Custom Question Input */}
      <section
        aria-label="Coach Actions and Questions"
        className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/95 p-4 sm:p-5 shadow-lg space-y-4"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={coachLoading}
            onClick={() => void runCoachAction('analyze')}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--brass)] px-4 py-2.5 text-sm font-semibold text-[#17120c] shadow transition hover:bg-[var(--ember)] disabled:opacity-60"
          >
            {coachLoading && activeAction === 'analyze' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Activity className="h-4 w-4" />
            )}
            Analyze My Practice
          </button>

          <button
            type="button"
            disabled={coachLoading}
            onClick={() => void runCoachAction('jazz_ii_v_i')}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--brass)]/40 bg-[var(--panel-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ivory)] transition hover:border-[var(--brass)] hover:text-[var(--ember)] disabled:opacity-60"
          >
            {coachLoading && activeAction === 'jazz_ii_v_i' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 text-[var(--brass)]" />
            )}
            Build a Jazz ii-V-I Drill
          </button>

          <button
            type="button"
            disabled={coachLoading}
            onClick={() => void runCoachAction('explain_chord')}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-strong)] bg-[var(--panel-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--ivory)] transition hover:border-[var(--brass)]/60 hover:text-[var(--ember)] disabled:opacity-60"
          >
            {coachLoading && activeAction === 'explain_chord' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Music className="h-4 w-4 text-emerald-300" />
            )}
            Explain Current Chord
            {explainTargetLabel ? ` (${explainTargetLabel})` : ''}
          </button>
        </div>

        {/* Free-Form Question Input */}
        <form onSubmit={handleSubmitQuestion} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="coach-question-input" className="sr-only">
            Ask the AI Music Coach a theory or practice question
          </label>
          <div className="relative flex-1">
            <MessageSquare className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ivory-muted)]" />
            <input
              id="coach-question-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything — e.g. 'Explain G13 voicings', 'Build a neo-soul progression', or 'How do I fix dragging tempo?'"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--ink-soft)] py-2.5 pl-10 pr-4 text-sm text-[var(--ivory)] placeholder:text-[var(--ivory-muted)]/60 focus:border-[var(--brass)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={coachLoading || !question.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--brass)]/50 bg-[var(--brass)]/20 px-5 py-2.5 text-sm font-semibold text-[var(--ember)] transition hover:bg-[var(--brass)]/30 disabled:opacity-45"
          >
            {coachLoading && activeAction === 'custom' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Ask Coach
          </button>
        </form>

        {/* Quick Prompt Suggestions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[var(--ivory-muted)]/80 mr-1">
            Try asking:
          </span>
          {SUGGESTED_QUESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={coachLoading}
              onClick={() => void runCoachAction('custom', suggestion)}
              className="rounded-full border border-[var(--line)] bg-[var(--ink-soft)] px-2.5 py-1 text-xs text-[var(--ivory-muted)] transition hover:border-[var(--brass)]/50 hover:text-[var(--ivory)] disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </section>

      {/* Loading Indicator */}
      {coachLoading && (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--brass)]/30 bg-[var(--panel)]/80 px-4 py-3 text-sm text-[var(--ivory-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--brass)]" />
          <span>Analyzing harmony &amp; crafting your practice drill…</span>
        </div>
      )}

      {/* Coach Cards Feed */}
      <section aria-label="Coaching Feedback and Drills" className="space-y-4">
        {responses.map((res) => (
          <DrillCard key={res.id} response={res} />
        ))}
      </section>
    </div>
  );
}
