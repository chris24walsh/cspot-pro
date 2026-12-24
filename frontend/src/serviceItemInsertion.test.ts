import { beforeEach, expect, it, vi } from "vitest";
import { createPlanItem, type PlanItem, type PlanItemPayload } from "./api";
import { createServiceItem, imageItemType } from "./serviceItemInsertion";
import { SYNTHETIC_WORSHIP_ANCHOR_ID } from "./worshipSets";

vi.mock("./api", () => ({ createPlanItem: vi.fn() }));
beforeEach(() => { vi.clearAllMocks(); });

const anchor = { id: "saved-worship", plan_id: "service" } as PlanItem;
const reading: PlanItemPayload = {
  parent_item_id: SYNTHETIC_WORSHIP_ANCHOR_ID, item_type: "reading",
  sequence: "15.00", title: "Luke 2:1–7", comment: "In those days…",
  key_signature: "WEB", song_id: null,
};

it("keeps image items distinct from a worship section while preserving other section behavior", () => {
  expect(imageItemType({ item_type: "worship_set" })).toBe("custom");
  expect(imageItemType({ item_type: "announcements" })).toBe("announcements");
});

it.each(["reading", "custom", "video", "sermon"])("saves the virtual worship section before inserting a %s", async (itemType) => {
  const ensure = vi.fn(async () => {
    expect(createPlanItem).not.toHaveBeenCalled();
    return anchor;
  });
  const created = { id: "child" } as PlanItem;
  vi.mocked(createPlanItem).mockImplementation(async (_planId, payload) => {
    // Mirrors API validation: the display-only parent is not a database row.
    if (payload.parent_item_id === SYNTHETIC_WORSHIP_ANCHOR_ID) throw new Error("422");
    return created;
  });
  expect(await createServiceItem("service", { ...reading, item_type: itemType }, ensure)).toBe(created);
  expect(ensure).toHaveBeenCalledOnce();
  expect(createPlanItem).toHaveBeenCalledWith("service", { ...reading, item_type: itemType, parent_item_id: anchor.id });
});

it.each([null, "saved-worship"])("preserves an existing insertion destination: %s", async (parentId) => {
  const ensure = vi.fn();
  const payload = { ...reading, parent_item_id: parentId };
  await createServiceItem("service", payload, ensure);
  expect(ensure).not.toHaveBeenCalled();
  expect(createPlanItem).toHaveBeenCalledWith("service", payload);
});

it("does not create an orphaned reading when saving the section fails", async () => {
  await expect(createServiceItem("service", reading, async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  expect(createPlanItem).not.toHaveBeenCalled();
});

it.each([null, { ...anchor, plan_id: "another-service" }, { ...anchor, id: SYNTHETIC_WORSHIP_ANCHOR_ID }])("rejects an invalid saved section", async (invalidAnchor) => {
  await expect(createServiceItem("service", reading, async () => invalidAnchor)).rejects.toThrow("Could not save the worship section");
  expect(createPlanItem).not.toHaveBeenCalled();
});
