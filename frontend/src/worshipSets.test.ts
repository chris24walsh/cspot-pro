import { describe, expect, it } from "vitest";

import type { PlanDetail, PlanItem, PlanSummary } from "./api";
import { WORSHIP_SET_ANCHOR_ITEM_TYPE, combinedPlanningItemCount, dateKey, explicitPlanningItemCount, isPlanEditingLocked, matchingWorshipSetForService, mergeWorshipSetIntoService, presentationItemsForService, preferredServicePlanId, preferredWorshipSetPlanId } from "./worshipSets";

function item(id: string, sequence: string, itemType: string, songId: string | null = null): PlanItem {
  return {
    comment: null,
    files: [],
    id,
    item_type: itemType,
    key_signature: null,
    plan_id: "plan-1",
    sequence,
    song_id: songId,
    teacher_notes: null,
    title: id,
  };
}

function summary(id: string, serviceDate: string, planType = "Service"): PlanSummary {
  return {
    id,
    item_count: 0,
    leader_id: null,
    plan_type: planType,
    service_date: serviceDate,
    status: "draft",
    subtitle: null,
    title: id,
  };
}

describe("worship set merge", () => {
  it("includes linked worship-set content in service calendar counts", () => {
    expect(combinedPlanningItemCount({ item_count: 0 }, { item_count: 5 })).toBe(5);
    expect(combinedPlanningItemCount({ item_count: 2 }, undefined)).toBe(2);
  });

  it("counts explicit content while ignoring outline containers", () => {
    expect(explicitPlanningItemCount([
      { ...item("sermon-group", "10", "sermon"), parent_item_id: null },
      { ...item("welcome-montage", "10", "welcome_montage"), parent_item_id: "welcome" },
      { ...item("welcome-countdown", "20", "welcome_countdown"), parent_item_id: "welcome" },
      { ...item("welcome-seated", "30", "welcome_seated"), parent_item_id: "welcome" },
      { ...item("sermon-deck", "11", "sermon"), parent_item_id: "sermon-group" },
      { ...item("song", "20", "song", "song-1"), parent_item_id: null },
    ])).toBe(2);
  });

  it("keeps today's worship set selected on Sunday and rolls forward on Monday", () => {
    const today = { ...summary("today", "2026-07-05T10:30:00.000Z", "Worship Set"), item_count: 3 };
    const following = { ...summary("following", "2026-07-12T10:30:00.000Z", "Worship Set"), item_count: 3 };

    expect(preferredWorshipSetPlanId([following, today], new Date(2026, 6, 5, 12))).toBe("today");
    expect(preferredWorshipSetPlanId([following, today], new Date(2026, 6, 6, 12))).toBe("following");
  });

  it("selects today's service when its linked worship set supplies the content", () => {
    const service = summary("service-today", "2026-09-04T10:30:00.000Z", "Midweek Meeting");
    const worshipSet = { ...summary("worship-today", "2026-09-04T10:30:00.000Z", "Worship Set"), item_count: 4 };

    expect(preferredServicePlanId([service], [worshipSet], new Date(2026, 8, 4, 9))).toBe("service-today");
  });

  it("ignores empty worship sets when choosing the worship default", () => {
    const emptyToday = summary("empty-today", "2026-09-04T10:30:00.000Z", "Worship Set");
    const sunday = { ...summary("worship-sunday", "2026-09-06T10:30:00.000Z", "Worship Set"), item_count: 3 };

    expect(preferredWorshipSetPlanId([emptyToday, sunday], new Date(2026, 8, 4, 9))).toBe("worship-sunday");
  });

  it("keeps a worship set editable after the matching service start until the service ends", () => {
    const today = { ...summary("today", "2026-07-05T10:30:00.000Z", "Worship Set"), item_count: 3 };
    const service = summary("service", "2026-07-05T10:30:00.000Z", "Sunday Service");
    const plan = { ...today, plan_type_id: "worship", items: [], teacher_id: null, info: null, queued_start: null, service_start: null } as PlanDetail;
    const types = [
      { id: "worship", name: "Worship Set", starts_at: null },
      { id: "sunday", name: "Sunday Service", starts_at: "11:00" },
    ] as never;

    expect(preferredWorshipSetPlanId([today], new Date(2026, 6, 5, 18))).toBe("today");
    expect(isPlanEditingLocked(plan, types, [today, service], new Date(2026, 6, 5, 11, 1))).toBe(false);
    expect(isPlanEditingLocked(plan, types, [today, service], new Date(2026, 6, 5, 11, 1), true)).toBe(true);
  });

  it("does not lock a service merely because either configured start has passed", () => {
    const service = summary("service", "2026-07-05T10:30:00.000Z", "Sunday Service");
    const plan = {
      ...service,
      plan_type_id: "sunday",
      service_start: "18:00",
      items: [],
      teacher_id: null,
      info: null,
      queued_start: null,
    } as PlanDetail;
    const types = [
      { id: "sunday", name: "Sunday Service", starts_at: "11:00" },
    ] as never;

    expect(isPlanEditingLocked(plan, types, [service], new Date(2026, 6, 5, 12))).toBe(false);
    expect(isPlanEditingLocked(plan, types, [service], new Date(2026, 6, 5, 18, 1))).toBe(false);
  });

  it("uses local date keys when matching service and worship set days", () => {
    const service = { service_date: "2026-02-01T10:30:00.000Z" } as PlanDetail;
    const matching = summary("set-1", "2026-02-01T09:00:00.000Z", "Worship Set");
    const other = summary("set-2", "2026-02-08T09:00:00.000Z", "Worship Set");

    expect(dateKey(service.service_date)).toBe("2026-02-01");
    expect(matchingWorshipSetForService(service, [other, matching])).toBe(matching);
  });

  it("replaces service placeholder with sorted worship set songs", () => {
    const merged = mergeWorshipSetIntoService(
      [
        item("welcome", "10.00", "welcome"),
        item("anchor", "20.00", WORSHIP_SET_ANCHOR_ITEM_TYPE),
        item("sermon", "30.00", "sermon"),
      ],
      [item("song-b", "20.00", "song", "song-b"), item("song-a", "10.00", "song", "song-a")],
    );

    expect(merged.map((entry) => entry.id)).toEqual(["welcome", "song-a", "song-b", "sermon"]);
    expect(merged[1].sequence).toBe("10.0001");
    expect(merged[2].sequence).toBe("10.0002");
  });

  it("always places worship immediately after welcome even when its placeholder was moved later", () => {
    const merged = mergeWorshipSetIntoService(
      [
        item("welcome", "30.00", "welcome"),
        item("sunday-school", "40.00", "sunday_school"),
        item("anchor", "50.00", WORSHIP_SET_ANCHOR_ITEM_TYPE),
        item("sermon", "70.00", "sermon"),
      ],
      [item("song-a", "10.00", "song", "song-a"), item("song-b", "20.00", "song", "song-b")],
    );

    expect(merged.map((entry) => entry.id)).toEqual([
      "welcome",
      "song-a",
      "song-b",
      "sunday-school",
      "sermon",
    ]);
  });

  it("keeps empty Worship available as a drop target when no worship songs exist", () => {
    const merged = mergeWorshipSetIntoService(
      [item("welcome", "10.00", "welcome"), item("anchor", "20.00", WORSHIP_SET_ANCHOR_ITEM_TYPE)],
      [item("note", "10.00", "custom")],
    );

    expect(merged.map((entry) => entry.id)).toEqual(["welcome", "anchor"]);
  });
});

it("preserves songs added inside service sections when a worship set is linked", () => {
  const section = item("response", "60", "custom");
  const song = { ...item("response-song", "10", "song", "song-1"), parent_item_id: section.id };
  const merged = mergeWorshipSetIntoService([section, song], [item("worship-song", "10", "song", "song-2")]);
  expect(merged.find((entry) => entry.id === song.id)).toEqual(song);
  expect(merged.some((entry) => entry.id === "worship-song")).toBe(true);
});

it("keeps songs moved out of Worship at the service level", () => {
  const moved = { ...item("moved", "60", "song", "song-1"), presentation_options: { service_placement: true } };
  const merged = mergeWorshipSetIntoService([moved], [item("remaining", "10", "song", "song-2")]);
  expect(merged.find((entry) => entry.id === moved.id)).toEqual(moved);
});


it("uses stored worship ordering to interleave readings and inherit section backgrounds on every output", () => {
  const anchor = { ...item("worship", "30", "worship_set"), files: [{ id: "link", file_id: "background", content_type: "image/jpeg", display_name: "Background", sort_order: 0 }] };
  const reading = { ...item("reading", "15", "reading"), parent_item_id: anchor.id, comment: "Glory to God" };
  const service = [anchor, reading, item("sermon", "40", "sermon")];
  const result = presentationItemsForService(service, [item("carol-1", "10", "song", "s1"), item("carol-2", "20", "song", "s2")]);
  expect(result.filter((entry) => entry.parent_item_id === anchor.id).sort((a, b) => Number(a.sequence) - Number(b.sequence)).map((entry) => entry.id)).toEqual(["carol-1", "reading", "carol-2"]);
  expect(result.find((entry) => entry.id === "worship")?.files).toEqual(anchor.files);
});
