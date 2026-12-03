import { Download, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buildAbsoluteApiUrl } from "../api";
import {
  harmonyRequest, parseHarmonyMidi, recognitionUrl, waitForRecognition,
  type HarmonyArrangement, type Recognition,
} from "../harmonyImport";

export function HarmonyImportControls({ onStart, onLoaded, persistSource = false, onBusyChange }: {
  persistSource?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onStart: () => void;
  onLoaded: (arrangement: HarmonyArrangement, recognition: Recognition | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [splitVoices, setSplitVoices] = useState(true);
  const request = useRef<AbortController | null>(null);
  const jobId = useRef<string | null>(null);
  const retained = useRef(new Set<string>());
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);

  function dispose() {
    request.current?.abort();
    request.current = null;
    if (jobId.current && !retained.current.has(jobId.current)) {
      void fetch(recognitionUrl(jobId.current), { method: "DELETE", credentials: "include" }).catch(() => {});
      jobId.current = null;
    }
  }
  useEffect(() => () => {
    dispose();
    for (const id of retained.current) void fetch(recognitionUrl(id), { method: "DELETE", credentials: "include" }).catch(() => {});
    retained.current.clear();
  }, []);

  async function load(file: File) {
    dispose();
    const controller = new AbortController();
    request.current = controller;
    const signal = controller.signal;
    onStart(); setBusy(true); setError(""); setWarnings([]); setStage("Opening arrangement");
    try {
      let bytes: ArrayBuffer;
      let conversionWarnings: string[] = [];
      let recognised: Recognition | null = null;
      const scan = /\.(pdf|jpe?g|png|webp)$/i.test(file.name);
      if (file.size > (scan ? 12_000_000 : 2_000_000)) {
        throw new Error(scan ? "Score uploads must be smaller than 12 MB." : "MIDI and MusicXML files must be smaller than 2 MB.");
      }
      if (scan || /\.(musicxml|xml)$/i.test(file.name)) {
        const body = new FormData();
        body.append("file", file);
        body.append("split_voices", String(splitVoices));
        const endpoint = scan ? "recognitions" : "convert";
        setStage(scan ? "Uploading score for recognition" : "Converting MusicXML");
        const response = await harmonyRequest(buildAbsoluteApiUrl(`/api/v1/music/harmony/${endpoint}`), { method: "POST", body, signal });
        if (scan) {
          recognised = await response.json() as Recognition;
          if (signal.aborted) {
            void fetch(recognitionUrl(recognised.id), { method: "DELETE", credentials: "include" }).catch(() => {});
            return;
          }
          jobId.current = recognised.id;
          const deadline = Date.now() + 270_000;
          while (recognised.status === "processing") {
            setStage(recognised.stage);
            if (Date.now() > deadline) throw new Error("Recognition took too long. Try fewer score pages.");
            await waitForRecognition(signal);
            recognised = await (await harmonyRequest(recognitionUrl(recognised.id), { signal })).json() as Recognition;
          }
          if (recognised.status !== "ready") throw new Error(recognised.error || "Score recognition was cancelled.");
          bytes = await (await harmonyRequest(recognitionUrl(recognised.id, "/files/mid"), { signal })).arrayBuffer();
        } else {
          const messages: unknown = JSON.parse(response.headers.get("X-Harmony-Warnings") || "[]");
          if (Array.isArray(messages)) { conversionWarnings = messages.filter((message): message is string => typeof message === "string"); setWarnings(conversionWarnings); }
          bytes = await response.arrayBuffer();
        }
      } else if (/\.(mid|midi)$/i.test(file.name)) bytes = await file.arrayBuffer();
      else throw new Error("Choose a MIDI, MusicXML, PDF, JPEG, PNG or WebP file.");
      if (signal.aborted) return;
      const arrangement = parseHarmonyMidi(bytes, file.name);
      if (persistSource) {
        if (!recognised) {
          const body = new FormData(); body.append("file", file);
          recognised = await (await harmonyRequest(buildAbsoluteApiUrl("/api/v1/music/harmony/sources"), { method: "POST", body, signal })).json() as Recognition;
          if (signal.aborted) {
            void fetch(recognitionUrl(recognised.id), { method: "DELETE", credentials: "include" }).catch(() => {});
            return;
          }
        }
        retained.current.add(recognised.id);
        arrangement.source_job_id = recognised.id;
      }
      arrangement.warnings = recognised?.warnings.length ? recognised.warnings : conversionWarnings;
      onLoaded(arrangement, recognised && recognised.pages > 0 ? recognised : null);
    } catch (reason) {
      if (!signal.aborted) {
        setError(reason instanceof Error ? reason.message : "Could not open this arrangement.");
        dispose();
        setBusy(false);
      }
    } finally {
      if (request.current === controller) {
        setBusy(false);
        request.current = null;
      }
    }
  }

  return <div className="harmony-import">
    <label className="harmony-upload"><Upload size={16} aria-hidden="true" />Open arrangement
      <input type="file" accept=".mid,.midi,.musicxml,.xml,.pdf,.jpg,.jpeg,.png,.webp" disabled={busy}
        onChange={event => { const file = event.target.files?.[0]; if (file) void load(file); event.target.value = ""; }} />
    </label>
    <label className="harmony-split"><input type="checkbox" checked={splitVoices} disabled={busy}
      onChange={event => setSplitVoices(event.target.checked)} />Separate detected voices sharing a staff</label>
    <p className="harmony-hint">MIDI or MusicXML for the most accurate results. For recognition: PDF (up to 8 pages), JPEG, PNG or WebP, up to 12 MB. Use clear, straight-on scans.</p>
    {busy && <div className="harmony-import-progress"><span role="status">{stage}… This may take a few minutes.</span>
      <button type="button" onClick={() => { dispose(); setBusy(false); setStage(""); }}><X size={16} aria-hidden="true" />Cancel import</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {warnings.map((message, index) => <p role="status" key={index}>{message}</p>)}
  </div>;
}

export function HarmonySourceReview({ recognition, reviewing, onAccept }: {
  recognition: Recognition;
  reviewing: boolean;
  onAccept: () => void;
}) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [recognition.id]);
  return <div className="harmony-source-review">
    {reviewing && <div className="harmony-review-notice" role="status">
      <strong>Review the recognised parts</strong>
      <p>Listen to each part and check it against the original. Recognition may miss notes, rhythms or voices. Name the parts below, for example Soprano, Alto, Tenor and Bass.</p>
      {recognition.warnings.map((message, index) => <p key={index}>{message}</p>)}
      <button type="button" onClick={onAccept}>Use arrangement</button>
    </div>}
    <details open={reviewing}>
      <summary>Original score and downloads</summary>
      <div className="harmony-source-actions">
        <label>Page <select value={page} onChange={event => setPage(Number(event.target.value))}>
          {Array.from({ length: recognition.pages }, (_, index) => <option value={index + 1} key={index}>{index + 1} of {recognition.pages}</option>)}
        </select></label>
        <a href={recognitionUrl(recognition.id, "/files/musicxml")}><Download size={16} aria-hidden="true" />MusicXML</a>
        <a href={recognitionUrl(recognition.id, "/files/mid")}><Download size={16} aria-hidden="true" />MIDI</a>
      </div>
      <div className="harmony-score-page"><img src={recognitionUrl(recognition.id, `/preview/${page}`)} alt={`Original score page ${page}`} /></div>
      <p className="harmony-hint">To correct notes, download MusicXML, edit it in a notation editor and re-import it. Original pages and downloads are kept privately for 30 minutes.</p>
    </details>
  </div>;
}
