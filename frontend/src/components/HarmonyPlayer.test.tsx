// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HarmonyPlayer } from "./HarmonyPlayer";
import type { HarmonyArrangement } from "../harmonyImport";

const audio = vi.hoisted(() => ({
  callbacks: [] as Array<(time: number) => void>,
  voices: [] as Array<{ volume: { value: number }; dispose: ReturnType<typeof vi.fn> }>,
  transport: { stop: vi.fn(), clear: vi.fn(), schedule: vi.fn(), start: vi.fn(), bpm: { value: 120 }, seconds: 0, loop: false, loopStart: 0, loopEnd: 2 },
  frequency: vi.fn((pitch: number) => ({ toFrequency: () => pitch })),
}));
vi.mock("tone", () => ({
  getTransport: () => audio.transport,
  start: vi.fn(async () => {}),
  Synth: class {},
  PolySynth: class {
    volume = { value: 0 };
    dispose = vi.fn(); triggerAttackRelease = vi.fn();
    constructor() { audio.voices.push(this); }
    toDestination() { return this; }
  },
  Frequency: audio.frequency,
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const score: HarmonyArrangement = { title: "Carol", source_key: "C", duration: 2, parts: [
  { name: "Soprano", notes: [{ midi: 60, time: 0, duration: 2, velocity: 0.8 }] },
  { name: "Bass", notes: [{ midi: 48, time: 0, duration: 2, velocity: 0.8 }] },
] };
const cleanups: (() => void)[] = [];
function mount(songKey = "D", songTranspose = 2) {
  const container = document.createElement("div"); document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<HarmonyPlayer arrangement={score} active songKey={songKey} songTranspose={songTranspose} />));
  const unmount = () => { act(() => root.unmount()); container.remove(); };
  cleanups.push(unmount);
  return { container, root, unmount };
}
async function choose(container: HTMLElement, label: string, value: string) {
  const select = container.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
  await act(async () => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function play(container: HTMLElement) {
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Play vocal parts"]')!.click());
}
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); audio.callbacks = []; audio.voices = [];
  audio.transport.schedule.mockImplementation(callback => { audio.callbacks.push(callback); return audio.callbacks.length; });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.useRealTimers(); });

it("plays uploaded notes in the sounding song key plus live transposition", async () => {
  const { container } = mount();
  await play(container);
  audio.callbacks[0](0);
  expect(audio.frequency).toHaveBeenCalledWith(64, "midi"); // source C → song D → live E
  expect(score.parts[0].notes[0].midi).toBe(60);
});

it("switches between solo, highlighted and complete mixes during playback", async () => {
  const { container } = mount();
  await play(container);
  await choose(container, "Vocal part", "1");
  expect(audio.voices[0].volume.value).toBeCloseTo(20 * Math.log10(0.25) - 12);
  expect(audio.voices[1].volume.value).toBe(-12);
  await choose(container, "Vocal playback mix", "solo");
  expect(audio.voices[0].volume.value).toBe(-Infinity);
  await choose(container, "Vocal playback mix", "highlight");
  expect(audio.voices[0].volume.value).toBeCloseTo(20 * Math.log10(0.25) - 12);
  await choose(container, "Vocal playback mix", "all");
  expect(audio.voices[0].volume.value).toBe(audio.voices[1].volume.value);
});

it("lets the singer turn off key following and add an octave offset", async () => {
  const { container } = mount();
  const follow = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  await act(async () => follow.click());
  const offset = container.querySelector<HTMLInputElement>('[aria-label="Vocal transpose offset"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(offset, "12");
    offset.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await play(container);
  audio.callbacks[0](0);
  expect(audio.frequency).toHaveBeenCalledWith(72, "midi");
});

it("stops old pitches when the selected song key changes", async () => {
  const { container, root } = mount();
  await play(container);
  await act(async () => root.render(<HarmonyPlayer arrangement={score} active songKey="F" songTranspose={0} />));
  expect(audio.voices.every(voice => voice.dispose.mock.calls.length > 0)).toBe(true);
  expect(container.querySelector('[aria-label="Play vocal parts"]')).not.toBeNull();
  await play(container);
  audio.callbacks[3](0);
  expect(audio.frequency).toHaveBeenCalledWith(65, "midi");
});

it("gives one player audio ownership without inactive players stopping its transport", async () => {
  const first = mount(), second = mount();
  await play(first.container);
  await play(second.container);
  expect(first.container.querySelector('[aria-label="Play vocal parts"]')).not.toBeNull();
  const count = audio.transport.stop.mock.calls.length;
  // Removing the inactive player's tree must leave the active playback alone.
  const cleanup = cleanups.shift()!; cleanup();
  expect(audio.transport.stop).toHaveBeenCalledTimes(count);
  expect(second.container.querySelector('[aria-label="Stop vocal parts"]')).not.toBeNull();
});
