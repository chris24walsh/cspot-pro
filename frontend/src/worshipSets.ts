import type { PlanDetail, PlanItem, PlanSummary, PlanType } from "./api";
import { defaultPlanningDate } from "./planningDates";

export const WORSHIP_SET_PLAN_TYPE = "Worship Set";
export const WORSHIP_SET_ANCHOR_ITEM_TYPE = "worship_set";
export const SYNTHETIC_WORSHIP_ANCHOR_ID = "__worship_anchor__";

function normalized(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

export function isWorshipSetPlan(plan: Pick<PlanSummary, "plan_type"> | null | undefined) {
  return normalized(plan?.plan_type) === normalized(WORSHIP_SET_PLAN_TYPE);
}

export function isWorshipSetType(planType: Pick<PlanType, "name"> | null | undefined) {
  return normalized(planType?.name) === normalized(WORSHIP_SET_PLAN_TYPE);
}

export function worshipSetType(planTypes: PlanType[]) {
  return planTypes.find(isWorshipSetType) ?? null;
}

export function dateKey(value: string | null | undefined) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 10);
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function matchingWorshipSetForService(service: Pick<PlanDetail, "service_date"> | null, sets: PlanSummary[]) {
  const serviceDate = dateKey(service?.service_date);
  if (!serviceDate) {
    return null;
  }
  return sets.find((candidate) => dateKey(candidate.service_date) === serviceDate) ?? null;
}

export function combinedPlanningItemCount(
  service: Pick<PlanSummary, "item_count"> | null | undefined,
  worshipSet: Pick<PlanSummary, "item_count"> | null | undefined,
) {
  return (service?.item_count ?? 0) + (worshipSet?.item_count ?? 0);
}

export function explicitPlanningItemCount(items: PlanItem[]) {
  const structuralItemTypes = new Set(["welcome_montage", "welcome_countdown", "welcome_seated"]);
  return items.filter((item) => !structuralItemTypes.has(item.item_type) && Boolean(item.parent_item_id || item.song_id)).length;
}

export function preferredWorshipSetPlanId(sets: PlanSummary[], now = new Date()) {
  const targetDate = defaultPlanningDate(
    sets.filter((candidate) => candidate.item_count > 0).map((candidate) => dateKey(candidate.service_date)),
    now,
  );
  return sets.find((candidate) => dateKey(candidate.service_date) === targetDate)?.id ?? "";
}

export function preferredServicePlanId(services: PlanSummary[], worshipSets: PlanSummary[], now = new Date()) {
  const worshipSetsByDate = new Map(worshipSets.map((set) => [dateKey(set.service_date), set]));
  const targetDate = defaultPlanningDate(
    services
      .filter((service) => combinedPlanningItemCount(service, worshipSetsByDate.get(dateKey(service.service_date))) > 0)
      .map((service) => dateKey(service.service_date)),
    now,
  );
  return services.find((service) => dateKey(service.service_date) === targetDate)?.id ?? "";
}

export function isPlanEditingLocked(
  plan: Pick<PlanDetail, "id" | "plan_type" | "plan_type_id" | "service_date" | "service_start"> | null,
  _planTypes: PlanType[],
  _plans: PlanSummary[],
  now = new Date(),
  serviceFinished = false,
) {
  if (!plan) return false;
  const serviceDay = dateKey(plan.service_date);
  return serviceFinished || dateKey(now.toISOString()) > serviceDay;
}

function sortedItems(items: PlanItem[]) {
  return [...items].sort((left, right) => (Number.parseFloat(left.sequence) || 0) - (Number.parseFloat(right.sequence) || 0));
}

export function worshipSongItems(items: PlanItem[]) {
  return sortedItems(items).filter((item) => item.item_type === "song" && item.song_id);
}

export function mergeWorshipSetIntoService(serviceItems: PlanItem[], worshipSetItems: PlanItem[]) {
  const songs = worshipSongItems(worshipSetItems);
  if (!songs.length) {
    return sortedItems(serviceItems);
  }

  const sortedServiceItems = sortedItems(serviceItems);
  const anchorSequence = sortedServiceItems
    .filter((item) => item.item_type === WORSHIP_SET_ANCHOR_ITEM_TYPE && !item.parent_item_id)
    .map((item) => Number.parseFloat(item.sequence))
    .find((sequence) => Number.isFinite(sequence));
  const firstServiceSongSequence = sortedServiceItems
    .filter((item) => item.item_type === "song" && !item.parent_item_id)
    .map((item) => Number.parseFloat(item.sequence))
    .find((sequence) => Number.isFinite(sequence));
  const serviceWithoutSongs = sortedServiceItems.filter((item) => (item.item_type !== "song" || Boolean(item.parent_item_id) || item.presentation_options?.service_placement === true) && (item.item_type !== WORSHIP_SET_ANCHOR_ITEM_TYPE || Boolean(item.parent_item_id)));
  const welcomeIndex = serviceWithoutSongs.findIndex((item) => ["welcome", "opening"].includes(normalized(item.item_type)));
  const welcomeSequence = welcomeIndex >= 0
    ? Number.parseFloat(serviceWithoutSongs[welcomeIndex]?.sequence ?? "")
    : Number.NaN;
  const insertionSequence = Number.isFinite(welcomeSequence)
    ? welcomeSequence
    : anchorSequence ?? firstServiceSongSequence ?? 30;
  const mergedSongs = songs.map((item, index) => ({
    ...item,
    sequence: (insertionSequence + (index + 1) / 10000).toFixed(4),
  }));

  if (welcomeIndex >= 0) {
    return [
      ...serviceWithoutSongs.slice(0, welcomeIndex + 1),
      ...mergedSongs,
      ...serviceWithoutSongs.slice(welcomeIndex + 1),
    ];
  }

  const serviceBeforeWorship = serviceWithoutSongs.filter((item) => (Number.parseFloat(item.sequence) || 0) < insertionSequence);
  const serviceAfterWorship = serviceWithoutSongs.filter((item) => (Number.parseFloat(item.sequence) || 0) >= insertionSequence);

  return [...serviceBeforeWorship, ...mergedSongs, ...serviceAfterWorship];
}


// Keep every presentation surface on the same section and child ordering.
export function presentationItemsForService(serviceItems: PlanItem[], worshipSetItems: PlanItem[]) {
  const sourceSections = worshipSetItems.filter(item => item.item_type === WORSHIP_SET_ANCHOR_ITEM_TYPE && !item.parent_item_id);
  if (!sourceSections.length) return legacyPresentationItems(serviceItems, worshipSetItems);
  const sourceIds = new Set(sourceSections.map(item => item.id));
  const sourceChildren = worshipSetItems.filter(item => item.parent_item_id && sourceIds.has(item.parent_item_id));
  const unassigned = worshipSetItems.filter(item => !item.parent_item_id && item.item_type !== WORSHIP_SET_ANCHOR_ITEM_TYPE);
  const linkedRoots = serviceItems.filter(item => !item.parent_item_id && item.presentation_options?.worship_section_id);
  const legacyItems = serviceItems.filter(item => !item.presentation_options?.worship_section_id);
  let result = legacyPresentationItems(legacyItems, unassigned);
  // Empty legacy anchors are unnecessary once the set has named sections.
  if (!unassigned.some(item => item.song_id)) {
    result = result.filter(item => item.item_type !== WORSHIP_SET_ANCHOR_ITEM_TYPE || item.parent_item_id || item.comment?.trim() || item.files?.length || result.some(child => child.parent_item_id === item.id));
  }
  for (const source of sourceSections.sort((a, b) => Number(a.sequence) - Number(b.sequence))) {
    const stored = linkedRoots.find(item => item.presentation_options?.worship_section_id === source.id);
    const last = Math.max(20, ...result.filter(item => !item.parent_item_id && ["sermon", "worship_set"].includes(item.item_type)).map(item => Number(item.sequence)));
    const root = stored ?? { ...source, sequence: (last + 1).toFixed(2), presentation_options: { ...source.presentation_options, worship_section_id: source.id } };
    result = result.filter(item => item.id !== root.id);
    result.push({ ...root, title: source.title, files: root.files?.length ? root.files : source.files, presentation_options: { ...source.presentation_options, ...root.presentation_options } });
    result.push(...sourceChildren.filter(item => item.parent_item_id === source.id).map(item => ({ ...item, parent_item_id: root.id })));
  }
  // Keep service-owned children (readings/images) attached to their placements.
  const presentIds = new Set(result.map(item => item.id));
  result.push(...serviceItems.filter(item => item.parent_item_id && !presentIds.has(item.id)));
  return sortedItems(result);
}

function legacyPresentationItems(serviceItems: PlanItem[], worshipSetItems: PlanItem[]) {
  const merged = mergeWorshipSetIntoService(serviceItems, worshipSetItems);
  const songs = worshipSongItems(worshipSetItems);
  if (!songs.length) return merged;
  const songIds = new Set(songs.map((item) => item.id));
  const firstSongIndex = merged.findIndex((item) => songIds.has(item.id));
  const anchor = serviceItems.find((item) => item.item_type === WORSHIP_SET_ANCHOR_ITEM_TYPE && !item.parent_item_id) ?? {
    id: SYNTHETIC_WORSHIP_ANCHOR_ID, plan_id: serviceItems[0]?.plan_id ?? songs[0].plan_id,
    song_id: null, item_type: WORSHIP_SET_ANCHOR_ITEM_TYPE,
    sequence: merged[firstSongIndex]?.sequence ?? "30.00", title: "Worship",
    comment: null, key_signature: null, teacher_notes: null, files: [],
  };
  const others = merged.filter((item) => !songIds.has(item.id));
  const insertionIndex = merged.slice(0, firstSongIndex).filter((item) => !songIds.has(item.id)).length;
  return [
    ...others.slice(0, insertionIndex), anchor,
    ...songs.map((item) => ({ ...item, parent_item_id: anchor.id })),
    ...others.slice(insertionIndex),
  ];
}
