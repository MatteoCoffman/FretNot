import { create } from "zustand";
import type {
  ActiveNoteInfo,
  MidiAccessState,
  MidiDeviceInfo,
  MidiEvent,
  MidiListener,
} from "../engines/midi/types";

export type {
  ActiveNoteInfo,
  MidiAccessState,
  MidiDeviceInfo,
  MidiEvent,
  MidiListener,
};

export interface LiveMidiState {
  midiSupported: boolean;
  midiAccessState: MidiAccessState;
  devices: MidiDeviceInfo[];
  selectedDeviceId: string | null;
  sustainDown: boolean;
  heldNotes: Map<number, ActiveNoteInfo>;
  soundingNotes: Map<number, ActiveNoteInfo>;
  activeMidiNumbers: number[];
  lastEventTimestamp: number | null;

  setMidiSupported: (supported: boolean) => void;
  setMidiAccessState: (state: MidiAccessState) => void;
  setDevices: (devices: MidiDeviceInfo[]) => void;
  setSelectedDeviceId: (deviceId: string | null) => void;
  noteOn: (info: ActiveNoteInfo) => void;
  noteOff: (midi: number) => void;
  setSustainDown: (down: boolean) => void;
  clearAllNotes: () => void;
}

function sortedKeys(map: Map<number, ActiveNoteInfo>): number[] {
  return Array.from(map.keys()).sort((a, b) => a - b);
}

export const useLiveMidiStore = create<LiveMidiState>((set) => ({
  midiSupported:
    typeof navigator !== "undefined" &&
    typeof navigator.requestMIDIAccess === "function",
  midiAccessState: "idle",
  devices: [],
  selectedDeviceId: null,
  sustainDown: false,
  heldNotes: new Map<number, ActiveNoteInfo>(),
  soundingNotes: new Map<number, ActiveNoteInfo>(),
  activeMidiNumbers: [],
  lastEventTimestamp: null,

  setMidiSupported: (midiSupported) => set({ midiSupported }),

  setMidiAccessState: (midiAccessState) => set({ midiAccessState }),

  setDevices: (devices) =>
    set((state) => {
      const stillPresent =
        state.selectedDeviceId === null ||
        devices.some(
          (d) => d.id === state.selectedDeviceId && d.state === "connected"
        );
      return {
        devices,
        selectedDeviceId: stillPresent ? state.selectedDeviceId : null,
      };
    }),

  setSelectedDeviceId: (selectedDeviceId) => set({ selectedDeviceId }),

  noteOn: (info) =>
    set((state) => {
      const heldNotes = new Map(state.heldNotes);
      const soundingNotes = new Map(state.soundingNotes);
      const entry: ActiveNoteInfo = { ...info, sustained: false };
      heldNotes.set(info.midi, entry);
      soundingNotes.set(info.midi, entry);
      return {
        heldNotes,
        soundingNotes,
        activeMidiNumbers: sortedKeys(soundingNotes),
        lastEventTimestamp: info.timestamp,
      };
    }),

  noteOff: (midi) =>
    set((state) => {
      const heldNotes = new Map(state.heldNotes);
      const soundingNotes = new Map(state.soundingNotes);
      heldNotes.delete(midi);

      if (state.sustainDown) {
        const existing = soundingNotes.get(midi);
        if (existing) {
          soundingNotes.set(midi, { ...existing, sustained: true });
        }
      } else {
        soundingNotes.delete(midi);
      }

      return {
        heldNotes,
        soundingNotes,
        activeMidiNumbers: sortedKeys(soundingNotes),
      };
    }),

  setSustainDown: (down) =>
    set((state) => {
      if (down) {
        return { sustainDown: true };
      }
      const soundingNotes = new Map<number, ActiveNoteInfo>();
      for (const [midi, info] of state.heldNotes.entries()) {
        soundingNotes.set(midi, { ...info, sustained: false });
      }
      return {
        sustainDown: false,
        soundingNotes,
        activeMidiNumbers: sortedKeys(soundingNotes),
      };
    }),

  clearAllNotes: () =>
    set({
      sustainDown: false,
      heldNotes: new Map(),
      soundingNotes: new Map(),
      activeMidiNumbers: [],
    }),
}));
