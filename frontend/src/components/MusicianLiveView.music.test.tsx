// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import { MusicianLiveView } from './MusicianLiveView';
import { createEmptyChordChart, serializeChordChart } from '../chordSheet';
import { updateBandSelection, getWorshipMusicTiming, commandWorshipMusicTiming, getPresentationLiveState, updatePresentationLiveState, type PlanDetail, type Song, type WorshipMusicTimingRead } from '../api';
vi.mock('./SongHarmony', () => ({ SongHarmonyPlayback: ({ songKey, transpose }: { songKey: string; transpose: number }) => <div data-testid="harmony-playback" data-key={songKey} data-transpose={transpose} /> }));
const audio = vi.hoisted(() => ({ play: vi.fn(async (..._args: unknown[]) => {}), queuePerformance: vi.fn(async (..._args: unknown[]) => {}), stop: vi.fn() }));
vi.mock('../musicPractice', async original => ({ ...await original<typeof import('../musicPractice')>(), PracticeAudioPlayer: vi.fn(function() { return audio; }) }));
vi.mock('../api', () => ({ storedFileDownloadUrl: (id: string) => `/files/${id}/download`, getBandSelection: vi.fn(async () => ({ selection: null })), updateBandSelection: vi.fn(async (_id, slide_id) => ({ selection: { slide_id, updated_at: Date.now() } })), getPresentationLiveState: vi.fn(async () => ({ plan_id: 'plan', index: 0, updated_at: '2026-10-13', worship_coupled: true, plan_item_id: 'item', slide_offset: 0 })), updatePresentationLiveState: vi.fn(), getWorshipMusicTiming: vi.fn(async () => ({ plan_id: 'plan', revision: 0, session_id: null, status: 'stopped', timing: null, pending: null, command_id: null, server_now: 0, owner: { owner_id: null, last_seen_at: null, connected: false } })), commandWorshipMusicTiming: vi.fn(), heartbeatWorshipMusicTiming: vi.fn() }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => localStorage.clear());

HTMLElement.prototype.scrollTo ??= vi.fn<[], void>();

function musician(container: HTMLElement) { act(() => container.querySelector<HTMLButtonElement>('[aria-label="Musician"]')!.click()); }
function toggleBars(container: HTMLElement, mode = "on") {
  musician(container);
  act(() => document.querySelector<HTMLButtonElement>(`[aria-label="Bars: ${mode}"]`)!.click());
  musician(container);
}
async function play(container: HTMLElement) {
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Play"]')!.click());
  await act(async () => Array.from(document.querySelectorAll<HTMLButtonElement>('.musician-control-menu [role="menuitemcheckbox"]')).find(button => button.textContent!.startsWith('Guitar'))!.click());
  await act(async () => Array.from(document.querySelectorAll<HTMLButtonElement>('.musician-control-menu [role="menuitem"]')).find(button => button.textContent!.startsWith('Start playback'))!.click());
}

it.each([false, true])('shows only saved bar markers, not implicit playback boundaries (scroll %s)', async scroll => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1710, 768));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const lyrics = 'Lord reign in me, reign in Your power';
  const song = { id: 'song', title: 'Over All The Earth', lyrics: `[C]\n${lyrics}`, sequence: 'C C', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'G', annotations: [
    { id: 'd', section: 'C', lineIndex: 0, anchorIndex: 8, chord: 'D' },
    { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 17, chord: 'C' },
    { id: 'g', section: 'C', lineIndex: 0, anchorIndex: 34, chord: 'G' },
  ] }), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [
    { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 17 },
    { id: 'g', section: 'C', lineIndex: 0, anchorIndex: 34 },
    { id: 'end', section: 'C', lineIndex: 0, anchorIndex: lyrics.length + 4 },
  ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  const expectMarkers = () => {
    const sheets = Array.from(container.querySelectorAll(scroll ? '.musician-song-part' : '.musician-chord-sheet'));
    const columns = sheets.map(sheet => Array.from(sheet.querySelectorAll<HTMLElement>('.lyric-bar-line')).map(marker => marker.style.gridColumn)).filter(markers => markers.length);
    expect(columns.length).toBeGreaterThan(0);
    for (const markers of columns) expect(markers).toEqual(['18', '35', String(lyrics.length + 5)]);
  };
  try {
    await act(async () => root.render(<MusicianLiveView singlePage canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    if (scroll) {
      musician(container);
      act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    }
    toggleBars(container);
    expectMarkers();
    await play(container);
    const performance = audio.play.mock.calls[0][0] as import('../musicPractice').PracticePerformance;
    // The implicit opening bar still plays the first D before the saved C marker.
    expect(performance.bars[0].chords[0].chord).toBe('D');
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.25));
    expectMarkers();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Stop playback"]')!.click());
  } finally { act(() => root.unmount()); bounds.mockRestore(); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it.each([false, true])('plays a run-on chorus inside the incoming G bar, including direct chorus starts (%s)', async chorusStart => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1710, 768));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Run-on chorus', lyrics: '[V1]\nReign in me again\n[C]\nLord reign in me', sequence: 'V1 C', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'G', annotations: [
    { id: 'v-c', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' },
    { id: 'v-g', section: 'V1', lineIndex: 0, anchorIndex: 12, chord: 'G' },
    { id: 'c-d', section: 'C', lineIndex: 0, anchorIndex: 8, chord: 'D', beat: 3 },
    { id: 'c-c', section: 'C', lineIndex: 0, anchorIndex: 14, chord: 'C' },
  ] }), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [
    { id: 'v-c', section: 'V1', lineIndex: 0, anchorIndex: 3 },
    { id: 'v-g', section: 'V1', lineIndex: 0, anchorIndex: 12 },
    { id: 'c-c', section: 'C', lineIndex: 0, anchorIndex: 14 },
  ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView singlePage canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    if (chorusStart) {
      const chorus = Array.from(container.querySelectorAll<HTMLButtonElement>('.musician-sequence-strip button')).find(button => button.textContent === 'C')!;
      await act(async () => chorus.click());
    }
    await play(container);
    const performance = audio.play.mock.calls[0][0] as import('../musicPractice').PracticePerformance;
    expect(performance.bars).toHaveLength(chorusStart ? 2 : 3);
    expect(performance.bars[chorusStart ? 0 : 1].chords).toEqual([{ beat: 1, chord: 'G' }, { beat: 3, chord: 'D' }]);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(chorusStart ? 0.5 : 1.5));
    expect(container.querySelector('.musician-page.is-current')?.textContent).toContain('Lord');
    expect(container.querySelector('.musician-page.is-current .lyric-timing-dot')).not.toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Stop playback"]')!.click());
  } finally { act(() => root.unmount()); bounds.mockRestore(); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it.each([false, true])('turns playback pages and publishes them only when synced (%s)', async (coupled) => {
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: coupled, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  vi.mocked(updatePresentationLiveState).mockImplementation(async (_id, state) => state as Awaited<ReturnType<typeof updatePresentationLiveState>>);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const song = { id: 'song', title: 'Test song', lyrics: '[V1]\nFirst line\n[C]\nSecond line', sequence: 'V1 C', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'C', annotations: [
    { id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' }, { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 3, chord: 'F' },
  ] }), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [
    { id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3 }, { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 3 },
  ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'); container.appendChild(mount); const root = createRoot(mount);
  const toolbar = document.createElement('div'); container.appendChild(toolbar);
  const render = (canUseMusic: boolean) => root.render(<MusicianLiveView canUseMusic={canUseMusic} plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />);
  try {
    await act(async () => render(false));
    musician(container);
    expect(document.querySelector('[aria-label="Bars display"]')).not.toBeNull();
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Bars: on"]')!.click());
    expect(container.querySelector(".lyric-bar-line")).not.toBeNull();
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Bars: auto"]')!.click());
    expect(document.querySelector('[aria-label="Band sync: on"]')?.getAttribute('aria-checked')).toBe('true');
    const bandToggle = document.querySelector<HTMLButtonElement>('[aria-label="Band sync: off"]')!;
    expect(bandToggle.getAttribute('aria-checked')).toBe('false');
    if (coupled) await act(async () => bandToggle.click()); // service sync works even with Band sync off
    musician(container);
    await act(async () => render(true));
    const grid = container.querySelector<HTMLElement>('.musician-chord-line')!.style.gridTemplateColumns;
    expect(container.querySelector('.lyric-bar-line')).toBeNull();
    toggleBars(container);
    expect(container.querySelector('.lyric-bar-line')).not.toBeNull();
    expect(container.querySelector<HTMLElement>('.musician-chord-line')!.style.gridTemplateColumns).toBe(grid);
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.25));
    expect(container.querySelector('.lyric-timing-dot')).not.toBeNull();
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Lyric highlight: on"]')!.click());
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Dot: off"]')!.click());
    musician(container);
    expect(container.querySelector('.lyric-timing-dot')).toBeNull();
    expect(container.querySelector('.is-lyric-current .lyric-highlight-character')).not.toBeNull();
    expect(Number(container.querySelector<HTMLElement>('.lyric-highlight-character .lyric-highlight-fill')!.style.opacity)).toBeGreaterThan(0);
    expect(localStorage.getItem('worship-lyric-highlight')).toBe('on');
    expect(container.querySelector<HTMLElement>('.musician-chord-line')!.style.gridTemplateColumns).toBe(grid);
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Dot: on"]')!.click());
    musician(container);
    expect(container.querySelector('.lyric-timing-dot')).not.toBeNull();

    expect(container.querySelector('.musician-page.is-current')?.textContent).toContain('First');
    await act(async () => position(0.49));
    expect(container.querySelector('.musician-lyric-space.lyric-highlight-character .lyric-highlight-fill')).not.toBeNull();
    await act(async () => position(0.5));
    expect(updatePresentationLiveState).toHaveBeenCalledTimes(coupled ? 2 : 0);
    await act(async () => position(1));
    expect(container.querySelector('.musician-page.is-current')?.textContent).toContain('Second');
    if (coupled) {
      expect(updatePresentationLiveState).toHaveBeenCalledTimes(2);
      expect(updatePresentationLiveState).toHaveBeenLastCalledWith('plan', expect.objectContaining({ index: 2, plan_item_id: 'item', slide_offset: 2, worship_coupled: true }));
    } else expect(updatePresentationLiveState).not.toHaveBeenCalled();
    expect(updateBandSelection).toHaveBeenCalledTimes(coupled ? 0 : 2);
    toggleBars(container, 'off');
    expect(container.querySelector('.lyric-timing-dot')).not.toBeNull();
    expect(container.querySelector('.lyric-bar-line')).toBeNull();
    expect(audio.stop).not.toHaveBeenCalled();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Stop playback"]')!.click());
    expect(container.querySelector('.lyric-timing-dot')).toBeNull();
    expect(audio.stop).toHaveBeenCalledOnce();
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('keeps different chords and a single active dot on identical lyric pages, including repeated sections', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const content = 'Sing together\nPraise the Lord\nLift your voice';
  const song = { id: 'song', title: 'Repeated lyrics', lyrics: `[V1]\n${content}\n${content}`, sequence: 'V1 V1', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'C', annotations: [
    { id: 'first', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' },
    { id: 'second', section: 'V1', lineIndex: 3, anchorIndex: 3, chord: 'F' },
  ] }), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [
    { id: 'first', section: 'V1', lineIndex: 0, anchorIndex: 3 },
    { id: 'second', section: 'V1', lineIndex: 3, anchorIndex: 3 },
  ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  const labels = (selector: string) => Array.from(container.querySelectorAll(`${selector} .musician-chord-token`)).map(element => element.textContent);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    toggleBars(container);
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.05));
    expect(labels('.musician-page.is-current')).toEqual(['C']);
    expect(labels('.musician-page.is-next')).toEqual(['F']);
    expect(container.querySelectorAll('.musician-page.is-current .lyric-timing-dot')).toHaveLength(1);
    expect(container.querySelectorAll('.musician-page.is-next .lyric-timing-dot')).toHaveLength(0);
    await act(async () => position(1.05));
    expect(labels('.musician-page.is-current')).toEqual(['F']);
    expect(labels('.musician-page.is-next')).toEqual(['C']);
    expect(container.querySelectorAll('.musician-page.is-current .lyric-timing-dot')).toHaveLength(1);
    expect(container.querySelectorAll('.musician-page.is-next .lyric-timing-dot')).toHaveLength(0);
    await act(async () => position(2.05));
    expect(labels('.musician-page.is-current')).toEqual(['C']);
    expect(labels('.musician-page.is-next')).toEqual(['F']);
    expect(container.querySelectorAll('.lyric-timing-dot')).toHaveLength(1);
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    expect(labels('.musician-song-part')).toEqual(['C', 'F']);
    const repeatBadge = container.querySelector<HTMLButtonElement>('[aria-label^="Choose V1 repetition"]')!;
    expect(repeatBadge.getAttribute('aria-label')).toContain('repeat 2 of 2');
    expect(container.querySelector('.song-repeat-picker')).toBeNull();
    expect(container.querySelectorAll('.lyric-timing-dot')).toHaveLength(1);
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Pages view"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Stop playback"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('.musician-page.is-next')!.click());
    expect(labels('.musician-page.is-current')).toEqual(['F']);
    await play(container);
    expect((audio.play.mock.calls[1][0] as import('../musicPractice').PracticePerformance).bars).toHaveLength(1);
    const selectedPosition = audio.play.mock.calls[1][4] as (position: number) => void;
    await act(async () => selectedPosition(-0.5));
    expect(labels('.musician-page.is-current')).toEqual(['F']);
    await act(async () => selectedPosition(0.05));
    expect(labels('.musician-page.is-current')).toEqual(['F']);
    expect(container.querySelectorAll('.musician-page.is-current .lyric-timing-dot')).toHaveLength(1);
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it.each([false, true])('follows remote lyrics despite an older service song selection (scroll %s)', async scroll => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: true, plan_item_id: 'other-item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  vi.mocked(getWorshipMusicTiming).mockResolvedValue({ plan_id: 'plan', revision: 1, session_id: 'session', status: 'running', pending: null, command_id: null, owner: { owner_id: 'another-device', last_seen_at: 100000, connected: true }, server_now: 100000, timing: {
    owner_id: 'another-device', active: true, song_id: 'song', plan_item_id: 'item', start_index: 0, first_bar_stop: 0, position: 1.05,
    bar_durations_ms: null,
    bar_duration_ms: 2000, total_bars: 2, updated_at: 100000,
  } });
  const song = { id: 'song', title: 'Shared song', lyrics: '[V1]\nFirst line\n[C]\nSecond line', sequence: 'V1 C', chords: null, rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [
    { id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3 }, { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 3 },
  ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'other-item', item_type: 'song', song_id: 'other-song', sequence: '0', title: 'Other song' }, { id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div'); container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView plan={plan} songs={[{ ...song, id: 'other-song', title: 'Other song' }, song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    expect(getWorshipMusicTiming).toHaveBeenCalled();
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Lyric highlight: on"]')!.click());
    if (scroll) {
      act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
      const scroller = container.querySelector<HTMLElement>('.musician-full-song')!;
      Object.defineProperty(scroller, 'clientHeight', { value: 100 });
      Object.defineProperty(scroller, 'scrollHeight', { value: 1000 });
      musician(container);
      // Position every song's line consistently, including after the host changes song.
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
        return { top: this.hasAttribute('data-playback-line') ? 300 - scroller.scrollTop : 0, height: 20 } as DOMRect;
      });
    }
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Follow shared timing: on"]')!.click());
    expect(container.querySelector(scroll ? '.musician-song-part.is-current' : '.musician-page.is-current')?.textContent).toContain('Second');
    expect(container.querySelectorAll('.lyric-timing-dot')).toHaveLength(1);
    expect(container.querySelector('.lyric-highlight-character')).not.toBeNull();
    if (scroll) expect(container.querySelector<HTMLElement>('.musician-full-song')!.scrollTop).toBeGreaterThan(0);
    expect(audio.play).not.toHaveBeenCalled();
    expect(updatePresentationLiveState).not.toHaveBeenCalled();
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Dot: off"]')!.click());
    expect(container.querySelector('.lyric-timing-dot')).toBeNull();
    expect(container.querySelector(scroll ? '.musician-song-part.is-current' : '.musician-page.is-current')?.textContent).toContain('Second');
  } finally { act(() => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); localStorage.clear(); }
});

it.each(['auto', 'on', 'off'])('keeps %s visibility choices through playback start and stop', async mode => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Visibility song', lyrics: '[V1]\nSing now', sequence: 'V1', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'C', annotations: [{ id: 'c', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' }] }), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [{ id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3 }] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div'); container.append(mount, toolbar); const root = createRoot(mount);
  const assertVisible = (playing: boolean) => {
    const chord = container.querySelector('.musician-page.is-current .musician-chord-token')!;
    expect(chord.classList.contains('is-hidden')).toBe(mode === 'off');
    expect(Boolean(container.querySelector('.lyric-bar-line'))).toBe(mode === 'on' || mode === 'auto' && playing);
    expect(Boolean(container.querySelector('.lyric-timing-dot'))).toBe(mode !== 'off' && playing);
  };
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    await act(async () => container.querySelector<HTMLButtonElement>('.musician-page.is-current')!.click());
    musician(container);
    for (const label of ['Chords', 'Bars', 'Dot']) act(() => document.querySelector<HTMLButtonElement>(`[aria-label="${label}: ${label === "Bars" ? mode : mode === "off" ? "off" : "on"}"]`)!.click());
    musician(container);
    assertVisible(false);
    expect(updatePresentationLiveState).not.toHaveBeenCalled(); // a parked dot never advances the service
    await play(container);
    assertVisible(true);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.25));
    assertVisible(true);
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Stop playback"]')!.click());
    assertVisible(false);
    musician(container);
    for (const label of ['Chords', 'Bars', 'Dot']) expect(document.querySelector(`[aria-label="${label}: ${label === "Bars" ? mode : mode === "off" ? "off" : "on"}"]`)?.getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('worship-chords-display')).toBe(mode === 'off' ? 'off' : 'on');
    expect(localStorage.getItem('worship-bars-display')).toBe(mode);
    expect(localStorage.getItem('worship-dot-display')).toBe(mode === 'off' ? 'off' : 'on');
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('keeps sung lyrics in view across early page turns and pauses on manual scroll', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Scrolling', lyrics: '[V1]\nFirst line\n[C]\nSecond line\n[B]\nThird line', sequence: 'V1 C B', chords: null, rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: ['V1', 'C', 'B'].map(section => ({ id: section, section, lineIndex: 0, anchorIndex: 3 })) } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div'); container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    const scroller = container.querySelector<HTMLElement>('.musician-full-song')!;
    const parts = Array.from(scroller.querySelectorAll<HTMLElement>('.musician-song-part'));
    Object.defineProperty(scroller, 'clientHeight', { value: 100 });
    Object.defineProperty(scroller, 'scrollHeight', { value: 1000 });
    parts.forEach((part, index) => { Object.defineProperty(part, 'offsetTop', { value: 100 + 200 * index }); Object.defineProperty(part, 'clientHeight', { value: 100 }); });
    const lines = Array.from(scroller.querySelectorAll<HTMLElement>('[data-playback-line]'));
    lines.forEach((line, index) => { line.getBoundingClientRect = () => ({ top: 100 + 200 * index - scroller.scrollTop, height: 20 } as DOMRect); });
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.25));
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(lines[0].getBoundingClientRect().top).toBeGreaterThan(35);
    act(() => scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true })));
    scroller.scrollTop = 50;
    await act(async () => position(0.4));
    expect(scroller.scrollTop).toBe(50);
    await act(async () => position(0.5));
    expect(parts[1].classList.contains('is-current')).toBe(true);
    expect(scroller.scrollTop).toBe(50); // automatic page turns preserve manual browsing
    expect(lines[0].getBoundingClientRect().top).toBeGreaterThan(35); // still singing the first slide
    await act(async () => position(1));
    expect(scroller.scrollTop).toBe(50);
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Catch up to current lyrics"]')!.click());
    expect(scroller.scrollTop).toBeLessThan(300);
    expect(lines[1].getBoundingClientRect().top).toBeGreaterThan(35);
    musician(container);
    const toggle = document.querySelector<HTMLButtonElement>('[aria-label="Auto-scroll: off"]')!;
    act(() => toggle.click());
    scroller.scrollTop = 75;
    await act(async () => position(1.1));
    expect(scroller.scrollTop).toBe(75);
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it('preserves pre-lyric chord positions in page and scroll views', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Lead-in chords', lyrics: '[V1]\nSing together', sequence: 'V1', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'C', annotations: [
    { id: 'before', section: 'V1', lineIndex: 0, anchorIndex: 0, chord: 'C' },
    { id: 'lead', section: 'V1', lineIndex: 0, anchorIndex: 2, chord: 'F' },
    { id: 'word', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'G' },
  ] }) } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div'); container.append(mount, toolbar); const root = createRoot(mount);
  const assertPositions = (selector: string) => {
    const line = container.querySelector(selector)!;
    expect(Array.from(line.querySelectorAll<HTMLElement>('.musician-chord-token')).map(token => token.style.gridColumn)).toEqual(['1 / span 1', '3 / span 1', '4 / span 1']);
    expect(line.querySelector<HTMLElement>('.musician-lyric-character')!.style.gridColumn).toBe('4');
  };
  try {
    await act(async () => root.render(<MusicianLiveView plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click());
    assertPositions('.musician-page.is-current .musician-chord-line');
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    assertPositions('.musician-full-song .musician-chord-line');
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('queues manual section changes while automatic page turns leave the player running', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const annotations = ['V1', 'C'].map((section, index) => ({ id: section, section, lineIndex: 0, anchorIndex: 3, chord: index ? 'G' : 'C' }));
  const song = { id: 'song', title: 'Jump song', lyrics: '[V1]\nFirst line\n[C]\nSecond line', sequence: 'V1 C', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'C', annotations }), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: annotations.map(({ chord: _chord, ...marker }) => marker) } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div'); container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    const scroller = container.querySelector<HTMLElement>('.musician-full-song')!;
    Object.defineProperty(scroller, 'clientHeight', { value: 100 });
    Object.defineProperty(scroller, 'scrollHeight', { value: 1000 });
    const lines = Array.from(scroller.querySelectorAll<HTMLElement>('[data-playback-line]'));
    lines.forEach((line, index) => { line.getBoundingClientRect = () => ({ top: 100 + 200 * index - scroller.scrollTop, height: 20 } as DOMRect); });
    await play(container);
    const oldPosition = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => oldPosition(0.25));
    expect(audio.queuePerformance).not.toHaveBeenCalled();
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click());
    expect(scroller.scrollTop).toBe(260);
    expect(audio.queuePerformance).toHaveBeenCalledOnce();
    expect(audio.play).toHaveBeenCalledOnce();
    expect(audio.stop).not.toHaveBeenCalled();
    await act(async () => oldPosition(0.4));
    expect(scroller.scrollTop).toBe(260);
    expect(container.querySelector('.musician-song-part.is-current')?.textContent).toContain('Second');
    const [, nextPosition, commit] = audio.queuePerformance.mock.calls[0] as [unknown, (position: number) => void, () => void];
    await act(async () => { commit(); nextPosition(0); });
    expect(container.querySelector('.musician-song-part.is-current')?.textContent).toContain('Second');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Previous slide"]')!.click());
    expect(audio.queuePerformance).toHaveBeenCalledTimes(2);
    const [, returnPosition, returnCommit] = audio.queuePerformance.mock.calls[1] as [unknown, (position: number) => void, () => void];
    await act(async () => { returnCommit(); returnPosition(0.25); });
    const touch = (kind: string, y: number) => { const event = new Event(kind, { bubbles: true }); Object.defineProperty(event, 'touches', { value: [{ clientY: y }] }); act(() => scroller.dispatchEvent(event)); };
    touch('touchstart', 100);
    const priorScroll = scroller.scrollTop;
    await act(async () => returnPosition(0.3));
    expect(scroller.scrollTop).not.toBe(priorScroll); // a tap does not pause following
    touch('touchmove', 150);
    scroller.scrollTop = 400;
    await act(async () => returnPosition(0.35));
    expect(scroller.scrollTop).toBe(400); // a real swipe does pause following
    act(() => scroller.dispatchEvent(new Event('touchend', { bubbles: true })));
    const catchUp = container.querySelector<HTMLButtonElement>('[aria-label="Catch up to current lyrics"]')!;
    expect(catchUp.classList.contains('sorter-catch-up-up')).toBe(true);
    act(() => catchUp.click());
    expect(container.querySelector('[aria-label="Catch up to current lyrics"]')).toBeNull();
    expect(scroller.scrollTop).toBeLessThan(400);
    expect(audio.queuePerformance).toHaveBeenCalledTimes(2);
    scroller.scrollTop = 0;
    act(() => scroller.dispatchEvent(new Event('wheel', { bubbles: true })));
    act(() => scroller.dispatchEvent(new Event('scroll')));
    expect(container.querySelector('.sorter-catch-up-down')).not.toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Catch up to current lyrics"]')!.click());
    const caughtUpScroll = scroller.scrollTop;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10000);
    scroller.scrollTop += 8;
    act(() => scroller.dispatchEvent(new Event('wheel', { bubbles: true })));
    await act(async () => returnPosition(0.4));
    expect(scroller.scrollTop).toBe(caughtUpScroll + 8); // allow the gesture to finish
    clock.mockReturnValue(11300);
    await act(async () => returnPosition(0.41));
    expect(container.querySelector('[aria-label="Catch up to current lyrics"]')).toBeNull();
    expect(scroller.scrollTop).toBeLessThan(caughtUpScroll + 8);
    const resumedScroll = scroller.scrollTop;
    scroller.scrollTop += 10;
    await act(async () => returnPosition(0.42));
    expect(scroller.scrollTop).toBeLessThan(resumedScroll + 10);
    expect(audio.queuePerformance).toHaveBeenCalledTimes(2);
    clock.mockRestore();

    await act(async () => container.querySelector<HTMLButtonElement>('.musician-song-part.is-current')!.click());
    expect(audio.queuePerformance).toHaveBeenCalledTimes(3);
    expect(scroller.scrollTop).toBe(60); // same slide immediately returns into view
    const [, restartPosition, restartCommit] = audio.queuePerformance.mock.calls[2] as [unknown, (position: number) => void, () => void];
    await act(async () => { restartCommit(); restartPosition(0.25); });
    expect(scroller.scrollTop).not.toBe(400);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(audio.stop).not.toHaveBeenCalled();

  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it('shows four visual beats over 8/8 and lets the Musician menu hide them', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Eight beats', lyrics: '[V1]\nSing now', sequence: 'V1', chords: null, rhythm: { numerator: 8, denominator: 8, visual_beats: 4, patterns: [], notes: '', intro_bars: 0, markers: [{ id: 'bar', section: 'V1', lineIndex: 0, anchorIndex: 3 }] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div'); container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    expect(container.querySelector('.musician-beat-keeper')).toBeNull();
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Lyric highlight: on"]')!.click());
    musician(container);
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.25));
    expect(container.querySelector('.lyric-highlight-character.is-downbeat')).not.toBeNull();
    await act(async () => position(0.1));
    expect(container.querySelector('.lyric-highlight-character.is-downbeat')).not.toBeNull();
    await act(async () => position(0.4));
    expect(container.querySelector('.lyric-highlight-character.is-downbeat')).toBeNull();
    await act(async () => position(0.25));
    expect(container.querySelectorAll('.musician-beat-keeper span')).toHaveLength(4);
    expect(container.querySelector('.musician-beat-keeper .is-active')?.textContent).toBe('2');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Current lyrics"]')!.click());
    expect(audio.queuePerformance).toHaveBeenCalledOnce();
    expect(audio.play).toHaveBeenCalledOnce();
    expect(audio.stop).not.toHaveBeenCalled();
    const [, restarted, committed] = audio.queuePerformance.mock.calls[0] as [unknown, (position: number) => void, () => void];
    await act(async () => { committed(); restarted(0.25); });
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Beat keeper: off"]')!.click());
    expect(container.querySelector('.musician-beat-keeper')).toBeNull();
    expect(audio.stop).not.toHaveBeenCalled();
    expect(localStorage.getItem('worship-beat-keeper')).toBe('off');
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('keeps a read-only mobile keyboard target and accepts arrows from a closed menu trigger', async () => {
  const userAgent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) CriOS/120 Mobile');
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Pedal test', lyrics: '[V1]\nFirst line\n[C]\nSecond line', sequence: 'V1 C', chords: null, rhythm: null } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); document.body.append(container);
  const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    const capture = container.querySelector<HTMLInputElement>('[data-slide-key-capture]')!;
    expect(capture.readOnly).toBe(true);
    expect(capture.inputMode).toBe('none');
    expect(document.activeElement).toBe(capture);
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Play"]')!;
    await act(async () => { trigger.focus(); trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
    expect(updateBandSelection).toHaveBeenCalled();
    expect(container.querySelector('.musician-page.is-current')?.textContent?.replace(/\s/g, ' ')).toContain('First line');
  } finally { act(() => root.unmount()); container.remove(); userAgent.mockRestore(); vi.clearAllMocks(); }
});

it('restores mobile capture after enabling pedal mode and selecting playback', async () => {
  const userAgent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) CriOS/120 Mobile');
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Pedal test', lyrics: '[V1]\nFirst line\n[C]\nSecond line', sequence: 'V1 C', chords: null,
    rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers: [
      { id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3 }, { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 3 },
    ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); document.body.append(container);
  const root = createRoot(mount);
  const press = async () => act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
    document.activeElement!.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
  });
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    const capture = container.querySelector<HTMLInputElement>('[data-slide-key-capture]')!;
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Play"]')!.click());
    const toggle = document.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')!;
    act(() => { toggle.focus(); toggle.click(); });
    expect(document.activeElement).toBe(capture);
    await press(); // Manual navigation still works before playback is armed.
    expect(container.querySelector('.musician-page.is-current')?.textContent).toContain('First');
    const metronome = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(button => button.textContent!.startsWith('Arm playback'))!;
    await act(async () => { metronome.focus(); metronome.click(); });
    expect(document.activeElement).toBe(capture);
    expect(audio.play).not.toHaveBeenCalled();
    await press();
    expect(audio.play).toHaveBeenCalledOnce();
    act(() => (audio.play.mock.calls[0][4] as (position: number) => void)(0.1));
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Musician"]')!.click());
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    expect(document.activeElement).toBe(capture); // Any menu action must restore capture.
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Musician"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Musician"]')!.click());
    expect(document.activeElement).toBe(capture); // Closing by its trigger works too.
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Musician"]')!.click());
    const part = container.querySelector<HTMLElement>('.musician-song-part')!;
    await act(async () => {
      part.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      part.focus(); // Native click focus happens after pointerdown on these lyric buttons.
      part.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(document.activeElement).toBe(capture); // Tapping lyrics is an explicit return to pedal control.
    await press();
    expect(audio.queuePerformance).toHaveBeenCalledTimes(2);
    const rail = container.querySelector<HTMLButtonElement>('.musician-sequence-strip button:not(.musician-sequence-title)')!;
    await act(async () => { rail.focus(); rail.click(); });
    expect(document.activeElement).toBe(capture);
    await press();
    expect(audio.queuePerformance).toHaveBeenCalledTimes(4);
    expect(audio.stop).not.toHaveBeenCalled();
    const picker = container.querySelector<HTMLSelectElement>('[aria-label="Choose guitar key and capo"]')!;
    await act(async () => {
      picker.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); picker.focus();
      picker.value = Array.from(picker.options).find(option => option.value.includes(':'))!.value;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(document.activeElement).toBe(capture); // Touch key choice commits back to pedal capture.
    act(() => picker.focus());
    expect(document.activeElement).toBe(picker); // Keyboard users can still edit the native selector.
    act(() => picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(document.activeElement).toBe(capture);
  } finally { act(() => root.unmount()); container.remove(); userAgent.mockRestore(); vi.clearAllMocks(); }
});

it.each([false, true])('returns from end worship to songs without changing service output after ending (%s)', async coupled => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'service', index: 0, updated_at: 1, worship_coupled: coupled, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  vi.mocked(updatePresentationLiveState).mockImplementation(async (_id, state) => state as Awaited<ReturnType<typeof updatePresentationLiveState>>);
  const song = { id: 'song', title: 'Last song', lyrics: '[V1]\nSing together', sequence: 'V1', chords: '' } as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const servicePlan = { id: 'service', items: [
    { id: 'worship', item_type: 'worship_set', title: 'Worship', sequence: '1' },
    { id: 'open', item_type: 'custom', title: 'Open time', sequence: '2', text: 'Open time' },
  ] } as unknown as PlanDetail;
  const container = document.createElement('div'), toolbar = document.createElement('div');
  document.body.append(container, toolbar);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MusicianLiveView plan={plan} servicePlan={servicePlan} controlPlanId="service" songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    // Title -> lyrics -> end cue, independent of reader mode.
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click());
    expect(container.querySelector('.musician-worship-end')?.textContent).toContain('Open time');
    const writesAfterEnd = vi.mocked(updatePresentationLiveState).mock.calls.length;
    const previous = container.querySelector<HTMLButtonElement>('[aria-label="Previous song"]')!;
    expect(previous.disabled).toBe(false);
    await act(async () => previous.click());
    expect(container.querySelector('.musician-worship-end')).toBeNull();
    expect(toolbar.textContent).toContain('Last song');
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Previous song"]')!.disabled).toBe(true);
    expect(updatePresentationLiveState).toHaveBeenCalledTimes(writesAfterEnd);
    // The normal slide-back path works too, including after finishing again.
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Previous slide"]')!.click());
    expect(container.querySelector('.musician-worship-end')).toBeNull();
  } finally {
    act(() => root.unmount()); container.remove(); toolbar.remove(); vi.unstubAllGlobals(); vi.clearAllMocks();
  }
});

it('sends a leader reseat before queuing the manual lyric jump at the server effective time', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Manual reseat', lyrics: '[V1]\nFirst\n[C]\nSecond', sequence: 'V1 C', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'C', annotations: [
    { id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' }, { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 3, chord: 'G' },
  ] }), rhythm: { numerator: 4, denominator: 4, bpm: 100, patterns: [], notes: '', intro_bars: 0, markers: [
    { id: 'v', section: 'V1', lineIndex: 0, anchorIndex: 3 }, { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 3 },
  ] } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  let state: WorshipMusicTimingRead = { plan_id: 'plan', revision: 0, session_id: null, status: 'stopped', timing: null, pending: null, command_id: null, server_now: 1_000_000, owner: { owner_id: null, last_seen_at: null, connected: false } };
  vi.mocked(getWorshipMusicTiming).mockImplementation(async () => state);
  vi.mocked(commandWorshipMusicTiming).mockImplementation(async (_planId, command) => {
    const revision = state.revision + 1, server_now = 1_000_000;
    if (command.action === 'start') {
      state = { ...state, revision, session_id: 'session', status: 'running', timing: { ...command.timing!, updated_at: server_now }, pending: null, command_id: command.command_id, server_now, owner: { owner_id: command.timing!.owner_id, last_seen_at: server_now, connected: true } };
    } else {
      state = { ...state, revision, pending: { timing: { ...command.timing!, updated_at: server_now + 5000 }, effective_at: server_now + 5000, command_id: command.command_id }, command_id: command.command_id, server_now };
    }
    return { ...state, command_id: command.command_id };
  });
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar);
  const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic canShareTiming plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    await act(async () => position(0.1));
    expect(commandWorshipMusicTiming).toHaveBeenCalledWith('plan', expect.objectContaining({ action: 'start' }));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next lyrics"]')!.click());
    await act(async () => new Promise(resolve => window.setTimeout(resolve, 0)));
    expect(audio.queuePerformance).toHaveBeenCalledOnce();
    expect(commandWorshipMusicTiming).toHaveBeenLastCalledWith('plan', expect.objectContaining({
      action: 'reseat', timing: expect.objectContaining({ song_id: 'song', plan_item_id: 'item', start_index: 1, position: 0 }),
    }));
    expect(audio.queuePerformance).toHaveBeenCalledOnce();
    const [queued, , , effectiveAt] = audio.queuePerformance.mock.calls[0] as [import('../musicPractice').PracticePerformance, (position: number) => void, () => void, number];
    expect(queued.countInTicks).toBe(0);
    expect(effectiveAt).toBeGreaterThan(performance.now());
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('compacts repeated sections and lets the musician select a repeat or skip to the next unique section', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Repeated chorus', lyrics: '[V1]\nFirst verse\n[C]\nSing together\n[V2]\nSecond verse', sequence: 'V1 Cx3 V2', chords: null } as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), toolbar = document.createElement('div');
  const mount = document.createElement('div');
  container.append(mount, toolbar);
  const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    const nav = container.querySelector('[aria-label="Song sequence"]')!;
    const chorus = Array.from(nav.querySelectorAll('button')).find(button => button.textContent === 'C')!;
    expect(Array.from(nav.querySelectorAll('button')).filter(button => button.textContent === 'C')).toHaveLength(1);
    await act(async () => chorus.click());
    const badge = nav.querySelector<HTMLButtonElement>('[aria-label^="Choose C repetition"]')!;
    const openKey = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    act(() => badge.dispatchEvent(openKey));
    expect(openKey.defaultPrevented).toBe(false); // sequence hotkeys must not steal the badge's Enter key
    expect(document.querySelector('[aria-label="C repetitions"]')).toBeNull();
    act(() => badge.click());
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Go to C, repeat 2 of 3"]')!.click());
    expect(badge.getAttribute('aria-label')).toContain('repeat 2 of 3');
    expect(document.querySelector('[aria-label="C repetitions"]')).toBeNull();
    expect(nav.textContent).toContain('2/3');
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    expect(container.querySelectorAll('.musician-song-part')).toHaveLength(3);
    expect(nav.querySelector('[aria-label^="Choose C repetition"]')?.getAttribute('aria-label')).toContain('repeat 2 of 3');
    expect(container.querySelector('.song-repeat-picker')).toBeNull();
    await act(async () => Array.from(nav.querySelectorAll('button')).find(button => button.textContent === 'V2')!.click());
    expect(nav.querySelector('[aria-current="step"]')?.textContent).toBe('V2');
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('holds earlier repeats and starts following the next section during the final repeat', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const markers = [
    { id: 'verse', section: 'V1', lineIndex: 0, anchorIndex: 3 },
    ...[0, 1, 2].map(lineIndex => ({ id: `chorus-${lineIndex}`, section: 'C', lineIndex, anchorIndex: 3 })),
    { id: 'next', section: 'V2', lineIndex: 0, anchorIndex: 3 },
  ];
  const song = { id: 'song', title: 'Repeated chorus', lyrics: '[V1]\nFirst verse\n[C]\nSing together\nLift your voice\nPraise the Lord\n[V2]\nSecond verse', sequence: 'V1 Cx3 V2', chords: null, rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  let scroller: HTMLElement;
  const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
    const group = this.closest<HTMLElement>('[data-playback-group]')?.dataset.playbackGroup;
    const base = group === '1' ? 400 : group === '4' ? 1000 : 100;
    const top = base - (scroller?.scrollTop ?? 0);
    if (this.matches('[data-playback-group]')) return { top, bottom: top + 300, height: 300 } as DOMRect;
    if (this.matches('[data-playback-line]')) {
      const line = Number(this.dataset.playbackLine);
      const lineTop = top + (group === '1' ? line - 3 : 0) * 60;
      return { top: lineTop, bottom: lineTop + 30, height: 30 } as DOMRect;
    }
    return { top: 0, bottom: 600, left: 0, right: 1000, height: 600, width: 1000 } as DOMRect;
  });
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    scroller = container.querySelector<HTMLElement>('.musician-full-song')!;
    Object.defineProperty(scroller, 'clientHeight', { value: 600 });
    Object.defineProperty(scroller, 'scrollHeight', { value: 1800 });
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    scroller.scrollTop = 250;
    for (const bar of [1.1, 2.1, 3.99, 4, 5.5, 6.99, 7]) {
      await act(async () => position(bar));
      expect(scroller.scrollTop).toBe(250);
    }
    for (let tick = 0; tick < 30; tick++) await act(async () => position(9.05 + tick * 0.01));
    const beforeNext = scroller.scrollTop;
    expect(beforeNext).toBeGreaterThan(250);
    await act(async () => position(9.99));
    const endOfRepeat = scroller.scrollTop;
    await act(async () => position(10.01));
    expect(scroller.scrollTop).toBeGreaterThan(endOfRepeat);
    expect(scroller.scrollTop - endOfRepeat).toBeLessThan(150);
  } finally { geometry.mockRestore(); act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('keeps the last line low in a tall repeated section to shorten the return scroll', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, updated_at: 1, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const markers = [
    { id: 'verse', section: 'V1', lineIndex: 0, anchorIndex: 3 },
    ...[0, 1, 2].map(lineIndex => ({ id: `chorus-${lineIndex}`, section: 'C', lineIndex, anchorIndex: 3 })),
    { id: 'next', section: 'V2', lineIndex: 0, anchorIndex: 3 },
  ];
  const song = { id: 'song', title: 'Tall chorus', lyrics: '[V1]\nFirst verse\n[C]\nSing together\nLift your voice\nPraise the Lord\n[V2]\nSecond verse', sequence: 'V1 Cx3 V2', chords: null, rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', intro_bars: 0, markers } } as unknown as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  let scroller: HTMLElement;
  const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
    const group = this.closest<HTMLElement>('[data-playback-group]')?.dataset.playbackGroup;
    const base = group === '1' ? 400 : group === '4' ? 1600 : 100;
    const top = base - (scroller?.scrollTop ?? 0);
    if (this.matches('[data-playback-group]')) return { top, bottom: top + (group === '1' ? 1000 : 300), height: group === '1' ? 1000 : 300 } as DOMRect;
    if (this.matches('[data-playback-line]')) {
      const line = Number(this.dataset.playbackLine);
      const lineTop = top + (group === '1' ? line - 3 : 0) * 300;
      return { top: lineTop, bottom: lineTop + 30, height: 30 } as DOMRect;
    }
    return { top: 0, bottom: 600, left: 0, right: 1000, height: 600, width: 1000 } as DOMRect;
  });
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    musician(container);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click());
    scroller = container.querySelector<HTMLElement>('.musician-full-song')!;
    Object.defineProperty(scroller, 'clientHeight', { value: 600 });
    Object.defineProperty(scroller, 'scrollHeight', { value: 2400 });
    await play(container);
    const position = audio.play.mock.calls[0][4] as (position: number) => void;
    scroller.scrollTop = 340;
    await act(async () => position(1.1));
    expect(scroller.scrollTop).toBe(340);
    for (let tick = 0; tick < 30; tick++) await act(async () => position(3.05 + tick * 0.01));
    const lastLineScroll = scroller.scrollTop;
    expect(lastLineScroll).toBeGreaterThan(485);
    expect(lastLineScroll).toBeLessThanOrEqual(490);
    expect(1030 - lastLineScroll).toBeGreaterThanOrEqual(540);
    expect(1030 - lastLineScroll).toBeLessThan(545);
    for (let tick = 0; tick < 30; tick++) await act(async () => position(4.01 + tick * 0.01));
    expect(scroller.scrollTop).toBeLessThan(341);
    expect(lastLineScroll - scroller.scrollTop).toBeLessThan(151);
  } finally { geometry.mockRestore(); act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it('opens saved vocal parts in Worship Live and passes the sounding key and live transposition', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Carol', lyrics: '[V1]\nSing', sequence: 'V1', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'D' }), harmony: { revision: 'r1', title: 'Carol', parts: ['Soprano', 'Alto'], duration: 10, source: null } } as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    const parts = container.querySelector<HTMLButtonElement>('[aria-label="Vocal parts"]')!;
    expect(parts.getAttribute('aria-pressed')).toBe('false');
    await act(async () => parts.click());
    expect(container.querySelector('[data-testid="harmony-playback"]')?.getAttribute('data-key')).toBe('D');
    const key = container.querySelector<HTMLSelectElement>('[aria-label="Choose guitar key and capo"]')!;
    await act(async () => { key.value = 'G:5'; key.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.querySelector('[data-testid="harmony-playback"]')?.getAttribute('data-transpose')).toBe('10');
    await act(async () => parts.click());
    expect(container.querySelector('[data-testid="harmony-playback"]')).toBeNull();
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it('keeps uploaded vocal parts in the saved sounding key when a capo is configured', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Capo carol', lyrics: '[V1]\nSing', sequence: 'V1', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'F#', capoKey: 'E', capo: 2 }), harmony: { revision: 'r1', title: 'Carol', parts: ['Soprano'], duration: 10, source: null } } as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Choose guitar key and capo"]')?.value).toBe('F#:2');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Vocal parts"]')!.click());
    expect(container.querySelector('[data-testid="harmony-playback"]')?.getAttribute('data-key')).toBe('F#');
    expect(container.querySelector('[data-testid="harmony-playback"]')?.getAttribute('data-transpose')).toBe('0');
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('displays sounding chords with a capo and follows changes to the sounding key', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'plan', index: 0, worship_coupled: false, plan_item_id: 'item', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  const song = { id: 'song', title: 'Carol', lyrics: '[V1]\nSing', sequence: 'V1', chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: 'D', capoKey: 'C', capo: 2, annotations: [{ id: 'd', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'D' }] }) } as Song;
  const plan = { id: 'plan', items: [{ id: 'item', item_type: 'song', song_id: 'song', sequence: '1', title: song.title }] } as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView canUseMusic plan={plan} songs={[song]} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    const picker = container.querySelector<HTMLSelectElement>('[aria-label="Choose guitar key and capo"]')!;
    expect(picker.value).toBe('D:2');
    expect(picker.selectedOptions[0].textContent).toBe('D2');
    act(() => picker.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(picker.selectedOptions[0].textContent).toBe('D capo 2 (E)');
    await act(async () => container.querySelector<HTMLButtonElement>('.musician-page.is-current')!.click());
    expect(container.querySelector('.musician-page.is-current .musician-chord-token')?.textContent).toBe('D');
    await act(async () => { picker.value = 'E:0'; picker.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.querySelector('.musician-page.is-current .musician-chord-token')?.textContent).toBe('D');
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});


it.each([{ scroll: false, initialReading: false, preparedReading: false }, { scroll: true, initialReading: false, preparedReading: false }, { scroll: false, initialReading: true, preparedReading: false }, { scroll: false, initialReading: false, preparedReading: true }])('navigates through service readings and images between songs in Worship Live ($scroll, $initialReading)', async ({ scroll, initialReading, preparedReading }) => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1710, 768));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'service', index: 0, updated_at: 1, worship_coupled: true, plan_item_id: initialReading ? 'reading' : 'carol-a', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  vi.mocked(updatePresentationLiveState).mockImplementation(async (_id, state) => state as Awaited<ReturnType<typeof updatePresentationLiveState>>);
  const songList = [{ id: 'song-a', title: 'First carol', lyrics: '[V1]\nFirst carol lyrics' }, { id: 'song-b', title: 'Second carol', lyrics: '[V1]\nSecond carol lyrics' }] as Song[];
  const plan = { id: 'worship-set', items: [{ id: 'carol-a', item_type: 'song', song_id: 'song-a', sequence: '10', title: 'First carol' }, { id: 'carol-b', item_type: 'song', song_id: 'song-b', sequence: '40', title: 'Second carol' }] } as PlanDetail;
  const servicePlan = { id: 'service', items: [
    { id: 'worship', item_type: 'worship_set', sequence: '30', title: 'Carols and readings', files: [] },
    { id: 'reading', parent_item_id: 'worship', item_type: 'reading', sequence: '20', title: preparedReading ? 'Luke 2:1-2' : 'Luke 2:1–7', comment: preparedReading ? '1. In those days a decree went out.\n2. Glory to God.' : 'In those days a decree went out.', presentation_options: preparedReading ? { bible_reading: { reference: 'Luke 2:1-2', text: '1. In those days a decree went out.\n2. Glory to God.', verses_per_slide: 1, limit_to_passage: true } } : {}, files: [] },
    { id: 'image', parent_item_id: 'worship', item_type: 'custom', sequence: '30', title: 'Nativity image', files: [{ file_id: 'nativity', content_type: 'image/jpeg' }] },
    { id: 'sermon', item_type: 'sermon', sequence: '50', title: 'Sermon', files: [] },
  ] } as unknown as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView singlePage canUseMusic controlPlanId="service" plan={plan} servicePlan={servicePlan} songs={songList} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    if (scroll) { musician(container); await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Switch to Scroll view"]')!.click()); }
    const next = async () => { await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.click()); };
    if (!initialReading) { await next(); await next(); }
    expect(container.querySelector('[aria-label="Current worship item"]')?.textContent).toContain('In those days a decree went out.');
    if (!initialReading) expect(updatePresentationLiveState).toHaveBeenLastCalledWith('service', expect.objectContaining({ plan_item_id: 'reading', worship_coupled: true }));
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Next song"]')!.disabled).toBe(false);
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Previous song"]')!.disabled).toBe(false);
    if (preparedReading) {
      expect(container.querySelector('[role="status"]')?.textContent).toContain('Start of passage');
      await next();
      expect(container.querySelector('[aria-label="Current worship item"]')?.textContent).toContain('Glory to God.');
      expect(container.querySelector('[role="status"]')?.textContent).toContain('End of passage');
    }
    await next();
    expect(container.querySelector('[aria-label="Current worship item"] img')?.getAttribute('src')).toContain('nativity');
    await next();
    expect(updatePresentationLiveState).toHaveBeenLastCalledWith('service', expect.objectContaining({ plan_item_id: 'carol-b', slide_offset: 0, worship_coupled: true }));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Previous slide"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Previous slide"]')!.click());
    expect(container.querySelector('[aria-label="Current worship item"]')?.textContent).toContain(preparedReading ? 'Luke 2:1-2' : 'Luke 2:1–7');
  } finally { act(() => root.unmount()); bounds.mockRestore(); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});

it('hands off to the sermon between sections, then follows the presenter into closing worship', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1710, 768));
  vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'service', index: 1, updated_at: 1, worship_coupled: true, plan_item_id: 'song-a', slide_offset: 1 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
  vi.mocked(updatePresentationLiveState).mockImplementation(async (_id, state) => state as Awaited<ReturnType<typeof updatePresentationLiveState>>);
  const songList = [{ id: 'a', title: 'Opening carol', lyrics: '[V1]\nOpening lyrics' }, { id: 'b', title: 'Closing carol', lyrics: '[V1]\nClosing lyrics' }] as Song[];
  const plan = { id: 'set', items: [
    { id: 'source-a', item_type: 'worship_set', title: 'Opening worship', sequence: '10' },
    { id: 'source-b', item_type: 'worship_set', title: 'Closing worship', sequence: '20' },
    { id: 'song-a', item_type: 'song', title: 'Opening carol', song_id: 'a', parent_item_id: 'source-a', sequence: '10' },
    { id: 'song-b', item_type: 'song', title: 'Closing carol', song_id: 'b', parent_item_id: 'source-b', sequence: '10' },
  ] } as PlanDetail;
  const servicePlan = { id: 'service', items: [
    { id: 'service-a', item_type: 'worship_set', sequence: '20', title: 'Opening worship', presentation_options: { worship_section_id: 'source-a' } },
    { id: 'sermon', item_type: 'sermon', sequence: '40', title: 'Sermon' },
    { id: 'service-b', item_type: 'worship_set', sequence: '50', title: 'Closing worship', presentation_options: { worship_section_id: 'source-b' } },
  ] } as unknown as PlanDetail;
  const container = document.createElement('div'), mount = document.createElement('div'), toolbar = document.createElement('div');
  container.append(mount, toolbar); const root = createRoot(mount);
  try {
    await act(async () => root.render(<MusicianLiveView singlePage controlPlanId="service" plan={plan} servicePlan={servicePlan} songs={songList} topbarSlot={toolbar} onEditSong={() => {}} onExit={() => {}} />));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next song"]')!.click());
    expect(updatePresentationLiveState).toHaveBeenLastCalledWith('service', expect.objectContaining({ plan_item_id: 'sermon', worship_coupled: true }));
    expect(container.querySelector('.musician-live-waiting')?.textContent).toContain('Waiting for the presenter');
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!.disabled).toBe(true);
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Next song"]')!.disabled).toBe(true);
    vi.mocked(getPresentationLiveState).mockResolvedValue({ plan_id: 'service', index: 3, updated_at: Date.now() + 10000, worship_coupled: true, plan_item_id: 'song-b', slide_offset: 0 } as Awaited<ReturnType<typeof getPresentationLiveState>>);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(container.querySelector('.musician-live-waiting')).toBeNull();
    expect(container.textContent).toContain('Closing carol');
  } finally { act(() => root.unmount()); bounds.mockRestore(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers(); }
});
