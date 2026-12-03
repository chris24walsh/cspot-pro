// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Midi } from "@tonejs/midi";
import { expect, it, vi } from "vitest";
import { SongEditorDialog } from "./SongEditorDialog";
import { updateSong, type Song } from "../api";
import { createEmptyChordChart, serializeChordChart } from "../chordSheet";

vi.mock("../api", async original => ({ ...await original<typeof import("../api")>(), updateSong: vi.fn(), getRhythmPresets: vi.fn(async () => []) }));
vi.mock("tone", () => ({ getTransport: () => ({ stop: vi.fn(), clear: vi.fn() }) }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("stages uploaded MIDI and saves it, its source key and part names through the normal song Save", async () => {
  const midi = new Midi(); midi.addTrack().addNote({ midi: 60, time: 0, duration: 1 });
  const bytes = Uint8Array.from(midi.toArray()).buffer;
  const song = { id: "carol", title: "Carol", lyrics: "[V1]\nSing", chords: serializeChordChart({ ...createEmptyChordChart(), absoluteKey: "D" }) } as Song;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ id: "staged-source", pages: 0, status: "ready", warnings: [] }));
  vi.stubGlobal("fetch", fetcher);
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div"); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    await act(async () => { await import("./SongHarmony"); Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Harmony")!.click(); });
    await vi.waitFor(async () => { await act(async () => {}); expect(container.querySelector('input[type="file"]')).not.toBeNull(); });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([bytes], "carol.mid");
    Object.defineProperty(file, "arrayBuffer", { value: async () => bytes });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    expect(container.querySelector<HTMLInputElement>('[aria-label="Uploaded score key"]')?.value).toBe("D");
    const name = container.querySelector<HTMLInputElement>('[aria-label="Part 1 name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Tenor");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // Switching tabs must keep the private upload alive until Save can copy it.
    await act(async () => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Lyrics")!.click());
    expect(fetcher.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).toHaveBeenCalledWith("carol", expect.objectContaining({
      harmony_arrangement: expect.objectContaining({ source_job_id: "staged-source", source_key: "D", parts: [expect.objectContaining({ name: "Tenor" })] }),
    }));
    // Setting saving=true must not unmount the source controls before the request.
    expect(fetcher.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false);
  } finally { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); }
  expect(fetcher.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(true);
});
