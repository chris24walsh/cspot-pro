import { Midi } from "@tonejs/midi";
import { buildAbsoluteApiUrl } from "./api";
import { harmonyRequest, songHarmonyUrl, type HarmonyArrangement } from "./harmonyImport";

export async function restoreHarmonyBeats(songId: string, data: HarmonyArrangement): Promise<HarmonyArrangement> {
  if (data.parts.every(part => part.notes.every(note => note.beat != null && note.duration_beats != null))) return data;
  let bytes: ArrayBuffer | null = null;
  if (data.source?.extension === ".mid" || data.source?.extension === ".midi") {
    bytes = await (await harmonyRequest(songHarmonyUrl(songId, "/files/original"))).arrayBuffer();
  } else if (data.source?.musicxml) {
    const xml = await (await harmonyRequest(songHarmonyUrl(songId, "/files/musicxml"))).blob();
    const body = new FormData(); body.append("file", xml, "score.musicxml");
    const response = await harmonyRequest(buildAbsoluteApiUrl("/api/v1/music/harmony/convert"), { method: "POST", body });
    bytes = await response.arrayBuffer();
  }
  if (!bytes) return data;
  const midi = new Midi(bytes);
  return { ...data, source_bpm: midi.header.tempos[0]?.bpm ?? 120,
    parts: data.parts.map(part => ({ ...part, notes: part.notes.map(note => ({ ...note,
      beat: midi.header.secondsToTicks(note.time) / midi.header.ppq,
      duration_beats: (midi.header.secondsToTicks(note.time + note.duration) - midi.header.secondsToTicks(note.time)) / midi.header.ppq,
    })) })),
  };
}
