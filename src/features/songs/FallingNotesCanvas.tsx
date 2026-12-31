import React, { useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../engines/audio/webAudioEngine';
import { midiEngine } from '../../engines/midi/midiEngine';
import { midiNumberToName, type ParsedSong, type SongHand, type SongNote } from '../../engines/song/midiParser';
import { songEngine, type SongEngineState } from '../../engines/song/songEngine';
import { useLiveMidiStore } from '../../store/useLiveMidiStore';

export interface KeyGeom {
  midi: number;
  isBlack: boolean;
  x: number;
  width: number;
  centerX: number;
  label: string;
}

const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);

// Fine-tuned offsets (in white-key-width units) for realistic piano black key placement
const BLACK_KEY_OFFSET: Record<number, number> = {
  1: 0.64,  // C#
  3: 0.72,  // D#
  6: 0.60,  // F#
  8: 0.68,  // G#
  10: 0.74, // A#
};

export function isBlackKey(midi: number): boolean {
  return BLACK_SEMITONES.has(((midi % 12) + 12) % 12);
}

/**
 * Computes pixel-exact key coordinates shared by BOTH the FallingNotesCanvas
 * and the interactive Piano Strip directly beneath it.
 */
export function buildKeyLayout(
  startMidi: number,
  endMidi: number,
  totalWidth: number
): { keys: KeyGeom[]; keyMap: Map<number, KeyGeom>; whiteKeyWidth: number } {
  const safeWidth = Math.max(100, totalWidth);
  let whiteCount = 0;
  for (let m = startMidi; m <= endMidi; m++) {
    if (!isBlackKey(m)) whiteCount++;
  }
  const whiteKeyWidth = safeWidth / Math.max(1, whiteCount);
  const blackKeyWidth = whiteKeyWidth * 0.62;

  const keys: KeyGeom[] = [];
  const keyMap = new Map<number, KeyGeom>();

  let whiteIndex = 0;
  for (let m = startMidi; m <= endMidi; m++) {
    const black = isBlackKey(m);
    if (!black) {
      const x = whiteIndex * whiteKeyWidth;
      const geom: KeyGeom = {
        midi: m,
        isBlack: false,
        x,
        width: whiteKeyWidth,
        centerX: x + whiteKeyWidth / 2,
        label: midiNumberToName(m),
      };
      keys.push(geom);
      keyMap.set(m, geom);
      whiteIndex++;
    } else {
      const semi = ((m % 12) + 12) % 12;
      const offsetRatio = BLACK_KEY_OFFSET[semi] ?? 0.68;
      // Anchor relative to the preceding white key
      const prevWhiteX = Math.max(0, whiteIndex - 1) * whiteKeyWidth;
      const x = Math.max(
        0,
        Math.min(safeWidth - blackKeyWidth, prevWhiteX + whiteKeyWidth * offsetRatio - blackKeyWidth / 2)
      );
      const geom: KeyGeom = {
        midi: m,
        isBlack: true,
        x,
        width: blackKeyWidth,
        centerX: x + blackKeyWidth / 2,
        label: midiNumberToName(m),
      };
      keys.push(geom);
      keyMap.set(m, geom);
    }
  }

  return { keys, keyMap, whiteKeyWidth };
}

interface FallingNotesCanvasProps {
  song: ParsedSong | null;
  engineState: SongEngineState;
  startMidi: number;
  endMidi: number;
  lookaheadSec?: number;
  compact?: boolean;
  hideCanvas?: boolean;
}

function getHandColors(hand: SongHand, isBlack: boolean): {
  fill: string;
  topFill: string;
  border: string;
  glow: string;
} {
  if (hand === 'RH') {
    return isBlack
      ? {
          fill: '#0284c7',
          topFill: '#38bdf8',
          border: '#7dd3fc',
          glow: 'rgba(56, 189, 248, 0.55)',
        }
      : {
          fill: '#0ea5e9',
          topFill: '#7dd3fc',
          border: '#bae6fd',
          glow: 'rgba(56, 189, 248, 0.65)',
        };
  }
  if (hand === 'LH') {
    return isBlack
      ? {
          fill: '#d97706',
          topFill: '#fbbf24',
          border: '#fde68a',
          glow: 'rgba(245, 158, 11, 0.55)',
        }
      : {
          fill: '#f59e0b',
          topFill: '#fcd34d',
          border: '#fef3c7',
          glow: 'rgba(245, 158, 11, 0.65)',
        };
  }
  return {
    fill: 'rgba(120, 113, 108, 0.48)',
    topFill: 'rgba(168, 162, 158, 0.6)',
    border: 'rgba(214, 211, 209, 0.35)',
    glow: 'rgba(168, 162, 158, 0.25)',
  };
}

function getRatingColor(rating: string): string {
  switch (rating) {
    case 'perfect':
      return '#34d399';
    case 'great':
      return '#38bdf8';
    case 'good':
      return '#c084fc';
    case 'miss':
      return '#f87171';
    case 'wrong':
      return '#fb7185';
    default:
      return '#e7e5e4';
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const FallingNotesCanvas: React.FC<FallingNotesCanvasProps> = ({
  song,
  engineState,
  startMidi,
  endMidi,
  lookaheadSec = 3.2,
  compact = false,
  hideCanvas = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 960, height: 340 });

  // Multi-touch pointer map (pointerId -> midi) for mobile & desktop glissando
  const activePointersRef = useRef<Map<number, number>>(new Map());

  // Live MIDI sounding notes for interactive keyboard highlight
  const soundingNotes = useLiveMidiStore((s) => s.soundingNotes);

  // ResizeObserver for crisp DPR scaling and pixel-perfect alignment
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const nextHeight = compact
          ? Math.max(185, Math.min(240, Math.round(rect.width * 0.22)))
          : Math.max(260, Math.min(400, Math.round(rect.width * 0.34)));
        setSize({
          width: Math.round(rect.width),
          height: nextHeight,
        });
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact]);

  const layout = useMemo(
    () => buildKeyLayout(startMidi, endMidi, size.width),
    [startMidi, endMidi, size.width]
  );

  // Keep latest props in refs so the 60fps canvas loop doesn't restart on every state tick
  const stateRef = useRef({ song, engineState, layout, lookaheadSec, size });
  stateRef.current = { song, engineState, layout, lookaheadSec, size };

  // Compute upcoming/waiting target highlights for the Piano Strip
  const targetKeyHands = useMemo(() => {
    const map = new Map<number, { hand: SongHand; urgent: boolean }>();
    if (!song) return map;

    const waitingSet = new Set(engineState.waitingMidis);
    if (waitingSet.size > 0) {
      for (const midi of waitingSet) {
        const note = song.notes.find(
          (n) => n.midi === midi && Math.abs(n.startSec - engineState.currentTimeSec) < 0.2
        );
        map.set(midi, { hand: note?.hand ?? 'RH', urgent: true });
      }
      return map;
    }

    const now = engineState.currentTimeSec;
    const previewWindow = 0.35 * engineState.tempoScale;
    for (const n of song.notes) {
      if (n.startSec > now + previewWindow) break;
      if (n.endSec < now - 0.05) continue;
      if (n.hand === 'muted') continue;
      if (!songEngine.isTargetNote(n) && !engineState.demoListen) continue;
      if (n.startSec <= now + previewWindow) {
        const isNow = n.startSec <= now + 0.06 && n.endSec >= now;
        const existing = map.get(n.midi);
        if (!existing || isNow) {
          map.set(n.midi, { hand: n.hand, urgent: isNow });
        }
      }
    }
    return map;
  }, [
    song,
    engineState.currentTimeSec,
    engineState.waitingMidis,
    engineState.tempoScale,
    engineState.demoListen,
  ]);

  // 60-120fps Retina Canvas render loop
  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const {
          song: currentSong,
          engineState: eng,
          layout: keyLayout,
          lookaheadSec: windowSec,
          size: dims,
        } = stateRef.current;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const pixelW = Math.round(dims.width * dpr);
        const pixelH = Math.round(dims.height * dpr);
        if (canvas.width !== pixelW || canvas.height !== pixelH) {
          canvas.width = pixelW;
          canvas.height = pixelH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const W = dims.width;
          const H = dims.height;
          const strikeY = H - 10;
          const songNow = songEngine.getCurrentTimeSec();
          const effectiveLookahead = windowSec * eng.tempoScale;
          const pxPerSongSec = strikeY / Math.max(0.5, effectiveLookahead);

          // 1. Background warm obsidian gradient
          const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
          bgGrad.addColorStop(0, '#0a0908');
          bgGrad.addColorStop(0.75, '#12100d');
          bgGrad.addColorStop(1, '#1b1712');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, W, H);

          // 2. Vertical key lanes (darkened black-key columns & octave C markers)
          for (const k of keyLayout.keys) {
            if (k.isBlack) {
              ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
              ctx.fillRect(k.x, 0, k.width, strikeY);
            } else if (k.midi % 12 === 0) {
              // C octave boundary line
              ctx.strokeStyle = 'rgba(255, 245, 230, 0.10)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(Math.round(k.x) + 0.5, 0);
              ctx.lineTo(Math.round(k.x) + 0.5, strikeY);
              ctx.stroke();
            } else if (k.midi % 12 === 5) {
              // F soft divider
              ctx.strokeStyle = 'rgba(255, 245, 230, 0.04)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(Math.round(k.x) + 0.5, 0);
              ctx.lineTo(Math.round(k.x) + 0.5, strikeY);
              ctx.stroke();
            }
          }

          // 3. Live held-key vertical light beams
          const liveNotes = useLiveMidiStore.getState().soundingNotes;
          for (const [midi, info] of liveNotes.entries()) {
            const geom = keyLayout.keyMap.get(midi);
            if (!geom) continue;
            const beamGrad = ctx.createLinearGradient(0, strikeY - 120, 0, strikeY);
            beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
            beamGrad.addColorStop(
              1,
              `rgba(56, 189, 248, ${Math.min(0.32, 0.12 + info.velocity * 0.2)})`
            );
            ctx.fillStyle = beamGrad;
            ctx.fillRect(geom.x, strikeY - 120, geom.width, 120);
          }

          if (currentSong) {
            // 4. A-B Loop Highlight Band
            if (eng.loopEnabled && currentSong.measures.length > 0) {
              const startM = currentSong.measures.find((m) => m.measure === eng.loopStartMeasure);
              const endM = currentSong.measures.find((m) => m.measure === eng.loopEndMeasure);
              if (startM && endM) {
                const yBottom = strikeY - (startM.startSec - songNow) * pxPerSongSec;
                const yTop = strikeY - (endM.endSec - songNow) * pxPerSongSec;
                const clampedTop = Math.max(0, yTop);
                const clampedBottom = Math.min(strikeY, yBottom);
                if (clampedBottom > clampedTop) {
                  ctx.fillStyle = 'rgba(245, 158, 11, 0.06)';
                  ctx.fillRect(0, clampedTop, W, clampedBottom - clampedTop);
                }
              }
            }

            // 5. Scrolling Beat & Measure Gridlines
            for (const beat of currentSong.beats) {
              const dt = beat.timeSec - songNow;
              if (dt < -0.2) continue;
              if (dt > effectiveLookahead + 0.2) break;
              const y = strikeY - dt * pxPerSongSec;
              if (y < -4 || y > strikeY) continue;

              ctx.strokeStyle = beat.isDownbeat
                ? 'rgba(245, 215, 165, 0.22)'
                : 'rgba(255, 248, 235, 0.06)';
              ctx.lineWidth = beat.isDownbeat ? 1.25 : 1;
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(W, y);
              ctx.stroke();

              if (beat.isDownbeat) {
                ctx.fillStyle = 'rgba(245, 215, 165, 0.55)';
                ctx.font = '600 10px "JetBrains Mono", monospace';
                ctx.fillText(`M${beat.measure}`, 8, y - 4);
              }
            }

            // 6. Falling Note Bars (backing first, then white-key notes, then black-key notes for clean z-order)
            const waitingSet = new Set(eng.waitingMidis);
            const visibleNotes: SongNote[] = [];
            for (const note of currentSong.notes) {
              if (note.startSec > songNow + effectiveLookahead + 0.15) break;
              if (note.endSec < songNow - 0.35) continue;
              if (note.hand === 'muted') continue;
              visibleNotes.push(note);
            }

            const renderPass = (predicate: (isTarget: boolean, isBlack: boolean) => boolean) => {
              for (const note of visibleNotes) {
                const geom = keyLayout.keyMap.get(note.midi);
                if (!geom) continue;
                const isTarget = songEngine.isTargetNote(note);
                if (!predicate(isTarget, geom.isBlack)) continue;

                const yBottom = strikeY - (note.startSec - songNow) * pxPerSongSec;
                const yTop = strikeY - (note.endSec - songNow) * pxPerSongSec;
                const barH = Math.max(8, yBottom - yTop);
                const pad = geom.isBlack ? 1 : 1.5;
                const x = geom.x + pad;
                const w = Math.max(4, geom.width - pad * 2);

                const gradeState = isTarget ? songEngine.getNoteGradeState(note.id) : 'pending';
                const isWaitHighlight =
                  eng.isWaitingForInput &&
                  waitingSet.has(note.midi) &&
                  Math.abs(note.startSec - songNow) < 0.08 &&
                  gradeState === 'pending';

                const palette = getHandColors(
                  isTarget || eng.demoListen ? note.hand : 'backing',
                  geom.isBlack
                );

                ctx.save();
                if (!isTarget && !eng.demoListen) {
                  ctx.globalAlpha = 0.38;
                } else if (gradeState === 'miss') {
                  ctx.globalAlpha = 0.35;
                }

                // Glow for Wait Mode targets or hit notes
                if (isWaitHighlight) {
                  const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 130);
                  ctx.shadowColor = note.hand === 'LH' ? '#fbbf24' : '#38bdf8';
                  ctx.shadowBlur = 14 + pulse * 10;
                } else if (
                  gradeState === 'perfect' ||
                  gradeState === 'great' ||
                  gradeState === 'good'
                ) {
                  ctx.shadowColor = getRatingColor(gradeState);
                  ctx.shadowBlur = 12;
                }

                // Vertical gradient along the note bar
                const barGrad = ctx.createLinearGradient(x, yTop, x, yBottom);
                if (gradeState === 'miss') {
                  barGrad.addColorStop(0, '#7f1d1d');
                  barGrad.addColorStop(1, '#ef4444');
                } else if (gradeState === 'perfect') {
                  barGrad.addColorStop(0, '#10b981');
                  barGrad.addColorStop(1, '#6ee7b7');
                } else if (gradeState === 'great') {
                  barGrad.addColorStop(0, '#0284c7');
                  barGrad.addColorStop(1, '#7dd3fc');
                } else if (gradeState === 'good') {
                  barGrad.addColorStop(0, '#9333ea');
                  barGrad.addColorStop(1, '#d8b4fe');
                } else {
                  barGrad.addColorStop(0, palette.fill);
                  barGrad.addColorStop(1, palette.topFill);
                }

                drawRoundedRect(ctx, x, yTop, w, barH, Math.min(5, w / 3));
                ctx.fillStyle = barGrad;
                ctx.fill();

                // Crisp rim highlight
                ctx.lineWidth = isWaitHighlight ? 2 : 1;
                ctx.strokeStyle = isWaitHighlight
                  ? '#ffffff'
                  : gradeState === 'good'
                    ? '#e9d5ff'
                    : palette.border;
                ctx.stroke();

                // Note name label inside bar when tall & wide enough
                if (barH >= 20 && w >= 18) {
                  ctx.shadowBlur = 0;
                  ctx.fillStyle = gradeState === 'miss' ? '#fecaca' : '#09090b';
                  ctx.font = `700 ${w >= 26 ? 10 : 8}px "JetBrains Mono", monospace`;
                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'bottom';
                  ctx.fillText(note.name, x + w / 2, yBottom - 3);
                }
                ctx.restore();
              }
            };

            // Layer order: backing -> white-key targets -> black-key targets
            renderPass((isTarget) => !isTarget && !eng.demoListen);
            renderPass((isTarget, isBlack) => (isTarget || eng.demoListen) && !isBlack);
            renderPass((isTarget, isBlack) => (isTarget || eng.demoListen) && isBlack);
          }

          // 7. Strike Line at the bottom of the highway
          const lineGrad = ctx.createLinearGradient(0, strikeY - 2, 0, strikeY + 4);
          lineGrad.addColorStop(0, 'rgba(245, 195, 115, 0.05)');
          lineGrad.addColorStop(0.5, 'rgba(245, 195, 115, 0.85)');
          lineGrad.addColorStop(1, 'rgba(245, 195, 115, 0.25)');
          ctx.fillStyle = lineGrad;
          ctx.fillRect(0, strikeY - 2, W, 4);

          // 8. Hit Flashes & Floating Timing Badges at Strike Line
          const flashes = songEngine.getRecentFlashes();
          const nowPerf = performance.now();
          for (const f of flashes) {
            const age = nowPerf - f.createdAtMs;
            const progress = Math.min(1, age / 650);
            const alpha = Math.max(0, 1 - progress * progress);
            const geom = keyLayout.keyMap.get(f.midi);
            if (!geom) continue;

            const color = getRatingColor(f.rating);
            ctx.save();
            ctx.globalAlpha = alpha;

            // Expanding ring flash on strike line
            const radius = 8 + progress * 28;
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.5 * (1 - progress * 0.6);
            ctx.beginPath();
            ctx.arc(geom.centerX, strikeY, radius, Math.PI, Math.PI * 2);
            ctx.stroke();

            // Key impact glow
            ctx.fillStyle = color;
            ctx.globalAlpha = alpha * 0.55;
            ctx.fillRect(geom.x, strikeY - 6, geom.width, 8);

            // Floating mini rating text
            ctx.globalAlpha = alpha;
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = color;
            const label =
              f.rating === 'wrong'
                ? '✕'
                : f.rating === 'miss'
                  ? 'MISS'
                  : f.rating.toUpperCase();
            ctx.fillText(label, geom.centerX, strikeY - 14 - progress * 26);
            ctx.restore();
          }

          // 9. Lead-in Countdown Overlay (when songNow < 0 during active play)
          if (eng.status === 'playing' && songNow < -0.05) {
            const countNum = Math.ceil(Math.abs(songNow));
            ctx.save();
            ctx.fillStyle = 'rgba(12, 10, 8, 0.55)';
            drawRoundedRect(ctx, W / 2 - 74, 16, 148, 34, 17);
            ctx.fill();
            ctx.strokeStyle = 'rgba(245, 195, 115, 0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#fde68a';
            ctx.font = '600 13px "Outfit", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`Get Ready · ${countNum}`, W / 2, 33);
            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Multi-touch pointer handlers for interactive Piano Strip
  const releasePointer = (pointerId: number) => {
    const prevMidi = activePointersRef.current.get(pointerId);
    if (prevMidi === undefined) return;
    activePointersRef.current.delete(pointerId);
    const stillHeld = Array.from(activePointersRef.current.values()).includes(prevMidi);
    if (!stillHeld) {
      midiEngine.triggerVirtualNoteOff(prevMidi);
    }
  };

  const handleKeyPointerDown = (midi: number, e: React.PointerEvent) => {
    e.preventDefault();
    void audioEngine.init();
    const existing = activePointersRef.current.get(e.pointerId);
    if (existing !== undefined && existing !== midi) {
      releasePointer(e.pointerId);
    }
    activePointersRef.current.set(e.pointerId, midi);
    midiEngine.triggerVirtualNoteOn(midi, 0.85);
  };

  const handleKeyPointerEnter = (midi: number, e: React.PointerEvent) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    const prevMidi = activePointersRef.current.get(e.pointerId);
    if (prevMidi === midi) return;
    releasePointer(e.pointerId);
    activePointersRef.current.set(e.pointerId, midi);
    midiEngine.triggerVirtualNoteOn(midi, 0.85);
  };

  useEffect(() => {
    const onGlobalUp = (e: PointerEvent) => releasePointer(e.pointerId);
    const onBlur = () => {
      const held = new Set(activePointersRef.current.values());
      activePointersRef.current.clear();
      held.forEach((m) => midiEngine.triggerVirtualNoteOff(m));
    };
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const whiteKeys = useMemo(() => layout.keys.filter((k) => !k.isBlack), [layout.keys]);
  const blackKeys = useMemo(() => layout.keys.filter((k) => k.isBlack), [layout.keys]);

  return (
    <div
      ref={containerRef}
      className="relative w-full select-none overflow-hidden rounded-2xl border border-amber-200/15 bg-[#0c0a08] shadow-2xl"
    >
      {/* Wait Mode Callout Pill */}
      {!hideCanvas && engineState.isWaitingForInput && engineState.waitingMidis.length > 0 && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-sky-400/50 bg-[#0c0a08]/90 px-4 py-1.5 text-xs font-medium text-sky-200 shadow-lg backdrop-blur">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
            <span>WAIT MODE · Play</span>
            <span className="font-mono font-semibold text-white">
              {engineState.waitingMidis.map((m) => midiNumberToName(m)).join(' + ')}
            </span>
          </div>
        </div>
      )}

      {/* Hand Color Legend */}
      {!hideCanvas && (
        <div className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-3 rounded-full border border-white/10 bg-[#0c0a08]/80 px-3 py-1 text-[11px] text-stone-300 backdrop-blur">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]" />
            RH
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.8)]" />
            LH
          </span>
        </div>
      )}

      {/* Retina 2D Falling Notes Canvas */}
      {!hideCanvas && (
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height }}
          className="block w-full"
        />
      )}

      {/* Pixel-for-Pixel Aligned Interactive Piano Strip */}
      <div
        className="relative w-full touch-none border-t border-amber-300/25 bg-[#12100e]"
        style={{ height: 108, width: size.width }}
        onPointerLeave={(e) => releasePointer(e.pointerId)}
      >
        {/* White Keys */}
        {whiteKeys.map((k) => {
          const isPressed = soundingNotes.has(k.midi);
          const target = targetKeyHands.get(k.midi);
          const isC = k.midi % 12 === 0;

          let bgClass = 'bg-gradient-to-b from-[#faf7f2] to-[#e7e1d6] hover:from-white hover:to-[#f0ebe2]';
          if (isPressed) {
            bgClass = 'bg-gradient-to-b from-sky-300 to-sky-400';
          } else if (target?.urgent) {
            bgClass =
              target.hand === 'LH'
                ? 'bg-gradient-to-b from-amber-200 to-amber-400'
                : 'bg-gradient-to-b from-sky-200 to-sky-400';
          }

          return (
            <button
              key={k.midi}
              type="button"
              aria-label={`Piano key ${k.label}`}
              data-midi={k.midi}
              onPointerDown={(e) => handleKeyPointerDown(k.midi, e)}
              onPointerEnter={(e) => handleKeyPointerEnter(k.midi, e)}
              style={{
                left: k.x,
                width: k.width,
                height: 106,
                WebkitTapHighlightColor: 'transparent',
              }}
              className={`absolute top-0 flex flex-col items-center justify-end rounded-b-[5px] border-r border-b border-stone-400/70 pb-1.5 transition-colors duration-75 ${bgClass}`}
            >
              {/* Upcoming target indicator dot */}
              {target && !isPressed && (
                <span
                  className={`mb-1 h-2 w-2 rounded-full ${
                    target.hand === 'LH' ? 'bg-amber-500' : 'bg-sky-500'
                  } ${target.urgent ? 'animate-ping' : 'opacity-80'}`}
                />
              )}
              {isC && (
                <span className="font-mono text-[9px] font-semibold text-stone-500">
                  {k.label}
                </span>
              )}
            </button>
          );
        })}

        {/* Black Keys */}
        {blackKeys.map((k) => {
          const isPressed = soundingNotes.has(k.midi);
          const target = targetKeyHands.get(k.midi);

          let bgClass =
            'bg-gradient-to-b from-[#2b2622] via-[#1c1917] to-[#0f0d0b] border-[#3d3732]';
          if (isPressed) {
            bgClass = 'bg-gradient-to-b from-sky-400 to-sky-600 border-sky-200';
          } else if (target?.urgent) {
            bgClass =
              target.hand === 'LH'
                ? 'bg-gradient-to-b from-amber-400 to-amber-600 border-amber-200'
                : 'bg-gradient-to-b from-sky-400 to-sky-600 border-sky-200';
          }

          return (
            <button
              key={k.midi}
              type="button"
              aria-label={`Piano key ${k.label}`}
              data-midi={k.midi}
              onPointerDown={(e) => handleKeyPointerDown(k.midi, e)}
              onPointerEnter={(e) => handleKeyPointerEnter(k.midi, e)}
              style={{
                left: k.x,
                width: k.width,
                height: 66,
                WebkitTapHighlightColor: 'transparent',
              }}
              className={`absolute top-0 z-10 flex flex-col items-center justify-end rounded-b-[4px] border pb-1.5 shadow-md transition-colors duration-75 ${bgClass}`}
            >
              {target && !isPressed && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    target.hand === 'LH' ? 'bg-amber-300' : 'bg-sky-300'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
