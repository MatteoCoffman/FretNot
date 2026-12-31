import { Play, Plus, Sparkles, Square, X } from "lucide-react";
import { SavedProgressionChord } from "./fretnotTheory";
import { ProgressionSuggestion } from "./fretnotAiService";

type ProgressionPanelProps = {
  progression: SavedProgressionChord[];
  playingIndex: number | null;
  hasActiveNotes: boolean;
  hasAiKey: boolean;
  suggestions: ProgressionSuggestion[];
  suggestionsState: "idle" | "loading" | "error";
  onAddCurrent: () => void;
  onSelectChord: (chord: SavedProgressionChord) => void;
  onRemoveChord: (id: string) => void;
  onClearProgression: () => void;
  onTogglePlayProgression: () => void;
  onSuggestNext: () => void;
  onPlotSuggestedChord: (symbol: string) => void;
};

export function ProgressionPanel({
  progression,
  playingIndex,
  hasActiveNotes,
  hasAiKey,
  suggestions,
  suggestionsState,
  onAddCurrent,
  onSelectChord,
  onRemoveChord,
  onClearProgression,
  onTogglePlayProgression,
  onSuggestNext,
  onPlotSuggestedChord,
}: ProgressionPanelProps) {
  const isPlaying = playingIndex !== null;

  return (
    <div className="fn-progression-section">
      <div className="fn-progression-header">
        <div>
          <h3>Progression Builder</h3>
          <p className="fn-muted" style={{ fontSize: "0.78rem", marginTop: "0.2rem" }}>
            {progression.length === 0
              ? "Save chords from the fretboard to build, audition, and reharmonize a progression."
              : `${progression.length} chord${progression.length === 1 ? "" : "s"} saved — click any chip to load its voicing.`}
          </p>
        </div>
        {progression.length > 0 && (
          <button
            type="button"
            className="fn-link-button"
            onClick={onClearProgression}
          >
            Clear all
          </button>
        )}
      </div>

      {progression.length > 0 && (
        <div className="fn-progression-chips" role="list" aria-label="Saved chord progression">
          {progression.map((chord, idx) => (
            <div
              key={chord.id}
              role="listitem"
              className={`fn-prog-chip${playingIndex === idx ? " playing" : ""}`}
            >
              <button
                type="button"
                className="fn-prog-chip-btn"
                onClick={() => onSelectChord(chord)}
                title={`Load ${chord.label} onto the fretboard and strum`}
              >
                {idx + 1}. {chord.label}
              </button>
              <button
                type="button"
                className="fn-prog-chip-remove"
                aria-label={`Remove ${chord.label} from progression`}
                onClick={() => onRemoveChord(chord.id)}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="fn-ai-actions" style={{ marginTop: "0.15rem" }}>
        <button
          type="button"
          className="fn-ai-btn ghost"
          onClick={onAddCurrent}
          disabled={!hasActiveNotes}
        >
          <Plus size={14} />
          Add to progression
        </button>

        <button
          type="button"
          className="fn-ai-btn ghost"
          onClick={onTogglePlayProgression}
          disabled={progression.length === 0}
        >
          {isPlaying ? <Square size={13} /> : <Play size={13} />}
          {isPlaying ? "Stop playback" : "Play progression"}
        </button>

        <button
          type="button"
          className="fn-ai-btn"
          onClick={onSuggestNext}
          disabled={!hasAiKey || progression.length === 0 || suggestionsState === "loading"}
        >
          <Sparkles size={14} />
          {suggestionsState === "loading" ? "Suggesting…" : "Suggest next chords"}
        </button>
      </div>

      {(suggestions.length > 0 || suggestionsState === "loading") && (
        <div className="fn-ai-card" aria-live="polite">
          <h3>Reharmonization suggestions</h3>
          {suggestionsState === "loading" ? (
            <p className="fn-muted">Mapping harmonic options…</p>
          ) : (
            suggestions.map((suggestion, idx) => (
              <div key={`${suggestion.name}-${idx}`} className="fn-suggestion">
                {suggestionsState !== "error" && (
                  <strong style={{ display: "block", marginBottom: "0.2rem" }}>
                    {suggestion.name}
                  </strong>
                )}
                <p className="fn-muted">{suggestion.reason}</p>
                {suggestionsState !== "error" && (
                  <div className="fn-suggestion-actions">
                    <button
                      type="button"
                      className="fn-link-button"
                      onClick={() => onPlotSuggestedChord(suggestion.name)}
                    >
                      Plot this chord
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
