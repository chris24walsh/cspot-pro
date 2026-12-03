import { Midi } from "@tonejs/midi";
import { AUTH_REQUIRED_EVENT, buildAbsoluteApiUrl } from "./api";

export type HarmonyPart = {
  name: string;
  notes: { time: number; duration: number; midi: number; velocity: number; beat?: number | null; duration_beats?: number | null }[];
};
export type HarmonySource = { id: string; extension: string; pages: number; musicxml: boolean };
export type HarmonySummary = { revision: string; title: string; duration: number; parts: string[]; source: HarmonySource | null };
export type HarmonyArrangement = {
  title: string; duration: number; parts: HarmonyPart[];
  revision?: string; source?: HarmonySource | null; source_job_id?: string; warnings?: string[];
  source_key?: string | null; follow_song_key?: boolean; transpose_offset?: number;
  source_bpm?: number | null; start_beat?: number;
};
export type Recognition = {
  id: string;
  status: "processing" | "ready" | "failed" | "cancelled";
  stage: string;
  pages: number;
  error: string | null;
  warnings: string[];
};

export function recognitionUrl(id: string, suffix = "") {
  return buildAbsoluteApiUrl(`/api/v1/music/harmony/recognitions/${encodeURIComponent(id)}${suffix}`);
}

export function songHarmonyUrl(songId: string, suffix = "") {
  return buildAbsoluteApiUrl(`/api/v1/music/songs/${encodeURIComponent(songId)}/harmony${suffix}`);
}

export async function harmonyRequest(url: string, options: RequestInit = {}) {
  const response = await fetch(url, { cache: "no-store", ...options, credentials: "include" });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
    const result = await response.json().catch(() => ({}));
    throw new Error(typeof result.detail === "string" ? result.detail : "Could not import this score.");
  }
  return response;
}

export function parseHarmonyMidi(bytes: ArrayBuffer, filename: string): HarmonyArrangement {
  const midi = new Midi(bytes);
  const parts = midi.tracks.filter(track => track.notes.length).map((track, i) => ({
    name: (track.name || `Part ${i + 1}`).slice(0, 60),
    notes: track.notes.map(note => ({
      time: note.time, duration: note.duration, midi: note.midi, velocity: note.velocity,
      beat: note.ticks / midi.header.ppq, duration_beats: note.durationTicks / midi.header.ppq,
    })),
  }));
  if (!parts.length || !Number.isFinite(midi.duration) || midi.duration <= 0) {
    throw new Error("No playable notes were found in this file.");
  }
  if (parts.length > 32 || parts.reduce((sum, part) => sum + part.notes.length, 0) > 50000 || midi.duration > 3600) {
    throw new Error("This arrangement is too large for practice playback.");
  }
  return {
    title: (midi.name || filename.replace(/\.[^.]+$/, "")).slice(0, 220), duration: midi.duration, parts,
    source_key: midi.header.keySignatures[0]?.key ?? null,
    source_bpm: midi.header.tempos[0]?.bpm ?? 120,
  };
}

export function waitForRecognition(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Import cancelled", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, 1500);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}
