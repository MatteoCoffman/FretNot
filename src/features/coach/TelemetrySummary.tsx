import {
  Activity,
  Award,
  Clock,
  Guitar,
  Headphones,
  Music2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  formatCategoryLabel,
  type PracticeTelemetrySnapshot,
} from '../../engines/coach/coachService';

interface TelemetrySummaryProps {
  telemetry: PracticeTelemetrySnapshot;
  loading: boolean;
  onRefresh: () => void;
  onExplainLiveChord: () => void;
  onInspectChord: (symbol: string) => void;
}

function formatDuration(totalSec: number): string {
  if (totalSec <= 0) return '0m';
  const mins = Math.round(totalSec / 60);
  if (mins < 1) return `${Math.round(totalSec)}s`;
  return `${mins}m`;
}

function timingLabel(deltaMs: number | null): {
  text: string;
  toneClass: string;
  barOffsetPct: number;
} {
  if (deltaMs === null) {
    return {
      text: 'No timing data yet',
      toneClass: 'text-[var(--ivory-muted)]',
      barOffsetPct: 50,
    };
  }
  const clamped = Math.max(-80, Math.min(80, deltaMs));
  const barOffsetPct = 50 + (clamped / 80) * 45;
  if (deltaMs <= -18) {
    return {
      text: `${deltaMs}ms (Early / Rushing)`,
      toneClass: 'text-amber-300',
      barOffsetPct,
    };
  }
  if (deltaMs >= 18) {
    return {
      text: `+${deltaMs}ms (Late / Dragging)`,
      toneClass: 'text-sky-300',
      barOffsetPct,
    };
  }
  return {
    text: `${deltaMs >= 0 ? `+${deltaMs}` : deltaMs}ms (In the Pocket)`,
    toneClass: 'text-emerald-300',
    barOffsetPct,
  };
}

export function TelemetrySummary({
  telemetry,
  loading,
  onRefresh,
  onExplainLiveChord,
  onInspectChord,
}: TelemetrySummaryProps) {
  const latestSong = telemetry.songSessions[0] ?? null;
  const latestFluency = telemetry.latestFluencySession;
  const timing = timingLabel(telemetry.avgTimingDeltaMs);
  const topQuizItems = [...telemetry.quizProgress]
    .filter((item) => item.attempts > 0)
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 6);

  return (
    <section
      aria-label="Practice Telemetry Summary"
      className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/90 p-4 sm:p-5 shadow-lg"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[var(--brass)]" />
          <h2 className="text-sm font-semibold tracking-wide uppercase text-[var(--brass)]">
            Practice Telemetry
          </h2>
          <span className="rounded-full border border-[var(--line)] bg-[var(--ink-soft)] px-2.5 py-0.5 text-xs text-[var(--ivory-muted)] font-mono-tech">
            {telemetry.totalSessions} {telemetry.totalSessions === 1 ? 'session' : 'sessions'}
            {telemetry.totalPracticeSec > 0
              ? ` · ${formatDuration(telemetry.totalPracticeSec)}`
              : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-raised)] px-2.5 py-1 text-xs font-medium text-[var(--ivory-muted)] transition hover:border-[var(--line-strong)] hover:text-[var(--ivory)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {/* Card 1: Song Trainer Performance */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-soft)]/80 p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--ivory-muted)]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Clock className="h-3.5 w-3.5 text-[var(--copper)]" />
              Song Trainer
            </span>
            <span className="font-mono-tech">
              {telemetry.songSessions.length} runs
            </span>
          </div>

          {telemetry.avgSongAccuracy !== null ? (
            <div className="mt-2.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-2xl font-semibold text-[var(--ivory)]">
                  {telemetry.avgSongAccuracy}%
                </span>
                <span className="truncate text-xs text-[var(--ivory-muted)]">
                  {latestSong?.songTitle ?? 'Recent Song'}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--ivory-muted)]">Timing</span>
                  <span className={`font-mono-tech ${timing.toneClass}`}>
                    {timing.text}
                  </span>
                </div>
                <div className="relative h-1.5 w-full rounded-full bg-white/10">
                  <div className="absolute left-1/2 top-0 h-full w-px bg-white/30" />
                  <div
                    className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--brass)] shadow"
                    style={{ left: `${timing.barOffsetPct}%` }}
                  />
                </div>
              </div>

              {telemetry.weakMeasures.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[11px] text-[var(--ivory-muted)]">
                    Weak:
                  </span>
                  {telemetry.weakMeasures.map((m) => (
                    <span
                      key={m}
                      className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-mono-tech text-amber-200 border border-amber-400/25"
                    >
                      m.{m}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2.5 text-xs leading-relaxed text-[var(--ivory-muted)]">
              Complete a run in Song Trainer to track accuracy %, timing bias,
              and measures that need A–B looping.
            </p>
          )}
        </div>

        {/* Card 2: Quizzer, Ear Training & Fluency Mastery */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-soft)]/80 p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--ivory-muted)]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Award className="h-3.5 w-3.5 text-[var(--brass)]" />
              Quizzer, Ear &amp; Fluency
            </span>
            <span className="font-mono-tech">
              {topQuizItems.length > 0
                ? `${topQuizItems.length} skills`
                : `${telemetry.quizSessions.length} runs`}
            </span>
          </div>

          {latestFluency && (
            <div className="mt-2.5 rounded-lg border border-[var(--brass)]/25 bg-[var(--panel)]/85 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--ember)]">
                  Daily Fluency Test
                </span>
                <span className="font-mono-tech text-[var(--ivory)]">
                  {typeof latestFluency.score === 'number'
                    ? `${Math.round(latestFluency.score)}/1000 · `
                    : ''}
                  {Math.round(latestFluency.accuracy)}%
                </span>
              </div>
              {telemetry.fluencyWeakSpots.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wide text-[var(--ivory-muted)]">
                    Focus:
                  </span>
                  {telemetry.fluencyWeakSpots.slice(0, 3).map((spot) => (
                    <span
                      key={spot}
                      className="rounded border border-amber-400/25 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200"
                    >
                      {spot}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {!latestFluency && telemetry.quizSessions.length > 0 && (
            <div className="mt-2 flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--panel)]/60 px-2.5 py-1.5 text-xs">
              <span className="text-[var(--ivory-muted)]">
                Recent Quizzer Avg ({telemetry.quizSessions.length}{' '}
                {telemetry.quizSessions.length === 1 ? 'run' : 'runs'})
              </span>
              <span className="font-mono-tech font-medium text-[var(--ivory)]">
                {telemetry.avgQuizAccuracy ?? 0}%
              </span>
            </div>
          )}

          {topQuizItems.length > 0 ? (
            <div className="mt-2.5 space-y-2">
              {topQuizItems.map((item) => {
                const pct = Math.max(0, Math.min(100, Math.round(item.mastery)));
                const isEar = item.category.toLowerCase().startsWith('ear-');
                const label = formatCategoryLabel(item.category);
                const barColor =
                  pct >= 80
                    ? 'bg-emerald-400'
                    : pct >= 55
                      ? isEar
                        ? 'bg-sky-400'
                        : 'bg-[var(--brass)]'
                      : 'bg-amber-400';
                return (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex min-w-0 items-center gap-1 truncate text-[var(--ivory)]">
                        {isEar && (
                          <Headphones className="h-3 w-3 shrink-0 text-sky-300" />
                        )}
                        <span className="truncate">{label}</span>
                      </span>
                      <span className="shrink-0 font-mono-tech text-[11px] text-[var(--ivory-muted)]">
                        {pct}% ({item.correct}/{item.attempts})
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : !latestFluency && telemetry.quizSessions.length === 0 ? (
            <p className="mt-2.5 text-xs leading-relaxed text-[var(--ivory-muted)]">
              Try a MIDI drill, Ear Training set, or the 10-question Daily
              Fluency Test in Theory Quizzer to populate skill mastery here.
            </p>
          ) : null}
        </div>

        {/* Card 3: Live MIDI Harmony Context */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--ink-soft)]/80 p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-[var(--ivory-muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Music2 className="h-3.5 w-3.5 text-emerald-300" />
                Live MIDI Chord
              </span>
              <span className="font-mono-tech">
                {telemetry.liveMidiNumbers.length > 0
                  ? `${telemetry.liveMidiNumbers.length} notes`
                  : 'Listening'}
              </span>
            </div>

            {telemetry.liveChordSymbol ? (
              <div className="mt-2">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-[var(--ember)]">
                    {telemetry.liveChordSymbol}
                  </span>
                  {telemetry.liveChordQuality && (
                    <span className="text-xs text-[var(--ivory-muted)]">
                      {telemetry.liveChordQuality}
                    </span>
                  )}
                </div>
                <p className="mt-1 font-mono-tech text-xs text-[var(--ivory-muted)]">
                  Tones: {telemetry.liveChordNotes.join(' · ')}
                </p>
              </div>
            ) : telemetry.liveChordNotes.length > 0 ? (
              <div className="mt-2">
                <p className="font-mono-tech text-sm text-[var(--ivory)]">
                  {telemetry.liveChordNotes.join(' · ')}
                </p>
                <p className="mt-1 text-xs text-[var(--ivory-muted)]">
                  Add another note to form a named chord.
                </p>
              </div>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--ivory-muted)]">
                Play any chord on your MIDI keyboard (or QWERTY keys) to feed it
                directly into the AI Coach.
              </p>
            )}
          </div>

          {telemetry.liveChordSymbol && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExplainLiveChord}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--brass)]/40 bg-[var(--brass)]/15 px-2.5 py-1 text-xs font-medium text-[var(--ember)] transition hover:bg-[var(--brass)]/25"
              >
                <Sparkles className="h-3 w-3" />
                Explain {telemetry.liveChordSymbol}
              </button>
              <button
                type="button"
                onClick={() => onInspectChord(telemetry.liveChordSymbol!)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel-raised)] px-2.5 py-1 text-xs font-medium text-[var(--ivory-muted)] transition hover:text-[var(--ivory)]"
              >
                <Guitar className="h-3 w-3" />
                Guitar Studio
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
