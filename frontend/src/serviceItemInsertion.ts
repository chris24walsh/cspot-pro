import { createPlanItem, type PlanItem, type PlanItemPayload } from "./api";
import { SYNTHETIC_WORSHIP_ANCHOR_ID } from "./worshipSets";

// A linked worship set can be displayed before its service section is saved.
// Child content must reference the saved section, never the display-only ID.
export async function createServiceItem(
  planId: string,
  payload: PlanItemPayload,
  ensureWorshipAnchor: () => Promise<PlanItem | null>,
): Promise<PlanItem> {
  if (payload.parent_item_id !== SYNTHETIC_WORSHIP_ANCHOR_ID) {
    return createPlanItem(planId, payload);
  }
  const anchor = await ensureWorshipAnchor();
  if (!anchor || anchor.plan_id !== planId || anchor.id === SYNTHETIC_WORSHIP_ANCHOR_ID) {
    throw new Error("Could not save the worship section. Please try adding the item again.");
  }
  return createPlanItem(planId, { ...payload, parent_item_id: anchor.id });
}
