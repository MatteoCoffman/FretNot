import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "../storage/db";
import { getFirebaseDb } from "./firebaseConfig";

export interface UserUploadedSong {
  id: string;
  userId: string;
  title: string;
  fileName: string;
  bpm?: number;
  durationSec?: number;
  midiData: ArrayBuffer;
  createdAt: number;
}

export interface SaveUserSongInput {
  title: string;
  fileName: string;
  bpm?: number;
  durationSec?: number;
  midiData: ArrayBuffer;
}

// Keep Firestore documents comfortably under Firestore's 1 MiB document ceiling (~700 KB raw -> ~933 KB base64)
const MAX_CLOUD_SONG_BYTES = 700 * 1024;

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString("base64");
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  if (typeof atob === "function") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }
  const buf = Buffer.from(base64, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/**
 * Lists ONLY the songs owned by `userId`.
 * Guests (null/empty userId) always receive an empty array so only the 10 bundled songs show up.
 */
export async function listUserSongs(userId: string | null | undefined): Promise<UserUploadedSong[]> {
  if (!userId) return [];

  const firestore = getFirebaseDb();
  if (firestore) {
    const songsRef = collection(firestore, "users", userId, "songs");
    const q = query(songsRef, orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    const results: UserUploadedSong[] = [];

    snap.forEach((docSnap) => {
      const data = docSnap.data() as {
        userId?: string;
        title?: string;
        fileName?: string;
        bpm?: number;
        durationSec?: number;
        fileDataBase64?: string;
        createdAt?: number;
      };
      if (!data.fileDataBase64) return;
      results.push({
        id: docSnap.id,
        userId: data.userId ?? userId,
        title: data.title ?? "Untitled Song",
        fileName: data.fileName ?? "song.mid",
        bpm: data.bpm,
        durationSec: data.durationSec,
        midiData: base64ToArrayBuffer(data.fileDataBase64),
        createdAt: data.createdAt ?? Date.now(),
      });
    });

    return results;
  }

  // Local fallback mode (Dexie strictly filtered by userId)
  const rows = await db.songs.where("userId").equals(userId).toArray();
  rows.sort((a, b) => b.createdAt - a.createdAt);

  return rows
    .filter((r): r is typeof r & { id: number; userId: string } => r.id !== undefined && r.userId === userId)
    .map((r) => ({
      id: String(r.id),
      userId: r.userId,
      title: r.title,
      fileName: r.fileName,
      bpm: r.bpm,
      durationSec: r.durationSec,
      midiData: r.midiData,
      createdAt: r.createdAt,
    }));
}

/**
 * Saves an uploaded .mid or .musicxml file privately under `userId`.
 */
export async function saveUserSong(
  userId: string,
  input: SaveUserSongInput
): Promise<UserUploadedSong> {
  if (!userId) {
    throw new Error("You must be signed in to save uploaded songs.");
  }

  const createdAt = Date.now();
  const firestore = getFirebaseDb();

  if (firestore) {
    if (input.midiData.byteLength > MAX_CLOUD_SONG_BYTES) {
      throw new Error(
        "File exceeds the 700 KB cloud storage limit for MIDI/MusicXML uploads."
      );
    }
    const songsRef = collection(firestore, "users", userId, "songs");
    const docRef = await addDoc(songsRef, {
      userId,
      title: input.title,
      fileName: input.fileName,
      bpm: input.bpm ?? null,
      durationSec: input.durationSec ?? null,
      fileDataBase64: arrayBufferToBase64(input.midiData),
      createdAt,
    });
    return {
      id: docRef.id,
      userId,
      title: input.title,
      fileName: input.fileName,
      bpm: input.bpm,
      durationSec: input.durationSec,
      midiData: input.midiData,
      createdAt,
    };
  }

  // Local Dexie mode scoped strictly to userId
  const id = await db.songs.add({
    userId,
    title: input.title,
    fileName: input.fileName,
    bpm: input.bpm,
    durationSec: input.durationSec,
    midiData: input.midiData,
    createdAt,
  });

  return {
    id: String(id),
    userId,
    title: input.title,
    fileName: input.fileName,
    bpm: input.bpm,
    durationSec: input.durationSec,
    midiData: input.midiData,
    createdAt,
  };
}

/**
 * Deletes a user's uploaded song, enforcing ownership by `userId`.
 */
export async function deleteUserSong(userId: string, songId: string): Promise<void> {
  if (!userId || !songId) return;

  const firestore = getFirebaseDb();
  if (firestore) {
    const docRef = doc(firestore, "users", userId, "songs", songId);
    await deleteDoc(docRef);
    return;
  }

  const numericId = Number(songId);
  if (!Number.isFinite(numericId)) return;
  const existing = await db.songs.get(numericId);
  if (existing && existing.userId === userId) {
    await db.songs.delete(numericId);
  }
}
