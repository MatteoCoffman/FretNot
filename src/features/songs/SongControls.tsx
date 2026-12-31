import React from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Headphones,
  Hand,
  Gauge,
  Zap,
  Clock,
  Music2,
  Columns2,
  BarChart3,
} from 'lucide-react';
import type { HandFilter, PlayMode, TimingStrictness } from '../../engines/song/rhythmScorer';
import type { SongEngineState } from '../../engines/song/songEngine';

export type SongDisplayMode = 'falling' | 'split' | 'sheet';

interface SongControlsProps {
  engineState: SongEngineState;
  displayMode: SongDisplayMode;
  onDisplayModeChange: (mode: SongDisplayMode) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (sec: number) => void;
  onModeChange: (mode: PlayMode) => void;
  onTimingStrictnessChange: (strictness: TimingStrictness) => void;
  onHandChange: (hand: HandFilter) => void;
  onTempoChange: (scale: number) => void;
  onToggleDemoListen: () => void;
  onLoopChange: (enabled: boolean, start?: number, end?: number) => void;
}

function formatTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const SongControls: React.FC<SongControlsProps> = ({
  engineState,
  displayMode,
  onDisplayModeChange,
  onTogglePlay,
  onRestart,
  onSeek,
  onModeChange,
  onTimingStrictnessChange,
  onHandChange,
  onTempoChange,
  onToggleDemoListen,
  onLoopChange,
}) => {
  const {
    song,
    status,
    currentTimeSec,
    currentMeasure,
    mode,
    timingStrictness,
    handFilter,
    tempoScale,
    demoListen,
    loopEnabled,
    loopStartMeasure,
    loopEndMeasure,
  } = engineState;

  const totalMeasures = Math.max(1, song?.measures.length ?? 1);
  const durationSec = song?.durationSec ?? 0;
  const effectiveBpm = Math.round((song?.bpm ?? 100) * tempoScale);
  const tempoPct = Math.round(tempoScale * 100);
  const isPlaying = status === 'playing';

  return (
    <div className="space-y-3 rounded-2xl border border-amber-200/15 bg-[#15120f]/95 p-3.5 shadow-lg">
      {/* Row 1: Transport + Progress Scrubber + Play Mode + Display Mode */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Play/Pause & Restart */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!song}
            onClick={onTogglePlay}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all disabled:opacity-40 ${
              isPlaying
                ? 'bg-amber-400 text-stone-950 shadow-[0_0_16px_rgba(245,158,11,0.4)] hover:bg-amber-300'
                : 'bg-sky-400 text-stone-950 shadow-[0_0_16px_rgba(56,189,248,0.35)] hover:bg-sky-300'
            }`}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isPlaying ? 'Pause' : status === 'paused' ? 'Resume' : 'Play'}</span>
          </button>

          <button
            type="button"
            disabled={!song}
            onClick={onRestart}
            title="Restart song"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1e1a16] px-3 py-2 text-xs font-medium text-stone-200 transition hover:border-amber-300/40 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restart</span>
          </button>
        </div>

        {/* Interactive Scrubber */}
        <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
          <span className="w-10 text-right font-mono text-xs text-stone-300">
            {formatTime(currentTimeSec)}
          </span>
          <input
            type="range"
            aria-label="Song position"
            min={0}
            max={Math.max(1, durationSec)}
            step={0.1}
            value={Math.max(0, Math.min(durationSec, currentTimeSec))}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            disabled={!song}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-stone-800 accent-amber-400"
          />
          <span className="w-10 font-mono text-xs text-stone-400">{formatTime(durationSec)}</span>
          <span className="rounded-md border border-white/10 bg-[#1e1a16] px-2 py-0.5 font-mono text-[11px] text-amber-300">
            Bar {currentMeasure}/{totalMeasures}
          </span>
        </div>

        {/* Display Mode Switcher: Falling Notes | Split View | Sheet Music */}
        <div
          data-testid="display-mode-switcher"
          className="flex items-center rounded-xl border border-amber-200/15 bg-[#0e0c0a] p-1"
          role="group"
          aria-label="Notation display mode"
        >
          <button
            type="button"
            onClick={() => onDisplayModeChange('falling')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              displayMode === 'falling'
                ? 'bg-sky-400/20 text-sky-200 shadow-inner'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Falling Notes</span>
          </button>
          <button
            type="button"
            onClick={() => onDisplayModeChange('split')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              displayMode === 'split'
                ? 'bg-amber-400/20 text-amber-200 shadow-inner'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Split View</span>
          </button>
          <button
            type="button"
            onClick={() => onDisplayModeChange('sheet')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              displayMode === 'sheet'
                ? 'bg-emerald-400/20 text-emerald-200 shadow-inner'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Music2 className="h-3.5 w-3.5" />
            <span>Sheet Music</span>
          </button>
        </div>

        {/* Rhythm Mode vs Wait Mode */}
        <div className="flex items-center rounded-xl border border-white/10 bg-[#0e0c0a] p-1">
          <button
            type="button"
            onClick={() => onModeChange('rhythm')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              mode === 'rhythm'
                ? 'bg-sky-400/20 text-sky-200 shadow-inner'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Rhythm</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('wait')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              mode === 'wait'
                ? 'bg-amber-400/20 text-amber-200 shadow-inner'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Wait</span>
          </button>
        </div>

        {/* Timing Window Strictness (Rhythm Mode) */}
        {mode === 'rhythm' && (
          <div
            role="group"
            aria-label="Rhythm timing strictness"
            className="flex items-center rounded-xl border border-white/10 bg-[#0e0c0a] p-1"
            title="Normal widens only late windows (-140ms early / +220ms late). Strict uses symmetric ±140ms windows."
          >
            <button
              type="button"
              aria-pressed={timingStrictness === 'normal'}
              onClick={() => onTimingStrictnessChange('normal')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                timingStrictness === 'normal'
                  ? 'bg-purple-500/25 text-purple-200 shadow-inner'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Normal
            </button>
            <button
              type="button"
              aria-pressed={timingStrictness === 'strict'}
              onClick={() => onTimingStrictnessChange('strict')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                timingStrictness === 'strict'
                  ? 'bg-rose-500/25 text-rose-200 shadow-inner'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Strict
            </button>
          </div>
        )}
      </div>

      {/* Row 2: Hand Selector, Tempo Slider, A-B Loop, Demo Listen */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-2.5">
        {/* Hand Selector + Demo Listen */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0e0c0a] p-1">
            <span className="flex items-center gap-1 px-2 text-[11px] text-stone-400">
              <Hand className="h-3 w-3" />
              Play:
            </span>
            {(['both', 'RH', 'LH'] as HandFilter[]).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => onHandChange(h)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  handFilter === h
                    ? h === 'LH'
                      ? 'bg-amber-400/25 text-amber-200'
                      : 'bg-sky-400/25 text-sky-200'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {h === 'both' ? 'Both' : h}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleDemoListen}
            title="Auto-play all tracks as a listening preview"
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              demoListen
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-white/10 bg-[#1c1814] text-stone-300 hover:border-white/25'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            <span>{demoListen ? 'Demo On' : 'Demo Listen'}</span>
          </button>
        </div>

        {/* Tempo Control (40% - 120%) */}
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e0c0a] px-3 py-1.5">
          <Gauge className="h-3.5 w-3.5 text-amber-400" />
          <span className="font-mono text-xs font-semibold text-stone-200">
            {tempoPct}% <span className="text-stone-400">({effectiveBpm} BPM)</span>
          </span>
          <input
            type="range"
            aria-label="Tempo scale"
            min={0.4}
            max={1.2}
            step={0.05}
            value={tempoScale}
            onChange={(e) => onTempoChange(parseFloat(e.target.value))}
            className="h-1.5 w-24 cursor-pointer appearance-none rounded-full bg-stone-800 accent-sky-400"
          />
          <div className="hidden items-center gap-1 sm:flex">
            {[0.6, 0.8, 1.0].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onTempoChange(preset)}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition ${
                  Math.abs(tempoScale - preset) < 0.01
                    ? 'bg-sky-400/25 text-sky-200'
                    : 'bg-white/5 text-stone-400 hover:text-stone-200'
                }`}
              >
                {Math.round(preset * 100)}%
              </button>
            ))}
          </div>
        </div>

        {/* A-B Measure Loop */}
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e0c0a] px-2.5 py-1">
          <button
            type="button"
            onClick={() => onLoopChange(!loopEnabled)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              loopEnabled
                ? 'bg-amber-400/25 text-amber-200'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>A–B Loop</span>
          </button>

          <label className="flex items-center gap-1 text-[11px] text-stone-400">
            <span>A</span>
            <input
              type="number"
              min={1}
              max={totalMeasures}
              value={loopStartMeasure}
              onChange={(e) =>
                onLoopChange(
                  loopEnabled,
                  Math.max(1, parseInt(e.target.value || '1', 10)),
                  loopEndMeasure
                )
              }
              className="w-12 rounded border border-white/10 bg-[#1a1612] px-1.5 py-0.5 text-center font-mono text-xs text-stone-100 focus:border-amber-400 focus:outline-none"
            />
          </label>
          <span className="text-stone-600">–</span>
          <label className="flex items-center gap-1 text-[11px] text-stone-400">
            <span>B</span>
            <input
              type="number"
              min={loopStartMeasure}
              max={totalMeasures}
              value={loopEndMeasure}
              onChange={(e) =>
                onLoopChange(
                  loopEnabled,
                  loopStartMeasure,
                  Math.max(loopStartMeasure, parseInt(e.target.value || '1', 10))
                )
              }
              className="w-12 rounded border border-white/10 bg-[#1a1612] px-1.5 py-0.5 text-center font-mono text-xs text-stone-100 focus:border-amber-400 focus:outline-none"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
