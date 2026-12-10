import { useEffect, useState } from 'react';
import { Headphones, VolumeX } from 'lucide-react';
import { broadcastAudioSourceTestUrl, getBroadcastViewerSettings, type BroadcastViewerSettings } from '../api';
import { go2RtcAudioStreamUrl } from '../broadcastCamera';
import { setMixerListening, useMixerAudioPriority, useMixerListening, usePriorityAudio } from '../mixerListening';
import { LiveStreamAudio } from './LowLatencyCamera';

// Mounted at application level so changing workspace cannot tear down listening.
export function MixerListeningPlayer() {
  const listening = useMixerListening();
  const priority = useMixerAudioPriority();
  const [mediaActive, setMediaActive] = useState(false);
  usePriorityAudio(mediaActive);
  useEffect(() => {
    const update = () => setMediaActive(Array.from(document.querySelectorAll<HTMLMediaElement>('audio, video'))
      .some(media => !media.closest('[data-mixer-listening]') && !media.paused && !media.ended && !media.muted && media.volume > 0));
    const events = ['play', 'playing', 'pause', 'ended', 'volumechange', 'emptied'];
    events.forEach(event => document.addEventListener(event, update, true));
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    update();
    return () => { events.forEach(event => document.removeEventListener(event, update, true)); observer.disconnect(); };
  }, []);
  if (!listening.url || !listening.enabled) return null;
  return <div data-mixer-listening className="mixer-listening-player">
    <span><Headphones size={14} />{listening.label}{priority ? ' · paused for playback' : ''}</span>
    <button type="button" title="Stop headphone monitoring" aria-label="Stop headphone monitoring" onClick={() => setMixerListening({enabled:false})}><VolumeX size={16} /></button>
    <div hidden><LiveStreamAudio label="Mixer headphones" url={listening.url} soundEnabled={!priority}
      onSoundEnabledChange={enabled => { if (!enabled && !priority) setMixerListening({enabled:false}); }} /></div>
  </div>;
}
export function MixerListeningControls() {
  const [settings, setSettings] = useState<BroadcastViewerSettings | null>(null);
  const [error, setError] = useState('');
  const [feeds, setFeeds] = useState<Record<string, string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('mixer-monitor-feeds') ?? '{}');
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch { return {}; }
  });
  const listening = useMixerListening();
  useEffect(() => {
    let disposed = false;
    void getBroadcastViewerSettings().then(result => { if (!disposed) setSettings(result); })
      .catch(() => { if (!disposed) setError('Audio feeds unavailable'); });
    return () => { disposed = true; };
  }, []);
  const sources = settings?.audio_sources ?? [];
  const stream = sources.find(source => source.id === feeds.stream) ?? sources.find(source => source.id === settings?.mixer_program_source_id)
    ?? sources.find(source => source.role === 'desk');
  // Main LR must be an actual captured feed; never substitute an ambience mic.
  const main = sources.find(source => source.id === feeds.main) ?? sources.find(source => /\b(main|lr|room mix)\b/i.test(source.label));
  return <div className="xr-listening-controls" role="group" aria-label="Headphone monitoring">
    <Headphones size={16} /><span>Listen</span>
    {([['Livestream', stream], ['Main mix', main]] as const).map(([label, source]) => <button key={label} type="button"
      disabled={!source} title={source ? `Listen to ${source.label} on this device` : `${label} capture feed is not configured`}
      aria-pressed={!!source && listening.enabled && listening.label === label}
      onClick={() => {
        if (!source) return;
        const url = source.stream_name ? go2RtcAudioStreamUrl(source.stream_name) : broadcastAudioSourceTestUrl(source.id);
        if (url) setMixerListening({url, label, enabled: !(listening.enabled && listening.label === label)});
      }}>{label}</button>)}
    <details><summary>Feeds</summary>{(['stream', 'main'] as const).map(target => <label key={target}>{target === 'stream' ? 'Livestream' : 'Main mix'} capture
      <select aria-label={`${target === 'stream' ? 'Livestream' : 'Main mix'} monitor feed`} value={feeds[target] ?? ''}
        onChange={event => {
          const next = {...feeds, [target]:event.target.value}; setFeeds(next);
          try { localStorage.setItem('mixer-monitor-feeds', JSON.stringify(next)); } catch {}
          setMixerListening({enabled:false});
        }}><option value="">Auto detect</option>{sources.map(source => <option key={source.id} value={source.id}>{source.label}</option>)}</select>
    </label>)}</details>
    {error && <small role="status">{error}</small>}
  </div>;
}
