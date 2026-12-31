import { RefreshCw, Sparkles, Volume2 } from "lucide-react";
import {
  CHORD_QUALITIES,
  ChordQuality,
  QUALITY_GROUPS,
  ROOT_NOTES,
} from "./fretnotTheory";

type ChordBuilderControlsProps = {
  rootNote: string;
  chordQuality: ChordQuality;
  chordError: string;
  voicingCount: number;
  currentVoicingIndex: number;
  hasAlternateFingering: boolean;
  hasNotes: boolean;
  onRootChange: (root: string) => void;
  onQualityChange: (quality: ChordQuality) => void;
  onApplyChord: () => void;
  onAlternateFingering: () => void;
  onPlayChord: () => void;
};

export function ChordBuilderControls({
  rootNote,
  chordQuality,
  chordError,
  voicingCount,
  currentVoicingIndex,
  hasAlternateFingering,
  hasNotes,
  onRootChange,
  onQualityChange,
  onApplyChord,
  onAlternateFingering,
  onPlayChord,
}: ChordBuilderControlsProps) {
  return (
    <section className="fn-panel-block">
      <h2>Chord builder</h2>
      <p className="fn-panel-intro">
        Pick any root and chord quality to plot a playable voicing within a 5-fret span.
      </p>

      <div className="fn-form-grid">
        <label className="fn-field-label">
          Root
          <select
            className="fn-select"
            aria-label="Chord root note"
            value={rootNote}
            onChange={(event) => onRootChange(event.target.value)}
          >
            {ROOT_NOTES.map((note) => (
              <option key={note} value={note}>
                {note}
              </option>
            ))}
          </select>
        </label>

        <label className="fn-field-label">
          Quality
          <select
            className="fn-select"
            aria-label="Chord quality"
            value={chordQuality.label}
            onChange={(event) => {
              const nextQuality =
                CHORD_QUALITIES.find(
                  (quality) => quality.label === event.target.value
                ) ?? CHORD_QUALITIES[0];
              onQualityChange(nextQuality);
            }}
          >
            {QUALITY_GROUPS.map((group) => (
              <optgroup key={group} label={group}>
                {CHORD_QUALITIES.filter((q) => q.group === group).map(
                  (quality) => (
                    <option key={quality.id} value={quality.label}>
                      {quality.label}
                    </option>
                  )
                )}
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      {chordError && (
        <p className="fn-error" role="alert">
          {chordError}
        </p>
      )}

      <div className="fn-builder-actions">
        <button
          type="button"
          className="fn-primary"
          style={{ flex: "1 1 160px" }}
          onClick={onApplyChord}
        >
          <Sparkles size={15} />
          Plot on board
        </button>

        <button
          type="button"
          className="fn-ghost"
          onClick={onAlternateFingering}
          disabled={!hasAlternateFingering}
          title={
            hasAlternateFingering
              ? "Cycle to another playable guitar voicing for this chord"
              : "No alternate shape available for this voicing"
          }
        >
          <RefreshCw size={14} />
          Alternate
          {voicingCount > 1 && currentVoicingIndex >= 0
            ? ` (${currentVoicingIndex + 1}/${voicingCount})`
            : ""}
        </button>

        <button
          type="button"
          className="fn-ghost"
          onClick={onPlayChord}
          disabled={!hasNotes}
          title="Play currently fretted voicing"
        >
          <Volume2 size={14} />
          Hear
        </button>
      </div>
    </section>
  );
}
