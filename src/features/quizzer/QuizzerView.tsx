import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  Ear,
  Eye,
  EyeOff,
  Flame,
  GraduationCap,
  Layers,
  ListMusic,
  Music,
  RefreshCw,
  SkipForward,
  Sparkles,
  Timer,
  TrendingUp,
  Volume2,
  X,
} from "lucide-react";
import { PianoKeyboard } from "../../components/PianoKeyboard";
import { audioEngine } from "../../engines/audio/webAudioEngine";
import { midiEngine } from "../../engines/midi/midiEngine";
import {
  db,
  type QuizProgressRecord,
} from "../../engines/storage/db";
import { detectChordFromMidi } from "../../engines/theory/chordDetector";
import type { ChordToneRole } from "../../engines/theory/chordToneRoles";
import { useAppStore } from "../../store/useAppStore";
import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import {
  createChallengeFromPendingDrill,
  generateChordChallenge,
  generateInversionChallenge,
  generateProgressionChallenge,
  generateScaleChallenge,
  generateSightReadingChallenge,
  PROGRESSION_PRESETS,
  SCALE_DEFINITIONS,
  type ChordTier,
  type SightReadingLevel,
} from "./challengeGenerator";
import {
  computeMasteryScore,
  evaluateChallenge,
  evaluateScaleStep,
  formatMidiNoteName,
  formatPitchClassName,
  midiToPitchClass,
  type QuizChallenge,
  type QuizMode,
  type StaffClefMode,
} from "./challengeMatcher";
import {
  THEORY_LESSONS,
  type LessonCard,
  type TheoryLesson,
} from "./lessonsData";
import { EarTrainingPanel } from "./EarTrainingPanel";
import { FluencyTestPanel } from "./FluencyTestPanel";
import { StaffNotation } from "./StaffNotation";

type QuizzerWorkspaceTab = "practice" | "ear" | "fluency" | "lessons";

const MODE_TABS: {
  id: QuizMode;
  label: string;
  shortDesc: string;
}[] = [
  { id: "chords", label: "Chord Builder", shortDesc: "Triads, 7ths, 9ths/13ths & Dim7" },
  { id: "inversions", label: "Inversions", shortDesc: "Exact bass pitch class verified" },
  { id: "scale", label: "Scale Runner", shortDesc: "Step-by-step ascending modes" },
  { id: "progression", label: "Progression Drill", shortDesc: "4-chord harmonic cadences" },
  { id: "sight-reading", label: "Sight-Reading", shortDesc: "Grand staff exact pitch" },
];

const CATEGORY_LABELS: Record<string, string> = {
  chords: "Chord Builder",
  inversions: "Inversions",
  scale: "Scale / Mode Runner",
  progression: "Progression Drills",
  "sight-reading": "Staff Sight-Reading",
};

const SCALE_ROOT_OPTIONS = ["C", "D", "Eb", "E", "F", "G", "A", "Bb"];

function roleStringToToneRole(role?: string): ChordToneRole {
  if (!role) return "extension";
  const lower = role.toLowerCase();
  if (lower.includes("root") || lower === "1" || lower === "8") return "root";
  if (lower === "3rd") return "thirdMajor";
  if (lower === "b3") return "thirdMinor";
  if (lower.includes("5")) return "fifth";
  if (lower === "maj7" || lower === "7") return "seventhMajor";
  if (lower === "b7" || lower === "bb7") return "seventhMinor";
  if (lower === "9th" || lower === "2nd" || lower === "2") return "ninthMajor";
  if (lower === "b9" || lower === "b2") return "ninthMinor";
  if (lower.includes("11") || lower.includes("4")) return "eleventh";
  if (lower === "13th" || lower === "6th" || lower === "6") return "thirteenthMajor";
  if (lower === "b13" || lower === "b6") return "thirteenthMinor";
  return "extension";
}

export function QuizzerView() {
  const activeMidiNumbers = useLiveMidiStore((s) => s.activeMidiNumbers);
  const sustainDown = useLiveMidiStore((s) => s.sustainDown);
  const pendingDrill = useAppStore((s) => s.pendingDrill);
  const clearPendingDrill = useAppStore((s) => s.clearPendingDrill);

  const [workspaceTab, setWorkspaceTab] = useState<QuizzerWorkspaceTab>("practice");
  const [mode, setMode] = useState<QuizMode>("chords");

  // Mode-specific configuration
  const [chordTier, setChordTier] = useState<ChordTier>("all");
  const [scaleRoot, setScaleRoot] = useState<string>("D");
  const [scaleId, setScaleId] = useState<string>("dorian");
  const [progressionPresetId, setProgressionPresetId] = useState<string>("jazz-251-c");
  const [sightLevel, setSightLevel] = useState<SightReadingLevel>("single");
  const [sightClef, setSightClef] = useState<StaffClefMode>("grand");

  // Active challenge & step state
  const [challenge, setChallenge] = useState<QuizChallenge>(() =>
    generateChordChallenge("all")
  );
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [showHint, setShowHint] = useState<boolean>(true);
  const [showStaff, setShowStaff] = useState<boolean>(true);
  const [justMatched, setJustMatched] = useState<boolean>(false);
  const [wrongStepNotice, setWrongStepNotice] = useState<string | null>(null);

  // Session HUD metrics
  const [sessionStreak, setSessionStreak] = useState<number>(0);
  const [sessionAttempts, setSessionAttempts] = useState<number>(0);
  const [sessionCorrect, setSessionCorrect] = useState<number>(0);
  const [responseTimesMs, setResponseTimesMs] = useState<number[]>([]);
  const [sessionSavedNotice, setSessionSavedNotice] = useState<string | null>(null);

  // Theory Lessons state
  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    THEORY_LESSONS[0].id
  );
  const [playingExampleId, setPlayingExampleId] = useState<string | null>(null);

  // Dexie mastery progress
  const [progressMap, setProgressMap] = useState<Record<string, QuizProgressRecord>>({});

  // Refs for timing, anti-bounce, and session logging
  const challengeStartedAtRef = useRef<number>(Date.now());
  const sessionStartedAtRef = useRef<number>(Date.now());
  const advanceTimerRef = useRef<number | null>(null);
  const playbackTimersRef = useRef<number[]>([]);
  const stepLockUntilRef = useRef<number>(0);
  const lockedChallengeIdRef = useRef<string | null>(null);
  const practicedChordsRef = useRef<Set<string>>(new Set());
  const unloggedAttemptsRef = useRef<number>(0);
  const sessionCorrectRef = useRef<number>(0);
  const sessionAttemptsRef = useRef<number>(0);
  const sessionStreakRef = useRef<number>(0);
  const modeRef = useRef<QuizMode>(mode);

  modeRef.current = mode;

  // Load Dexie quiz progress on mount
  const refreshProgressFromDb = useCallback(async () => {
    try {
      const rows = await db.quizProgress.toArray();
      const map: Record<string, QuizProgressRecord> = {};
      for (const row of rows) {
        map[row.category] = row;
      }
      setProgressMap(map);
    } catch {
      // IndexedDB unavailable in non-browser/test env
    }
  }, []);

  useEffect(() => {
    void refreshProgressFromDb();
  }, [refreshProgressFromDb]);

  // Helper to clear scheduled timeouts
  const clearPlaybackTimers = useCallback(() => {
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];
  }, []);

  // Save session summary to Dexie practiceSessions so AI Coach sees Quizzer telemetry
  const logPracticeSession = useCallback(
    async (explicit = false) => {
      if (unloggedAttemptsRef.current === 0 && !explicit) return;
      const attempts = sessionAttemptsRef.current;
      if (attempts === 0) return;

      const correct = sessionCorrectRef.current;
      const accuracy = Math.round((correct / attempts) * 100);
      const durationSec = Math.max(
        5,
        Math.round((Date.now() - sessionStartedAtRef.current) / 1000)
      );

      try {
        await db.practiceSessions.add({
          tool: "quizzer",
          mode: modeRef.current,
          songTitle: `Quizzer: ${CATEGORY_LABELS[modeRef.current] ?? modeRef.current}`,
          accuracy,
          streak: sessionStreakRef.current,
          notesHit: correct,
          notesMissed: Math.max(0, attempts - correct),
          chordsPracticed: Array.from(practicedChordsRef.current).slice(0, 12),
          weakCategories: accuracy < 75 ? [modeRef.current] : [],
          durationSec,
          createdAt: Date.now(),
        });
        unloggedAttemptsRef.current = 0;
        if (explicit) {
          setSessionSavedNotice("Session saved to AI Coach telemetry!");
          window.setTimeout(() => setSessionSavedNotice(null), 2600);
        }
      } catch {
        // ignore storage errors
      }
    },
    []
  );

  // Flush session telemetry on unmount
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      clearPlaybackTimers();
      void logPracticeSession(false);
    };
  }, [clearPlaybackTimers, logPracticeSession]);

  // Persist individual challenge result to Dexie quizProgress
  const recordCategoryResult = useCallback(
    async (category: string, wasCorrect: boolean, responseMs: number) => {
      try {
        const existing = await db.quizProgress.get(category);
        const attempts = (existing?.attempts ?? 0) + 1;
        const correct = (existing?.correct ?? 0) + (wasCorrect ? 1 : 0);
        const streak = wasCorrect ? (existing?.streak ?? 0) + 1 : 0;
        const bestStreak = Math.max(existing?.bestStreak ?? 0, streak);
        const prevAvg = existing?.avgResponseMs ?? responseMs;
        const avgResponseMs = existing
          ? Math.round(prevAvg * 0.75 + responseMs * 0.25)
          : Math.round(responseMs);
        const mastery = computeMasteryScore(attempts, correct, streak);

        const record: QuizProgressRecord = {
          category,
          attempts,
          correct,
          streak,
          bestStreak,
          avgResponseMs,
          mastery,
          updatedAt: Date.now(),
        };
        await db.quizProgress.put(record);
        setProgressMap((prev) => ({ ...prev, [category]: record }));
      } catch {
        // ignore IndexedDB failures
      }
    },
    []
  );

  // Create a new challenge for a mode
  const buildChallengeForMode = useCallback(
    (
      targetMode: QuizMode,
      opts?: {
        tier?: ChordTier;
        root?: string;
        scale?: string;
        presetId?: string;
        level?: SightReadingLevel;
        clef?: StaffClefMode;
        prevSymbol?: string;
      }
    ): QuizChallenge => {
      switch (targetMode) {
        case "chords":
          return generateChordChallenge(opts?.tier ?? chordTier, opts?.prevSymbol);
        case "inversions":
          return generateInversionChallenge(opts?.prevSymbol);
        case "scale":
          return generateScaleChallenge(
            opts?.root ?? scaleRoot,
            opts?.scale ?? scaleId
          );
        case "progression":
          return generateProgressionChallenge(
            opts?.presetId ?? progressionPresetId
          );
        case "sight-reading":
          return generateSightReadingChallenge(
            opts?.level ?? sightLevel,
            opts?.clef ?? sightClef,
            opts?.prevSymbol
          );
      }
    },
    [chordTier, progressionPresetId, scaleId, scaleRoot, sightClef, sightLevel]
  );

  const loadNewChallenge = useCallback(
    (next: QuizChallenge) => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      lockedChallengeIdRef.current = null;
      setChallenge(next);
      setStepIndex(0);
      setJustMatched(false);
      setWrongStepNotice(null);
      challengeStartedAtRef.current = Date.now();
    },
    []
  );

  // Auto-pick up AI Coach `pendingDrill` from useAppStore!
  useEffect(() => {
    if (!pendingDrill) return;
    const drillChallenge = createChallengeFromPendingDrill(pendingDrill);
    setWorkspaceTab("practice");
    setMode(drillChallenge.mode);
    setShowHint(true);
    loadNewChallenge(drillChallenge);
    clearPendingDrill();
  }, [pendingDrill, clearPendingDrill, loadNewChallenge]);

  // Switch quiz mode
  const handleSelectMode = (nextMode: QuizMode) => {
    if (nextMode !== mode) {
      void logPracticeSession(false);
    }
    setMode(nextMode);
    setWorkspaceTab("practice");
    // Hide hint by default in sight-reading so it's a real reading challenge
    if (nextMode === "sight-reading") {
      setShowHint(false);
      setShowStaff(true);
    }
    const next = buildChallengeForMode(nextMode);
    loadNewChallenge(next);
  };

  // Current active step (for progression or single challenge)
  const activeStep = useMemo(() => {
    if (challenge.mode === "progression" && challenge.progressionSteps) {
      return challenge.progressionSteps[stepIndex] ?? challenge.progressionSteps[0];
    }
    return null;
  }, [challenge, stepIndex]);

  const currentTargetMidis = useMemo(() => {
    if (challenge.mode === "scale" && challenge.scaleSteps) {
      return challenge.scaleSteps.map((s) => s.midi);
    }
    if (activeStep) {
      return activeStep.displayMidis;
    }
    return challenge.displayMidis;
  }, [activeStep, challenge]);

  const currentTargetTones = useMemo(() => {
    if (activeStep) return activeStep.targetTones;
    return challenge.targetTones;
  }, [activeStep, challenge]);

  // Live evaluation for chord / inversion / progression / sight-reading
  const evaluation = useMemo(() => {
    if (challenge.mode === "scale") return null;
    return evaluateChallenge(challenge, activeMidiNumbers, stepIndex);
  }, [challenge, activeMidiNumbers, stepIndex]);

  // Live detected chord readout for user feedback
  const liveDetected = useMemo(
    () => detectChordFromMidi(activeMidiNumbers),
    [activeMidiNumbers]
  );

  // Complete a full challenge (update HUD, Dexie, and auto-advance)
  const handleChallengeCompleted = useCallback(
    (completedChallenge: QuizChallenge) => {
      if (lockedChallengeIdRef.current === completedChallenge.id) return;
      lockedChallengeIdRef.current = completedChallenge.id;

      const elapsedMs = Math.max(
        180,
        Math.min(30000, Date.now() - challengeStartedAtRef.current)
      );

      setJustMatched(true);
      setWrongStepNotice(null);

      setSessionAttempts((a) => {
        const next = a + 1;
        sessionAttemptsRef.current = next;
        return next;
      });
      setSessionCorrect((c) => {
        const next = c + 1;
        sessionCorrectRef.current = next;
        return next;
      });
      setSessionStreak((s) => {
        const next = s + 1;
        sessionStreakRef.current = next;
        return next;
      });
      setResponseTimesMs((prev) => [...prev.slice(-19), elapsedMs]);

      if (completedChallenge.symbol) {
        practicedChordsRef.current.add(completedChallenge.symbol);
      }
      if (completedChallenge.progressionSteps) {
        completedChallenge.progressionSteps.forEach((s) =>
          practicedChordsRef.current.add(s.symbol)
        );
      }

      unloggedAttemptsRef.current += 1;
      void recordCategoryResult(completedChallenge.category, true, elapsedMs);

      // Auto-log session to Dexie every 4 completed challenges or on progression/scale completion
      if (
        unloggedAttemptsRef.current >= 4 ||
        completedChallenge.mode === "progression" ||
        completedChallenge.mode === "scale"
      ) {
        void logPracticeSession(false);
      }

      // Auto-advance after brief celebratory pause
      advanceTimerRef.current = window.setTimeout(() => {
        if (useLiveMidiStore.getState().sustainDown) {
          midiEngine.setVirtualSustain(false);
        }
        if (completedChallenge.sourceLabel === "AI Coach Drill") {
          // Replay custom AI Coach drill cleanly from step 0 so user can loop it
          lockedChallengeIdRef.current = null;
          setStepIndex(0);
          setJustMatched(false);
          challengeStartedAtRef.current = Date.now();
          return;
        }
        const next = buildChallengeForMode(completedChallenge.mode, {
          prevSymbol: completedChallenge.symbol,
        });
        loadNewChallenge(next);
      }, 900);
    },
    [buildChallengeForMode, loadNewChallenge, logPracticeSession, recordCategoryResult]
  );

  // Watch live MIDI notes against current challenge
  useEffect(() => {
    if (workspaceTab !== "practice" || justMatched) return;

    // 1. Scale / Mode Runner step-by-step matching
    if (challenge.mode === "scale" && challenge.scaleSteps) {
      if (Date.now() < stepLockUntilRef.current) return;
      const stepEval = evaluateScaleStep(
        activeMidiNumbers,
        challenge.scaleSteps,
        stepIndex,
        false
      );
      if (stepEval.stepMatched) {
        setWrongStepNotice(null);
        stepLockUntilRef.current = Date.now() + 90;
        if (stepIndex + 1 >= challenge.scaleSteps.length) {
          setStepIndex(challenge.scaleSteps.length);
          handleChallengeCompleted(challenge);
        } else {
          setStepIndex((idx) => idx + 1);
        }
      } else if (stepEval.wrongNote && stepEval.feedback) {
        setWrongStepNotice(stepEval.feedback);
      }
      return;
    }

    // 2. Progression Drill multi-chord advancement
    if (
      challenge.mode === "progression" &&
      challenge.progressionSteps &&
      evaluation?.matched
    ) {
      if (Date.now() < stepLockUntilRef.current) return;
      stepLockUntilRef.current = Date.now() + 380;

      if (stepIndex + 1 >= challenge.progressionSteps.length) {
        handleChallengeCompleted(challenge);
      } else {
        if (useLiveMidiStore.getState().sustainDown) {
          midiEngine.setVirtualSustain(false);
        }
        setStepIndex((idx) => idx + 1);
      }
      return;
    }

    // 3. Single-step modes (Chords, Inversions, Sight-Reading)
    if (evaluation?.matched) {
      handleChallengeCompleted(challenge);
    }
  }, [
    activeMidiNumbers,
    challenge,
    evaluation,
    handleChallengeCompleted,
    justMatched,
    stepIndex,
    workspaceTab,
  ]);

  // Skip current challenge (records a miss in session & Dexie progress)
  const handleSkipChallenge = () => {
    const elapsedMs = Math.max(
      300,
      Math.min(30000, Date.now() - challengeStartedAtRef.current)
    );
    setSessionAttempts((a) => {
      const next = a + 1;
      sessionAttemptsRef.current = next;
      return next;
    });
    setSessionStreak(0);
    sessionStreakRef.current = 0;
    unloggedAttemptsRef.current += 1;
    void recordCategoryResult(challenge.category, false, elapsedMs);

    const next = buildChallengeForMode(challenge.mode, {
      prevSymbol: challenge.symbol,
    });
    loadNewChallenge(next);
  };

  // Hear current target via audioEngine
  const handleHearTarget = async () => {
    await audioEngine.init();
    clearPlaybackTimers();

    if (challenge.mode === "scale" && challenge.scaleSteps) {
      challenge.scaleSteps.forEach((step, idx) => {
        const t = window.setTimeout(() => {
          audioEngine.playChord([step.midi], 0.55, 0);
        }, idx * 240);
        playbackTimersRef.current.push(t);
      });
      return;
    }

    if (challenge.mode === "progression" && challenge.progressionSteps) {
      const current = challenge.progressionSteps[stepIndex];
      if (current) {
        audioEngine.playChord(current.displayMidis, 1.5, 25);
      }
      return;
    }

    audioEngine.playChord(currentTargetMidis, 1.6, 28);
  };

  const handleHearFullProgression = async () => {
    if (!challenge.progressionSteps) return;
    await audioEngine.init();
    clearPlaybackTimers();
    challenge.progressionSteps.forEach((step, idx) => {
      const t = window.setTimeout(() => {
        audioEngine.playChord(step.displayMidis, 1.15, 22);
      }, idx * 950);
      playbackTimersRef.current.push(t);
    });
  };

  // Play example from a Theory Lesson card
  const handlePlayLessonExample = async (card: LessonCard) => {
    await audioEngine.init();
    clearPlaybackTimers();
    setPlayingExampleId(card.id);

    if (card.exampleProgression && card.exampleProgression.length > 0) {
      card.exampleProgression.forEach((item, idx) => {
        const t = window.setTimeout(() => {
          audioEngine.playChord(item.midis, 1.05, 22);
        }, idx * 900);
        playbackTimersRef.current.push(t);
      });
      const doneTimer = window.setTimeout(() => {
        setPlayingExampleId(null);
      }, card.exampleProgression.length * 900 + 300);
      playbackTimersRef.current.push(doneTimer);
    } else if (card.exampleMidis && card.exampleMidis.length > 0) {
      if (card.exampleMidis.length >= 6) {
        // Play ascending scale fragment
        card.exampleMidis.forEach((m, idx) => {
          const t = window.setTimeout(() => {
            audioEngine.playChord([m], 0.5, 0);
          }, idx * 210);
          playbackTimersRef.current.push(t);
        });
        const doneTimer = window.setTimeout(() => {
          setPlayingExampleId(null);
        }, card.exampleMidis.length * 210 + 300);
        playbackTimersRef.current.push(doneTimer);
      } else {
        audioEngine.playChord(card.exampleMidis, 1.5, 25);
        const doneTimer = window.setTimeout(() => {
          setPlayingExampleId(null);
        }, 1200);
        playbackTimersRef.current.push(doneTimer);
      }
    }
  };

  // Launch a Theory Lesson card directly into real-time MIDI practice!
  const handlePracticeLessonCard = (card: LessonCard) => {
    const action = card.practiceAction;
    setWorkspaceTab("practice");
    setMode(action.mode);
    setShowHint(true);

    if (action.mode === "progression" && action.chords && action.chords.length > 0) {
      const custom = createChallengeFromPendingDrill({
        id: `lesson-${card.id}-${Date.now()}`,
        title: action.title,
        description: action.description,
        chords: action.chords,
        mode: "progression",
      });
      custom.sourceLabel = "Theory Lesson Drill";
      loadNewChallenge(custom);
      return;
    }

    if (action.mode === "scale") {
      const root = action.scaleRoot ?? "D";
      const sId = action.scaleType ?? "dorian";
      setScaleRoot(root);
      setScaleId(sId);
      const next = generateScaleChallenge(root, sId);
      next.sourceLabel = "Theory Lesson Drill";
      loadNewChallenge(next);
      return;
    }

    if (action.mode === "chords") {
      const tier = action.chordTier ?? "all";
      setChordTier(tier);
      const next = generateChordChallenge(tier);
      next.sourceLabel = "Theory Lesson Drill";
      loadNewChallenge(next);
      return;
    }

    if (action.mode === "sight-reading") {
      setSightLevel("interval");
      setShowHint(false);
      const next = generateSightReadingChallenge("interval", sightClef);
      next.sourceLabel = "Theory Lesson Drill";
      loadNewChallenge(next);
      return;
    }

    const next = buildChallengeForMode(action.mode);
    next.sourceLabel = "Theory Lesson Drill";
    loadNewChallenge(next);
  };

  // Compute PianoKeyboard hint props
  const { hintTargetNotes, hintTargetPitchClasses, hintRoleByPc } = useMemo(() => {
    if (!showHint) {
      return {
        hintTargetNotes: undefined,
        hintTargetPitchClasses: undefined,
        hintRoleByPc: undefined,
      };
    }

    if (challenge.mode === "scale" && challenge.scaleSteps) {
      const current = challenge.scaleSteps[stepIndex];
      return {
        hintTargetNotes: current ? [current.midi] : undefined,
        hintTargetPitchClasses: undefined,
        hintRoleByPc: undefined,
      };
    }

    if (challenge.mode === "sight-reading" || challenge.mode === "inversions") {
      const roleMap = new Map<number, ChordToneRole>();
      currentTargetTones.forEach((t) => {
        roleMap.set(t.pitchClass, roleStringToToneRole(t.role));
      });
      return {
        hintTargetNotes: currentTargetMidis,
        hintTargetPitchClasses: undefined,
        hintRoleByPc: roleMap,
      };
    }

    // Octave-flexible chord / progression: highlight pitch classes + show voicing roles
    const pcs = currentTargetTones
      .filter((t) => !t.optional)
      .map((t) => t.pitchClass);
    const roleMap = new Map<number, ChordToneRole>();
    currentTargetTones.forEach((t) => {
      roleMap.set(t.pitchClass, roleStringToToneRole(t.role));
    });
    return {
      hintTargetNotes: currentTargetMidis,
      hintTargetPitchClasses: pcs,
      hintRoleByPc: roleMap,
    };
  }, [challenge.mode, challenge.scaleSteps, currentTargetMidis, currentTargetTones, showHint, stepIndex]);

  // Matched MIDI notes to color green on StaffNotation
  const staffMatchedMidis = useMemo(() => {
    if (challenge.mode === "scale" && challenge.scaleSteps) {
      return challenge.scaleSteps.slice(0, stepIndex).map((s) => s.midi);
    }
    if (challenge.exactPitch) {
      return evaluation?.hitMidis ?? [];
    }
    const activePcs = new Set(activeMidiNumbers.map(midiToPitchClass));
    return currentTargetMidis.filter((m) => activePcs.has(midiToPitchClass(m)));
  }, [activeMidiNumbers, challenge.exactPitch, challenge.mode, challenge.scaleSteps, currentTargetMidis, evaluation, stepIndex]);

  const preferFlatsForStaff = useMemo(() => {
    const sym = activeStep?.symbol ?? challenge.symbol ?? "";
    return sym.includes("b") || sym.startsWith("F") || sym.startsWith("Dm") || sym.startsWith("Gm");
  }, [activeStep?.symbol, challenge.symbol]);

  const sessionAccuracy =
    sessionAttempts > 0 ? Math.round((sessionCorrect / sessionAttempts) * 100) : 100;
  const avgResponseSec =
    responseTimesMs.length > 0
      ? (
          responseTimesMs.reduce((a, b) => a + b, 0) /
          responseTimesMs.length /
          1000
        ).toFixed(1)
      : "—";

  const selectedLesson: TheoryLesson =
    THEORY_LESSONS.find((l) => l.id === selectedLessonId) ?? THEORY_LESSONS[0];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      {/* Header + Workspace Switcher + Live HUD */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] px-5 py-4 shadow-lg">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-gradient-to-br from-amber-500/20 to-amber-700/10 text-[var(--brass)]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display m-0 text-xl font-semibold tracking-tight text-[var(--ivory)] sm:text-2xl">
              Theory Lessons & MIDI Quizzer
            </h1>
            <p className="m-0 text-xs text-[var(--ivory-muted)]">
              Real-time chord, inversion, scale, progression & grand-staff sight-reading drills
            </p>
          </div>
        </div>

        {/* Practice / Ear Training / Fluency Test / Theory Lessons sub-tabs */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] p-1">
          <button
            type="button"
            onClick={() => setWorkspaceTab("practice")}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              workspaceTab === "practice"
                ? "bg-[var(--brass)] text-[#14110e] shadow"
                : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            MIDI Practice Drills
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab("ear")}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              workspaceTab === "ear"
                ? "bg-[var(--brass)] text-[#14110e] shadow"
                : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
            }`}
          >
            <Ear className="h-3.5 w-3.5" />
            Ear Training
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab("fluency")}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              workspaceTab === "fluency"
                ? "bg-[var(--brass)] text-[#14110e] shadow"
                : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Fluency Test
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab("lessons")}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              workspaceTab === "lessons"
                ? "bg-[var(--brass)] text-[#14110e] shadow"
                : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Theory Lessons ({THEORY_LESSONS.length})
          </button>
        </div>
      </div>

      {/* ==================== WORKSPACE 1: REAL-TIME MIDI PRACTICE ==================== */}
      {workspaceTab === "practice" ? (
        <>
          {/* Mode selector bar + HUD metrics */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* 5 Drill Mode Buttons */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:col-span-8">
              {MODE_TABS.map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectMode(tab.id)}
                    className={`flex flex-col items-start rounded-xl border px-3.5 py-2 text-left transition ${
                      active
                        ? "border-[var(--brass)] bg-amber-500/15 text-[var(--ivory)] shadow-sm"
                        : "border-transparent bg-white/[0.03] text-[var(--ivory-muted)] hover:border-[var(--line)] hover:bg-white/[0.06] hover:text-[var(--ivory)]"
                    }`}
                  >
                    <span className="text-xs font-semibold">{tab.label}</span>
                    <span className="text-[10px] opacity-75">{tab.shortDesc}</span>
                  </button>
                );
              })}
            </div>

            {/* Session HUD: Streak, Accuracy, Response Time */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:col-span-4">
              <div className="flex flex-col justify-center rounded-xl bg-white/[0.03] px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                  <Flame className="h-3 w-3" /> Streak
                </span>
                <span className="font-mono-tech mt-0.5 text-xl font-bold text-[var(--ivory)]">
                  {sessionStreak}
                </span>
              </div>
              <div className="flex flex-col justify-center rounded-xl bg-white/[0.03] px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/90">
                  <TrendingUp className="h-3 w-3" /> Accuracy
                </span>
                <span className="font-mono-tech mt-0.5 text-xl font-bold text-[var(--ivory)]">
                  {sessionAttempts > 0 ? `${sessionAccuracy}%` : "—"}
                </span>
              </div>
              <div className="flex flex-col justify-center rounded-xl bg-white/[0.03] px-3 py-2">
                <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300/90">
                  <Timer className="h-3 w-3" /> Avg Time
                </span>
                <span className="font-mono-tech mt-0.5 text-xl font-bold text-[var(--ivory)]">
                  {avgResponseSec === "—" ? "—" : `${avgResponseSec}s`}
                </span>
              </div>
            </div>
          </div>

          {/* Mode Sub-Options Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)]/80 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {mode === "chords" && (
                <>
                  <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                    Chord Bank:
                  </span>
                  {(
                    [
                      ["all", "All Qualities"],
                      ["triads", "Triads"],
                      ["sevenths", "7th Chords"],
                      ["extensions", "9ths / 13ths"],
                      ["diminished", "Dim7"],
                    ] as [ChordTier, string][]
                  ).map(([tierVal, label]) => (
                    <button
                      key={tierVal}
                      type="button"
                      onClick={() => {
                        setChordTier(tierVal);
                        loadNewChallenge(generateChordChallenge(tierVal));
                      }}
                      className={`rounded-lg px-2.5 py-1 font-medium transition ${
                        chordTier === tierVal
                          ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                          : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </>
              )}

              {mode === "inversions" && (
                <span className="text-[var(--ivory-muted)]">
                  Lowest played MIDI key must match the slash bass pitch class (e.g. E for C/E).
                </span>
              )}

              {mode === "scale" && (
                <>
                  <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                    Key:
                  </span>
                  <select
                    value={scaleRoot}
                    onChange={(e) => {
                      const nextRoot = e.target.value;
                      setScaleRoot(nextRoot);
                      loadNewChallenge(generateScaleChallenge(nextRoot, scaleId));
                    }}
                    className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2.5 py-1 text-xs text-[var(--ivory)]"
                  >
                    {SCALE_ROOT_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <span className="ml-2 font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                    Scale / Mode:
                  </span>
                  <select
                    value={scaleId}
                    onChange={(e) => {
                      const nextScale = e.target.value;
                      setScaleId(nextScale);
                      loadNewChallenge(generateScaleChallenge(scaleRoot, nextScale));
                    }}
                    className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2.5 py-1 text-xs text-[var(--ivory)]"
                  >
                    {SCALE_DEFINITIONS.map((def) => (
                      <option key={def.id} value={def.id}>
                        {def.label}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {mode === "progression" && (
                <>
                  <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                    Progression:
                  </span>
                  <select
                    value={progressionPresetId}
                    onChange={(e) => {
                      const nextPreset = e.target.value;
                      setProgressionPresetId(nextPreset);
                      loadNewChallenge(generateProgressionChallenge(nextPreset));
                    }}
                    className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2.5 py-1 text-xs text-[var(--ivory)]"
                  >
                    {PROGRESSION_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {mode === "sight-reading" && (
                <>
                  <span className="font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                    Drill:
                  </span>
                  {(
                    [
                      ["single", "Single Note"],
                      ["interval", "Interval"],
                      ["chord", "Chord"],
                    ] as [SightReadingLevel, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setSightLevel(val);
                        loadNewChallenge(generateSightReadingChallenge(val, sightClef));
                      }}
                      className={`rounded-lg px-2.5 py-1 font-medium transition ${
                        sightLevel === val
                          ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                          : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="ml-2 font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                    Clef:
                  </span>
                  {(["treble", "bass", "grand"] as StaffClefMode[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setSightClef(c);
                        loadNewChallenge(generateSightReadingChallenge(sightLevel, c));
                      }}
                      className={`rounded-lg px-2.5 py-1 font-medium capitalize transition ${
                        sightClef === c
                          ? "bg-[var(--brass)]/25 text-[var(--ember)] ring-1 ring-[var(--brass)]/60"
                          : "bg-white/5 text-[var(--ivory-muted)] hover:bg-white/10"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </>
              )}
            </div>

            {/* Right controls: Hint toggle, Staff toggle, Save session */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHint((h) => !h)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  showHint
                    ? "border-amber-400/40 bg-amber-400/15 text-amber-200"
                    : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                }`}
              >
                {showHint ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {showHint ? "Piano Hint On" : "Show Piano Hint"}
              </button>

              {mode !== "sight-reading" && (
                <button
                  type="button"
                  onClick={() => setShowStaff((s) => !s)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                    showStaff
                      ? "border-[var(--line-strong)] bg-white/10 text-[var(--ivory)]"
                      : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)]"
                  }`}
                >
                  <ListMusic className="h-3.5 w-3.5" />
                  {showStaff ? "Staff Visible" : "Show Staff"}
                </button>
              )}

              {sessionAttempts > 0 && (
                <button
                  type="button"
                  onClick={() => void logPracticeSession(true)}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 font-medium text-emerald-200 transition hover:bg-emerald-400/20"
                >
                  <Award className="h-3.5 w-3.5" />
                  Log to AI Coach
                </button>
              )}
            </div>
          </div>

          {sessionSavedNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2 text-xs font-medium text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              {sessionSavedNotice}
            </div>
          )}

          {/* AI Coach / Lesson Custom Drill Banner */}
          {challenge.sourceLabel && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-amber-100">
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  {challenge.sourceLabel}
                </span>
                <span>{challenge.title}</span>
              </div>
              <button
                type="button"
                onClick={() => loadNewChallenge(buildChallengeForMode(mode))}
                className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-[var(--ivory)] hover:bg-white/20"
              >
                <X className="h-3.5 w-3.5" /> Exit Custom Drill
              </button>
            </div>
          )}

          {/* MAIN CHALLENGE STAGE: Prompt + Feedback + VexFlow Staff */}
          <div
            className={`grid grid-cols-1 gap-5 rounded-2xl border p-5 shadow-xl transition-colors lg:grid-cols-12 ${
              justMatched
                ? "border-emerald-400/60 bg-emerald-950/25"
                : "border-[var(--line)] bg-[var(--panel-raised)]"
            }`}
          >
            {/* Left / Prompt & Live Tone Match Feedback */}
            <div className="flex flex-col justify-between gap-4 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
                    {MODE_TABS.find((m) => m.id === challenge.mode)?.label} • {challenge.subtitle}
                  </span>
                  {justMatched && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Matched! Advancing…
                    </span>
                  )}
                </div>

                {/* Primary Target Heading */}
                <div className="mt-2 flex flex-wrap items-baseline gap-3">
                  <h2 className="font-display m-0 text-3xl font-semibold tracking-tight text-[var(--ivory)] sm:text-4xl">
                    {challenge.mode === "progression" && activeStep
                      ? activeStep.symbol
                      : challenge.title}
                  </h2>
                  {challenge.mode === "progression" && activeStep?.roman && (
                    <span className="font-mono-tech rounded-full border border-[var(--line-strong)] bg-white/5 px-2.5 py-0.5 text-xs text-[var(--brass)]">
                      {activeStep.roman}
                    </span>
                  )}
                  {(challenge.requiredBassPitchClass !== null &&
                    challenge.requiredBassPitchClass !== undefined) ||
                  (activeStep?.requiredBassPitchClass !== null &&
                    activeStep?.requiredBassPitchClass !== undefined) ? (
                    <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                      Bass Required:{" "}
                      {activeStep?.bassLabel ?? challenge.bassLabel}
                    </span>
                  ) : null}
                </div>

                <p className="mt-1.5 text-sm text-[var(--ivory-muted)]">
                  {challenge.prompt}
                </p>

                {/* PROGRESSION TIMELINE */}
                {challenge.mode === "progression" && challenge.progressionSteps && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {challenge.progressionSteps.map((step, idx) => {
                      const done = idx < stepIndex || justMatched;
                      const current = idx === stepIndex && !justMatched;
                      return (
                        <div key={`${step.symbol}-${idx}`} className="flex items-center gap-2">
                          <div
                            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 transition ${
                              done
                                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                                : current
                                  ? "border-[var(--brass)] bg-amber-500/20 text-[var(--ivory)] ring-1 ring-[var(--brass)]/50"
                                  : "border-[var(--line)] bg-white/[0.03] text-[var(--ivory-muted)]"
                            }`}
                          >
                            {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />}
                            <span className="font-mono-tech text-sm font-bold">
                              {step.symbol}
                            </span>
                            {step.roman && (
                              <span className="text-[10px] opacity-75">{step.roman}</span>
                            )}
                          </div>
                          {idx < challenge.progressionSteps!.length - 1 && (
                            <ChevronRight className="h-4 w-4 text-[var(--ivory-muted)]/50" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* SCALE RUNNER STEP-BY-STEP TRACKER */}
                {challenge.mode === "scale" && challenge.scaleSteps && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {challenge.scaleSteps.map((step, idx) => {
                      const done = idx < stepIndex || justMatched;
                      const current = idx === stepIndex && !justMatched;
                      return (
                        <div
                          key={`${step.midi}-${idx}`}
                          className={`flex min-w-[54px] flex-col items-center rounded-xl border px-2.5 py-2 transition ${
                            done
                              ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                              : current
                                ? "scale-105 border-[var(--brass)] bg-amber-500/25 text-[var(--ivory)] shadow-md ring-1 ring-[var(--brass)]"
                                : "border-[var(--line)] bg-white/[0.03] text-[var(--ivory-muted)]"
                          }`}
                        >
                          <span className="text-[10px] uppercase opacity-75">
                            {step.degree}
                          </span>
                          <span className="font-mono-tech text-sm font-bold">
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* LIVE TARGET TONE PILLS (for Chords, Inversions, Progression active step, Sight-Reading) */}
                {challenge.mode !== "scale" && evaluation && (
                  <div className="mt-4">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ivory-muted)]">
                      Target Tones (Hit vs. Needed)
                    </div>
                    <div className="flex min-h-[34px] flex-nowrap items-center gap-2 overflow-x-auto pb-0.5">
                      {evaluation.toneStatuses.map(({ tone, hit }, i) => {
                        const maskName =
                          challenge.hideNoteNames && !showHint && !hit && !justMatched;
                        return (
                          <div
                            key={`${tone.label}-${i}`}
                            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              hit || justMatched
                                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                                : tone.optional
                                  ? "border-dashed border-[var(--line-strong)] bg-white/[0.02] text-[var(--ivory-muted)]"
                                  : "border-[var(--line-strong)] bg-white/[0.05] text-[var(--ivory)]"
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                hit || justMatched
                                  ? "bg-emerald-400"
                                  : tone.optional
                                    ? "bg-stone-500"
                                    : "bg-amber-400"
                              }`}
                            />
                            <span className="font-mono-tech">
                              {maskName ? `Note ${i + 1}` : tone.label}
                            </span>
                            {tone.role && !maskName && (
                              <span className="text-[10px] font-normal opacity-75">
                                {tone.role}
                                {tone.optional ? " (opt)" : ""}
                              </span>
                            )}
                          </div>
                        );
                      })}

                      {/* Show extra wrong notes in rose */}
                      {!challenge.exactPitch &&
                        evaluation.extraPitchClasses.map((pc) => (
                          <div
                            key={`extra-${pc}`}
                            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-rose-400/50 bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-200"
                          >
                            <span>✕ {formatPitchClassName(pc)}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Live Coaching Feedback Line */}
                <div className="mt-3.5 min-h-[24px] text-xs">
                  {wrongStepNotice ? (
                    <span className="font-medium text-rose-300">{wrongStepNotice}</span>
                  ) : evaluation?.feedback ? (
                    <span
                      className={`font-medium ${
                        evaluation.matched
                          ? "text-emerald-300"
                          : evaluation.wrongBassOnly || evaluation.wrongOctaveOnly
                            ? "text-amber-300"
                            : evaluation.extraPitchClasses.length > 0 ||
                                evaluation.extraMidis.length > 0
                              ? "text-rose-300"
                              : "text-[var(--ivory-muted)]"
                      }`}
                    >
                      {evaluation.feedback}
                    </span>
                  ) : (
                    <span className="text-[var(--ivory-muted)]/85">
                      {showHint
                        ? `Tip: ${challenge.hintText}`
                        : "Play on your MIDI controller, click the piano below, or use QWERTY keys."}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Controls + Live Played Readout */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleHearTarget()}
                    className="flex items-center gap-1.5 rounded-xl border border-[var(--brass)]/50 bg-[var(--brass)]/15 px-3.5 py-2 text-xs font-semibold text-[var(--ember)] transition hover:bg-[var(--brass)]/25"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Hear Target
                  </button>

                  {challenge.mode === "progression" && (
                    <button
                      type="button"
                      onClick={() => void handleHearFullProgression()}
                      className="flex items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-white/5 px-3 py-2 text-xs font-medium text-[var(--ivory)] transition hover:bg-white/10"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Hear All 4 Chords
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleSkipChallenge}
                    className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white/5 px-3 py-2 text-xs font-medium text-[var(--ivory-muted)] transition hover:bg-white/10 hover:text-[var(--ivory)]"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    Skip / Next
                  </button>

                  {(challenge.mode === "scale" || challenge.mode === "progression") && (
                    <button
                      type="button"
                      onClick={() => {
                        setStepIndex(0);
                        setWrongStepNotice(null);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white/5 px-3 py-2 text-xs font-medium text-[var(--ivory-muted)] transition hover:bg-white/10 hover:text-[var(--ivory)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Restart
                    </button>
                  )}
                </div>

                <div className="font-mono-tech text-xs text-[var(--ivory-muted)]">
                  You play:{" "}
                  <span className="font-semibold text-[var(--ivory)]">
                    {activeMidiNumbers.length > 0
                      ? liveDetected.symbol ??
                        activeMidiNumbers.map((m) => formatMidiNoteName(m)).join(" ")
                      : "—"}
                  </span>
                </div>
              </div>
            </div>

            {/* Right / VexFlow Grand Staff Notation */}
            <div className="flex flex-col justify-center lg:col-span-5">
              {showStaff || mode === "sight-reading" ? (
                <StaffNotation
                  midis={currentTargetMidis}
                  clef={challenge.clef ?? "grand"}
                  layout={challenge.mode === "scale" ? "sequence" : "chord"}
                  matchedMidis={staffMatchedMidis}
                  activeStepIndex={challenge.mode === "scale" ? stepIndex : -1}
                  preferFlats={preferFlatsForStaff}
                  caption={
                    challenge.exactPitch
                      ? "Exact Octave"
                      : challenge.mode === "scale"
                        ? `Step ${Math.min(stepIndex + 1, challenge.scaleSteps?.length ?? 1)}/${challenge.scaleSteps?.length ?? 1}`
                        : "Reference Voicing"
                  }
                />
              ) : (
                <div className="flex min-h-[160px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] bg-white/[0.02] p-4 text-center text-xs text-[var(--ivory-muted)]">
                  <Compass className="mb-2 h-5 w-5 opacity-60" />
                  Staff notation hidden. Click “Show Staff” above to view written music.
                </div>
              )}
            </div>
          </div>

          {/* Interactive PianoKeyboard with Hint Highlight */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-4 shadow-lg">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold uppercase tracking-[0.14em] text-[var(--brass)]">
                  Interactive MIDI / Virtual Piano
                </span>
                <span className="text-[var(--ivory-muted)]">
                  {showHint
                    ? "Glowing markers show target keys — click keys, type Z–M / Q–P (hold Shift to sustain chords), or play MIDI."
                    : "Hint hidden — play by ear or staff notation (hold Shift to sustain chords on laptop keyboard)."}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => midiEngine.setVirtualSustain(!sustainDown)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    sustainDown
                      ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                      : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                  }`}
                  title="Hold clicked keys to build chords with your mouse"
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
                    className="rounded-lg border border-[var(--line)] bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[var(--ivory-muted)] hover:bg-white/10 hover:text-[var(--ivory)]"
                  >
                    Clear Keys
                  </button>
                )}
              </div>
            </div>
            <PianoKeyboard
              startMidi={36}
              endMidi={84}
              targetNotes={hintTargetNotes}
              targetPitchClasses={hintTargetPitchClasses}
              roleByPitchClass={hintRoleByPc}
              showNoteLabels={mode !== "sight-reading" || showHint}
              showQwertyHints={false}
            />
          </div>

          {/* Dexie Mastery Progress Bars */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--brass)]" />
                <h3 className="font-display m-0 text-base font-semibold text-[var(--ivory)]">
                  Saved Mastery Progress
                </h3>
              </div>
              <span className="text-[11px] text-[var(--ivory-muted)]">
                Persisted locally in Dexie • Synced with AI Music Coach
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {Object.entries(CATEGORY_LABELS).map(([catKey, label]) => {
                const rec = progressMap[catKey];
                const mastery = rec?.mastery ?? 0;
                const acc =
                  rec && rec.attempts > 0
                    ? Math.round((rec.correct / rec.attempts) * 100)
                    : 0;
                return (
                  <div
                    key={catKey}
                    className={`rounded-xl border p-3 transition ${
                      mode === catKey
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
                        className="h-full rounded-full bg-gradient-to-r from-[var(--copper)] via-[var(--brass)] to-emerald-400 transition-all duration-500"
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
        </>
      ) : workspaceTab === "ear" ? (
        /* ==================== WORKSPACE 2: EAR TRAINING SUITE ==================== */
        <EarTrainingPanel onProgressUpdated={() => void refreshProgressFromDb()} />
      ) : workspaceTab === "fluency" ? (
        /* ==================== WORKSPACE 3: DAILY DIAGNOSTIC FLUENCY TEST ==================== */
        <FluencyTestPanel />
      ) : (
        /* ==================== WORKSPACE 4: INTERACTIVE THEORY LESSONS ==================== */
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Lesson Sidebar */}
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3.5 lg:col-span-4">
            <span className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
              Structured Curriculum
            </span>
            {THEORY_LESSONS.map((lesson, idx) => {
              const active = lesson.id === selectedLesson.id;
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setSelectedLessonId(lesson.id)}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[var(--brass)] bg-amber-500/15 text-[var(--ivory)]"
                      : "border-transparent bg-white/[0.03] text-[var(--ivory-muted)] hover:border-[var(--line)] hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--brass)]">
                      Lesson {idx + 1} • {lesson.difficulty}
                    </span>
                    <span className="text-[10px] opacity-70">
                      {lesson.estimatedMinutes} min
                    </span>
                  </div>
                  <span className="mt-1 text-sm font-semibold text-[var(--ivory)]">
                    {lesson.title}
                  </span>
                  <span className="mt-0.5 text-xs opacity-80">{lesson.subtitle}</span>
                </button>
              );
            })}
          </div>

          {/* Active Lesson Cards */}
          <div className="flex flex-col gap-4 lg:col-span-8">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-5 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-[var(--brass)]/40 bg-[var(--brass)]/15 px-3 py-0.5 text-[11px] font-semibold text-[var(--ember)]">
                  {selectedLesson.difficulty} • {selectedLesson.estimatedMinutes} min read
                </span>
                <span className="text-xs text-[var(--ivory-muted)]">
                  Click “Hear Example” to audition harmony, then launch MIDI practice
                </span>
              </div>
              <h2 className="font-display mt-2.5 mb-1 text-2xl font-semibold text-[var(--ivory)]">
                {selectedLesson.title}
              </h2>
              <p className="m-0 text-sm text-[var(--ivory-muted)]">
                {selectedLesson.subtitle}
              </p>
            </div>

            {selectedLesson.cards.map((card) => {
              const previewMidis =
                card.exampleMidis ??
                card.exampleProgression?.[0]?.midis ??
                [60, 64, 67];
              const isPlaying = playingExampleId === card.id;

              return (
                <div
                  key={card.id}
                  className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-5 shadow-md md:grid-cols-12"
                >
                  <div className="flex flex-col justify-between gap-3 md:col-span-7">
                    <div>
                      <h3 className="font-display m-0 text-lg font-semibold text-[var(--ivory)]">
                        {card.heading}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--ivory-muted)]">
                        {card.body}
                      </p>

                      {card.formula && (
                        <div className="font-mono-tech mt-3 rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] px-3.5 py-2 text-xs text-[var(--ember)]">
                          {card.formula}
                        </div>
                      )}

                      {card.tip && (
                        <p className="mt-2.5 text-xs italic text-amber-200/85">
                          Pro Tip: {card.tip}
                        </p>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handlePlayLessonExample(card)}
                        className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                          isPlaying
                            ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                            : "border-[var(--brass)]/50 bg-[var(--brass)]/15 text-[var(--ember)] hover:bg-[var(--brass)]/25"
                        }`}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {isPlaying ? "Playing…" : `Hear Example (${card.exampleLabel})`}
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePracticeLessonCard(card)}
                        className="flex items-center gap-1.5 rounded-xl bg-[var(--brass)] px-4 py-2 text-xs font-bold text-[#14110e] shadow transition hover:bg-[var(--ember)]"
                      >
                        <Music className="h-3.5 w-3.5" />
                        {card.practiceAction.label}
                      </button>
                    </div>
                  </div>

                  {/* Interactive Notation Preview for the Lesson Card */}
                  <div className="flex flex-col justify-center gap-2 md:col-span-5">
                    <StaffNotation
                      midis={previewMidis}
                      clef={previewMidis[0] < 57 ? "grand" : "treble"}
                      layout={previewMidis.length >= 6 ? "sequence" : "chord"}
                      caption={card.exampleProgression?.[0]?.label ?? card.exampleLabel}
                    />
                    {card.exampleProgression && card.exampleProgression.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {card.exampleProgression.map((ex) => (
                          <button
                            key={ex.label}
                            type="button"
                            onClick={() => {
                              void audioEngine.init().then(() => {
                                audioEngine.playChord(ex.midis, 1.3, 24);
                              });
                            }}
                            className="rounded-lg border border-[var(--line)] bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[var(--ivory-muted)] transition hover:border-[var(--brass)]/50 hover:text-[var(--ivory)]"
                          >
                            ♪ {ex.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
