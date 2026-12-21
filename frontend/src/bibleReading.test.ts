import { expect, it } from "vitest";
import type { PlanItem } from "./api";
import { biblePositionLabel, bibleReadingPages, parseBibleReference, plannedBibleReading } from "./bibleReading";
import { buildPresentationSlides } from "./presentation";

const passage = { version: "WEB", reference: "Luke 2:1-5", text: "1. First verse\n2. Second verse\n3. Third verse\n4. Fourth verse\n5. Fifth verse" };
function reading(count = 2): PlanItem {
  return { id: "reading", plan_id: "service", title: passage.reference, item_type: "reading", comment: passage.text, key_signature: "WEB", song_id: null, teacher_notes: null, sequence: "10", files: [], presentation_options: { bible_reading: plannedBibleReading(passage, count) } };
}

it("understands ranges, numbered books and typographic dashes", () => {
  expect(parseBibleReference("1 John 3:1–5")).toEqual({ book: "1 John", chapter: 3, verseFrom: 1, verseTo: 5 });
  expect(parseBibleReference("Luke 2:7")).toMatchObject({ verseFrom: 7, verseTo: 7 });
  expect(parseBibleReference("Luke 2:5-1")).toBeNull();
  expect(parseBibleReference("Luke 0:1")).toBeNull();
});

it("prepares the requested number of verses with a shorter final slide", () => {
  const pages = bibleReadingPages(reading());
  expect(pages.map(page => page.bibleReference)).toEqual(["Luke 2:1-2", "Luke 2:3-4", "Luke 2:5"]);
  expect(pages.map(page => page.text)).toEqual(["1. First verse\n2. Second verse", "3. Third verse\n4. Fourth verse", "5. Fifth verse"]);
  expect(pages.map(page => page.biblePage)).toEqual([1, 2, 3]);
  expect(biblePositionLabel(pages[0])).toContain("Start of passage");
  expect(biblePositionLabel(pages[2])).toContain("End of passage");
  expect(biblePositionLabel(pages[1])).toContain("2/3");
});

it("supports one verse and the whole passage per slide", () => {
  expect(bibleReadingPages(reading(1))).toHaveLength(5);
  expect(bibleReadingPages(reading(0))).toHaveLength(1);
  expect(bibleReadingPages(reading(0))[0].text).toBe(passage.text);
  expect(biblePositionLabel(bibleReadingPages(reading(0))[0])).toContain("Whole passage");
});

it("keeps the planned range when freely browsing outside it", () => {
  const item = reading();
  item.title = "Luke 2:6-7"; item.comment = "6. Sixth verse\n7. Seventh verse";
  const [page] = bibleReadingPages(item);
  expect(page.bibleInPassage).toBe(false);
  expect(page.biblePassageReference).toBe(passage.reference);
  expect(biblePositionLabel(page)).toContain("Outside passage");
  expect(item.presentation_options!.bible_reading!.text).toBe(passage.text);
});

it("recognises a browsed window inside the planned range", () => {
  const item = reading(); item.title = "Luke 2:3-4"; item.comment = "3. Third verse\n4. Fourth verse";
  expect(bibleReadingPages(item)[0]).toMatchObject({ bibleInPassage: true, biblePage: 2, biblePages: 3 });
  item.title = "Luke 3:3-4";
  expect(bibleReadingPages(item)[0].bibleInPassage).toBe(false);
});

it("rejects silently truncated or invalid requested ranges", () => {
  expect(() => plannedBibleReading({ ...passage, reference: "Luke 2:1-999" }, 2)).toThrow("range is incomplete");
  expect(() => plannedBibleReading({ ...passage, reference: "Luke 2:0-5" }, 2)).toThrow();
});

it("leaves legacy and unnumbered readings unchanged until configured", () => {
  const item = reading(); item.presentation_options = {};
  expect(bibleReadingPages(item)).toEqual([]);
  expect(buildPresentationSlides([item], [])).toHaveLength(1);
  item.presentation_options = reading().presentation_options; item.comment = "Unnumbered text";
  expect(buildPresentationSlides([item], [])[0].text).toBe("Unnumbered text");
});

it("shares pages, references and backgrounds with every presentation surface", () => {
  const item = reading();
  item.files = [{ id: "link", file_id: "background", content_type: "image/jpeg", display_name: "Background", sort_order: 0 }];
  const slides = buildPresentationSlides([item], []);
  expect(slides).toHaveLength(3);
  expect(slides.map(slide => slide.id)).toEqual(["reading:reading:0", "reading:reading:1", "reading:reading:2"]);
  expect(slides[2].title).toBe("Luke 2:5");
  for (const slide of slides) {
    expect(slide.textBackgroundImageUrl).toContain("background");
    expect(slide.imageUrl).toBeUndefined();
    expect(slide.planItemId).toBe(item.id);
  }
});
