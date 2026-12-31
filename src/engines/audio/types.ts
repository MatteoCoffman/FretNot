export type AudioChannel =
  | "piano"
  | "guitar"
  | "live"
  | "backing"
  | "preview"
  | "metronome"
  | (string & {});

export interface AudioEngineAPI {
  preload(): void;
  init(): Promise<void>;
  isReady(): boolean;
  isPianoSampleLoaded(): boolean;
  isGuitarSampleLoaded(): boolean;
  getCurrentTime(): number;
  noteOn(midi: number, vel?: number, channel?: AudioChannel): void;
  noteOff(midi: number, channel?: AudioChannel): void;
  scheduleNote(
    midi: number,
    timeSec: number,
    durationSec: number,
    vel?: number,
    channel?: AudioChannel
  ): void;
  playChord(
    midis: number[],
    durationSec?: number,
    arpeggiateMs?: number,
    channel?: AudioChannel
  ): void;
  setSustain(down: boolean): void;
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  startMetronome(bpm: number): void;
  stopMetronome(): void;
  isMetronomeRunning(): boolean;
  stopChannel(channel: AudioChannel): void;
  stopAll(): void;
}
