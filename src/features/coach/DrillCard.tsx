import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Guitar,
  Info,
  Play,
  Sparkles,
  Square,
  Target,
  Volume2,
} from 'lucide-react';
import {
  chordSymbolToMidiNotes,
  type CoachResponse,
} from '../../engines/coach/coachService';
import { audioEngine } from '../../engines/audio/webAudioEngine';
import { useAppStore } from '../../store/useAppStore';

interface DrillCardProps {
  response: CoachResponse;
}

export function DrillCard({ response }: DrillCardProps) {
  const drill = response.drill;
  const [selectedChordIdx, setSelectedChordIdx] = useState(0);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const timersRef = useRef<number[]>([]);

  const stopPlayback = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    setPlayingIdx(null);
  };

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, []);

  const handlePreviewSingleChord = async (symbol: string, idx: number) => {
    stopPlayback();
    setSelectedChordIdx(idx);
    await audioEngine.init();
    const midis = chordSymbolToMidiNotes(symbol);
    audioEngine.playChord(midis, 1.4, 24);
  };

  const handleHearProgression = async () => {
    if (!drill || drill.chords.length === 0) return;

    if (playingIdx !== null) {
      stopPlayback();
      return;
    }

    await audioEngine.init();
    const bpm = drill.targetBpm ?? 80;
    // Two beats per chord feels musical and steady for auditioning progressions
    const stepMs = Math.max(750, Math.min(2200, Math.round((60 / bpm) * 2 * 1000)));
    const durationSec = Math.max(0.9, (stepMs / 1000) * 0.92);

    drill.chords.forEach((symbol, idx) => {
      const timerId = window.setTimeout(() => {
        setPlayingIdx(idx);
        setSelectedChordIdx(idx);
        const midis = chordSymbolToMidiNotes(symbol);
        audioEngine.playChord(midis, durationSec, 28);
      }, idx * stepMs);
      timersRef.current.push(timerId);
    });

    const endTimerId = window.setTimeout(() => {
      setPlayingIdx(null);
      timersRef.current = [];
    }, drill.chords.length * stepMs + 250);
    timersRef.current.push(endTimerId);
  };

  const handleLoadDrillInQuizzer = () => {
    if (!drill) return;
    stopPlayback();
    useAppStore.getState().launchDrill({
      title: drill.title,
      description: drill.description,
      chords: drill.chords,
      targetBpm: drill.targetBpm,
      mode: drill.mode ?? 'progression',
    });
  };

  const handleInspectOnFretNot = () => {
    if (!drill || drill.chords.length === 0) return;
    stopPlayback();
    const targetSymbol = drill.chords[selectedChordIdx] ?? drill.chords[0];
    const store = useAppStore.getState();
    store.setSelectedChordSymbol(targetSymbol);
    store.setActiveTab('fretnot');
  };

  const activeChordSymbol =
    drill && drill.chords.length > 0
      ? drill.chords[selectedChordIdx] ?? drill.chords[0]
      : null;

  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl transition hover:border-[var(--line-strong)]">
      {/* Top Meta Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {response.source === 'gemini' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-200">
              <Sparkles className="h-3.5 w-3.5" />
              Gemini AI Coach
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200">
              <Info className="h-3.5 w-3.5 shrink-0" />
              {response.notice ??
                'Offline Coach Mode — add GEMINI_API_KEY in .env.local for live Gemini AI'}
            </span>
          )}

          {response.promptSummary && (
            <span className="rounded-full border border-[var(--line)] bg-[var(--ink-soft)] px-2.5 py-0.5 text-xs text-[var(--ivory-muted)]">
              {response.promptSummary}
            </span>
          )}
        </div>

        <time className="text-[11px] font-mono-tech text-[var(--ivory-muted)]/75">
          {new Date(response.createdAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </time>
      </div>

      {/* Headline & Feedback */}
      <h3 className="font-display text-xl font-semibold tracking-tight text-[var(--ivory)]">
        {response.headline}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ivory-muted)]">
        {response.feedback}
      </p>

      {/* Coaching Tips */}
      {response.tips.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {response.tips.map((tip, idx) => (
            <li
              key={`${response.id}-tip-${idx}`}
              className="flex items-start gap-2 text-sm text-[var(--ivory)]/90"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brass)]" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Executable Drill Box */}
      {drill && drill.chords.length > 0 && (
        <div className="mt-5 rounded-xl border border-[var(--brass)]/30 bg-[var(--ink-soft)]/95 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[var(--ember)]">
                  {drill.title}
                </span>
                {drill.mode && (
                  <span className="rounded bg-[var(--brass)]/15 px-1.5 py-0.5 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--brass)] border border-[var(--brass)]/25">
                    {drill.mode}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[var(--ivory-muted)]">
                {drill.description}
              </p>
            </div>

            {drill.targetBpm && (
              <span className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-xs font-mono-tech text-[var(--ivory)]">
                {drill.targetBpm} BPM
              </span>
            )}
          </div>

          {/* Interactive Chord Strip */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {drill.chords.map((symbol, idx) => {
              const isPlaying = playingIdx === idx;
              const isSelected = selectedChordIdx === idx;
              return (
                <div
                  key={`${symbol}-${idx}`}
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void handlePreviewSingleChord(symbol, idx)}
                    title={`Click to hear ${symbol} and select for Guitar Studio`}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono-tech text-sm font-semibold transition ${
                      isPlaying
                        ? 'border-[var(--ember)] bg-[var(--brass)]/30 text-[var(--ivory)] shadow-[0_0_16px_rgba(232,194,122,0.35)] scale-[1.03]'
                        : isSelected
                          ? 'border-[var(--brass)]/60 bg-[var(--panel-raised)] text-[var(--ember)]'
                          : 'border-[var(--line)] bg-[var(--panel)] text-[var(--ivory)] hover:border-[var(--line-strong)]'
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5 opacity-70" />
                    {symbol}
                  </button>
                  {idx < drill.chords.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="text-xs text-[var(--ivory-muted)]/60"
                    >
                      →
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* 1-Click Executable Drill Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleLoadDrillInQuizzer}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--brass)] px-4 py-2 text-xs font-semibold text-[#17120c] shadow transition hover:bg-[var(--ember)]"
            >
              <Target className="h-4 w-4" />
              Load Drill in Quizzer
            </button>

            <button
              type="button"
              onClick={() => void handleHearProgression()}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                playingIdx !== null
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-[var(--line-strong)] bg-[var(--panel-raised)] text-[var(--ivory)] hover:border-[var(--brass)]/60'
              }`}
            >
              {playingIdx !== null ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop Playback
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Hear Progression
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleInspectOnFretNot}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-strong)] bg-[var(--panel-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--ivory)] transition hover:border-[var(--brass)]/60 hover:text-[var(--ember)]"
            >
              <Guitar className="h-4 w-4 text-[var(--copper)]" />
              Inspect {activeChordSymbol ?? 'Chord'} on Guitar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
