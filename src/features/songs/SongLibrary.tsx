import React, { useMemo, useRef, useState } from 'react';
import { Music, Upload, Trash2, FileAudio, Sparkles, ShieldCheck, Lock, LogIn } from 'lucide-react';
import type { UserUploadedSong } from '../../engines/auth/userSongsService';
import { BUNDLED_SONGS, type BundledSongInfo, type SongLevel } from './sampleSongs';

type LibraryFilter = 'all' | 'beginner' | 'intermediate' | 'advanced' | 'uploads';

interface SongLibraryProps {
  activeSongId: string;
  isSignedIn: boolean;
  userDisplayName?: string;
  uploadedSongs: UserUploadedSong[];
  isLoading: boolean;
  uploadError: string | null;
  onSelectBundled: (song: BundledSongInfo) => void;
  onSelectUploaded: (song: UserUploadedSong) => void;
  onUploadFile: (file: File) => void;
  onDeleteUploaded: (id: string) => void;
  onRequestSignIn: (prompt?: string) => void;
}

function getLevelBadgeClass(level: SongLevel): string {
  if (level <= 2) {
    return 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300';
  }
  if (level === 3) {
    return 'border-sky-400/35 bg-sky-500/15 text-sky-300';
  }
  if (level === 4) {
    return 'border-amber-400/40 bg-amber-500/15 text-amber-300';
  }
  return 'border-rose-400/40 bg-rose-500/15 text-rose-300';
}

export const SongLibrary: React.FC<SongLibraryProps> = ({
  activeSongId,
  isSignedIn,
  userDisplayName,
  uploadedSongs,
  isLoading,
  uploadError,
  onSelectBundled,
  onSelectUploaded,
  onUploadFile,
  onDeleteUploaded,
  onRequestSignIn,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('all');

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onUploadFile(files[0]);
  };

  const handleDropzoneClick = () => {
    if (!isSignedIn) {
      onRequestSignIn('Sign in to upload & save your own private .mid / .musicxml songs.');
      return;
    }
    fileInputRef.current?.click();
  };

  const filteredBundled = useMemo(() => {
    if (filter === 'uploads') return [];
    if (filter === 'beginner') return BUNDLED_SONGS.filter((s) => s.level <= 2);
    if (filter === 'intermediate') return BUNDLED_SONGS.filter((s) => s.level === 3);
    if (filter === 'advanced') return BUNDLED_SONGS.filter((s) => s.level >= 4);
    return BUNDLED_SONGS;
  }, [filter]);

  const filterPills: { id: LibraryFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: BUNDLED_SONGS.length },
    {
      id: 'beginner',
      label: 'Lvl 1–2 Beginner',
      count: BUNDLED_SONGS.filter((s) => s.level <= 2).length,
    },
    {
      id: 'intermediate',
      label: 'Lvl 3 Intermediate',
      count: BUNDLED_SONGS.filter((s) => s.level === 3).length,
    },
    {
      id: 'advanced',
      label: 'Lvl 4–5 Advanced',
      count: BUNDLED_SONGS.filter((s) => s.level >= 4).length,
    },
    { id: 'uploads', label: 'My Uploads', count: isSignedIn ? uploadedSongs.length : 0 },
  ];

  return (
    <div
      data-testid="song-library-panel"
      className="rounded-2xl border border-amber-200/15 bg-[#15120f]/95 p-4 shadow-xl"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Music className="h-4 w-4 text-amber-400" />
          <h3 className="font-serif text-sm font-semibold tracking-wide text-stone-100">
            Graded Starter Library &amp; Private Uploads
          </h3>
        </div>
        <span className="text-xs text-stone-400">
          {BUNDLED_SONGS.length} Public Domain &amp; Original Etudes (Lvl 1–5) ·{' '}
          {isSignedIn
            ? `Private uploads for ${userDisplayName || 'your account'}`
            : 'Sign in for private .mid / .musicxml uploads'}
        </span>
      </div>

      {/* Level Filter Pills */}
      <div
        data-testid="library-level-filters"
        className="mb-3 flex flex-wrap items-center gap-1.5"
      >
        {filterPills.map((p) => {
          const active = filter === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilter(p.id)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'border-amber-400/70 bg-amber-400/20 text-amber-100'
                  : 'border-white/10 bg-[#1c1814] text-stone-300 hover:border-white/25 hover:text-white'
              }`}
            >
              {p.id === 'uploads' && !isSignedIn && <Lock className="h-3 w-3 text-stone-400" />}
              <span>{p.label}</span>
              <span className="rounded-full bg-black/30 px-1.5 py-0.2 font-mono text-[10px] text-stone-400">
                {p.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {/* Graded Bundled Songs */}
        {filteredBundled.map((song) => {
          const isActive = activeSongId === song.id;
          const isPd = song.copyrightStatus === 'Global Public Domain';
          return (
            <button
              key={song.id}
              type="button"
              disabled={isLoading}
              onClick={() => onSelectBundled(song)}
              className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                isActive
                  ? 'border-amber-400/70 bg-amber-500/10 shadow-[0_0_20px_rgba(245,158,11,0.12)]'
                  : 'border-white/10 bg-[#1c1814] hover:border-amber-300/35 hover:bg-[#221d18]'
              }`}
            >
              <div>
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${getLevelBadgeClass(
                      song.level
                    )}`}
                  >
                    Lvl {song.level} · {song.difficulty}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                      isPd
                        ? 'border-stone-500/35 bg-stone-500/15 text-stone-300'
                        : 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200'
                    }`}
                  >
                    <ShieldCheck className="h-2.5 w-2.5" />
                    {isPd ? 'Public Domain' : 'Original'}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-stone-100 group-hover:text-amber-200">
                    {song.title}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-stone-400">{song.composer}</p>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-stone-400">
                  {song.description}
                </p>
              </div>
              <div className="mt-3 flex items-center gap-2.5 font-mono text-[11px] text-stone-300">
                <span>{song.bpm} BPM</span>
                <span className="text-stone-600">•</span>
                <span>{song.measures} bars</span>
                <span className="text-stone-600">•</span>
                <span className="text-sky-300">RH + LH</span>
              </div>
            </button>
          );
        })}

        {/* Drag-and-Drop / File Picker Upload Zone (.mid + .musicxml) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={handleDropzoneClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleDropzoneClick();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition-all ${
            isDragging
              ? 'border-sky-400 bg-sky-500/15 text-sky-200'
              : 'border-white/15 bg-[#191512] text-stone-300 hover:border-amber-300/45 hover:bg-[#201b16]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".mid,.midi,.xml,.musicxml,audio/midi,audio/x-midi,application/xml,text/xml"
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-amber-400/10 text-amber-300">
            {isSignedIn ? <Upload className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          </div>
          <span className="text-xs font-semibold text-stone-100">
            {isSignedIn
              ? 'Import .mid or .musicxml file'
              : 'Sign in to import .mid or .musicxml'}
          </span>
          <span className="mt-1 text-[11px] text-stone-400">
            {isSignedIn
              ? 'Saved privately to your account only'
              : 'Uploaded songs stay private to your individual account'}
          </span>
          {uploadError && (
            <span className="mt-2 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] text-rose-300">
              {uploadError}
            </span>
          )}
        </div>
      </div>

      {/* User Uploaded Songs (only visible when signed in) */}
      {(isSignedIn && (uploadedSongs.length > 0 || filter === 'uploads')) && (
        <div className="mt-3 border-t border-white/10 pt-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            <Sparkles className="h-3 w-3 text-sky-400" />
            Your Private Uploads ({uploadedSongs.length})
          </div>
          {uploadedSongs.length === 0 ? (
            <p className="text-xs text-stone-500">
              No custom files imported yet — drop any .mid or .musicxml file above to save it to
              your private library.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {uploadedSongs.map((s) => {
                const idStr = `uploaded-${s.id}`;
                const isActive = activeSongId === idStr;
                return (
                  <div
                    key={idStr}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                      isActive
                        ? 'border-sky-400/70 bg-sky-500/15 text-sky-100'
                        : 'border-white/10 bg-[#1c1814] text-stone-200 hover:border-white/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectUploaded(s)}
                      className="flex items-center gap-2 text-left"
                    >
                      <FileAudio className="h-3.5 w-3.5 text-sky-400" />
                      <span className="max-w-[180px] truncate font-medium">{s.title}</span>
                      {s.bpm && (
                        <span className="font-mono text-[10px] text-stone-400">{s.bpm} BPM</span>
                      )}
                    </button>
                    <button
                      type="button"
                      title="Remove uploaded song"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteUploaded(s.id);
                      }}
                      className="rounded p-1 text-stone-500 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Signed-out state on My Uploads tab */}
      {!isSignedIn && filter === 'uploads' && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/20 bg-amber-400/5 px-4 py-3 text-xs text-stone-300">
          <span>
            Uploaded songs are private to each user. Sign in to view or add your own `.mid` and
            `.musicxml` files.
          </span>
          <button
            type="button"
            onClick={() =>
              onRequestSignIn('Sign in to access your private uploaded .mid / .musicxml songs.')
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-300 cursor-pointer"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
        </div>
      )}
    </div>
  );
};
