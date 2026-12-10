// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { MixerListeningPlayer } from './MixerListening';
import { setMixerListening, usePriorityAudio } from '../mixerListening';
vi.mock('./LowLatencyCamera', () => ({ LiveStreamAudio: ({soundEnabled, url}: {soundEnabled:boolean;url:string}) => <div data-player-url={url} data-enabled={String(soundEnabled)} /> }));
function Worship({playing}: {playing:boolean}) { usePriorityAudio(playing); return <span>Worship</span>; }
const container = document.createElement('div'); document.body.append(container);
const root = createRoot(container);
afterEach(async () => { await act(async () => { root.render(null); setMixerListening({enabled:false,url:'',label:''}); }); });
it('keeps headphone listening across views, yields to worship and resumes afterwards', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await act(async () => { setMixerListening({url:'/desk',label:'Livestream',enabled:true}); root.render(<><MixerListeningPlayer /><Worship playing={false}/></>); });
  const player = () => container.querySelector('[data-player-url]');
  const original = player();
  expect(player()?.getAttribute('data-enabled')).toBe('true');
  await act(async () => root.render(<><MixerListeningPlayer /><Worship playing /></>));
  expect(player()).toBe(original);
  expect(player()?.getAttribute('data-enabled')).toBe('false');
  await act(async () => root.render(<><MixerListeningPlayer /><div>Service view</div></>));
  expect(player()).toBe(original);
  expect(player()?.getAttribute('data-enabled')).toBe('true');
});
it('yields to audible media and resumes when that media is removed', async () => {
  act(() => { setMixerListening({url:'/desk',label:'Main mix',enabled:true}); root.render(<MixerListeningPlayer/>); });
  const media = document.createElement('audio');
  Object.defineProperty(media, 'paused', {value:false, configurable:true});
  await act(async () => { document.body.append(media); media.dispatchEvent(new Event('play')); });
  expect(container.querySelector('[data-enabled]')?.getAttribute('data-enabled')).toBe('false');
  await act(async () => media.remove());
  expect(container.querySelector('[data-enabled]')?.getAttribute('data-enabled')).toBe('true');
});
