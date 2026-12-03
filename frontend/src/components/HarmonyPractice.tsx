import { useEffect, useRef, useState } from "react";
import * as Tone from "tone";
import type { HarmonyArrangement, Recognition } from "../harmonyImport";
import { HarmonyImportControls, HarmonySourceReview } from "./HarmonyImportControls";
import "./HarmonyPractice.css";

export function HarmonyPractice({ active }: { active: boolean }) {
  const [score, setScore] = useState<HarmonyArrangement | null>(null);
  const [recognition, setRecognition] = useState<Recognition | null>(null);
  const [reviewing, setReviewing] = useState(false);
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
        const onset = Math.max(start, note.time);
        const duration = Math.min(end, note.time + note.duration) - onset;
        if (duration <= 0) return;
        events.current.push(transport.schedule(time => synths.current[index]?.triggerAttackRelease(Tone.Frequency(note.midi, "midi").toFrequency(), duration / (tempo / 100), time, note.velocity), onset));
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
    <p>Open a score to learn individual vocal parts, mix selected lines or hear the whole arrangement.</p>
    <HarmonyImportControls
      onStart={() => { stop(); setScore(null); setRecognition(null); setReviewing(false); setError(""); setPosition(0); }}
      onLoaded={(arrangement, recognised) => {
        setScore(arrangement); setRecognition(recognised); setReviewing(Boolean(recognised));
        setVolumes(arrangement.parts.map(() => 80)); setTempo(100); setStart(0); setEnd(arrangement.duration);
      }}
    />
    {error && <p role="alert">{error}</p>}
    {score && <>
      <h3>{score.title}</h3>
      <div className={`harmony-arrangement ${reviewing ? "is-reviewing" : ""}`}>
      {recognition && <HarmonySourceReview recognition={recognition} reviewing={reviewing} onAccept={() => { stop(); setReviewing(false); }} />}
      <div className="harmony-player">
      <div className="harmony-transport">
        <button type="button" onClick={() => playing ? stop() : void play()}>{playing ? "Stop" : reviewing ? "Audition parts" : "Play"}</button>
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
        <label className="harmony-part-name">Part {index + 1}
          <input type="text" aria-label={`Part ${index + 1} name`} maxLength={60} value={part.name}
            onChange={event => { const name = event.target.value; setScore(current => current ? { ...current, parts: current.parts.map((entry, i) => i === index ? { ...entry, name } : entry) } : current); }} />
        </label>
        <button type="button" aria-label={`Solo ${part.name}`} onClick={() => setVolumes(score.parts.map((_, i) => i === index ? 100 : 0))}>Solo</button>
        <button type="button" aria-label={`Highlight ${part.name}`} onClick={() => setVolumes(score.parts.map((_, i) => i === index ? 100 : 25))}>Highlight</button>
        <label>Volume <input type="range" min="0" max="100" value={volumes[index]} aria-label={`${part.name} volume`} onChange={event => updateVolume(index, Number(event.target.value))} /> {volumes[index]}%</label>
      </div>)}
      <p>Changes to speed or section stop playback. Volume changes apply while playing. Practice arrangements last for this browser session. Recognition uploads are processed privately on the server and removed after 30 minutes.</p>
      </div>
      </div>
    </>}
  </section>;
}
