import { usePriorityAudio } from "../mixerListening";
import { Footprints, Guitar, Music2, Play, Square, Timer, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playbackChordAnnotations, transposeChordSymbol, type ChordAnnotation } from '../chordSheet';
import { performanceBarLength, buildPracticePerformance, PracticeAudioPlayer, PracticeSilentPlayer, MIDI_PPQ, type PracticeBar } from '../musicPractice';
import { liveJumpStart, lyricPageStart, timelineWithEntry, lyricCursorAt, lyricPlaybackBars, timedPracticeBars, type LyricBar, type LyricCursor } from '../lyricTiming';
import { worshipSequenceBlocks } from '../worshipText';
import type { HarmonyArrangement } from '../harmonyImport';
import { addHarmonyToPerformance, barQuarterLength, harmonyVolumes, vocalPracticeBars, type VocalPlayback } from '../harmonyPlayback';
import { usePracticeAudioClaim } from '../usePracticeAudioClaim';
import { usePedalKeyboard } from '../usePedalKeyboard';
import { CompactControlMenu } from './CompactControlMenu';
import type { SongRhythm } from '../songRhythm';
import type { ScheduledOwnerReseat } from './useSharedMusicTiming';

type PlayMode = { click: boolean; guitar: boolean; voices: boolean };
const vocalMode = (mode: PlayMode | null) => Boolean(mode?.voices);
const silentMode = (mode: PlayMode) => !mode.click && !mode.guitar && !mode.voices;
type StartPosition = { occurrence: number; lineStart: number; lineEnd: number };

export interface MusicTimingProgress { loop?: boolean; barDurationsMs?: number[]; startIndex: number; position: number; barDurationMs: number; totalBars: number; introBars?: number; introChord?: string; introCountIn?: boolean; firstBarStop?: number }

export function LyricMusicControls({ rhythm, lyrics, sequence, annotations, bars, transpose = 0, onCursor, onStarted, canPractice = true, backing, startAt, onTiming, jumpRevision = 0, onJumpPending, onJumpCommitted, onManualReseat, onPedalNavigate, onPedalNextSong, playbackKey, onSaveIntroBars, onRestoreKeyboardCapture, rootChord, sharedReseat, stopRevision = 0, vocal, active = true, onVoicesChange }: {
  vocal?: VocalPlayback; active?: boolean; onVoicesChange?: (voices: boolean) => void;
  rootChord?: string;
  onRestoreKeyboardCapture?: () => void;
  sharedReseat?: ScheduledOwnerReseat | null;
  stopRevision?: number;
  onSaveIntroBars?: (bars: number) => Promise<void>;
  playbackKey?: string;
  onPedalNextSong?: () => void;
  onPedalNavigate?: (direction: -1 | 0 | 1) => void;
  rhythm: SongRhythm | null | undefined; lyrics: string | null | undefined; sequence: string | null | undefined;
  onJumpCommitted?: () => void; jumpRevision?: number; onJumpPending?: (pending: boolean) => void;
  onManualReseat?: () => Promise<number | null | undefined>;
  onTiming?: (timing: MusicTimingProgress | null) => void;
  startAt?: { occurrence: number; lineStart: number; lineEnd: number };
  canPractice?: boolean; onStarted?: () => void;
  backing?: { playing: boolean; disabledReason?: string; toggle: () => Promise<void> };
  annotations: ChordAnnotation[]; bars: LyricBar[]; transpose?: number; onCursor: (cursor: LyricCursor | null) => void;
}) {
  const [mix, setMix] = useState<PlayMode>({ click: true, guitar: true, voices: false });
  const playbackMix = { click: Boolean(rhythm) && mix.click, guitar: Boolean(rhythm) && mix.guitar, voices: Boolean(vocal) && mix.voices };
  useEffect(() => { onVoicesChange?.(playbackMix.voices); }, [playbackMix.voices, onVoicesChange]);
  const [savingIntro, setSavingIntro] = useState(false);
  const [pedalEnabled, setPedalEnabled] = useState(false);
  const [armedMode, setArmedMode] = useState<PlayMode | null>(null);
  const [pedalJump, setPedalJump] = useState<{ revision: number; target: StartPosition } | null>(null);
  const [chooser, setChooser] = useState<number | null>(null);
  const completed = useRef(false);
  useEffect(() => { completed.current = false; }, [playbackKey, lyrics, sequence]);
  const currentBar = useRef(0);
  const currentPosition = useRef(-1);
  const leftTap = useRef<(() => void) | null>(null);
  const resumeAt = useRef<StartPosition | undefined>();
  const sections = useMemo(() => worshipSequenceBlocks(lyrics, sequence), [lyrics, sequence]);
  function sectionStart(occurrence: number): StartPosition | undefined {
    const bar = timeline.find(bar => bar.occurrence === occurrence || bar.stopOccurrences?.includes(occurrence));
    const start = bar?.stops.find((_stop, index) => (bar.stopOccurrences?.[index] ?? bar.occurrence) === occurrence);
    return start ? { occurrence, lineStart: start.lineIndex, lineEnd: start.lineIndex + 1 } : undefined;
  }
  function requestJump(target: StartPosition) {
    setPedalJump(previous => ({ revision: (previous?.revision ?? 0) + 1, target }));
  }
  function trackPosition(index: number) {
    if (index < 0) return;
    currentBar.current = Math.min(Math.floor(index), timeline.length - 1);
    currentPosition.current = index;
  }
  usePedalKeyboard(pedalEnabled && canPractice, (direction, held) => {
    const occurrence = timeline[currentBar.current]?.occurrence ?? startAt?.occurrence ?? 0;
    if (chooser !== null) {
      if (held && direction === -1) { setChooser(null); return; }
      if (held && direction === 1) {
        const target = sectionStart(chooser); setChooser(null);
        if (target) { if (playing) requestJump(target); else { resumeAt.current = target; if (armedMode) void listen(armedMode, target); } }
      } else setChooser(Math.max(0, Math.min(sections.length - 1, chooser + direction)));
      return;
    }
    if (held && direction === -1) { setChooser(occurrence); return; }
    if (held && direction === 1) {
      if (playing) {
        const bar = timeline[currentBar.current];
        resumeAt.current = bar ? { occurrence: bar.occurrence, lineStart: bar.start.lineIndex, lineEnd: bar.start.lineIndex + 1 } : startAt;
        stop();
      } else if (armedMode) void listen(armedMode, resumeAt.current ?? startAt);
      return;
    }
    if (!playing) { if (direction === -1) { resumeAt.current = undefined; onPedalNavigate?.(-1); } return; }
    if (direction === 1) onPedalNavigate?.(1);
    else leftTap.current?.();
  }, direction => {
    if (!playing && chooser === null && direction === 1 && completed.current) {
      if (onPedalNextSong) onPedalNextSong();
      else onPedalNavigate?.(1);
      return true;
    }
    if (!timeline.length || (!playing && chooser === null && !armedMode)) {
      resumeAt.current = undefined;
      onPedalNavigate?.(direction);
      return true;
    }
    if (direction === -1 && playing && chooser === null) {
      // A selected destination may still be queued while the old source plays.
      // Keep stepping back during that wait and through any partial entry bar,
      // then retain the normal first-half-of-the-first-full-bar window.
      const entry = liveJumpStart(lyrics, timeline, annotations, startAt);
      const firstFullBar = entry.index + (entry.stop > 0 ? 1 : 0);
      const back = jumpPending || jumpRevision !== handledJump.current
        || entry.index >= 0 && currentPosition.current < firstFullBar + 0.5;
      const navigate = onPedalNavigate;
      leftTap.current = () => navigate?.(back ? -1 : 0);
    }
    if (direction !== 1 || playing || chooser !== null || !armedMode) return false;
    void listen(armedMode, resumeAt.current ?? startAt);
    return true;
  });
  const [playing, setPlaying] = useState(false), [error, setError] = useState<string | null>(null);
  const activeBars = useRef<{ bars: PracticeBar[]; position: number; transpose: number }>({ bars: [], position: -1, transpose: 0 });
  const modeRef = useRef<PlayMode | null>(null);
  usePriorityAudio(playing && !!modeRef.current && !silentMode(modeRef.current));
  const vocalRef = useRef(vocal); vocalRef.current = vocal;
  const vocalArrangement = useRef<HarmonyArrangement | null>(null);
  const listenGeneration = useRef(0);
  const readyRef = useRef<Promise<void>>(Promise.resolve());
  const handledJump = useRef(jumpRevision);
  const [jumpPending, setJumpPending] = useState(false);
  const commitCallback = useRef(onJumpCommitted); commitCallback.current = onJumpCommitted;
  const manualReseatCallback = useRef(onManualReseat); manualReseatCallback.current = onManualReseat;
  const pendingCallback = useRef(onJumpPending); pendingCallback.current = onJumpPending;
  const playerRef = useRef<PracticeAudioPlayer | PracticeSilentPlayer | null>(null);
  const timingCallback = useRef(onTiming); timingCallback.current = onTiming;
  const callback = useRef(onCursor); callback.current = onCursor;
  const timeline = useMemo(() => lyricPlaybackBars(lyrics, sequence, bars), [lyrics, sequence, bars]);
  const signature = JSON.stringify([playbackKey, { ...rhythm, visual_beats: undefined }, lyrics, sequence, annotations, transpose, canPractice, vocal?.songId, vocal?.revision]);
  function stop() { listenGeneration.current++; modeRef.current = null; setJumpPending(false); pendingCallback.current?.(false); const player = playerRef.current; playerRef.current = null; player?.stop(); setPlaying(false); callback.current(null); timingCallback.current?.(null); }
  useEffect(() => { if (!active) stop(); }, [active]);
  useEffect(() => {
    if (vocalMode(modeRef.current) && playerRef.current && "setPartVolumes" in playerRef.current && vocal) {
      playerRef.current.setPartVolumes(harmonyVolumes(vocalArrangement.current?.parts.length ?? 0, vocal.settings.mix, vocal.settings.selected, vocal.settings.volumes));
    }
  }, [vocal?.settings.mix, vocal?.settings.selected, JSON.stringify(vocal?.settings.volumes)]);
  useEffect(() => { if (vocalMode(modeRef.current)) stop(); }, [vocal?.songKey, vocal?.transpose, vocal?.settings.follow, vocal?.settings.offset, vocal?.settings.loop, vocal?.settings.loopStart, vocal?.settings.loopEnd, vocal?.settings.repeat]);
  useEffect(() => { if (vocal?.request) { const next = { ...playbackMix, voices: true }; setMix(next); void listen(next); } }, [vocal?.request]);
  const claimAudio = usePracticeAudioClaim(() => { if (playerRef.current || modeRef.current) stop(); });
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); playerRef.current?.stop(); playerRef.current = null; callback.current(null); timingCallback.current?.(null); pendingCallback.current?.(false); };
  }, []);
  useEffect(() => {
    if (modeRef.current && jumpRevision !== handledJump.current) return;
    stop(); setError(null); setChooser(null); resumeAt.current = undefined; currentPosition.current = -1; currentBar.current = 0;
  }, [signature]);
  useEffect(() => {
    if (!stopRevision) return;
    stop();
    handledJump.current = jumpRevision;
    handledToken.current = `${jumpRevision}:${pedalJump?.revision ?? 0}`;
  }, [stopRevision]);
  const jumpToken = `${jumpRevision}:${pedalJump?.revision ?? 0}`;
  const handledToken = useRef(jumpToken);
  useEffect(() => {
    if (jumpToken === handledToken.current) return;
    const external = jumpRevision !== handledJump.current;
    handledToken.current = jumpToken;
    const destination = external ? startAt : pedalJump?.target;
    handledJump.current = jumpRevision;
    const requested = playerRef.current;
    const mode = modeRef.current;
    if (!requested || !mode) { pendingCallback.current?.(false); return; }
    if (vocalMode(mode) && !timeline.length) { pendingCallback.current?.(false); commitCallback.current?.(); return; }
    const revision = jumpToken;
    const committed = commitCallback.current;
    setJumpPending(true); pendingCallback.current?.(true);
    void (async () => {
      try {
        if (!rhythm) throw new Error("Add rhythm and bar boundaries to this song before playing from here.");
        const { index, stop: firstBarStop } = sharedReseat
          ? { index: sharedReseat.timing.start_index, stop: sharedReseat.timing.first_bar_stop }
          : liveJumpStart(lyrics, timeline, annotations, destination);
        const jumpTimeline = timelineWithEntry(timeline, index, firstBarStop);
        if (index < 0 || !timeline.length) throw new Error("Place a bar boundary on this slide to play from here.");
        const missing = worshipSequenceBlocks(lyrics, sequence).find((_block, occurrence) => occurrence >= (destination?.occurrence ?? 0) && !timeline.some(bar => bar.occurrence === occurrence || bar.stopOccurrences?.includes(occurrence)));
        if (missing) throw new Error(`Place bar boundaries for ${missing.label} before playing from here.`);
        // Live navigation keeps the chord sounding at the end of this bar.
        const oldBars = activeBars.current;
        const changes = oldBars.bars.slice(0, Math.max(0, Math.floor(oldBars.position) + 1)).flatMap(bar => bar.chords).filter(change => change.chord);
        const previous = changes[changes.length - 1]?.chord;
        const initialChord = mode.guitar && previous ? transposeChordSymbol(previous, oldBars.transpose - transpose) : "";
        const endBar = vocalMode(mode) && vocalRef.current?.settings.loop ? vocalRef.current.settings.loopEnd ?? jumpTimeline.length : jumpTimeline.length;
        const practiceBars = timedPracticeBars(lyrics, jumpTimeline.slice(index, endBar), playbackChordAnnotations(annotations, mode.voices), rhythm.numerator, initialChord);
        let music = buildPracticePerformance(rhythm, { mode: "song", countIn: false, metronome: mode.click, metronomeDuringRests: true, chords: mode.guitar, finish: mode.guitar && !(vocalMode(mode) && vocalRef.current?.settings.loop), transpose, bars: practiceBars });
        if (vocalMode(mode) && vocalRef.current && vocalArrangement.current) {
          const all = timedPracticeBars(lyrics, timeline, annotations, rhythm.numerator);
          const sourceBeat = all.slice(0, index).reduce((sum, bar) => sum + barQuarterLength(bar, rhythm), 0)
            + barQuarterLength(all[index], rhythm) - barQuarterLength(practiceBars[0], rhythm);
          music = addHarmonyToPerformance(music, vocalArrangement.current, { sourceBeat, introBars: 0, cycleBeats: vocalPracticeBars(vocalArrangement.current, rhythm).length * rhythm.numerator * 4 / rhythm.denominator, ...vocalRef.current });
        }
        await readyRef.current;
        if (playerRef.current !== requested || handledToken.current !== revision) return;
        const effectiveAt = sharedReseat?.effectiveAt ?? (await manualReseatCallback.current?.()) ?? undefined;
        if (playerRef.current !== requested || handledToken.current !== revision) return;
        await requested.queuePerformance(music, position => {
          if (playerRef.current !== requested) return;
          trackPosition(index + position);
          activeBars.current = { bars: practiceBars, position, transpose };
          callback.current(lyricCursorAt(lyrics, jumpTimeline, index + position, rhythm.numerator, rhythm.denominator));
          timingCallback.current?.({ startIndex: index, position, barDurationMs: performanceBarLength(music, Math.max(0, Math.floor(position))) / MIDI_PPQ * 60_000 / music.quarterBpm, barDurationsMs: practiceBars.map((_, i) => performanceBarLength(music, i) / MIDI_PPQ * 60_000 / music.quarterBpm), totalBars: practiceBars.length, firstBarStop });
        }, () => { if (playerRef.current === requested && handledToken.current === revision) { committed?.(); setJumpPending(false); pendingCallback.current?.(false); } }, effectiveAt);
      } catch (cause) {
        if (playerRef.current !== requested || handledToken.current !== revision) return;
        setJumpPending(false); pendingCallback.current?.(false);
        const message = cause instanceof Error ? cause.message : "Could not play from here.";
        if (message === "The shared reseat arrived after its musical destination had finished.") stop();
        setError(message);
      }
    })();
  }, [jumpToken]);
  useEffect(() => { if (backing?.playing && playerRef.current) stop(); }, [backing?.playing]);
  async function listen(mode: PlayMode, destination = startAt) {
    claimAudio();
    if (playing) { stop(); return; }
    if (!active || !canPractice || !rhythm && !vocalMode(mode)) return;
    if (backing?.playing) await backing.toggle();
    const attempt = ++listenGeneration.current;
    let player: PracticeAudioPlayer | PracticeSilentPlayer | null = null;
    try {
      setError(null);
      let arrangement: HarmonyArrangement | null = null;
      if (vocalMode(mode)) {
        if (!vocalRef.current) throw new Error("No vocal arrangement is saved for this song.");
        vocalRef.current.onOpen?.();
        player = new PracticeAudioPlayer(); playerRef.current = player; modeRef.current = mode;
        const loaded = await Promise.all([player.prepare(), vocalRef.current.load()]);
        arrangement = loaded[1]; vocalArrangement.current = arrangement;
        if (attempt !== listenGeneration.current) return;
      }
      const meter = rhythm ?? { numerator: 4, denominator: 4 as const, bpm: arrangement?.source_bpm ?? 120, patterns: [], notes: "", intro_bars: 0 };
      const guided = timeline.length > 0;
      if (!guided && !arrangement) throw new Error('Place bar boundaries in the chord editor to follow the lyrics.');
      const allBars = guided ? timedPracticeBars(lyrics, timeline, playbackChordAnnotations(annotations, mode.voices), meter.numerator) : vocalPracticeBars(arrangement!, meter);
      const settings = vocalMode(mode) ? vocalRef.current?.settings : undefined;
      const startIndex = settings?.loop ? Math.max(0, settings.loopStart - 1) : guided && destination ? lyricPageStart(timeline, destination).index : 0;
      const endIndex = settings?.loop ? Math.min(allBars.length, settings.loopEnd ?? allBars.length) : allBars.length;
      if (startIndex < 0 || startIndex >= endIndex) throw new Error('Choose a valid song bar or vocal loop range.');
      if (guided) {
        const missing = worshipSequenceBlocks(lyrics, sequence).find((_block, occurrence) => occurrence >= (destination?.occurrence ?? 0) && !timeline.some(bar => bar.occurrence === occurrence || bar.stopOccurrences?.includes(occurrence)));
        if (missing) throw new Error(`Place bar boundaries for ${missing.label} before following the whole song.`);
      }
      const practiceBars = guided ? timedPracticeBars(lyrics, timeline.slice(startIndex, endIndex), playbackChordAnnotations(annotations, mode.voices), meter.numerator) : allBars.slice(startIndex, endIndex);
      const introBars = meter.intro_bars ?? 2;
      const openingChord = allBars.flatMap(bar => bar.chords).find(change => change.chord)?.chord || rootChord || '';
      const performanceBars: PracticeBar[] = [
        ...Array.from({ length: introBars }, (_, patternBar) => ({ section: practiceBars[0]?.section ?? 'Default', patternBar, chords: [{ beat: 1, chord: openingChord }] })),
        ...practiceBars,
      ];
      let performance = buildPracticePerformance(meter, { mode: 'song', countIn: !silentMode(mode), countInBars: 1, metronomeLeadIn: !mode.click && !silentMode(mode), metronome: mode.click, chords: mode.guitar, finish: mode.guitar && !settings?.loop, transpose, bars: performanceBars });
      if (arrangement && vocalRef.current) {
        performance = addHarmonyToPerformance(performance, arrangement, { cycleBeats: vocalPracticeBars(arrangement, meter).length * meter.numerator * 4 / meter.denominator, sourceBeat: allBars.slice(0, startIndex).reduce((sum, bar) => sum + barQuarterLength(bar, meter), 0), introBars, ...vocalRef.current });
      }
      player ??= silentMode(mode) ? new PracticeSilentPlayer() : new PracticeAudioPlayer();
      const requested = player; playerRef.current = player; modeRef.current = mode;
      if (vocalMode(mode) && vocalRef.current && 'setPartVolumes' in player) player.setPartVolumes(harmonyVolumes(arrangement!.parts.length, vocalRef.current.settings.mix, vocalRef.current.settings.selected, vocalRef.current.settings.volumes));
      completed.current = false;
      setPlaying(true); onStarted?.();
      currentBar.current = startIndex; currentPosition.current = startIndex - 1;
      activeBars.current = { bars: performanceBars, position: -1, transpose };
      readyRef.current = player.play(performance, Boolean(settings?.loop), () => {}, () => {
        if (playerRef.current === requested) { completed.current = true; resumeAt.current = undefined; playerRef.current = null; modeRef.current = null; setPlaying(false); setJumpPending(false); pendingCallback.current?.(false); callback.current(null); timingCallback.current?.(null); }
      }, position => {
        if (playerRef.current !== requested) return;
        const lyricPosition = position - introBars;
        trackPosition(lyricPosition < 0 ? -1 : lyricPosition + startIndex);
        activeBars.current = { bars: performanceBars, position, transpose };
        callback.current(!guided || lyricPosition < 0 ? null : lyricCursorAt(lyrics, timeline, lyricPosition + startIndex, meter.numerator, meter.denominator));
        timingCallback.current?.({ loop: Boolean(settings?.loop), startIndex, position: lyricPosition, barDurationMs: (lyricPosition < 0 ? performance.barTicks : performanceBarLength(performance, Math.floor(position))) / MIDI_PPQ * 60_000 / performance.quarterBpm, barDurationsMs: practiceBars.map((_, i) => performanceBarLength(performance, i + introBars) / MIDI_PPQ * 60_000 / performance.quarterBpm), totalBars: practiceBars.length, introBars, introChord: openingChord ? transposeChordSymbol(openingChord, transpose) : undefined, introCountIn: true });
      });
      await readyRef.current;
    } catch (cause) { if (player && playerRef.current !== player) return; stop(); setError(cause instanceof Error ? cause.message : 'Could not start playback.'); }
  }
  function selectMode(mode: PlayMode) {
    onRestoreKeyboardCapture?.();
    if (pedalEnabled) { stop(); resumeAt.current = undefined; setArmedMode(mode); }
    else void listen(mode);
  }
  return <div className="musician-practice-listen" data-pedal-enabled={pedalEnabled && canPractice ? "true" : undefined}>
    {pedalEnabled && chooser !== null ? <div className="pedal-section-picker" aria-label="Pedal section selection">
      <small>Jump to section · {chooser + 1}/{sections.length}</small>
      <strong>{sections[chooser]?.label}</strong>
      <span>← / → select · hold → confirm · hold ← cancel</span>
    </div> : null}
    {jumpPending ? <small role="status">Jump queued…</small> : null}
    <CompactControlMenu label={playing || backing?.playing ? 'Stop playback' : 'Play'} icon={playing || backing?.playing ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />} active={playing || backing?.playing} action={playing || backing?.playing ? () => { if (playing) stop(); else void backing?.toggle(); onRestoreKeyboardCapture?.(); } : undefined}>
      {close => <>
        {canPractice ? <>
          <div className="pedal-playback-options">
            <button role="menuitemcheckbox" aria-checked={pedalEnabled} onClick={() => { stop(); setArmedMode(null); setChooser(null); resumeAt.current = undefined; setPedalEnabled(!pedalEnabled); onRestoreKeyboardCapture?.(); }} type="button"><Footprints size={16} aria-hidden="true" /><span>Pedal mode: {pedalEnabled ? 'On' : 'Off'}</span></button>
            <label>Intro<select aria-label="Song intro bars" value={rhythm?.intro_bars ?? 2} disabled={!rhythm || !onSaveIntroBars || savingIntro} title={!onSaveIntroBars ? 'Song editing permission required' : 'Saved for this song · used for all playback starts'} onChange={async event => {
              const bars = Number(event.target.value);
              setSavingIntro(true); setError(null);
              try { await onSaveIntroBars?.(bars); }
              catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save intro bars.'); }
              finally { setSavingIntro(false); }
            }}>{Array.from({ length: 17 }, (_, bars) => <option key={bars} value={bars}>{bars} {bars === 1 ? 'bar' : 'bars'}</option>)}</select></label>
          </div>
          <button role="menuitemcheckbox" aria-checked={playbackMix.click} disabled={!rhythm} onClick={() => setMix({ ...playbackMix, click: !playbackMix.click })} type="button"><Timer size={16} aria-hidden="true" /><span>Metronome<small>{rhythm ? `${rhythm.bpm ?? 90} BPM · ${playbackMix.click ? 'On' : 'Off'}` : 'Add song rhythm first'}</small></span></button>
          <button role="menuitemcheckbox" aria-checked={playbackMix.guitar} disabled={!rhythm} onClick={() => setMix({ ...playbackMix, guitar: !playbackMix.guitar })} type="button"><Guitar size={16} aria-hidden="true" /><span>Guitar<small>{playbackMix.guitar ? 'On' : 'Off'}</small></span></button>
          <button role="menuitemcheckbox" aria-checked={playbackMix.voices} disabled={!vocal} onClick={() => setMix({ ...playbackMix, voices: !playbackMix.voices })} type="button"><Music2 size={16} aria-hidden="true" /><span>Voices<small>{vocal ? playbackMix.voices ? 'On · selected parts mix' : 'Off' : 'Upload vocal parts in song edit'}</small></span></button>
          <button role="menuitem" disabled={!rhythm && !playbackMix.voices} onClick={() => { close(); selectMode(playbackMix); }} type="button"><Play size={16} aria-hidden="true" /><span>{pedalEnabled ? 'Arm playback' : 'Start playback'}<small>{silentMode(playbackMix) ? 'Lyrics only · no sound' : [playbackMix.click && 'Metronome', playbackMix.guitar && 'Guitar', playbackMix.voices && 'Voices'].filter(Boolean).join(' + ')} · {startAt ? 'current slide' : 'song start'}</small></span></button>
        </> : null}
        {backing ? <button role="menuitem" disabled={Boolean(backing.disabledReason)} title={backing.disabledReason} onClick={() => { close(); stop(); setError(null); void backing.toggle(); }} type="button"><Volume2 size={16} aria-hidden="true" /><span>Backing track<small>{backing.disabledReason ?? 'Service audio'}</small></span></button> : null}
      </>}
    </CompactControlMenu>
    {error ? <div className="musician-practice-error" role="alert">{error}<button aria-label="Dismiss playback error" onClick={() => setError(null)} type="button">×</button></div> : null}
  </div>;
}

export function TimingDot({ widths, anchor, pulse }: { widths: number[]; anchor: number; pulse: number }) {
  const slot = Math.max(0, Math.min(anchor, widths.length));
  const left = widths.slice(0, Math.floor(slot)).reduce((sum, width) => sum + width, 0) + (widths[Math.floor(slot)] ?? 0) * (slot % 1);
  return <span aria-hidden="true" className="lyric-timing-dot" style={{ left: `${left}ch`, transform: `translate(-50%, ${-Math.sin(pulse * Math.PI) * 0.55}em)` }} />;
}
