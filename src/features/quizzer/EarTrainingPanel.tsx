import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  Ear,
  Flame,
  Guitar,
  Keyboard,
  Music2,
  Play,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Volume2,
  XCircle,
} from "lucide-react";
import { PianoKeyboard } from "../../components/PianoKeyboard";
import { midiEngine } from "../../engines/midi/midiEngine";
import {
  db,
  type QuizProgressRecord,
} from "../../engines/storage/db";
import { useAppStore } from "../../store/useAppStore";
import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import {
  computeMasteryScore,
  formatMidiNoteName,
  midiToPitchClass,
} from "./challengeMatcher";
import {
  evaluateEarMidiAnswer,
  generateEarQuestion,
  playEarAudio,
  playReferenceRoot,
  validateEarChoice,
  type ChordPlaybackStyle,
  type EarAnswerResult,
  type EarInstrument,
  type EarMode,
  type EarQuestion,
  type IntervalDifficulty,
  type IntervalPlaybackStyle,
  type InversionPool,
} from "./earTraining";

const SESSION_LENGTH = 8;

const EAR_MODES: { id: EarMode; label: string; desc: string }[] = [
  { id: "intervals", label: "Intervals", desc: "m2 to Octave • Melodic & Harmonic" },
  { id: "chords", label: "Chord Qualities", desc: "Triads, 7ths, Dim7, Maj9/Min9" },
  { id: "inversions", label: "Chord Inversions", desc: "Root, 1st, 2nd & 3rd inversions" },
  { id: "progressions", label: "Progressions", desc: "7 functional 4-chord cadences" },
];

const EAR_CATEGORY_LABELS: Record<string, string> = {
  "ear-intervals": "Ear: Intervals",
  "ear-chords": "Ear: Chord Qualities",
  "ear-inversions": "Ear: Inversions",
  "ear-progressions": "Ear: Progressions",
};

export interface EarTrainingPanelProps {
  onProgressUpdated?: () => void;
}

export function EarTrainingPanel({ onProgressUpdated }: EarTrainingPanelProps) {
  const activeMidiNumbers = useLiveMidiStore((s) => s.activeMidiNumbers);
  const sustainDown = useLiveMidiStore((s) => s.sustainDown);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  // Mode & audio settings
  const [earMode, setEarMode] = useState<EarMode>("intervals");
  const [instrument, setInstrument] = useState<EarInstrument>("piano");
  const [intervalDifficulty, setIntervalDifficulty] =
    useState<IntervalDifficulty>("basic");
  const [intervalStyle, setIntervalStyle] =
    useState<IntervalPlaybackStyle>("ascending");
  const [chordStyle, setChordStyle] = useState<ChordPlaybackStyle>("blocked");
  const [inversionPool, setInversionPool] = useState<InversionPool>("mixed");

  // Active question & session state
  const [question, setQuestion] = useState<EarQuestion>(() =>
    generateEarQuestion("intervals", {
      intervalDifficulty: "basic",
      intervalStyle: "ascending",
    })
  );
  const [result, setResult] = useState<EarAnswerResult | null>(null);
  const [showMidiInput, setShowMidiInput] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // 8-question session tracker
  const [sessionIndex, setSessionIndex] = useState<number>(0); // 0..7
  const [sessionCorrect, setSessionCorrect] = useState<number>(0);
  const [sessionStreak, setSessionStreak] = useState<number>(0);
  const [sessionBestStreak, setSessionBestStreak] = useState<number>(0);
  const [sessionMissedLabels, setSessionMissedLabels] = useState<string[]>([]);
  const [sessionComplete, setSessionComplete] = useState<boolean>(false);

  // Dexie Ear Training progress
  const [earProgress, setEarProgress] = useState<
    Record<string, QuizProgressRecord>
  >({});

  const cleanupAudioRef = useRef<(() => void) | null>(null);
  const questionStartRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());
  const midiLockRef = useRef<string | null>(null);

  const loadEarProgress = useCallback(async () => {
    try {
      const rows = await db.quizProgress.toArray();
      const map: Record<string, QuizProgressRecord> = {};
      for (const row of rows) {
        if (row.category.startsWith("ear-")) {
          map[row.category] = row;
        }
      }
      setEarProgress(map);
    } catch {
      // IndexedDB unavailable in headless/test env
    }
  }, []);

  useEffect(() => {
    void loadEarProgress();
  }, [loadEarProgress]);

  useEffect(() => {
    return () => {
      cleanupAudioRef.current?.();
    };
  }, []);

  const triggerPlayQuestion = useCallback(
    (q: EarQuestion, inst: EarInstrument, overrideOptionId?: string) => {
      cleanupAudioRef.current?.();
      setIsPlaying(true);
      const stop = playEarAudio(q, inst, overrideOptionId);
      const durationMs =
        q.mode === "progressions" ? 4200 : q.mode === "intervals" ? 1300 : 1200;
      const doneTimer = window.setTimeout(() => setIsPlaying(false), durationMs);
      cleanupAudioRef.current = () => {
        stop();
        window.clearTimeout(doneTimer);
        setIsPlaying(false);
      };
    },
    []
  );

  const persistCategoryProgress = useCallback(
    async (category: string, wasCorrect: boolean, responseMs: number) => {
      try {
        const existing = await db.quizProgress.get(category);
        const attempts = (existing?.attempts ?? 0) + 1;
        const correct = (existing?.correct ?? 0) + (wasCorrect ? 1 : 0);
        const streak = wasCorrect ? (existing?.streak ?? 0) + 1 : 0;
        const bestStreak = Math.max(existing?.bestStreak ?? 0, streak);
        const avgResponseMs = existing
          ? Math.round(existing.avgResponseMs * 0.75 + responseMs * 0.25)
          : Math.round(responseMs);
        const mastery = computeMasteryScore(attempts, correct, streak);

        const rec: QuizProgressRecord = {
          category,
          attempts,
          correct,
          streak,
          bestStreak,
          avgResponseMs,
          mastery,
          updatedAt: Date.now(),
        };
        await db.quizProgress.put(rec);
        setEarProgress((prev) => ({ ...prev, [category]: rec }));
        onProgressUpdated?.();
      } catch {
        // ignore storage errors
      }
    },
    [onProgressUpdated]
  );

  const buildNextQuestion = useCallback(
    (
      nextMode: EarMode,
      overrides?: {
        difficulty?: IntervalDifficulty;
        iStyle?: IntervalPlaybackStyle;
        cStyle?: ChordPlaybackStyle;
        invPool?: InversionPool;
        prevId?: string;
      }
    ) =>
      generateEarQuestion(nextMode, {
        intervalDifficulty: overrides?.difficulty ?? intervalDifficulty,
        intervalStyle: overrides?.iStyle ?? intervalStyle,
        chordStyle: overrides?.cStyle ?? chordStyle,
        inversionPool: overrides?.invPool ?? inversionPool,
        previousId: overrides?.prevId,
      }),
    [chordStyle, intervalDifficulty, intervalStyle, inversionPool]
  );

  const resetSessionForMode = (
    nextMode: EarMode,
    overrides?: {
      difficulty?: IntervalDifficulty;
      iStyle?: IntervalPlaybackStyle;
      cStyle?: ChordPlaybackStyle;
      invPool?: InversionPool;
    },
    autoPlay = false
  ) => {
    cleanupAudioRef.current?.();
    const nextQ = buildNextQuestion(nextMode, overrides);
    setQuestion(nextQ);
    setResult(null);
    setSessionIndex(0);
    setSessionCorrect(0);
    setSessionStreak(0);
    setSessionBestStreak(0);
    setSessionMissedLabels([]);
    setSessionComplete(false);
    midiLockRef.current = null;
    questionStartRef.current = Date.now();
    sessionStartRef.current = Date.now();
    if (autoPlay) {
      triggerPlayQuestion(nextQ, instrument);
    }
  };

  const commitAnswer = useCallback(
    (answerResult: EarAnswerResult) => {
      if (result) return;
      const elapsedMs = Math.max(
        250,
        Math.min(30000, Date.now() - questionStartRef.current)
      );
      setResult(answerResult);

      const nextCorrectCount = sessionCorrect + (answerResult.correct ? 1 : 0);
      const nextStreak = answerResult.correct ? sessionStreak + 1 : 0;
      const nextBest = Math.max(sessionBestStreak, nextStreak);
      const nextMissed = answerResult.correct
        ? sessionMissedLabels
        : [...sessionMissedLabels, question.correctLabel];

      setSessionCorrect(nextCorrectCount);
      setSessionStreak(nextStreak);
      setSessionBestStreak(nextBest);
      setSessionMissedLabels(nextMissed);

      void persistCategoryProgress(
        question.category,
        answerResult.correct,
        elapsedMs
      );

      // Log completed 8-question session to Dexie practiceSessions
      if (sessionIndex + 1 >= SESSION_LENGTH) {
        const accuracy = Math.round((nextCorrectCount / SESSION_LENGTH) * 100);
        const durationSec = Math.max(
          8,
          Math.round((Date.now() - sessionStartRef.current) / 1000)
        );
        void db.practiceSessions
          .add({
            tool: "quizzer",
            mode: question.category,
            songTitle: `Ear Training: ${EAR_CATEGORY_LABELS[question.category] ?? earMode}`,
            accuracy,
            streak: nextBest,
            notesHit: nextCorrectCount,
            notesMissed: SESSION_LENGTH - nextCorrectCount,
            weakCategories: accuracy < 80 ? [question.category] : [],
            chordsPracticed: nextMissed.slice(0, 8),
            durationSec,
            createdAt: Date.now(),
          })
          .catch(() => {});
      }
    },
    [
      earMode,
      persistCategoryProgress,
      question.category,
      question.correctLabel,
      result,
      sessionBestStreak,
      sessionCorrect,
      sessionIndex,
      sessionMissedLabels,
      sessionStreak,
    ]
  );

  const handleSelectOption = (optionId: string) => {
    if (result) return;
    const validated = validateEarChoice(question, optionId);
    commitAnswer(validated);
  };

  const handleNextQuestion = () => {
    if (useLiveMidiStore.getState().sustainDown) {
      midiEngine.setVirtualSustain(false);
    }
    if (sessionIndex + 1 >= SESSION_LENGTH) {
      setSessionComplete(true);
      return;
    }
    const nextQ = buildNextQuestion(earMode, { prevId: question.correctOptionId });
    setQuestion(nextQ);
    setResult(null);
    setSessionIndex((i) => i + 1);
    midiLockRef.current = null;
    questionStartRef.current = Date.now();
    triggerPlayQuestion(nextQ, instrument);
  };

  // Live MIDI playback checker when enabled (Dual Answer Input!)
  const midiEvaluation = useMemo(() => {
    if (!showMidiInput || !question.supportsMidiAnswer || result) return null;
    return evaluateEarMidiAnswer(question, activeMidiNumbers);
  }, [activeMidiNumbers, question, result, showMidiInput]);

  useEffect(() => {
    if (
      !showMidiInput ||
      !question.supportsMidiAnswer ||
      result ||
      !midiEvaluation?.matched
    ) {
      return;
    }
    if (midiLockRef.current === question.id) return;
    midiLockRef.current = question.id;

    commitAnswer({
      correct: true,
      guessedOptionId: question.correctOptionId,
      guessedLabel: question.correctLabel,
      correctOptionId: question.correctOptionId,
      correctLabel: question.correctLabel,
      explanation: `Played back cleanly on MIDI! ${question.explanation}`,
    });
  }, [commitAnswer, midiEvaluation, question, result, showMidiInput]);

  const answeredCount = sessionIndex + (result ? 1 : 0);
  const liveAccuracy =
    answeredCount > 0 ? Math.round((sessionCorrect / answeredCount) * 100) : 100;

  return (
    <div className="flex flex-col gap-5">
      {/* Mode Switcher + Instrument Toggle + Session HUD */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:col-span-8">
          {EAR_MODES.map((m) => {
            const active = earMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setEarMode(m.id);
                  resetSessionForMode(m.id);
                }}
                className={`flex flex-col items-start rounded-xl border px-3.5 py-2 text-left transition ${
                  active
                    ? "border-[var(--brass)] bg-amber-500/15 text-[var(--ivory)] shadow-sm"
                    : "border-transparent bg-white/[0.03] text-[var(--ivory-muted)] hover:border-[var(--line)] hover:bg-white/[0.06] hover:text-[var(--ivory)]"
                }`}
              >
                <span className="text-xs font-semibold">{m.label}</span>
                <span className="text-[10px] opacity-75">{m.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:col-span-4">
          <div className="flex flex-col justify-center rounded-xl bg-white/[0.03] px-3 py-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--brass)]">
              Question
            </span>
            <span className="font-mono-tech mt-0.5 text-lg font-bold text-[var(--ivory)]">
              {Math.min(sessionIndex + 1, SESSION_LENGTH)}/{SESSION_LENGTH}
            </span>
          </div>
          <div className="flex flex-col justify-center rounded-xl bg-white/[0.03] px-3 py-2">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
              <Flame className="h-3 w-3" /> Streak
            </span>
            <span className="font-mono-tech mt-0.5 text-lg font-bold text-[var(--ivory)]">
              {sessionStreak}
            </span>
          </div>
          <div className="flex flex-col justify-center rounded-xl bg-white/[0.03] px-3 py-2">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/90">
              <TrendingUp className="h-3 w-3" /> Accuracy
            </span>
            <span className="font-mono-tech mt-0.5 text-lg font-bold text-[var(--ivory)]">
              {answeredCount > 0 ? `${liveAccuracy}%` : "—"}
            </span>
          </div>
        </div>
      </div>

      {/* Mode Sub-Options + Piano/Guitar Instrument Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)]/80 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {earMode === "intervals" && (
            <>
              <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                Playback:
              </span>
              {(["ascending", "descending", "harmonic"] as IntervalPlaybackStyle[]).map(
                (style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      setIntervalStyle(style);
                      resetSessionForMode("intervals", { iStyle: style });
                    }}
                    className={`rounded-lg px-2.5 py-1 font-medium capitalize transition ${
                      intervalStyle === style
                        ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                        : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                    }`}
                  >
                    {style}
                  </button>
                )
              )}

              <span className="ml-2 font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                Difficulty:
              </span>
              {(
                [
                  ["basic", "Basic (7)"],
                  ["chromatic", "Full Chromatic (12)"],
                ] as [IntervalDifficulty, string][]
              ).map(([diff, label]) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => {
                    setIntervalDifficulty(diff);
                    resetSessionForMode("intervals", { difficulty: diff });
                  }}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    intervalDifficulty === diff
                      ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                      : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </>
          )}

          {earMode === "chords" && (
            <>
              <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                Voicing Style:
              </span>
              {(
                [
                  ["blocked", "Blocked"],
                  ["arpeggiated", "Arpeggiated"],
                ] as [ChordPlaybackStyle, string][]
              ).map(([style, label]) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => {
                    setChordStyle(style);
                    resetSessionForMode("chords", { cStyle: style });
                  }}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    chordStyle === style
                      ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                      : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </>
          )}

          {earMode === "inversions" && (
            <>
              <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                Chord Set:
              </span>
              {(
                [
                  ["triads", "Triads (Root/1st/2nd)"],
                  ["sevenths", "7th Chords (+3rd Inv)"],
                  ["mixed", "Mixed"],
                ] as [InversionPool, string][]
              ).map(([pool, label]) => (
                <button
                  key={pool}
                  type="button"
                  onClick={() => {
                    setInversionPool(pool);
                    resetSessionForMode("inversions", { invPool: pool });
                  }}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    inversionPool === pool
                      ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                      : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                  }`}
                >
                  {label}
                </button>
              ))}
            </>
          )}

          {earMode === "progressions" && (
            <span className="text-[var(--ivory-muted)]">
              Plays the Tonic chord first, followed by a 4-chord functional progression.
            </span>
          )}
        </div>

        {/* Instrument Toggle: Piano vs Guitar */}
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
            Sound:
          </span>
          <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--ink-soft)] p-0.5">
            <button
              type="button"
              onClick={() => setInstrument("piano")}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                instrument === "piano"
                  ? "bg-[var(--brass)] text-[#14110e]"
                  : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
              }`}
            >
              <Music2 className="h-3 w-3" /> Piano
            </button>
            <button
              type="button"
              onClick={() => setInstrument("guitar")}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                instrument === "guitar"
                  ? "bg-[var(--brass)] text-[#14110e]"
                  : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
              }`}
            >
              <Guitar className="h-3 w-3" /> Guitar
            </button>
          </div>
        </div>
      </div>

      {/* Session Completed Summary Card OR Active Question Stage */}
      {sessionComplete ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--brass)]/40 bg-[var(--panel-raised)] p-7 text-center shadow-xl">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-[var(--ember)]">
            <Award className="h-7 w-7" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
              8-Question Ear Session Complete
            </span>
            <h2 className="font-display mt-1 mb-1 text-3xl font-semibold text-[var(--ivory)]">
              {sessionCorrect} / {SESSION_LENGTH} ({Math.round((sessionCorrect / SESSION_LENGTH) * 100)}%)
            </h2>
            <p className="m-0 text-sm text-[var(--ivory-muted)]">
              Best streak: {sessionBestStreak} • Logged to AI Coach practice telemetry
            </p>
          </div>

          {sessionMissedLabels.length > 0 && (
            <div className="w-full max-w-md rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
              <div className="font-semibold text-amber-200">Focus areas from this set:</div>
              <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                {sessionMissedLabels.map((lbl, i) => (
                  <span
                    key={`${lbl}-${i}`}
                    className="rounded-md bg-black/25 px-2 py-0.5 font-mono-tech"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => resetSessionForMode(earMode, undefined, true)}
              className="flex items-center gap-1.5 rounded-xl bg-[var(--brass)] px-5 py-2.5 text-xs font-bold text-[#14110e] shadow hover:bg-[var(--ember)]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Start Next 8-Question Set
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("coach")}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-white/5 px-4 py-2.5 text-xs font-semibold text-[var(--ivory)] hover:bg-white/10"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--brass)]" />
              Review with AI Coach
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5 rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-5 shadow-xl">
          {/* Prompt + Big Play Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Ear className="h-4 w-4 text-[var(--brass)]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
                  {question.subtitle}
                </span>
              </div>
              <h2 className="font-display mt-1 mb-0 text-2xl font-semibold text-[var(--ivory)] sm:text-3xl">
                {question.prompt}
              </h2>
              <p className="mt-1 mb-0 text-xs text-[var(--ivory-muted)]">
                Reference anchor:{" "}
                <span className="font-mono-tech font-semibold text-[var(--ivory)]">
                  {question.referenceRootName}
                </span>{" "}
                • Sound: {instrument === "piano" ? "Grand Piano" : "Acoustic Guitar"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => triggerPlayQuestion(question, instrument)}
                className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold shadow transition ${
                  isPlaying
                    ? "bg-emerald-400 text-[#0f1a12]"
                    : "bg-[var(--brass)] text-[#14110e] hover:bg-[var(--ember)]"
                }`}
              >
                <Play className="h-4 w-4 fill-current" />
                {isPlaying ? "Playing…" : "Play / Replay"}
              </button>

              <button
                type="button"
                onClick={() => playReferenceRoot(question, instrument)}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-[var(--ivory)] transition hover:bg-white/10"
              >
                <Volume2 className="h-3.5 w-3.5 text-[var(--brass)]" />
                Hear Reference {question.mode === "progressions" ? "Tonic" : "Root"}
              </button>

              {question.supportsMidiAnswer && (
                <button
                  type="button"
                  onClick={() => setShowMidiInput((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                    showMidiInput
                      ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                      : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                  }`}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  {showMidiInput ? "MIDI Play-Back: ON" : "Play Back on MIDI"}
                </button>
              )}
            </div>
          </div>

          {/* Multiple Choice Answer Grid */}
          <div
            className={`grid gap-2.5 ${
              question.mode === "progressions"
                ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                : question.mode === "inversions"
                  ? "grid-cols-2 sm:grid-cols-4"
                  : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
            }`}
          >
            {question.options.map((opt) => {
              const isCorrectChoice = opt.id === question.correctOptionId;
              const isGuessed = result?.guessedOptionId === opt.id;

              let btnStyle =
                "border-[var(--line-strong)] bg-white/[0.04] text-[var(--ivory)] hover:border-[var(--brass)]/70 hover:bg-amber-500/10";
              if (result) {
                if (isCorrectChoice) {
                  btnStyle =
                    "border-emerald-400/70 bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/40";
                } else if (isGuessed && !result.correct) {
                  btnStyle =
                    "border-rose-400/70 bg-rose-500/20 text-rose-100";
                } else {
                  btnStyle =
                    "border-[var(--line)] bg-white/[0.02] text-[var(--ivory-muted)] opacity-55";
                }
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(result)}
                  onClick={() => handleSelectOption(opt.id)}
                  className={`flex flex-col items-start rounded-xl border px-3.5 py-3 text-left transition disabled:cursor-default ${btnStyle}`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{opt.label}</span>
                    {opt.shortLabel && opt.shortLabel !== opt.label && (
                      <span className="font-mono-tech rounded bg-black/25 px-1.5 py-0.5 text-[11px] font-bold text-[var(--brass)]">
                        {opt.shortLabel}
                      </span>
                    )}
                  </div>
                  {opt.sublabel && (
                    <span className="mt-0.5 text-[11px] opacity-75">
                      {opt.sublabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Instant Answer Feedback + Side-by-Side Audio Comparison on Wrong Answers */}
          {result && (
            <div
              className={`flex flex-col gap-3 rounded-xl border p-4 ${
                result.correct
                  ? "border-emerald-400/50 bg-emerald-950/30"
                  : "border-rose-400/50 bg-rose-950/25"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {result.correct ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-[var(--ivory)]">
                      {result.correct
                        ? `Correct! ${result.correctLabel}`
                        : `You guessed ${result.guessedLabel} — it was ${result.correctLabel}`}
                    </div>
                    <p className="mt-0.5 mb-0 text-xs text-[var(--ivory-muted)]">
                      {result.explanation}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="shrink-0 rounded-xl bg-[var(--brass)] px-4 py-2 text-xs font-bold text-[#14110e] shadow hover:bg-[var(--ember)]"
                >
                  {sessionIndex + 1 >= SESSION_LENGTH
                    ? "Finish Session →"
                    : "Next Question →"}
                </button>
              </div>

              {/* Side-by-side compare buttons when wrong */}
              {!result.correct && (
                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-200/90">
                    Compare Side-by-Side:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      triggerPlayQuestion(
                        question,
                        instrument,
                        result.guessedOptionId
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/25"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Hear Your Guess ({result.guessedLabel})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerPlayQuestion(
                        question,
                        instrument,
                        result.correctOptionId
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Hear Correct ({result.correctLabel})
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Optional Dual Answer Input: Play Back on MIDI / Virtual Piano */}
          {showMidiInput && question.supportsMidiAnswer && (
            <div className="rounded-xl border border-sky-400/30 bg-[var(--panel)] p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-sky-200">
                    Play Back on MIDI / Virtual Keyboard
                  </span>
                  <span className="ml-2 text-[var(--ivory-muted)]">
                    Anchor root{" "}
                    <strong className="font-mono-tech text-[var(--ivory)]">
                      {question.referenceRootName}
                    </strong>{" "}
                    is highlighted — play the full{" "}
                    {question.mode === "intervals" ? "interval" : "chord"} together!
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => midiEngine.setVirtualSustain(!sustainDown)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      sustainDown
                        ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                        : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)]"
                    }`}
                  >
                    {sustainDown ? "Sustain Latch: ON" : "Latch Keys"}
                  </button>
                  {activeMidiNumbers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        midiEngine.setVirtualSustain(false);
                        useLiveMidiStore.getState().clearAllNotes();
                      }}
                      className="rounded-lg border border-[var(--line)] bg-white/5 px-2 py-1 text-[11px] text-[var(--ivory-muted)]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {midiEvaluation?.feedback && !result && (
                <div className="mb-2 text-xs text-amber-200">
                  {midiEvaluation.feedback}{" "}
                  {activeMidiNumbers.length > 0 && (
                    <span className="font-mono-tech opacity-75">
                      ({activeMidiNumbers.map((m) => formatMidiNoteName(m)).join(" + ")})
                    </span>
                  )}
                </div>
              )}

              <PianoKeyboard
                startMidi={48}
                endMidi={84}
                compact
                targetNotes={
                  result
                    ? question.chordMidis ?? question.intervalNotes
                    : [question.referenceRootMidi]
                }
                targetPitchClasses={
                  result && question.targetTones
                    ? question.targetTones.map((t) => t.pitchClass)
                    : [midiToPitchClass(question.referenceRootMidi)]
                }
                showNoteLabels
              />
            </div>
          )}
        </div>
      )}

      {/* Dexie Ear Training Mastery Strip */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ear className="h-4 w-4 text-[var(--brass)]" />
            <h3 className="font-display m-0 text-base font-semibold text-[var(--ivory)]">
              Ear Training Mastery
            </h3>
          </div>
          <span className="text-[11px] text-[var(--ivory-muted)]">
            Saved per category in Dexie • Surfaced to AI Coach
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(EAR_CATEGORY_LABELS).map(([catKey, label]) => {
            const rec = earProgress[catKey];
            const mastery = rec?.mastery ?? 0;
            const acc =
              rec && rec.attempts > 0
                ? Math.round((rec.correct / rec.attempts) * 100)
                : 0;
            return (
              <div
                key={catKey}
                className={`rounded-xl border p-3 transition ${
                  question.category === catKey
                    ? "border-[var(--brass)]/50 bg-amber-500/[0.06]"
                    : "border-[var(--line)] bg-white/[0.02]"
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ivory)]">{label}</span>
                  <span className="font-mono-tech font-bold text-[var(--brass)]">
                    {mastery}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 via-[var(--brass)] to-emerald-400 transition-all duration-500"
                    style={{ width: `${mastery}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--ivory-muted)]">
                  <span>
                    {rec ? `${rec.correct}/${rec.attempts} (${acc}%)` : "Not started"}
                  </span>
                  <span>Best: {rec?.bestStreak ?? 0}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
