import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accidental,
  Beam,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Voice,
} from 'vexflow';
import type { MeasureMarker, ParsedSong, SongNote } from '../../engines/song/midiParser';
import { songEngine, type SongEngineState } from '../../engines/song/songEngine';

interface SyncedSheetMusicProps {
  song: ParsedSong | null;
  engineState: SongEngineState;
  compact?: boolean;
  onSeekMeasure?: (measure: number) => void;
}

const SHARP_VEX = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];

interface VexKeyInfo {
  midi: number;
  key: string;
  accidental: '#' | null;
}

function midiToVexKey(midi: number): VexKeyInfo {
  const clamped = Math.max(24, Math.min(108, Math.round(midi)));
  const pc = ((clamped % 12) + 12) % 12;
  const octave = Math.floor(clamped / 12) - 1;
  const name = SHARP_VEX[pc];
  return {
    midi: clamped,
    key: `${name}/${octave}`,
    accidental: name.includes('#') ? '#' : null,
  };
}

// Greedy decomposition of a 16th-note slot count into valid VexFlow durations
const SLOT_TO_DURATION: { slots: number; dur: string }[] = [
  { slots: 16, dur: 'w' },
  { slots: 12, dur: 'hd' },
  { slots: 8, dur: 'h' },
  { slots: 6, dur: 'qd' },
  { slots: 4, dur: 'q' },
  { slots: 3, dur: '8d' },
  { slots: 2, dur: '8' },
  { slots: 1, dur: '16' },
];

function slotsToPrimaryDuration(slots: number): string {
  for (const item of SLOT_TO_DURATION) {
    if (slots >= item.slots) return item.dur;
  }
  return '16';
}

function decomposeRestSlots(slots: number): string[] {
  const result: string[] = [];
  let rem = Math.max(0, Math.round(slots));
  while (rem > 0) {
    const match = SLOT_TO_DURATION.find((s) => s.slots <= rem);
    if (!match) break;
    result.push(`${match.dur}r`);
    rem -= match.slots;
  }
  return result;
}

interface MeasureGeometry {
  measure: number;
  startSec: number;
  endSec: number;
  boxLeft: number;
  boxWidth: number;
  noteStartX: number;
  noteEndX: number;
}

interface QuantizedEvent {
  slot: number;
  notes: SongNote[];
}

function buildStaffTickables(
  notesInMeasure: SongNote[],
  measure: MeasureMarker,
  clef: 'treble' | 'bass',
  currentTimeSec: number,
  waitingMidis: Set<number>,
  isWaiting: boolean
): StaveNote[] {
  const measureDurSec = Math.max(0.25, measure.endSec - measure.startSec);
  const totalSixteenths = Math.max(
    4,
    Math.min(24, Math.round(measure.beatsPerMeasure * (16 / Math.max(1, measure.beatUnit))))
  );
  const slotSec = measureDurSec / totalSixteenths;

  if (notesInMeasure.length === 0) {
    const rest = new StaveNote({
      clef,
      keys: [clef === 'treble' ? 'b/4' : 'd/3'],
      duration: totalSixteenths >= 16 ? 'wr' : totalSixteenths >= 12 ? 'hdr' : totalSixteenths >= 8 ? 'hr' : 'qr',
    });
    rest.setStyle({ fillStyle: '#a89f91', strokeStyle: '#a89f91' });
    return [rest];
  }

  // Group simultaneous notes within 35ms (or same quantized 16th slot) into chords
  const sorted = [...notesInMeasure].sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  const events: QuantizedEvent[] = [];

  for (const n of sorted) {
    const rawSlot = Math.round((n.startSec - measure.startSec) / slotSec);
    const slot = Math.max(0, Math.min(totalSixteenths - 1, rawSlot));
    const prev = events[events.length - 1];
    if (prev && (prev.slot === slot || Math.abs(n.startSec - prev.notes[0].startSec) <= 0.035)) {
      if (!prev.notes.some((existing) => existing.midi === n.midi)) {
        prev.notes.push(n);
      }
    } else {
      events.push({ slot, notes: [n] });
    }
  }

  const tickables: StaveNote[] = [];
  let cursorSlot = 0;

  events.forEach((ev, idx) => {
    // Leading rest if gap before this event
    if (ev.slot > cursorSlot) {
      const restDurs = decomposeRestSlots(ev.slot - cursorSlot);
      for (const rd of restDurs) {
        const rest = new StaveNote({
          clef,
          keys: [clef === 'treble' ? 'b/4' : 'd/3'],
          duration: rd,
        });
        rest.setStyle({ fillStyle: '#a89f91', strokeStyle: '#a89f91' });
        tickables.push(rest);
      }
      cursorSlot = ev.slot;
    }

    const nextSlot = idx + 1 < events.length ? events[idx + 1].slot : totalSixteenths;
    const availSlots = Math.max(1, nextSlot - cursorSlot);
    const avgDurSlots = Math.max(
      1,
      Math.round(
        (ev.notes.reduce((sum, n) => sum + n.durationSec, 0) / ev.notes.length) / slotSec
      )
    );
    const chosenSlots = Math.min(availSlots, Math.max(1, avgDurSlots));
    const durStr = slotsToPrimaryDuration(chosenSlots);
    const consumedSlots =
      SLOT_TO_DURATION.find((s) => s.dur === durStr)?.slots ?? 1;

    const chordNotes = [...ev.notes].sort((a, b) => a.midi - b.midi);
    const vexInfos = chordNotes.map((n) => midiToVexKey(n.midi));

    const sn = new StaveNote({
      clef,
      keys: vexInfos.map((i) => i.key),
      duration: durStr,
      auto_stem: true,
    });

    vexInfos.forEach((info, kIdx) => {
      if (info.accidental) {
        sn.addModifier(new Accidental(info.accidental), kIdx);
      }
      const origNote = chordNotes[kIdx];
      const grade = songEngine.getNoteGradeState(origNote.id);
      const isSoundingNow =
        currentTimeSec >= origNote.startSec - 0.04 &&
        currentTimeSec <= origNote.endSec + 0.02;
      const isWaitTarget =
        isWaiting &&
        waitingMidis.has(origNote.midi) &&
        Math.abs(origNote.startSec - currentTimeSec) < 0.12;

      let color = '#1c1712';
      if (isWaitTarget) {
        color = clef === 'treble' ? '#0284c7' : '#d97706';
      } else if (grade === 'perfect' || grade === 'great' || grade === 'good') {
        color = '#15803d';
      } else if (grade === 'miss') {
        color = '#dc2626';
      } else if (isSoundingNow) {
        color = clef === 'treble' ? '#0284c7' : '#d97706';
      }

      sn.setKeyStyle(kIdx, { fillStyle: color, strokeStyle: color });
    });

    // Tint stem to match active/graded chord color
    const hasWait = chordNotes.some(
      (n) =>
        isWaiting &&
        waitingMidis.has(n.midi) &&
        Math.abs(n.startSec - currentTimeSec) < 0.12
    );
    const allHit = chordNotes.every((n) => {
      const g = songEngine.getNoteGradeState(n.id);
      return g === 'perfect' || g === 'great' || g === 'good';
    });
    const anyMiss = chordNotes.some((n) => songEngine.getNoteGradeState(n.id) === 'miss');
    const anySounding = chordNotes.some(
      (n) => currentTimeSec >= n.startSec - 0.04 && currentTimeSec <= n.endSec + 0.02
    );

    if (hasWait || anySounding) {
      const c = clef === 'treble' ? '#0284c7' : '#d97706';
      sn.setStemStyle({ strokeStyle: c, fillStyle: c });
    } else if (allHit) {
      sn.setStemStyle({ strokeStyle: '#15803d', fillStyle: '#15803d' });
    } else if (anyMiss) {
      sn.setStemStyle({ strokeStyle: '#dc2626', fillStyle: '#dc2626' });
    }

    tickables.push(sn);
    cursorSlot += consumedSlots;
  });

  // Trailing rests if needed
  if (cursorSlot < totalSixteenths) {
    const restDurs = decomposeRestSlots(totalSixteenths - cursorSlot);
    for (const rd of restDurs) {
      const rest = new StaveNote({
        clef,
        keys: [clef === 'treble' ? 'b/4' : 'd/3'],
        duration: rd,
      });
      rest.setStyle({ fillStyle: '#a89f91', strokeStyle: '#a89f91' });
      tickables.push(rest);
    }
  }

  return tickables;
}

export const SyncedSheetMusic: React.FC<SyncedSheetMusicProps> = ({
  song,
  engineState,
  compact = false,
  onSeekMeasure,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const vexContainerRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const measureGeomsRef = useRef<MeasureGeometry[]>([]);

  const [containerWidth, setContainerWidth] = useState<number>(920);
  const [renderFailed, setRenderFailed] = useState<boolean>(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 200) setContainerWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const measuresPerView = containerWidth >= 860 ? 3 : containerWidth >= 500 ? 2 : 1;
  const totalMeasures = song?.measures.length ?? 0;

  // Page-chunked rolling window so the notation flips cleanly on chunk boundaries
  const currentMeasure = Math.max(1, engineState.currentMeasure);
  const windowStartMeasure =
    Math.floor((currentMeasure - 1) / measuresPerView) * measuresPerView + 1;

  const visibleMeasures = useMemo(() => {
    if (!song || song.measures.length === 0) return [];
    const startIdx = Math.max(0, windowStartMeasure - 1);
    return song.measures.slice(startIdx, startIdx + measuresPerView);
  }, [song, windowStartMeasure, measuresPerView]);

  // Bucket active time at ~100ms precision so VexFlow note highlights update smoothly without excessive SVG rebuilds
  const highlightStep = Math.floor(engineState.currentTimeSec * 10);
  const waitingKey = engineState.waitingMidis.join(',');
  const gradedCount = engineState.score.gradedCount;

  const staffHeight = compact ? 196 : 232;

  // Render VexFlow Grand Staff SVG whenever visible measures, highlights, or width changes
  useEffect(() => {
    const container = vexContainerRef.current;
    if (!container) return;

    container.innerHTML = '';
    measureGeomsRef.current = [];
    setRenderFailed(false);

    if (!song || visibleMeasures.length === 0) return;

    try {
      const svgWidth = Math.max(460, containerWidth - 24);
      const svgHeight = staffHeight;
      const leftPad = 24;
      const rightPad = 14;
      const usableW = svgWidth - leftPad - rightPad;

      // First measure gets extra width for clef + time signature
      const count = visibleMeasures.length;
      const firstExtra = 62;
      const baseMeasureW = (usableW - firstExtra) / count;

      const renderer = new Renderer(container, Renderer.Backends.SVG);
      renderer.resize(svgWidth, svgHeight);
      const context = renderer.getContext();
      context.setFont('Outfit', 10);

      const trebleY = compact ? 14 : 20;
      const bassY = compact ? 98 : 118;
      const waitingSet = new Set(engineState.waitingMidis);
      const geoms: MeasureGeometry[] = [];

      let cursorX = leftPad;

      visibleMeasures.forEach((m, idx) => {
        const isFirst = idx === 0;
        const mWidth = isFirst ? baseMeasureW + firstExtra : baseMeasureW;
        const isActiveMeasure = m.measure === currentMeasure;

        // Subtle warm highlight behind the active measure
        if (isActiveMeasure) {
          context.save();
          context.setFillStyle('rgba(245, 158, 11, 0.10)');
          context.fillRect(cursorX, trebleY + 2, mWidth, bassY - trebleY + 76);
          context.restore();
        }

        const trebleStave = new Stave(cursorX, trebleY, mWidth);
        const bassStave = new Stave(cursorX, bassY, mWidth);

        if (isFirst) {
          trebleStave.addClef('treble');
          bassStave.addClef('bass');
          const sigStr = `${m.beatsPerMeasure}/${m.beatUnit}`;
          trebleStave.addTimeSignature(sigStr);
          bassStave.addTimeSignature(sigStr);
        }

        trebleStave.setMeasure(m.measure);
        trebleStave.setContext(context).draw();
        bassStave.setContext(context).draw();

        if (isFirst) {
          const brace = new StaveConnector(trebleStave, bassStave);
          brace.setType(StaveConnector.type.BRACE);
          brace.setContext(context).draw();

          const leftLine = new StaveConnector(trebleStave, bassStave);
          leftLine.setType(StaveConnector.type.SINGLE_LEFT);
          leftLine.setContext(context).draw();
        }

        const rightLine = new StaveConnector(trebleStave, bassStave);
        rightLine.setType(
          idx === visibleMeasures.length - 1 && m.measure === totalMeasures
            ? StaveConnector.type.BOLD_DOUBLE_RIGHT
            : StaveConnector.type.SINGLE_RIGHT
        );
        rightLine.setContext(context).draw();

        // Filter non-muted playable notes for this measure
        const mNotes = song.notes.filter(
          (n) => n.measure === m.measure && n.hand !== 'muted' && n.hand !== 'backing'
        );
        const rhNotes = mNotes.filter((n) => n.hand === 'RH');
        const lhNotes = mNotes.filter((n) => n.hand === 'LH');

        const trebleTickables = buildStaffTickables(
          rhNotes,
          m,
          'treble',
          engineState.currentTimeSec,
          waitingSet,
          engineState.isWaitingForInput
        );
        const bassTickables = buildStaffTickables(
          lhNotes,
          m,
          'bass',
          engineState.currentTimeSec,
          waitingSet,
          engineState.isWaitingForInput
        );

        const formatWidth = Math.max(
          70,
          cursorX + mWidth - Math.max(trebleStave.getNoteStartX(), bassStave.getNoteStartX()) - 14
        );

        const trebleVoice = new Voice({
          num_beats: m.beatsPerMeasure,
          beat_value: m.beatUnit,
        }).setStrict(false);
        trebleVoice.addTickables(trebleTickables);

        const bassVoice = new Voice({
          num_beats: m.beatsPerMeasure,
          beat_value: m.beatUnit,
        }).setStrict(false);
        bassVoice.addTickables(bassTickables);

        let trebleBeams: Beam[] = [];
        let bassBeams: Beam[] = [];
        try {
          trebleBeams = Beam.generateBeams(trebleTickables, { beam_rests: false });
        } catch {
          trebleBeams = [];
        }
        try {
          bassBeams = Beam.generateBeams(bassTickables, { beam_rests: false });
        } catch {
          bassBeams = [];
        }

        try {
          new Formatter()
            .joinVoices([trebleVoice])
            .joinVoices([bassVoice])
            .format([trebleVoice, bassVoice], formatWidth);
        } catch {
          // Soft fallback: format independently if combined voices have uneven polyphony
          try {
            new Formatter().joinVoices([trebleVoice]).format([trebleVoice], formatWidth);
            new Formatter().joinVoices([bassVoice]).format([bassVoice], formatWidth);
          } catch {
            // Leave default spacing rather than crashing
          }
        }

        trebleVoice.draw(context, trebleStave);
        bassVoice.draw(context, bassStave);
        trebleBeams.forEach((b) => b.setContext(context).draw());
        bassBeams.forEach((b) => b.setContext(context).draw());

        const noteStartX = Math.max(trebleStave.getNoteStartX(), bassStave.getNoteStartX());
        geoms.push({
          measure: m.measure,
          startSec: m.startSec,
          endSec: m.endSec,
          boxLeft: cursorX,
          boxWidth: mWidth,
          noteStartX,
          noteEndX: cursorX + mWidth - 8,
        });

        cursorX += mWidth;
      });

      measureGeomsRef.current = geoms;

      const svg = container.querySelector('svg');
      if (svg) {
        svg.setAttribute('viewBox', `0 0 ${svgWidth} ${svgHeight}`);
        svg.style.width = '100%';
        svg.style.height = 'auto';
        svg.style.display = 'block';
      }
    } catch {
      setRenderFailed(true);
    }
  }, [
    song,
    visibleMeasures,
    containerWidth,
    staffHeight,
    compact,
    currentMeasure,
    totalMeasures,
    highlightStep,
    waitingKey,
    gradedCount,
    engineState.isWaitingForInput,
    engineState.waitingMidis,
    engineState.currentTimeSec,
  ]);

  // Smooth 60fps Playhead Cursor synchronized to AudioContext-anchored songEngine clock
  useEffect(() => {
    let rafId = 0;

    const updatePlayhead = () => {
      const el = playheadRef.current;
      const geoms = measureGeomsRef.current;
      if (el && geoms.length > 0) {
        const now = songEngine.getCurrentTimeSec();
        const activeGeom =
          geoms.find((g) => now >= g.startSec && now <= g.endSec) ??
          (now < geoms[0].startSec ? geoms[0] : geoms[geoms.length - 1]);

        if (activeGeom) {
          const dur = Math.max(0.05, activeGeom.endSec - activeGeom.startSec);
          const ratio = Math.max(0, Math.min(1, (now - activeGeom.startSec) / dur));
          const x = activeGeom.noteStartX + ratio * (activeGeom.noteEndX - activeGeom.noteStartX);
          el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
          el.style.opacity = now >= activeGeom.startSec - 2.2 ? '1' : '0';
        }
      }
      rafId = requestAnimationFrame(updatePlayhead);
    };

    rafId = requestAnimationFrame(updatePlayhead);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleStaffClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeekMeasure || !vexContainerRef.current) return;
    const rect = vexContainerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const target = measureGeomsRef.current.find(
      (g) => clickX >= g.boxLeft && clickX <= g.boxLeft + g.boxWidth
    );
    if (target) {
      onSeekMeasure(target.measure);
    }
  };

  return (
    <div
      ref={wrapperRef}
      data-testid="synced-sheet-music"
      className="relative w-full overflow-hidden rounded-2xl border border-amber-200/20 bg-[#faf5ea] px-3 py-2.5 text-[#1c1712] shadow-xl"
    >
      {/* Parchment Header Strip */}
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-medium text-[#6d6253]">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-[0.14em] text-[#4b4237]">
            Synced Grand Staff
          </span>
          {visibleMeasures.length > 0 && (
            <span className="rounded bg-[#ede4d3] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5b4d3c]">
              Bars {visibleMeasures[0].measure}–
              {visibleMeasures[visibleMeasures.length - 1].measure} of {totalMeasures}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-[10px]">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-600" />
            RH Active
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-600" />
            LH Active
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-700" />
            Hit
          </span>
          <span className="hidden text-[#8c7e6c] sm:inline">Click any bar to jump</span>
        </div>
      </div>

      {/* VexFlow SVG + 60fps Vertical Playhead */}
      {!renderFailed ? (
        <div
          onClick={handleStaffClick}
          className="relative cursor-pointer select-none"
          style={{ minHeight: staffHeight }}
        >
          <div
            ref={vexContainerRef}
            aria-label="Synchronized Grand Staff sheet music"
            className="w-full"
          />
          <div
            ref={playheadRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-2 bottom-2 left-0 w-[2.5px] rounded-full bg-amber-500/90 shadow-[0_0_8px_rgba(245,158,11,0.85)]"
            style={{ willChange: 'transform', opacity: 0 }}
          />
        </div>
      ) : (
        <div className="flex h-36 items-center justify-center rounded-xl border border-[#e3d7c3] bg-[#f4ecdc] text-xs text-[#6d6253]">
          Sheet notation preview unavailable for this measure layout — switch to Falling Notes to
          continue practicing.
        </div>
      )}
    </div>
  );
};
