import type { BiblePassage, BibleReadingOptions, PlanItem } from "./api";

export function parseBibleReference(reference: string) {
  const match = reference.trim().replace(/[–—]/g, "-").match(/^(.*?)\s+(\d+):(\d+)(?:\s*-\s*(\d+))?$/);
  if (!match) return null;
  const chapter = Number(match[2]), verseFrom = Number(match[3]), verseTo = Number(match[4] ?? match[3]);
  return chapter > 0 && verseFrom > 0 && verseTo >= verseFrom ? { book: match[1], chapter, verseFrom, verseTo } : null;
}

function numberedVerses(text: string) {
  const lines = text.trim().split("\n");
  const verses = lines.map(line => {
    const match = line.match(/^(\d+)\.\s+(.+)$/);
    return match ? { number: Number(match[1]), text: line } : null;
  });
  return verses.every(verse => verse !== null) ? verses : [];
}

export function readingVerseCount(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 20 ? value : 1;
}

export function plannedBibleReading(passage: BiblePassage, versesPerSlide: number, limitToPassage = true): BibleReadingOptions {
  const reference = parseBibleReference(passage.reference);
  const verses = numberedVerses(passage.text);
  if (!reference || !verses.length || verses[0].number !== reference.verseFrom || verses[verses.length - 1].number !== reference.verseTo) {
    throw new Error("The requested verse range is incomplete. Check the chapter and start/end verses.");
  }
  return { reference: passage.reference, text: passage.text, verses_per_slide: readingVerseCount(versesPerSlide), limit_to_passage: limitToPassage };
}

export function bibleReadingPages(item: PlanItem) {
  const options = item.presentation_options?.bible_reading;
  const reference = parseBibleReference(item.title);
  const verses = numberedVerses(item.comment ?? "");
  if (!options || !reference || !verses.length) return [];
  const scope = parseBibleReference(options.reference);
  const count = readingVerseCount(options.verses_per_slide) || verses.length;
  const pages = [];
  for (let index = 0; index < verses.length; index += count) {
    const group = verses.slice(index, index + count);
    const from = group[0].number, to = group[group.length - 1].number;
    const inPassage = Boolean(scope && scope.book.toLowerCase() === reference.book.toLowerCase() && scope.chapter === reference.chapter && from >= scope.verseFrom && to <= scope.verseTo);
    pages.push({
      text: group.map(verse => verse.text).join("\n"),
      bibleReference: `${reference.book} ${reference.chapter}:${from}${to === from ? "" : `-${to}`}`,
      biblePassageReference: options.reference,
      bibleInPassage: inPassage,
      bibleAtStart: inPassage && from === scope?.verseFrom,
      bibleAtEnd: inPassage && to === scope?.verseTo,
      biblePage: inPassage && scope ? Math.floor((from - scope.verseFrom) / count) + 1 : undefined,
      biblePages: scope ? Math.ceil((scope.verseTo - scope.verseFrom + 1) / count) : undefined,
    });
  }
  return pages;
}

export function biblePositionLabel(slide: { biblePassageReference?: string; bibleReference?: string; bibleInPassage?: boolean; bibleAtStart?: boolean; bibleAtEnd?: boolean; biblePage?: number; biblePages?: number } | null) {
  if (!slide?.biblePassageReference) return "";
  const position = !slide.bibleInPassage ? "Outside passage" : slide.bibleAtStart && slide.bibleAtEnd ? "Whole passage" : slide.bibleAtStart ? "Start of passage" : slide.bibleAtEnd ? "End of passage" : "In passage";
  return `${slide.bibleReference} · ${position}${slide.bibleInPassage && slide.biblePage ? ` · ${slide.biblePage}/${slide.biblePages}` : ""} · Planned: ${slide.biblePassageReference}`;
}
