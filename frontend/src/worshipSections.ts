import type { PlanItem } from "./api";

export function worshipSectionItems(items: PlanItem[]) {
  return items.filter(item => item.item_type === "worship_set" && !item.parent_item_id)
    .sort((a, b) => Number(a.sequence) - Number(b.sequence));
}

export function orderedWorshipSongs(items: PlanItem[]) {
  const sections = worshipSectionItems(items);
  const order = new Map(sections.map((section, index) => [section.id, index + 1]));
  return items.filter(item => item.item_type === "song" && item.song_id).sort((a, b) =>
    (order.get(a.parent_item_id ?? "") ?? 0) - (order.get(b.parent_item_id ?? "") ?? 0) || Number(a.sequence) - Number(b.sequence));
}

export function worshipSongInsertion(items: PlanItem[], selectedId: string | null, sectionId: string | null) {
  const selected = items.find(item => item.id === selectedId && item.item_type === "song");
  const parentId = selected ? selected.parent_item_id ?? null : items.some(item => item.id === sectionId && item.item_type === "worship_set" && !item.parent_item_id) ? sectionId : null;
  const siblings = items.filter(item => (item.parent_item_id ?? null) === parentId && item.item_type === "song").sort((a, b) => Number(a.sequence) - Number(b.sequence));
  const index = selected ? siblings.findIndex(item => item.id === selected.id) : siblings.length - 1;
  const previous = index >= 0 ? Number(siblings[index].sequence) : 0;
  const next = siblings[index + 1] ? Number(siblings[index + 1].sequence) : previous + 20;
  return { parent_item_id: parentId, sequence: ((previous + next) / 2).toFixed(2) };
}
