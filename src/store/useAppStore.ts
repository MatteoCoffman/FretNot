import { create } from "zustand";
import type {
  StudioScaleMode,
  VoicingKey,
  VoicingStylePackId,
} from "../engines/theory/voicingPresets";

export type TabId = "piano" | "songs" | "quizzer" | "fretnot" | "coach";

export interface PendingDrill {
  id: string;
  title: string;
  description: string;
  chords: string[];
  targetBpm?: number;
  mode?: "chords" | "progression" | "scale";
}

export interface KeyboardRange {
  startMidi: number;
  endMidi: number;
}

export interface AppState {
  activeTab: TabId;
  audioReady: boolean;
  audioMuted: boolean;
  volume: number;
  latencyOffsetMs: number;
  keyboardRange: KeyboardRange;
  metronomeOn: boolean;
  metronomeBpm: number;
  selectedChordSymbol: string | null;
  pendingDrill: PendingDrill | null;
  studioKey: VoicingKey;
  studioScale: StudioScaleMode;
  voicingStylePack: VoicingStylePackId;

  setActiveTab: (tab: TabId) => void;
  setAudioReady: (ready: boolean) => void;
  setAudioMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  setLatencyOffsetMs: (offsetMs: number) => void;
  setKeyboardRange: (range: KeyboardRange) => void;
  setMetronome: (on: boolean, bpm?: number) => void;
  setSelectedChordSymbol: (symbol: string | null) => void;
  setStudioKey: (key: VoicingKey) => void;
  setStudioScale: (scale: StudioScaleMode) => void;
  setVoicingStylePack: (pack: VoicingStylePackId) => void;
  launchDrill: (
    drill: Omit<PendingDrill, "id"> & { id?: string }
  ) => void;
  clearPendingDrill: () => void;
}

function getInitialKeyboardRange(): KeyboardRange {
  if (typeof window !== "undefined" && window.innerWidth >= 640 && window.innerWidth < 900) {
    return { startMidi: 48, endMidi: 84 }; // 37-key (3 octaves, C3–C6) on compact tablets/landscape phones
  }
  return { startMidi: 36, endMidi: 84 }; // 49-key (4 octaves, C2–C6) default on desktop & landscape
}

export const useAppStore = create<AppState>((set) => ({
  activeTab: "piano",
  audioReady: false,
  audioMuted: false,
  volume: 0.85,
  latencyOffsetMs: 0,
  keyboardRange: getInitialKeyboardRange(),
  metronomeOn: false,
  metronomeBpm: 90,
  selectedChordSymbol: null,
  pendingDrill: null,
  studioKey: "C",
  studioScale: "major",
  voicingStylePack: "jazz",

  setActiveTab: (activeTab) => set({ activeTab }),
  setAudioReady: (audioReady) => set({ audioReady }),
  setAudioMuted: (audioMuted) => set({ audioMuted }),
  setVolume: (volume) =>
    set({ volume: Math.max(0, Math.min(1, volume)) }),
  setLatencyOffsetMs: (latencyOffsetMs) =>
    set({ latencyOffsetMs: Math.max(-250, Math.min(250, latencyOffsetMs)) }),
  setKeyboardRange: (keyboardRange) => set({ keyboardRange }),
  setMetronome: (metronomeOn, bpm) =>
    set((state) => ({
      metronomeOn,
      metronomeBpm:
        bpm !== undefined
          ? Math.max(30, Math.min(240, Math.round(bpm)))
          : state.metronomeBpm,
    })),
  setSelectedChordSymbol: (selectedChordSymbol) =>
    set({ selectedChordSymbol }),
  setStudioKey: (studioKey) => set({ studioKey }),
  setStudioScale: (studioScale) => set({ studioScale }),
  setVoicingStylePack: (voicingStylePack) => set({ voicingStylePack }),
  launchDrill: (drill) =>
    set({
      pendingDrill: {
        ...drill,
        id: drill.id ?? `drill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      },
      activeTab: "quizzer",
    }),
  clearPendingDrill: () => set({ pendingDrill: null }),
}));
