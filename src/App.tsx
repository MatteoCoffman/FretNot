import { useEffect } from "react";
import { AppShell } from "./components/AppShell";
import { useAppStore } from "./store/useAppStore";
import { useAuthStore } from "./store/useAuthStore";
import { authService } from "./engines/auth/authService";
import { midiEngine } from "./engines/midi/midiEngine";
import { audioEngine } from "./engines/audio/webAudioEngine";
import { PianoStudioView } from "./features/piano-studio/PianoStudioView";
import { SongTrainerView } from "./features/songs/SongTrainerView";
import { QuizzerView } from "./features/quizzer/QuizzerView";
import { FretNotView } from "./features/fretnot/FretNotView";
import { AiCoachView } from "./features/coach/AiCoachView";

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const volume = useAppStore((s) => s.volume);
  const audioMuted = useAppStore((s) => s.audioMuted);
  const metronomeOn = useAppStore((s) => s.metronomeOn);
  const metronomeBpm = useAppStore((s) => s.metronomeBpm);

  // Subscribe to optional auth state (Firebase or local fallback)
  useEffect(() => {
    return authService.subscribe((user, loading) => {
      const store = useAuthStore.getState();
      store.setAuthState(user, loading);
      if (user && user.provider === "firebase") {
        void store.refreshAiUsage(user.uid);
      }
    });
  }, []);

  // Initialize MIDI engine, eagerly preload sampled piano/guitar audio, & unlock Web Audio on mobile/desktop gestures
  useEffect(() => {
    void midiEngine.init();
    audioEngine.preload();

    const unlockAudio = () => {
      audioEngine.unlockSync();
      if (audioEngine.isReady()) {
        cleanupUnlock();
      }
    };

    const cleanupUnlock = () => {
      window.removeEventListener("touchstart", unlockAudio, true);
      window.removeEventListener("touchend", unlockAudio, true);
      window.removeEventListener("pointerdown", unlockAudio, true);
      window.removeEventListener("click", unlockAudio, true);
      window.removeEventListener("keydown", unlockAudio, true);
    };

    window.addEventListener("touchstart", unlockAudio, { capture: true, passive: true });
    window.addEventListener("touchend", unlockAudio, { capture: true, passive: true });
    window.addEventListener("pointerdown", unlockAudio, { capture: true, passive: true });
    window.addEventListener("click", unlockAudio, { capture: true, passive: true });
    window.addEventListener("keydown", unlockAudio, { capture: true, passive: true });

    return cleanupUnlock;
  }, []);

  // Sync master volume & mute
  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    audioEngine.setMuted(audioMuted);
  }, [audioMuted]);

  // Sync metronome
  useEffect(() => {
    if (metronomeOn) {
      audioEngine.startMetronome(metronomeBpm);
    } else {
      audioEngine.stopMetronome();
    }
    return () => {
      audioEngine.stopMetronome();
    };
  }, [metronomeOn, metronomeBpm]);

  return (
    <AppShell>
      {activeTab === "piano" && <PianoStudioView />}
      {activeTab === "songs" && <SongTrainerView />}
      {activeTab === "quizzer" && <QuizzerView />}
      {activeTab === "fretnot" && <FretNotView />}
      {activeTab === "coach" && <AiCoachView />}
    </AppShell>
  );
}

export default App;
