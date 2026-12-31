import Dexie, { type Table } from "dexie";

export interface StoredSong {
  id?: number;
  userId?: string;
  title: string;
  composer?: string;
  fileName: string;
  bpm?: number;
  durationSec?: number;
  midiData: ArrayBuffer;
  createdAt: number;
}

export interface LocalUserRecord {
  email: string; // normalized lowercase primary key
  uid: string;
  displayName: string;
  saltHex: string;
  passwordHashHex: string;
  createdAt: number;
}

export interface PracticeSessionRecord {
  id?: number;
  tool: "songs" | "quizzer" | "piano" | "fretnot";
  songTitle?: string;
  mode?: string;
  score?: number;
  accuracy: number;
  streak?: number;
  avgTimingDeltaMs?: number;
  weakMeasures?: number[];
  weakCategories?: string[];
  chordsPracticed?: string[];
  durationSec?: number;
  notesHit?: number;
  notesMissed?: number;
  createdAt: number;
}

export interface QuizProgressRecord {
  category: string;
  attempts: number;
  correct: number;
  streak: number;
  bestStreak: number;
  avgResponseMs: number;
  mastery: number; // 0..100
  updatedAt: number;
}

export class TheoryCoachDB extends Dexie {
  songs!: Table<StoredSong, number>;
  localUsers!: Table<LocalUserRecord, string>;
  practiceSessions!: Table<PracticeSessionRecord, number>;
  quizProgress!: Table<QuizProgressRecord, string>;

  constructor() {
    super("TheoryCoachDB");
    this.version(1).stores({
      songs: "++id, title, createdAt",
      practiceSessions: "++id, tool, songTitle, createdAt",
      quizProgress: "category",
    });
    this.version(2).stores({
      songs: "++id, userId, title, createdAt",
      localUsers: "&email, uid",
      practiceSessions: "++id, tool, songTitle, createdAt",
      quizProgress: "category",
    });
  }
}

export const db = new TheoryCoachDB();
