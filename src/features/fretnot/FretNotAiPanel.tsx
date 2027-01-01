import { BookOpen, Dumbbell, Sparkles } from "lucide-react";
import { AiQuotaBadge } from "../../components/AiQuotaBadge";
import { ProgressionSuggestion } from "./fretnotAiService";
import { SavedProgressionChord } from "./fretnotTheory";
import { ProgressionPanel } from "./ProgressionPanel";

type FretNotAiPanelProps = {
  hasActiveNotes: boolean;
  hasAiKey: boolean;
  insight: string;
  insightTips: string[];
  insightState: "idle" | "loading" | "error";
  practicePrompt: string;
  practiceState: "idle" | "loading" | "error";
  progression: SavedProgressionChord[];
  playingIndex: number | null;
  progressionSuggestions: ProgressionSuggestion[];
  progressionState: "idle" | "loading" | "error";
  onExplainChord: () => void;
  onPracticeIdea: () => void;
  onAddProgression: () => void;
  onSelectProgressionChord: (chord: SavedProgressionChord) => void;
  onRemoveProgressionChord: (id: string) => void;
  onClearProgression: () => void;
  onTogglePlayProgression: () => void;
  onSuggestNext: () => void;
  onPlotSuggestedChord: (symbol: string) => void;
};

export function FretNotAiPanel({
  hasActiveNotes,
  hasAiKey,
  insight,
  insightTips,
  insightState,
  practicePrompt,
  practiceState,
  progression,
  playingIndex,
  progressionSuggestions,
  progressionState,
  onExplainChord,
  onPracticeIdea,
  onAddProgression,
  onSelectProgressionChord,
  onRemoveProgressionChord,
  onClearProgression,
  onTogglePlayProgression,
  onSuggestNext,
  onPlotSuggestedChord,
}: FretNotAiPanelProps) {
  return (
    <section className="fn-panel-block">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.5rem",
          flexWrap: "wrap",
        }}
      >
        <h2 style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
          <Sparkles size={17} style={{ color: "var(--fn-brass)" }} />
          Guitar AI &amp; Progression
        </h2>
        <div style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <AiQuotaBadge compact />
          <span className="fn-tag">Explain · Progression · Practice</span>
        </div>
      </div>

      <div className="fn-ai-actions">
        <button
          type="button"
          className="fn-ai-btn"
          onClick={onExplainChord}
          disabled={!hasAiKey || !hasActiveNotes || insightState === "loading"}
        >
          <BookOpen size={14} />
          {insightState === "loading" ? "Analyzing…" : "Explain chord"}
        </button>

        <button
          type="button"
          className="fn-ai-btn ghost"
          onClick={onPracticeIdea}
          disabled={!hasAiKey || !hasActiveNotes || practiceState === "loading"}
        >
          <Dumbbell size={14} />
          {practiceState === "loading" ? "Sketching…" : "Practice idea"}
        </button>
      </div>

      {(insight || insightState === "loading") && (
        <div className="fn-ai-card" aria-live="polite">
          <h3>Chord insight</h3>
          {insightState === "loading" ? (
            <p className="fn-muted">Thinking about this voicing…</p>
          ) : (
            <>
              <p className={insightState === "error" ? "fn-muted" : undefined} style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.55 }}>
                {insight}
              </p>
              {insightTips.length > 0 && (
                <ul className="fn-tip-list">
                  {insightTips.map((tip, idx) => (
                    <li key={`${idx}-${tip}`}>{tip}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {(practicePrompt || practiceState === "loading") && (
        <div className="fn-ai-card" aria-live="polite">
          <h3>Practice assignment</h3>
          {practiceState === "loading" ? (
            <p className="fn-muted">Sketching a focused guitar exercise…</p>
          ) : (
            <p className={practiceState === "error" ? "fn-muted" : undefined} style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.55 }}>
              {practicePrompt}
            </p>
          )}
        </div>
      )}

      <ProgressionPanel
        progression={progression}
        playingIndex={playingIndex}
        hasActiveNotes={hasActiveNotes}
        hasAiKey={hasAiKey}
        suggestions={progressionSuggestions}
        suggestionsState={progressionState}
        onAddCurrent={onAddProgression}
        onSelectChord={onSelectProgressionChord}
        onRemoveChord={onRemoveProgressionChord}
        onClearProgression={onClearProgression}
        onTogglePlayProgression={onTogglePlayProgression}
        onSuggestNext={onSuggestNext}
        onPlotSuggestedChord={onPlotSuggestedChord}
      />
    </section>
  );
}
