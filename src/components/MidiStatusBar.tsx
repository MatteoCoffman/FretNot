import { useEffect, useState } from "react";
import {
  Activity,
  Cable,
  Volume2,
  VolumeX,
  RotateCcw,
  Timer,
} from "lucide-react";
import { useLiveMidiStore } from "../store/useLiveMidiStore";
import { useAppStore } from "../store/useAppStore";
import { midiEngine } from "../engines/midi/midiEngine";
import { audioEngine } from "../engines/audio/webAudioEngine";

export function MidiStatusBar() {
  const midiAccessState = useLiveMidiStore((s) => s.midiAccessState);
  const devices = useLiveMidiStore((s) => s.devices);
  const selectedDeviceId = useLiveMidiStore((s) => s.selectedDeviceId);
  const sustainDown = useLiveMidiStore((s) => s.sustainDown);
  const activeCount = useLiveMidiStore((s) => s.activeMidiNumbers.length);

  const audioReady = useAppStore((s) => s.audioReady);
  const audioMuted = useAppStore((s) => s.audioMuted);
  const volume = useAppStore((s) => s.volume);
  const metronomeOn = useAppStore((s) => s.metronomeOn);
  const metronomeBpm = useAppStore((s) => s.metronomeBpm);
  const setAudioMuted = useAppStore((s) => s.setAudioMuted);
  const setVolume = useAppStore((s) => s.setVolume);
  const setMetronome = useAppStore((s) => s.setMetronome);

  const [bpmDraft, setBpmDraft] = useState<string>(String(metronomeBpm));

  useEffect(() => {
    setBpmDraft(String(metronomeBpm));
  }, [metronomeBpm]);

  const connectedDevices = devices.filter((d) => d.state === "connected");

  const statusColor =
    connectedDevices.length > 0
      ? "bg-emerald-400 shadow-[0_0_8px_rgba(74,222,128,0.8)]"
      : midiAccessState === "ready"
        ? "bg-amber-400"
        : midiAccessState === "denied"
          ? "bg-rose-400"
          : "bg-stone-500";

  const statusText =
    connectedDevices.length > 0
      ? `${connectedDevices.length} MIDI Connected`
      : midiAccessState === "ready"
        ? "Virtual / QWERTY"
        : midiAccessState === "unsupported"
          ? "Virtual / QWERTY"
          : midiAccessState === "denied"
            ? "MIDI Denied"
            : "Virtual / QWERTY";

  const handleEnableAudio = async () => {
    await audioEngine.init();
  };

  const handleToggleMetronome = async () => {
    await audioEngine.init();
    setMetronome(!metronomeOn, metronomeBpm);
  };

  const handleBpmDelta = (delta: number) => {
    const next = Math.max(30, Math.min(240, metronomeBpm + delta));
    setMetronome(metronomeOn, next);
  };

  const commitBpmDraft = (raw: string) => {
    const parsed = parseInt(raw.trim(), 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(30, Math.min(240, parsed));
      setMetronome(metronomeOn, clamped);
      setBpmDraft(String(clamped));
    } else {
      setBpmDraft(String(metronomeBpm));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)]/90 px-3 py-2 text-xs text-[var(--ivory-muted)] shadow-sm">
      {/* MIDI Input Status & Device Picker (hidden on phones unless a hardware MIDI device is connected) */}
      <div
        className={`${
          connectedDevices.length > 0 ? "flex" : "hidden sm:flex"
        } items-center gap-2 pr-2 border-r border-[var(--line)]`}
      >
        <span className={`h-2 w-2 rounded-full ${statusColor}`} />
        <Cable className="h-3.5 w-3.5 text-[var(--brass)]" />
        <span className="font-medium text-[var(--ivory)] whitespace-nowrap">
          {statusText}
        </span>

        {connectedDevices.length > 0 && (
          <select
            aria-label="Select MIDI input device"
            value={selectedDeviceId ?? ""}
            onChange={(e) =>
              midiEngine.selectDevice(e.target.value ? e.target.value : null)
            }
            className="max-w-[160px] truncate rounded-lg border border-[var(--line-strong)] bg-[var(--ink-soft)] px-2 py-1 text-xs text-[var(--ivory)] focus:border-[var(--brass)] focus:outline-none"
          >
            <option value="">All MIDI Inputs</option>
            {connectedDevices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}

        {(midiAccessState === "idle" || midiAccessState === "denied") && (
          <button
            type="button"
            onClick={() => void midiEngine.init()}
            className="rounded-lg border border-[var(--line-strong)] bg-white/5 px-2 py-1 text-[11px] font-medium text-[var(--brass)] hover:bg-white/10 transition cursor-pointer"
          >
            Connect MIDI
          </button>
        )}
      </div>

      {/* Live Note Activity + Sustain Pedal */}
      <div className="flex items-center gap-2 pr-2 border-r border-[var(--line)]">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-tech text-[11px] transition ${
            activeCount > 0
              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
              : "bg-white/5 text-[var(--ivory-muted)] border border-transparent"
          }`}
        >
          <Activity className="h-3 w-3" />
          {activeCount} {activeCount === 1 ? "note" : "notes"}
        </span>

        <button
          type="button"
          onClick={() => midiEngine.setVirtualSustain(!sustainDown)}
          title="Toggle Sustain Pedal (CC64)"
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition cursor-pointer border ${
            sustainDown
              ? "border-[var(--ember)] bg-[var(--brass)]/25 text-[var(--ember)] shadow-[0_0_12px_rgba(212,180,131,0.28)]"
              : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)] hover:border-[var(--line-strong)]"
          }`}
        >
          Sustain {sustainDown ? "ON" : "OFF"}
        </button>

        <button
          type="button"
          onClick={() => midiEngine.panic()}
          disabled={activeCount === 0}
          aria-hidden={activeCount === 0}
          title="Clear all sounding notes"
          className={`inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-1.5 py-0.5 text-[11px] text-[var(--ivory-muted)] transition ${
            activeCount > 0
              ? "opacity-100 hover:text-[var(--ivory)] hover:border-[var(--line-strong)] cursor-pointer"
              : "opacity-0 pointer-events-none"
          }`}
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      {/* Audio Engine Controls */}
      <div className="flex items-center gap-2 pr-2 border-r border-[var(--line)]">
        {!audioReady ? (
          <button
            type="button"
            onClick={() => void handleEnableAudio()}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-[#e4c79a] to-[#c9a36a] px-2.5 py-1 text-[11px] font-semibold text-[#1a130c] shadow-sm hover:brightness-105 transition cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Enable Audio
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (audioMuted || volume <= 0.001) {
                if (volume <= 0.001) setVolume(0.85);
                setAudioMuted(false);
              } else {
                setAudioMuted(true);
              }
            }}
            aria-label={audioMuted || volume <= 0.001 ? "Unmute audio" : "Mute audio"}
            className="rounded-lg border border-[var(--line)] bg-white/5 p-1 text-[var(--ivory)] hover:border-[var(--line-strong)] transition cursor-pointer"
          >
            {audioMuted || volume <= 0.001 ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[var(--brass)]" />
            )}
          </button>
        )}

        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={audioMuted ? 0 : volume}
          aria-label="Master Volume"
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (v <= 0.001) {
              setVolume(0);
              setAudioMuted(true);
            } else {
              if (audioMuted) setAudioMuted(false);
              setVolume(v);
            }
          }}
          className="h-1.5 w-16 accent-[var(--brass)] cursor-pointer"
        />
      </div>

      {/* Metronome */}
      <div className="flex items-center gap-1.5 ml-auto">
        <button
          type="button"
          onClick={() => void handleToggleMetronome()}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer border ${
            metronomeOn
              ? "border-[var(--brass)] bg-[var(--brass)]/20 text-[var(--ember)]"
              : "border-[var(--line)] bg-white/5 text-[var(--ivory-muted)] hover:border-[var(--line-strong)]"
          }`}
        >
          <Timer className="h-3 w-3" />
          Metro
        </button>
        <div className="inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--ink-soft)]">
          <button
            type="button"
            onClick={() => handleBpmDelta(-1)}
            aria-label="Decrease BPM by 1"
            className="px-1.5 py-0.5 text-[var(--ivory-muted)] hover:text-[var(--ivory)] cursor-pointer"
          >
            −
          </button>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Metronome BPM"
            value={bpmDraft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              const digitsOnly = e.target.value.replace(/[^\d]/g, "").slice(0, 3);
              setBpmDraft(digitsOnly);
              const parsed = parseInt(digitsOnly, 10);
              if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 240) {
                setMetronome(metronomeOn, parsed);
              }
            }}
            onBlur={() => commitBpmDraft(bpmDraft)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitBpmDraft(bpmDraft);
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                setBpmDraft(String(metronomeBpm));
                e.currentTarget.blur();
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                handleBpmDelta(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                handleBpmDelta(-1);
              }
            }}
            className="font-mono-tech w-9 bg-transparent text-center text-[11px] text-[var(--ivory)] focus:outline-none focus:ring-1 focus:ring-[var(--brass)] rounded"
          />
          <span className="font-mono-tech pr-1 text-[10px] text-[var(--ivory-muted)] select-none">
            BPM
          </span>
          <button
            type="button"
            onClick={() => handleBpmDelta(1)}
            aria-label="Increase BPM by 1"
            className="px-1.5 py-0.5 text-[var(--ivory-muted)] hover:text-[var(--ivory)] cursor-pointer"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
