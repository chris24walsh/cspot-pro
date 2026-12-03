import type { HarmonyArrangement } from "./harmonyImport";
import { harmonyTranspose } from "./harmonyTransposition";
import { MIDI_PPQ, performanceBarLength, type PracticeBar, type PracticePerformance } from "./musicPractice";
import type { SongRhythm } from "./songRhythm";

export type HarmonyMix = "all" | "solo" | "highlight" | "custom";
export interface HarmonyPlaybackSettings {
  selected: number; mix: HarmonyMix; volumes: number[];
  follow?: boolean; offset?: number;
  loop: boolean; loopStart: number; loopEnd?: number;
}
export interface VocalPlayback {
  songId: string; revision: string;
  load: () => Promise<HarmonyArrangement>;
  settings: HarmonyPlaybackSettings;
  songKey: string | null; transpose: number;
  request?: number; onOpen?: () => void;
}
export function harmonyVolumes(count: number, mix: HarmonyMix, selected: number, custom: number[] = []) {
  return Array.from({ length: count }, (_, i) => mix === "custom" ? custom[i] ?? 80 : mix === "all" ? 80 : i === selected ? 100 : mix === "highlight" ? 25 : 0);
}
export function harmonyBeat(note: HarmonyArrangement["parts"][number]["notes"][number], bpm = 120) {
  return { beat: note.beat ?? note.time * bpm / 60, duration: note.duration_beats ?? note.duration * bpm / 60 };
}
export function barQuarterLength(bar: PracticeBar, rhythm: SongRhythm) {
  return (bar.numerator ?? rhythm.numerator) * 4 / (bar.denominator ?? rhythm.denominator);
}
export function vocalPracticeBars(arrangement: HarmonyArrangement, rhythm: SongRhythm): PracticeBar[] {
  const end = Math.max(...arrangement.parts.flatMap(part => part.notes.map(note => {
    const value = harmonyBeat(note, arrangement.source_bpm ?? 120); return value.beat + value.duration;
  })));
  const length = rhythm.numerator * 4 / rhythm.denominator;
  return Array.from({ length: Math.max(1, Math.ceil((end - (arrangement.start_beat ?? 0)) / length)) }, () => ({ section: "Vocal parts", chords: [] }));
}

// The MIDI's first musical beat maps to the first chart bar after start_beat.
// Count-in and the existing chord intro remain transport-only lead-ins.
export function addHarmonyToPerformance(music: PracticePerformance, arrangement: HarmonyArrangement, options: {
  sourceBeat: number; introBars: number; songKey: string | null; transpose: number;
  settings: HarmonyPlaybackSettings;
}): PracticePerformance {
  const introTicks = music.bars.slice(0, options.introBars).reduce((sum, _bar, i) => sum + performanceBarLength(music, i), 0);
  const start = music.countInTicks + introTicks;
  const source = options.sourceBeat + (arrangement.start_beat ?? 0);
  const shift = harmonyTranspose(arrangement.source_key, options.songKey, options.transpose,
    options.settings.follow ?? arrangement.follow_song_key ?? true,
    options.settings.offset ?? arrangement.transpose_offset ?? 0);
  const notes = [...music.notes];
  for (const [part, line] of arrangement.parts.entries()) {
    for (const note of line.notes) {
      const { beat, duration } = harmonyBeat(note, arrangement.source_bpm ?? 120);
      const tick = start + (beat - source) * MIDI_PPQ;
      const onset = Math.max(start, tick);
      const finish = Math.min(music.totalTicks, tick + duration * MIDI_PPQ);
      if (finish <= onset) continue;
      const pitch = note.midi + shift;
      if (pitch < 0 || pitch > 127) throw new Error("This transposition puts vocal notes outside the MIDI range. Reduce Extra transpose.");
      notes.push({ tick: onset, duration: finish - onset, pitch, velocity: Math.max(1, Math.round(note.velocity * 127)), channel: 0, vocalPart: part });
    }
  }
  if (!notes.some(note => note.vocalPart !== undefined)) throw new Error("No vocal notes fall within these song bars. Check MIDI lead-in beats and the bar range.");
  return { ...music, notes: notes.sort((a, b) => a.tick - b.tick), loopStartTicks: options.settings.loop ? start : undefined };
}
