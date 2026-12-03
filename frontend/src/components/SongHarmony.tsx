import { Download, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Song } from "../api";
import { MUSICAL_KEYS } from "../chordSheet";
import { harmonyKey } from "../harmonyTransposition";
import { harmonyRequest, songHarmonyUrl, type HarmonyArrangement, type Recognition } from "../harmonyImport";
import { HarmonyPlayer } from "./HarmonyPlayer";
import { HarmonyImportControls, HarmonySourceReview } from "./HarmonyImportControls";

function SavedSource({ songId, arrangement }: { songId: string; arrangement: HarmonyArrangement }) {
  const [page, setPage] = useState(1);
  const source = arrangement.source;
  if (!source) return null;
  return <details className="harmony-saved-source"><summary>Saved source score</summary>
    <div className="harmony-source-actions">
      <a href={songHarmonyUrl(songId, "/files/original")}><Download size={15} aria-hidden="true" />Original</a>
      {source.musicxml && <a href={songHarmonyUrl(songId, "/files/musicxml")}><Download size={15} aria-hidden="true" />MusicXML</a>}
      {source.pages > 0 && <label>Page <select value={page} onChange={event => setPage(Number(event.target.value))}>{Array.from({ length: source.pages }, (_, i) => <option key={i} value={i + 1}>{i + 1} of {source.pages}</option>)}</select></label>}
    </div>
    {source.pages > 0 && <div className="harmony-score-page"><img src={songHarmonyUrl(songId, `/files/page-${page}`)} alt={`Saved score page ${page}`} /></div>}
  </details>;
}

export function SongHarmonyEditor({ song, active, canEdit, songKey, onChange, onBusyChange }: {
  song: Song; active: boolean; canEdit: boolean; songKey?: string | null;
  onChange: (arrangement: HarmonyArrangement | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [arrangement, setArrangement] = useState<HarmonyArrangement | null>(null);
  const [recognition, setRecognition] = useState<Recognition | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController(); request.current = controller;
    setError(""); setRecognition(null); setReviewing(false);
    if (!song.harmony) { setArrangement(null); setLoading(false); return () => controller.abort(); }
    setLoading(true);
    void harmonyRequest(songHarmonyUrl(song.id), { signal: controller.signal }).then(response => response.json()).then(data => {
      if (!controller.signal.aborted) setArrangement(data as HarmonyArrangement);
    }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load vocal parts."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [song.id, song.harmony?.revision]);
  useEffect(() => { onBusyChange(importing || reviewing || loading); }, [importing, reviewing, loading, onBusyChange]);
  function change(next: HarmonyArrangement) { setArrangement(next); onChange(next); }
  return <section className="harmony-practice harmony-song-editor" aria-label="Song harmony arrangement">
    <p>Upload an arrangement, review and name the vocal parts, then Save the song. Parts and source files will be available in Worship Live.</p>
    {canEdit && <HarmonyImportControls persistSource onBusyChange={setImporting}
      onStart={() => { request.current?.abort(); setLoading(false); setError(""); }}
      onLoaded={(data, recognised) => {
        const next = { ...data, source_key: harmonyKey(data.source_key) ?? harmonyKey(songKey) };
        change(next); setRecognition(recognised); setReviewing(Boolean(recognised));
      }} />}
    {loading && <p role="status">Loading saved vocal parts…</p>}
    {error && <p role="alert">{error}</p>}
    {arrangement ? <fieldset className="harmony-editor-fields" disabled={loading || importing}>
      <div className="harmony-arrangement-header">{canEdit ? <label>Arrangement <input aria-label="Arrangement title" maxLength={220} value={arrangement.title} onChange={event => change({ ...arrangement, title: event.target.value })} /></label> : <strong>{arrangement.title}</strong>}
        {canEdit && <button type="button" disabled={importing} onClick={() => { setArrangement(null); setRecognition(null); setReviewing(false); onChange(null); }}><Trash2 size={15} aria-hidden="true" />Remove arrangement</button>}
      </div>
      {recognition && <HarmonySourceReview recognition={recognition} reviewing={reviewing} onAccept={() => setReviewing(false)} />}
      {!recognition && arrangement.source && <SavedSource songId={song.id} arrangement={arrangement} />}
      {canEdit && <label className="harmony-score-key">Score key <select aria-label="Uploaded score key" value={arrangement.source_key ?? ""} disabled={importing} onChange={event => change({ ...arrangement, source_key: event.target.value || null })}>
        <option value="">Unknown · follow song transposition</option>{MUSICAL_KEYS.map(key => <option key={key} value={key}>{key}</option>)}
      </select><small>The key of the uploaded notes, used to align playback with the song key.</small></label>}
      {!recognition && arrangement.warnings?.map((message, index) => <p role="status" key={index}>{message}</p>)}
      <HarmonyPlayer key={arrangement.source_job_id ?? arrangement.revision ?? "draft"} arrangement={arrangement} active={active && !importing && !loading} songKey={songKey} onChange={canEdit ? change : undefined} />
    </fieldset> : !loading && <p>No vocal arrangement saved for this song.</p>}
  </section>;
}

export function SongHarmonyPlayback({ song, active, songKey, transpose = 0 }: {
  song: Song; active: boolean; songKey: string | null; transpose?: number;
}) {
  const [arrangement, setArrangement] = useState<HarmonyArrangement | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController(); setArrangement(null); setError("");
    void harmonyRequest(songHarmonyUrl(song.id), { signal: controller.signal }).then(response => response.json()).then(data => {
      if (!controller.signal.aborted) setArrangement(data as HarmonyArrangement);
    }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load vocal parts."); });
    return () => controller.abort();
  }, [song.id, song.harmony?.revision]);
  return <section className="musician-harmony-panel" aria-label="Worship vocal parts">
    <strong>{song.title} · Vocal parts</strong>
    {error ? <p role="alert">{error}</p> : !arrangement ? <p role="status">Loading vocal parts…</p> : <>
      {arrangement.warnings?.map((message, index) => <p role="status" key={index}>{message}</p>)}
      <HarmonyPlayer key={`${song.id}:${arrangement.revision}`} arrangement={arrangement} active={active} songKey={songKey} songTranspose={transpose} />
    </>}
  </section>;
}
