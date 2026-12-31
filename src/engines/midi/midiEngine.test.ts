import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveMidiStore } from "../../store/useLiveMidiStore";
import { MidiEngine } from "./midiEngine";
import { parseRawMidiMessage } from "./webMidiAdapter";
import type { MidiEvent } from "./types";

describe("parseRawMidiMessage", () => {
  it("parses Note On with positive velocity", () => {
    const ev = parseRawMidiMessage([0x90, 60, 100], 123.45);
    expect(ev).toMatchObject({
      type: "noteon",
      midi: 60,
      rawVelocity: 100,
      channel: 0,
      timestamp: 123.45,
      source: "midi",
    });
    expect(ev?.type === "noteon" && ev.velocity).toBeCloseTo(100 / 127, 4);
  });

  it("treats Note On with velocity 0 as Note Off", () => {
    const ev = parseRawMidiMessage([0x92, 64, 0], 200);
    expect(ev).toEqual({
      type: "noteoff",
      midi: 64,
      velocity: 0,
      rawVelocity: 0,
      timestamp: 200,
      source: "midi",
      channel: 2,
    });
  });

  it("parses explicit Note Off (0x80)", () => {
    const ev = parseRawMidiMessage([0x80, 67, 64], 300);
    expect(ev?.type).toBe("noteoff");
    expect(ev && "midi" in ev ? ev.midi : null).toBe(67);
  });

  it("parses CC64 sustain pedal on and off", () => {
    const down = parseRawMidiMessage([0xb0, 64, 127], 400);
    expect(down).toMatchObject({ type: "cc64", sustainDown: true, value: 127 });

    const up = parseRawMidiMessage([0xb0, 64, 0], 450);
    expect(up).toMatchObject({ type: "cc64", sustainDown: false, value: 0 });
  });
});

describe("MidiEngine", () => {
  let engine: MidiEngine;

  beforeEach(() => {
    useLiveMidiStore.getState().clearAllNotes();
    useLiveMidiStore.getState().setSelectedDeviceId(null);
    engine = new MidiEngine();
    engine.setAudioPassthrough(false);
  });

  it("updates heldNotes, soundingNotes, and activeMidiNumbers on virtual Note On/Off", () => {
    const events: MidiEvent[] = [];
    const unsub = engine.subscribe((e) => events.push(e));

    engine.triggerVirtualNoteOn(60, 0.9);
    engine.triggerVirtualNoteOn(64, 0.8);
    engine.triggerVirtualNoteOn(67, 0.7);

    const s1 = useLiveMidiStore.getState();
    expect(s1.activeMidiNumbers).toEqual([60, 64, 67]);
    expect(s1.heldNotes.size).toBe(3);
    expect(s1.soundingNotes.size).toBe(3);
    expect(events).toHaveLength(3);

    engine.triggerVirtualNoteOff(64);
    const s2 = useLiveMidiStore.getState();
    expect(s2.activeMidiNumbers).toEqual([60, 67]);
    expect(s2.heldNotes.has(64)).toBe(false);
    expect(s2.soundingNotes.has(64)).toBe(false);

    unsub();
  });

  it("holds released notes in soundingNotes while CC64 sustain pedal is down, then clears on release", () => {
    engine.handleRawMidiMessage([0x90, 60, 100], 10);
    engine.handleRawMidiMessage([0xb0, 64, 127], 20); // sustain down
    engine.handleRawMidiMessage([0x90, 60, 0], 30); // note off via vel=0

    const whileSustained = useLiveMidiStore.getState();
    expect(whileSustained.sustainDown).toBe(true);
    expect(whileSustained.heldNotes.has(60)).toBe(false);
    expect(whileSustained.soundingNotes.has(60)).toBe(true);
    expect(whileSustained.soundingNotes.get(60)?.sustained).toBe(true);
    expect(whileSustained.activeMidiNumbers).toEqual([60]);

    // Hold another note while sustain is down
    engine.handleRawMidiMessage([0x90, 64, 95], 40);
    expect(useLiveMidiStore.getState().activeMidiNumbers).toEqual([60, 64]);

    // Release sustain: 60 stops sounding, 64 remains because still held
    engine.handleRawMidiMessage([0xb0, 64, 0], 50);
    const afterRelease = useLiveMidiStore.getState();
    expect(afterRelease.sustainDown).toBe(false);
    expect(afterRelease.activeMidiNumbers).toEqual([64]);
    expect(afterRelease.heldNotes.has(64)).toBe(true);
    expect(afterRelease.soundingNotes.has(60)).toBe(false);
  });

  it("isolates throwing subscribers so other listeners still receive events", () => {
    const goodListener = vi.fn();
    engine.subscribe(() => {
      throw new Error("boom");
    });
    engine.subscribe(goodListener);

    engine.triggerVirtualNoteOn(72, 100);
    expect(goodListener).toHaveBeenCalledTimes(1);
    expect(goodListener.mock.calls[0][0]).toMatchObject({
      type: "noteon",
      midi: 72,
      rawVelocity: 100,
    });
  });

  it("tracks selectedDeviceId via selectDevice", () => {
    engine.selectDevice("usb-midi-1");
    expect(useLiveMidiStore.getState().selectedDeviceId).toBe("usb-midi-1");
    engine.selectDevice(null);
    expect(useLiveMidiStore.getState().selectedDeviceId).toBeNull();
  });

  it("supports virtual sustain latch so 4-note chords like Abm9 can be rolled cleanly", () => {
    engine.setVirtualSustain(true);
    // Roll Gb (54), Ab (56), Bb (58), Cb/B (59) one key at a time
    for (const midi of [54, 56, 58, 59]) {
      engine.triggerVirtualNoteOn(midi, 0.82);
      engine.triggerVirtualNoteOff(midi);
    }
    expect(useLiveMidiStore.getState().activeMidiNumbers).toEqual([54, 56, 58, 59]);

    engine.setVirtualSustain(false);
    expect(useLiveMidiStore.getState().activeMidiNumbers).toEqual([]);
  });
});
