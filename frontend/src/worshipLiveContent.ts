import type { PlanItem } from "./api";
import type { PresentationSlide } from "./presentation";

// Follow the service's existing worship sections, including their non-song items.
export function worshipLiveItems(items: PlanItem[], songItems: PlanItem[]): PlanItem[] {
  const songIds = new Set(songItems.map(item => item.id));
  const sectionIds = new Set(items.filter(item => item.item_type === "worship_set" || songIds.has(item.id)).map(item => item.parent_item_id ?? item.id));
  return items.filter(item => sectionIds.has(item.id) || Boolean(item.parent_item_id && sectionIds.has(item.parent_item_id)));
}

export function nextWorshipItemIndex(slides: PresentationSlide[], index: number): number {
  return slides.findIndex((slide, candidate) => candidate > index && slide.planItemId !== slides[index]?.planItemId);
}

export function adjacentWorshipSongIndex(slides: PresentationSlide[], index: number, direction: -1 | 1): number {
  const currentId = slides[index]?.planItemId;
  if (direction === 1) return slides.findIndex((slide, candidate) => candidate > index && slide.itemType === "song" && slide.planItemId !== currentId);
  const previous = slides.slice(0, index).reverse().find(slide => slide.itemType === "song" && slide.planItemId !== currentId);
  return previous ? slides.findIndex(slide => slide.planItemId === previous.planItemId) : -1;
}
