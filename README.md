# FretNot — Piano, Guitar & Music Theory Studio

An interactive browser-based music practice studio combining **Web MIDI**, sampled grand piano & nylon guitar audio, a falling-notes & synced grand-staff **Song Trainer**, **Theory Quizzer & Ear Training**, **Guitar Studio** fretboard voicing engine, and an **AI Music Coach**.

## Features

- **Piano Studio**: Live USB MIDI & QWERTY keyboard (`Z–M`, `Q–P`, hold `Shift` for sustain pedal) with real-time chord detection, slash/inversion recognition, color-coded chord-tone roles, scale overlays, and sampled grand piano playback (`smplr`).
- **Song Trainer**:
  - Retina falling-notes highway + **Synced VexFlow Grand Staff** (`Falling Notes`, `Split View`, and `Sheet Music` modes)
  - 10 bundled graded pieces (Levels 1–5, Global Public Domain & Original Etudes)
  - **Rhythm Mode** (millisecond timing grading, latency offset, measure breakdown) & **Wait Mode** (pauses at upcoming notes/chords until played)
  - Lossless tempo scaling (40%–120%), hand isolation (Both / RH / LH), A–B measure looping, and **Multi-Track MIDI Mapper** with automatic percussion channel filtering
  - Import custom **`.mid` / `.midi`** and **`.xml` / `.musicxml`** files (privately scoped per signed-in user via Firebase Firestore)
- **Theory Quizzer, Ear Training & Fluency Test**:
  - Interactive MIDI drills (Chord Builder, Inversions, Scale Runner, Progressions, Grand Staff Sight-Reading)
  - 4-mode Ear Training suite (Intervals, Chord Qualities, Inversions, Functional Progressions) with Piano/Guitar toggle
  - 10-question Daily Diagnostic Fluency Test (0–1000 score)
- **Guitar Studio**: Interactive 15-fret guitar fretboard with human-playable standard-first voicing search, live chord detection, progression builder, Live MIDI Mirroring, and AI voicing insights.
- **AI Music Coach**: Analyzes practice telemetry from IndexedDB (and works offline if no `GEMINI_API_KEY` is configured) with 1-click playable drills.
- **Optional Auth**: Works completely without signing in (guests see all 10 built-in songs). Optional Email/Password + Google Sign-In via Firebase Auth unlocks private cloud `.mid`/`.musicxml` uploads.

## Local Development

```bash
npm install
npm run dev
```

Run tests & build:

```bash
npm run test
npm run build
```

## Environment Variables (Optional)

Copy `.env.example` to `.env.local`:

- `GEMINI_API_KEY` — Enables live Gemini AI Coach & Guitar AI insights via `/api/gemini` (Vercel serverless function).
- `VITE_FIREBASE_*` — Enables Firebase Auth (Email/Password + Google) & private Firestore song storage. See [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) for setup and security rules.

## Deploying to Vercel

1. Push to GitHub and import the repository in Vercel (Preset: **Vite**, Build: `npm run build`, Output: `dist`).
2. Add your `VITE_FIREBASE_*` and `GEMINI_API_KEY` environment variables in Vercel.
3. Add your `*.vercel.app` domain under **Firebase Console → Authentication → Settings → Authorized domains**.
