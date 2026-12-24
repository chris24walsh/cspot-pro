import { bibleReadingPages } from "./bibleReading";
import { isNetworkDisplayLocation } from "./browserRouting";
import type { PlanItem, RenderedSlide, Song } from "./api";
import { appApiBasePath, appAssetUrl } from "./paths";
import { expandWorshipSlides } from "./worshipText";

export const PRESENTATION_CHANNEL = "cspot-pro-presentation-live";
export const PRESENTATION_STORAGE_KEY = "cspot-pro:presentation-live";
export const PRESENTATION_OUTPUT_STATUS_KEY = "cspot-pro:presentation-output-status";
export const LCF_BACKGROUND_URL = appAssetUrl("images/lcf-background.jpg");
export type PresentationTheme = "dark" | "light";

export interface PresentationLiveState {
  planId: string;
  index: number;
  updatedAt: number;
  countdownStartedAt?: Record<string, number>;
  planItemId?: string | null;
  slideOffset?: number;
  theme?: PresentationTheme;
  blanked?: boolean;
  fullscreen?: boolean;
  videoAction?: "play" | "pause" | "stop" | "fade-stop" | null;
  videoActionAt?: number;
  serviceStage?: "pre_service" | "ready" | "service" | "post_service";
  preServicePhase?: "waiting" | "montage" | "countdown" | "complete" | null;
  autoStarted?: boolean;
  worshipCoupled?: boolean;
}

export interface PresentationSlide {
  id: string;
  planItemId: string;
  sectionId: string;
  sectionTitle: string;
  title: string;
  text: string;
  backgroundImageUrl?: string;
  textBackgroundImageUrl?: string;
  handoffSlideId?: string;
  resumeSlideId?: string;
  bibleReference?: string;
  biblePassageReference?: string;
  bibleInPassage?: boolean;
  bibleAtStart?: boolean;
  bibleAtEnd?: boolean;
  biblePage?: number;
  biblePages?: number;
  countdownSeconds?: number;
  montageImageUrls?: string[];
  montageRandom?: boolean;
  preServiceTimed?: boolean;
  preServiceStage?: "montage" | "countdown" | "complete";
  imageUrl?: string;
  videoUrl?: string;
  videoProvider?: "youtube" | "file";
  videoId?: string;
  youtubeAudioUrl?: string;
  stopBackingAudio?: boolean;
  autoPlayBackingAudio?: boolean;
  youtubeAudioId?: string;
  slideKind?: "title" | "content";
  renderedSlideIndex?: number;
  originalSlideIndex?: number | null;
  buildIndex?: number;
  buildCount?: number;
  itemType: string;
  sequence: string;
  fitMode?: "contain" | "cover";
  overlayText?: string;
  overlayMode?: "none" | "static" | "countdown";
  overlayCountdownSeconds?: number;
  overlayCountdownUntil?: string;
  overlayCountdownDeadline?: number;
  autoAdvanceDeadline?: number;
  overlayPosition?: "top-left" | "top" | "top-right" | "left" | "centre" | "right" | "bottom-left" | "bottom" | "bottom-right";
  overlaySize?: "small" | "medium" | "large";
  overlayFontScale?: number;
  overlayFont?: "sans" | "serif" | "display" | "mono";
  overlayPanelOpacity?: number;
  overlayBackgroundDim?: number;
  transition?: "fade" | "cut" | "slide";
  autoAdvanceSeconds?: number;
  dwellSeconds?: number;
  displayTargets?: Array<"church" | "livestream">;
  endAfterSection?: boolean;
}

export interface PresentationSection {
  id: string;
  title: string;
  itemType: string;
  plannedStart?: string | null;
  slides: PresentationSlide[];
}

export function videoPlaybackStateForSlideTransition(
  currentState: Pick<PresentationLiveState, "planItemId" | "videoAction" | "videoActionAt"> | null | undefined,
  currentSlide: Pick<PresentationSlide, "planItemId" | "sectionId"> | null | undefined,
  nextSlide: Pick<PresentationSlide, "planItemId" | "sectionId"> | null | undefined,
  overrides: Pick<Partial<PresentationLiveState>, "videoAction" | "videoActionAt"> = {},
): Pick<PresentationLiveState, "videoAction" | "videoActionAt"> {
  if (overrides.videoAction !== undefined) {
    return {
      videoAction: overrides.videoAction,
      videoActionAt: overrides.videoActionAt,
    };
  }

  const currentSlideMatchesState = Boolean(
    currentState?.planItemId && currentSlide?.planItemId === currentState.planItemId,
  );
  const staysInPlanItem = Boolean(
    currentSlideMatchesState && nextSlide?.planItemId === currentState?.planItemId,
  );
  const staysInSection = Boolean(
    currentSlideMatchesState
    && currentSlide
    && nextSlide
    && currentSlide.sectionId === nextSlide.sectionId,
  );
  if (staysInPlanItem || staysInSection) {
    return {
      videoAction: currentState?.videoAction ?? null,
      videoActionAt: currentState?.videoActionAt,
    };
  }

  if (currentSlideMatchesState && (currentState?.videoAction === "play" || currentState?.videoAction === "pause")) {
    return { videoAction: "fade-stop", videoActionAt: Date.now() };
  }

  return { videoAction: null, videoActionAt: undefined };
}

function suggestTextFontCap(text: string, compact = false) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const totalChars = lines.join(" ").length;
  const longestLine = lines.reduce((longest, line) => Math.max(longest, line.length), 0);

  if (compact) {
    if (lines.length >= 6 || totalChars > 180 || longestLine > 34) {
      return 9;
    }
    if (lines.length >= 5 || totalChars > 145 || longestLine > 30) {
      return 10;
    }
    if (lines.length >= 4 || totalChars > 115 || longestLine > 25) {
      return 11;
    }
    if (lines.length >= 3 || totalChars > 85 || longestLine > 20) {
      return 12;
    }
    return 13;
  }

  if (lines.length >= 7 || totalChars > 260 || longestLine > 46) {
    return 48;
  }
  if (lines.length >= 6 || totalChars > 220 || longestLine > 40) {
    return 54;
  }
  if (lines.length >= 5 || totalChars > 180 || longestLine > 34) {
    return 60;
  }
  if (lines.length >= 4 || totalChars > 135 || longestLine > 28) {
    return 66;
  }
  return 72;
}

export function suggestSlideGroupFontCap(texts: string[], compact = false) {
  const meaningfulTexts = texts.map((text) => text.trim()).filter(Boolean);
  if (!meaningfulTexts.length) {
    return compact ? 13 : 72;
  }

  const frequency = new Map<number, number>();
  for (const text of meaningfulTexts) {
    const cap = suggestTextFontCap(text, compact);
    frequency.set(cap, (frequency.get(cap) ?? 0) + 1);
  }

  let bestCap = compact ? 13 : 72;
  let bestCount = -1;

  for (const [cap, count] of frequency.entries()) {
    if (count > bestCount || (count === bestCount && cap < bestCap)) {
      bestCap = cap;
      bestCount = count;
    }
  }

  return bestCap;
}

export function suggestUniformSlideGroupFontCap(texts: string[], compact = false) {
  const meaningfulTexts = texts.map((text) => text.trim()).filter(Boolean);
  if (!meaningfulTexts.length) return compact ? 13 : 72;
  return Math.min(...meaningfulTexts.map((text) => suggestTextFontCap(text, compact)));
}

export function suggestedSlideFontCap(slide: PresentationSlide | null | undefined) {
  if (slide?.slideKind === "title") return 64;
  if (slide?.itemType === "reading") return 68;
  if (slide?.itemType === "song") return 52;
  return 64;
}

function meaningfulTextLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function lineStats(lines: string[]) {
  return {
    longestLine: lines.reduce((longest, line) => Math.max(longest, line.length), 0),
    totalChars: lines.join(" ").length,
  };
}

function shouldSplitLyricSlide(lines: string[]) {
  const { longestLine, totalChars } = lineStats(lines);
  return lines.length > 5 || totalChars > 185 || longestLine > 46;
}

function chooseLyricSplitIndex(lines: string[]) {
  const midpoint = lines.length / 2;
  let bestIndex = Math.ceil(midpoint);
  let bestScore = Number.POSITIVE_INFINITY;

  for (let index = 2; index <= lines.length - 2; index += 1) {
    const first = lines.slice(0, index);
    const second = lines.slice(index);
    const firstStats = lineStats(first);
    const secondStats = lineStats(second);
    const balanceScore = Math.abs(firstStats.totalChars - secondStats.totalChars);
    const lineScore = Math.abs(first.length - second.length) * 18;
    const phraseBonus = /[,;:.!?)]$/.test(lines[index - 1]) ? -16 : 0;
    const score = balanceScore + lineScore + phraseBonus;
    if (score < bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  return bestIndex;
}

export function splitOversizedLyricSlide(text: string) {
  const lines = meaningfulTextLines(text);
  if (!shouldSplitLyricSlide(lines)) {
    return [text];
  }

  const splitIndex = chooseLyricSplitIndex(lines);
  const first = lines.slice(0, splitIndex).join("\n").trim();
  const second = lines.slice(splitIndex).join("\n").trim();

  if (!first || !second) {
    return [text];
  }

  return [first, second];
}

export function resolveLiveIndex(slides: PresentationSlide[], liveState: PresentationLiveState | null) {
  if (!slides.length) {
    return 0;
  }
  if (!liveState) {
    return 0;
  }

  if (liveState.planItemId) {
    const matchingSlides = slides.filter((slide) => slide.planItemId === liveState.planItemId);
    if (matchingSlides.length) {
      const offset = Math.min(Math.max(liveState.slideOffset ?? 0, 0), matchingSlides.length - 1);
      const targetSlide = matchingSlides[offset];
      const targetIndex = slides.findIndex((slide) => slide.id === targetSlide?.id);
      if (targetIndex >= 0) {
        return targetIndex;
      }
    }
  }

  return Math.min(Math.max(liveState.index, 0), slides.length - 1);
}

export function presentationTypeClass(itemType: string) {
  switch (itemType) {
    case "song":
      return "type-song";
    case "reading":
      return "type-reading";
    case "sermon":
      return "type-sermon";
    case "video":
      return "type-video";
    case "welcome":
      return "type-welcome";
    default:
      return "type-generic";
  }
}

export function extractYouTubeId(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return null;
  }

  const directId = trimmed.match(/^[A-Za-z0-9_-]{11}$/);
  if (directId) {
    return trimmed;
  }

  const patterns = [
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/watch\?[^#]*\bv=([A-Za-z0-9_-]{11})/,
    /youtube\.com\/.*[?&]v=([A-Za-z0-9_-]{11})/,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

export function youtubeEmbedUrl(videoId: string) {
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&playsinline=1&enablejsapi=1`;
}

export function storedFileDownloadUrl(fileId: string) {
  const apiBase = appApiBasePath().replace(/\/$/, "");
  const displayPrefix = typeof window !== "undefined" && isNetworkDisplayLocation(window.location) ? "/tv" : "";
  return `${apiBase}/v1${displayPrefix}/library/files/${fileId}/download`;
}

export function slideTextForItem(item: PlanItem, songs: Song[]) {
  const song = item.song_id ? songs.find((candidate) => candidate.id === item.song_id) : null;
  if (song?.lyrics) {
    return song.lyrics;
  }

  if (item.comment) {
    return item.comment;
  }

  return item.title;
}

export function buildPresentationSlides(
  items: PlanItem[],
  songs: Song[],
  renderedSlidesByFileId: Record<string, RenderedSlide[]> = {},
): PresentationSlide[] {
  return buildPresentationSections(items, songs, renderedSlidesByFileId).flatMap((section) => section.slides);
}

export function buildPresentationSections(
  items: PlanItem[],
  songs: Song[],
  renderedSlidesByFileId: Record<string, RenderedSlide[]> = {},
): PresentationSection[] {
  const individualSections = buildIndividualPresentationSections(items, songs, renderedSlidesByFileId);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const sectionById = new Map(individualSections.map((section) => [section.id, section]));
  const roots = individualSections
    .map((section) => itemById.get(section.id)!)
    .filter((item) => !item.parent_item_id || !itemById.has(item.parent_item_id));

  return roots.map((root) => {
    const rootSection = sectionById.get(root.id)!;
    const children = items
      .filter((item) => item.parent_item_id === root.id)
      .sort((left, right) => Number(left.sequence) - Number(right.sequence));
    const hasWelcomeStages = children.some((child) =>
      ["welcome_montage", "welcome_countdown", "welcome_seated"].includes(child.item_type),
    );
    const rootIsContentItem = Boolean(
      root.song_id ||
      root.comment?.trim() ||
      root.files?.some((file) => !file.content_type?.startsWith("image/")) ||
      (root.item_type === "pre_service" && !hasWelcomeStages),
    );
    const memberSections = [
      ...(children.length && !rootIsContentItem ? [] : [rootSection]),
      ...children.map((child) => sectionById.get(child.id)!).filter(Boolean),
    ];
    const sectionBackingAudioUrl = root.presentation_options?.backing_audio_id
      ? youtubeEmbedUrl(root.presentation_options.backing_audio_id)
      : undefined;
    return {
      ...rootSection,
      slides: memberSections.flatMap((member, memberIndex) => member.slides.map((slide, slideIndex) => ({
        ...slide,
        sectionId: root.id,
        sectionTitle: rootSection.title,
        // A section track owns the whole section. Keeping one URL and one
        // section-based player key prevents navigation between child items
        // from remounting YouTube and restarting the audio.
        youtubeAudioUrl: sectionBackingAudioUrl ?? slide.youtubeAudioUrl,
        stopBackingAudio: Boolean(itemById.get(slide.planItemId)?.presentation_options?.stop_backing_audio || (memberIndex === 0 && slideIndex === 0 && root.presentation_options?.stop_backing_audio)),
        autoPlayBackingAudio: Boolean(sectionBackingAudioUrl || itemById.get(slide.planItemId)?.presentation_options?.backing_audio_id),
        endAfterSection: Boolean(root.id === roots.slice(-1)[0]?.id && root.presentation_options?.end_after_section),
      }))),
    };
  });
}

function buildIndividualPresentationSections(
  items: PlanItem[],
  songs: Song[],
  renderedSlidesByFileId: Record<string, RenderedSlide[]> = {},
): PresentationSection[] {
  const orderedItems = [
    ...items.filter((item) => item.item_type !== "end"),
    ...items.filter((item) => item.item_type === "end"),
  ];

  return orderedItems.map((item) => {
    const song = item.song_id ? songs.find((candidate) => candidate.id === item.song_id) : null;
    const sectionTitle = song?.title ?? item.title;
    const sectionBase = { id: item.id, title: sectionTitle, itemType: item.item_type, plannedStart: item.planned_start };
    const normalizedItemType = item.item_type.trim().toLowerCase();
    const options = item.presentation_options ?? {};
    const presentationOptions = {
      youtubeAudioUrl: options.backing_audio_id ? youtubeEmbedUrl(options.backing_audio_id) : undefined,
      fitMode: options.fit_mode,
      overlayText: options.overlay_text,
      overlayMode: options.overlay_mode,
      overlayCountdownSeconds: options.overlay_countdown_seconds,
      overlayCountdownUntil: options.overlay_countdown_until,
      overlayPosition: options.overlay_position,
      overlaySize: options.overlay_size,
      overlayFontScale: options.overlay_font_scale,
      overlayFont: options.overlay_font,
      overlayPanelOpacity: options.overlay_panel_opacity,
      overlayBackgroundDim: options.overlay_background_dim,
      transition: options.transition,
      autoAdvanceSeconds: options.auto_advance ? (options.auto_advance_seconds ?? options.dwell_seconds) : undefined,
      dwellSeconds: options.dwell_seconds,
      displayTargets: options.display_targets,
    };
    const parent = items.find((candidate) => candidate.id === item.parent_item_id);
    const backgroundFile = [...(item.files ?? []), ...(parent?.files ?? [])]
      .find((file) => file.content_type?.startsWith("image/"));
    const textBackgroundImageUrl = backgroundFile ? storedFileDownloadUrl(backgroundFile.file_id) : undefined;
    const fillerImageUrls = (item.files ?? [])
      .filter((file) => file.content_type?.startsWith("image/"))
      .map((file) => storedFileDownloadUrl(file.file_id));
    const hasSectionContent = Boolean(
      item.comment?.trim() || song?.lyrics?.trim() || (item.files ?? []).some((file) => !file.content_type?.startsWith("image/")),
    );

    if (normalizedItemType === "pre_service" && !item.parent_item_id) {
      const montageImageUrls = (item.files ?? [])
        .filter((file) => file.content_type?.startsWith("image/"))
        .map((file) => storedFileDownloadUrl(file.file_id));
      return {
        ...sectionBase,
        slides: [{
          id: item.id,
          planItemId: item.id,
          sectionId: item.id,
          sectionTitle,
          title: sectionTitle,
          text: "",
          montageImageUrls: montageImageUrls.length ? montageImageUrls : [LCF_BACKGROUND_URL],
          montageRandom: item.montage_random,
          preServiceTimed: true,
          itemType: item.item_type,
          sequence: item.sequence,
          ...presentationOptions,
        }],
      };
    }

    if (["welcome_montage", "welcome_countdown", "welcome_seated"].includes(normalizedItemType)) {
      const preServiceStage = normalizedItemType === "welcome_montage"
        ? "montage" as const
        : normalizedItemType === "welcome_countdown"
          ? "countdown" as const
          : "complete" as const;
      return {
        ...sectionBase,
        slides: [{
          id: item.id,
          planItemId: item.id,
          sectionId: item.id,
          sectionTitle,
          title: sectionTitle,
          text: "",
          montageImageUrls: preServiceStage === "montage"
            ? (fillerImageUrls.length ? fillerImageUrls : [LCF_BACKGROUND_URL])
            : [LCF_BACKGROUND_URL],
          montageRandom: item.montage_random,
          preServiceStage: options.auto_advance ? undefined : preServiceStage,
          preServiceTimed: !options.auto_advance,
          itemType: item.item_type,
          sequence: item.sequence,
          ...presentationOptions,
        }],
      };
    }

    const deckSlides = (item.files ?? []).flatMap((file) =>
      (renderedSlidesByFileId[file.file_id] ?? []).map((slide) => {
        const originalIndex = slide.original_index ?? slide.index;
        const buildIndex = slide.build_index ?? 0;
        const buildCount = slide.build_count ?? 1;
        const buildSuffix = buildCount > 1 ? `.${buildIndex + 1}` : "";
        return {
          id: `${item.id}:${file.file_id}:${slide.index}`,
          planItemId: item.id,
          sectionId: item.id,
          sectionTitle,
          title: `${file.display_name} ${originalIndex}${buildSuffix}`,
          text: "",
          imageUrl: slide.image_url,
          renderedSlideIndex: slide.index,
          originalSlideIndex: originalIndex,
          buildIndex,
          buildCount,
          itemType: item.item_type,
          sequence: item.sequence,
          ...presentationOptions,
        };
      }),
    );

    if (deckSlides.length) {
      return { ...sectionBase, slides: deckSlides.map((slide) => ({ ...slide, ...presentationOptions })) };
    }

    if (item.item_type === "video") {
      const videoFile = (item.files ?? []).find((file) => file.content_type?.startsWith("video/"));
      const videoId = extractYouTubeId(item.comment ?? item.title);
      const slide = {
        id: item.id,
        planItemId: item.id,
        sectionId: item.id,
        sectionTitle,
        title: sectionTitle,
        text: videoFile || videoId ? "" : item.comment ?? item.title,
        videoId: videoId ?? undefined,
        videoProvider: videoFile ? ("file" as const) : videoId ? ("youtube" as const) : undefined,
        videoUrl: videoFile ? storedFileDownloadUrl(videoFile.file_id) : videoId ? youtubeEmbedUrl(videoId) : undefined,
        itemType: item.item_type,
        sequence: item.sequence,
        ...presentationOptions,
      };
      return { ...sectionBase, slides: [slide] };
    }

    if (item.item_type === "end") {
      return {
        ...sectionBase,
        slides: [{
          id: item.id,
          planItemId: item.id,
          sectionId: item.id,
          sectionTitle,
          title: sectionTitle,
          text: sectionTitle,
          backgroundImageUrl: LCF_BACKGROUND_URL,
          itemType: item.item_type,
          sequence: item.sequence,
          slideKind: "title" as const,
        }],
      };
    }

    if (song?.lyrics) {
      const songSlides = expandWorshipSlides(song.lyrics, song.sequence).flatMap(splitOversizedLyricSlide);
      if (songSlides.length) {
        const youtubeAudioId = extractYouTubeId(song.youtube_id);
        const titleSlide = {
          id: `${item.id}:title`,
          planItemId: item.id,
          sectionId: item.id,
          sectionTitle,
          title: sectionTitle,
          text: sectionTitle,
          itemType: item.item_type,
          sequence: item.sequence,
          slideKind: "title" as const,
          youtubeAudioId: youtubeAudioId ?? undefined,
          youtubeAudioUrl: youtubeAudioId ? youtubeEmbedUrl(youtubeAudioId) : undefined,
        };
        const slides = songSlides.map((text, sectionIndex) => {
          return {
            id: `${item.id}:${sectionIndex + 1}`,
            planItemId: item.id,
            sectionId: item.id,
            sectionTitle,
            title: `${sectionTitle} ${sectionIndex + 1}`,
            text,
            itemType: item.item_type,
            sequence: item.sequence,
            slideKind: "content" as const,
            youtubeAudioId: youtubeAudioId ?? undefined,
            youtubeAudioUrl: youtubeAudioId ? youtubeEmbedUrl(youtubeAudioId) : undefined,
          };
        });
        return { ...sectionBase, slides: [titleSlide, ...slides].map((slide) => ({ ...slide, textBackgroundImageUrl })) };
      }
    }

    const readingWithText = normalizedItemType === "reading" && Boolean(item.comment?.trim());
    const announcementText = normalizedItemType === "announcements"
      ? [item.comment, options.announcement_date, options.announcement_location, options.announcement_contact, options.announcement_url].filter(Boolean).join("\n")
      : null;
    const slide = {
      id: item.id,
      planItemId: item.id,
      sectionId: item.id,
      sectionTitle,
      title: sectionTitle,
      text: ["seating", "countdown"].includes(normalizedItemType) ? "" : announcementText || slideTextForItem(item, songs),
      backgroundImageUrl: !fillerImageUrls.length && !hasSectionContent && !["seating", "countdown"].includes(normalizedItemType)
          ? LCF_BACKGROUND_URL
          : undefined,
      textBackgroundImageUrl: readingWithText ? textBackgroundImageUrl : undefined,
      imageUrl: !readingWithText && fillerImageUrls.length === 1 ? fillerImageUrls[0] : undefined,
      montageImageUrls: !readingWithText && fillerImageUrls.length > 1 ? fillerImageUrls : undefined,
      montageRandom: item.montage_random,
      countdownSeconds: ["seating", "countdown"].includes(normalizedItemType) ? 300 : undefined,
      itemType: item.item_type,
      sequence: item.sequence,
      ...presentationOptions,
    };

    const readingPages = readingWithText ? bibleReadingPages(item) : [];
    return {
      ...sectionBase,
      slides: readingPages.length
        ? readingPages.map((page, index) => ({ ...slide, ...page, id: `${item.id}:reading:${index}`, title: page.bibleReference }))
        : [{ ...slide }],
    };
  });
}
