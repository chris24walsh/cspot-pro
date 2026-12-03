import { expect, it } from "vitest";
import { addHarmonyToPerformance, harmonyVolumes, vocalPracticeBars } from "./harmonyPlayback";
import { buildPracticePerformance, MIDI_PPQ } from "./musicPractice";
import type { HarmonyArrangement } from "./harmonyImport";
const arrangement: HarmonyArrangement = { title: "Parts", duration: 8, source_key: "C", source_bpm: 60, start_beat: 1, parts: [{ name: "Soprano", notes: [{ midi: 60, velocity: 0.8, time: 5, duration: 2, beat: 5, duration_beats: 2 }] }] };
const rhythm = { numerator: 4, denominator: 4 as const, bpm: 90, notes: "", intro_bars: 1, patterns: [] };
it("maps source beats to the selected chart bar at song tempo after count-in and intro", () => {
  const music = buildPracticePerformance(rhythm, { mode: "song", bars: [{ section: "V1", chords: [] }, { section: "V1", chords: [] }], countIn: true, chords: false });
  const result = addHarmonyToPerformance(music, arrangement, { sourceBeat: 4, introBars: 1, songKey: "D", transpose: 0, settings: { selected: 0, mix: "solo", volumes: [], loop: true, loopStart: 2 } });
  expect(result.quarterBpm).toBe(90);
  expect(result.notes.find(note => note.vocalPart === 0)).toMatchObject({ tick: 8 * MIDI_PPQ, duration: 2 * MIDI_PPQ, pitch: 62 });
  expect(result.loopStartTicks).toBe(8 * MIDI_PPQ);
});
it("derives bars without lyric markers and supports silent or highlighted parts", () => {
  expect(vocalPracticeBars(arrangement, rhythm)).toHaveLength(2);
  expect(harmonyVolumes(4, "solo", 1)).toEqual([0, 100, 0, 0]);
  expect(harmonyVolumes(4, "highlight", 1)).toEqual([25, 100, 25, 25]);
  expect(harmonyVolumes(2, "custom", 0, [0, 60])).toEqual([0, 60]);
});
