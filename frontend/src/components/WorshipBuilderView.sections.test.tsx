// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { WorshipBuilderView } from "./WorshipBuilderView";
import { nextSundayDate } from "../planningDates";
import * as api from "../api";
import type { PlanDetail, PlanItem } from "../api";

vi.mock("../changePolling", () => ({ useDurableChange: vi.fn() }));
vi.mock("../api", async original => ({ ...await original<typeof import("../api")>(), getPlans: vi.fn(), getPlan: vi.fn(), getSongs: vi.fn(), getPlanTypes: vi.fn(), getMembers: vi.fn(), getWorshipLeaderAssignments: vi.fn(), getWorshipSongUsage: vi.fn(), getPlanHistory: vi.fn(), createPlanItem: vi.fn(), updatePlanItem: vi.fn(), movePlanItem: vi.fn(), createPlanHistoryEntry: vi.fn() }));

it("creates sections, adds songs into the selected section, and moves them back out", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const set = { id: "set", title: "Christmas worship", service_date: `${nextSundayDate()}T11:00:00Z`, plan_type: "Worship Set", plan_type_id: "type", items: [] } as unknown as PlanDetail;
  const song = { id: "song", title: "Carol", lyrics: "[V1]\nCarol lyrics", chords: null } as api.Song;
  vi.mocked(api.getPlans).mockResolvedValue([{ ...set, item_count: 1 }] as api.PlanSummary[]);
  vi.mocked(api.getPlan).mockImplementation(async () => ({ ...set, items: [...set.items] }));
  vi.mocked(api.getSongs).mockResolvedValue([song]);
  vi.mocked(api.getPlanTypes).mockResolvedValue([{ id: "type", name: "Worship Set", active: true }] as api.PlanType[]);
  vi.mocked(api.getMembers).mockResolvedValue([]);
  vi.mocked(api.getWorshipLeaderAssignments).mockResolvedValue([]);
  vi.mocked(api.getWorshipSongUsage).mockResolvedValue([]);
  vi.mocked(api.getPlanHistory).mockResolvedValue([]);
  vi.mocked(api.createPlanHistoryEntry).mockResolvedValue({ id: "history" } as api.PlanHistoryEntry);
  vi.mocked(api.createPlanItem).mockImplementation(async (_id, payload) => {
    const item = { ...payload, id: payload.item_type === "worship_set" ? "section" : "carol", plan_id: "set", files: [] } as PlanItem;
    set.items.push(item); return item;
  });
  vi.mocked(api.movePlanItem).mockImplementation(async (id, position) => {
    const item = set.items.find(item => item.id === id)!;
    item.parent_item_id = position.parent_item_id; return item;
  });
  const container = document.createElement("div"); document.body.append(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<WorshipBuilderView canAccessAdminTools canArchiveSong={false} canCreateSong={false} canDeletePlan={false} canEditSong canEditPlan />));
    const add = [...container.querySelectorAll("button")].find(button => button.textContent?.includes("Add section"))!;
    expect(add.disabled).toBe(false);
    await act(async () => add.click());
    const input = container.querySelector<HTMLInputElement>('[role="dialog"] input')!;
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Opening worship");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => container.querySelector("form[role=dialog]")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(container.textContent).toContain("Opening worship");
    const addSong = container.querySelector<HTMLButtonElement>('.song-library-main') ?? [...container.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Carol"));
    expect(addSong).toBeTruthy();
    await act(async () => addSong!.click());
    expect(api.createPlanItem).toHaveBeenLastCalledWith("set", expect.objectContaining({ item_type: "song", parent_item_id: "section" }));
    const select = container.querySelector<HTMLSelectElement>('[aria-label="Section for Carol"]')!;
    await act(async () => { select.value = ""; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(api.movePlanItem).toHaveBeenLastCalledWith("carol", expect.objectContaining({ plan_id: "set", parent_item_id: null }));
  } finally { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.clearAllMocks(); }
});
