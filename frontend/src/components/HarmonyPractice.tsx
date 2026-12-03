import { useEffect, useRef, useState } from "react";
import { Midi } from "@tonejs/midi";
import * as Tone from "tone";
import { buildAbsoluteApiUrl } from "../api";
import "./HarmonyPractice.css";

type Part = { name: string; notes: { time: number; duration: number; midi: number; velocity: number }[] };
type Arrangement = { title: string; duration: number; parts: Part[] };

export function HarmonyPractice({ active }: { active: boolean }) {
  const [score, setScore] = useState<Arrangement | null>(null);
  const [volumes, setVolumes] = useState<number[]>([]);
  const [tempo, setTempo] = useState(100);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [loop, setLoop] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState("");
  const synths = useRef<Tone.PolySynth[]>([]);
  const events = useRef<number[]>([]);
  const transport = Tone.getTransport();
  const generation = useRef(0);

  function stop() {
    generation.current++;
    transport.stop();
    events.current.forEach(id => transport.clear(id));
    events.current = [];
    synths.current.forEach(synth => synth.dispose());
    synths.current = [];
    setPlaying(false);
  }
  useEffect(() => { if (!active) stop(); return () => { stop(); }; }, [active]);
  useEffect(() => {
    transport.bpm.value = 120 * tempo / 100;
  }, [tempo, transport]);
  useEffect(() => {
    synths.current.forEach((synth, index) => { synth.volume.value = volumes[index] ? 20 * Math.log10(volumes[index] / 100) - 12 : -Infinity; });
  }, [volumes]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setPosition(transport.seconds * tempo / 100), 100);
    return () => window.clearInterval(timer);
  }, [playing, tempo, transport]);

  async function load(file: File) {
    stop(); setScore(null); setError(""); setPosition(0);
    const request = generation.current;
    try {
      let bytes: ArrayBuffer;
      if (/\.(musicxml|xml)$/i.test(file.name)) {
        const body = new FormData(); body.append("file", file);
        const response = await fetch(buildAbsoluteApiUrl("/api/v1/music/harmony/convert"), { method: "POST", body, credentials: "include" });
        if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.detail || "Could not convert the score."); }
        bytes = await response.arrayBuffer();
      } else if (/\.(mid|midi)$/i.test(file.name)) {
        if (file.size > 2_000_000) throw new Error("MIDI files must be smaller than 2 MB.");
        bytes = await file.arrayBuffer();
      } else throw new Error("Choose a MIDI or uncompressed MusicXML file.");
      if (request !== generation.current) return;
      const midi = new Midi(bytes);
      const parts = midi.tracks.filter(track => track.notes.length).map((track, i) => ({ name: track.name || `Part ${i + 1}`, notes: track.notes.map(note => ({ time: note.time, duration: note.duration, midi: note.midi, velocity: note.velocity })) }));
      if (!parts.length || !Number.isFinite(midi.duration) || midi.duration <= 0) throw new Error("No playable notes were found in this file.");
      if (parts.length > 32 || parts.reduce((sum, part) => sum + part.notes.length, 0) > 50000 || midi.duration > 3600) throw new Error("This arrangement is too large for practice playback.");
      setScore({ title: midi.name || file.name.replace(/\.[^.]+$/, ""), duration: midi.duration, parts });
      setVolumes(parts.map(() => 80)); setTempo(100); setStart(0); setEnd(midi.duration);
    } catch (reason) { if (request === generation.current) setError(reason instanceof Error ? reason.message : "Could not open this arrangement."); }
  }

  async function play() {
    if (!score) return;
    stop();
    const request = generation.current;
    try {
      await Tone.start();
      if (request !== generation.current) return;
      transport.bpm.value = 120;
      transport.loop = loop;
      transport.loopStart = start;
      transport.loopEnd = end;
      synths.current = score.parts.map((_part, index) => {
        const synth = new Tone.PolySynth(Tone.Synth, { oscillator: { type: "triangle" }, envelope: { attack: 0.02, release: 0.12 } }).toDestination();
        synth.volume.value = volumes[index] ? 20 * Math.log10(volumes[index] / 100) - 12 : -Infinity;
        return synth;
      });
      score.parts.forEach((part, index) => part.notes.forEach(note => {
        if (note.time < start || note.time >= end) return;
        events.current.push(transport.schedule(time => synths.current[index]?.triggerAttackRelease(Tone.Frequency(note.midi, "midi").toFrequency(), Math.min(note.duration, end - note.time) / (tempo / 100), time, note.velocity), note.time));
      }));
      if (!loop) events.current.push(transport.schedule(() => { window.setTimeout(() => { if (request === generation.current) { stop(); setPosition(end); } }, 100); }, end));
      transport.seconds = start; transport.bpm.value = 120 * tempo / 100; setPosition(start); transport.start(); setPlaying(true);
    } catch { stop(); setError("Audio could not start. Check your device audio and try again."); }
  }
  function updateVolume(index: number, value: number) { setVolumes(current => current.map((v, i) => i === index ? value : v)); }
  function changeRange(nextStart: number, nextEnd: number) { if (playing) stop(); setStart(nextStart); setEnd(nextEnd); }
  const format = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  return <section className="harmony-practice" aria-label="Harmony practice">
    <h2>Harmony practice</h2>
    <p>Open a MIDI or MusicXML score to practise its separate parts. For the best results, export each vocal line as its own part.</p>
    <label className="harmony-upload">Open arrangement <input type="file" accept=".mid,.midi,.musicxml,.xml" onChange={event => { const file = event.target.files?.[0]; if (file) void load(file); event.target.value = ""; }} /></label>
    {error && <p role="alert">{error}</p>}
    {score && <>
      <h3>{score.title}</h3>
      <div className="harmony-transport">
        <button type="button" onClick={() => playing ? stop() : void play()}>{playing ? "Stop" : "Play"}</button>
        <span aria-live="off">{format(position)} / {format(score.duration)}</span>
        <label>Speed {tempo}% <input type="range" min="50" max="150" step="5" value={tempo} onChange={event => { if (playing) stop(); setTempo(Number(event.target.value)); }} /></label>
      </div>
      <fieldset><legend>Practice section</legend>
        <label>Start <input type="number" min="0" max={Math.max(0, end - 0.1)} step="0.1" value={Number(start.toFixed(1))} onChange={event => changeRange(Math.max(0, Math.min(end - 0.1, Number(event.target.value))), end)} /> seconds</label>
        <label>End <input type="number" min={start + 0.1} max={score.duration} step="0.1" value={Number(end.toFixed(1))} onChange={event => changeRange(start, Math.max(start + 0.1, Math.min(score.duration, Number(event.target.value))))} /> seconds</label>
        <label><input type="checkbox" checked={loop} onChange={event => { if (playing) stop(); setLoop(event.target.checked); }} /> Loop section</label>
      </fieldset>
      <div className="harmony-parts-heading"><h3>Parts</h3><button type="button" onClick={() => setVolumes(score.parts.map(() => 80))}>All parts</button></div>
      {score.parts.map((part, index) => <div className="harmony-part" key={index}>
        <strong>{part.name}</strong>
        <button type="button" aria-label={`Solo ${part.name}`} onClick={() => setVolumes(score.parts.map((_, i) => i === index ? 100 : 0))}>Solo</button>
        <label>Volume <input type="range" min="0" max="100" value={volumes[index]} aria-label={`${part.name} volume`} onChange={event => updateVolume(index, Number(event.target.value))} /> {volumes[index]}%</label>
      </div>)}
      <p>Changes to speed or section stop playback. Volume changes apply while playing. Arrangements stay on this device only for this session.</p>
    </>}
  </section>;
}
