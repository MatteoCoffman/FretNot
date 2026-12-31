import { audioEngine } from '../audio/webAudioEngine';
import { midiEngine, type MidiEvent } from '../midi/midiEngine';
import { db } from '../storage/db';
import { useAppStore } from '../../store/useAppStore';
import {
  reassignTrackHand as reassignSongTrackHand,
  setSingleTrackSplitAtC4,
  type ParsedSong,
  type SongHand,
  type SongNote,
} from './midiParser';
import {
  RhythmScorer,
  type HandFilter,
  type HitEvent,
  type HitRating,
  type NoteGradeState,
  type PlayMode,
  type ScoreSnapshot,
  type ScoreTelemetry,
  type TimingStrictness,
} from './rhythmScorer';

export type TransportStatus = 'idle' | 'playing' | 'paused' | 'finished';

export interface HitFlash {
  id: number;
  midi: number;
  rating: HitRating;
  deltaMs: number;
  createdAtMs: number;
}

export interface SongEngineState {
  song: ParsedSong | null;
  status: TransportStatus;
  currentTimeSec: number;
  currentMeasure: number;
  mode: PlayMode;
  timingStrictness: TimingStrictness;
  handFilter: HandFilter;
  tempoScale: number; // 0.4 .. 1.2
  demoListen: boolean; // Auto-play all hands as preview
  loopEnabled: boolean;
  loopStartMeasure: number;
  loopEndMeasure: number;
  isWaitingForInput: boolean;
  waitingMidis: number[];
  score: ScoreSnapshot;
  lastTelemetry: ScoreTelemetry | null;
  recentFlashes: HitFlash[];
}

export type SongEngineListener = (state: SongEngineState) => void;

const LEAD_IN_SEC = 2.0;
const AUDIO_LOOKAHEAD_SEC = 0.14;
const WAIT_CHORD_GROUP_SEC = 0.04;
const FLASH_TTL_MS = 650;

const EMPTY_SNAPSHOT: ScoreSnapshot = {
  score: 0,
  combo: 0,
  maxCombo: 0,
  accuracyPct: 100,
  perfectCount: 0,
  greatCount: 0,
  goodCount: 0,
  missCount: 0,
  wrongNoteCount: 0,
  totalTargetNotes: 0,
  gradedCount: 0,
  avgDeltaMs: 0,
  lastHit: null,
};

export class SongEngine {
  private song: ParsedSong | null = null;
  private status: TransportStatus = 'idle';
  private mode: PlayMode = 'rhythm';
  private timingStrictness: TimingStrictness = 'normal';
  private handFilter: HandFilter = 'both';
  private tempoScale = 1.0;
  private demoListen = false;

  private loopEnabled = false;
  private loopStartMeasure = 1;
  private loopEndMeasure = 4;

  // AudioContext-anchored clock (never driven by setInterval)
  private anchorAudioSec = 0;
  private anchorSongSec = -LEAD_IN_SEC;
  private currentSongSec = -LEAD_IN_SEC;

  // Wait Mode state
  private isWaitingForInput = false;
  private waitGroup: SongNote[] = [];
  private waitSatisfiedIds = new Set<string>();

  // Scoring & audio scheduling
  private scorer: RhythmScorer | null = null;
  private targetNotes: SongNote[] = [];
  private scheduledAudioIds = new Set<string>();
  private lastTelemetry: ScoreTelemetry | null = null;
  private sessionSavedForRun = false;

  // Visual hit flashes for the Canvas highway
  private flashes: HitFlash[] = [];
  private nextFlashId = 1;

  // Subscriptions & rAF loop
  private rafId: number | null = null;
  private unsubMidi: (() => void) | null = null;
  private listeners = new Set<SongEngineListener>();
  private lastUiNotifyMs = 0;

  constructor() {
    this.unsubMidi = midiEngine.subscribe((event) => this.handleMidiEvent(event));
  }

  public subscribe(listener: SongEngineListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getCurrentTimeSec(): number {
    if (this.status === 'playing' && !this.isWaitingForInput) {
      const elapsedAudio = audioEngine.getCurrentTime() - this.anchorAudioSec;
      return this.anchorSongSec + elapsedAudio * this.tempoScale;
    }
    return this.currentSongSec;
  }

  public getNoteGradeState(noteId: string): NoteGradeState {
    return this.scorer?.getNoteState(noteId) ?? 'pending';
  }

  public getRecentFlashes(): HitFlash[] {
    const now = performance.now();
    if (this.flashes.length > 0) {
      this.flashes = this.flashes.filter((f) => now - f.createdAtMs < FLASH_TTL_MS);
    }
    return this.flashes;
  }

  public isTargetNote(note: SongNote): boolean {
    if (note.hand === 'muted') return false;
    if (this.demoListen) return false;
    if (note.hand === 'backing') return false;
    if (this.handFilter === 'both') return true;
    return note.hand === this.handFilter;
  }

  public loadSong(song: ParsedSong): void {
    this.stopRaf();
    audioEngine.stopAll();
    this.song = song;
    this.status = 'idle';
    this.loopEnabled = false;
    this.loopStartMeasure = 1;
    this.loopEndMeasure = Math.min(4, Math.max(1, song.measures.length));
    this.lastTelemetry = null;
    this.sessionSavedForRun = false;
    this.rebuildTargetsAndResetClock(-LEAD_IN_SEC);
    this.emit(true);
  }

  public setMode(mode: PlayMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'rhythm' && this.isWaitingForInput) {
      this.releaseWaitPause();
    }
    this.scorer?.setContext({ mode });
    this.emit(true);
  }

  public setTimingStrictness(strictness: TimingStrictness): void {
    if (this.timingStrictness === strictness) return;
    this.timingStrictness = strictness;
    this.scorer?.setStrictness(strictness);
    this.emit(true);
  }

  public setHandFilter(handFilter: HandFilter): void {
    if (this.handFilter === handFilter) return;
    this.handFilter = handFilter;
    const wasPlaying = this.status === 'playing';
    const currentPos = this.getCurrentTimeSec();
    this.rebuildTargetsAndResetClock(wasPlaying ? currentPos : this.getStartPositionSec(), !wasPlaying);
    if (wasPlaying) {
      this.anchorAudioSec = audioEngine.getCurrentTime();
      this.anchorSongSec = currentPos;
    }
    this.emit(true);
  }

  public reassignTrackHand(trackIndex: number, hand: SongHand): void {
    if (!this.song) return;
    const updated = reassignSongTrackHand(this.song, trackIndex, hand);
    this.applyUpdatedTrackMapping(updated);
  }

  public setSingleTrackSplitC4(enabled: boolean, trackIndex?: number): void {
    if (!this.song) return;
    const updated = setSingleTrackSplitAtC4(this.song, enabled, trackIndex);
    this.applyUpdatedTrackMapping(updated);
  }

  private applyUpdatedTrackMapping(updatedSong: ParsedSong): void {
    const wasPlaying = this.status === 'playing';
    const currentPos = this.getCurrentTimeSec();
    audioEngine.stopAll();
    this.song = updatedSong;
    this.scheduledAudioIds.clear();
    this.rebuildTargetsAndResetClock(
      wasPlaying || this.status === 'paused' ? currentPos : this.getStartPositionSec(),
      this.status === 'idle'
    );
    if (wasPlaying) {
      this.anchorAudioSec = audioEngine.getCurrentTime();
      this.anchorSongSec = currentPos;
    }
    this.emit(true);
  }

  public setDemoListen(demoListen: boolean): void {
    if (this.demoListen === demoListen) return;
    this.demoListen = demoListen;
    if (demoListen && this.isWaitingForInput) {
      this.releaseWaitPause();
    }
    this.scheduledAudioIds.clear();
    const pos = this.getCurrentTimeSec();
    this.rebuildTargetsAndResetClock(pos, false);
    this.emit(true);
  }

  public setTempoScale(scale: number): void {
    const clamped = Math.max(0.4, Math.min(1.2, Math.round(scale * 100) / 100));
    if (clamped === this.tempoScale) return;

    // Lossless re-anchoring so changing tempo mid-song never jumps!
    if (this.status === 'playing' && !this.isWaitingForInput) {
      const nowSong = this.getCurrentTimeSec();
      this.anchorSongSec = nowSong;
      this.anchorAudioSec = audioEngine.getCurrentTime();
      this.currentSongSec = nowSong;
    }
    this.tempoScale = clamped;
    this.scorer?.setContext({ tempoScale: clamped });
    this.emit(true);
  }

  public setLoop(enabled: boolean, startMeasure?: number, endMeasure?: number): void {
    const maxMeasure = Math.max(1, this.song?.measures.length ?? 1);
    let s = startMeasure ?? this.loopStartMeasure;
    let e = endMeasure ?? this.loopEndMeasure;
    s = Math.max(1, Math.min(maxMeasure, Math.round(s)));
    e = Math.max(s, Math.min(maxMeasure, Math.round(e)));

    this.loopEnabled = enabled;
    this.loopStartMeasure = s;
    this.loopEndMeasure = e;
    this.emit(true);
  }

  public async play(): Promise<void> {
    if (!this.song) return;
    await audioEngine.init();

    if (this.status === 'finished') {
      this.rebuildTargetsAndResetClock(this.getStartPositionSec());
    } else if (this.status === 'idle') {
      const startPos = this.getStartPositionSec();
      this.currentSongSec = startPos;
      this.anchorSongSec = startPos;
    }

    this.status = 'playing';
    this.sessionSavedForRun = false;
    this.lastTelemetry = null;
    this.anchorAudioSec = audioEngine.getCurrentTime();
    this.anchorSongSec = this.currentSongSec;
    this.scheduledAudioIds.clear();
    this.scorer?.setLatencyOffsetMs(useAppStore.getState().latencyOffsetMs);

    this.startRaf();
    this.emit(true);
  }

  public pause(): void {
    if (this.status !== 'playing') return;
    this.currentSongSec = this.getCurrentTimeSec();
    this.anchorSongSec = this.currentSongSec;
    this.status = 'paused';
    this.stopRaf();
    audioEngine.stopAll();
    this.emit(true);
  }

  public togglePlayPause(): void {
    if (this.status === 'playing') {
      this.pause();
    } else {
      void this.play();
    }
  }

  public restart(autoPlay = false): void {
    if (!this.song) return;
    this.stopRaf();
    audioEngine.stopAll();
    this.status = 'idle';
    this.lastTelemetry = null;
    this.sessionSavedForRun = false;
    this.rebuildTargetsAndResetClock(this.getStartPositionSec());
    this.emit(true);
    if (autoPlay) {
      void this.play();
    }
  }

  public seekToTime(songSec: number): void {
    if (!this.song) return;
    const clamped = Math.max(-LEAD_IN_SEC, Math.min(this.song.durationSec, songSec));
    audioEngine.stopAll();
    this.scheduledAudioIds.clear();
    this.isWaitingForInput = false;
    this.waitGroup = [];
    this.waitSatisfiedIds.clear();
    this.currentSongSec = clamped;
    this.anchorSongSec = clamped;
    this.anchorAudioSec = audioEngine.getCurrentTime();

    // Mark notes strictly before seek position as already passed (don't penalize or re-wait on them)
    this.rebuildScorerFromPosition(clamped);
    this.emit(true);
  }

  public seekToMeasure(measureNum: number): void {
    if (!this.song) return;
    const m = this.song.measures.find((mm) => mm.measure === measureNum);
    const targetSec = m ? Math.max(-LEAD_IN_SEC, m.startSec - 1.0) : -LEAD_IN_SEC;
    this.seekToTime(targetSec);
  }

  public getState(): SongEngineState {
    return {
      song: this.song,
      status: this.status,
      currentTimeSec: this.getCurrentTimeSec(),
      currentMeasure: this.computeCurrentMeasure(this.getCurrentTimeSec()),
      mode: this.mode,
      timingStrictness: this.timingStrictness,
      handFilter: this.handFilter,
      tempoScale: this.tempoScale,
      demoListen: this.demoListen,
      loopEnabled: this.loopEnabled,
      loopStartMeasure: this.loopStartMeasure,
      loopEndMeasure: this.loopEndMeasure,
      isWaitingForInput: this.isWaitingForInput,
      waitingMidis: this.getRemainingWaitingMidis(),
      score: this.scorer?.getSnapshot() ?? EMPTY_SNAPSHOT,
      lastTelemetry: this.lastTelemetry,
      recentFlashes: this.getRecentFlashes(),
    };
  }

  public dispose(): void {
    this.stopRaf();
    if (this.unsubMidi) {
      this.unsubMidi();
      this.unsubMidi = null;
    }
    this.listeners.clear();
  }

  // --------------------------------------------------------------------------
  // Internal Mechanics
  // --------------------------------------------------------------------------

  private getStartPositionSec(): number {
    if (!this.song) return -LEAD_IN_SEC;
    if (this.loopEnabled) {
      const bounds = this.getLoopBoundsSec();
      return Math.max(-LEAD_IN_SEC, bounds.startSec - 1.0);
    }
    return -LEAD_IN_SEC;
  }

  private getLoopBoundsSec(): { startSec: number; endSec: number } {
    if (!this.song || this.song.measures.length === 0) {
      return { startSec: 0, endSec: this.song?.durationSec ?? 0 };
    }
    const startM =
      this.song.measures.find((m) => m.measure === this.loopStartMeasure) ??
      this.song.measures[0];
    const endM =
      this.song.measures.find((m) => m.measure === this.loopEndMeasure) ??
      this.song.measures[this.song.measures.length - 1];
    return {
      startSec: startM.startSec,
      endSec: endM.endSec,
    };
  }

  private computeCurrentMeasure(songSec: number): number {
    if (!this.song || this.song.measures.length === 0) return 1;
    if (songSec <= 0) return 1;
    const ms = this.song.measures;
    let lo = 0;
    let hi = ms.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ms[mid].startSec <= songSec + 0.01) lo = mid + 1;
      else hi = mid - 1;
    }
    return ms[Math.max(0, Math.min(ms.length - 1, hi))].measure;
  }

  private rebuildTargetsAndResetClock(startSec: number, resetScore = true): void {
    this.currentSongSec = startSec;
    this.anchorSongSec = startSec;
    this.anchorAudioSec = audioEngine.getCurrentTime();
    this.isWaitingForInput = false;
    this.waitGroup = [];
    this.waitSatisfiedIds.clear();
    this.scheduledAudioIds.clear();
    this.flashes = [];

    if (!this.song) {
      this.targetNotes = [];
      this.scorer = null;
      return;
    }

    this.targetNotes = this.song.notes.filter((n) => this.isTargetNote(n));
    if (resetScore || !this.scorer) {
      this.scorer = new RhythmScorer(this.targetNotes, {
        strictness: this.timingStrictness,
        songTitle: this.song.title,
        mode: this.mode,
        handFilter: this.handFilter,
        tempoScale: this.tempoScale,
        latencyOffsetMs: useAppStore.getState().latencyOffsetMs,
      });
    } else {
      this.rebuildScorerFromPosition(startSec);
    }
  }

  private rebuildScorerFromPosition(songSec: number): void {
    if (!this.song) return;
    const activeTargets = this.song.notes.filter(
      (n) => this.isTargetNote(n) && n.startSec >= songSec - 0.02
    );
    this.targetNotes = activeTargets;
    this.scorer = new RhythmScorer(activeTargets, {
      strictness: this.timingStrictness,
      songTitle: this.song.title,
      mode: this.mode,
      handFilter: this.handFilter,
      tempoScale: this.tempoScale,
      latencyOffsetMs: useAppStore.getState().latencyOffsetMs,
    });
  }

  private getRemainingWaitingMidis(): number[] {
    if (!this.isWaitingForInput || this.waitGroup.length === 0) return [];
    const remaining: number[] = [];
    for (const n of this.waitGroup) {
      if (!this.waitSatisfiedIds.has(n.id)) {
        remaining.push(n.midi);
      }
    }
    return remaining;
  }

  private releaseWaitPause(): void {
    this.isWaitingForInput = false;
    this.waitGroup = [];
    this.waitSatisfiedIds.clear();
    this.anchorSongSec = this.currentSongSec;
    this.anchorAudioSec = audioEngine.getCurrentTime();
  }

  private pushFlash(midi: number, rating: HitRating, deltaMs: number): void {
    this.flashes.push({
      id: this.nextFlashId++,
      midi,
      rating,
      deltaMs,
      createdAtMs: performance.now(),
    });
    if (this.flashes.length > 48) {
      this.flashes.splice(0, this.flashes.length - 48);
    }
  }

  private handleMidiEvent(event: MidiEvent): void {
    if (event.type !== 'noteon') return;
    if (!this.song || !this.scorer) return;
    if (this.status !== 'playing') return;
    if (this.demoListen) return;

    this.scorer.setLatencyOffsetMs(useAppStore.getState().latencyOffsetMs);

    if (this.mode === 'wait') {
      this.handleWaitModeInput(event.midi);
      return;
    }

    // Rhythm mode: grade immediately against live AudioContext-anchored song time
    const songTime = this.getCurrentTimeSec();
    const hit: HitEvent = this.scorer.gradeNoteInput(event.midi, songTime, this.tempoScale);
    this.pushFlash(event.midi, hit.rating, hit.deltaMs);
    this.emit(true);
  }

  private handleWaitModeInput(midi: number): void {
    if (!this.scorer) return;

    // 1. If currently paused on a target group, satisfy matching note(s)
    if (this.isWaitingForInput && this.waitGroup.length > 0) {
      const match = this.waitGroup.find(
        (n) => n.midi === midi && !this.waitSatisfiedIds.has(n.id)
      );
      if (match) {
        this.waitSatisfiedIds.add(match.id);
        this.scorer.markWaitModeHit(match.id, match.midi, match.measure);
        this.pushFlash(midi, 'perfect', 0);

        const allDone = this.waitGroup.every((n) => this.waitSatisfiedIds.has(n.id));
        if (allDone) {
          // Advance slightly past this group's startSec so it won't re-trigger
          const maxStart = Math.max(...this.waitGroup.map((n) => n.startSec));
          this.currentSongSec = Math.max(this.currentSongSec, maxStart + 0.005);
          this.releaseWaitPause();
        }
        this.emit(true);
        return;
      }

      // Wrong note pressed while waiting
      this.pushFlash(midi, 'wrong', 0);
      this.emit(true);
      return;
    }

    // 2. If user plays slightly early (within 180ms before the next target group), allow early capture!
    const songTime = this.getCurrentTimeSec();
    const earlyWindowSec = 0.18 * this.tempoScale;
    const earlyMatch = this.targetNotes.find(
      (n) =>
        n.midi === midi &&
        this.scorer?.getNoteState(n.id) === 'pending' &&
        n.startSec >= songTime - 0.04 &&
        n.startSec <= songTime + earlyWindowSec
    );
    if (earlyMatch) {
      this.scorer.markWaitModeHit(earlyMatch.id, earlyMatch.midi, earlyMatch.measure);
      this.pushFlash(midi, 'perfect', 0);
      this.emit(true);
    }
  }

  private startRaf(): void {
    this.stopRaf();
    const tick = () => {
      if (this.status !== 'playing') return;
      this.updateFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopRaf(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private updateFrame(): void {
    if (!this.song) return;

    const audioNow = audioEngine.getCurrentTime();
    let songNow = this.getCurrentTimeSec();

    // 1. Check Wait Mode engagement before advancing past ungraded target notes
    if (this.mode === 'wait' && !this.demoListen && this.scorer) {
      if (!this.isWaitingForInput) {
        // Find earliest pending target note that has reached or passed the hit line
        let nextPending: SongNote | null = null;
        for (const n of this.targetNotes) {
          if (this.scorer.getNoteState(n.id) !== 'pending') continue;
          if (n.startSec <= songNow + 0.015) {
            nextPending = n;
          }
          break;
        }

        if (nextPending) {
          // Group simultaneous notes (chords) within WAIT_CHORD_GROUP_SEC
          const group: SongNote[] = [];
          for (const n of this.targetNotes) {
            if (this.scorer.getNoteState(n.id) !== 'pending') continue;
            if (n.startSec <= nextPending.startSec + WAIT_CHORD_GROUP_SEC) {
              group.push(n);
            } else {
              break;
            }
          }
          this.isWaitingForInput = true;
          this.waitGroup = group;
          this.waitSatisfiedIds.clear();
          songNow = nextPending.startSec;
          this.currentSongSec = songNow;
          this.anchorSongSec = songNow;
          // Schedule any backing notes right at this chord point before pausing
          this.scheduleAutoPlaybackNotes(songNow, audioNow, 0.02);
          this.emit(true);
          return;
        }
      } else {
        // Still waiting for user input
        return;
      }
    }

    this.currentSongSec = songNow;

    // 2. Schedule backing / unselected-hand / demo-listen notes cleanly via WebAudio clock
    this.scheduleAutoPlaybackNotes(songNow, audioNow, AUDIO_LOOKAHEAD_SEC);

    // 3. Sweep missed notes in Rhythm Mode
    if (this.mode === 'rhythm' && !this.demoListen && this.scorer) {
      const missed = this.scorer.sweepMissedNotes(songNow, this.tempoScale);
      for (const m of missed) {
        this.pushFlash(m.midi, 'miss', m.deltaMs);
      }
    }

    // 4. Handle A-B Measure Loop wrap
    if (this.loopEnabled) {
      const { startSec, endSec } = this.getLoopBoundsSec();
      if (songNow >= endSec) {
        audioEngine.stopAll();
        this.scheduledAudioIds.clear();
        this.isWaitingForInput = false;
        this.waitGroup = [];
        this.waitSatisfiedIds.clear();
        const wrapPos = Math.max(-LEAD_IN_SEC, startSec - 0.5);
        this.currentSongSec = wrapPos;
        this.anchorSongSec = wrapPos;
        this.anchorAudioSec = audioNow;
        this.rebuildScorerFromPosition(startSec);
        this.emit(true);
        return;
      }
    }

    // 5. Handle Song Completion
    if (songNow >= this.song.durationSec + 0.75) {
      this.finishSongRun();
      return;
    }

    // Throttle React UI state notifications to ~20Hz (Canvas reads getCurrentTimeSec directly at 60-120fps!)
    const nowPerf = performance.now();
    if (nowPerf - this.lastUiNotifyMs >= 50) {
      this.emit(false);
    }
  }

  private scheduleAutoPlaybackNotes(
    songNow: number,
    audioNow: number,
    lookaheadRealSec: number
  ): void {
    if (!this.song) return;
    const lookaheadSongSec = lookaheadRealSec * this.tempoScale;
    const windowEnd = songNow + lookaheadSongSec;

    for (const note of this.song.notes) {
      if (note.startSec > windowEnd) break;
      if (note.startSec < songNow - 0.08) continue;
      if (note.hand === 'muted') continue;
      if (this.scheduledAudioIds.has(note.id)) continue;

      const shouldAutoPlay = this.demoListen || !this.isTargetNote(note);
      if (!shouldAutoPlay) continue;

      this.scheduledAudioIds.add(note.id);
      const deltaSong = note.startSec - songNow;
      const playAtAudioSec = audioNow + Math.max(0, deltaSong / this.tempoScale);
      const scaledDuration = Math.max(0.06, note.durationSec / this.tempoScale);
      const channel = this.demoListen ? 'preview' : 'backing';
      audioEngine.scheduleNote(note.midi, playAtAudioSec, scaledDuration, note.velocity, channel);
    }
  }

  private finishSongRun(): void {
    this.stopRaf();
    this.status = 'finished';

    if (this.scorer && !this.demoListen) {
      // Sweep any remaining trailing notes
      if (this.mode === 'rhythm' && this.song) {
        this.scorer.sweepMissedNotes(this.song.durationSec + 5, this.tempoScale);
      }
      const telemetry = this.scorer.exportTelemetry();
      this.lastTelemetry = telemetry;

      if (!this.sessionSavedForRun && telemetry.totalTargetNotes > 0) {
        this.sessionSavedForRun = true;
        void this.savePracticeSession(telemetry);
      }
    }

    this.emit(true);
  }

  private async savePracticeSession(telemetry: ScoreTelemetry): Promise<void> {
    try {
      const notesHit = telemetry.perfectCount + telemetry.greatCount + telemetry.goodCount;
      await db.practiceSessions.add({
        tool: 'songs',
        songTitle: telemetry.songTitle,
        mode: `${telemetry.mode} (${telemetry.handFilter}, ${Math.round(telemetry.tempoScale * 100)}%)`,
        score: telemetry.score,
        accuracy: telemetry.accuracyPct,
        streak: telemetry.maxCombo,
        avgTimingDeltaMs: telemetry.avgDeltaMs,
        weakMeasures: telemetry.weakMeasures,
        durationSec: Math.round((this.song?.durationSec ?? 0) / Math.max(0.4, telemetry.tempoScale)),
        notesHit,
        notesMissed: telemetry.missCount,
        createdAt: Date.now(),
      });
    } catch {
      // IndexedDB may be unavailable in restricted contexts; fail gracefully
    }
  }

  private emit(_force: boolean): void {
    this.lastUiNotifyMs = performance.now();
    const snapshot = this.getState();
    for (const fn of this.listeners) {
      try {
        fn(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

export const songEngine = new SongEngine();
