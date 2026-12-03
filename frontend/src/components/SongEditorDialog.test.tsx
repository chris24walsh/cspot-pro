// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import { getRhythmPresets, updateSong, type Song } from "../api";
import { createEmptyChordChart, parseChordChart, serializeChordChart } from "../chordSheet";
import { SongEditorDialog } from "./SongEditorDialog";

vi.mock("../api", () => ({ createSong: vi.fn(), updateSong: vi.fn(), getRhythmPresets: vi.fn(async () => []), createRhythmPreset: vi.fn() }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => vi.mocked(getRhythmPresets).mockResolvedValue([]));

it("selects library and custom categories while preserving existing tags on save", async () => {
  const song = { id: "categories", title: "Categories", lyrics: null, chords: null, theme_tags: "Grace, Christmas" } as Song;
  const librarySong = { ...song, id: "other", theme_tags: "grace, Hope" };
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div");
  const root = createRoot(container);
  const checkbox = (name: string) => Array.from(container.querySelectorAll<HTMLLabelElement>(".song-category-field .checkbox-pill"))
    .find((label) => label.textContent === name)!.querySelector<HTMLInputElement>("input")!;
  try {
    await act(async () => root.render(<SongEditorDialog song={song} songs={[librarySong]} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Details")!.click());
    expect(checkbox("Grace").checked).toBe(true);
    expect(checkbox("Christmas").checked).toBe(true);
    expect(checkbox("Hope").checked).toBe(false);
    expect(container.querySelectorAll(".song-category-field .checkbox-pill")).toHaveLength(10);
    act(() => { checkbox("Christmas").click(); checkbox("Hope").click(); });
    const input = container.querySelector<HTMLInputElement>('[aria-label="New tag"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Mercy, grace");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Add")!.click());
    expect(checkbox("Mercy").checked).toBe(true);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(vi.mocked(updateSong).mock.calls[0][1].theme_tags).toBe("Grace, hope, Mercy");
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});

it("consolidates legacy tag labels without changing import provenance", async () => {
  const marker = "source:songs-of-fellowship-1 batch:sof1-20260704";
  const song = { id: "legacy-tags", title: "Tags", lyrics: null, chords: null, theme_tags: `${marker}, advent, kids, KIDS` } as Song;
  const otherSong = { ...song, id: "other", theme_tags: "source:songs-of-fellowship-1 theme:christmas" };
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div");
  const root = createRoot(container);
  const label = (name: string) => Array.from(container.querySelectorAll<HTMLLabelElement>(".song-category-field .checkbox-pill"))
    .find((entry) => entry.textContent === name)!;
  try {
    await act(async () => root.render(<SongEditorDialog song={song} songs={[song, otherSong]} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Details")!.click());
    expect(container.querySelector('[aria-label="Tags"]')).not.toBeNull();
    expect(label("SoF 1").querySelector("input")!.checked).toBe(true);
    expect(label("SoF 1").querySelector("input")!.disabled).toBe(true);
    expect(label("Carol").querySelector("input")!.checked).toBe(true);
    expect(label("Christmas").querySelector("input")!.checked).toBe(false);
    expect(Array.from(container.querySelectorAll(".song-category-field .checkbox-pill")).filter((entry) => entry.textContent === "Kids")).toHaveLength(1);
    act(() => label("Christmas").querySelector("input")!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(vi.mocked(updateSong).mock.calls[0][1].theme_tags).toBe(`${marker}, advent, kids, KIDS, christmas`);
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});

it("does not allow category changes in read-only mode", async () => {
  const song = { id: "readonly", title: "Read only", lyrics: null, chords: null, theme_tags: "custom" } as Song;
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit={false} onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Details")!.click());
    expect(Array.from(container.querySelectorAll<HTMLInputElement>(".song-category-field input")).every((input) => input.disabled)).toBe(true);
    expect(Array.from(container.querySelectorAll<HTMLButtonElement>(".song-category-field button")).every((button) => button.disabled)).toBe(true);
  } finally {
    act(() => root.unmount());
  }
});

it("lets the user toggle off transposition and save a corrected key with the same chords", async () => {
  const chart = {
    ...createEmptyChordChart(), absoluteKey: "C",
    annotations: [{ id: "one", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "D" }],
  };
  const song = { id: "song", title: "Test song", lyrics: "[V1]\nTest lyrics", sequence: "V1", chords: serializeChordChart(chart) } as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Chords")!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Chord tools"]')!.click());
    const toggle = document.querySelector<HTMLButtonElement>('[aria-label="Transpose chords when changing key"]')!;
    expect(toggle.closest(".song-chord-menu-key")).not.toBeNull();
    expect(document.querySelector('[aria-label="Chord tools options"]')).not.toBeNull();
    expect(toggle.closest(".musician-tools")).toBeNull();
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    act(() => toggle.click());
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    const key = document.querySelector<HTMLSelectElement>(".musician-key-field select")!;
    act(() => { key.value = "D"; key.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).toHaveBeenCalledOnce();
    const saved = parseChordChart(vi.mocked(updateSong).mock.calls[0][1].chords ?? null).document;
    expect(saved.absoluteKey).toBe("D");
    expect(saved.annotations).toEqual(chart.annotations);
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});

it("saves meter, a customized preset and a chorus variation, then reloads them", async () => {
  const song = { id: "rhythm-song", title: "Rhythm song", lyrics: "[V1]\nTest lyrics", sequence: "V1", chords: null } as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div");
  const root = createRoot(container);
  const select = (label: string, value: string) => act(() => {
    const element = container.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!;
    element.value = value;
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Chords")!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Song rhythm"]')!.click());
    select("Song meter", "4/4");
    select("Common strumming pattern", "four-common");
    act(() => container.querySelector<HTMLButtonElement>('[aria-label^="Strum 2,"]')!.click());
    select("Strumming section", "Chorus");
    select("Common strumming pattern", "four-alternating");
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.disabled).toBe(true);
    const payload = vi.mocked(updateSong).mock.calls[0][1];
    expect(payload.rhythm).toEqual({ numerator: 4, denominator: 4, notes: "", bpm: 90, visual_beats: null, markers: [], arrangements: [], patterns: [
      { name: "Down, down-up, up-down-up", bars: 1, section: "Default", subdivision: 2, strokes: ["D", "D", "D", "U", "-", "U", "D", "U"] },
      { name: "Straight down-up", bars: 1, section: "Chorus", subdivision: 2, strokes: ["D", "U", "D", "U", "D", "U", "D", "U"] },
    ] });
    const saved = { ...song, ...payload };
    await act(async () => root.render(<SongEditorDialog song={saved} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Chords")!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Song rhythm"]')!.click());
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Song meter"]')!.value).toBe("4/4");
    select("Strumming section", "Chorus");
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Common strumming pattern"]')!.value).toBe("four-alternating");
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});

it("places and drags bar boundaries in the lyric grid without opening a chord editor", async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "C", annotations: [{ id: "one", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "C" }] };
  const song = { id: "bar-song", title: "Bar song", lyrics: "[V1]\nTest lyrics", sequence: "V1", chords: serializeChordChart(chart) } as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div"); const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Chords")!.click());
    const toggle = container.querySelector<HTMLButtonElement>('[aria-label="Switch between chord and bar editing"]')!;
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    const slotCount = container.querySelectorAll(".musician-slot").length;
    act(() => toggle.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Add bar at line 2, position 3"]')!.click());
    expect(container.querySelector(".musician-slot-editor")).toBeNull();
    expect(container.querySelectorAll(".musician-slot.has-bar")).toHaveLength(1);
    const start = new Event("dragstart", { bubbles: true });
    Object.defineProperty(start, "dataTransfer", { value: { setData: vi.fn() } });
    act(() => container.querySelector<HTMLButtonElement>(".musician-slot.has-bar")!.dispatchEvent(start));
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Add bar at line 2, position 8"]')!.dispatchEvent(new Event("drop", { bubbles: true })));
    expect(container.querySelector('[aria-label="Settings for bar at line 2, position 8"]')).not.toBeNull();
    expect(container.querySelectorAll(".musician-slot.has-bar")).toHaveLength(1);
    act(() => toggle.click());
    expect(container.querySelectorAll(".musician-slot")).toHaveLength(slotCount);
    act(() => container.querySelector<HTMLButtonElement>(".musician-slot.has-chord")!.click());
    expect(container.querySelector<HTMLInputElement>(".musician-slot-editor input")!.value).toBe("C");
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(vi.mocked(updateSong).mock.calls[0][1].rhythm?.markers).toEqual([expect.objectContaining({ section: "V1", lineIndex: 0, anchorIndex: 8 })]);
    expect(vi.mocked(updateSong).mock.calls[0][1].rhythm?.arrangements).toEqual([{ section: "V1", chart: "C | C" }]);
    expect(parseChordChart(vi.mocked(updateSong).mock.calls[0][1].chords ?? null).document.annotations).toEqual(chart.annotations);
    const saved = { ...song, ...vi.mocked(updateSong).mock.calls[0][1] };
    await act(async () => root.render(<SongEditorDialog song={saved} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Chords")!.click());
    expect(container.querySelectorAll(".musician-slot.has-bar")).toHaveLength(1);
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.disabled).toBe(true);

  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it("right-clicks to delete bars in bar mode and chords in chord mode", async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "C", annotations: [{ id: "one", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "C" }] };
  const song = {
    id: "context-delete-song",
    title: "Context delete",
    lyrics: "[V1]\nTest lyrics",
    sequence: "V1",
    chords: serializeChordChart(chart),
    rhythm: { numerator: 4, denominator: 4, patterns: [], notes: "", markers: [{ id: "bar", section: "V1", lineIndex: 0, anchorIndex: 3 }] },
  } as unknown as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div"); const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Chords")!.click());
    const toggle = container.querySelector<HTMLButtonElement>('[aria-label="Switch between chord and bar editing"]')!;
    act(() => toggle.click());
    const slot = container.querySelector<HTMLButtonElement>(".musician-slot.has-bar.has-chord")!;
    const deleteBar = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => expect(slot.dispatchEvent(deleteBar)).toBe(false));
    expect(container.querySelectorAll(".musician-slot.has-bar")).toHaveLength(0);
    expect(container.querySelectorAll(".musician-slot.has-chord")).toHaveLength(1);

    act(() => toggle.click());
    const deleteChord = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => expect(container.querySelector<HTMLButtonElement>(".musician-slot.has-chord")!.dispatchEvent(deleteChord)).toBe(false));
    expect(container.querySelectorAll(".musician-slot.has-chord")).toHaveLength(0);
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(vi.mocked(updateSong).mock.calls[0][1].rhythm?.markers).toEqual([]);
    expect(parseChordChart(vi.mocked(updateSong).mock.calls[0][1].chords ?? null).document.annotations).toEqual([]);
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it.each([false, true])("shows and deletes saved chords and bars beyond the lyric line (timed: %s)", async (timed) => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "G", annotations: [
    { id: "keep", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "C" },
    { id: "stray", section: "V1", lineIndex: 0, anchorIndex: 33, chord: "Em" },
  ] };
  const song = {
    id: "overflow-song",
    title: "Overflow",
    lyrics: "[V1]\nLet all the Earth rejoice",
    sequence: "V1",
    chords: serializeChordChart(chart),
    rhythm: timed ? { numerator: 4, denominator: 4, patterns: [], notes: "", markers: [
      { id: "bar", section: "V1", lineIndex: 0, anchorIndex: 35 },
    ] } : null,
  } as unknown as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div"); const root = createRoot(container);
  const openChords = () => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Chords")!.click();
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(openChords);
    const stray = Array.from(container.querySelectorAll<HTMLButtonElement>(".musician-slot.has-chord")).find(button => button.textContent === "Em")!;
    expect(stray).toBeDefined();
    expect(stray.closest(".musician-line-grid")?.classList.contains("is-continuation")).toBe(true);
    act(() => stray.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
    expect(container.querySelectorAll(".musician-slot.has-chord")).toHaveLength(1);
    if (timed) {
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="Switch between chord and bar editing"]')!.click());
      const bar = container.querySelector<HTMLButtonElement>('[aria-label="Settings for bar at line 2, position 35"]')!;
      expect(bar).not.toBeNull();
      act(() => bar.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
      expect(container.querySelector(".musician-slot.has-bar")).toBeNull();
    }
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    const payload = vi.mocked(updateSong).mock.calls[0][1];
    expect(parseChordChart(payload.chords ?? null).document.annotations).toEqual([chart.annotations[0]]);
    if (timed) expect(payload.rhythm?.markers).toEqual([]);
    await act(async () => root.render(<SongEditorDialog song={{ ...song, ...payload }} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(openChords);
    expect(container.querySelectorAll(".musician-slot.has-chord")).toHaveLength(1);
    expect(container.querySelector(".musician-slot.has-chord")?.textContent).toBe("C");
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it("adds missing bars at chords and moves a paired chord/bar together", async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "C", annotations: [{ id: "one", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "C" }, { id: "two", section: "V1", lineIndex: 0, anchorIndex: 8, chord: "G" }] };
  const song = { id: "paired", title: "Paired", lyrics: "[V1]\nTest lyrics", sequence: "V1", chords: serializeChordChart(chart), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: "", markers: [{ id: "existing", section: "V1", lineIndex: 0, anchorIndex: 3 }] } } as unknown as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div"), root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Chords")!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Chord tools"]')!.click());
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Add bars at all chords"]')!.click());
    expect(container.querySelectorAll('.musician-slot.has-bar')).toHaveLength(2);
    const toggle = container.querySelector<HTMLButtonElement>('[aria-label="Switch between chord and bar editing"]')!;
    act(() => toggle.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    expect(toggle.textContent).toBe('Both');
    const start = new Event('dragstart', { bubbles: true });
    Object.defineProperty(start, 'dataTransfer', { value: { setData: vi.fn() } });
    act(() => container.querySelector<HTMLButtonElement>('.musician-slot.has-chord.has-bar')!.dispatchEvent(start));
    const over = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(over, 'dataTransfer', { value: { dropEffect: '' } });
    act(() => container.querySelectorAll<HTMLButtonElement>('.musician-slot')[5].dispatchEvent(over));
    expect(container.querySelector('.musician-slot.is-drop-target')).toBe(container.querySelectorAll('.musician-slot')[5]);
    expect(container.querySelector('.musician-char.is-drop-target')?.textContent).toBe('s');
    expect(container.querySelector<HTMLElement>('.musician-drop-column')?.style.gridColumn).toBe('6');
    act(() => container.querySelectorAll<HTMLButtonElement>('.musician-slot')[5].dispatchEvent(new Event('drop', { bubbles: true })));
    expect(container.querySelector('.musician-drop-column')).toBeNull();
    expect(container.querySelector('.is-drop-target')).toBeNull();
    act(() => toggle.click());
    expect(toggle.textContent).toBe('Chords');
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      await new Promise(resolve => setTimeout(resolve, 550));
    });
    act(() => { toggle.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); toggle.click(); });
    expect(toggle.textContent).toBe('Both');
    act(() => toggle.click());
    expect(toggle.textContent).toBe('Chords');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    const payload = vi.mocked(updateSong).mock.calls[0][1];
    expect(payload.rhythm?.markers).toHaveLength(2);
    expect(payload.rhythm?.markers).toContainEqual(expect.objectContaining({ id: 'existing', anchorIndex: 5 }));
    expect(parseChordChart(payload.chords ?? null).document.annotations).toContainEqual(expect.objectContaining({ id: 'one', anchorIndex: 5 }));
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it("saves a chord playback count separately from its lyric position", async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "C", annotations: [
    { id: "c", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "C" },
    { id: "g", section: "V1", lineIndex: 0, anchorIndex: 8, chord: "G" },
  ] };
  const song = { id: "song", title: "Timing", lyrics: "[V1]\nSing a song", sequence: "V1", chords: serializeChordChart(chart), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: "", markers: [{ id: "bar", section: "V1", lineIndex: 0, anchorIndex: 3 }] } } as unknown as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div"); const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Chords")!.click());
    // First-time entry stays compact, even at an interior position.
    act(() => container.querySelectorAll<HTMLButtonElement>(".musician-slot")[6].click());
    expect(container.querySelector('[aria-label="Chord playback beat"]')).toBeNull();
    expect(container.textContent).not.toContain("Loop bar");
    expect(container.querySelector(".musician-slot-editor")?.textContent).not.toContain("Done");
    act(() => container.querySelector<HTMLInputElement>(".musician-slot-editor input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    // Editing an existing chord at the explicit bar start also stays compact.
    act(() => Array.from(container.querySelectorAll<HTMLButtonElement>(".musician-slot.has-chord")).find(button => button.textContent === "C")!.click());
    expect(container.querySelector('[aria-label="Chord playback beat"]')).toBeNull();
    expect(container.textContent).not.toContain("Loop bar");
    act(() => container.querySelector<HTMLInputElement>(".musician-slot-editor input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    act(() => Array.from(container.querySelectorAll<HTMLButtonElement>(".musician-slot.has-chord")).find(button => button.textContent === "G")!.click());
    const alternative = container.querySelector<HTMLInputElement>('[aria-label="Alternative chord with voices"]')!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(alternative, "F"); alternative.dispatchEvent(new Event("input", { bubbles: true })); });
    const beat = container.querySelector<HTMLSelectElement>('[aria-label="Chord playback beat"]')!;
    act(() => { beat.value = "3.5"; beat.dispatchEvent(new Event("change", { bubbles: true })); });
    act(() => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Done")!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    const payload = vi.mocked(updateSong).mock.calls[vi.mocked(updateSong).mock.calls.length - 1][1];
    expect(parseChordChart(payload.chords ?? null).document.annotations[1]).toMatchObject({ anchorIndex: 8, chord: "G", voiceChord: "F", beat: 3.5 });
    expect(payload.rhythm?.arrangements?.[0].chart).toBe("C@1 G@3.5");
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it('edits a run-on chorus chord on beat 3 of the preceding bar', async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: 'G', annotations: [
    { id: 'g', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'G' },
    { id: 'd', section: 'C', lineIndex: 0, anchorIndex: 8, chord: 'D' },
    { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 14, chord: 'C' },
  ] };
  const song = { id: 'song', title: 'Run-on timing', lyrics: '[V1]\nReign in me again\n[C]\nLord reign in me', sequence: 'V1 C', chords: serializeChordChart(chart), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', markers: [
    { id: 'g', section: 'V1', lineIndex: 0, anchorIndex: 3 },
    { id: 'c', section: 'C', lineIndex: 0, anchorIndex: 14 },
  ] } } as unknown as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement('div'); const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Chords')!.click());
    act(() => Array.from(container.querySelectorAll<HTMLButtonElement>('.musician-slot.has-chord')).find(button => button.textContent === 'D')!.click());
    const beat = container.querySelector<HTMLSelectElement>('[aria-label="Chord playback beat"]')!;
    expect(beat).not.toBeNull();
    act(() => { beat.value = '3'; beat.dispatchEvent(new Event('change', { bubbles: true })); });
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Done')!.click());
    expect(container.textContent).not.toContain('The first chord starts on beat 1');
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).toHaveBeenCalledOnce();
    const payload = vi.mocked(updateSong).mock.calls[0][1];
    expect(parseChordChart(payload.chords ?? null).document.annotations.find(chord => chord.id === 'd')).toMatchObject({ chord: 'D', beat: 3 });
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it('edits an existing bar meter and pattern, saves its scope, and preserves the change when dragged', async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: 'C', annotations: [{ id: 'c', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' }] };
  const song = { id: 'song', title: 'Mixed meter', lyrics: '[V1]\nSing a song', sequence: 'V1', chords: serializeChordChart(chart), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', markers: [{ id: 'bar', section: 'V1', lineIndex: 0, anchorIndex: 3 }] } } as unknown as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement('div'); const root = createRoot(container);
  function select(label: string, value: string) { const input = container.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!; act(() => { input.value = value; input.dispatchEvent(new Event('change', { bubbles: true })); }); }
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Chords')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Switch between chord and bar editing"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Settings for bar at line 2, position 3"]')!.click());
    expect(container.querySelector<HTMLSelectElement>('[aria-label="Bar change duration"]')!.value).toBe('bar');
    select('Bar beats', '2'); select('Bar strumming pattern', 'two-march'); select('Bar change duration', 'continue');
    act(() => Array.from(container.querySelectorAll('.bar-rhythm-dialog button')).find(button => button.textContent === 'Apply')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.querySelector('.bar-rhythm-dialog')).toBeNull();
    const drag = new Event('dragstart', { bubbles: true }); Object.defineProperty(drag, 'dataTransfer', { value: { setData: vi.fn() } });
    act(() => container.querySelector<HTMLButtonElement>('.musician-slot.has-bar')!.dispatchEvent(drag));
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Add bar at line 2, position 8"]')!.dispatchEvent(new Event('drop', { bubbles: true })));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(vi.mocked(updateSong).mock.calls[0][1].rhythm?.markers?.[0]).toMatchObject({ anchorIndex: 8, rhythm: { numerator: 2, denominator: 4, scope: 'continue', pattern: { subdivision: 2, strokes: ['D', 'U', 'D', 'U'] } } });
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it('saves bar changes directly, retains edits after a save failure, and disables duplicate saves', async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: 'C', annotations: [{ id: 'c', section: 'V1', lineIndex: 0, anchorIndex: 3, chord: 'C' }] };
  const song = { id: 'song', title: 'Save bar', lyrics: '[V1]\nSing a song', sequence: 'V1', chords: serializeChordChart(chart), rhythm: { numerator: 4, denominator: 4, patterns: [], notes: '', markers: [{ id: 'bar', section: 'V1', lineIndex: 0, anchorIndex: 3 }] } } as unknown as Song;
  const onSaved = vi.fn();
  vi.mocked(updateSong).mockRejectedValueOnce(new Error('Save failed; try again.'));
  const container = document.createElement('div'); const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={onSaved} />));
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Chords')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Switch between chord and bar editing"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Settings for bar at line 2, position 3"]')!.click());
    const beats = container.querySelector<HTMLSelectElement>('[aria-label="Bar beats"]')!;
    act(() => { beats.value = '2'; beats.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save bar changes"]')!.click());
    expect(container.querySelector('.bar-rhythm-dialog [role="alert"]')?.textContent).toBe('Save failed; try again.');
    expect(beats.value).toBe('2');
    expect(onSaved).not.toHaveBeenCalled();
    let complete!: () => void;
    vi.mocked(updateSong).mockImplementationOnce((_id, payload) => new Promise(resolve => { complete = () => resolve({ ...song, ...payload }); }));
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save bar changes"]')!.click());
    expect(container.querySelector<HTMLFieldSetElement>('.bar-rhythm-fields')!.disabled).toBe(true);
    expect(container.querySelector('.bar-rhythm-dialog')?.textContent).toContain('Saving…');
    await act(async () => complete());
    expect(container.querySelector('.bar-rhythm-dialog')).toBeNull();
    expect(onSaved).toHaveBeenCalledOnce();
    expect(vi.mocked(updateSong).mock.calls[1][1].rhythm?.markers?.[0].rhythm).toMatchObject({ numerator: 2, denominator: 4, scope: 'bar' });
    expect(container.querySelector('.song-editor-save-status')?.textContent).toBe('Saved');
  } finally { act(() => root.unmount()); vi.resetAllMocks(); }
});

it("exposes hidden positions, blocks saving and removes them from saved musical timing", async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "C", annotations: [
    { id: "good", section: "V1", lineIndex: 0, anchorIndex: 3, chord: "C" },
    { id: "stale", section: "V1", lineIndex: 0, anchorIndex: 36, chord: "Em" },
    { id: "missing", section: "C", lineIndex: 0, anchorIndex: 3, chord: "G" },
  ] };
  const song: Song = { alternate_title: null, author: null, ccli_number: null, book_reference: null,
    license: null, youtube_id: null, external_link: null, worship_role: null, energy: null,
    tempo: null, theme_tags: null, lyrics_status: "ready", id: "hidden", title: "Hidden anchors", lyrics: "[V1]\nShort line", sequence: "V1", chords: serializeChordChart(chart), rhythm: {
    numerator: 4, denominator: 4, patterns: [], notes: "", markers: [
      { id: "good-bar", section: "V1", lineIndex: 0, anchorIndex: 3 },
      { id: "bad-bar", section: "V1", lineIndex: 0, anchorIndex: 36 },
    ],
  } };
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    expect(container.textContent).toContain("Hidden chord or bar positions need attention");
    // Make a normal edit so Save is enabled even for an already-invalid saved song.
    act(() => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "Chords")!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Remove hidden chord missing"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).not.toHaveBeenCalled();
    expect(container.textContent).toContain("before saving");
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Remove hidden chord stale"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Remove hidden bar bad-bar"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).toHaveBeenCalledOnce();
    const payload = vi.mocked(updateSong).mock.calls[0][1];
    expect(parseChordChart(payload.chords ?? null).document.annotations).toEqual([chart.annotations[0]]);
    expect(payload.rhythm?.markers).toHaveLength(1);
    expect(payload.rhythm?.arrangements).toEqual([{ section: "V1", chart: "C" }]);
    expect(container.textContent).not.toContain("Hidden chord or bar positions need attention");
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});


it("flags positions immediately when a lyric edit shortens their source line", async () => {
  const chart = { ...createEmptyChordChart(), absoluteKey: "C", annotations: [
    { id: "later", section: "V1", lineIndex: 0, anchorIndex: 25, chord: "C" },
  ] };
  const song = { id: "shorten", title: "Shorten lyrics", lyrics: "[V1]\nA long enough lyric line", sequence: "V1", chords: serializeChordChart(chart) } as Song;
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    expect(container.textContent).not.toContain("Hidden chord or bar positions need attention");
    const input = container.querySelector<HTMLTextAreaElement>('#song-dialog-lyrics')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    act(() => { setValue.call(input, "[V1]\nShort"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(container.querySelector('[aria-label="Remove hidden chord later"]')).not.toBeNull();
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).not.toHaveBeenCalled();
    // Restoring the lyrics resolves the issue without discarding the saved chord.
    act(() => { setValue.call(input, song.lyrics); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(container.querySelector('[aria-label="Remove hidden chord later"]')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});

it("saves compact section repeats and rejects invalid repeat counts", async () => {
  const song = { id: "repeat", title: "Repeat chorus", lyrics: "[V1]\nFirst\n[C]\nSing chorus\n[V2]\nSecond", sequence: "V1 C V2", chords: null } as Song;
  vi.mocked(updateSong).mockImplementation(async (_id, payload) => ({ ...song, ...payload }));
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<SongEditorDialog song={song} canEdit onClose={() => {}} onSaved={() => {}} />));
    const input = container.querySelector<HTMLInputElement>('#song-dialog-sequence')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { setValue.call(input, "V1 Cx0 V2"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).not.toHaveBeenCalled();
    expect(container.textContent).toContain("whole numbers from 1 to 99");
    act(() => { setValue.call(input, "V1 C x2 V2 Cx3"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Save song"]')!.click());
    expect(updateSong).toHaveBeenCalledOnce();
    expect(vi.mocked(updateSong).mock.calls[0][1].sequence).toBe("V1 Cx2 V2 Cx3");
    expect(vi.mocked(updateSong).mock.calls[0][1].lyrics).toBe("[V1]\nFirst\n\n[C]\nSing chorus\n\n[V2]\nSecond");
  } finally {
    act(() => root.unmount());
    vi.resetAllMocks();
  }
});
