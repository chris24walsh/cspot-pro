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

// Insert a handoff wherever the actual service leaves worship. Never silently
// join two worship sections across a sermon or another service item.
export function worshipLiveSlides(serviceSlides: PresentationSlide[], items: PlanItem[]): PresentationSlide[] {
  const ids = new Set(items.map(item => item.id));
  const result: PresentationSlide[] = [];
  serviceSlides.forEach((slide, index) => {
    if (!ids.has(slide.planItemId)) return;
    result.push(slide);
    const next = serviceSlides[index + 1];
    if (!next || ids.has(next.planItemId)) return;
    const resume = serviceSlides.slice(index + 1).find(candidate => ids.has(candidate.planItemId));
    result.push({
      id: `worship-live:end:${slide.sectionId}`, planItemId: `worship-live:end:${slide.sectionId}`,
      sectionId: slide.sectionId, sectionTitle: slide.sectionTitle, title: `End of ${slide.sectionTitle}`,
      text: next.sectionTitle, itemType: "worship_end", slideKind: "content", sequence: slide.sequence,
      handoffSlideId: next.id, resumeSlideId: resume?.id,
    });
  });
  return result;
}

export function worshipHandoffIndex(slides: PresentationSlide[], serviceSlides: PresentationSlide[], serviceIndex: number) {
  if (serviceIndex < 0) return -1;
  return slides.findIndex(slide => {
    if (slide.itemType !== "worship_end" || !slide.handoffSlideId || !slide.resumeSlideId) return false;
    const from = serviceSlides.findIndex(candidate => candidate.id === slide.handoffSlideId);
    const to = serviceSlides.findIndex(candidate => candidate.id === slide.resumeSlideId);
    return serviceIndex >= from && serviceIndex < to;
  });
}
