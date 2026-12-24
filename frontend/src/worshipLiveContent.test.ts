import { expect, it } from "vitest";
import type { PlanItem } from "./api";
import { buildPresentationSlides } from "./presentation";
import { presentationItemsForService } from "./worshipSets";
import { adjacentWorshipSongIndex, nextWorshipItemIndex, worshipLiveItems } from "./worshipLiveContent";

it("retains readings and images in service worship order, excluding the sermon", () => {
  const item = (id: string, type: string, sequence: string, parent?: string) => ({ id, plan_id: "service", key_signature: null, teacher_notes: null, item_type: type, sequence, parent_item_id: parent, title: id, comment: type === "reading" ? "Reading text" : null, files: [], song_id: type === "song" ? id : null }) as PlanItem;
  const songs = [item("carol-a", "song", "10"), item("carol-b", "song", "30")];
  const service = [item("worship", "worship_set", "30"), item("reading", "reading", "20", "worship"), item("image", "custom", "25", "worship"), item("closing-reading", "reading", "40", "worship"), item("sermon", "sermon", "50")];
  const content = worshipLiveItems(presentationItemsForService(service, songs), songs);
  const slides = buildPresentationSlides(content, []);
  expect(slides.map(slide => slide.planItemId)).toEqual(["carol-a", "reading", "image", "carol-b", "closing-reading"]);
  expect(nextWorshipItemIndex(slides, 0)).toBe(1);
  expect(adjacentWorshipSongIndex(slides, 1, -1)).toBe(0);
  expect(adjacentWorshipSongIndex(slides, 1, 1)).toBe(3);
  expect(nextWorshipItemIndex(slides, 4)).toBe(-1);
});

it("inserts a sermon handoff between worship sections and recognises the waiting interval", async () => {
  const { worshipLiveSlides, worshipHandoffIndex } = await import("./worshipLiveContent");
  const slide = (id: string, type: string, section: string) => ({ id, planItemId: id, sectionId: section, sectionTitle: section, title: id, itemType: type, text: id, sequence: "10" });
  const serviceSlides = [slide("opening-song", "song", "Opening"), slide("sermon-1", "sermon", "Sermon"), slide("sermon-2", "sermon", "Sermon"), slide("closing-song", "song", "Closing"), slide("closing-reading", "reading", "Closing")];
  const items = [{ id: "opening-song" }, { id: "closing-song" }, { id: "closing-reading" }] as PlanItem[];
  const slides = worshipLiveSlides(serviceSlides, items);
  expect(slides.map(slide => slide.itemType)).toEqual(["song", "worship_end", "song", "reading"]);
  expect(slides[1]).toMatchObject({ handoffSlideId: "sermon-1", resumeSlideId: "closing-song" });
  expect(nextWorshipItemIndex(slides, 0)).toBe(1);
  expect(worshipHandoffIndex(slides, serviceSlides, 1)).toBe(1);
  expect(worshipHandoffIndex(slides, serviceSlides, 2)).toBe(1);
  expect(worshipHandoffIndex(slides, serviceSlides, 3)).toBe(-1);
});
