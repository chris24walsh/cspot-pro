// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type BroadcastRecording, trimBroadcastRecording } from "../api";
import { parseRecordingTime, recordingTime, RecordingTransport } from "./RecordingTransport";

vi.mock("../api", async (original) => ({ ...await original<typeof import("../api")>(), trimBroadcastRecording: vi.fn() }));
const recording = { id: "recording", duration_seconds: 90, status: "ready" } as BroadcastRecording;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function mount(canManage = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const host = document.createElement("div");
  const root = createRoot(host);
  const onTimeChange = vi.fn();
  const onTrimmed = vi.fn();
  await act(async () => root.render(<RecordingTransport recording={recording} canManage={canManage} onTimeChange={onTimeChange} onTrimmed={onTrimmed} />));
  const click = async (label: string) => {
    const button = [...host.querySelectorAll("button")].find((candidate) => candidate.textContent === label)!;
    await act(async () => button.click());
  };
  return { host, click, onTimeChange, onTrimmed, close: async () => act(async () => root.unmount()) };
}

describe("recording transport", () => {
  it("parses exact trim times and rejects invalid seconds", () => {
    expect(parseRecordingTime("65:12.5")).toBe(3912.5);
    expect(parseRecordingTime("1:65")).toBeNaN();
    expect(parseRecordingTime("-1:00")).toBeNaN();
    expect(recordingTime(3912)).toBe("65:12");
  });

  it("clamps 30-second skips and keeps slide time synchronized", async () => {
    const view = await mount();
    try {
      await view.click("−30s");
      expect(view.onTimeChange).toHaveBeenLastCalledWith(0);
      for (let i = 0; i < 4; i++) await view.click("+30s");
      expect(view.host.querySelector("audio")!.currentTime).toBe(90);
      expect(view.onTimeChange).toHaveBeenLastCalledWith(90);
      expect(view.host.textContent).not.toContain("Trim recording");
    } finally { await view.close(); }
  });

  it("previews only the selection and saves marked boundaries as a copy", async () => {
    const copy = { ...recording, id: "copy" };
    vi.mocked(trimBroadcastRecording).mockResolvedValue(copy);
    const view = await mount(true);
    try {
      await view.click("Trim recording");
      await view.click("+30s");
      await view.click("Set start here");
      await view.click("+30s");
      await view.click("Set end here");
      await view.click("Preview selection");
      const audio = view.host.querySelector("audio")!;
      expect(audio.currentTime).toBe(30);
      await act(async () => { audio.currentTime = 61; audio.dispatchEvent(new Event("timeupdate")); });
      expect(audio.currentTime).toBe(60);
      expect(audio.pause).toHaveBeenCalled();
      await view.click("Save as copy");
      expect(trimBroadcastRecording).toHaveBeenCalledWith("recording", 30, 60, false, false);
      expect(view.onTrimmed).toHaveBeenCalledWith(copy, false);
    } finally { await view.close(); }
  });
  it("removes a marked middle section and rejects removing the whole recording", async () => {
    const view = await mount(true);
    try {
      await view.click("Trim recording");
      const select = view.host.querySelector<HTMLSelectElement>('[aria-label="Trim action"]')!;
      await act(async () => { select.value = "remove"; select.dispatchEvent(new Event("change", { bubbles: true })); });
      expect([...view.host.querySelectorAll("button")].find(b => b.textContent === "Save as copy")!.disabled).toBe(true);
      await view.click("+30s");
      await view.click("Set start here");
      await view.click("+30s");
      await view.click("Set end here");
      expect(view.host.textContent).toContain("Remove 0:30; keep 1:00");
      await view.click("Preview cut");
      const audio = view.host.querySelector("audio")!;
      expect(audio.currentTime).toBe(25);
      await act(async () => { audio.currentTime = 30.1; audio.dispatchEvent(new Event("timeupdate")); });
      expect(audio.currentTime).toBe(60);
      expect(audio.pause).not.toHaveBeenCalled();
      expect(view.onTimeChange).toHaveBeenLastCalledWith(60);
      await act(async () => { audio.currentTime = 65; audio.dispatchEvent(new Event("timeupdate")); });
      expect(audio.currentTime).toBe(65);
      expect(audio.pause).not.toHaveBeenCalled();
      await view.click("Save as copy");
      expect(trimBroadcastRecording).toHaveBeenLastCalledWith("recording", 30, 60, false, true);
    } finally { await view.close(); }
  });

  it("previews a cut at the beginning by playing from its end", async () => {
    const view = await mount(true);
    try {
      await view.click("Trim recording");
      const select = view.host.querySelector<HTMLSelectElement>('[aria-label="Trim action"]')!;
      await act(async () => { select.value = "remove"; select.dispatchEvent(new Event("change", { bubbles: true })); });
      await view.click("+30s");
      await view.click("Set end here");
      await view.click("Preview cut");
      const audio = view.host.querySelector("audio")!;
      expect(audio.currentTime).toBe(30);
      expect(audio.play).toHaveBeenCalled();
      expect(audio.pause).not.toHaveBeenCalled();
    } finally { await view.close(); }
  });

});
