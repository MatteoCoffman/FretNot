import { CacheStorage, Soundfont, SplendidGrandPiano } from "smplr";
import { useAppStore } from "../../store/useAppStore";
import type { AudioChannel, AudioEngineAPI } from "./types";

function getSmplrStorage(): CacheStorage | undefined {
  if (typeof window !== "undefined" && "caches" in window) {
    return new CacheStorage("fretnot-smplr-v2");
  }
  return undefined;
}

// 24 evenly-spaced concert grand samples across all 88 keys on the rich MF layer.
// Loads ~12x faster than the default ~300-file 5-layer bundle (critical for instant mobile playback)
// while smplr smoothly pitch-shifts intermediate semitones and gainOffset preserves full dynamics.
const LEAN_PIANO_NOTES_TO_LOAD = {
  notes: [
    27, 31, 35, 38, 41, 45, 48, 52, 55, 59, 62, 65,
    69, 72, 76, 79, 83, 86, 90, 93, 96, 100, 103, 107,
  ],
  velocityRange: [85, 100] as [number, number],
};

interface SynthVoice {
  stop: (releaseSec?: number) => void;
  sustained: boolean;
}

interface SmplrStopFn {
  (): void;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function normalizeVelocity(vel?: number): number {
  if (vel === undefined || !Number.isFinite(vel)) return 0.8;
  if (vel <= 0) return 0;
  if (vel <= 1) return vel;
  return Math.min(1, vel / 127);
}

function velocityToMidiByte(vel?: number): number {
  const norm = normalizeVelocity(vel);
  return Math.max(1, Math.min(127, Math.round(norm * 127)));
}

/**
 * Generates an in-tune Karplus-Strong plucked acoustic guitar string AudioBuffer.
 * Uses fractional-delay interpolation compensated for the 0.5-sample averaging filter
 * delay so intonation stays accurate up to high guitar frets.
 */
function createPluckedStringBuffer(
  ctx: AudioContext,
  freq: number,
  velNorm: number,
  totalSec: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * totalSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Compensate for 0.5-sample phase delay of the two-point averaging filter
  const exactPeriod = Math.max(4, sampleRate / freq - 0.5);
  const delayLen = Math.ceil(exactPeriod) + 2;
  const ring = new Float32Array(delayLen);

  // Warm finger/pick pluck excitation: filtered white noise blended with soft fundamental
  let noiseLp = 0;
  const brightness = 0.28 + velNorm * 0.48;
  const initSamples = Math.min(delayLen, Math.ceil(exactPeriod));
  for (let i = 0; i < initSamples; i++) {
    const white = Math.random() * 2 - 1;
    noiseLp = noiseLp + brightness * (white - noiseLp);
    const fundamental = Math.sin((2 * Math.PI * i) / exactPeriod) * 0.3;
    // Slight pluck position comb-like shaping for acoustic guitar warmth
    ring[i] = (noiseLp * 0.78 + fundamental) * (0.65 + velNorm * 0.35);
  }

  // Frequency-aware string damping: lower strings sustain longer, higher frets decay faster
  const damping = Math.min(0.9972, Math.max(0.988, 0.9966 - (freq - 82) * 0.0000055));
  let writeIdx = initSamples % delayLen;
  let prevOut = 0;

  for (let n = 0; n < length; n++) {
    if (n < initSamples) {
      // Initial pluck burst with gentle 2ms fade-in to prevent digital click
      const attack = Math.min(1, n / Math.max(1, sampleRate * 0.002));
      const val = ring[n] * attack;
      data[n] = val;
      prevOut = val;
      continue;
    }

    let readPos = writeIdx - exactPeriod;
    while (readPos < 0) readPos += delayLen;
    const idx0 = Math.floor(readPos) % delayLen;
    const idx1 = (idx0 + 1) % delayLen;
    const frac = readPos - Math.floor(readPos);

    const delayed = ring[idx0] * (1 - frac) + ring[idx1] * frac;
    const filtered = 0.5 * (delayed + prevOut) * damping;
    prevOut = filtered;

    ring[writeIdx] = filtered;
    writeIdx = (writeIdx + 1) % delayLen;
    data[n] = filtered;
  }

  return buffer;
}

export class WebAudioEngine implements AudioEngineAPI {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private piano: SplendidGrandPiano | null = null;
  private pianoLoaded = false;
  private pianoLoading = false;
  private pianoLoadFailed = false;
  private pianoLoadPromise: Promise<void> | null = null;
  private guitar: Soundfont | null = null;
  private guitarLoaded = false;
  private guitarLoading = false;
  private guitarLoadFailed = false;
  private guitarLoadPromise: Promise<void> | null = null;
  private ready = false;
  private iosUnlocked = false;
  private volume = 0.85;
  private muted = false;
  private sustainDown = false;

  // Active voices keyed by `${channel}:${midi}`
  private activeSynthVoices = new Map<string, SynthVoice>();
  private activeSmplrStops = new Map<string, { stop: SmplrStopFn; sustained: boolean }>();
  // Scheduled one-shot voices (e.g. chord previews / guitar strums) grouped by channel
  private scheduledVoicesByChannel = new Map<AudioChannel, Set<() => void>>();
  private channelGeneration = new Map<AudioChannel, number>();
  // Tracks active noteOn tokens so async first-note startup never gets stuck if key released early
  private heldKeyTokens = new Map<string, number>();
  private nextKeyToken = 1;

  // Metronome scheduler state
  private metronomeTimer: ReturnType<typeof setInterval> | null = null;
  private metronomeBpm = 90;
  private metronomeBeat = 0;
  private nextMetroTime = 0;

  private isEffectivelyMuted(): boolean {
    return this.muted || this.volume <= 0.001;
  }

  private getEffectiveGain(): number {
    if (this.isEffectivelyMuted()) return 0;
    // Perceptual curve so low slider positions taper smoothly down to true 0.0 silence
    return Math.pow(this.volume, 1.6);
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const target = this.getEffectiveGain();
    this.masterGain.gain.cancelScheduledValues(now);
    if (target === 0) {
      this.masterGain.gain.setValueAtTime(0, now);
      this.masterGain.gain.value = 0;
    } else if (this.ctx.state !== "running") {
      this.masterGain.gain.setValueAtTime(target, now);
      this.masterGain.gain.value = target;
    } else {
      this.masterGain.gain.setTargetAtTime(target, now, 0.015);
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.getEffectiveGain();
      this.masterGain.connect(this.ctx.destination);
    }

    return this.ctx;
  }

  private ensurePianoInstrumentLoading(): void {
    if (this.piano || this.pianoLoading || !this.ctx || !this.masterGain) {
      return;
    }
    this.pianoLoading = true;
    this.pianoLoadFailed = false;
    try {
      const storage = getSmplrStorage();
      const piano = new SplendidGrandPiano(this.ctx, {
        destination: this.masterGain,
        decayTime: 0.5,
        notesToLoad: LEAN_PIANO_NOTES_TO_LOAD,
        ...(storage ? { storage } : {}),
      });
      this.piano = piano;
      this.pianoLoadPromise = piano.load
        .then(() => {
          this.pianoLoaded = true;
          this.pianoLoading = false;
          // Stagger guitar preload after piano finishes so mobile isn't decoding both at once
          this.ensureGuitarInstrumentLoading();
        })
        .catch(() => {
          this.pianoLoaded = false;
          this.pianoLoading = false;
          this.pianoLoadFailed = true;
          this.ensureGuitarInstrumentLoading();
        });
    } catch {
      this.pianoLoading = false;
      this.pianoLoadFailed = true;
    }
  }

  private ensureGuitarInstrumentLoading(): void {
    if (this.guitar || this.guitarLoading || !this.ctx || !this.masterGain) {
      return;
    }
    this.guitarLoading = true;
    this.guitarLoadFailed = false;
    try {
      const storage = getSmplrStorage();
      const guitar = new Soundfont(this.ctx, {
        instrument: "acoustic_guitar_nylon",
        destination: this.masterGain,
        ...(storage ? { storage } : {}),
      });
      this.guitar = guitar;
      this.guitarLoadPromise = guitar.load
        .then(() => {
          this.guitarLoaded = true;
          this.guitarLoading = false;
        })
        .catch(() => {
          this.guitarLoaded = false;
          this.guitarLoading = false;
          this.guitarLoadFailed = true;
        });
    } catch {
      this.guitarLoading = false;
      this.guitarLoadFailed = true;
    }
  }

  /**
   * Synchronously unlocks Web Audio on iOS Safari / mobile browsers by calling
   * ctx.resume() and firing a silent 1-sample buffer inside the user gesture
   * call stack (touchstart / touchend / pointerdown / click / keydown).
   */
  unlockSync(): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    this.ensurePianoInstrumentLoading();

    const state = ctx.state as string;
    if (state === "suspended" || state === "interrupted") {
      void ctx
        .resume()
        .then(() => {
          this.ready = ctx.state === "running";
          if (this.ready) {
            useAppStore.getState().setAudioReady(true);
          }
        })
        .catch(() => undefined);
    } else if (state === "running") {
      this.ready = true;
      useAppStore.getState().setAudioReady(true);
    }

    if (!this.iosUnlocked) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
        this.iosUnlocked = true;
      } catch {
        // Ignore if context cannot create buffer yet
      }
    }
  }

  /**
   * Executes synchronously when the AudioContext is running and the target
   * instrument is already loaded (or failed offline). On cold startup / first
   * tap right after a refresh, unlocks iOS Safari audio synchronously and waits
   * briefly for ctx.resume() + the in-flight sample decode so Note #1 plays
   * immediately on Tap #1 with the exact same sampled tone.
   */
  private runWhenInstrumentReady(
    kind: "piano" | "guitar",
    fn: (ctx: AudioContext, waitedMs: number) => void
  ): void {
    this.unlockSync();
    if (kind === "guitar") {
      this.ensureGuitarInstrumentLoading();
    }
    const ctx = this.ctx;
    if (!ctx || this.isEffectivelyMuted()) return;

    const isLoadedOrFailed =
      kind === "guitar"
        ? this.guitarLoaded || this.guitarLoadFailed
        : this.pianoLoaded || this.pianoLoadFailed;

    // Fast synchronous zero-latency path for all normal playing
    if (ctx.state === "running" && isLoadedOrFailed) {
      fn(ctx, 0);
      return;
    }

    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const waitTasks: Promise<unknown>[] = [];

    const state = ctx.state as string;
    if (state === "suspended" || state === "interrupted") {
      // Never hang if mobile Safari waits for touchend to resolve resume()
      waitTasks.push(
        Promise.race([
          ctx
            .resume()
            .then(() => {
              this.ready = ctx.state === "running";
              if (this.ready) {
                useAppStore.getState().setAudioReady(true);
              }
            })
            .catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 140)),
        ])
      );
    }

    const loadPromise =
      kind === "guitar" ? this.guitarLoadPromise : this.pianoLoadPromise;
    if (!isLoadedOrFailed && loadPromise) {
      waitTasks.push(
        Promise.race([
          loadPromise,
          new Promise<void>((resolve) => setTimeout(resolve, 1800)),
        ])
      );
    }

    void Promise.allSettled(waitTasks).then(() => {
      if (this.isEffectivelyMuted()) return;
      if ((ctx.state as string) !== "running") {
        void ctx.resume().catch(() => undefined);
      }
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      fn(ctx, Math.max(0, now - startedAt));
    });
  }

  /**
   * Eagerly create the AudioContext (suspended) and start fetching/decoding
   * both SplendidGrandPiano and acoustic_guitar_nylon Soundfont samples on page
   * load so the very first note played already uses the real sampled tone.
   */
  preload(): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    // Load lean piano first (~24 files) for instant first-tap readiness; guitar staggers right after
    this.ensurePianoInstrumentLoading();
  }

  async init(): Promise<void> {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    this.ensurePianoInstrumentLoading();

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        // Autoplay policy may wait for user gesture
      }
    }

    this.ready = ctx.state === "running";
    if (this.ready) {
      useAppStore.getState().setAudioReady(true);
    }

    // If samples are still finishing decode (e.g. instant click right after reload),
    // wait briefly so async callers (like FretNot click) get the real sampled tone
    // without ever blocking if offline.
    const pendingLoads: Promise<void>[] = [];
    if (!this.pianoLoaded && this.pianoLoadPromise) {
      pendingLoads.push(this.pianoLoadPromise);
    }
    if (!this.guitarLoaded && this.guitarLoadPromise) {
      pendingLoads.push(this.guitarLoadPromise);
    }
    if (pendingLoads.length > 0) {
      await Promise.race([
        Promise.allSettled(pendingLoads),
        new Promise<void>((resolve) => setTimeout(resolve, 650)),
      ]);
    }
  }

  private ensureContextSync(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      void this.init();
    } else if (this.ctx.state === "suspended") {
      void this.ctx.resume().then(() => {
        this.ready = this.ctx?.state === "running";
        if (this.ready) {
          useAppStore.getState().setAudioReady(true);
        }
      });
    }
    return this.ctx;
  }

  isReady(): boolean {
    return this.ready || (this.ctx !== null && this.ctx.state === "running");
  }

  isPianoSampleLoaded(): boolean {
    return this.pianoLoaded;
  }

  isGuitarSampleLoaded(): boolean {
    return this.guitarLoaded;
  }

  getCurrentTime(): number {
    if (this.ctx) {
      return this.ctx.currentTime;
    }
    return typeof performance !== "undefined" ? performance.now() / 1000 : Date.now() / 1000;
  }

  private voiceKey(midi: number, channel: AudioChannel): string {
    return `${channel}:${midi}`;
  }

  private startFallbackSynth(
    midi: number,
    timeSec: number,
    velNorm: number,
    durationSec?: number
  ): SynthVoice | null {
    const ctx = this.ctx;
    const dest = this.masterGain;
    if (!ctx || !dest) return null;

    const now = Math.max(ctx.currentTime, timeSec);
    const freq = midiToFreq(midi);

    const oscFundamental = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const oscWarmth = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    oscFundamental.type = "triangle";
    oscFundamental.frequency.setValueAtTime(freq, now);

    oscHarmonic.type = "sine";
    oscHarmonic.frequency.setValueAtTime(freq * 2, now);

    oscWarmth.type = "sine";
    oscWarmth.frequency.setValueAtTime(freq * 3, now);

    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.22 * velNorm;
    const warmthGain = ctx.createGain();
    warmthGain.gain.value = 0.06 * velNorm;

    filter.type = "lowpass";
    const brightness = 900 + velNorm * 3800;
    filter.frequency.setValueAtTime(Math.min(12000, brightness), now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 2.2),
      now + 1.4
    );
    filter.Q.value = 0.8;

    const peakGain = Math.max(0.02, velNorm * 0.28);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.45, now + 0.28);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 4.2);

    oscFundamental.connect(filter);
    oscHarmonic.connect(harmGain);
    harmGain.connect(filter);
    oscWarmth.connect(warmthGain);
    warmthGain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    oscFundamental.start(now);
    oscHarmonic.start(now);
    oscWarmth.start(now);

    let stopped = false;
    const stop = (releaseSec = 0.22) => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      try {
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec);
        const endAt = t + releaseSec + 0.03;
        oscFundamental.stop(endAt);
        oscHarmonic.stop(endAt);
        oscWarmth.stop(endAt);
      } catch {
        // Ignore already stopped oscillators
      }
    };

    if (durationSec !== undefined && durationSec > 0) {
      const releaseStart = now + durationSec;
      const releaseDur = 0.24;
      env.gain.setValueAtTime(Math.max(0.0001, peakGain * 0.35), releaseStart);
      env.gain.exponentialRampToValueAtTime(0.0001, releaseStart + releaseDur);
      const endAt = releaseStart + releaseDur + 0.03;
      oscFundamental.stop(endAt);
      oscHarmonic.stop(endAt);
      oscWarmth.stop(endAt);
    }

    return { stop, sustained: false };
  }

  private startFallbackGuitarPluck(
    midi: number,
    timeSec: number,
    velNorm: number,
    durationSec?: number
  ): SynthVoice | null {
    const ctx = this.ctx;
    const dest = this.masterGain;
    if (!ctx || !dest) return null;

    const now = Math.max(ctx.currentTime, timeSec);
    const freq = midiToFreq(midi);
    const naturalRingSec = durationSec !== undefined ? Math.min(3.5, durationSec + 0.65) : 2.6;

    const buffer = createPluckedStringBuffer(ctx, freq, velNorm, naturalRingSec);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    // Warm acoustic guitar body resonance (woody ~210 Hz bump) + gentle top-end rolloff
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = "peaking";
    bodyFilter.frequency.setValueAtTime(215, now);
    bodyFilter.Q.setValueAtTime(1.4, now);
    bodyFilter.gain.setValueAtTime(3.2, now);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = "lowpass";
    const startCutoff = Math.min(6800, 1800 + velNorm * 3600);
    toneFilter.frequency.setValueAtTime(startCutoff, now);
    toneFilter.frequency.exponentialRampToValueAtTime(
      Math.max(700, freq * 3.1),
      now + 0.9
    );
    toneFilter.Q.setValueAtTime(0.7, now);

    const env = ctx.createGain();
    const peakGain = Math.max(0.05, velNorm * 0.62);
    env.gain.setValueAtTime(peakGain, now);

    source.connect(bodyFilter);
    bodyFilter.connect(toneFilter);
    toneFilter.connect(env);
    env.connect(dest);

    source.start(now);

    let stopped = false;
    const stop = (releaseSec = 0.14) => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      try {
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + releaseSec);
        source.stop(t + releaseSec + 0.02);
      } catch {
        // Ignore already stopped buffer source
      }
    };

    if (durationSec !== undefined && durationSec > 0) {
      const releaseStart = now + durationSec;
      const releaseDur = 0.35;
      env.gain.setValueAtTime(peakGain, releaseStart);
      env.gain.exponentialRampToValueAtTime(0.0001, releaseStart + releaseDur);
      source.stop(releaseStart + releaseDur + 0.03);
    }

    return { stop, sustained: false };
  }

  noteOn(midi: number, vel = 0.85, channel: AudioChannel = "live"): void {
    const velNorm = normalizeVelocity(vel);
    if (velNorm <= 0) {
      this.noteOff(midi, channel);
      return;
    }

    const key = this.voiceKey(midi, channel);
    const token = this.nextKeyToken++;
    this.heldKeyTokens.set(key, token);
    const kind: "piano" | "guitar" = channel === "guitar" ? "guitar" : "piano";

    this.runWhenInstrumentReady(kind, (ctx) => {
      const stillHeld = this.heldKeyTokens.get(key) === token;
      const autoDuration = stillHeld || this.sustainDown ? undefined : 0.48;

      // Stop any previous instance of this note on the same channel
      this.releaseVoiceImmediate(key, 0.05);

      if (channel === "guitar") {
        if (this.guitar && this.guitarLoaded) {
          try {
            const stopFn = this.guitar.start({
              note: midi,
              velocity: velocityToMidiByte(velNorm),
              time: ctx.currentTime,
              ...(autoDuration ? { duration: autoDuration } : {}),
            });
            if (!autoDuration) {
              this.activeSmplrStops.set(key, { stop: stopFn, sustained: false });
            }
            return;
          } catch {
            // Fall through to Karplus-Strong guitar pluck
          }
        }
        const voice = this.startFallbackGuitarPluck(midi, ctx.currentTime, velNorm, autoDuration);
        if (voice && !autoDuration) {
          this.activeSynthVoices.set(key, voice);
        }
        return;
      }

      const channelScale = channel === "backing" ? 0.72 : 1;
      const scaledVel = Math.min(1, velNorm * channelScale);

      if (this.piano && this.pianoLoaded) {
        try {
          const stopFn = this.piano.start({
            note: midi,
            velocity: 92, // Targets loaded MF concert grand layer cleanly
            gainOffset: Math.max(0.22, scaledVel * 1.12),
            time: ctx.currentTime,
            ...(autoDuration ? { duration: autoDuration } : {}),
          });
          if (!autoDuration) {
            this.activeSmplrStops.set(key, { stop: stopFn, sustained: false });
          }
          return;
        } catch {
          // Fallback to synth below
        }
      }

      const voice = this.startFallbackSynth(midi, ctx.currentTime, scaledVel, autoDuration);
      if (voice && !autoDuration) {
        this.activeSynthVoices.set(key, voice);
      }
    });
  }

  private releaseVoiceImmediate(key: string, releaseSec = 0.2): void {
    const smplrEntry = this.activeSmplrStops.get(key);
    if (smplrEntry) {
      try {
        smplrEntry.stop();
      } catch {
        // ignore
      }
      this.activeSmplrStops.delete(key);
    }
    const synthEntry = this.activeSynthVoices.get(key);
    if (synthEntry) {
      synthEntry.stop(releaseSec);
      this.activeSynthVoices.delete(key);
    }
  }

  noteOff(midi: number, channel: AudioChannel = "live"): void {
    const key = this.voiceKey(midi, channel);
    this.heldKeyTokens.delete(key);
    if (this.sustainDown && (channel === "live" || channel === "piano")) {
      const smplrEntry = this.activeSmplrStops.get(key);
      if (smplrEntry) smplrEntry.sustained = true;
      const synthEntry = this.activeSynthVoices.get(key);
      if (synthEntry) synthEntry.sustained = true;
      return;
    }
    this.releaseVoiceImmediate(key, channel === "guitar" ? 0.14 : 0.22);
  }

  private trackScheduledStop(
    channel: AudioChannel,
    stopFn: () => void,
    ttlMs: number
  ): void {
    let bucket = this.scheduledVoicesByChannel.get(channel);
    if (!bucket) {
      bucket = new Set();
      this.scheduledVoicesByChannel.set(channel, bucket);
    }
    const wrapped = () => {
      bucket?.delete(wrapped);
      try {
        stopFn();
      } catch {
        // ignore
      }
    };
    bucket.add(wrapped);
    setTimeout(() => {
      bucket?.delete(wrapped);
    }, Math.max(200, ttlMs));
  }

  scheduleNote(
    midi: number,
    timeSec: number,
    durationSec: number,
    vel = 0.75,
    channel: AudioChannel = "backing"
  ): void {
    const velNorm = normalizeVelocity(vel);
    if (velNorm <= 0) return;

    const dur = Math.max(0.05, durationSec);
    const kind: "piano" | "guitar" = channel === "guitar" ? "guitar" : "piano";
    const expectedGen = this.channelGeneration.get(channel) ?? 0;

    this.runWhenInstrumentReady(kind, (ctx, waitedMs) => {
      if ((this.channelGeneration.get(channel) ?? 0) !== expectedGen) return;

      const startAt = waitedMs > 0 ? ctx.currentTime + 0.01 : Math.max(ctx.currentTime, timeSec);
      const ttlMs = (Math.max(0, startAt - ctx.currentTime) + dur + 1.0) * 1000;

      if (channel === "guitar") {
        if (this.guitar && this.guitarLoaded) {
          try {
            const stopFn = this.guitar.start({
              note: midi,
              velocity: velocityToMidiByte(velNorm),
              time: startAt,
              duration: dur,
            });
            this.trackScheduledStop(channel, stopFn, ttlMs);
            return;
          } catch {
            // Fall through to Karplus-Strong guitar pluck
          }
        }
        const voice = this.startFallbackGuitarPluck(midi, startAt, velNorm, dur);
        if (voice) {
          this.trackScheduledStop(channel, () => voice.stop(0.1), ttlMs);
        }
        return;
      }

      const channelScale = channel === "backing" ? 0.72 : 1;
      const scaledVel = Math.min(1, velNorm * channelScale);

      if (this.piano && this.pianoLoaded) {
        try {
          const stopFn = this.piano.start({
            note: midi,
            velocity: 92, // Targets loaded MF concert grand layer cleanly
            gainOffset: Math.max(0.22, scaledVel * 1.12),
            time: startAt,
            duration: dur,
          });
          this.trackScheduledStop(channel, stopFn, ttlMs);
          return;
        } catch {
          // Fall through to synth
        }
      }

      const voice = this.startFallbackSynth(midi, startAt, scaledVel, dur);
      if (voice) {
        this.trackScheduledStop(channel, () => voice.stop(0.12), ttlMs);
      }
    });
  }

  playChord(
    midis: number[],
    durationSec = 1.6,
    arpeggiateMs?: number,
    channel: AudioChannel = "piano"
  ): void {
    if (this.isEffectivelyMuted() || midis.length === 0) return;

    const kind: "piano" | "guitar" = channel === "guitar" ? "guitar" : "piano";
    const sorted = [...new Set(midis)].sort((a, b) => a - b);
    const defaultStrumMs = channel === "guitar" ? 36 : 28;
    const stepSec = Math.max(0, arpeggiateMs ?? defaultStrumMs) / 1000;
    const targetChannel: AudioChannel = channel === "piano" ? "preview" : channel;
    const expectedGen = this.channelGeneration.get(targetChannel) ?? 0;

    this.runWhenInstrumentReady(kind, (ctx) => {
      if ((this.channelGeneration.get(targetChannel) ?? 0) !== expectedGen) return;
      const baseTime = ctx.currentTime + 0.02;
      sorted.forEach((midi, idx) => {
        const vel =
          channel === "guitar"
            ? Math.min(0.92, 0.74 + idx * 0.03)
            : 0.78;
        this.scheduleNote(midi, baseTime + idx * stepSec, durationSec, vel, targetChannel);
      });
    });
  }

  stopChannel(channel: AudioChannel): void {
    // Bump generation so any in-flight async/arpeggiated notes for this channel cancel cleanly
    this.channelGeneration.set(channel, (this.channelGeneration.get(channel) ?? 0) + 1);

    const bucket = this.scheduledVoicesByChannel.get(channel);
    if (bucket) {
      for (const stopFn of Array.from(bucket)) {
        stopFn();
      }
      bucket.clear();
    }

    const prefix = `${channel}:`;
    for (const key of Array.from(this.activeSmplrStops.keys())) {
      if (key.startsWith(prefix)) {
        this.releaseVoiceImmediate(key, 0.12);
      }
    }
    for (const key of Array.from(this.activeSynthVoices.keys())) {
      if (key.startsWith(prefix)) {
        this.releaseVoiceImmediate(key, 0.12);
      }
    }
  }

  setSustain(down: boolean): void {
    this.sustainDown = down;
    if (!down) {
      for (const [key, entry] of this.activeSmplrStops.entries()) {
        if (entry.sustained) {
          try {
            entry.stop();
          } catch {
            // ignore
          }
          this.activeSmplrStops.delete(key);
        }
      }
      for (const [key, voice] of this.activeSynthVoices.entries()) {
        if (voice.sustained) {
          voice.stop(0.24);
          this.activeSynthVoices.delete(key);
        }
      }
    }
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyMasterGain();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyMasterGain();
  }

  private scheduleMetronomeClick(time: number, accent: boolean): void {
    const ctx = this.ctx;
    const dest = this.masterGain;
    if (!ctx || !dest || this.isEffectivelyMuted()) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1180 : 820, time);
    osc.frequency.exponentialRampToValueAtTime(accent ? 640 : 480, time + 0.035);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(accent ? 0.28 : 0.16, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  startMetronome(bpm: number): void {
    this.metronomeBpm = Math.max(30, Math.min(240, bpm));
    const ctx = this.ensureContextSync();
    if (!ctx) return;

    this.stopMetronome();
    this.metronomeBeat = 0;
    this.nextMetroTime = ctx.currentTime + 0.04;

    const lookaheadSec = 0.12;
    this.metronomeTimer = setInterval(() => {
      if (!this.ctx) return;
      const beatDur = 60 / this.metronomeBpm;
      while (this.nextMetroTime < this.ctx.currentTime + lookaheadSec) {
        this.scheduleMetronomeClick(this.nextMetroTime, this.metronomeBeat % 4 === 0);
        this.nextMetroTime += beatDur;
        this.metronomeBeat = (this.metronomeBeat + 1) % 4;
      }
    }, 25);
  }

  stopMetronome(): void {
    if (this.metronomeTimer !== null) {
      clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }

  isMetronomeRunning(): boolean {
    return this.metronomeTimer !== null;
  }

  stopAll(): void {
    for (const ch of Array.from(this.scheduledVoicesByChannel.keys())) {
      this.stopChannel(ch);
    }
    for (const key of Array.from(this.activeSmplrStops.keys())) {
      this.releaseVoiceImmediate(key, 0.06);
    }
    for (const key of Array.from(this.activeSynthVoices.keys())) {
      this.releaseVoiceImmediate(key, 0.06);
    }
    this.piano?.stop();
    this.guitar?.stop();
  }
}

export const audioEngine = new WebAudioEngine();
