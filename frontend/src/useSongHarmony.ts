import { useCallback, useEffect, useRef, useState } from "react";
import { getSongHarmony, type Song } from "./api";
import type { HarmonyArrangement } from "./harmonyImport";
import type { HarmonyPlaybackSettings } from "./harmonyPlayback";

export function useSongHarmony(song: Song | null, open: boolean) {
  const key = `${song?.id}:${song?.harmony?.revision}`;
  const current = useRef(key); current.current = key;
  const cache = useRef<{ key: string; promise: Promise<HarmonyArrangement> } | null>(null);
  const [arrangement, setArrangement] = useState<HarmonyArrangement | null>(null);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<HarmonyPlaybackSettings>({ selected: 0, mix: "all", volumes: [], loop: false, loopStart: 1 });
  useEffect(() => {
    setArrangement(null); setError("");
    setSettings({ selected: 0, mix: "all", volumes: [], loop: false, loopStart: 1 });
  }, [key]);
  const load = useCallback(async () => {
    if (!song?.harmony) throw new Error("No vocal arrangement is saved for this song.");
    if (cache.current?.key === key) return cache.current.promise;
    const promise = getSongHarmony(song.id).then(async data => {
      // Older saved imports stored seconds only. Recover musical beats from the
      // durable source before using them on the song's bar clock.
      const { restoreHarmonyBeats } = await import("./restoreHarmonyBeats");
      const restored = await restoreHarmonyBeats(song.id, data);
      if (current.current === key) { setArrangement(restored); setError(""); }
      return restored;
    }).catch(reason => {
      if (current.current === key) { setError(reason instanceof Error ? reason.message : "Could not load vocal parts."); cache.current = null; }
      throw reason;
    });
    cache.current = { key, promise }; return promise;
  }, [song?.id, song?.harmony?.revision]);
  useEffect(() => { if (open && song?.harmony) void load().catch(() => {}); }, [open, load]);
  return { arrangement, settings, setSettings, load, error };
}
