import { Volume2, Trash2 } from "lucide-react";
import {
  ToneRoleInfo,
  toneRoleClassName,
  toneRoleTextClassName,
} from "../../engines/theory/chordToneRoles";
import { getNoteName } from "../../engines/theory/voicing";
import { FRET_COUNT, MARKER_FRETS, STRINGS } from "./fretnotTheory";
import { useFretboardFit } from "./useFretboardFit";

type FretboardProps = {
  selectedFrets: number[];
  onToggleFret: (stringIndex: number, fret: number) => void;
  getBoardToneInfo: (stringIndex: number, note: string) => ToneRoleInfo | null;
  onPlayChord: () => void;
  onClear: () => void;
  hasNotes: boolean;
  mirrorMidi: boolean;
  liveMidiLabel?: string | null;
};

export function Fretboard({
  selectedFrets,
  onToggleFret,
  getBoardToneInfo,
  onPlayChord,
  onClear,
  hasNotes,
  mirrorMidi,
  liveMidiLabel,
}: FretboardProps) {
  const { wrapRef, layoutRef } = useFretboardFit();

  return (
    <section className="fn-fretboard-card">
      <div className="fn-fretboard-toolbar">
        <div className="fn-fretboard-toolbar-group">
          <span className="fn-tuning-badge">Standard · E A D G B E</span>
          {mirrorMidi && (
            <span className="fn-tuning-badge" style={{ color: "#7dd3fc", borderColor: "rgba(56,189,248,0.4)" }}>
              {liveMidiLabel ? `MIDI Mirror: ${liveMidiLabel}` : "MIDI Mirror Active — Play a chord"}
            </span>
          )}
        </div>
        <div className="fn-fretboard-toolbar-group">
          <button
            type="button"
            className="fn-primary"
            style={{ padding: "0.46rem 0.9rem", fontSize: "0.82rem", borderRadius: "999px" }}
            onClick={onPlayChord}
            disabled={!hasNotes}
            title="Strum the currently fretted chord"
          >
            <Volume2 size={15} />
            Strum chord
          </button>
          <button
            type="button"
            className="fn-ghost"
            onClick={onClear}
            disabled={!hasNotes}
          >
            <Trash2 size={14} />
            Clear board
          </button>
        </div>
      </div>

      <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--ivory-muted)]/75 md:hidden">
        <span>← Swipe fretboard horizontally to reach frets 1–15 →</span>
      </div>

      <div className="fretboard-scroll">
        <div className="fretboard-scale-wrap" ref={wrapRef}>
          <div className="fretboard-layout" ref={layoutRef}>
            <div className="fretboard" role="grid" aria-label="6-string 15-fret guitar fretboard">
              {STRINGS.map((stringMeta, stringIdx) => (
                <div key={stringMeta.id} className="string-row" role="row">
                  {Array.from({ length: FRET_COUNT + 1 }).map((_, fretIdx) => {
                    const isSelected = selectedFrets[stringIdx] === fretIdx;
                    const noteLabel = isSelected
                      ? getNoteName(stringIdx, fretIdx)
                      : null;
                    const toneInfo = noteLabel
                      ? getBoardToneInfo(stringIdx, noteLabel)
                      : null;
                    const fretClassNames = [
                      "fret",
                      fretIdx === 0 ? "nut" : "",
                      isSelected ? "selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <button
                        key={`${stringMeta.id}-${fretIdx}`}
                        type="button"
                        className={fretClassNames}
                        aria-pressed={isSelected}
                        aria-label={`${stringMeta.label} string (${stringMeta.register}), fret ${fretIdx}${
                          noteLabel ? `, ${noteLabel}` : ", muted"
                        }`}
                        onClick={() => onToggleFret(stringIdx, fretIdx)}
                      >
                        {fretIdx === 0 && !isSelected && (
                          <span className="string-label">{stringMeta.label}</span>
                        )}
                        {isSelected && (
                          <span
                            className={
                              toneInfo
                                ? `note-dot ${toneRoleClassName(toneInfo.role)}`
                                : "note-dot"
                            }
                          >
                            <span className="note-label">{noteLabel}</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
              <div className="fret-markers-row" aria-hidden="true">
                {Array.from({ length: FRET_COUNT + 1 }).map((_, fretIdx) => {
                  const hasMarker = (MARKER_FRETS as readonly number[]).includes(fretIdx);
                  return (
                    <div key={`marker-${fretIdx}`} className="marker-slot">
                      {hasMarker && (
                        <>
                          <span
                            className={`marker-dot ${fretIdx === 12 ? "double" : ""}`}
                          />
                          {fretIdx !== 12 && (
                            <span className="marker-fret-num">{fretIdx}</span>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <aside className="string-roles-rail" aria-label="String tone roles">
              {STRINGS.map((stringMeta, stringIdx) => {
                const selectedFret = selectedFrets[stringIdx];
                const stringNoteLabel =
                  selectedFret >= 0
                    ? getNoteName(stringIdx, selectedFret)
                    : null;
                const toneInfo = stringNoteLabel
                  ? getBoardToneInfo(stringIdx, stringNoteLabel)
                  : null;

                return (
                  <div
                    key={`role-${stringMeta.id}`}
                    className={`string-role-label${
                      toneInfo ? ` ${toneRoleTextClassName(toneInfo.role)}` : ""
                    }`}
                    aria-label={
                      toneInfo
                        ? `${stringMeta.label} string: ${toneInfo.label}`
                        : undefined
                    }
                  >
                    {toneInfo?.shortLabel ?? ""}
                  </div>
                );
              })}
              <div className="string-roles-rail-spacer" aria-hidden="true" />
            </aside>
          </div>
        </div>
      </div>

      <p className="fn-board-footnote">
        Click any fret (open string = 0) to place a finger, or tap again to mute.
        Plotted voicings stay within a 5-fret stretch — cycle Alternate Fingering
        to explore other playable shapes.
      </p>
    </section>
  );
}
