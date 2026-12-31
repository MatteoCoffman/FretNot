import { useEffect, useMemo, useState } from "react";
import { Chord, Note, Scale } from "@tonaljs/tonal";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Keyboard, Layers, Play, Sparkles } from "lucide-react";
import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import { useAppStore } from "../../store/useAppStore";
import { midiEngine } from "../../engines/midi/midiEngine";
import { audioEngine } from "../../engines/audio/webAudioEngine";
import { detectChordFromMidi } from "../../engines/theory/chordDetector";
import {
  TONE_ROLE_HEX,
  TONE_ROLE_LABELS,
  type ChordToneRole,
} from "../../engines/theory/chordToneRoles";
import { pitchClass } from "../../engines/theory/voicing";
import {
  STUDIO_SCALE_MODES,
  VOICING_KEYS,
  VOICING_STYLE_PACKS,
  getScaleModeMeta,
  getVoicingPaletteForKey,
  type StudioScaleMode,
  type VoicingKey,
  type VoicingPreset,
} from "../../engines/theory/voicingPresets";
import { ChordReadout } from "../../components/ChordReadout";
import { PianoKeyboard } from "../../components/PianoKeyboard";

const KEYBOARD_RANGES = [
  { label: "25", desktopLabel: "25 Keys", startMidi: 48, endMidi: 72 },
  { label: "37", desktopLabel: "37 Keys", startMidi: 48, endMidi: 84 },
  { label: "49", desktopLabel: "49 Keys", startMidi: 36, endMidi: 84 },
  { label: "61", desktopLabel: "61 Keys", startMidi: 36, endMidi: 96 },
  { label: "88", desktopLabel: "88 Keys", startMidi: 21, endMidi: 108 },
];

const CORE_LEGEND_ROLES: ChordToneRole[] = [
  "root",
  "thirdMajor",
  "thirdMinor",
  "fifth",
  "seventhMajor",
  "seventhMinor",
  "ninthMajor",
  "eleventh",
  "thirteenthMajor",
];

export function PianoStudioView() {
  const activeMidiNumbers = useLiveMidiStore((s) => s.activeMidiNumbers);
  const sustainDown = useLiveMidiStore((s) => s.sustainDown);

  const keyboardRange = useAppStore((s) => s.keyboardRange);
  const setKeyboardRange = useAppStore((s) => s.setKeyboardRange);
  const setSelectedChordSymbol = useAppStore((s) => s.setSelectedChordSymbol);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const studioKey = useAppStore((s) => s.studioKey);
  const setStudioKey = useAppStore((s) => s.setStudioKey);
  const studioScale = useAppStore((s) => s.studioScale);
  const setStudioScale = useAppStore((s) => s.setStudioScale);
  const voicingStylePack = useAppStore((s) => s.voicingStylePack);
  const setVoicingStylePack = useAppStore((s) => s.setVoicingStylePack);

  const [previewMidis, setPreviewMidis] = useState<number[]>([]);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [showScaleOverlay, setShowScaleOverlay] = useState<boolean>(true);
  const [showQwertyHints, setShowQwertyHints] = useState<boolean>(true);
  const [qwertyOctave, setQwertyOctave] = useState<number>(() =>
    midiEngine.getQwertyBaseOctave()
  );
  const [isMobilePortrait, setIsMobilePortrait] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [portraitSpan, setPortraitSpan] = useState<12 | 24>(24);
  const [portraitStartMidi, setPortraitStartMidi] = useState<number>(48); // C3

  useEffect(() => {
    const onResize = () => setIsMobilePortrait(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  useEffect(() => {
    return midiEngine.onQwertyOctaveChange((oct) => setQwertyOctave(oct));
  }, []);

  // Clear preview once user plays live MIDI notes
  useEffect(() => {
    if (activeMidiNumbers.length > 0 && previewMidis.length > 0) {
      setPreviewMidis([]);
      setActivePresetId(null);
    }
  }, [activeMidiNumbers, previewMidis.length]);

  const voicingPalette = useMemo(
    () => getVoicingPaletteForKey(studioKey, voicingStylePack, studioScale),
    [studioKey, voicingStylePack, studioScale]
  );

  const diatonicGridCols =
    voicingPalette.diatonic.length === 5
      ? "lg:grid-cols-5"
      : voicingPalette.diatonic.length === 6
        ? "lg:grid-cols-6"
        : "lg:grid-cols-7";

  const activeScaleMeta = useMemo(
    () => getScaleModeMeta(studioScale),
    [studioScale]
  );

  const effectiveMidis =
    activeMidiNumbers.length > 0 ? activeMidiNumbers : previewMidis;

  const detected = useMemo(
    () => detectChordFromMidi(effectiveMidis),
    [effectiveMidis]
  );

  // Sync detected chord to app store for cross-tab awareness
  useEffect(() => {
    if (detected.symbol) {
      setSelectedChordSymbol(detected.symbol);
    }
  }, [detected.symbol, setSelectedChordSymbol]);

  const scalePitchClasses = useMemo(() => {
    if (!showScaleOverlay) return undefined;
    const scale = Scale.get(`${studioKey} ${studioScale}`);
    const pcs = new Set<number>();
    for (const note of scale.notes) {
      const pc = pitchClass(note);
      if (pc !== null) pcs.add(pc);
    }
    return pcs;
  }, [studioKey, studioScale, showScaleOverlay]);

  const handlePlayPreset = async (preset: VoicingPreset) => {
    await audioEngine.init();
    audioEngine.stopChannel("preview");
    setPreviewMidis(preset.midis);
    setActivePresetId(preset.id);
    audioEngine.playChord(preset.midis, 1.8, 30);
    setSelectedChordSymbol(preset.symbol);
  };

  const handlePlayScale = async () => {
    await audioEngine.init();
    const scale = Scale.get(`${studioKey} ${studioScale}`);
    const baseMidi = Note.midi(`${studioKey}4`) ?? 60;
    const midis: number[] = [];
    let prev = baseMidi - 1;
    for (const n of [...scale.notes, studioKey]) {
      const pc = pitchClass(n);
      if (pc === null) continue;
      let candidate = Math.floor(prev / 12) * 12 + pc;
      while (candidate <= prev) candidate += 12;
      midis.push(candidate);
      prev = candidate;
    }
    audioEngine.playChord(midis, 0.42, 160);
  };

  const handleViewOnFretNot = (symbol: string) => {
    setSelectedChordSymbol(symbol);
    setActiveTab("fretnot");
  };

  const handleAskCoach = (symbol: string) => {
    setSelectedChordSymbol(symbol);
    setActiveTab("coach");
  };

  const handleHearCurrent = async () => {
    if (effectiveMidis.length === 0) return;
    await audioEngine.init();
    audioEngine.stopChannel("preview");
    audioEngine.playChord(effectiveMidis, 1.6, 28);
  };

  const activeRoles = useMemo(() => {
    const present = new Set<ChordToneRole>();
    detected.toneRoles.forEach((info) => present.add(info.role));
    return present;
  }, [detected.toneRoles]);

  const chordFormula = useMemo(() => {
    if (!detected.symbol) return null;
    const info = Chord.get(detected.symbol.split("/")[0] ?? detected.symbol);
    if (!info.intervals || info.intervals.length === 0) return null;
    return info.intervals.join(" – ");
  }, [detected.symbol]);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Row: Live Chord Readout + Tone-Role Legend */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <ChordReadout
            detected={detected}
            onPlayChord={() => void handleHearCurrent()}
            onViewOnFretNot={handleViewOnFretNot}
            onAskCoach={handleAskCoach}
          />
        </div>

        <div className="hidden lg:flex lg:col-span-4 h-[212px] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 flex-col justify-between gap-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brass)]">
                Chord-Tone Color Map
              </span>
              {chordFormula && (
                <span className="font-mono-tech text-[11px] text-[var(--ivory-muted)]">
                  {chordFormula}
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {CORE_LEGEND_ROLES.map((role) => {
                const isLit = activeRoles.size === 0 || activeRoles.has(role);
                return (
                  <span
                    key={role}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${
                      isLit
                        ? "border-[var(--line-strong)] bg-white/5 text-[var(--ivory)]"
                        : "border-transparent bg-white/[0.02] text-[var(--ivory-muted)]/40"
                    }`}
                  >
                    <span
                      style={{ backgroundColor: TONE_ROLE_HEX[role] }}
                      className="h-2 w-2 rounded-full"
                    />
                    {TONE_ROLE_LABELS[role]}
                  </span>
                );
              })}
            </div>
          </div>

          <p className="m-0 text-[11px] leading-relaxed text-[var(--ivory-muted)]/80">
            Shared harmonic color system across piano and guitar. Toggle{" "}
            <strong className="text-[var(--ivory)]">Sustain ON</strong> to latch chord tones with mouse clicks.
          </p>
        </div>
      </div>

      {/* Piano Keyboard Deck */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-lg">
        {/* Keyboard Controls Toolbar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Mobile Portrait Controls (<640px): 1 Oct / 2 Oct + Octave Stepper */}
            {isMobilePortrait ? (
              <div className="flex w-full items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPortraitSpan(12)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      portraitSpan === 12
                        ? "bg-[var(--brass)]/25 text-[var(--ember)]"
                        : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                    }`}
                  >
                    1 Oct
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPortraitSpan(24);
                      setPortraitStartMidi((s) => Math.min(84, s));
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      portraitSpan === 24
                        ? "bg-[var(--brass)]/25 text-[var(--ember)]"
                        : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                    }`}
                  >
                    2 Oct
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] px-1.5 py-0.5 text-xs">
                  <button
                    type="button"
                    aria-label="Shift keyboard down an octave"
                    disabled={portraitStartMidi <= 24}
                    onClick={() =>
                      setPortraitStartMidi((s) => Math.max(24, s - 12))
                    }
                    className="inline-flex items-center rounded px-1.5 py-0.5 text-[var(--ivory)] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Oct
                  </button>
                  <span className="px-1 font-mono-tech text-[11px] font-semibold text-[var(--brass)]">
                    {Note.fromMidiSharps(portraitStartMidi)}–
                    {Note.fromMidiSharps(portraitStartMidi + portraitSpan)}
                  </span>
                  <button
                    type="button"
                    aria-label="Shift keyboard up an octave"
                    disabled={portraitStartMidi + portraitSpan >= 108}
                    onClick={() =>
                      setPortraitStartMidi((s) =>
                        Math.min(108 - portraitSpan, s + 12)
                      )
                    }
                    className="inline-flex items-center rounded px-1.5 py-0.5 text-[var(--ivory)] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  >
                    Oct
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Desktop / Landscape Key Range Presets */}
                <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] p-0.5">
                  {KEYBOARD_RANGES.map((preset) => {
                    const active =
                      keyboardRange.startMidi === preset.startMidi &&
                      keyboardRange.endMidi === preset.endMidi;
                    return (
                      <button
                        key={preset.desktopLabel}
                        type="button"
                        onClick={() =>
                          setKeyboardRange({
                            startMidi: preset.startMidi,
                            endMidi: preset.endMidi,
                          })
                        }
                        className={`rounded-lg px-2 py-1 text-xs font-semibold transition cursor-pointer sm:px-2.5 ${
                          active
                            ? "bg-[var(--brass)]/25 text-[var(--ember)]"
                            : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                        }`}
                      >
                        {preset.desktopLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Octave Shift for 25/37/49/61-key ranges */}
                {keyboardRange.endMidi - keyboardRange.startMidi < 87 && (
                  <div className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] px-1.5 py-0.5 text-xs text-[var(--ivory-muted)]">
                    <button
                      type="button"
                      aria-label="Shift keyboard down an octave"
                      disabled={keyboardRange.startMidi <= 21}
                      onClick={() => {
                        const span = keyboardRange.endMidi - keyboardRange.startMidi;
                        const nextStart = Math.max(21, keyboardRange.startMidi - 12);
                        setKeyboardRange({ startMidi: nextStart, endMidi: nextStart + span });
                      }}
                      className="rounded px-1.5 py-0.5 text-[var(--ivory)] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="px-1 font-mono-tech text-[11px] text-[var(--brass)]">
                      Oct
                    </span>
                    <button
                      type="button"
                      aria-label="Shift keyboard up an octave"
                      disabled={keyboardRange.endMidi >= 108}
                      onClick={() => {
                        const span = keyboardRange.endMidi - keyboardRange.startMidi;
                        const nextEnd = Math.min(108, keyboardRange.endMidi + 12);
                        setKeyboardRange({ startMidi: nextEnd - span, endMidi: nextEnd });
                      }}
                      className="rounded px-1.5 py-0.5 text-[var(--ivory)] hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                )}
              </>
            )}

            {/* QWERTY Hints & Octave (desktop only) */}
            <button
              type="button"
              onClick={() => setShowQwertyHints((v) => !v)}
              className={`hidden md:inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                showQwertyHints
                  ? "border-[var(--brass)]/45 bg-[var(--brass)]/10 text-[var(--ember)]"
                  : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)]"
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              QWERTY
            </button>

            {showQwertyHints && (
              <div className="hidden md:inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] px-2 py-1 text-xs text-[var(--ivory-muted)]">
                <span>Octave</span>
                <button
                  type="button"
                  onClick={() => midiEngine.setQwertyBaseOctave(qwertyOctave - 1)}
                  className="rounded px-1.5 hover:bg-white/10 text-[var(--ivory)] cursor-pointer"
                >
                  −
                </button>
                <span className="font-mono-tech text-[var(--ivory)]">
                  C{qwertyOctave}
                </span>
                <button
                  type="button"
                  onClick={() => midiEngine.setQwertyBaseOctave(qwertyOctave + 1)}
                  className="rounded px-1.5 hover:bg-white/10 text-[var(--ivory)] cursor-pointer"
                >
                  +
                </button>
              </div>
            )}
          </div>

          {/* Scale Overlay Selector (synced with Instant Voicing Presets key) */}
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-[var(--brass)]" />
            <select
              aria-label="Scale root"
              value={studioKey}
              onChange={(e) => setStudioKey(e.target.value as VoicingKey)}
              className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2 py-1 text-xs font-medium text-[var(--ivory)]"
            >
              {VOICING_KEYS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              aria-label="Scale type"
              value={studioScale}
              onChange={(e) => setStudioScale(e.target.value as StudioScaleMode)}
              className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2.5 py-1 text-xs font-medium text-[var(--ivory)]"
            >
              {STUDIO_SCALE_MODES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              role="switch"
              aria-checked={showScaleOverlay}
              onClick={() => setShowScaleOverlay((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                showScaleOverlay
                  ? "border-[var(--brass)]/70 bg-[var(--brass)]/15 text-[var(--ember)]"
                  : "border-[var(--line-strong)] bg-white/5 text-[var(--ivory-muted)] hover:border-[var(--brass)] hover:text-[var(--ivory)]"
              }`}
              title="Toggle scale dots overlay on the piano keyboard"
            >
              {showScaleOverlay ? (
                <Eye className="h-3.5 w-3.5 text-[var(--brass)]" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-[var(--ivory-muted)]" />
              )}
              <span>Overlay: {showScaleOverlay ? "On" : "Off"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePlayScale()}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-white/5 px-2.5 py-1 text-xs font-medium text-[var(--ivory)] hover:border-[var(--brass)] transition cursor-pointer"
            >
              <Play className="h-3 w-3 text-[var(--brass)]" />
              Hear Scale
            </button>
          </div>
        </div>

        {/* Interactive Responsive Piano */}
        <PianoKeyboard
          startMidi={isMobilePortrait ? portraitStartMidi : keyboardRange.startMidi}
          endMidi={
            isMobilePortrait
              ? portraitStartMidi + portraitSpan
              : keyboardRange.endMidi
          }
          disableMobileAutoWindow
          activeMidis={effectiveMidis}
          toneRoles={detected.toneRoles}
          roleByPitchClass={detected.roleByPitchClass}
          targetPitchClasses={scalePitchClasses}
          showQwertyHints={showQwertyHints}
          qwertyBaseOctave={qwertyOctave}
        />

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ivory-muted)]/75">
          <span className="hidden md:inline">
            Tip: Use <span className="font-mono-tech text-[var(--ivory)]">Z–M</span> (lower) and{" "}
            <span className="font-mono-tech text-[var(--ivory)]">Q–P</span> (upper) to play; hold{" "}
            <span className="font-mono-tech text-[var(--ivory)]">Shift</span> for sustain pedal;{" "}
            <span className="font-mono-tech text-[var(--ivory)]">[ / ]</span> shifts octaves.
          </span>
          <span className="md:hidden">
            Multi-touch supported — use two or more fingers, or toggle Sustain ON to latch chords.
          </span>
          {previewMidis.length > 0 && activeMidiNumbers.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setPreviewMidis([]);
                setActivePresetId(null);
              }}
              className="text-[var(--brass)] hover:underline cursor-pointer"
            >
              Clear preset preview
            </button>
          )}
          {sustainDown && (
            <span className="text-[var(--ember)] font-medium">
              Sustain Pedal Active — notes latch until released
            </span>
          )}
        </div>
      </section>

      {/* Curated Voicing & Chord Presets */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--brass)]" />
            <h3 className="font-display text-base font-semibold text-[var(--ivory)] m-0">
              Instant Voicing Presets
            </h3>
            <span className="hidden sm:inline text-xs text-[var(--ivory-muted)]">
              · {studioKey} {activeScaleMeta.shortLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ivory-muted)]">
              <span className="font-medium">Key</span>
              <select
                aria-label="Voicing presets key"
                value={studioKey}
                onChange={(e) => setStudioKey(e.target.value as VoicingKey)}
                className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2 py-1 text-xs font-semibold text-[var(--ivory)]"
              >
                {VOICING_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>

            <select
              aria-label="Voicing presets scale mode"
              value={studioScale}
              onChange={(e) => setStudioScale(e.target.value as StudioScaleMode)}
              className="rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2 py-1 text-xs font-medium text-[var(--ivory)]"
            >
              {STUDIO_SCALE_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Voicing style pack"
              className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--ink-soft)] p-0.5"
            >
              {VOICING_STYLE_PACKS.map((pack) => {
                const active = voicingStylePack === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setVoicingStylePack(pack.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-[var(--brass)]/25 text-[var(--ember)]"
                        : "text-[var(--ivory-muted)] hover:text-[var(--ivory)]"
                    }`}
                  >
                    {pack.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 1: Strictly ordered Diatonic Scale Degrees */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--brass)]">
              Diatonic Scale Degrees (1–{voicingPalette.diatonic.length})
            </span>
            <span className="hidden sm:inline text-[11px] text-[var(--ivory-muted)]/75">
              In-scale harmony ordered left to right
            </span>
          </div>
          <div className={`grid grid-cols-2 gap-2.5 sm:grid-cols-4 ${diatonicGridCols}`}>
            {voicingPalette.diatonic.map((preset) => {
              const isActive =
                activePresetId === preset.id && previewMidis.length > 0;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => void handlePlayPreset(preset)}
                  className={`group flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${
                    isActive
                      ? "border-[var(--brass)]/75 bg-[var(--brass)]/15 shadow-[0_0_16px_rgba(232,194,122,0.16)]"
                      : "border-[var(--line)] bg-[var(--ink-soft)] hover:border-[var(--brass)]/60 hover:bg-[var(--panel-raised)]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span
                      className={`font-display text-base font-semibold leading-tight ${
                        isActive
                          ? "text-[var(--ember)]"
                          : "text-[var(--ivory)] group-hover:text-[var(--ember)]"
                      }`}
                    >
                      {preset.label}
                    </span>
                    <span className="shrink-0 rounded-md border border-[var(--brass)]/35 bg-[var(--brass)]/10 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold leading-none text-[var(--brass)]">
                      {preset.roman}
                    </span>
                  </div>
                  <span className="mt-1 text-[11px] text-[var(--ivory-muted)]">
                    {preset.vibe}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Genre Color, Borrowed & Passing Chords */}
        <div className="mt-3.5 border-t border-[var(--line)] pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ember)]">
              Color &amp; Borrowed Chords
            </span>
            <span className="hidden sm:inline text-[11px] text-[var(--ivory-muted)]/75">
              Passing, secondary dominants &amp; modal interchange
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {voicingPalette.color.map((preset) => {
              const isActive =
                activePresetId === preset.id && previewMidis.length > 0;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => void handlePlayPreset(preset)}
                  className={`group flex flex-col items-start rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    isActive
                      ? "border-[var(--ember)]/80 bg-[var(--ember)]/15 shadow-[0_0_16px_rgba(240,185,112,0.18)]"
                      : "border-[var(--brass)]/25 bg-[var(--ink-soft)]/80 hover:border-[var(--ember)]/60 hover:bg-[var(--panel-raised)]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span
                      className={`font-display text-sm font-semibold leading-tight ${
                        isActive
                          ? "text-[var(--ember)]"
                          : "text-[var(--ivory)] group-hover:text-[var(--ember)]"
                      }`}
                    >
                      {preset.label}
                    </span>
                    <span className="shrink-0 rounded-md border border-[var(--ember)]/40 bg-[var(--ember)]/10 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold leading-none text-[var(--ember)]">
                      {preset.roman}
                    </span>
                  </div>
                  <span className="mt-1 text-[11px] text-[var(--ivory-muted)]">
                    {preset.vibe}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
