import { Guitar, Play, Sparkles } from "lucide-react";
import type { DetectedChordResult } from "../engines/theory/chordDetector";
import {
  TONE_ROLE_HEX,
  toneRoleTextClassName,
} from "../engines/theory/chordToneRoles";

export interface ChordReadoutProps {
  detected: DetectedChordResult;
  onPlayChord?: () => void;
  onViewOnFretNot?: (symbol: string) => void;
  onAskCoach?: (symbol: string) => void;
  emptyPrompt?: string;
}

export function ChordReadout({
  detected,
  onPlayChord,
  onViewOnFretNot,
  onAskCoach,
  emptyPrompt = "Play keys on your MIDI controller, click the piano, or type Z–M / Q–P.",
}: ChordReadoutProps) {
  const hasNotes = detected.notes.length > 0;
  const displaySymbol =
    detected.symbol ??
    (detected.notes.length === 1 ? detected.notes[0] : null);

  return (
    <div className="flex h-[212px] flex-col justify-between overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-raised)] p-5 shadow-lg">
      {/* Top Row: Label + Action Buttons (fixed height) */}
      <div className="flex h-[30px] shrink-0 items-center justify-between gap-3">
        <span className="truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
          Live Harmony Readout
        </span>

        {/* Action buttons */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {hasNotes && onPlayChord && (
            <button
              type="button"
              onClick={onPlayChord}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--line-strong)] bg-white/5 px-2.5 py-1 text-xs font-semibold text-[var(--ivory)] hover:border-[var(--brass)] hover:bg-[var(--brass)]/10 transition cursor-pointer sm:gap-1.5 sm:px-3"
            >
              <Play className="h-3.5 w-3.5 text-[var(--brass)]" />
              Hear
            </button>
          )}
          {hasNotes && detected.symbol && onViewOnFretNot && (
            <button
              type="button"
              onClick={() => onViewOnFretNot(detected.symbol!)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] px-2.5 py-1 text-xs font-semibold text-[#1a130c] shadow-sm hover:brightness-105 transition cursor-pointer sm:gap-1.5 sm:px-3.5"
            >
              <Guitar className="h-3.5 w-3.5" />
              <span className="sm:hidden">Guitar</span>
              <span className="hidden sm:inline">View on Guitar</span>
            </button>
          )}
          {hasNotes && detected.symbol && onAskCoach && (
            <button
              type="button"
              onClick={() => onAskCoach(detected.symbol!)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--brass)]/40 bg-[var(--brass)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--ember)] hover:bg-[var(--brass)]/20 transition cursor-pointer sm:gap-1.5 sm:px-3"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Explain
            </button>
          )}
        </div>
      </div>

      {/* Main Chord Symbol Row (fixed height, single-line, never wraps) */}
      <div className="flex h-[44px] shrink-0 items-center gap-2.5 overflow-hidden">
        {hasNotes ? (
          <>
            <h2 className="font-display m-0 truncate text-2xl sm:text-3xl font-semibold leading-none tracking-tight text-[var(--ivory)]">
              {displaySymbol ?? "Cluster / Voicing"}
            </h2>
            {detected.quality && (
              <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--line-strong)] bg-white/5 px-2.5 py-0.5 text-xs font-medium text-[var(--ivory-muted)]">
                {detected.quality}
              </span>
            )}
            {detected.root &&
              detected.bassNote &&
              detected.root !== detected.bassNote && (
                <span className="shrink-0 whitespace-nowrap rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-xs font-medium text-amber-200">
                  Bass: {detected.bassNote} (Slash)
                </span>
              )}
          </>
        ) : (
          <p className="m-0 truncate text-sm text-[var(--ivory-muted)]">
            {emptyPrompt}
          </p>
        )}
      </div>

      {/* Alternate chord interpretations (always reserved fixed height, horizontal scroll) */}
      <div className="flex h-[28px] shrink-0 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
        {detected.alternatives.length > 0 ? (
          <>
            <span className="mr-1 shrink-0 text-[11px] uppercase tracking-wider text-[var(--ivory-muted)]/70">
              Also:
            </span>
            {detected.alternatives.slice(0, 5).map((alt) => (
              <span
                key={alt}
                className="shrink-0 rounded-full border border-[var(--line)] bg-[var(--ink-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--ivory-muted)]"
              >
                {alt}
              </span>
            ))}
          </>
        ) : (
          <span className="text-[11px] text-[var(--ivory-muted)]/40">
            {hasNotes ? "Primary voicing match" : "Alternate chord interpretations appear here"}
          </span>
        )}
      </div>

      {/* Active Notes with Tone Roles (always reserved fixed height, single-row horizontal scroll) */}
      <div className="flex h-[48px] shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap border-t border-[var(--line)] pt-2.5">
        {detected.noteDetails.length > 0 ? (
          detected.noteDetails.map((detail) => {
            const hex = detail.role ? TONE_ROLE_HEX[detail.role] : "#d4b483";
            return (
              <div
                key={detail.midi}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] px-2.5 py-1.5"
              >
                <span
                  style={{ backgroundColor: hex }}
                  className="h-2.5 w-2.5 shrink-0 rounded-full shadow-sm"
                />
                <span className="font-mono-tech text-xs font-semibold text-[var(--ivory)]">
                  {detail.name}
                </span>
                {detail.shortLabel && detail.role && (
                  <span
                    className={`text-[11px] font-semibold ${toneRoleTextClassName(detail.role)}`}
                  >
                    {detail.shortLabel}
                  </span>
                )}
              </div>
            );
          })
        ) : (
          <span className="text-xs text-[var(--ivory-muted)]/50">
            Held notes &amp; harmonic roles appear here
          </span>
        )}
      </div>
    </div>
  );
}
