import React from 'react';
import { Sliders, VolumeX, SplitSquareHorizontal, Drum } from 'lucide-react';
import {
  midiNumberToName,
  type ParsedSong,
  type SongHand,
} from '../../engines/song/midiParser';

interface TrackMapperProps {
  song: ParsedSong;
  onReassignTrack: (trackIndex: number, hand: SongHand) => void;
  onToggleSplitC4: (enabled: boolean) => void;
}

const ROLE_OPTIONS: { value: SongHand; label: string; activeClass: string }[] = [
  {
    value: 'RH',
    label: 'RH',
    activeClass: 'border-sky-400/70 bg-sky-500/25 text-sky-200',
  },
  {
    value: 'LH',
    label: 'LH',
    activeClass: 'border-amber-400/70 bg-amber-500/25 text-amber-200',
  },
  {
    value: 'backing',
    label: 'Backing',
    activeClass: 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200',
  },
  {
    value: 'muted',
    label: 'Mute',
    activeClass: 'border-rose-400/50 bg-rose-500/20 text-rose-200',
  },
];

export const TrackMapper: React.FC<TrackMapperProps> = ({
  song,
  onReassignTrack,
  onToggleSplitC4,
}) => {
  const pitchedTracks = song.tracks.filter((t) => !t.isPercussion);
  const canSplitSingleTrack = pitchedTracks.length === 1;

  return (
    <div
      data-testid="track-mapper-panel"
      className="rounded-2xl border border-sky-300/20 bg-[#15120f]/95 p-4 shadow-xl"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-sky-400" />
          <h3 className="font-serif text-sm font-semibold tracking-wide text-stone-100">
            MIDI Track Mapper ({song.tracks.length}{' '}
            {song.tracks.length === 1 ? 'Track' : 'Tracks'})
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canSplitSingleTrack && (
            <button
              type="button"
              onClick={() => onToggleSplitC4(!song.singleTrackSplitC4)}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                song.singleTrackSplitC4
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-white/15 bg-[#1d1915] text-stone-300 hover:border-white/30'
              }`}
            >
              <SplitSquareHorizontal className="h-3.5 w-3.5" />
              <span>
                Split Single Track at C4: {song.singleTrackSplitC4 ? 'On' : 'Off'}
              </span>
            </button>
          )}
          <span className="text-[11px] text-stone-400">
            RH/LH = Playable · Backing = Auto-play · Mute = Hidden &amp; Silent
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {song.tracks.map((track) => {
          const isMuted = track.hand === 'muted';
          const rangeLabel = track.isPercussion
            ? 'Percussion'
            : `${midiNumberToName(track.minMidi)}–${midiNumberToName(track.maxMidi)}`;

          return (
            <div
              key={track.index}
              data-testid={`track-row-${track.index}`}
              className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition ${
                isMuted
                  ? 'border-white/5 bg-[#110f0c]/80 opacity-75'
                  : 'border-white/10 bg-[#1c1814]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-stone-300">
                    T{track.index + 1}
                  </span>
                  <span className="truncate text-xs font-semibold text-stone-100">
                    {track.name}
                  </span>
                  {track.isPercussion && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-200">
                      <Drum className="h-2.5 w-2.5" />
                      Ch 10
                    </span>
                  )}
                  {song.singleTrackSplitC4 && canSplitSingleTrack && !track.isPercussion && (
                    <span className="shrink-0 rounded-full border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                      Split C4
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                  <span className="truncate">{track.instrument}</span>
                  <span className="text-stone-600">•</span>
                  <span className="font-mono">{track.noteCount} notes</span>
                  <span className="text-stone-600">•</span>
                  <span className="font-mono text-stone-300">{rangeLabel}</span>
                </div>
              </div>

              {/* 4 Role Pills: RH | LH | Backing | Mute */}
              <div
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0e0c0a] p-0.5"
                role="group"
                aria-label={`Assign role for ${track.name}`}
              >
                {ROLE_OPTIONS.map((opt) => {
                  const active = track.hand === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onReassignTrack(track.index, opt.value)}
                      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                        active
                          ? opt.activeClass
                          : 'border-transparent text-stone-400 hover:bg-white/5 hover:text-stone-200'
                      }`}
                    >
                      {opt.value === 'muted' && <VolumeX className="h-2.5 w-2.5" />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
