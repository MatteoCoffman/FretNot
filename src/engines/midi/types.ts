export type MidiAccessState = "idle" | "ready" | "denied" | "unsupported";

export type MidiInputSource = "midi" | "virtual" | "qwerty";

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: "connected" | "disconnected";
}

export interface ActiveNoteInfo {
  midi: number;
  velocity: number; // normalized 0..1
  rawVelocity: number; // 0..127
  timestamp: number; // DOMHighResTimeStamp
  sustained: boolean;
  source: MidiInputSource;
}

export type MidiEvent =
  | {
      type: "noteon";
      midi: number;
      velocity: number; // normalized 0..1
      rawVelocity: number; // 1..127
      timestamp: number;
      source: MidiInputSource;
      channel: number;
    }
  | {
      type: "noteoff";
      midi: number;
      velocity: number;
      rawVelocity: number;
      timestamp: number;
      source: MidiInputSource;
      channel: number;
    }
  | {
      type: "cc64";
      value: number; // 0..127
      sustainDown: boolean;
      timestamp: number;
      source: MidiInputSource;
      channel: number;
    };

export type MidiListener = (event: MidiEvent) => void;
