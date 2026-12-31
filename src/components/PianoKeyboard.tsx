import { useEffect, useMemo, useRef, useState } from "react";
import { Note } from "@tonaljs/tonal";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLiveMidiStore, type ActiveNoteInfo } from "../store/useLiveMidiStore";
import { useAppStore } from "../store/useAppStore";
import { midiEngine } from "../engines/midi/midiEngine";
import { audioEngine } from "../engines/audio/webAudioEngine";
import {
  TONE_ROLE_HEX,
  type ChordToneRole,
  type ToneRoleInfo,
} from "../engines/theory/chordToneRoles";

const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);

// Fine horizontal offsets of black keys relative to their left white key right-edge
const BLACK_KEY_SHIFT: Record<number, number> = {
  1: -0.06, // C#
  3: 0.06, // D#
  6: -0.07, // F#
  8: 0.0, // G#
  10: 0.07, // A#
};

const QWERTY_OFFSET_LABELS: Record<number, string> = {
  0: "Z",
  1: "S",
  2: "X",
  3: "D",
  4: "C",
  5: "V",
  6: "G",
  7: "B",
  8: "H",
  9: "N",
  10: "J",
  11: "M",
  12: "Q",
  13: "2",
  14: "W",
  15: "3",
  16: "E",
  17: "R",
  18: "5",
  19: "T",
  20: "6",
  21: "Y",
  22: "7",
  23: "U",
  24: "I",
  25: "9",
  26: "O",
  27: "0",
  28: "P",
};

export interface PianoKeyboardProps {
  startMidi?: number;
  endMidi?: number;
  activeMidis?: number[];
  soundingNotes?: Map<number, ActiveNoteInfo>;
  toneRoles?: Map<number, ToneRoleInfo>;
  roleByPitchClass?: Map<number, ChordToneRole>;
  targetNotes?: number[] | Set<number>;
  targetPitchClasses?: number[] | Set<number>;
  handColors?: Map<number, "RH" | "LH" | "backing" | string>;
  showNoteLabels?: boolean;
  showQwertyHints?: boolean;
  qwertyBaseOctave?: number;
  interactive?: boolean;
  compact?: boolean;
  disableMidiTrigger?: boolean;
  disableMobileAutoWindow?: boolean;
  onNoteDown?: (midi: number) => void;
  onNoteUp?: (midi: number) => void;
  className?: string;
}

interface KeyDescriptor {
  midi: number;
  name: string;
  pitchClass: number;
  isBlack: boolean;
  whiteIndex: number; // for white keys: index; for black keys: preceding white key index
}

function resolveHandColor(value: string | undefined): string | null {
  if (!value) return null;
  if (value === "RH") return "#38bdf8"; // sky blue
  if (value === "LH") return "#f59e0b"; // warm amber
  if (value === "backing") return "#a8a29e"; // stone
  return value;
}

function countWhiteKeys(startMidi: number, endMidi: number): number {
  let count = 0;
  for (let m = startMidi; m <= endMidi; m++) {
    if (!BLACK_SEMITONES.has(((m % 12) + 12) % 12)) count++;
  }
  return Math.max(1, count);
}

// Minimum white-key width before mobile octave-windowing activates on narrow screens
const MIN_COMFORTABLE_WHITE_KEY_PX = 22;

export function PianoKeyboard({
  startMidi: startProp,
  endMidi: endProp,
  activeMidis: activeProp,
  soundingNotes: soundingProp,
  toneRoles,
  roleByPitchClass,
  targetNotes,
  targetPitchClasses,
  handColors,
  showNoteLabels = true,
  showQwertyHints = false,
  qwertyBaseOctave = 3,
  interactive = true,
  compact = false,
  disableMidiTrigger = false,
  disableMobileAutoWindow = false,
  onNoteDown,
  onNoteUp,
  className = "",
}: PianoKeyboardProps) {
  const storeRange = useAppStore((s) => s.keyboardRange);
  const storeActiveMidis = useLiveMidiStore((s) => s.activeMidiNumbers);
  const storeSoundingNotes = useLiveMidiStore((s) => s.soundingNotes);

  const requestedStart = startProp ?? storeRange.startMidi;
  const requestedEnd = endProp ?? storeRange.endMidi;
  const activeMidis = activeProp ?? storeActiveMidis;
  const soundingNotes = soundingProp ?? storeSoundingNotes;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1024
  );
  const [mobileWindowStart, setMobileWindowStart] = useState<number>(() =>
    Math.max(requestedStart, Math.min(48, requestedEnd - 24))
  );
  const [mobileWindowSpan, setMobileWindowSpan] = useState<12 | 24>(24);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setContainerWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const requestedWhiteCount = useMemo(
    () => countWhiteKeys(requestedStart, requestedEnd),
    [requestedStart, requestedEnd]
  );

  // Only activate compact 1/2-octave mobile windowing when keys would become uncomfortably skinny
  // (e.g. Quizzer/Fluency's fixed 49-key board on phones) and caller hasn't opted out.
  const needsMobileWindow =
    !disableMobileAutoWindow &&
    containerWidth < 640 &&
    requestedEnd - requestedStart > 24 &&
    containerWidth / requestedWhiteCount < MIN_COMFORTABLE_WHITE_KEY_PX;

  const targetNoteArray = useMemo(() => {
    if (!targetNotes) return [];
    return targetNotes instanceof Set ? Array.from(targetNotes) : targetNotes;
  }, [targetNotes]);

  const targetNoteKey = useMemo(
    () => [...targetNoteArray].sort((a, b) => a - b).join(","),
    [targetNoteArray]
  );

  // Auto-center the mobile window around targetNotes (e.g. Quizzer/Sight-Reading)
  useEffect(() => {
    if (!needsMobileWindow) return;
    const maxStart = Math.max(requestedStart, requestedEnd - mobileWindowSpan);
    if (targetNoteArray.length > 0) {
      const minT = Math.min(...targetNoteArray);
      const maxT = Math.max(...targetNoteArray);
      const mid = (minT + maxT) / 2;
      const idealStart = Math.floor((mid - mobileWindowSpan / 2) / 12) * 12;
      const clampedStart = Math.max(requestedStart, Math.min(maxStart, idealStart));
      setMobileWindowStart(clampedStart);
    } else {
      setMobileWindowStart((prev) =>
        Math.max(requestedStart, Math.min(maxStart, prev))
      );
    }
  }, [needsMobileWindow, mobileWindowSpan, targetNoteKey, requestedStart, requestedEnd, targetNoteArray]);

  const startMidi = needsMobileWindow ? mobileWindowStart : requestedStart;
  const endMidi = needsMobileWindow
    ? Math.min(requestedEnd, mobileWindowStart + mobileWindowSpan)
    : requestedEnd;

  const activeSet = useMemo(() => new Set(activeMidis), [activeMidis]);

  const targetNoteSet = useMemo(() => {
    if (!targetNotes) return null;
    return targetNotes instanceof Set ? targetNotes : new Set(targetNotes);
  }, [targetNotes]);

  const targetPcSet = useMemo(() => {
    if (!targetPitchClasses) return null;
    return targetPitchClasses instanceof Set
      ? targetPitchClasses
      : new Set(targetPitchClasses);
  }, [targetPitchClasses]);

  const { whiteKeys, blackKeys } = useMemo(() => {
    const whites: KeyDescriptor[] = [];
    const blacks: KeyDescriptor[] = [];
    let whiteIdx = 0;

    for (let midi = startMidi; midi <= endMidi; midi++) {
      const pc = ((midi % 12) + 12) % 12;
      const isBlack = BLACK_SEMITONES.has(pc);
      const name = Note.fromMidiSharps(midi) || `${midi}`;

      if (!isBlack) {
        whites.push({ midi, name, pitchClass: pc, isBlack: false, whiteIndex: whiteIdx });
        whiteIdx++;
      } else {
        blacks.push({
          midi,
          name,
          pitchClass: pc,
          isBlack: true,
          whiteIndex: Math.max(0, whiteIdx - 1),
        });
      }
    }

    return { whiteKeys: whites, blackKeys: blacks };
  }, [startMidi, endMidi]);

  // Multi-touch pointer map (pointerId -> midi) so mobile/tablet players can play real chords!
  const activePointersRef = useRef<Map<number, number>>(new Map());

  const pressKey = (midi: number) => {
    if (!interactive) return;
    void audioEngine.init();
    if (!disableMidiTrigger) {
      midiEngine.triggerVirtualNoteOn(midi, 0.85);
    }
    onNoteDown?.(midi);
  };

  const releaseKey = (midi: number) => {
    if (!interactive) return;
    if (!disableMidiTrigger) {
      midiEngine.triggerVirtualNoteOff(midi);
    }
    onNoteUp?.(midi);
  };

  const releasePointer = (pointerId: number) => {
    const prevMidi = activePointersRef.current.get(pointerId);
    if (prevMidi === undefined) return;
    activePointersRef.current.delete(pointerId);
    // Only release the note if no other finger is still holding the same key
    const stillHeldByAnotherPointer = Array.from(activePointersRef.current.values()).includes(
      prevMidi
    );
    if (!stillHeldByAnotherPointer) {
      releaseKey(prevMidi);
    }
  };

  useEffect(() => {
    const handleGlobalPointerUp = (e: PointerEvent) => {
      releasePointer(e.pointerId);
    };
    const handleWindowBlur = () => {
      const held = new Set(activePointersRef.current.values());
      activePointersRef.current.clear();
      held.forEach((m) => releaseKey(m));
    };

    window.addEventListener("pointerup", handleGlobalPointerUp);
    window.addEventListener("pointercancel", handleGlobalPointerUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("pointerup", handleGlobalPointerUp);
      window.removeEventListener("pointercancel", handleGlobalPointerUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  });

  const handleKeyPointerDown = (midi: number, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const existing = activePointersRef.current.get(e.pointerId);
    if (existing !== undefined && existing !== midi) {
      releasePointer(e.pointerId);
    }
    activePointersRef.current.set(e.pointerId, midi);
    pressKey(midi);
  };

  const handleKeyPointerEnter = (midi: number, e: React.PointerEvent) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    const prevMidi = activePointersRef.current.get(e.pointerId);
    if (prevMidi === midi) return;
    releasePointer(e.pointerId);
    activePointersRef.current.set(e.pointerId, midi);
    pressKey(midi);
  };

  const handleKeyPointerUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    releasePointer(e.pointerId);
  };

  const whiteCount = Math.max(1, whiteKeys.length);
  const whiteWidthPct = 100 / whiteCount;
  const blackWidthPct = whiteWidthPct * 0.62;
  const qwertyBaseMidi = (qwertyBaseOctave + 1) * 12;

  const getKeyVisual = (key: KeyDescriptor) => {
    const isActive = activeSet.has(key.midi);
    const noteInfo = soundingNotes.get(key.midi);
    const isSustained = noteInfo?.sustained ?? false;
    const velocity = noteInfo?.velocity ?? 0.8;

    const exactRoleInfo = toneRoles?.get(key.midi);
    const fallbackRole = roleByPitchClass?.get(key.pitchClass);
    const role: ChordToneRole | null = exactRoleInfo?.role ?? fallbackRole ?? null;
    const roleHex = role ? TONE_ROLE_HEX[role] : null;
    const handHex = resolveHandColor(handColors?.get(key.midi));

    const isTarget =
      (targetNoteSet?.has(key.midi) ?? false) ||
      (targetPcSet?.has(key.pitchClass) ?? false);

    const activeAccent = handHex ?? roleHex ?? "#d4b483";
    const qwertyChar = showQwertyHints
      ? QWERTY_OFFSET_LABELS[key.midi - qwertyBaseMidi]
      : undefined;

    return {
      isActive,
      isSustained,
      velocity,
      exactRoleInfo,
      roleHex,
      handHex,
      isTarget,
      activeAccent,
      qwertyChar,
    };
  };

  const heightClass = compact
    ? "h-32 sm:h-36"
    : "h-44 sm:h-52 md:h-56";

  const canShiftDown = mobileWindowStart > requestedStart;
  const canShiftUp = mobileWindowStart + mobileWindowSpan < requestedEnd;
  const startLabel = Note.fromMidiSharps(startMidi) || `${startMidi}`;
  const endLabel = Note.fromMidiSharps(endMidi) || `${endMidi}`;

  return (
    <div
      ref={containerRef}
      className={`relative w-full select-none overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[#110e0b] p-2 pt-3 shadow-[inset_0_6px_14px_rgba(0,0,0,0.65),0_16px_32px_rgba(0,0,0,0.4)] ${className}`}
    >
      {/* Mobile-only 1/2-Octave Window Stepper (never appears on desktop) */}
      {needsMobileWindow && (
        <div className="mb-2 flex items-center justify-between gap-2 px-1 text-[11px] text-[var(--ivory-muted)]">
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-white/5 p-0.5">
            <button
              type="button"
              onClick={() => setMobileWindowSpan(12)}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                mobileWindowSpan === 12
                  ? "bg-[var(--brass)]/25 text-[var(--ember)]"
                  : "text-[var(--ivory-muted)]"
              }`}
            >
              1 Oct
            </button>
            <button
              type="button"
              onClick={() => setMobileWindowSpan(24)}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                mobileWindowSpan === 24
                  ? "bg-[var(--brass)]/25 text-[var(--ember)]"
                  : "text-[var(--ivory-muted)]"
              }`}
            >
              2 Oct
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canShiftDown}
              onClick={() =>
                setMobileWindowStart((s) => Math.max(requestedStart, s - 12))
              }
              aria-label="Shift visible keyboard down one octave"
              className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--line-strong)] bg-white/5 px-2 py-1 font-semibold text-[var(--ivory)] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Oct
            </button>
            <span className="font-mono-tech px-1 font-semibold text-[var(--brass)]">
              {startLabel}–{endLabel}
            </span>
            <button
              type="button"
              disabled={!canShiftUp}
              onClick={() =>
                setMobileWindowStart((s) =>
                  Math.min(requestedEnd - mobileWindowSpan, s + 12)
                )
              }
              aria-label="Shift visible keyboard up one octave"
              className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--line-strong)] bg-white/5 px-2 py-1 font-semibold text-[var(--ivory)] disabled:opacity-35"
            >
              Oct
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Red felt strip above piano keys */}
      <div className="pointer-events-none relative mb-0 h-1.5 w-full rounded-t-sm bg-gradient-to-b from-[#6e1e23] to-[#3b0e11] shadow-inner" />

      <div className={`relative w-full touch-none ${heightClass}`}>
        {/* White Keys Layer */}
        <div className="flex h-full w-full">
          {whiteKeys.map((key) => {
            const v = getKeyVisual(key);
            const isC = key.pitchClass === 0;
            const glowAlpha = Math.round(
              (0.32 + v.velocity * 0.52) * (v.isSustained ? 0.65 : 1) * 100
            ) / 100;

            return (
              <button
                key={key.midi}
                type="button"
                data-midi={key.midi}
                aria-label={`Piano key ${key.name}`}
                onPointerDown={(e) => handleKeyPointerDown(key.midi, e)}
                onPointerEnter={(e) => handleKeyPointerEnter(key.midi, e)}
                onPointerUp={handleKeyPointerUp}
                style={{
                  width: `${whiteWidthPct}%`,
                  WebkitTapHighlightColor: "transparent",
                  background: v.isActive
                    ? `linear-gradient(180deg, #fffdf9 0%, ${v.activeAccent} 100%)`
                    : v.isTarget
                      ? `linear-gradient(180deg, #fbf6ed 0%, #ede3cf 72%, ${v.handHex ?? "rgba(212,180,131,0.45)"} 100%)`
                      : "linear-gradient(180deg, #faf6ef 0%, #efe7da 84%, #dfd4c2 100%)",
                  boxShadow: v.isActive
                    ? `inset 0 -3px 8px rgba(0,0,0,0.22), 0 0 18px ${v.activeAccent}`
                    : "inset 0 -4px 4px rgba(0,0,0,0.12)",
                  opacity: v.isActive && v.isSustained ? 0.92 : 1,
                }}
                className={`relative flex h-full flex-col items-center justify-end rounded-b-[6px] border-r border-stone-900/35 pb-1.5 transition-transform duration-75 first:rounded-bl-[8px] last:rounded-br-[8px] last:border-r-0 ${
                  interactive ? "cursor-pointer" : "cursor-default"
                } ${v.isActive ? "translate-y-[2px]" : ""}`}
              >
                {/* Target indicator dot when unpressed */}
                {v.isTarget && !v.isActive && (
                  <span
                    style={{
                      backgroundColor: v.handHex ?? v.roleHex ?? "#d4b483",
                    }}
                    className="mb-1 h-2.5 w-2.5 rounded-full ring-2 ring-[#1b1713]/70 shadow-sm"
                  />
                )}

                {/* Active role / velocity badge */}
                {v.isActive && v.exactRoleInfo && (
                  <span
                    style={{
                      backgroundColor: "rgba(12, 10, 8, 0.78)",
                      color: v.activeAccent,
                      opacity: Math.max(0.75, glowAlpha),
                    }}
                    className="mb-1 rounded px-1 py-0.5 text-[9px] font-bold leading-none tracking-tight"
                  >
                    {v.exactRoleInfo.shortLabel}
                  </span>
                )}

                {/* QWERTY shortcut cap (desktop only) */}
                {v.qwertyChar && (
                  <span className="mb-0.5 hidden rounded bg-stone-900/15 px-1 text-[9px] font-mono-tech font-semibold text-stone-700 md:inline">
                    {v.qwertyChar}
                  </span>
                )}

                {/* Note label (always on C keys, or active keys, or when wide enough) */}
                {showNoteLabels &&
                  (isC || v.isActive || whiteCount <= 30) && (
                    <span
                      className={`text-[10px] leading-none font-semibold ${
                        v.isActive
                          ? "text-[#14110e]"
                          : isC
                            ? "text-stone-700"
                            : "text-stone-500"
                      }`}
                    >
                      {isC || v.isActive ? key.name : key.name.replace(/\d+$/, "")}
                    </span>
                  )}
              </button>
            );
          })}
        </div>

        {/* Black Keys Layer */}
        <div className="pointer-events-none absolute inset-0">
          {blackKeys.map((key) => {
            const v = getKeyVisual(key);
            const shift = BLACK_KEY_SHIFT[key.pitchClass] ?? 0;
            const leftPct =
              (key.whiteIndex + 1 + shift) * whiteWidthPct - blackWidthPct / 2;

            return (
              <button
                key={key.midi}
                type="button"
                data-midi={key.midi}
                aria-label={`Piano key ${key.name}`}
                onPointerDown={(e) => handleKeyPointerDown(key.midi, e)}
                onPointerEnter={(e) => handleKeyPointerEnter(key.midi, e)}
                onPointerUp={handleKeyPointerUp}
                style={{
                  left: `${leftPct}%`,
                  width: `${blackWidthPct}%`,
                  height: "61%",
                  WebkitTapHighlightColor: "transparent",
                  background: v.isActive
                    ? `linear-gradient(180deg, #2a241d 0%, ${v.activeAccent} 100%)`
                    : "linear-gradient(180deg, #2c2722 0%, #161310 75%, #0c0a08 100%)",
                  boxShadow: v.isActive
                    ? `0 0 14px ${v.activeAccent}, inset 0 -2px 4px rgba(0,0,0,0.4)`
                    : "0 4px 8px rgba(0,0,0,0.65), inset 0 -3px 2px rgba(255,255,255,0.08)",
                }}
                className={`pointer-events-auto absolute top-0 z-10 flex flex-col items-center justify-end rounded-b-[5px] border border-black/80 pb-1.5 transition-transform duration-75 ${
                  interactive ? "cursor-pointer" : "cursor-default"
                } ${v.isActive ? "translate-y-[2px]" : ""}`}
              >
                {v.isTarget && !v.isActive && (
                  <span
                    style={{
                      backgroundColor: v.handHex ?? v.roleHex ?? "#d4b483",
                    }}
                    className="mb-1 h-2 w-2 rounded-full ring-1 ring-white/60"
                  />
                )}

                {v.isActive && v.exactRoleInfo && (
                  <span className="mb-0.5 rounded bg-black/75 px-0.5 text-[8px] font-bold leading-tight text-white">
                    {v.exactRoleInfo.shortLabel}
                  </span>
                )}

                {v.qwertyChar && (
                  <span className="hidden text-[8px] font-mono-tech font-semibold text-stone-300/80 md:inline">
                    {v.qwertyChar}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
