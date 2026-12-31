export type SongLevel = 1 | 2 | 3 | 4 | 5;

export type SongDifficulty =
  | 'Beginner'
  | 'Early Intermediate'
  | 'Intermediate'
  | 'Upper Intermediate'
  | 'Advanced';

export type SongCopyrightStatus = 'Global Public Domain' | 'Original Etude';

export interface BundledSongInfo {
  id: string;
  title: string;
  composer: string;
  genre: string;
  level: SongLevel;
  difficulty: SongDifficulty;
  copyrightStatus: SongCopyrightStatus;
  bpm: number;
  measures: number;
  url: string;
  description: string;
}

export const BUNDLED_SONGS: BundledSongInfo[] = [
  // ---- Level 1 (Beginner) ----
  {
    id: 'builtin-minuet-in-g',
    title: 'Minuet in G Major (BWV Anh. 114)',
    composer: 'Christian Petzold / Bach Notebook',
    genre: 'Baroque Classical',
    level: 1,
    difficulty: 'Beginner',
    copyrightStatus: 'Global Public Domain',
    bpm: 112,
    measures: 32,
    url: '/songs/minuet-in-g-bach.mid',
    description:
      'Complete 32-bar Baroque two-voice minuet in G major (3/4) from the Notebook for Anna Magdalena Bach — ideal for hand independence.',
  },
  {
    id: 'builtin-ode-to-joy',
    title: 'Ode to Joy (Symphony No. 9)',
    composer: 'Ludwig van Beethoven',
    genre: 'Classical',
    level: 1,
    difficulty: 'Beginner',
    copyrightStatus: 'Global Public Domain',
    bpm: 100,
    measures: 16,
    url: '/songs/ode-to-joy-beethoven.mid',
    description:
      'Complete 16-bar C major arrangement in a comfortable 5-finger RH position paired with steady LH open-5th bass foundations.',
  },

  // ---- Level 2 (Early Intermediate) ----
  {
    id: 'builtin-gymnopedie-no-1',
    title: 'Gymnopédie No. 1',
    composer: 'Erik Satie',
    genre: 'Impressionist Classical',
    level: 2,
    difficulty: 'Early Intermediate',
    copyrightStatus: 'Global Public Domain',
    bpm: 72,
    measures: 39,
    url: '/songs/gymnopedie-no-1-satie.mid',
    description:
      '39-bar A + B sections in D major (3/4) featuring iconic swaying Gmaj7–Dmaj7 left-hand waltz chords and a floating lyrical melody.',
  },
  {
    id: 'builtin-jazz-blues-f',
    title: '12-Bar Jazz Blues in F',
    composer: 'FretNot Original Etude',
    genre: 'Jazz Blues',
    level: 2,
    difficulty: 'Early Intermediate',
    copyrightStatus: 'Original Etude',
    bpm: 108,
    measures: 24,
    url: '/songs/jazz-blues-in-f.mid',
    description:
      'Two swinging 12-bar choruses in F major (F7–Bb7–Bdim7–Gm7–C9) combining LH jazz shell voicings with blues-scale RH phrasing.',
  },

  // ---- Level 3 (Intermediate) ----
  {
    id: 'builtin-bach-prelude-c',
    title: 'Prelude in C Major (BWV 846)',
    composer: 'J.S. Bach',
    genre: 'Baroque Classical',
    level: 3,
    difficulty: 'Intermediate',
    copyrightStatus: 'Global Public Domain',
    bpm: 76,
    measures: 35,
    url: '/songs/bach-prelude-c-major.mid',
    description:
      'Complete 35-measure Well-Tempered Clavier Book I Urtext Prelude with flowing RH broken-chord arpeggios and sustained LH bass/tenor voices.',
  },
  {
    id: 'builtin-fur-elise',
    title: 'Für Elise (WoO 59)',
    composer: 'Ludwig van Beethoven',
    genre: 'Classical',
    level: 3,
    difficulty: 'Intermediate',
    copyrightStatus: 'Global Public Domain',
    bpm: 64,
    measures: 39,
    url: '/songs/fur-elise-beethoven.mid',
    description:
      'Iconic A minor Bagatelle in 3/8 (♪ = 128 BPM) spanning the main theme, C major & F major lyrical episodes, and authentic LH arpeggios.',
  },
  {
    id: 'builtin-midnight-ballad-c',
    title: 'Midnight Ballad in C',
    composer: 'FretNot Original Etude',
    genre: 'Jazz Ballad',
    level: 3,
    difficulty: 'Intermediate',
    copyrightStatus: 'Original Etude',
    bpm: 88,
    measures: 33,
    url: '/songs/midnight-ballad-c.mid',
    description:
      'Original 32-bar AABA jazz ballad + Cmaj9 coda featuring expressive RH melody over lush LH shell, 7th, and passing diminished voicings.',
  },

  // ---- Level 4 (Upper Intermediate) ----
  {
    id: 'builtin-moonlight-sonata-mvt1',
    title: 'Moonlight Sonata, Mvt. 1 (Op. 27 No. 2)',
    composer: 'Ludwig van Beethoven',
    genre: 'Romantic Classical',
    level: 4,
    difficulty: 'Upper Intermediate',
    copyrightStatus: 'Global Public Domain',
    bpm: 56,
    measures: 24,
    url: '/songs/moonlight-sonata-mvt1.mid',
    description:
      'Atmospheric 24-bar Adagio sostenuto opening and main theme in C# minor with deep LH bass octaves, hushed RH triplets, and singing top melody.',
  },
  {
    id: 'builtin-chopin-prelude-e-minor',
    title: 'Prelude in E Minor (Op. 28 No. 4)',
    composer: 'Frédéric Chopin',
    genre: 'Romantic Classical',
    level: 4,
    difficulty: 'Upper Intermediate',
    copyrightStatus: 'Global Public Domain',
    bpm: 60,
    measures: 25,
    url: '/songs/chopin-prelude-e-minor.mid',
    description:
      'Complete 25-bar Largo masterpiece pairing Chopin’s signature chromatic descending LH eighth-note chords with an expressive singing RH line.',
  },

  // ---- Level 5 (Advanced) ----
  {
    id: 'builtin-the-entertainer',
    title: 'The Entertainer (Intro + Strains A & B)',
    composer: 'Scott Joplin',
    genre: 'Ragtime',
    level: 5,
    difficulty: 'Advanced',
    copyrightStatus: 'Global Public Domain',
    bpm: 84,
    measures: 36,
    url: '/songs/the-entertainer-joplin.mid',
    description:
      '36-bar C major ragtime classic (2/4) featuring the iconic unison octave intro, syncopated RH double-stops/octaves, and crisp stride LH.',
  },
];
