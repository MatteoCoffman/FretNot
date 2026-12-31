import type { MidiDeviceInfo, MidiEvent } from "./types";

export interface WebMidiAdapterCallbacks {
  onMidiEvent: (event: MidiEvent) => void;
  onDevicesChange: (devices: MidiDeviceInfo[]) => void;
}

export function parseRawMidiMessage(
  data: Uint8Array | number[],
  timestamp: number,
  source: "midi" | "virtual" | "qwerty" = "midi"
): MidiEvent | null {
  if (!data || data.length < 2) return null;

  const status = data[0] ?? 0;
  const command = status & 0xf0;
  const channel = status & 0x0f;
  const data1 = data[1] ?? 0;
  const data2 = data[2] ?? 0;

  if (command === 0x90) {
    if (data2 === 0) {
      return {
        type: "noteoff",
        midi: data1,
        velocity: 0,
        rawVelocity: 0,
        timestamp,
        source,
        channel,
      };
    }
    return {
      type: "noteon",
      midi: data1,
      velocity: Math.min(1, data2 / 127),
      rawVelocity: data2,
      timestamp,
      source,
      channel,
    };
  }

  if (command === 0x80) {
    return {
      type: "noteoff",
      midi: data1,
      velocity: Math.min(1, data2 / 127),
      rawVelocity: data2,
      timestamp,
      source,
      channel,
    };
  }

  if (command === 0xb0 && data1 === 64) {
    return {
      type: "cc64",
      value: data2,
      sustainDown: data2 >= 64,
      timestamp,
      source,
      channel,
    };
  }

  return null;
}

export class WebMidiAdapter {
  private midiAccess: MIDIAccess | null = null;
  private selectedDeviceId: string | null = null;
  private callbacks: WebMidiAdapterCallbacks;
  private boundInputHandlers = new Map<string, (e: MIDIMessageEvent) => void>();

  constructor(callbacks: WebMidiAdapterCallbacks) {
    this.callbacks = callbacks;
  }

  isSupported(): boolean {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.requestMIDIAccess === "function"
    );
  }

  async init(): Promise<"ready" | "denied" | "unsupported"> {
    if (!this.isSupported()) {
      return "unsupported";
    }

    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess.onstatechange = () => {
        this.syncInputs();
      };
      this.syncInputs();
      return "ready";
    } catch {
      return "denied";
    }
  }

  selectDevice(deviceId: string | null): void {
    this.selectedDeviceId = deviceId;
    this.syncInputs();
  }

  private syncInputs(): void {
    if (!this.midiAccess) return;

    const devices: MidiDeviceInfo[] = [];

    for (const input of this.midiAccess.inputs.values()) {
      const state: "connected" | "disconnected" =
        input.state === "connected" ? "connected" : "disconnected";
      devices.push({
        id: input.id,
        name: input.name || "MIDI Input",
        manufacturer: input.manufacturer || "Unknown",
        state,
      });

      const shouldListen =
        state === "connected" &&
        (this.selectedDeviceId === null || this.selectedDeviceId === input.id);

      if (shouldListen) {
        if (!this.boundInputHandlers.has(input.id)) {
          const handler = (event: MIDIMessageEvent) => {
            if (!event.data) return;
            const ts =
              typeof event.timeStamp === "number" && event.timeStamp > 0
                ? event.timeStamp
                : performance.now();
            const parsed = parseRawMidiMessage(event.data, ts, "midi");
            if (parsed) {
              this.callbacks.onMidiEvent(parsed);
            }
          };
          input.onmidimessage = handler;
          this.boundInputHandlers.set(input.id, handler);
        }
      } else {
        input.onmidimessage = null;
        this.boundInputHandlers.delete(input.id);
      }
    }

    this.callbacks.onDevicesChange(devices);
  }

  dispose(): void {
    if (this.midiAccess) {
      this.midiAccess.onstatechange = null;
      for (const input of this.midiAccess.inputs.values()) {
        input.onmidimessage = null;
      }
    }
    this.boundInputHandlers.clear();
    this.midiAccess = null;
  }
}
