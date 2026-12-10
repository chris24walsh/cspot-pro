import { usePriorityAudio } from "../mixerListening";
import { rhythmQuarterBpm } from "../musicPractice";
import type { SongRhythm } from "../songRhythm";
import { Music2, Play, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Tone from "tone";
import { transposeChordSymbol } from "../chordSheet";
import { harmonyTranspose } from "../harmonyTransposition";
import type { HarmonyArrangement } from "../harmonyImport";
import { usePracticeAudioClaim } from "../usePracticeAudioClaim";
import "./HarmonyPractice.css";

type Mix = "all" | "solo" | "highlight" | "custom";
export function harmonyPartVolumes(count: number, mix: Exclude<Mix, "custom">, selected: number) {
  return Array.from({ length: count }, (_, index) => mix === "all" ? 80 : index === selected ? 100 : mix === "highlight" ? 25 : 0);
}

export function HarmonyPlayer({ arrangement: sourceArrangement, rhythm, active, onChange, songKey, songTranspose = 0 }: {
  rhythm?: SongRhythm | null;
  songKey?: string | null;
  songTranspose?: number;
  arrangement: HarmonyArrangement;
  active: boolean;
  onChange?: (arrangement: HarmonyArrangement) => void;
}) {
  const arrangement = useMemo(() => {
    if (!rhythm) return sourceArrangement;
    const bpm = rhythmQuarterBpm(rhythm);
    const parts = sourceArrangement.parts.map(part => ({ ...part, notes: part.notes.map(note => ({ ...note,
      time: (note.beat ?? note.time * (sourceArrangement.source_bpm ?? 120) / 60) * 60 / bpm,
      duration: (note.duration_beats ?? note.duration * (sourceArrangement.source_bpm ?? 120) / 60) * 60 / bpm,
    })) }));
    return { ...sourceArrangement, parts, duration: Math.max(...parts.flatMap(part => part.notes.map(note => note.time + note.duration))) };
  }, [sourceArrangement, rhythm]);
  const [volumes, setVolumes] = useState<number[]>(() => harmonyPartVolumes(arrangement.parts.length, "all", 0));
  const [followKey, setFollowKey] = useState(arrangement.follow_song_key ?? true);
  const [offset, setOffset] = useState(arrangement.transpose_offset ?? 0);
  const pitchShift = harmonyTranspose(arrangement.source_key, songKey, songTranspose, followKey, offset);
  const [mix, setMix] = useState<Mix>("all");
  const [selected, setSelected] = useState(0);
  const [tempo, setTempo] = useState(100);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(arrangement.duration);
  useEffect(() => { stop(); setEnd(arrangement.duration); setStart(0); }, [rhythm?.bpm, rhythm?.numerator, rhythm?.denominator]);
  const [loop, setLoop] = useState(false);
  const [playing, setPlaying] = useState(false);
  usePriorityAudio(playing && volumes.some(volume => volume > 0));
  const [position, setPosition] = useState(0);
  const [error, setError] = useState("");
  const synths = useRef<Tone.PolySynth[]>([]);
  const events = useRef<number[]>([]);
  const generation = useRef(0);
  const transport = Tone.getTransport();
  function stop() {
    generation.current++;
    // Inactive players must never stop another mounted player's transport.
    if (synths.current.length || events.current.length) transport.stop();
    events.current.forEach(id => transport.clear(id));
    events.current = [];
    synths.current.forEach(synth => synth.dispose());
    synths.current = [];
    setPlaying(false);
  }
  const claimAudio = usePracticeAudioClaim(stop);
  useEffect(() => { stop(); }, [pitchShift]);
  useEffect(() => { if (!active) stop(); }, [active]);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); stop(); };
  }, []);
  useEffect(() => {
    synths.current.forEach((synth, index) => {
      synth.volume.value = volumes[index] ? 20 * Math.log10(volumes[index] / 100) - 12 : -Infinity;
    });
  }, [volumes]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setPosition(transport.seconds * tempo / 100), 100);
    return () => window.clearInterval(timer);
  }, [playing, tempo, transport]);

  function chooseMix(next: Mix, part = selected) {
    setMix(next); setSelected(part);
    if (next !== "custom") setVolumes(harmonyPartVolumes(arrangement.parts.length, next, part));
  }
  async function play() {
    if (!active) return;
    stop(); setError(""); claimAudio();
    const request = generation.current;
    try {
      if (arrangement.parts.some(part => part.notes.some(note => note.midi + pitchShift < 0 || note.midi + pitchShift > 127))) throw new Error("This transposition puts notes outside the MIDI range. Reduce the extra transpose.");
      await Tone.start();
      if (request !== generation.current) return;
      transport.bpm.value = 120;
      transport.loop = loop;
      transport.loopStart = start;
      transport.loopEnd = end;
      synths.current = arrangement.parts.map((_part, index) => {
        const synth = new Tone.PolySynth(Tone.Synth, { oscillator: { type: "triangle" }, envelope: { attack: 0.02, release: 0.12 } }).toDestination();
        synth.volume.value = volumes[index] ? 20 * Math.log10(volumes[index] / 100) - 12 : -Infinity;
        return synth;
      });
      arrangement.parts.forEach((part, index) => part.notes.forEach(note => {
        const onset = Math.max(start, note.time);
        const duration = Math.min(end, note.time + note.duration) - onset;
        if (duration <= 0) return;
        events.current.push(transport.schedule(time => synths.current[index]?.triggerAttackRelease(Tone.Frequency(note.midi + pitchShift, "midi").toFrequency(), duration / (tempo / 100), time, note.velocity), onset));
      }));
      if (!loop) events.current.push(transport.schedule(() => {
        window.setTimeout(() => { if (request === generation.current) { stop(); setPosition(end); } }, 100);
      }, end));
      transport.seconds = start;
      transport.bpm.value = 120 * tempo / 100;
      setPosition(start); transport.start(); setPlaying(true);
    } catch (reason) { stop(); setError(reason instanceof Error ? reason.message : "Audio could not start. Check your device audio and try again."); }
  }
  function changeRange(nextStart: number, nextEnd: number) {
    stop(); setStart(nextStart); setEnd(nextEnd);
  }
  const format = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  return <section className="harmony-player" aria-label="Vocal part playback">
    <div className="harmony-transport">
      <button type="button" disabled={!active} onClick={() => playing ? stop() : void play()} aria-label={playing ? "Stop vocal parts" : "Play vocal parts"}>
        {playing ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}<span>{playing ? "Stop" : "Play"}</span>
      </button>
      <label>Part <select aria-label="Vocal part" value={selected} onChange={event => chooseMix("highlight", Number(event.target.value))}>
        {arrangement.parts.map((part, index) => <option value={index} key={index}>{part.name || `Part ${index + 1}`}</option>)}
      </select></label>
      <label>Playback <select aria-label="Vocal playback mix" value={mix} onChange={event => chooseMix(event.target.value as Mix)}>
        <option value="all">Full arrangement</option><option value="solo">Only this part</option><option value="highlight">Highlight this part</option><option value="custom">Custom mix</option>
      </select></label>
      <span>{format(position)} / {format(arrangement.duration)}</span>
    </div>
    {error && <p role="alert">{error}</p>}
    <details className="harmony-playback-settings" open={Boolean(onChange)}>
      <summary><Music2 size={15} aria-hidden="true" />Playback settings</summary>
      <div className="harmony-transpose">
        <label><input type="checkbox" checked={followKey} onChange={event => { const follow = event.target.checked; setFollowKey(follow); onChange?.({ ...sourceArrangement, follow_song_key: follow, transpose_offset: offset }); }} />Follow song key</label>
        <label>Extra transpose <input aria-label="Vocal transpose offset" type="number" min="-24" max="24" step="1" value={offset} onChange={event => { const value = Math.max(-24, Math.min(24, Math.round(Number(event.target.value)))); setOffset(value); onChange?.({ ...sourceArrangement, follow_song_key: followKey, transpose_offset: value }); }} /> semitones</label>
        <small>{songKey ? `Song key ${transposeChordSymbol(songKey, songTranspose)}` : "Song key not set"} · score {arrangement.source_key ?? "key not set"} · playback {pitchShift > 0 ? "+" : ""}{pitchShift} semitones</small>
      </div>
      <label className="harmony-tempo">Speed {tempo}% {rhythm ? `· ${rhythm.bpm} BPM` : ""} <input aria-label="Vocal playback speed" type="range" min="50" max="150" step="5" value={tempo} onChange={event => { stop(); setTempo(Number(event.target.value)); }} /></label>
      <fieldset><legend>Practice section</legend>
        <label>Start <input aria-label="Vocal loop start" type="number" min="0" max={Math.max(0, end - 0.01)} step="0.1" value={Number(start.toFixed(2))} onChange={event => changeRange(Math.max(0, Math.min(end - 0.01, Number(event.target.value))), end)} /> seconds</label>
        <label>End <input aria-label="Vocal loop end" type="number" min={start + 0.01} max={arrangement.duration} step="0.1" value={Number(end.toFixed(2))} onChange={event => changeRange(start, Math.max(start + 0.01, Math.min(arrangement.duration, Number(event.target.value))))} /> seconds</label>
        <label><input type="checkbox" checked={loop} onChange={event => { stop(); setLoop(event.target.checked); }} />Loop section</label>
      </fieldset>
      {arrangement.parts.map((part, index) => <div className="harmony-part" key={index}>
        {onChange ? <label className="harmony-part-name">Part {index + 1}<input type="text" aria-label={`Part ${index + 1} name`} maxLength={60} value={part.name} onChange={event => onChange({ ...sourceArrangement, parts: sourceArrangement.parts.map((entry, i) => i === index ? { ...entry, name: event.target.value } : entry) })} /></label> : <strong>{part.name}</strong>}
        <label>Volume <input type="range" min="0" max="100" value={volumes[index]} aria-label={`${part.name || `Part ${index + 1}`} volume`} onChange={event => { setMix("custom"); setVolumes(current => current.map((value, i) => i === index ? Number(event.target.value) : value)); }} />{volumes[index]}%</label>
      </div>)}
      <p className="harmony-hint">Key, speed and loop changes stop playback. Part and volume changes apply while playing.</p>
    </details>
  </section>;
}
