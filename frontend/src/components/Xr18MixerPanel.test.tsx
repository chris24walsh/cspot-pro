// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyMixer, mixerRequest } from '../xr18';
import { Xr18MixerPanel } from './Xr18MixerPanel';
import type { DeskStreamControl } from './MixerSceneControls';
let deskControl: DeskStreamControl | null = null;
vi.mock('../xr18', async () => ({
  ...(await vi.importActual('../xr18')),
  mixerRequest: vi.fn()
}));
const parameter = (path: string, label: string, kind = 'float') => ({
  path,
  label,
  group: 'Setup',
  kind,
  min: 0,
  max: 1,
  unit: '',
  scale: 'linear',
  options: null
});
let stream: FakeStream;
class FakeStream {
  onmessage: ((event: {
    data: string;
  }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor() {
    stream = this;
  }
}
let deskWidth = 1280;
let resized: () => void;
let container: HTMLDivElement;
let root: Root;
beforeEach(async () => {
  deskControl = null;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('EventSource', FakeStream);
  deskWidth = 1280;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({width:deskWidth,height:224}) as DOMRect);
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) {}
    observe(element: HTMLElement) { if (element.classList.contains('xr-dashboard')) resized = this.callback; }
    disconnect() {}
  });
  vi.mocked(mixerRequest).mockImplementation(async (path, _method, body) => {
    if (path === '/automation') return {configuration:{enabled:false,scenes:[],follow_service:false}, status:{scene_id:null,detail:''}, desk_stream_control:deskControl};
    if (path === '/desk-stream-mute') {
      deskControl={muted:(body as {muted:boolean}).muted,confirmed:true,ready:true,reason:null};
      return deskControl;
    }
    if (path === '/catalog') return {
      strips: [...Array.from({length:16},(_,i)=>({id:`/ch/${String(i+1).padStart(2,'0')}`,kind:'input',name:`Ch ${i+1}`,meter:i})),{id:'/lr',kind:'main',name:'Main LR',meter:36}],
      parameters: {
        '/ch/01/mix/05/level': { ...parameter('/ch/01/mix/05/level', 'Stream send'), scale: 'fader', min: -90, max: 10 },
        '/bus/5/mix/fader': { ...parameter('/bus/5/mix/fader', 'Stream master'), scale: 'fader', min: -90, max: 10 },
        '/ch/01/mix/01/level': { ...parameter('/ch/01/mix/01/level', 'Bus 1 send'), scale: 'fader', min: -90, max: 10 },
        '/lr/mix/fader': { ...parameter('/lr/mix/fader', 'Level'), scale: 'fader', min: -90, max: 10 },
        '/lr/mix/pan': parameter('/lr/mix/pan', 'Balance'),
        '/ch/01/mix/pan': parameter('/ch/01/mix/pan', 'Balance'),
        '/headamp/07/gain': { ...parameter('/headamp/07/gain', 'Preamp gain'), min: -12, max: 60, unit: 'dB' },
        '/ch/01/preamp/rtntrim': { ...parameter('/ch/01/preamp/rtntrim', 'USB trim'), min: -18, max: 18, unit: 'dB' },
        '/ch/01/config/name': parameter('/ch/01/config/name', 'Name', 'string'),
        '/ch/01/mix/fader': { ...parameter('/ch/01/mix/fader', 'Level'), scale: 'fader', min: -90, max: 10 },
        '/ch/01/mix/on': parameter('/ch/01/mix/on', 'On', 'int')
      }
    };
    if (path === '/snapshots') return [];
    return {
      ...emptyMixer,
      host: '192.168.2.141'
    };
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<Xr18MixerPanel />);
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
function emit(data: object) {
  act(() => stream.onmessage?.({
    data: JSON.stringify(data)
  }));
}
it('merges incremental readbacks and preserves focused controls during meter updates', () => {
  emit({
    ...emptyMixer,
    reset: true,
    connected: true,
    values: {
      '/ch/01/config/name': 'Vocal',
      '/ch/01/mix/fader': .5,
      '/ch/01/mix/on': 1
    }
  });
  const input = container.querySelector<HTMLInputElement>('input[aria-label="Name"]')!;
  input.focus();
  emit({
    ...emptyMixer,
    connected: true,
    reset: false,
    values: {
      '/ch/01/mix/fader': .7
    },
    meters: [-20]
  });
  expect(container.querySelector('input[aria-label="Name"]')).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('Vocal');
  expect(container.querySelector('[role=slider][aria-label="Vocal fader"]')?.getAttribute('aria-valuenow')).toBe('70');
});
it('disables hardware writes when either the desk or dashboard stream goes offline', () => {
  emit({
    ...emptyMixer,
    reset: true,
    connected: true,
    values: {
      '/ch/01/config/name': 'Vocal',
      '/ch/01/mix/fader': .5,
      '/ch/01/mix/on': 1
    }
  });
  const fader = container.querySelector('[role=slider][aria-label="Vocal fader"]')!;
  expect(fader.getAttribute('aria-disabled')).toBe('false');
  act(() => stream.onerror?.());
  expect(fader.getAttribute('aria-disabled')).toBe('true');
  emit({
    ...emptyMixer,
    reset: false,
    connected: false,
    values: {}
  });
  expect(fader.getAttribute('aria-disabled')).toBe('true');
  expect(vi.mocked(mixerRequest).mock.calls.every(([, method]) => method !== 'POST')).toBe(true);
});
it('closes the hardware event stream on leaving the mixer', async () => {
  const close = stream.close;
  await act(async () => root.unmount());
  expect(close).toHaveBeenCalledOnce();
  root = createRoot(container);
});

function resizeDesk(width: number) { deskWidth=width;act(()=>resized()); }
it('keeps every channel scrollable through rotation with the main fader pinned', () => {
  resizeDesk(900);
  expect(container.querySelectorAll('[role=slider]')).toHaveLength(17);
  expect(container.querySelector<HTMLElement>('.xr-strip-scroll')?.style.getPropertyValue('--xr-visible-strips')).toBe('8');
  resizeDesk(700);
  expect(container.querySelectorAll('[role=slider]')).toHaveLength(17);
  expect(container.querySelector<HTMLElement>('.xr-strip-scroll')?.style.getPropertyValue('--xr-visible-strips')).toBe('4');
  expect(container.querySelector('#xr-channel-editor')?.hasAttribute('hidden')).toBe(true);
  resizeDesk(390);
  expect(container.querySelectorAll('[role=slider]')).toHaveLength(17);
  expect(container.querySelector<HTMLElement>('.xr-strip-scroll')?.style.getPropertyValue('--xr-visible-strips')).toBe('2');
  expect(container.querySelector('[aria-label="Main LR fader"]')).not.toBeNull();
  expect(container.querySelector('.xr-strip-scroll [aria-label="Ch 16 fader"]')).not.toBeNull();
  expect(container.querySelector('.xr-strip-scroll .xr-master')).toBeNull();
  expect(vi.mocked(mixerRequest).mock.calls.every(([,method])=>method!=='POST')).toBe(true);
});
it.each([768, 1366])('keeps channel selection separate from explicitly opening the editor at %i px', width => {
  resizeDesk(width);
  expect(container.querySelector('#xr-connection-settings')?.hasAttribute('hidden')).toBe(true);
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Connection settings"]')!.click());
  expect(container.querySelector('#xr-connection-settings')?.hasAttribute('hidden')).toBe(false);
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Select Ch 1"]')!.click());
  expect(container.querySelector('#xr-channel-editor')?.hasAttribute('hidden')).toBe(true);
  act(()=>Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent==='Edit channel')!.click());
  expect(container.querySelector('#xr-channel-editor')?.hasAttribute('hidden')).toBe(false);
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Collapse channel editor"]')!.click());
  expect(container.querySelector('#xr-channel-editor')?.hasAttribute('hidden')).toBe(true);
});
it('expands the desk without changing the mixer and restores scrolling with Escape', () => {
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Expand desk"]')!.click());
  expect(container.querySelector('.xr-dashboard')?.classList.contains('is-focused')).toBe(true);
  expect(document.body.style.overflow).toBe('hidden');
  expect(container.querySelector('.xr-dashboard')?.getAttribute('data-fit')).toBe('desk');
  act(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})));
  expect(container.querySelector('.xr-dashboard')?.classList.contains('is-focused')).toBe(false);
  expect(document.body.style.overflow).toBe('');
});
it('keeps desk gestures and snapshot controls out of the surrounding Broadcast save form', () => {
  const parent=document.createElement('form');
  const submit=vi.fn((event: Event)=>event.preventDefault());
  parent.addEventListener('submit',submit);
  container.before(parent);parent.append(container);
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Expand desk"]')!.click());
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Connection settings"]')!.click());
  expect(submit).not.toHaveBeenCalled();
  expect(container.querySelectorAll('button:not([type="button"])')).toHaveLength(0);
  const name=container.querySelector<HTMLInputElement>('input[aria-label="Name"]')!;
  const enter=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
  act(()=>name.dispatchEvent(enter));
  expect(enter.defaultPrevented).toBe(true);
  const view = container.querySelector<HTMLSelectElement>('[aria-label="Mixer view"]')!;
  act(() => { view.value = 'snapshots'; view.dispatchEvent(new Event('change', {bubbles:true})); });
  expect(container.querySelector('form')).toBeNull();
  parent.before(container);parent.remove();
});

it('shows mute changes immediately and keeps the newest intent until hardware readback', async()=>{
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/on':1,'/ch/01/mix/fader':.5}});
  const releases:Array<()=>void>=[];
  const original=vi.mocked(mixerRequest).getMockImplementation()!;
  vi.mocked(mixerRequest).mockImplementation(async(path,...args)=>{
    if(path==='/commands')return new Promise<void>(resolve=>releases.push(resolve));
    return original(path,...args);
  });
  const mute=container.querySelector<HTMLButtonElement>('.xr-mute')!;
  await act(async()=>mute.click());
  expect(mute.textContent).toBe('MUTED');
  await act(async()=>mute.click());
  expect(mute.textContent).toBe('Mute');
  expect(vi.mocked(mixerRequest).mock.calls.filter(([path])=>path==='/commands')).toHaveLength(1);
  emit({...emptyMixer,connected:true,reset:false,values:{'/ch/01/mix/on':0}});
  expect(mute.textContent).toBe('Mute');
  await act(async()=>releases.shift()!());
  expect(vi.mocked(mixerRequest).mock.calls.filter(([path])=>path==='/commands')).toHaveLength(2);
  await act(async()=>releases.shift()!());
  emit({...emptyMixer,connected:true,reset:false,values:{'/ch/01/mix/on':1}});
  expect(container.textContent).toContain('No pending changes');
});
it('reconnects with a new full snapshot when returning from a background tab',()=>{
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.5}});
  const previous=stream;
  const visibility=vi.spyOn(document,'visibilityState','get');
  visibility.mockReturnValue('hidden');
  act(()=>document.dispatchEvent(new Event('visibilitychange')));
  expect(previous.close).toHaveBeenCalled();
  visibility.mockReturnValue('visible');
  act(()=>document.dispatchEvent(new Event('visibilitychange')));
  expect(stream).not.toBe(previous);
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.8}});
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-valuenow')).toBe('80');
});
it('reopens silently stalled streams without waiting for a page refresh',async()=>{
  await act(async()=>root.unmount());
  vi.useFakeTimers();
  root=createRoot(container);
  await act(async()=>root.render(<Xr18MixerPanel/>));
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.5}});
  const previous=stream;
  await act(async()=>vi.advanceTimersByTimeAsync(4000));
  expect(previous.close).toHaveBeenCalled();
  expect(stream).not.toBe(previous);
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-disabled')).toBe('true');
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.9}});
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-valuenow')).toBe('90');
});
it('does not overwrite live updates with a slower initial state request',async()=>{
  await act(async()=>root.unmount());
  let finish!: (state: typeof emptyMixer)=>void;
  const delayed=new Promise<typeof emptyMixer>(resolve=>{finish=resolve;});
  const original=vi.mocked(mixerRequest).getMockImplementation()!;
  vi.mocked(mixerRequest).mockImplementation(async(path,...args)=>path==='/state'?delayed:original(path,...args));
  root=createRoot(container);
  await act(async()=>root.render(<Xr18MixerPanel/>));
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.8}});
  await act(async()=>finish({...emptyMixer,values:{'/ch/01/mix/fader':.1}}));
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-valuenow')).toBe('80');
});
it('recovers controls through state requests when EventSource never delivers', async () => {
  await act(async () => root.unmount());
  vi.useFakeTimers();
  const original = vi.mocked(mixerRequest).getMockImplementation()!;
  vi.mocked(mixerRequest).mockImplementation(async (path, ...args) => path === '/state'
    ? {...emptyMixer, connected: true, values: {'/ch/01/mix/on': 1, '/ch/01/mix/fader': .6}}
    : original(path, ...args));
  root = createRoot(container);
  await act(async () => root.render(<Xr18MixerPanel/>));
  await act(async () => vi.advanceTimersByTimeAsync(250));
  const mute = container.querySelector<HTMLButtonElement>('.xr-mute')!;
  expect(mute.disabled).toBe(false);
  await act(async () => mute.click());
  expect(mute.textContent).toBe('MUTED');
  expect(vi.mocked(mixerRequest).mock.calls.some(([path]) => path === '/commands')).toBe(true);
  emit({...emptyMixer, reset: true, connected: true, values: {'/ch/01/mix/fader': .8}});
  const count = vi.mocked(mixerRequest).mock.calls.filter(([path]) => path === '/state').length;
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(vi.mocked(mixerRequest).mock.calls.filter(([path]) => path === '/state')).toHaveLength(count);
});

it('enables Main LR when its delayed hardware readback arrives', () => {
  emit({ ...emptyMixer, reset: true, connected: true, values: {
    '/ch/01/mix/fader': .5, '/ch/01/mix/on': 1,
  } });
  const main = container.querySelector('[role=slider][aria-label="Main LR fader"]')!;
  expect(main.getAttribute('aria-disabled')).toBe('true');
  expect(main.closest('article')?.textContent).toContain('Reading level…');
  expect(container.querySelector('[role=slider][aria-label="Ch 1 fader"]')?.getAttribute('aria-disabled')).toBe('false');
  emit({ ...emptyMixer, reset: false, connected: true, values: {
    '/lr/mix/fader': .75, '/lr/mix/on': 1,
  } });
  expect(main.getAttribute('aria-disabled')).toBe('false');
  expect(main.getAttribute('aria-valuenow')).toBe('75');
  expect(main.closest('article')?.textContent).not.toContain('Reading level…');
  expect(vi.mocked(mixerRequest).mock.calls.every(([, method]) => method !== 'POST')).toBe(true);
});

it('replaces expanded title and tab rows with a single set of native menus without writes', () => {
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Expand desk"]')!.click());
  expect(container.querySelector('.xr-header .xr-title')).toBeNull();
  expect(container.querySelectorAll('[aria-label="Mixer view"]')).toHaveLength(1);
  expect(container.querySelector('.xr-header select[aria-label="Channel bank"]')).not.toBeNull();
  expect(container.querySelector('.xr-bank-bar')).toBeNull();
  expect(container.querySelector('.xr-view-tabs')).toBeNull();
  const bank = container.querySelector<HTMLSelectElement>('[aria-label="Channel bank"]')!;
  act(() => { bank.value = 'outputs'; bank.dispatchEvent(new Event('change', {bubbles:true})); });
  expect(vi.mocked(mixerRequest).mock.calls.every(([,method]) => method !== 'POST')).toBe(true);
});

it('opens only one control per strip and follows the assigned physical preamp', async () => {
  emit({...emptyMixer, reset:true, connected:true, values:{
    '/ch/01/mix/fader':.5, '/ch/01/mix/on':1, '/ch/01/config/insrc':6,
    '/ch/01/preamp/rtnsw':0, '/headamp/07/gain':.5, '/ch/01/mix/pan':.5,
  }});
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain controls"]')!.click());
  const channel = container.querySelector<HTMLElement>('.xr-strip')!;
  expect(channel.querySelectorAll('[role=slider]')).toHaveLength(1);
  expect(channel.querySelector('[aria-label="Ch 1 fader"]')).toBeNull();
  expect(channel.querySelector('[aria-label="Ch 1 gain"]')?.getAttribute('aria-valuetext')).toBe('24.0 dB');
  expect(channel.textContent).toContain('INPUT 7 PREAMP');
  expect(vi.mocked(mixerRequest).mock.calls.every(([,method]) => method !== 'POST')).toBe(true);
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain to 0 dB"]')!.click();
    await new Promise(resolve => setTimeout(resolve, 60));
  });
  const commands = vi.mocked(mixerRequest).mock.calls.filter(([path]) => path === '/commands');
  expect(commands).toHaveLength(1);
  expect(commands[0][2]).toMatchObject({commands:[{path:'/headamp/07/gain',value:1/6}]});
  expect(container.querySelector('[aria-label="Main LR fader"]')).not.toBeNull();
});

it('uses USB trim for USB inputs and provides the correct unity and pan resets', async () => {
  emit({...emptyMixer, reset:true, connected:true, values:{
    '/ch/01/mix/fader':.4, '/ch/01/mix/on':1, '/ch/01/config/insrc':6,
    '/ch/01/preamp/rtnsw':1, '/ch/01/preamp/rtntrim':.7, '/ch/01/mix/pan':.8,
  }});
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 level to 0 dB"]')!.click();
    await new Promise(resolve => setTimeout(resolve, 60));
  });
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain controls"]')!.click());
  expect(container.querySelector('[aria-label="Ch 1 USB trim"]')).not.toBeNull();
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain to 0 dB"]')!.click();
    await new Promise(resolve => setTimeout(resolve, 60));
  });
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 balance controls"]')!.click());
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 centre balance"]')!.click();
    await new Promise(resolve => setTimeout(resolve, 60));
  });
  const commands = vi.mocked(mixerRequest).mock.calls.filter(([path]) => path === '/commands').flatMap(([, , body]) => (body as {commands:{path:string;value:number}[]}).commands);
  expect(commands.map(({path,value}) => [path,value])).toEqual([
    ['/ch/01/mix/fader', .75], ['/ch/01/preamp/rtntrim', .5], ['/ch/01/mix/pan', .5],
  ]);
});

it('keeps gain and reset controls disabled until their mapped hardware values arrive', () => {
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.4,'/ch/01/mix/on':1}});
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain controls"]')!.click());
  expect(container.querySelector('[aria-label="Ch 1 gain"]')?.getAttribute('aria-disabled')).toBe('true');
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain to 0 dB"]')?.disabled).toBe(true);
  expect(vi.mocked(mixerRequest).mock.calls.every(([,method]) => method !== 'POST')).toBe(true);
});

it('resets the selected bus send to unity without changing the channel level', async () => {
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/fader':.4,'/ch/01/mix/01/level':.3,'/ch/01/mix/on':1}});
  const sends = container.querySelector<HTMLSelectElement>('[aria-label="Sends on faders"]')!;
  act(() => { sends.value = '01'; sends.dispatchEvent(new Event('change',{bubbles:true})); });
  expect(container.querySelector('[aria-label="Ch 1 send"]')).not.toBeNull();
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 level to 0 dB"]')!.click();
    await new Promise(resolve => setTimeout(resolve,60));
  });
  const commands = vi.mocked(mixerRequest).mock.calls.filter(([path])=>path==='/commands');
  expect(commands[0][2]).toMatchObject({commands:[{path:'/ch/01/mix/01/level',value:.75}]});
  expect(container.querySelector('[aria-label="Ch 1 send"]')?.getAttribute('aria-valuenow')).toBe('75');
});

it('ends a held gain gesture when its physical source switches to USB', () => {
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/config/insrc':6,'/ch/01/preamp/rtnsw':0,'/headamp/07/gain':.5}});
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Ch 1 gain controls"]')!.click());
  const gain = container.querySelector<HTMLElement>('[aria-label="Ch 1 gain"]')!;
  gain.setPointerCapture=vi.fn();gain.hasPointerCapture=()=>true;gain.releasePointerCapture=vi.fn();
  const down = new MouseEvent('pointerdown',{bubbles:true,cancelable:true,clientY:100});
  Object.defineProperties(down,{pointerId:{value:1},pointerType:{value:'touch'}});
  act(() => gain.dispatchEvent(down));
  expect(document.querySelector('.xr-touch-overlay')).not.toBeNull();
  emit({...emptyMixer,reset:false,connected:true,values:{'/ch/01/preamp/rtnsw':1,'/ch/01/preamp/rtntrim':.5}});
  expect(document.querySelector('.xr-touch-overlay')).toBeNull();
  expect(container.querySelector('[aria-label="Ch 1 USB trim"]')?.getAttribute('aria-disabled')).toBe('false');
  expect(vi.mocked(mixerRequest).mock.calls.every(([,method])=>method!=='POST')).toBe(true);
});


it('mutes every input across banks, excludes masters and requires confirmation to unmute', async () => {
  const values = Object.fromEntries(Array.from({length:16},(_,i)=>[`/ch/${String(i+1).padStart(2,'0')}/mix/on`,1]));
  emit({...emptyMixer,reset:true,connected:true,values:{...values,'/lr/mix/on':1}});
  const mute=container.querySelector<HTMLButtonElement>('[aria-label="Mute all input channels and returns"]')!;
  expect(mute.disabled).toBe(false);
  await act(async()=>{mute.click();await new Promise(resolve=>setTimeout(resolve,60));});
  const batch=vi.mocked(mixerRequest).mock.calls.find(([path])=>path==='/commands')!;
  expect((batch[2] as any).commands).toHaveLength(16);
  expect((batch[2] as any).commands.every((c:any)=>c.path.startsWith('/ch/') && c.value===0)).toBe(true);
  vi.mocked(mixerRequest).mockClear();
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Unmute all input channels and returns"]')!.click());
  expect(vi.mocked(mixerRequest).mock.calls.some(([path])=>path==='/commands')).toBe(false);
  await act(async()=>{[...container.querySelectorAll('button')].find(b=>b.textContent==='Confirm')!.click();await new Promise(resolve=>setTimeout(resolve,60));});
  expect((vi.mocked(mixerRequest).mock.calls.find(([path])=>path==='/commands')![2] as any).commands.every((c:any)=>c.value===1)).toBe(true);
});

it('disables bulk mute when offline or any input mute readback is missing', () => {
  const button=()=>container.querySelector<HTMLButtonElement>('[aria-label="Mute all input channels and returns"]')!;
  expect(button().disabled).toBe(true);
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/on':1}});
  expect(button().disabled).toBe(true);
});

it('blocks controls until startup mute confirmation arrives', () => {
  const values=Object.fromEntries(Array.from({length:16},(_,i)=>[`/ch/${String(i+1).padStart(2,'0')}/mix/on`,0]));
  emit({...emptyMixer,reset:true,connected:true,startup_muting:true,values});
  expect(container.textContent).toContain('Startup: muting all inputs and returns');
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Unmute all input channels and returns"]')!.disabled).toBe(true);
  emit({...emptyMixer,connected:true,startup_muting:false,values});
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Unmute all input channels and returns"]')!.disabled).toBe(false);
});

it('identifies the physical preamp in a single unconfirmed-change warning', () => {
  emit({ ...emptyMixer, failed: { '/headamp/07/gain': 'No matching readback from mixer' }, reset: true });
  expect(container.querySelector('.xr-readback-warning')?.textContent).toContain('1 change has no matching mixer readback: Input 7 Preamp gain');
});
it('keeps the embedded desk expanded inside its pane without locking the page', () => {
  act(() => root.render(<Xr18MixerPanel embeddedExpanded headerControls={<button>Workspace</button>} />));
  expect(container.querySelector('.xr-dashboard.is-focused.is-embedded-expanded')).not.toBeNull();
  expect(container.querySelector('[aria-label="Expand desk"]')).toBeNull();
  expect(container.querySelector('[aria-label="Exit expanded desk"]')).toBeNull();
  expect(container.querySelector('.xr-header-actions')?.textContent).toContain('Workspace');
  expect(document.body.style.overflow).toBe('');
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(container.querySelector('.xr-dashboard.is-focused')).not.toBeNull();
});

it('uses one all-channel toggle and follows physical desk mute readbacks',()=>{
  const values=Object.fromEntries(Array.from({length:16},(_,i)=>[`/ch/${String(i+1).padStart(2,'0')}/mix/on`,0]));
  emit({...emptyMixer,reset:true,connected:true,values});
  const group=container.querySelector('[aria-label="Mixer mute controls"]')!;
  expect(group.querySelectorAll('[aria-label="Unmute all input channels and returns"]')).toHaveLength(1);
  expect(group.querySelector('[aria-label="Unmute all input channels and returns"]')!.getAttribute('aria-pressed')).toBe('true');
  expect(group.textContent).toContain('Unmute all');
  emit({...emptyMixer,reset:false,connected:true,values:{'/ch/01/mix/on':1}});
  expect(group.querySelector('[aria-label="Mute all input channels and returns"]')!.getAttribute('aria-pressed')).toBe('false');
  expect(group.textContent).toContain('Mute all');
  expect(vi.mocked(mixerRequest).mock.calls.every(([,method])=>method!=='POST')).toBe(true);
});

it('mutes only the desk contribution through the dedicated endpoint and shows readback confirmation',async()=>{
  deskControl={muted:false,confirmed:false,ready:true,reason:null};
  // Refresh the shared scene/control metadata without opening another poller.
  act(()=>root.unmount());root=createRoot(container);
  await act(async()=>root.render(<Xr18MixerPanel/>));
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/on':1,'/rtn/aux/mix/on':1}});
  const toggle=()=>container.querySelector<HTMLButtonElement>('[aria-label="Mute desk to livestream"], [aria-label="Unmute desk to livestream"]')!;
  expect(toggle().disabled).toBe(false);
  await act(async()=>toggle().click());
  expect(mixerRequest).toHaveBeenCalledWith('/desk-stream-mute','PATCH',{muted:true});
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  expect(toggle().textContent).toContain('muted');
  expect(vi.mocked(mixerRequest).mock.calls.some(([path])=>path==='/commands')).toBe(false);
  await act(async()=>toggle().click());
  expect(mixerRequest).toHaveBeenCalledWith('/desk-stream-mute','PATCH',{muted:false});
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
});

it('disables desk-only stream mute when metadata is unavailable or the desk disconnects',async()=>{
  emit({...emptyMixer,reset:true,connected:true,values:{'/ch/01/mix/on':1}});
  const toggle=()=>container.querySelector<HTMLButtonElement>('[aria-label="Mute desk to livestream"]')!;
  expect(toggle().disabled).toBe(true);
  act(()=>root.unmount());root=createRoot(container);
  deskControl={muted:false,confirmed:false,ready:true,reason:null};
  await act(async()=>root.render(<Xr18MixerPanel/>));
  emit({...emptyMixer,reset:true,connected:true,values:{}});
  expect(toggle().disabled).toBe(false);
  emit({...emptyMixer,reset:false,connected:false,values:{}});
  expect(toggle().disabled).toBe(true);
});


const linkedBalance = {offset_db:-6,independent:[],bus:5,channels:['/ch/01'],enabled:true};
function emitBalanced(independent: string[] = []) {
  emit({...emptyMixer,reset:true,connected:true,level_balance:{...linkedBalance,independent},values:{
    '/ch/01/mix/fader':.7,'/ch/01/mix/05/level':.55,'/ch/01/mix/on':1,
    '/lr/mix/fader':.6,'/lr/mix/on':1,'/bus/5/mix/fader':.8,'/bus/5/mix/on':1,
  }});
}
it('switches channel and main faders between room and livestream without sending commands',()=>{
  emitBalanced();
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-valuenow')).toBe('70');
  expect(container.querySelector('[aria-label="Main LR fader"]')?.getAttribute('aria-valuenow')).toBe('60');
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Livestream output"]')!.click());
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-valuenow')).toBe('55');
  expect(container.querySelector('[aria-label="Livestream fader"]')?.getAttribute('aria-valuenow')).toBe('80');
  expect(vi.mocked(mixerRequest).mock.calls.some(([,method])=>method==='POST'||method==='PATCH')).toBe(false);
});
it('uses the former solo space for per-channel and master resync',async()=>{
  emitBalanced(['/ch/01','/lr']);
  expect(container.querySelector('.xr-solo')).toBeNull();
  const button=container.querySelector<HTMLButtonElement>('[aria-label="Resync Ch 1"]')!;
  expect(button.textContent).toContain('Resync');
  await act(async()=>button.click());
  expect(mixerRequest).toHaveBeenCalledWith('/level-balance','PATCH',{resync:'/ch/01'});
  emitBalanced(['/lr']);
  await act(async()=>container.querySelector<HTMLButtonElement>('[aria-label="Resync master"]')!.click());
  expect(mixerRequest).toHaveBeenCalledWith('/level-balance','PATCH',{resync:'/lr'});
});
it('zeros the global offset without resyncing independent channels',async()=>{
  emitBalanced(['/ch/01']);
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Livestream offset"]')!.click());
  expect(container.querySelector<HTMLInputElement>('[aria-label="Livestream offset in dB"]')?.value).toBe('-6');
  await act(async()=>Array.from(container.querySelectorAll('button')).find(b=>b.textContent==='Zero offset')!.click());
  expect(mixerRequest).toHaveBeenCalledWith('/level-balance','PATCH',{offset_db:0});
});
it('marks normal channel and stream-master level gestures for server-side linking',async()=>{
  emitBalanced();
  act(()=>container.querySelector('[aria-label="Ch 1 fader"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true})));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,60)));
  expect(mixerRequest).toHaveBeenCalledWith('/commands','POST',expect.objectContaining({commands:expect.arrayContaining([expect.objectContaining({path:'/ch/01/mix/fader',balance:true})])}));
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Livestream output"]')!.click());
  act(()=>container.querySelector('[aria-label="Livestream fader"]')!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,60)));
  expect(mixerRequest).toHaveBeenCalledWith('/commands','POST',expect.objectContaining({commands:expect.arrayContaining([expect.objectContaining({path:'/bus/5/mix/fader',balance:true})])}));
});
it('shows intended stream faders while desk-to-stream mute holds hardware sends silent',()=>{
  emitBalanced();
  emit({...emptyMixer,reset:false,connected:true,level_balance:linkedBalance,desk_stream_muted:true,
    desk_stream_targets:{'/ch/01/mix/05/level':.65},values:{'/ch/01/mix/05/level':0}});
  act(()=>container.querySelector<HTMLButtonElement>('[aria-label="Livestream output"]')!.click());
  expect(container.querySelector('[aria-label="Ch 1 fader"]')?.getAttribute('aria-valuenow')).toBe('65');
  expect(vi.mocked(mixerRequest).mock.calls.some(([,method])=>method==='POST'||method==='PATCH')).toBe(false);
});

it('provides a faders-only surface and restores menus and scrolling on Escape', () => {
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Show faders only"]')!.click());
  expect(container.querySelector('.xr-dashboard')?.classList.contains('is-faders-only')).toBe(true);
  expect(document.body.style.overflow).toBe('hidden');
  expect(container.querySelector('[aria-label="Show mixer menus"]')).not.toBeNull();
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'})));
  expect(container.querySelector('.xr-dashboard')?.classList.contains('is-faders-only')).toBe(false);
  expect(document.body.style.overflow).toBe('');
});
