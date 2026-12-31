import {
  generateChordChallenge,
  generateInversionChallenge,
  generateSightReadingChallenge,
} from "./challengeGenerator";
import type { QuizChallenge } from "./challengeMatcher";
import {
  generateEarChordQuestion,
  generateEarIntervalQuestion,
  generateEarInversionQuestion,
  generateEarProgressionQuestion,
  type EarQuestion,
} from "./earTraining";

export type FluencyPillarId = "sight-reading" | "harmony" | "ear";

export interface FluencyQuestion {
  index: number; // 0..9
  pillar: FluencyPillarId;
  pillarLabel: string;
  kind: "midi" | "ear";
  category: string;
  label: string;
  midiChallenge?: QuizChallenge;
  earQuestion?: EarQuestion;
}

export interface FluencyQuestionOutcome {
  questionIndex: number;
  pillar: FluencyPillarId;
  category: string;
  label: string;
  correct: boolean;
  responseMs: number;
}

export interface FluencyPillarSummary {
  id: FluencyPillarId;
  label: string;
  correct: number;
  total: number;
  accuracy: number; // 0..100
  avgResponseMs: number;
  pillarScore: number; // 0..100
}

export interface FluencyReport {
  totalScore: number; // 0..1000
  grade: "Virtuoso" | "Fluent" | "Proficient" | "Developing" | "Foundations";
  overallAccuracy: number; // 0..100
  totalCorrect: number;
  totalQuestions: number;
  avgResponseMs: number;
  pillars: FluencyPillarSummary[];
  weakestPillar: FluencyPillarSummary;
  weakCategories: string[];
  missedItems: { pillarLabel: string; label: string; category: string }[];
}

const PILLAR_LABELS: Record<FluencyPillarId, string> = {
  "sight-reading": "Sight-Reading",
  harmony: "Harmony & Chords",
  ear: "Ear Training",
};

/**
 * Generates a structured 10-question Daily Diagnostic Fluency Test:
 * - 4 VexFlow Grand-Staff Sight-Reading questions (2 single notes, 1 interval, 1 chord)
 * - 3 Chord / Inversion Building questions (1 triad/7th, 1 inversion, 1 jazz extension/dim7)
 * - 3 Ear Training questions (1 interval, 1 chord quality, 1 inversion or progression)
 */
export function generateFluencySprint(): FluencyQuestion[] {
  const questions: FluencyQuestion[] = [];

  // 4 Sight-Reading challenges
  const sight1 = generateSightReadingChallenge("single", "treble");
  const sight2 = generateSightReadingChallenge("single", "bass", sight1.symbol);
  const sight3 = generateSightReadingChallenge("interval", "grand");
  const sight4 = generateSightReadingChallenge("chord", "grand");

  const sightList = [
    { challenge: sight1, label: `Treble Note (${sight1.targetTones[0]?.label ?? "Note"})` },
    { challenge: sight2, label: `Bass Note (${sight2.targetTones[0]?.label ?? "Note"})` },
    { challenge: sight3, label: `Staff Interval (${sight3.symbol ?? "Interval"})` },
    { challenge: sight4, label: `Grand Staff Chord (${sight4.symbol ?? "Chord"})` },
  ];

  sightList.forEach((item) => {
    questions.push({
      index: questions.length,
      pillar: "sight-reading",
      pillarLabel: PILLAR_LABELS["sight-reading"],
      kind: "midi",
      category: "sight-reading",
      label: item.label,
      midiChallenge: item.challenge,
    });
  });

  // 3 Chord / Inversion Building challenges
  const chord1 = generateChordChallenge("triads");
  const inv1 = generateInversionChallenge();
  const chord2 = generateChordChallenge(
    Math.random() < 0.5 ? "sevenths" : "extensions",
    chord1.symbol
  );

  questions.push({
    index: questions.length,
    pillar: "harmony",
    pillarLabel: PILLAR_LABELS.harmony,
    kind: "midi",
    category: "chords",
    label: `Chord: ${chord1.title}`,
    midiChallenge: chord1,
  });

  questions.push({
    index: questions.length,
    pillar: "harmony",
    pillarLabel: PILLAR_LABELS.harmony,
    kind: "midi",
    category: "inversions",
    label: `Inversion: ${inv1.title}`,
    midiChallenge: inv1,
  });

  questions.push({
    index: questions.length,
    pillar: "harmony",
    pillarLabel: PILLAR_LABELS.harmony,
    kind: "midi",
    category: "chords",
    label: `Chord: ${chord2.title}`,
    midiChallenge: chord2,
  });

  // 3 Ear Training challenges
  const ear1 = generateEarIntervalQuestion("basic", "ascending");
  const ear2 = generateEarChordQuestion("blocked");
  const ear3 =
    Math.random() < 0.5
      ? generateEarInversionQuestion("triads")
      : generateEarProgressionQuestion();

  questions.push({
    index: questions.length,
    pillar: "ear",
    pillarLabel: PILLAR_LABELS.ear,
    kind: "ear",
    category: ear1.category,
    label: `Ear Interval: ${ear1.correctLabel}`,
    earQuestion: ear1,
  });

  questions.push({
    index: questions.length,
    pillar: "ear",
    pillarLabel: PILLAR_LABELS.ear,
    kind: "ear",
    category: ear2.category,
    label: `Ear Chord: ${ear2.correctLabel}`,
    earQuestion: ear2,
  });

  questions.push({
    index: questions.length,
    pillar: "ear",
    pillarLabel: PILLAR_LABELS.ear,
    kind: "ear",
    category: ear3.category,
    label:
      ear3.mode === "progressions"
        ? `Ear Progression: ${ear3.correctLabel}`
        : `Ear Inversion: ${ear3.correctLabel}`,
    earQuestion: ear3,
  });

  return questions;
}

/**
 * Computes speed factor 0..1 for a single correct answer.
 * <= 2200ms earns 1.0, linearly tapering down to 0.15 at >= 15000ms.
 */
function speedFactor(responseMs: number): number {
  const clamped = Math.max(0, responseMs);
  if (clamped <= 2200) return 1;
  if (clamped >= 15000) return 0.15;
  const ratio = (clamped - 2200) / (15000 - 2200);
  return Math.max(0.15, 1 - ratio * 0.85);
}

/**
 * Calculates TheoryCoach Fluency Score (0–1000) weighted by accuracy (70%) + speed (30%)
 * and builds the 3-pillar breakdown and weakCategories list for Dexie / AI Coach.
 */
export function computeFluencyScore(
  outcomes: FluencyQuestionOutcome[]
): FluencyReport {
  const totalQuestions = Math.max(1, outcomes.length);
  const totalCorrect = outcomes.filter((o) => o.correct).length;
  const overallAccuracy = Math.round((totalCorrect / totalQuestions) * 100);

  const avgResponseMs =
    outcomes.length > 0
      ? Math.round(
          outcomes.reduce((sum, o) => sum + Math.max(0, o.responseMs), 0) /
            outcomes.length
        )
      : 0;

  // Per-question score: 70 pts accuracy + up to 30 pts speed = max 100 pts/question -> 1000 total
  const perQuestionPoints = outcomes.map((o) => {
    if (!o.correct) return 0;
    return 70 + 30 * speedFactor(o.responseMs);
  });

  const avgQuestionPoints =
    outcomes.length > 0
      ? perQuestionPoints.reduce((s, p) => s + p, 0) / outcomes.length
      : 0;
  const totalScore = Math.max(0, Math.min(1000, Math.round(avgQuestionPoints * 10)));

  const grade: FluencyReport["grade"] =
    totalScore >= 880
      ? "Virtuoso"
      : totalScore >= 740
        ? "Fluent"
        : totalScore >= 580
          ? "Proficient"
          : totalScore >= 400
            ? "Developing"
            : "Foundations";

  const pillarOrder: FluencyPillarId[] = ["sight-reading", "harmony", "ear"];
  const pillars: FluencyPillarSummary[] = pillarOrder.map((pillarId) => {
    const items = outcomes.filter((o) => o.pillar === pillarId);
    const total = items.length;
    const correct = items.filter((o) => o.correct).length;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    const avgMs =
      total > 0
        ? Math.round(items.reduce((s, o) => s + o.responseMs, 0) / total)
        : 0;
    const pillarPts =
      total > 0
        ? items.reduce(
            (sum, o) => sum + (o.correct ? 70 + 30 * speedFactor(o.responseMs) : 0),
            0
          ) / total
        : 0;
    return {
      id: pillarId,
      label: PILLAR_LABELS[pillarId],
      correct,
      total,
      accuracy,
      avgResponseMs: avgMs,
      pillarScore: Math.max(0, Math.min(100, Math.round(pillarPts))),
    };
  });

  const sortedByWeakest = [...pillars].sort(
    (a, b) => a.pillarScore - b.pillarScore || a.accuracy - b.accuracy
  );
  const weakestPillar = sortedByWeakest[0];

  const weakCategorySet = new Set<string>();
  // Always record the weakest pillar's canonical category if below 85%
  if (weakestPillar.pillarScore < 85) {
    if (weakestPillar.id === "sight-reading") weakCategorySet.add("sight-reading");
    if (weakestPillar.id === "harmony") weakCategorySet.add("chords");
    if (weakestPillar.id === "ear") weakCategorySet.add("ear-intervals");
  }
  // Also include every specific missed question's category
  const missedItems = outcomes
    .filter((o) => !o.correct)
    .map((o) => {
      weakCategorySet.add(o.category);
      return {
        pillarLabel: PILLAR_LABELS[o.pillar],
        label: o.label,
        category: o.category,
      };
    });

  return {
    totalScore,
    grade,
    overallAccuracy,
    totalCorrect,
    totalQuestions: outcomes.length,
    avgResponseMs,
    pillars,
    weakestPillar,
    weakCategories: Array.from(weakCategorySet),
    missedItems,
  };
}
