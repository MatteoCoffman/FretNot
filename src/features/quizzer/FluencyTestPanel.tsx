import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  Ear,
  Eye,
  Guitar,
  Music,
  Music2,
  Play,
  RefreshCw,
  SkipForward,
  Sparkles,
  Timer,
  Volume2,
  XCircle,
} from "lucide-react";
import { PianoKeyboard } from "../../components/PianoKeyboard";
import { audioEngine } from "../../engines/audio/webAudioEngine";
import { midiEngine } from "../../engines/midi/midiEngine";
import {
  db,
  type PracticeSessionRecord,
} from "../../engines/storage/db";
import { useAppStore } from "../../store/useAppStore";
import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import {
  evaluateChallenge,
  formatMidiNoteName,
  midiToPitchClass,
} from "./challengeMatcher";
import {
  evaluateEarMidiAnswer,
  playEarAudio,
  playReferenceRoot,
  validateEarChoice,
  type EarInstrument,
} from "./earTraining";
import {
  computeFluencyScore,
  generateFluencySprint,
  type FluencyQuestion,
  type FluencyQuestionOutcome,
  type FluencyReport,
} from "./fluencyEngine";
import { StaffNotation } from "./StaffNotation";

type FluencyStage = "intro" | "running" | "results";

export function FluencyTestPanel() {
  const activeMidiNumbers = useLiveMidiStore((s) => s.activeMidiNumbers);
  const sustainDown = useLiveMidiStore((s) => s.sustainDown);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [stage, setStage] = useState<FluencyStage>("intro");
  const [questions, setQuestions] = useState<FluencyQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [outcomes, setOutcomes] = useState<FluencyQuestionOutcome[]>([]);
  const [report, setReport] = useState<FluencyReport | null>(null);
  const [pastRuns, setPastRuns] = useState<PracticeSessionRecord[]>([]);

  const [earInstrument, setEarInstrument] = useState<EarInstrument>("piano");
  const [flashStatus, setFlashStatus] = useState<"correct" | "missed" | null>(
    null
  );
  const [flashMessage, setFlashMessage] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const questionStartRef = useRef<number>(Date.now());
  const sprintStartRef = useRef<number>(Date.now());
  const lockQuestionIdxRef = useRef<number>(-1);
  const advanceTimerRef = useRef<number | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const all = await db.practiceSessions
        .where("tool")
        .equals("quizzer")
        .toArray();
      const fluencyRuns = all
        .filter((s) => s.mode === "fluency-test")
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 5);
      setPastRuns(fluencyRuns);
    } catch {
      // ignore IndexedDB absence
    }
  }, []);

  useEffect(() => {
    void loadHistory();
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      stopAudioRef.current?.();
    };
  }, [loadHistory]);

  // Live per-question timer
  useEffect(() => {
    if (stage !== "running" || flashStatus !== null) return;
    const id = window.setInterval(() => {
      setElapsedSec(
        Math.round(((Date.now() - questionStartRef.current) / 1000) * 10) / 10
      );
    }, 100);
    return () => window.clearInterval(id);
  }, [stage, currentIdx, flashStatus]);

  const currentQuestion: FluencyQuestion | null =
    stage === "running" ? questions[currentIdx] ?? null : null;

  // Auto-play ear question when entering an Ear step
  useEffect(() => {
    if (stage !== "running" || !currentQuestion?.earQuestion) return;
    stopAudioRef.current?.();
    stopAudioRef.current = playEarAudio(
      currentQuestion.earQuestion,
      earInstrument
    );
  }, [currentIdx, currentQuestion, earInstrument, stage]);

  const finishSprint = useCallback(
    (finalOutcomes: FluencyQuestionOutcome[]) => {
      const computed = computeFluencyScore(finalOutcomes);
      setReport(computed);
      setStage("results");

      const durationSec = Math.max(
        10,
        Math.round((Date.now() - sprintStartRef.current) / 1000)
      );
      void db.practiceSessions
        .add({
          tool: "quizzer",
          mode: "fluency-test",
          songTitle: `Daily Fluency Test (${computed.totalScore}/1000 • ${computed.grade})`,
          score: computed.totalScore,
          accuracy: computed.overallAccuracy,
          notesHit: computed.totalCorrect,
          notesMissed: computed.totalQuestions - computed.totalCorrect,
          weakCategories: computed.weakCategories,
          chordsPracticed: computed.missedItems.map((m) => m.label).slice(0, 10),
          durationSec,
          createdAt: Date.now(),
        })
        .then(() => loadHistory())
        .catch(() => {});
    },
    [loadHistory]
  );

  const recordOutcomeAndAdvance = useCallback(
    (correct: boolean, message: string) => {
      if (!currentQuestion) return;
      if (lockQuestionIdxRef.current === currentIdx) return;
      lockQuestionIdxRef.current = currentIdx;

      const responseMs = Math.max(
        200,
        Math.min(30000, Date.now() - questionStartRef.current)
      );

      const outcome: FluencyQuestionOutcome = {
        questionIndex: currentIdx,
        pillar: currentQuestion.pillar,
        category: currentQuestion.category,
        label: currentQuestion.label,
        correct,
        responseMs,
      };

      const nextOutcomes = [...outcomes, outcome];
      setOutcomes(nextOutcomes);
      setFlashStatus(correct ? "correct" : "missed");
      setFlashMessage(message);

      advanceTimerRef.current = window.setTimeout(() => {
        if (useLiveMidiStore.getState().sustainDown) {
          midiEngine.setVirtualSustain(false);
        }
        setFlashStatus(null);
        setFlashMessage(null);
        if (currentIdx + 1 >= questions.length) {
          finishSprint(nextOutcomes);
        } else {
          setCurrentIdx((i) => i + 1);
          setElapsedSec(0);
          questionStartRef.current = Date.now();
        }
      }, 720);
    },
    [currentIdx, currentQuestion, finishSprint, outcomes, questions.length]
  );

  const handleStartSprint = () => {
    stopAudioRef.current?.();
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
    }
    const sprint = generateFluencySprint();
    setQuestions(sprint);
    setOutcomes([]);
    setReport(null);
    setCurrentIdx(0);
    setFlashStatus(null);
    setFlashMessage(null);
    setElapsedSec(0);
    lockQuestionIdxRef.current = -1;
    questionStartRef.current = Date.now();
    sprintStartRef.current = Date.now();
    setStage("running");
  };

  // Live MIDI evaluation for Sight-Reading & Harmony questions
  const midiEvaluation = useMemo(() => {
    if (
      stage !== "running" ||
      !currentQuestion ||
      flashStatus !== null
    ) {
      return null;
    }
    if (currentQuestion.midiChallenge) {
      return evaluateChallenge(currentQuestion.midiChallenge, activeMidiNumbers);
    }
    if (
      currentQuestion.earQuestion &&
      currentQuestion.earQuestion.supportsMidiAnswer
    ) {
      return evaluateEarMidiAnswer(
        currentQuestion.earQuestion,
        activeMidiNumbers
      );
    }
    return null;
  }, [activeMidiNumbers, currentQuestion, flashStatus, stage]);

  useEffect(() => {
    if (
      stage !== "running" ||
      !currentQuestion ||
      flashStatus !== null ||
      !midiEvaluation?.matched
    ) {
      return;
    }
    recordOutcomeAndAdvance(true, `Clean match — ${currentQuestion.label}!`);
  }, [currentQuestion, flashStatus, midiEvaluation, recordOutcomeAndAdvance, stage]);

  const handleEarOptionClick = (optionId: string) => {
    if (!currentQuestion?.earQuestion || flashStatus !== null) return;
    const res = validateEarChoice(currentQuestion.earQuestion, optionId);
    recordOutcomeAndAdvance(
      res.correct,
      res.correct
        ? `Correct — ${res.correctLabel}!`
        : `Missed — it was ${res.correctLabel}`
    );
  };

  const handleSkipQuestion = () => {
    if (!currentQuestion || flashStatus !== null) return;
    recordOutcomeAndAdvance(false, `Skipped — ${currentQuestion.label}`);
  };

  const bestScore =
    pastRuns.length > 0
      ? Math.max(...pastRuns.map((r) => r.score ?? 0))
      : null;

  // ==================== STAGE 1: INTRO ====================
  if (stage === "intro") {
    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-6 rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-6 shadow-xl lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-4 lg:col-span-7">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brass)]/40 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ember)]">
                <Activity className="h-3.5 w-3.5" /> Daily Diagnostic Benchmark
              </div>
              <h2 className="font-display mt-3 mb-2 text-3xl font-semibold text-[var(--ivory)]">
                FretNot Fluency Test
              </h2>
              <p className="m-0 text-sm leading-relaxed text-[var(--ivory-muted)]">
                Measure your real-time musical fluency across sight-reading, harmony,
                and ear training in one focused 10-question sprint. Scored from{" "}
                <strong className="text-[var(--ivory)]">0 to 1000</strong> based on
                both accuracy and response speed — then handed directly to your AI
                Coach to target your weakest pillar.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-200">
                  <Eye className="h-4 w-4" /> 4 Sight-Reading
                </div>
                <p className="mt-1 mb-0 text-[11px] text-[var(--ivory-muted)]">
                  Treble, bass, intervals & grand-staff chords on MIDI/virtual keys.
                </p>
              </div>
              <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                  <Music className="h-4 w-4" /> 3 Harmony & Chords
                </div>
                <p className="mt-1 mb-0 text-[11px] text-[var(--ivory-muted)]">
                  Triads, exact bass inversions, and jazz 7th/9th voicings.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
                  <Ear className="h-4 w-4" /> 3 Ear Training
                </div>
                <p className="mt-1 mb-0 text-[11px] text-[var(--ivory-muted)]">
                  Intervals, chord qualities, inversions & progressions by ear.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartSprint}
                className="flex items-center gap-2 rounded-xl bg-[var(--brass)] px-6 py-3 text-sm font-bold text-[#14110e] shadow-lg transition hover:bg-[var(--ember)]"
              >
                <Play className="h-4 w-4 fill-current" />
                Start 10-Question Fluency Sprint
              </button>
              <span className="text-xs text-[var(--ivory-muted)]">
                Takes ~2 minutes • Works with MIDI, QWERTY, or Mouse
              </span>
            </div>
          </div>

          {/* Right: Recent Fluency History Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
                  Personal Fluency Benchmark
                </span>
                {bestScore !== null && (
                  <span className="font-mono-tech rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-[var(--ember)]">
                    Best: {bestScore}
                  </span>
                )}
              </div>

              {pastRuns.length > 0 ? (
                <div className="mt-3 flex flex-col gap-2">
                  {pastRuns.map((run) => (
                    <div
                      key={run.id ?? run.createdAt}
                      className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-white/[0.03] px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[var(--ivory)]">
                          Score: {run.score ?? "—"} / 1000
                        </div>
                        <div className="text-[10px] text-[var(--ivory-muted)]">
                          {new Date(run.createdAt).toLocaleDateString()} •{" "}
                          {run.accuracy}% accuracy
                        </div>
                      </div>
                      {run.weakCategories && run.weakCategories.length > 0 && (
                        <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                          Focus: {run.weakCategories[0]}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] bg-white/[0.02] p-6 text-center">
                  <Award className="mb-2 h-6 w-6 text-[var(--brass)] opacity-75" />
                  <p className="m-0 text-xs font-medium text-[var(--ivory)]">
                    No Fluency Runs Logged Yet
                  </p>
                  <p className="mt-1 mb-0 text-[11px] text-[var(--ivory-muted)]">
                    Complete your first 10-question diagnostic to unlock your
                    0–1000 score & 3-pillar radar!
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-xl bg-white/[0.03] px-3.5 py-2.5 text-[11px] text-[var(--ivory-muted)]">
              <strong className="text-[var(--ivory)]">Scoring formula:</strong>{" "}
              70% accuracy + 30% reaction speed bonus (≤2.2s earns full speed
              credit).
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE 3: DIAGNOSTIC RESULTS ====================
  if (stage === "results" && report) {
    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-6 rounded-2xl border border-[var(--brass)]/40 bg-[var(--panel-raised)] p-6 shadow-xl lg:grid-cols-12">
          {/* Big 0-1000 Fluency Score Badge */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--line-strong)] bg-gradient-to-b from-amber-500/15 to-[var(--panel)] p-6 text-center lg:col-span-4">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--brass)]">
              FretNot Fluency Score
            </span>
            <div className="font-mono-tech mt-2 text-6xl font-extrabold tracking-tight text-[var(--ivory)]">
              {report.totalScore}
            </div>
            <div className="mt-1 text-xs text-[var(--ivory-muted)]">out of 1000</div>
            <span className="mt-3 rounded-full border border-[var(--brass)]/50 bg-[var(--brass)]/20 px-4 py-1 text-xs font-bold uppercase tracking-wider text-[var(--ember)]">
              {report.grade}
            </span>
            <div className="mt-4 grid w-full grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-black/25 p-2">
                <div className="text-[10px] text-[var(--ivory-muted)]">Accuracy</div>
                <div className="font-mono-tech font-bold text-emerald-300">
                  {report.totalCorrect}/{report.totalQuestions} ({report.overallAccuracy}%)
                </div>
              </div>
              <div className="rounded-lg bg-black/25 p-2">
                <div className="text-[10px] text-[var(--ivory-muted)]">Avg Speed</div>
                <div className="font-mono-tech font-bold text-sky-300">
                  {(report.avgResponseMs / 1000).toFixed(1)}s
                </div>
              </div>
            </div>
          </div>

          {/* 3-Pillar Breakdown Bar Card */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-8">
            <div>
              <h3 className="font-display m-0 text-xl font-semibold text-[var(--ivory)]">
                3-Pillar Diagnostic Breakdown
              </h3>
              <p className="mt-1 mb-0 text-xs text-[var(--ivory-muted)]">
                Saved to practice telemetry — weakest pillar:{" "}
                <strong className="text-amber-200">{report.weakestPillar.label}</strong>
              </p>

              <div className="mt-4 flex flex-col gap-3.5">
                {report.pillars.map((pillar) => {
                  const isWeakest = pillar.id === report.weakestPillar.id;
                  return (
                    <div
                      key={pillar.id}
                      className={`rounded-xl border p-3.5 ${
                        isWeakest
                          ? "border-amber-400/50 bg-amber-500/10"
                          : "border-[var(--line)] bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--ivory)]">
                            {pillar.label}
                          </span>
                          {isWeakest && (
                            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                              Priority Focus
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 font-mono-tech">
                          <span className="text-[var(--ivory-muted)]">
                            {pillar.correct}/{pillar.total} ({pillar.accuracy}%)
                          </span>
                          <span className="text-sky-300">
                            {(pillar.avgResponseMs / 1000).toFixed(1)}s
                          </span>
                          <span className="font-bold text-[var(--ember)]">
                            {pillar.pillarScore}/100
                          </span>
                        </div>
                      </div>
                      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            pillar.pillarScore >= 80
                              ? "bg-gradient-to-r from-emerald-500 to-emerald-300"
                              : pillar.pillarScore >= 55
                                ? "bg-gradient-to-r from-[var(--copper)] to-[var(--ember)]"
                                : "bg-gradient-to-r from-rose-500 to-amber-400"
                          }`}
                          style={{ width: `${pillar.pillarScore}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {report.missedItems.length > 0 && (
                <div className="mt-4 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-xs">
                  <div className="font-semibold text-rose-200">
                    Missed Items ({report.missedItems.length}):
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {report.missedItems.map((item, idx) => (
                      <span
                        key={`${item.label}-${idx}`}
                        className="rounded-lg bg-black/25 px-2.5 py-1 text-[11px] text-rose-100"
                      >
                        {item.pillarLabel}: {item.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setActiveTab("coach")}
                className="flex items-center gap-2 rounded-xl bg-[var(--brass)] px-5 py-2.5 text-xs font-bold text-[#14110e] shadow-lg transition hover:bg-[var(--ember)]"
              >
                <Sparkles className="h-4 w-4" />
                Train My Weakest Skill with AI Coach
              </button>
              <button
                type="button"
                onClick={handleStartSprint}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-white/5 px-4 py-2.5 text-xs font-semibold text-[var(--ivory)] hover:bg-white/10"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retake Fluency Sprint
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE 2: ACTIVE 10-QUESTION SPRINT ====================
  if (!currentQuestion) return null;

  const midiChallenge = currentQuestion.midiChallenge;
  const earQuestion = currentQuestion.earQuestion;

  return (
    <div className="flex flex-col gap-4">
      {/* 10-Segment Sprint Progress Bar */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono-tech font-bold text-[var(--ember)]">
              Q{currentIdx + 1} / {questions.length}
            </span>
            <span className="font-semibold text-[var(--ivory)]">
              Pillar: {currentQuestion.pillarLabel}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 font-mono-tech text-sky-300">
              <Timer className="h-3.5 w-3.5" /> {elapsedSec.toFixed(1)}s
            </span>
            <button
              type="button"
              onClick={handleSkipQuestion}
              disabled={flashStatus !== null}
              className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[var(--ivory-muted)] hover:bg-white/10 hover:text-[var(--ivory)] disabled:opacity-50"
            >
              <SkipForward className="h-3 w-3" /> Skip
            </button>
          </div>
        </div>

        <div className="grid grid-cols-10 gap-1.5">
          {questions.map((q, idx) => {
            const past = outcomes[idx];
            const isCurrent = idx === currentIdx;
            let barClass = "bg-white/10";
            if (past) {
              barClass = past.correct ? "bg-emerald-400" : "bg-rose-400";
            } else if (isCurrent) {
              barClass = "bg-[var(--ember)] animate-pulse";
            }
            return (
              <div
                key={q.index}
                title={`Q${idx + 1}: ${q.pillarLabel}`}
                className={`h-2 rounded-full transition-all ${barClass}`}
              />
            );
          })}
        </div>
      </div>

      {/* Flash Banner on Answer */}
      {flashStatus && flashMessage && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            flashStatus === "correct"
              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
              : "border-rose-400/50 bg-rose-500/15 text-rose-200"
          }`}
        >
          {flashStatus === "correct" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <XCircle className="h-4 w-4" />
          )}
          {flashMessage}
        </div>
      )}

      {/* MIDI Challenge Stage (Sight-Reading OR Harmony/Chord Building) */}
      {midiChallenge && (
        <>
          <div className="grid grid-cols-1 gap-5 rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-5 shadow-xl lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-4 lg:col-span-6">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
                  {currentQuestion.pillarLabel} • {midiChallenge.subtitle}
                </span>
                <h2 className="font-display mt-1.5 mb-1 text-3xl font-semibold text-[var(--ivory)]">
                  {midiChallenge.title}
                </h2>
                <p className="m-0 text-sm text-[var(--ivory-muted)]">
                  {midiChallenge.prompt}
                </p>

                {midiChallenge.requiredBassPitchClass !== null &&
                  midiChallenge.requiredBassPitchClass !== undefined && (
                    <div className="mt-3 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
                      Lowest Bass Key Required: {midiChallenge.bassLabel}
                    </div>
                  )}

                {midiEvaluation?.feedback && (
                  <p className="mt-3 mb-0 text-xs font-medium text-amber-200">
                    {midiEvaluation.feedback}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 text-xs">
                {midiChallenge.mode !== "sight-reading" ? (
                  <button
                    type="button"
                    onClick={() => {
                      void audioEngine.init().then(() => {
                        audioEngine.playChord(midiChallenge.displayMidis, 1.4, 24);
                      });
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--brass)]/40 bg-[var(--brass)]/15 px-3 py-1.5 font-semibold text-[var(--ember)]"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Hear Reference
                  </button>
                ) : (
                  <span className="text-[var(--ivory-muted)]">
                    Play the exact notated pitch(es) — no hints during diagnostic!
                  </span>
                )}
                <span className="font-mono-tech text-[var(--ivory-muted)]">
                  Playing:{" "}
                  <strong className="text-[var(--ivory)]">
                    {activeMidiNumbers.length > 0
                      ? activeMidiNumbers.map((m) => formatMidiNoteName(m)).join(" ")
                      : "—"}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col justify-center lg:col-span-6">
              <StaffNotation
                midis={midiChallenge.displayMidis}
                clef={midiChallenge.clef ?? "grand"}
                matchedMidis={
                  midiChallenge.exactPitch
                    ? midiEvaluation?.hitMidis ?? []
                    : midiChallenge.displayMidis.filter((m) =>
                        activeMidiNumbers
                          .map(midiToPitchClass)
                          .includes(midiToPitchClass(m))
                      )
                }
                caption={midiChallenge.exactPitch ? "Exact Octave" : "Target Voicing"}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-[0.14em] text-[var(--brass)]">
                Play Answer on MIDI or Virtual Piano
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => midiEngine.setVirtualSustain(!sustainDown)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    sustainDown
                      ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                      : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)]"
                  }`}
                >
                  {sustainDown ? "Sustain Latch: ON" : "Latch Keys (Click Chords)"}
                </button>
                {activeMidiNumbers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      midiEngine.setVirtualSustain(false);
                      useLiveMidiStore.getState().clearAllNotes();
                    }}
                    className="rounded-lg border border-[var(--line)] bg-white/5 px-2.5 py-1 text-[11px] text-[var(--ivory-muted)]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <PianoKeyboard
              startMidi={36}
              endMidi={84}
              showNoteLabels={midiChallenge.mode !== "sight-reading"}
            />
          </div>
        </>
      )}

      {/* Ear Training Question Stage */}
      {earQuestion && (
        <div className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
                Ear Training • {earQuestion.subtitle}
              </span>
              <h2 className="font-display mt-1 mb-0 text-2xl font-semibold text-[var(--ivory)]">
                {earQuestion.prompt}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--ink-soft)] p-0.5">
                <button
                  type="button"
                  onClick={() => setEarInstrument("piano")}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                    earInstrument === "piano"
                      ? "bg-[var(--brass)] text-[#14110e]"
                      : "text-[var(--ivory-muted)]"
                  }`}
                >
                  <Music2 className="h-3 w-3" /> Piano
                </button>
                <button
                  type="button"
                  onClick={() => setEarInstrument("guitar")}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                    earInstrument === "guitar"
                      ? "bg-[var(--brass)] text-[#14110e]"
                      : "text-[var(--ivory-muted)]"
                  }`}
                >
                  <Guitar className="h-3 w-3" /> Guitar
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopAudioRef.current?.();
                  stopAudioRef.current = playEarAudio(earQuestion, earInstrument);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-[var(--brass)] px-4 py-2 text-xs font-bold text-[#14110e] hover:bg-[var(--ember)]"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Replay Audio
              </button>

              <button
                type="button"
                onClick={() => playReferenceRoot(earQuestion, earInstrument)}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-white/5 px-3 py-2 text-xs font-semibold text-[var(--ivory)]"
              >
                <Volume2 className="h-3.5 w-3.5 text-[var(--brass)]" /> Reference
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {earQuestion.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={flashStatus !== null}
                onClick={() => handleEarOptionClick(opt.id)}
                className="flex flex-col items-start rounded-xl border border-[var(--line-strong)] bg-white/[0.04] px-3.5 py-3 text-left text-[var(--ivory)] transition hover:border-[var(--brass)] hover:bg-amber-500/15 disabled:opacity-60"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{opt.label}</span>
                  {opt.shortLabel && opt.shortLabel !== opt.label && (
                    <span className="font-mono-tech text-[11px] font-bold text-[var(--brass)]">
                      {opt.shortLabel}
                    </span>
                  )}
                </div>
                {opt.sublabel && (
                  <span className="mt-0.5 text-[11px] text-[var(--ivory-muted)]">
                    {opt.sublabel}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
