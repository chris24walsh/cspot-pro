import { harmonyVolumes, vocalPracticeBars, type HarmonyPlaybackSettings } from "../harmonyPlayback";
import { Download, Trash2, X } from "lucide-react";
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
    void harmonyRequest(songHarmonyUrl(song.id), { signal: controller.signal }).then(response => response.json()).then(async data => {
      const { restoreHarmonyBeats } = await import("../restoreHarmonyBeats");
      const restored = await restoreHarmonyBeats(song.id, data as HarmonyArrangement);
      if (!controller.signal.aborted) setArrangement(restored);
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
      {canEdit && <label>MIDI lead-in beats <input type="number" min="0" value={arrangement.start_beat ?? 0} onChange={event => change({ ...arrangement, start_beat: Number(event.target.value) })} /><small>Skip these quarter-note beats before chart bar 1.</small></label>}
      {!recognition && arrangement.warnings?.map((message, index) => <p role="status" key={index}>{message}</p>)}
      <HarmonyPlayer key={arrangement.source_job_id ?? arrangement.revision ?? "draft"} arrangement={arrangement} rhythm={song.rhythm} active={active && !importing && !loading} songKey={songKey} onChange={canEdit ? change : undefined} />
    </fieldset> : !loading && <p>No vocal arrangement saved for this song.</p>}
  </section>;
}

export function SongHarmonyPlayback({ song, active, arrangement, settings, onSettingsChange, error, barCount, onPlay, onClose }: {
  song: Song; active: boolean; songKey: string | null; transpose?: number;
  arrangement: HarmonyArrangement | null; settings: HarmonyPlaybackSettings;
  onSettingsChange: (settings: HarmonyPlaybackSettings) => void; error: string;
  barCount: number; onPlay: () => void; onClose?: () => void;
}) {
  const change = (patch: Partial<HarmonyPlaybackSettings>) => onSettingsChange({ ...settings, ...patch });
  const count = barCount || (arrangement ? vocalPracticeBars(arrangement, song.rhythm ?? { numerator: 4, denominator: 4, bpm: arrangement.source_bpm ?? 120, patterns: [], notes: "", intro_bars: 0 }).length : 1);
  const volumes = harmonyVolumes(arrangement?.parts.length ?? 0, settings.mix, settings.selected, settings.volumes);
  return <section className="musician-harmony-panel" aria-label="Worship vocal parts">
    <div className="musician-harmony-heading"><strong>{song.title} · Vocal parts</strong>{onClose && <button type="button" className="section-icon-button" aria-label="Close vocal parts" title="Close vocal parts" onClick={onClose}><X size={16} aria-hidden="true" /></button>}</div>
    {error ? <p role="alert">{error}</p> : !arrangement ? <p role="status">Loading vocal parts…</p> : <div className="harmony-player">
      <div className="harmony-transport">
        <button type="button" disabled={!active} onClick={onPlay}>Play vocal parts</button>
        <label>Part <select aria-label="Vocal part" value={settings.selected} onChange={event => change({ selected: Number(event.target.value), mix: "solo" })}>{arrangement.parts.map((part, i) => <option key={i} value={i}>{part.name}</option>)}</select></label>
        <label>Playback <select aria-label="Vocal playback mix" value={settings.mix} onChange={event => change({ mix: event.target.value as HarmonyPlaybackSettings["mix"] })}><option value="all">All parts</option><option value="solo">Selected part</option><option value="highlight">Highlight selected</option><option value="custom">Custom mix</option></select></label>
        <span>{song.rhythm?.bpm ?? arrangement.source_bpm ?? 120} BPM · song tempo</span>
        <label><input type="checkbox" checked={settings.loop} onChange={event => change({ loop: event.target.checked })} />Loop bars</label>
        <label>From <input aria-label="Vocal loop first bar" type="number" min="1" max={count} value={settings.loopStart} onChange={event => change({ loopStart: Number(event.target.value) })} /></label>
        <label>To <input aria-label="Vocal loop last bar" type="number" min={settings.loopStart} max={count} value={settings.loopEnd ?? count} onChange={event => change({ loopEnd: Number(event.target.value) })} /></label>
      </div>
      <div className="harmony-transport">{arrangement.parts.map((part, i) => <label key={i}>{part.name}<input aria-label={`${part.name} volume`} type="range" min="0" max="100" value={volumes[i]} onChange={event => change({ mix: "custom", volumes: volumes.map((value, j) => i === j ? Number(event.target.value) : value) })} /></label>)}</div>
      <div className="harmony-transport"><label><input type="checkbox" checked={settings.follow ?? arrangement.follow_song_key ?? true} onChange={event => change({ follow: event.target.checked })} />Follow song key</label><label>Extra transpose <input aria-label="Extra vocal transpose" type="number" min="-24" max="24" value={settings.offset ?? arrangement.transpose_offset ?? 0} onChange={event => change({ offset: Number(event.target.value) })} /></label><small>Uses Play, song tempo, count-in and chart bars. Practice loops stay local.</small></div>
    </div>}
  </section>;
}
