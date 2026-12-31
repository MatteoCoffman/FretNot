import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Note } from "@tonaljs/tonal";
import { Guitar, RefreshCw, Sparkles, Volume2 } from "lucide-react";
import { audioEngine } from "../../engines/audio/webAudioEngine";
import { AI_UNAVAILABLE_MESSAGE } from "../../engines/coach/geminiClient";
import { detectChordFromMidi } from "../../engines/theory/chordDetector";
import {
  getToneRoleInfoFromRoot,
  legendRolesForNotes,
  parseChordRoot,
  toneRoleClassName,
} from "../../engines/theory/chordToneRoles";
import {
  NO_PLAYABLE_VOICING_MSG,
  type VoicingCandidate,
  emptySelection,
  findPlayableVoicingsWithMeta,
  layoutKey,
  normalizeNote,
  pitchClass,
} from "../../engines/theory/voicing";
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
import { useAppStore } from "../../store/useAppStore";
import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import { ChordBuilderControls } from "./ChordBuilderControls";
import { Fretboard } from "./Fretboard";
import { FretNotAiPanel } from "./FretNotAiPanel";
import {
  ChordSummary,
  ProgressionSuggestion,
  fetchChordInsight,
  fetchPracticePrompt,
  fetchProgressionSuggestions,
} from "./fretnotAiService";
import {
  CHORD_QUALITIES,
  ChordQuality,
  STRINGS,
  STRING_BASE_MIDI,
  SavedProgressionChord,
  detectFretboardChords,
  extractChordToken,
  getChordNotesFromSymbol,
  mapSymbolToQuality,
  selectedFretsToMidi,
  selectedFretsToNotes,
} from "./fretnotTheory";
import "./fretnot.css";

const MAX_PROGRESSION_LENGTH = 8;
const PROGRESSION_STEP_MS = 1350;

export function FretNotView() {
  // Default open E major voicing on first load? Start clean (empty) or sync from selectedChordSymbol
  const [selectedFrets, setSelectedFrets] = useState<number[]>(emptySelection);
  const [rootNote, setRootNote] = useState<string>("E");
  const [chordQuality, setChordQuality] = useState<ChordQuality>(
    CHORD_QUALITIES[0]
  );
  const [chordError, setChordError] = useState<string>("");

  const [insight, setInsight] = useState<string>("");
  const [insightTips, setInsightTips] = useState<string[]>([]);
  const [insightState, setInsightState] = useState<
    "idle" | "loading" | "error"
  >("idle");

  const [progression, setProgression] = useState<SavedProgressionChord[]>([]);
  const [progressionState, setProgressionState] = useState<
    "idle" | "loading" | "error"
  >("idle");
  const [progressionSuggestions, setProgressionSuggestions] = useState<
    ProgressionSuggestion[]
  >([]);
  const [playingProgIndex, setPlayingProgIndex] = useState<number | null>(null);
  const playbackTimerRef = useRef<number | null>(null);

  const [practicePrompt, setPracticePrompt] = useState<string>("");
  const [practiceState, setPracticeState] = useState<
    "idle" | "loading" | "error"
  >("idle");

  const [voicingAnchor, setVoicingAnchor] = useState<{
    symbol: string;
    notes: string[];
  } | null>(null);

  // TheoryCoach bonuses: Mirror Live MIDI + AppStore selectedChordSymbol sync
  const [mirrorMidi, setMirrorMidi] = useState<boolean>(false);
  const [liveMidiLabel, setLiveMidiLabel] = useState<string | null>(null);
  const lastMirroredMidiKeyRef = useRef<string>("");

  const activeMidiNumbers = useLiveMidiStore((s) => s.activeMidiNumbers);
  const selectedChordSymbol = useAppStore((s) => s.selectedChordSymbol);
  const setSelectedChordSymbol = useAppStore((s) => s.setSelectedChordSymbol);
  const studioKey = useAppStore((s) => s.studioKey);
  const setStudioKey = useAppStore((s) => s.setStudioKey);
  const studioScale = useAppStore((s) => s.studioScale);
  const setStudioScale = useAppStore((s) => s.setStudioScale);
  const voicingStylePack = useAppStore((s) => s.voicingStylePack);
  const setVoicingStylePack = useAppStore((s) => s.setVoicingStylePack);

  const voicingPalette = useMemo(
    () => getVoicingPaletteForKey(studioKey, voicingStylePack, studioScale),
    [studioKey, voicingStylePack, studioScale]
  );

  const activeScaleMeta = useMemo(
    () => getScaleModeMeta(studioScale),
    [studioScale]
  );

  const hasAiKey = import.meta.env.VITE_AI_DISABLED !== "true";

  const playGuitarChordSafely = useCallback(
    async (midis: number[], durationSec = 1.6, arpeggiateMs = 38) => {
      if (midis.length === 0) return;
      try {
        if (!audioEngine.isReady()) {
          await audioEngine.init();
        }
        audioEngine.stopChannel("guitar");
        audioEngine.playChord(midis, durationSec, arpeggiateMs, "guitar");
      } catch {
        // Ignore audio errors in environments without Web Audio user gesture
      }
    },
    []
  );

  const pluckGuitarNoteSafely = useCallback(async (midi: number) => {
    try {
      if (!audioEngine.isReady()) {
        await audioEngine.init();
      }
      audioEngine.scheduleNote(
        midi,
        audioEngine.getCurrentTime(),
        0.95,
        0.82,
        "guitar"
      );
    } catch {
      // Ignore audio errors in environments without Web Audio user gesture
    }
  }, []);

  const selectedNotes = useMemo(
    () => selectedFretsToNotes(selectedFrets),
    [selectedFrets]
  );

  const selectedMidiNotes = useMemo(
    () => selectedFretsToMidi(selectedFrets),
    [selectedFrets]
  );

  const { uniqueNotes, detectedChords } = useMemo(
    () => detectFretboardChords(selectedNotes),
    [selectedNotes]
  );

  const detectedChordRoot = useMemo(() => {
    const primarySymbol = voicingAnchor?.symbol ?? detectedChords[0] ?? null;
    if (!primarySymbol) return null;
    return parseChordRoot(primarySymbol);
  }, [voicingAnchor, detectedChords]);

  const chordRootReferenceMidi = useMemo(() => {
    if (!detectedChordRoot) return null;
    const rootPc = pitchClass(detectedChordRoot);
    if (rootPc === null) return null;

    const rootOnBoard = selectedNotes.filter(
      (note) => pitchClass(note.note) === rootPc
    );
    if (rootOnBoard.length > 0) {
      return Math.min(...rootOnBoard.map((note) => note.midi));
    }

    return Note.midi(`${detectedChordRoot}2`) ?? Note.midi(detectedChordRoot);
  }, [detectedChordRoot, selectedNotes]);

  const toneLegendItems = useMemo(() => {
    if (!detectedChordRoot) return [];
    return legendRolesForNotes(
      detectedChordRoot,
      selectedNotes.map((item) => ({ note: item.note, midi: item.midi })),
      chordRootReferenceMidi
    );
  }, [detectedChordRoot, selectedNotes, chordRootReferenceMidi]);

  const getBoardToneInfo = useCallback(
    (stringIdx: number, note: string) => {
      if (!detectedChordRoot) return null;
      const entry = selectedNotes.find(
        (item) => item.stringIndex === stringIdx
      );
      return getToneRoleInfoFromRoot(detectedChordRoot, note, {
        rootMidi: chordRootReferenceMidi,
        noteMidi: entry?.midi,
      });
    },
    [detectedChordRoot, selectedNotes, chordRootReferenceMidi]
  );

  const alternateVoicings: VoicingCandidate[] = useMemo(() => {
    if (voicingAnchor) {
      return findPlayableVoicingsWithMeta(voicingAnchor.notes, {
        chordSymbol: voicingAnchor.symbol,
      });
    }
    if (detectedChords.length === 0) return [];
    const primarySymbol = detectedChords[0];
    return findPlayableVoicingsWithMeta(
      getChordNotesFromSymbol(primarySymbol),
      { chordSymbol: primarySymbol }
    );
  }, [voicingAnchor, detectedChords]);

  const currentVoicingIndex = useMemo(() => {
    if (alternateVoicings.length === 0) return -1;
    const key = layoutKey(selectedFrets);
    return alternateVoicings.findIndex((v) => layoutKey(v.layout) === key);
  }, [alternateVoicings, selectedFrets]);

  const currentVoicingMeta: VoicingCandidate | null =
    currentVoicingIndex >= 0 ? alternateVoicings[currentVoicingIndex] : null;

  const hasAlternateFingering = alternateVoicings.length > 1;

  const stopProgressionPlayback = useCallback(() => {
    if (playbackTimerRef.current !== null) {
      window.clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    setPlayingProgIndex(null);
  }, []);

  useEffect(() => {
    return () => {
      if (playbackTimerRef.current !== null) {
        window.clearTimeout(playbackTimerRef.current);
      }
    };
  }, []);

  const applyPlayableVoicing = useCallback(
    (
      notes: string[],
      options: { variantIndex?: number; symbol?: string; strum?: boolean } = {}
    ) => {
      const { variantIndex = 0, symbol, strum = false } = options;
      const candidates = findPlayableVoicingsWithMeta(notes, {
        chordSymbol: symbol,
      });
      if (candidates.length === 0) {
        setChordError(NO_PLAYABLE_VOICING_MSG);
        return false;
      }
      const chosen = candidates[variantIndex % candidates.length];
      setChordError("");
      setSelectedFrets(chosen.layout);
      if (symbol) {
        setVoicingAnchor({ symbol, notes });
      }
      if (strum) {
        void playGuitarChordSafely(selectedFretsToMidi(chosen.layout), 1.6, 38);
      }
      return true;
    },
    [playGuitarChordSafely]
  );

  const plotChordBySymbol = useCallback(
    (symbol: string, strum = false) => {
      const chordNotes = getChordNotesFromSymbol(symbol);
      if (chordNotes.length === 0) {
        setChordError(`Couldn't plot ${symbol}`);
        return false;
      }

      const mapped = mapSymbolToQuality(symbol);
      if (mapped?.root) setRootNote(mapped.root);
      if (mapped?.quality) setChordQuality(mapped.quality);

      return applyPlayableVoicing(chordNotes, {
        symbol: extractChordToken(symbol),
        strum,
      });
    },
    [applyPlayableVoicing]
  );

  // Sync from Piano Studio / AI Coach ("View on FretNot" / "Inspect on FretNot")
  useEffect(() => {
    if (!selectedChordSymbol) return;
    plotChordBySymbol(selectedChordSymbol, false);
    setSelectedChordSymbol(null);
  }, [selectedChordSymbol, plotChordBySymbol, setSelectedChordSymbol]);

  // Mirror Live MIDI toggle: map live MIDI chord onto a playable guitar voicing
  useEffect(() => {
    if (!mirrorMidi) {
      lastMirroredMidiKeyRef.current = "";
      setLiveMidiLabel(null);
      return;
    }
    if (activeMidiNumbers.length < 2) {
      return;
    }

    const sortedKey = [...activeMidiNumbers].sort((a, b) => a - b).join(",");
    if (sortedKey === lastMirroredMidiKeyRef.current) return;
    lastMirroredMidiKeyRef.current = sortedKey;

    const detected = detectChordFromMidi(activeMidiNumbers);
    if (detected.symbol && detected.pitchClasses.length >= 2) {
      setLiveMidiLabel(detected.symbol);
      const mapped = mapSymbolToQuality(detected.symbol);
      if (mapped?.root) setRootNote(mapped.root);
      if (mapped?.quality) setChordQuality(mapped.quality);
      const targetNotes = getChordNotesFromSymbol(detected.symbol);
      applyPlayableVoicing(
        targetNotes.length >= 2 ? targetNotes : detected.pitchClasses,
        {
          symbol: extractChordToken(detected.symbol),
          strum: false,
        }
      );
      return;
    }

    // Fallback: map raw pitch classes from MIDI keys
    if (detected.pitchClasses.length >= 2) {
      setLiveMidiLabel(detected.pitchClasses.join(" "));
      applyPlayableVoicing(detected.pitchClasses, { strum: false });
    }
  }, [mirrorMidi, activeMidiNumbers, applyPlayableVoicing]);

  const buildChordSummary = (): ChordSummary | null => {
    if (uniqueNotes.length === 0) return null;
    return {
      label: voicingAnchor?.symbol ?? detectedChords[0] ?? "Custom voicing",
      notes: uniqueNotes,
      frets: selectedNotes.map((selected) => ({
        string: STRINGS[selected.stringIndex].label,
        fret: selected.fret,
      })),
    };
  };

  const handleFretToggle = (stringIndex: number, fret: number) => {
    stopProgressionPlayback();
    setVoicingAnchor(null);
    const isRemoving = selectedFrets[stringIndex] === fret;
    setSelectedFrets((prev) =>
      prev.map((current, idx) => {
        if (idx !== stringIndex) return current;
        return current === fret ? -1 : fret;
      })
    );
    if (!isRemoving) {
      const midi = (STRING_BASE_MIDI[stringIndex] ?? 0) + fret;
      void pluckGuitarNoteSafely(midi);
    }
  };

  const handleClear = () => {
    stopProgressionPlayback();
    setSelectedFrets(emptySelection());
    setVoicingAnchor(null);
    setChordError("");
  };

  const handlePlayChord = () => {
    void playGuitarChordSafely(selectedMidiNotes, 1.6, 38);
  };

  const handleSelectPreset = (preset: VoicingPreset) => {
    stopProgressionPlayback();
    plotChordBySymbol(preset.symbol, true);
  };

  const handleApplyChord = () => {
    stopProgressionPlayback();
    if (!chordQuality.intervals || chordQuality.intervals.length === 0) {
      setChordError("Chord shape unavailable. Try another quality.");
      return;
    }
    const generatedNotes = chordQuality.intervals
      .map((interval) => Note.transpose(rootNote, interval))
      .map((note) => normalizeNote(note));

    if (generatedNotes.length === 0) {
      setChordError("Chord shape unavailable. Try another quality.");
      return;
    }

    applyPlayableVoicing(generatedNotes, {
      symbol: `${rootNote}${chordQuality.id}`,
      strum: true,
    });
  };

  const handleAlternateFingering = () => {
    stopProgressionPlayback();
    const anchor =
      voicingAnchor ??
      (detectedChords[0]
        ? {
            symbol: detectedChords[0],
            notes: getChordNotesFromSymbol(detectedChords[0]),
          }
        : null);

    if (!anchor) return;
    if (!voicingAnchor) setVoicingAnchor(anchor);

    const voicings = findPlayableVoicingsWithMeta(anchor.notes, {
      chordSymbol: anchor.symbol,
    });
    if (voicings.length <= 1) return;

    const currentKey = layoutKey(selectedFrets);
    const currentIdx = voicings.findIndex(
      (voicing) => layoutKey(voicing.layout) === currentKey
    );
    const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % voicings.length : 0;
    const nextLayout = voicings[nextIdx].layout;
    if (layoutKey(nextLayout) === currentKey) return;

    const mapped = mapSymbolToQuality(anchor.symbol);
    if (mapped?.root) setRootNote(mapped.root);
    if (mapped?.quality) setChordQuality(mapped.quality);

    setChordError("");
    setSelectedFrets(nextLayout);
    void playGuitarChordSafely(selectedFretsToMidi(nextLayout), 1.5, 38);
  };

  const handleExplainChord = async () => {
    const summary = buildChordSummary();
    if (!summary || !hasAiKey) return;
    setInsightState("loading");
    setInsight("");
    setInsightTips([]);
    try {
      const payload = await fetchChordInsight(summary);
      setInsight(payload.insight);
      setInsightTips(payload.tips ?? []);
      setInsightState("idle");
    } catch (error) {
      setInsightState("error");
      setInsight(
        error instanceof Error ? error.message : AI_UNAVAILABLE_MESSAGE
      );
    }
  };

  const handlePracticeIdea = async () => {
    const summary = buildChordSummary();
    if (!summary || !hasAiKey) return;
    setPracticeState("loading");
    try {
      const prompt = await fetchPracticePrompt(summary);
      setPracticePrompt(prompt);
      setPracticeState("idle");
    } catch (error) {
      setPracticeState("error");
      setPracticePrompt(
        error instanceof Error ? error.message : AI_UNAVAILABLE_MESSAGE
      );
    }
  };

  const handleAddProgression = () => {
    const summary = buildChordSummary();
    if (!summary) return;
    const entry: SavedProgressionChord = {
      ...summary,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      selectedFrets: [...selectedFrets],
      midiNotes: [...selectedMidiNotes],
    };
    setProgression((prev) => [...prev, entry].slice(-MAX_PROGRESSION_LENGTH));
  };

  const handleSelectProgressionChord = (chord: SavedProgressionChord) => {
    stopProgressionPlayback();
    setSelectedFrets([...chord.selectedFrets]);
    setVoicingAnchor({ symbol: chord.label, notes: chord.notes });
    setChordError("");
    const mapped = mapSymbolToQuality(chord.label);
    if (mapped?.root) setRootNote(mapped.root);
    if (mapped?.quality) setChordQuality(mapped.quality);
    void playGuitarChordSafely(chord.midiNotes, 1.6, 38);
  };

  const handleRemoveProgressionChord = (id: string) => {
    stopProgressionPlayback();
    setProgression((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearProgression = () => {
    stopProgressionPlayback();
    setProgression([]);
    setProgressionSuggestions([]);
  };

  const handleTogglePlayProgression = () => {
    if (playingProgIndex !== null) {
      stopProgressionPlayback();
      return;
    }
    if (progression.length === 0) return;

    const stepThrough = (idx: number) => {
      if (idx >= progression.length) {
        setPlayingProgIndex(null);
        playbackTimerRef.current = null;
        return;
      }
      const item = progression[idx];
      setPlayingProgIndex(idx);
      setSelectedFrets([...item.selectedFrets]);
      setVoicingAnchor({ symbol: item.label, notes: item.notes });
      void playGuitarChordSafely(item.midiNotes, 1.3, 36);

      playbackTimerRef.current = window.setTimeout(() => {
        stepThrough(idx + 1);
      }, PROGRESSION_STEP_MS);
    };

    stepThrough(0);
  };

  const handleSuggestNext = async () => {
    if (progression.length === 0 || !hasAiKey) return;
    setProgressionState("loading");
    try {
      const summaries: ChordSummary[] = progression.map((item) => ({
        label: item.label,
        notes: item.notes,
        frets: item.frets,
      }));
      const suggestions = await fetchProgressionSuggestions(summaries);
      setProgressionSuggestions(suggestions);
      setProgressionState("idle");
    } catch (error) {
      setProgressionState("error");
      setProgressionSuggestions([
        {
          name: "AI suggestions",
          reason:
            error instanceof Error ? error.message : AI_UNAVAILABLE_MESSAGE,
        },
      ]);
    }
  };

  const handlePlotSuggestedChord = (symbol: string) => {
    stopProgressionPlayback();
    plotChordBySymbol(symbol, true);
  };

  return (
    <div className="fretnot-root">
      <header className="fn-hero">
        <div className="fn-hero-inner">
          <p className="fn-eyebrow" style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
            <Guitar size={26} style={{ color: "var(--fn-brass)" }} />
            Guitar Studio
          </p>
          <p className="fn-subtitle">Guitar Fretboard Chord Explorer &amp; AI Coach</p>
        </div>

        <div className="fn-hero-actions">
          <button
            type="button"
            className={`fn-midi-toggle${mirrorMidi ? " active" : ""}`}
            aria-pressed={mirrorMidi}
            onClick={() => setMirrorMidi((prev) => !prev)}
            title="Listen to live MIDI keyboard chords and map playable guitar voicings onto the fretboard"
          >
            <span className="fn-midi-dot" aria-hidden="true" />
            Mirror Live MIDI
          </button>
        </div>
      </header>

      <div className="fn-workspace">
        <Fretboard
          selectedFrets={selectedFrets}
          onToggleFret={handleFretToggle}
          getBoardToneInfo={getBoardToneInfo}
          onPlayChord={handlePlayChord}
          onClear={handleClear}
          hasNotes={selectedNotes.length > 0}
          mirrorMidi={mirrorMidi}
          liveMidiLabel={liveMidiLabel}
        />

        <aside className="fn-detection-panel" aria-live="polite">
          <div className="fn-live-panel">
            <div className="fn-live-panel-header">
              <div className="fn-live-panel-title">
                <h2>Chord detection</h2>
                <span className="fn-tag">
                  {uniqueNotes.length} note{uniqueNotes.length === 1 ? "" : "s"}
                </span>
              </div>
              <button
                type="button"
                className="fn-ghost"
                style={{ padding: "0.35rem 0.72rem", fontSize: "0.76rem" }}
                onClick={handlePlayChord}
                disabled={selectedNotes.length === 0}
                title="Strum detected chord"
              >
                <Volume2 size={13} />
                Strum
              </button>
            </div>

            {detectedChords.length === 0 && !voicingAnchor ? (
              <p className="fn-muted">
                {selectedNotes.length === 0
                  ? "Tap the fretboard to start — chords and tone roles appear here instantly."
                  : "No chord match yet — add another note or use the Chord Builder below."}
              </p>
            ) : (
              <>
                <div className="fn-detected-chords">
                  {voicingAnchor && (
                    <span className="fn-detected-chord-label fn-detected-chord-label--primary">
                      {voicingAnchor.symbol}
                    </span>
                  )}
                  {(voicingAnchor
                    ? detectedChords.filter(
                        (name) => name !== voicingAnchor.symbol
                      )
                    : detectedChords
                  )
                    .slice(0, voicingAnchor ? 2 : 3)
                    .map((name, idx) => (
                      <span
                        key={name}
                        className={`fn-detected-chord-label${
                          !voicingAnchor && idx === 0
                            ? " fn-detected-chord-label--primary"
                            : ""
                        }`}
                      >
                        {name}
                      </span>
                    ))}
                </div>

                {currentVoicingMeta && (
                  <div className="fn-voicing-meta-row">
                    <span
                      className={`fn-voicing-badge fn-voicing-badge--${currentVoicingMeta.tier}`}
                      data-voicing-tier={currentVoicingMeta.tier}
                    >
                      {currentVoicingMeta.tier === "standard"
                        ? "Standard"
                        : "Alternate"}{" "}
                      · {currentVoicingMeta.label} ({currentVoicingIndex + 1}/
                      {alternateVoicings.length})
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  className="fn-alternate-btn"
                  onClick={handleAlternateFingering}
                  disabled={!hasAlternateFingering}
                  title={
                    hasAlternateFingering
                      ? "Cycle standard shapes first, then explore alternate playable voicings"
                      : "No alternate shape available for this voicing"
                  }
                >
                  <RefreshCw size={14} />
                  Alternate fingering
                  {alternateVoicings.length > 1 && currentVoicingIndex >= 0
                    ? ` (${currentVoicingIndex + 1} / ${alternateVoicings.length})`
                    : ""}
                </button>

                {toneLegendItems.length > 0 && (
                  <ul className="fn-tone-legend" aria-label="Chord tone colors">
                    {toneLegendItems.map((item) => (
                      <li key={item.shortLabel} className="fn-tone-legend-item">
                        <span
                          className={`fn-tone-legend-swatch ${toneRoleClassName(item.role)}`}
                          aria-hidden="true"
                        />
                        <span className="fn-tone-legend-label">
                          {item.shortLabel}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            {selectedNotes.length > 0 && (
              <ul className="fn-active-notes" aria-label="Active fretted notes">
                {selectedNotes.map((item, idx) => (
                  <li key={`${item.stringLabel}-${item.fret}-${idx}`}>
                    <span className="fn-note-chip">{item.note}</span>
                    <span className="fn-note-meta">
                      {item.stringLabel} · fret {item.fret}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Instant Voicing Presets */}
      <section className="fn-presets-card" aria-label="Instant Voicing Presets">
        <div className="fn-presets-header">
          <div className="fn-presets-title-group">
            <h3 className="fn-presets-title">
              <Sparkles size={16} style={{ color: "var(--fn-brass)" }} />
              Instant Voicing Presets
            </h3>
            <span className="fn-presets-hint">
              {studioKey} {activeScaleMeta.shortLabel}
            </span>
          </div>

          <div className="fn-presets-controls">
            <label className="fn-presets-key-label">
              <span>Key</span>
              <select
                aria-label="Guitar voicing presets key"
                className="fn-presets-key-select"
                value={studioKey}
                onChange={(e) => setStudioKey(e.target.value as VoicingKey)}
              >
                {VOICING_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>

            <select
              aria-label="Guitar voicing presets scale mode"
              className="fn-presets-key-select"
              value={studioScale}
              onChange={(e) => setStudioScale(e.target.value as StudioScaleMode)}
            >
              {STUDIO_SCALE_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <div
              className="fn-presets-pack-group"
              role="group"
              aria-label="Guitar voicing style pack"
            >
              {VOICING_STYLE_PACKS.map((pack) => {
                const active = voicingStylePack === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    aria-pressed={active}
                    className={`fn-presets-pack-btn${active ? " active" : ""}`}
                    onClick={() => setVoicingStylePack(pack.id)}
                  >
                    {pack.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="fn-presets-section">
          <div className="fn-presets-subhead">
            <span className="fn-presets-sublabel">
              Diatonic Scale Degrees (1–{voicingPalette.diatonic.length})
            </span>
            <span className="fn-presets-subhint">In-scale harmony ordered left to right</span>
          </div>
          <div className="fn-presets-grid fn-presets-grid--diatonic">
            {voicingPalette.diatonic.map((preset) => {
              const isActive =
                voicingAnchor?.symbol.toLowerCase() === preset.symbol.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`fn-preset-btn${isActive ? " active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectPreset(preset)}
                >
                  <span className="fn-preset-top">
                    <span className="fn-preset-label">{preset.label}</span>
                    <span className="fn-preset-roman">{preset.roman}</span>
                  </span>
                  <span className="fn-preset-vibe">{preset.vibe}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="fn-presets-section fn-presets-section--color">
          <div className="fn-presets-subhead">
            <span className="fn-presets-sublabel fn-presets-sublabel--color">
              Color &amp; Borrowed Chords
            </span>
            <span className="fn-presets-subhint">
              Passing, secondary dominants &amp; modal interchange
            </span>
          </div>
          <div className="fn-presets-grid fn-presets-grid--color">
            {voicingPalette.color.map((preset) => {
              const isActive =
                voicingAnchor?.symbol.toLowerCase() === preset.symbol.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`fn-preset-btn fn-preset-btn--color${isActive ? " active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectPreset(preset)}
                >
                  <span className="fn-preset-top">
                    <span className="fn-preset-label">{preset.label}</span>
                    <span className="fn-preset-roman fn-preset-roman--color">{preset.roman}</span>
                  </span>
                  <span className="fn-preset-vibe">{preset.vibe}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="fn-tools-row">
        <ChordBuilderControls
          rootNote={rootNote}
          chordQuality={chordQuality}
          chordError={chordError}
          voicingCount={alternateVoicings.length}
          currentVoicingIndex={currentVoicingIndex}
          hasAlternateFingering={hasAlternateFingering}
          hasNotes={selectedNotes.length > 0}
          onRootChange={setRootNote}
          onQualityChange={setChordQuality}
          onApplyChord={handleApplyChord}
          onAlternateFingering={handleAlternateFingering}
          onPlayChord={handlePlayChord}
        />

        <FretNotAiPanel
          hasActiveNotes={uniqueNotes.length > 0}
          hasAiKey={hasAiKey}
          insight={insight}
          insightTips={insightTips}
          insightState={insightState}
          practicePrompt={practicePrompt}
          practiceState={practiceState}
          progression={progression}
          playingIndex={playingProgIndex}
          progressionSuggestions={progressionSuggestions}
          progressionState={progressionState}
          onExplainChord={handleExplainChord}
          onPracticeIdea={handlePracticeIdea}
          onAddProgression={handleAddProgression}
          onSelectProgressionChord={handleSelectProgressionChord}
          onRemoveProgressionChord={handleRemoveProgressionChord}
          onClearProgression={handleClearProgression}
          onTogglePlayProgression={handleTogglePlayProgression}
          onSuggestNext={handleSuggestNext}
          onPlotSuggestedChord={handlePlotSuggestedChord}
        />
      </div>
    </div>
  );
}
