import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Flame,
  Target,
  Sparkles,
  Library,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Repeat,
  Bot,
  SlidersHorizontal,
  Upload,
  Sliders,
  Music,
  FileAudio,
  X,
  Lock,
  Smartphone,
  Music2,
} from 'lucide-react';
import {
  deleteUserSong,
  listUserSongs,
  saveUserSong,
  type UserUploadedSong,
} from '../../engines/auth/userSongsService';
import { parseSongArrayBuffer } from '../../engines/song/musicXmlParser';
import { songEngine, type SongEngineState } from '../../engines/song/songEngine';
import type { ScoreTelemetry } from '../../engines/song/rhythmScorer';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';
import { FallingNotesCanvas } from './FallingNotesCanvas';
import { SongControls, type SongDisplayMode } from './SongControls';
import { SongLibrary } from './SongLibrary';
import { SyncedSheetMusic } from './SyncedSheetMusic';
import { TrackMapper } from './TrackMapper';
import { BUNDLED_SONGS, type BundledSongInfo } from './sampleSongs';

function computeLetterGrade(accuracy: number): { letter: string; colorClass: string } {
  if (accuracy >= 96) return { letter: 'S', colorClass: 'text-amber-300 border-amber-300/60 bg-amber-400/15' };
  if (accuracy >= 88) return { letter: 'A', colorClass: 'text-emerald-300 border-emerald-400/50 bg-emerald-400/15' };
  if (accuracy >= 76) return { letter: 'B', colorClass: 'text-sky-300 border-sky-400/50 bg-sky-400/15' };
  if (accuracy >= 62) return { letter: 'C', colorClass: 'text-yellow-300 border-yellow-400/50 bg-yellow-400/15' };
  return { letter: 'D', colorClass: 'text-rose-300 border-rose-400/50 bg-rose-400/15' };
}

function formatHitBadge(engineState: SongEngineState): {
  text: string;
  className: string;
} | null {
  const hit = engineState.score.lastHit;
  if (!hit) return null;
  const sign = hit.deltaMs > 0 ? '+' : '';
  const msText = hit.rating === 'wrong' || hit.rating === 'miss' ? '' : ` ${sign}${hit.deltaMs}ms`;

  switch (hit.rating) {
    case 'perfect':
      return {
        text: `PERFECT${msText}`,
        className: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
      };
    case 'great':
      return {
        text: `GREAT${msText}`,
        className: 'border-sky-400/50 bg-sky-500/20 text-sky-200',
      };
    case 'good':
      return {
        text: `GOOD${msText}`,
        className: 'border-purple-400/50 bg-purple-500/20 text-purple-200',
      };
    case 'miss':
      return {
        text: 'MISS',
        className: 'border-rose-400/50 bg-rose-500/20 text-rose-200',
      };
    case 'wrong':
      return {
        text: 'WRONG NOTE',
        className: 'border-rose-400/50 bg-rose-500/25 text-rose-200',
      };
  }
}

export function SongTrainerView() {
  const [engineState, setEngineState] = useState<SongEngineState>(() => songEngine.getState());
  const [activeSongId, setActiveSongId] = useState<string>(BUNDLED_SONGS[0]?.id ?? '');
  const [displayMode, setDisplayMode] = useState<SongDisplayMode>('falling');
  const [uploadedSongs, setUploadedSongs] = useState<UserUploadedSong[]>([]);
  const [libraryOpen, setLibraryOpen] = useState<boolean>(false);
  const [tracksOpen, setTracksOpen] = useState<boolean>(false);
  const [highlightTracksBtn, setHighlightTracksBtn] = useState<boolean>(false);
  const [isLoadingSong, setIsLoadingSong] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showResults, setShowResults] = useState<boolean>(false);
  const [isViewDragActive, setIsViewDragActive] = useState<boolean>(false);
  const [isPortraitPhone, setIsPortraitPhone] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 && window.innerHeight > window.innerWidth : false
  );
  const [mobileZoom2Oct, setMobileZoom2Oct] = useState<boolean>(true);
  const [dismissedRotateHint, setDismissedRotateHint] = useState<boolean>(false);

  useEffect(() => {
    const checkViewport = () => {
      setIsPortraitPhone(window.innerWidth < 640 && window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
    };
  }, []);

  const directFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadFileRef = useRef<File | null>(null);
  const dragDepthRef = useRef<number>(0);

  const latencyOffsetMs = useAppStore((s) => s.latencyOffsetMs);
  const setLatencyOffsetMs = useAppStore((s) => s.setLatencyOffsetMs);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const user = useAuthStore((s) => s.user);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  // Subscribe to SongEngine
  useEffect(() => {
    const unsub = songEngine.subscribe((next) => {
      setEngineState(next);
      if (next.status === 'finished' && next.lastTelemetry) {
        setShowResults(true);
      }
    });
    return () => {
      unsub();
      songEngine.pause();
    };
  }, []);

  // Load bundled .mid song via fetch
  const loadBundledSong = useCallback(async (info: BundledSongInfo) => {
    setIsLoadingSong(true);
    setLoadError(null);
    setUploadError(null);
    setShowResults(false);
    setHighlightTracksBtn(false);
    try {
      const res = await fetch(info.url);
      if (!res.ok) {
        throw new Error(`Could not load MIDI file (${res.status})`);
      }
      const buffer = await res.arrayBuffer();
      const parsed = parseSongArrayBuffer(buffer, info.url, info.title);
      songEngine.loadSong(parsed);
      setActiveSongId(info.id);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load MIDI song');
    } finally {
      setIsLoadingSong(false);
    }
  }, []);

  // Load ONLY the signed-in user's private uploaded songs; guests strictly see only the 10 bundled songs
  const refreshUploadedSongs = useCallback(async (uid: string | null) => {
    if (!uid) {
      setUploadedSongs([]);
      return;
    }
    try {
      const list = await listUserSongs(uid);
      setUploadedSongs(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not load your uploaded songs.'
      );
    }
  }, []);

  useEffect(() => {
    void refreshUploadedSongs(user?.uid ?? null);
    // If user signed out while playing one of their private uploaded songs, fall back to a bundled song
    if (!user && activeSongId.startsWith('uploaded-')) {
      const fallback =
        BUNDLED_SONGS.find((s) => s.id === 'builtin-bach-prelude-c') ?? BUNDLED_SONGS[0];
      if (fallback) {
        void loadBundledSong(fallback);
      }
    }
  }, [user, refreshUploadedSongs, activeSongId, loadBundledSong]);

  // Auto-load default bundled song on first mount if no song is loaded yet
  useEffect(() => {
    if (!songEngine.getState().song && BUNDLED_SONGS.length > 0) {
      const defaultSong =
        BUNDLED_SONGS.find((s) => s.id === 'builtin-bach-prelude-c') ?? BUNDLED_SONGS[0];
      void loadBundledSong(defaultSong);
    }
  }, [loadBundledSong]);

  // Spacebar shortcut for Play/Pause when not focused in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      songEngine.togglePlayPause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectUploaded = useCallback((stored: UserUploadedSong) => {
    setLoadError(null);
    setUploadError(null);
    setShowResults(false);
    try {
      const parsed = parseSongArrayBuffer(stored.midiData, stored.fileName, stored.title);
      songEngine.loadSong(parsed);
      setActiveSongId(`uploaded-${stored.id}`);
      setLibraryOpen(false);
      setHighlightTracksBtn(parsed.tracks.length >= 2);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not parse stored song file');
    }
  }, []);

  const handleUploadFile = useCallback(
    async (file: File) => {
      setUploadError(null);
      setLoadError(null);
      if (!/\.(mid|midi|xml|musicxml)$/i.test(file.name)) {
        setUploadError('Please select a valid .mid, .midi, .xml, or .musicxml file.');
        return;
      }

      const currentUser = useAuthStore.getState().user;
      if (!currentUser) {
        pendingUploadFileRef.current = file;
        openAuthModal(
          `Sign in to upload "${file.name}" and keep it private to your account.`
        );
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const fallbackTitle = file.name.replace(/\.(mid|midi|xml|musicxml)$/i, '');
        const parsed = parseSongArrayBuffer(buffer, file.name, fallbackTitle);
        if (parsed.notes.length === 0) {
          setUploadError('This file contains no playable notes.');
          return;
        }
        const saved = await saveUserSong(currentUser.uid, {
          title: parsed.title,
          fileName: file.name,
          bpm: parsed.bpm,
          durationSec: parsed.durationSec,
          midiData: buffer,
        });
        await refreshUploadedSongs(currentUser.uid);
        songEngine.loadSong(parsed);
        setActiveSongId(`uploaded-${saved.id}`);
        setShowResults(false);
        setLibraryOpen(false);
        if (parsed.tracks.length >= 2) {
          setHighlightTracksBtn(true);
          setTracksOpen(true);
        } else {
          setHighlightTracksBtn(false);
        }
      } catch (err) {
        setUploadError(
          err instanceof Error ? err.message : 'Invalid Standard MIDI or MusicXML file'
        );
      }
    },
    [openAuthModal, refreshUploadedSongs]
  );

  // If a guest dropped a file and then signed in, complete the upload automatically
  useEffect(() => {
    if (user && pendingUploadFileRef.current) {
      const file = pendingUploadFileRef.current;
      pendingUploadFileRef.current = null;
      void handleUploadFile(file);
    }
  }, [user, handleUploadFile]);

  const handleUploadButtonClick = () => {
    if (!user) {
      openAuthModal('Sign in to upload & save your own private .mid / .musicxml songs.');
      return;
    }
    directFileInputRef.current?.click();
  };

  const handleDeleteUploaded = useCallback(
    async (id: string) => {
      const uid = useAuthStore.getState().user?.uid;
      if (!uid) return;
      try {
        await deleteUserSong(uid, id);
        await refreshUploadedSongs(uid);
        if (activeSongId === `uploaded-${id}`) {
          const fallback =
            BUNDLED_SONGS.find((s) => s.id === 'builtin-bach-prelude-c') ?? BUNDLED_SONGS[0];
          if (fallback) void loadBundledSong(fallback);
        }
      } catch {
        // ignore
      }
    },
    [activeSongId, loadBundledSong, refreshUploadedSongs]
  );

  // View-wide drag-and-drop handlers
  const handleViewDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsViewDragActive(true);
  };

  const handleViewDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleViewDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsViewDragActive(false);
    }
  };

  const handleViewDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsViewDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
  };

  // Smart piano range: full song span on desktop/landscape, optional 2-octave touch zoom on portrait phones
  const { startMidi, endMidi } = useMemo(() => {
    const song = engineState.song;
    if (isPortraitPhone && mobileZoom2Oct) {
      if (!song) return { startMidi: 48, endMidi: 72 };
      const focusNotes = song.notes.filter(
        (n) => n.hand !== 'muted' && (engineState.handFilter === 'LH' ? n.hand === 'LH' : n.hand === 'RH')
      );
      const pool = focusNotes.length > 0 ? focusNotes : song.notes.filter((n) => n.hand !== 'muted');
      if (pool.length === 0) return { startMidi: 48, endMidi: 72 };
      const avg = pool.reduce((sum, n) => sum + n.midi, 0) / pool.length;
      const start = Math.max(24, Math.min(84, Math.floor((avg - 12) / 12) * 12));
      return { startMidi: start, endMidi: start + 24 };
    }
    if (!song) return { startMidi: 36, endMidi: 84 }; // C2–C6 (49 keys)
    const minOctaveC = Math.max(21, Math.min(36, Math.floor(song.minMidi / 12) * 12));
    const maxOctaveC = Math.min(108, Math.max(84, Math.ceil((song.maxMidi + 1) / 12) * 12));
    return { startMidi: minOctaveC, endMidi: maxOctaveC };
  }, [engineState.song, engineState.handFilter, isPortraitPhone, mobileZoom2Oct]);

  const hitBadge = formatHitBadge(engineState);
  const telemetry: ScoreTelemetry | null = engineState.lastTelemetry;
  const trackCount = engineState.song?.tracks.length ?? 0;

  const handlePracticeWeakMeasures = () => {
    if (!telemetry || telemetry.weakMeasures.length === 0) return;
    const minM = Math.min(...telemetry.weakMeasures);
    const maxM = Math.max(...telemetry.weakMeasures);
    songEngine.setLoop(true, minM, Math.min(maxM, minM + 3));
    setShowResults(false);
    songEngine.restart(true);
  };

  return (
    <div
      onDragEnter={handleViewDragEnter}
      onDragOver={handleViewDragOver}
      onDragLeave={handleViewDragLeave}
      onDrop={handleViewDrop}
      className="relative mx-auto flex w-full max-w-7xl flex-col gap-3.5 pb-6"
    >
      {/* Hidden Direct Upload Input (1-click Upload .mid / .musicxml from top HUD bar) */}
      <input
        ref={directFileInputRef}
        data-testid="direct-midi-upload-input"
        type="file"
        accept=".mid,.midi,.xml,.musicxml,audio/midi,audio/x-midi,application/xml,text/xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleUploadFile(file);
          }
          e.target.value = '';
        }}
      />

      {/* View-Wide Drag-and-Drop Overlay */}
      {isViewDragActive && (
        <div
          data-testid="midi-drop-overlay"
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
        >
          <div className="flex max-w-lg flex-col items-center rounded-3xl border-2 border-dashed border-amber-400 bg-[#15120f]/95 px-10 py-10 text-center shadow-[0_0_50px_rgba(245,158,11,0.3)]">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
              {user ? <Upload className="h-8 w-8" /> : <Lock className="h-8 w-8" />}
            </div>
            <h3 className="font-serif text-xl font-bold text-stone-100">
              {user
                ? 'Drop .mid or .musicxml file to load & save'
                : 'Drop .mid or .musicxml — sign in to save privately'}
            </h3>
            <p className="mt-2 text-xs text-stone-400">
              {user
                ? 'Supports Standard MIDI (.mid) & MusicXML (.xml/.musicxml), saved privately to your account'
                : 'Custom uploads are private to your account so only you can see them'}
            </p>
          </div>
        </div>
      )}

      {/* Top HUD Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-amber-200/15 bg-[#15120f]/95 px-4 py-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Song Title + Primary Upload + Tracks + Library Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="mr-1">
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-lg font-semibold text-stone-100">
                  {engineState.song?.title ?? 'Loading Song...'}
                </h2>
                {engineState.song && (
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-stone-300">
                    {engineState.song.bpm} BPM · {engineState.song.timeSignature[0]}/
                    {engineState.song.timeSignature[1]}
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-400">
                {engineState.demoListen
                  ? 'Demo Listening Mode — auto-playing both hands'
                  : engineState.mode === 'wait'
                    ? 'Wait Mode — play the glowing target notes to advance'
                    : 'Rhythm Mode — hit falling notes as they cross the gold strike line'}
              </p>
            </div>

            {/* Always-Visible Primary Upload Button (.mid / .musicxml) */}
            <button
              type="button"
              data-testid="top-upload-midi-btn"
              onClick={handleUploadButtonClick}
              title={
                user
                  ? 'Upload a .mid or .musicxml file to your private library'
                  : 'Sign in to upload private .mid / .musicxml files'
              }
              className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-stone-950 shadow-[0_0_16px_rgba(245,158,11,0.3)] transition hover:bg-amber-300 cursor-pointer"
            >
              {user ? <Upload className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              <span>Upload .mid / .xml</span>
            </button>

            {/* Collapsible Track Mapper Button */}
            {engineState.song && (
              <button
                type="button"
                data-testid="tracks-mapper-toggle"
                onClick={() => {
                  setTracksOpen((v) => !v);
                  setHighlightTracksBtn(false);
                }}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                  tracksOpen
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                    : highlightTracksBtn
                      ? 'border-sky-400/80 bg-sky-500/20 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.35)]'
                      : 'border-white/15 bg-[#1e1a16] text-stone-200 hover:border-sky-400/45 hover:text-white'
                }`}
              >
                <Sliders className="h-3.5 w-3.5 text-sky-400" />
                <span>Tracks ({trackCount})</span>
                {highlightTracksBtn && (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
                )}
              </button>
            )}

            {/* Expandable Full Graded Song Library Cards */}
            <button
              type="button"
              data-testid="song-library-toggle"
              onClick={() => setLibraryOpen((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                libraryOpen
                  ? 'border-amber-400/60 bg-amber-400/20 text-amber-100'
                  : 'border-amber-300/25 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
              }`}
            >
              <Library className="h-3.5 w-3.5" />
              <span>Library ({BUNDLED_SONGS.length + (user ? uploadedSongs.length : 0)})</span>
              {libraryOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Live Scoring HUD */}
          <div className="flex flex-wrap items-center gap-2">
            {hitBadge && (
              <div
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-bold tracking-wide transition-all ${hitBadge.className}`}
              >
                {hitBadge.text}
              </div>
            )}

            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e0c0a] px-3 py-1.5">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <div className="leading-none">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">Score</div>
                <div className="font-mono text-sm font-bold text-stone-100">
                  {engineState.score.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e0c0a] px-3 py-1.5">
              <Target className="h-3.5 w-3.5 text-emerald-400" />
              <div className="leading-none">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">Accuracy</div>
                <div className="font-mono text-sm font-bold text-emerald-300">
                  {engineState.score.accuracyPct.toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e0c0a] px-3 py-1.5">
              <Flame className="h-3.5 w-3.5 text-sky-400" />
              <div className="leading-none">
                <div className="text-[10px] uppercase tracking-wider text-stone-500">Combo</div>
                <div className="font-mono text-sm font-bold text-sky-300">
                  {engineState.score.combo}x
                </div>
              </div>
            </div>

            <div
              title="Audio/MIDI latency compensation offset (ms)"
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e0c0a] px-2.5 py-1.5 xl:flex"
            >
              <SlidersHorizontal className="h-3 w-3 text-stone-400" />
              <span className="text-[10px] text-stone-400">Offset</span>
              <input
                type="number"
                aria-label="Latency offset milliseconds"
                min={-150}
                max={150}
                step={5}
                value={latencyOffsetMs}
                onChange={(e) => setLatencyOffsetMs(parseInt(e.target.value || '0', 10))}
                className="w-12 rounded border border-white/10 bg-[#1a1612] px-1 py-0.5 text-center font-mono text-[11px] text-stone-200"
              />
              <span className="font-mono text-[10px] text-stone-500">ms</span>
            </div>
          </div>
        </div>

        {/* Always-Visible Song Switcher Strip (10 bundled songs + signed-in user's own private uploads) */}
        <div
          data-testid="top-song-switcher"
          className="flex items-center gap-2 overflow-x-auto border-t border-white/10 pt-2.5 pb-0.5"
        >
          <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            <Music className="h-3 w-3 text-amber-400" />
            Songs:
          </span>

          {BUNDLED_SONGS.map((s) => {
            const isActive = activeSongId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={isLoadingSong}
                onClick={() => void loadBundledSong(s)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  isActive
                    ? 'border-amber-400/70 bg-amber-400/15 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.15)]'
                    : 'border-white/10 bg-[#1c1814] text-stone-300 hover:border-amber-300/40 hover:text-white'
                }`}
              >
                <span className="rounded bg-amber-400/15 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                  L{s.level}
                </span>
                <span>{s.title}</span>
              </button>
            );
          })}

          {user &&
            uploadedSongs.map((s) => {
              const idStr = `uploaded-${s.id}`;
              const isActive = activeSongId === idStr;
              return (
                <button
                  key={idStr}
                  type="button"
                  onClick={() => handleSelectUploaded(s)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                    isActive
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-sky-300/20 bg-[#1c1814] text-stone-200 hover:border-sky-400/50 hover:text-white'
                  }`}
                >
                  <FileAudio className="h-3 w-3 text-sky-400" />
                  <span className="max-w-[160px] truncate">{s.title}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Surface Upload or Load Errors Prominently */}
      {(loadError || uploadError) && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          <span>{uploadError ?? loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setUploadError(null);
            }}
            className="rounded p-0.5 text-rose-200 hover:bg-rose-500/20"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Multi-Track MIDI Mapper */}
      {tracksOpen && engineState.song && (
        <TrackMapper
          song={engineState.song}
          onReassignTrack={(idx, hand) => songEngine.reassignTrackHand(idx, hand)}
          onToggleSplitC4={(enabled) => songEngine.setSingleTrackSplitC4(enabled)}
        />
      )}

      {/* Collapsible Full Graded Song Library & Dropzone */}
      {libraryOpen && (
        <SongLibrary
          activeSongId={activeSongId}
          isSignedIn={Boolean(user)}
          userDisplayName={user?.displayName}
          uploadedSongs={user ? uploadedSongs : []}
          isLoading={isLoadingSong}
          uploadError={uploadError}
          onSelectBundled={(info) => {
            void loadBundledSong(info);
            setLibraryOpen(false);
          }}
          onSelectUploaded={handleSelectUploaded}
          onUploadFile={(f) => void handleUploadFile(f)}
          onDeleteUploaded={(id) => void handleDeleteUploaded(id)}
          onRequestSignIn={(prompt) => openAuthModal(prompt)}
        />
      )}

      {/* Transport, Display Mode & Practice Controls */}
      <SongControls
        engineState={engineState}
        displayMode={displayMode}
        onDisplayModeChange={setDisplayMode}
        onTogglePlay={() => songEngine.togglePlayPause()}
        onRestart={() => {
          setShowResults(false);
          songEngine.restart(false);
        }}
        onSeek={(sec) => songEngine.seekToTime(sec)}
        onModeChange={(mode) => songEngine.setMode(mode)}
        onTimingStrictnessChange={(strictness) => songEngine.setTimingStrictness(strictness)}
        onHandChange={(hand) => songEngine.setHandFilter(hand)}
        onTempoChange={(scale) => songEngine.setTempoScale(scale)}
        onToggleDemoListen={() => songEngine.setDemoListen(!engineState.demoListen)}
        onLoopChange={(enabled, start, end) => songEngine.setLoop(enabled, start, end)}
      />

      {/* Portrait Phone Ergonomics Tip Banner (portrait phones < 640px only) */}
      {isPortraitPhone && !dismissedRotateHint && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100 sm:hidden">
          <div className="flex items-center gap-2">
            <Smartphone className="h-3.5 w-3.5 shrink-0 rotate-90 text-amber-300" />
            <span>Rotate to landscape for full-width keys, or use 2-Oct Zoom / Sheet Music.</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMobileZoom2Oct((z) => !z)}
              className="rounded-lg border border-amber-300/40 bg-amber-400/20 px-2 py-0.5 font-semibold text-amber-100"
            >
              {mobileZoom2Oct ? 'Full Range' : '2-Oct Zoom'}
            </button>
            {displayMode !== 'sheet' && (
              <button
                type="button"
                onClick={() => setDisplayMode('sheet')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-200"
              >
                <Music2 className="h-3 w-3" />
                Sheet
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss rotate hint"
              onClick={() => setDismissedRotateHint(true)}
              className="rounded p-0.5 text-amber-200/70 hover:text-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Synced VexFlow Grand Staff (shown in Split View and Sheet Music modes) */}
      {(displayMode === 'split' || displayMode === 'sheet') && (
        <SyncedSheetMusic
          song={engineState.song}
          engineState={engineState}
          compact={displayMode === 'split'}
          onSeekMeasure={(m) => songEngine.seekToMeasure(m)}
        />
      )}

      {/* Retina Falling Notes Highway + Pixel-Aligned Interactive Piano Strip */}
      <FallingNotesCanvas
        song={engineState.song}
        engineState={engineState}
        startMidi={startMidi}
        endMidi={endMidi}
        compact={displayMode === 'split'}
        hideCanvas={displayMode === 'sheet'}
      />

      {/* Keyboard / Shortcuts Hint Footer */}
      <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-stone-500">
        <span>
          Space: Play/Pause ·{' '}
          {user
            ? 'Drag & drop any .mid or .musicxml file anywhere to save privately'
            : 'All 10 built-in songs are free to play — sign in anytime to upload custom files'}
        </span>
        <span>Click piano keys, use QWERTY keyboard, or connect USB MIDI</span>
      </div>

      {/* Post-Run Results Card Modal */}
      {showResults && telemetry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-amber-300/30 bg-[#15120f] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Run Complete · Saved to Practice Telemetry</span>
                </div>
                <h3 className="mt-1 font-serif text-2xl font-bold text-stone-100">
                  {telemetry.songTitle}
                </h3>
                <p className="mt-0.5 text-xs text-stone-400">
                  {telemetry.mode === 'wait' ? 'Wait Mode' : 'Rhythm Mode'} · Hand:{' '}
                  {telemetry.handFilter.toUpperCase()} · Tempo:{' '}
                  {Math.round(telemetry.tempoScale * 100)}%
                </p>
              </div>

              {(() => {
                const { letter, colorClass } = computeLetterGrade(telemetry.accuracyPct);
                return (
                  <div
                    className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 font-serif text-3xl font-bold ${colorClass}`}
                  >
                    {letter}
                  </div>
                );
              })()}
            </div>

            {/* Key Metrics Grid */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-[#0e0c0a] p-3">
                <div className="text-[11px] text-stone-400">Score</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-amber-300">
                  {telemetry.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0e0c0a] p-3">
                <div className="text-[11px] text-stone-400">Accuracy</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-emerald-300">
                  {telemetry.accuracyPct.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0e0c0a] p-3">
                <div className="text-[11px] text-stone-400">Max Combo</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-sky-300">
                  {telemetry.maxCombo}x
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0e0c0a] p-3">
                <div className="text-[11px] text-stone-400">Timing Bias</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-stone-100">
                  {telemetry.avgDeltaMs === 0
                    ? 'On-Time'
                    : `${telemetry.avgDeltaMs > 0 ? '+' : ''}${telemetry.avgDeltaMs}ms (${telemetry.timingBias})`}
                </div>
              </div>
            </div>

            {/* Hit Breakdown */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0e0c0a] px-4 py-2.5 font-mono text-xs">
              <span className="text-emerald-300">Perfect: {telemetry.perfectCount}</span>
              <span className="text-sky-300">Great: {telemetry.greatCount}</span>
              <span className="text-purple-300">Good: {telemetry.goodCount}</span>
              <span className="text-rose-400">Miss: {telemetry.missCount}</span>
              <span className="text-rose-300">Wrong: {telemetry.wrongNoteCount}</span>
            </div>

            {/* Measure-by-Measure Breakdown */}
            {telemetry.measureBreakdown.length > 0 && (
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-stone-200">
                    Measure Breakdown (click any bar to loop)
                  </span>
                  {telemetry.weakMeasures.length > 0 && (
                    <span className="text-rose-300">
                      Focus bars: {telemetry.weakMeasures.slice(0, 6).map((m) => `M${m}`).join(', ')}
                    </span>
                  )}
                </div>
                <div className="grid max-h-36 grid-cols-7 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-9">
                  {telemetry.measureBreakdown.map((m) => {
                    const color =
                      m.accuracyPct >= 90
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                        : m.accuracyPct >= 75
                          ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                          : 'border-rose-400/45 bg-rose-500/20 text-rose-200';
                    return (
                      <button
                        key={m.measure}
                        type="button"
                        title={`Bar ${m.measure}: ${m.accuracyPct}% (${m.hit}/${m.total} hit, avg ${m.avgDeltaMs}ms)`}
                        onClick={() => {
                          songEngine.setLoop(
                            true,
                            m.measure,
                            Math.min(engineState.song?.measures.length ?? m.measure, m.measure + 1)
                          );
                          setShowResults(false);
                          songEngine.restart(true);
                        }}
                        className={`flex flex-col items-center rounded-lg border py-1 font-mono text-[10px] transition hover:scale-105 ${color}`}
                      >
                        <span className="font-bold">M{m.measure}</span>
                        <span>{Math.round(m.accuracyPct)}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowResults(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-stone-300 hover:bg-white/5"
              >
                Close
              </button>

              {telemetry.weakMeasures.length > 0 && (
                <button
                  type="button"
                  onClick={handlePracticeWeakMeasures}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Loop Weak Bars</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowResults(false);
                  songEngine.restart(true);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/30"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Replay</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowResults(false);
                  setActiveTab('coach');
                }}
                className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-stone-950 shadow-lg hover:bg-amber-300"
              >
                <Bot className="h-4 w-4" />
                <span>Ask AI Coach About This Run</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
