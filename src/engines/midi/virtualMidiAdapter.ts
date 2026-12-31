import type { MidiEvent, MidiInputSource } from "./types";

// Lower row (Z-M): C to B of baseOctave, Comma = C of baseOctave+1
// Upper row (Q-P): C of baseOctave+1 to E of baseOctave+2
const QWERTY_OFFSETS: Record<string, number> = {
  KeyZ: 0,
  KeyS: 1,
  KeyX: 2,
  KeyD: 3,
  KeyC: 4,
  KeyV: 5,
  KeyG: 6,
  KeyB: 7,
  KeyH: 8,
  KeyN: 9,
  KeyJ: 10,
  KeyM: 11,
  Comma: 12,

  KeyQ: 12,
  Digit2: 13,
  KeyW: 14,
  Digit3: 15,
  KeyE: 16,
  KeyR: 17,
  Digit5: 18,
  KeyT: 19,
  Digit6: 20,
  KeyY: 21,
  Digit7: 22,
  KeyU: 23,
  KeyI: 24,
  Digit9: 25,
  KeyO: 26,
  Digit0: 27,
  KeyP: 28,
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined") return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

function nowTimestamp(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function normalizeVel(vel?: number): { norm: number; raw: number } {
  if (vel === undefined || !Number.isFinite(vel)) {
    return { norm: 0.85, raw: 108 };
  }
  if (vel <= 0) return { norm: 0, raw: 0 };
  if (vel <= 1) {
    return { norm: vel, raw: Math.max(1, Math.min(127, Math.round(vel * 127))) };
  }
  const raw = Math.min(127, Math.round(vel));
  return { norm: raw / 127, raw };
}

export class VirtualMidiAdapter {
  private onMidiEvent: (event: MidiEvent) => void;
  private baseOctave = 3; // C3 = MIDI 48 (Z = C3, Q = C4)
  private pressedKeys = new Map<string, number>();
  private shiftSustainDown = false;
  private qwertyAttached = false;
  private octaveListeners = new Set<(octave: number) => void>();

  constructor(onMidiEvent: (event: MidiEvent) => void) {
    this.onMidiEvent = onMidiEvent;
  }

  getBaseOctave(): number {
    return this.baseOctave;
  }

  setBaseOctave(octave: number): void {
    this.baseOctave = Math.max(1, Math.min(6, Math.round(octave)));
    this.octaveListeners.forEach((fn) => fn(this.baseOctave));
  }

  onOctaveChange(fn: (octave: number) => void): () => void {
    this.octaveListeners.add(fn);
    return () => this.octaveListeners.delete(fn);
  }

  triggerNoteOn(
    midi: number,
    vel = 0.85,
    source: MidiInputSource = "virtual"
  ): void {
    const clampedMidi = Math.max(0, Math.min(127, Math.round(midi)));
    const { norm, raw } = normalizeVel(vel);
    const timestamp = nowTimestamp();

    if (raw === 0) {
      this.onMidiEvent({
        type: "noteoff",
        midi: clampedMidi,
        velocity: 0,
        rawVelocity: 0,
        timestamp,
        source,
        channel: 0,
      });
      return;
    }

    this.onMidiEvent({
      type: "noteon",
      midi: clampedMidi,
      velocity: norm,
      rawVelocity: raw,
      timestamp,
      source,
      channel: 0,
    });
  }

  triggerNoteOff(midi: number, source: MidiInputSource = "virtual"): void {
    const clampedMidi = Math.max(0, Math.min(127, Math.round(midi)));
    this.onMidiEvent({
      type: "noteoff",
      midi: clampedMidi,
      velocity: 0,
      rawVelocity: 0,
      timestamp: nowTimestamp(),
      source,
      channel: 0,
    });
  }

  setSustain(down: boolean, source: MidiInputSource = "virtual"): void {
    this.onMidiEvent({
      type: "cc64",
      value: down ? 127 : 0,
      sustainDown: down,
      timestamp: nowTimestamp(),
      source,
      channel: 0,
    });
  }

  attachQwerty(): void {
    if (typeof window === "undefined" || this.qwertyAttached) return;
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
    this.qwertyAttached = true;
  }

  detachQwerty(): void {
    if (typeof window === "undefined" || !this.qwertyAttached) return;
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    this.qwertyAttached = false;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableElement(event.target)) return;

    // Hold Shift as a sustain pedal so laptop keyboards can roll 4+ note chords
    // without hitting hardware matrix key-rollover / ghosting limits.
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      if (!this.shiftSustainDown) {
        this.shiftSustainDown = true;
        this.setSustain(true, "qwerty");
      }
      return;
    }

    if (event.code === "Minus" || event.code === "BracketLeft") {
      this.setBaseOctave(this.baseOctave - 1);
      return;
    }
    if (event.code === "Equal" || event.code === "BracketRight") {
      this.setBaseOctave(this.baseOctave + 1);
      return;
    }

    const offset = QWERTY_OFFSETS[event.code];
    if (offset === undefined) return;
    if (this.pressedKeys.has(event.code)) return;

    const midi = (this.baseOctave + 1) * 12 + offset;
    if (midi < 0 || midi > 127) return;

    this.pressedKeys.set(event.code, midi);
    this.triggerNoteOn(midi, 0.82, "qwerty");
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      if (this.shiftSustainDown) {
        this.shiftSustainDown = false;
        this.setSustain(false, "qwerty");
      }
      return;
    }

    const midi = this.pressedKeys.get(event.code);
    if (midi === undefined) return;
    this.pressedKeys.delete(event.code);
    this.triggerNoteOff(midi, "qwerty");
  };

  private handleWindowBlur = (): void => {
    for (const midi of this.pressedKeys.values()) {
      this.triggerNoteOff(midi, "qwerty");
    }
    this.pressedKeys.clear();
    if (this.shiftSustainDown) {
      this.shiftSustainDown = false;
      this.setSustain(false, "qwerty");
    }
  };
}
