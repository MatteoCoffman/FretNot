import { describe, expect, it } from "vitest";
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  listUserSongs,
  saveUserSong,
} from "./userSongsService";

describe("userSongsService", () => {
  it("returns an empty array for signed-out guests so only the 10 bundled songs show up", async () => {
    expect(await listUserSongs(null)).toEqual([]);
    expect(await listUserSongs(undefined)).toEqual([]);
    expect(await listUserSongs("")).toEqual([]);
  });

  it("rejects saving uploaded songs without an authenticated userId", async () => {
    const sample = new Uint8Array([0x4d, 0x54, 0x68, 0x64]).buffer;
    await expect(
      saveUserSong("", {
        title: "Test MIDI",
        fileName: "test.mid",
        midiData: sample,
      })
    ).rejects.toThrow(/signed in/i);
  });

  it("round-trips binary MIDI ArrayBuffers cleanly through Base64 for Firestore storage", () => {
    const original = new Uint8Array([
      0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
      0x00, 0x01, 0x00, 0x02, 0x01, 0xe0, 0xff, 0x7f,
    ]);
    const b64 = arrayBufferToBase64(original.buffer);
    const decoded = new Uint8Array(base64ToArrayBuffer(b64));
    expect(Array.from(decoded)).toEqual(Array.from(original));
  });
});
