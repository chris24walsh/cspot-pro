// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Midi } from "@tonejs/midi";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HarmonyImportControls, HarmonySourceReview } from "./HarmonyImportControls";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const cleanups: (() => void)[] = [];
const ready = { id: "private-job", status: "ready", stage: "Ready to review", pages: 2, warnings: [], error: null } as const;
function midiResponse() {
  const midi = new Midi();
  midi.addTrack().addNote({ midi: 72, time: 0, duration: 1 });
  return new Response(Uint8Array.from(midi.toArray()).buffer);
}
function mount(onLoaded = vi.fn()) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<HarmonyImportControls onStart={vi.fn()} onLoaded={onLoaded} />));
  cleanups.push(() => { act(() => root.unmount()); container.remove(); });
  return { container, onLoaded };
}
async function upload(container: HTMLElement, name = "carol.pdf") {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["score"], name)] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup());
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

it("uploads a scan, polls progress and loads its playable MIDI for review", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ ...ready, status: "processing", stage: "Recognising notes and voices" }))
    .mockResolvedValueOnce(Response.json(ready)).mockResolvedValueOnce(midiResponse())
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  const { container, onLoaded } = mount();
  await upload(container);
  expect(container.querySelector('[role="status"]')?.textContent).toContain("Recognising notes");
  const body = fetcher.mock.calls[0][1].body as FormData;
  expect(body.get("split_voices")).toBe("true");
  expect((body.get("file") as File).name).toBe("carol.pdf");
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(onLoaded).toHaveBeenCalledOnce();
  expect(onLoaded.mock.calls[0][0].parts[0].notes[0].midi).toBe(72);
  expect(onLoaded.mock.calls[0][1].id).toBe("private-job");
  expect(container.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(false);
});

it("cancels the remote job and ignores its pending poll", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ ...ready, status: "processing" }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  const { container, onLoaded } = mount();
  await upload(container, "photo.jpg");
  const cancel = Array.from(container.querySelectorAll("button")).find(button => button.textContent?.includes("Cancel import"))!;
  await act(async () => cancel.click());
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(fetcher.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(true);
  expect(onLoaded).not.toHaveBeenCalled();
  expect(container.querySelector('[role="status"]')).toBeNull();
  expect(container.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(false);
});

it("shows a recognition error and allows another file to be chosen", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Another score is being recognised." }, { status: 409 })));
  const { container, onLoaded } = mount();
  await upload(container);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Another score");
  expect(onLoaded).not.toHaveBeenCalled();
  expect(container.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(false);
});

it("handles an expired import while polling", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ ...ready, status: "processing" }))
    .mockResolvedValueOnce(Response.json({ detail: "This score import has expired." }, { status: 404 }))
    .mockResolvedValue(new Response(null, { status: 204 })));
  const { container, onLoaded } = mount();
  await upload(container);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("expired");
  expect(onLoaded).not.toHaveBeenCalled();
});

it("lets the singer compare original pages and download editable notation", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const accept = vi.fn();
  act(() => root.render(<HarmonySourceReview recognition={{ ...ready, warnings: [] }} reviewing onAccept={accept} />));
  cleanups.push(() => act(() => root.unmount()));
  expect(container.querySelector("img")?.getAttribute("src")).toContain("/preview/1");
  const select = container.querySelector("select")!;
  await act(async () => { select.value = "2"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(container.querySelector("img")?.getAttribute("alt")).toBe("Original score page 2");
  expect(container.querySelector('a[href$="/files/musicxml"]')).not.toBeNull();
  await act(async () => container.querySelector("button")!.click());
  expect(accept).toHaveBeenCalledOnce();
});

it("shows repeat warnings from a MusicXML conversion", async () => {
  const response = midiResponse();
  response.headers.set("X-Harmony-Warnings", JSON.stringify(["Playback uses printed order; check the repeats."]));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  const { container, onLoaded } = mount();
  await upload(container, "carol.musicxml");
  expect(onLoaded).toHaveBeenCalledOnce();
  expect(container.querySelector('[role="status"]')?.textContent).toContain("printed order");
});
