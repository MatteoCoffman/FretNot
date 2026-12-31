import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import { audioEngine } from "../audio/webAudioEngine";
import type {
  ActiveNoteInfo,
  MidiDeviceInfo,
  MidiEvent,
  MidiInputSource,
  MidiListener,
} from "./types";
import { parseRawMidiMessage, WebMidiAdapter } from "./webMidiAdapter";
import { VirtualMidiAdapter } from "./virtualMidiAdapter";

export type { ActiveNoteInfo, MidiDeviceInfo, MidiEvent, MidiListener };

export class MidiEngine {
  private webMidi: WebMidiAdapter;
  private virtualMidi: VirtualMidiAdapter;
  private listeners = new Set<MidiListener>();
  private initialized = false;
  private audioPassthrough = true;

  constructor() {
    this.webMidi = new WebMidiAdapter({
      onMidiEvent: (event) => this.dispatchEvent(event),
      onDevicesChange: (devices) => {
        useLiveMidiStore.getState().setDevices(devices);
      },
    });
    this.virtualMidi = new VirtualMidiAdapter((event) =>
      this.dispatchEvent(event)
    );
  }

  async init(): Promise<void> {
    const store = useLiveMidiStore.getState();
    const supported = this.webMidi.isSupported();
    store.setMidiSupported(supported);

    this.virtualMidi.attachQwerty();

    if (this.initialized && store.midiAccessState === "ready") {
      return;
    }

    this.initialized = true;
    const result = await this.webMidi.init();
    store.setMidiAccessState(result);
  }

  subscribe(listener: MidiListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setAudioPassthrough(enabled: boolean): void {
    this.audioPassthrough = enabled;
  }

  getQwertyBaseOctave(): number {
    return this.virtualMidi.getBaseOctave();
  }

  setQwertyBaseOctave(octave: number): void {
    this.virtualMidi.setBaseOctave(octave);
  }

  onQwertyOctaveChange(fn: (octave: number) => void): () => void {
    return this.virtualMidi.onOctaveChange(fn);
  }

  triggerVirtualNoteOn(midi: number, vel = 0.85): void {
    this.virtualMidi.triggerNoteOn(midi, vel, "virtual");
  }

  triggerVirtualNoteOff(midi: number): void {
    this.virtualMidi.triggerNoteOff(midi, "virtual");
  }

  setVirtualSustain(down: boolean): void {
    this.virtualMidi.setSustain(down, "virtual");
  }

  selectDevice(deviceId: string | null): void {
    useLiveMidiStore.getState().setSelectedDeviceId(deviceId);
    this.webMidi.selectDevice(deviceId);
  }

  handleRawMidiMessage(
    data: Uint8Array | number[],
    timestamp?: number,
    source: MidiInputSource = "midi"
  ): MidiEvent | null {
    const ts =
      timestamp ??
      (typeof performance !== "undefined" ? performance.now() : Date.now());
    const parsed = parseRawMidiMessage(data, ts, source);
    if (parsed) {
      this.dispatchEvent(parsed);
    }
    return parsed;
  }

  panic(): void {
    useLiveMidiStore.getState().clearAllNotes();
    audioEngine.setSustain(false);
    audioEngine.stopAll();
  }

  private dispatchEvent(event: MidiEvent): void {
    const store = useLiveMidiStore.getState();

    if (event.type === "noteon") {
      store.noteOn({
        midi: event.midi,
        velocity: event.velocity,
        rawVelocity: event.rawVelocity,
        timestamp: event.timestamp,
        sustained: false,
        source: event.source,
      });
      if (this.audioPassthrough) {
        audioEngine.noteOn(event.midi, event.velocity, "live");
      }
    } else if (event.type === "noteoff") {
      store.noteOff(event.midi);
      if (this.audioPassthrough) {
        audioEngine.noteOff(event.midi, "live");
      }
    } else if (event.type === "cc64") {
      store.setSustainDown(event.sustainDown);
      if (this.audioPassthrough) {
        audioEngine.setSustain(event.sustainDown);
      }
    }

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber exceptions so other consumers keep receiving MIDI
      }
    }
  }

  dispose(): void {
    this.webMidi.dispose();
    this.virtualMidi.detachQwerty();
    this.listeners.clear();
    this.initialized = false;
  }
}

export const midiEngine = new MidiEngine();
