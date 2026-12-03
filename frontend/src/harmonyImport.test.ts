import { Midi } from "@tonejs/midi";
import { expect, it } from "vitest";
import { parseHarmonyMidi } from "./harmonyImport";

it("preserves separate vocal tracks and MIDI tempo changes", () => {
  const midi = new Midi();
  midi.header.tempos = [{ ticks: 0, bpm: 60 }, { ticks: 480, bpm: 120 }];
  midi.header.update();
  for (const [name, pitch] of [["Soprano", 72], ["Bass", 48]] as const) {
    const track = midi.addTrack(); track.name = name;
    track.addNote({ midi: pitch, ticks: 0, durationTicks: 960 });
  }
  const parsed = parseHarmonyMidi(Uint8Array.from(midi.toArray()).buffer, "carol.mid");
  expect(parsed.parts.map(part => part.name)).toEqual(["Soprano", "Bass"]);
  expect(parsed.parts[0].notes[0].duration).toBeCloseTo(1.5);
  expect(parsed.parts[1].notes[0].midi).toBe(48);
});

it("rejects scores without playable notes", () => {
  expect(() => parseHarmonyMidi(Uint8Array.from(new Midi().toArray()).buffer, "empty.mid")).toThrow("No playable notes");
});
