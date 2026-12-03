// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SongHarmonyPlayback } from './SongHarmony';
import type { Song } from '../api';
import type { HarmonyPlaybackSettings } from '../harmonyPlayback';
vi.mock('./HarmonyPlayer', () => ({ HarmonyPlayer: () => null }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it('highlights a chosen part, keeps solo explicit, and keeps secondary settings collapsed', async () => {
  const host = document.createElement('div'), root = createRoot(host);
  const play = vi.fn(), close = vi.fn();
  function Harness() {
    const [settings, setSettings] = useState<HarmonyPlaybackSettings>({ selected: 0, mix: 'all', volumes: [], loop: false, loopStart: 1 });
    return <SongHarmonyPlayback song={{ id: 'song', title: 'Carol' } as Song} active songKey="C" arrangement={{ title: 'Carol', duration: 4, parts: ['Soprano', 'Alto'].map(name => ({ name, notes: [{ midi: 60, velocity: 0.8, time: 0, duration: 4 }] })) }} settings={settings} onSettingsChange={setSettings} error="" barCount={8} onPlay={play} onClose={close} />;
  }
  const button = (text: string) => Array.from(host.querySelectorAll('button')).find(node => node.textContent === text)!;
  try {
    await act(async () => root.render(<Harness />));
    act(() => button('Alto').click());
    expect(button('Highlight').getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector<HTMLInputElement>('[aria-label="Soprano volume"]')!.value).toBe('25');
    act(() => button('Solo').click());
    expect(host.querySelector<HTMLInputElement>('[aria-label="Soprano volume"]')!.value).toBe('0');
    expect(host.querySelectorAll('details[open]')).toHaveLength(0);
    expect(host.querySelector('[aria-label="Vocal loop first bar"]')).toBeNull();
    const repeat = Array.from(host.querySelectorAll('label')).find(label => label.textContent?.includes('Repeat score'))!.querySelector('input')!;
    expect(repeat.checked).toBe(true);
    act(() => repeat.click()); expect(repeat.checked).toBe(false);
    act(() => button('Play mix').click()); expect(play).toHaveBeenCalledOnce();
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Close vocal parts"]')!.click()); expect(close).toHaveBeenCalledOnce();
  } finally { act(() => root.unmount()); }
});
