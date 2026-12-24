import { orderedWorshipSongs, worshipSectionItems, worshipSongInsertion } from "../worshipSections";
import { compactSongSlides } from "../compactSongSlides";
import { matchesSongLibraryFilters, songLibraryMetadata } from "../songLibraryFilters";
import { Archive, Plus, ChevronDown, ChevronUp, MonitorUp, Music2, Pencil, RefreshCw, RotateCcw, Trash2, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  createSong,
  createPlanHistoryEntry,
  createPlanItem,
  createPlan,
  deletePlan,
  deletePlanItem,
  deleteSong,
  deleteStashedWorshipSet,
  getPlan,
  getPlanHistory,
  getPlanTypes,
  getPlans,
  getSongs,
  getStashedWorshipSets,
  getMembers,
  getLivePresentationServices,
  getWorshipLeaderAssignments,
  getWorshipSetSuggestion,
  getWorshipSongUsage,
  parseGoogleDriveDeck,
  recordWorshipSuggestionRejection,
  restorePlan,
  restoreSong,
  runCustomProviderSearch,
  searchGoogleDriveFiles,
  selectCustomProviderMatch,
  updatePlan,
  updatePlanItem,
  movePlanItem,
  updateSong,
  setWorshipLeaderAssignment,
  type CustomProviderMatch,
  type CustomProviderSearchResult,
  type CustomProviderSelectResult,
  type GoogleDriveFile,
  type Member,
  type PlanHistoryEntry,
  type PlanHistorySnapshotItem,
  type ParsedSlideDeck,
  type PlanDetail,
  type PlanItem,
  type PlanSummary,
  type PlanType,
  type Song,
  type StashedWorshipSet,
  type WorshipSuggestedSong,
  type WorshipSongUsage,
  type WorshipLeaderAssignment,
} from "../api";
import { useDurableChange } from "../changePolling";
import { buildPresentationSections, suggestUniformSlideGroupFontCap } from "../presentation";
import { undoHistoryEntrySnapshot } from "../planHistory";
import { parseChordChart } from "../chordSheet";
import { showToast } from "../toast";
import { analyzeImportedSongSlides, analyzeWorshipText, buildLyricsFromSections, canonicalizeWorshipLyrics } from "../worshipText";
import { dateKey, explicitPlanningItemCount, isPlanEditingLocked, isWorshipSetPlan, preferredWorshipSetPlanId, worshipSetType } from "../worshipSets";
import { lastUsedLabel, worshipRoleLabel } from "../worshipSongMetadata";
import { reorderedWorshipSequences } from "../worshipOrdering";
import { calendarColors, calendarMarkers } from "../userCalendarStyle";
import { calendarDatesAround, effectiveLeaderIdForDate, sundayDatesAround, unavailabilityForRole, type SundayLeader } from "../leaderSchedule";
import { CalendarPopup } from "./CalendarPopup";
import { useConfirmationDialog } from "./ConfirmationDialog";
import { AutoFitSlideText } from "./AutoFitSlideText";
import { DateNavigator, formatNavigatorDate } from "./DateNavigator";
import { adjacentPlanningDate, defaultPlanningDate, mergePlannedDatesWithSundays } from "../planningDates";
import { LeaderAssignmentDialog } from "./LeaderAssignmentDialog";
import { MusicianLiveView } from "./MusicianLiveView";
import { WorshipLiveWorkspace } from "./WorshipLiveWorkspace";
import { SongEditorDialog } from "./SongEditorDialog";
import { songTagLabel } from "../songTags";
import { useEscapeClose } from "./useEscapeClose";

const SELECTED_WORSHIP_SET_SESSION_KEY = "cspot.selectedWorshipSetPlanId";
const WORSHIP_HISTORY_FOLDER = "LCF Cloud/Worship/Weekly Worship Slidedecks";

type WorshipHistoryPreview = {
  date: string;
  deck: ParsedSlideDeck;
  file: GoogleDriveFile;
  matchedSongs: Array<{ firstSlideIndex: number; song: Song }>;
  missingSongs: WorshipHistoryMissingSong[];
};

type WorshipHistoryMissingSong = {
  author: string | null;
  ccliNumber: string | null;
  firstSlideIndex: number;
  lastSlideIndex: number;
  license: string | null;
  lyrics: string;
  notes: string[];
  sequence: string | null;
  title: string;
};

interface WorshipBuilderViewProps {
  active?: boolean;
  isAdmin?: boolean;
  canShareMusicTiming?: boolean;
  canUseMixer?: boolean;
  canAccessAdminTools: boolean;
  canArchiveSong: boolean;
  canCreateSong: boolean;
  canDeletePlan: boolean;
  canEditSong: boolean;
  canEditPlan: boolean;
}

function formatServiceDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "No date"
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short", weekday: "short" });
}

function dateInputFromIso(value: string | null | undefined) {
  return dateKey(value);
}

function isoFromDateInput(value: string) {
  return `${value}T10:30:00.000Z`;
}

function longDateForInput(value: string) {
  const date = new Date(isoFromDateInput(value));
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric", weekday: "long" });
}

function suggestedWorshipSetTitle(value: string) {
  return `Worship Set ${longDateForInput(value)}`;
}

function nextSongSequence(items: PlanItem[]) {
  const highest = items.reduce((max, item) => Math.max(max, Number.parseFloat(item.sequence) || 0), 0);
  return (highest + 1).toFixed(2);
}

const sortedWorshipItems = orderedWorshipSongs;

function sequenceAfterSelected(items: PlanItem[], selectedItemId: string | null) {
  const worshipItems = sortedWorshipItems(items);
  const selectedIndex = selectedItemId ? worshipItems.findIndex((item) => item.id === selectedItemId) : -1;
  if (selectedIndex < 0) {
    return nextSongSequence(items);
  }

  const selectedSequence = Number.parseFloat(worshipItems[selectedIndex]?.sequence ?? "0") || 0;
  const nextSequence = Number.parseFloat(worshipItems[selectedIndex + 1]?.sequence ?? "");
  if (Number.isFinite(nextSequence)) {
    return ((selectedSequence + nextSequence) / 2).toFixed(2);
  }
  return (selectedSequence + 1).toFixed(2);
}

function compactSongTitle(song: Song) {
  return song.author ? `${song.title} · ${song.author}` : song.title;
}

function songLibraryStatusClass(song: Song) {
  const hasLyrics = Boolean(song.lyrics?.trim());
  const chordChart = parseChordChart(song.chords, song.lyrics).document;
  const hasKey = Boolean(chordChart.absoluteKey ?? chordChart.capoKey);
  const hasChords = chordChart.annotations.length > 0;
  if (!hasLyrics) {
    return "song-library-row-missing-lyrics";
  }
  if (!hasKey) {
    return "song-library-row-missing-key";
  }
  if (!hasChords) {
    return "song-library-row-missing-chords";
  }
  return "song-library-row-complete";
}

function normalizedTitle(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function songTitleKeys(song: Pick<Song, "alternate_title" | "title">) {
  return [song.title, song.alternate_title].filter(Boolean).map((value) => normalizedTitle(value!));
}

function cleanSlideTitle(value: string) {
  return value
    .replace(/\bsav\s+iou?r\b/gi, "saviour")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\s+(?:lyrics|song|worship)\s*$/i, "")
    .replace(/\s*[-–—]\s*(?:lyrics|song|worship)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function correctedDetectedSongTitle(value: string) {
  const normalized = normalizedTitle(value);
  if (normalized === "you are saviour" || normalized === "you are savior") {
    return "Lord Take Up Your Holy Throne";
  }
  return value;
}

function meaningfulSlideLines(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function titleFromSlide(slide: ParsedSlideDeck["slides"][number]) {
  const lines = meaningfulSlideLines(`${slide.title}\n${slide.text}`);
  const candidate = lines.find((line) => {
    const cleaned = cleanSlideTitle(line);
    const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
    return cleaned.length >= 4 && cleaned.length <= 70 && wordCount <= 7 && !/[.;:,]$/.test(cleaned);
  });

  return candidate ? correctedDetectedSongTitle(cleanSlideTitle(candidate)) : "";
}

function isProbablySongTitleSlide(slide: ParsedSlideDeck["slides"][number]) {
  const lines = meaningfulSlideLines(`${slide.title}\n${slide.text}`);
  const candidate = titleFromSlide(slide);
  if (!candidate || lines.length > 4) {
    return false;
  }

  const normalized = normalizedTitle(candidate);
  if (
    /^(welcome|sermon|reading|offering|communion|notices|announcements|prayer|closing|opening)$/i.test(candidate) ||
    /^(?:slide|page)\s+\d+$/i.test(candidate) ||
    /\b(?:john|genesis|exodus|psalm|psalms|matthew|mark|luke|romans|revelation)\s+\d+/i.test(candidate) ||
    normalized.includes("ccli") ||
    normalized.includes("copyright")
  ) {
    return false;
  }

  const lyricLookingLines = lines.filter((line) => line.split(/\s+/).length >= 6);
  const titleLineCount = lines.filter((line) => {
    const cleaned = cleanSlideTitle(line);
    return cleaned.length >= 4 && cleaned.split(/\s+/).filter(Boolean).length <= 7 && !/[.;:,]$/.test(cleaned);
  }).length;
  return titleLineCount > 0 && lyricLookingLines.length === 0;
}

function inferDeckDate(file: Pick<GoogleDriveFile, "name" | "modified_time">) {
  const numeric = file.name.match(/\b(20\d{2})[-_. ]?([01]?\d)[-_. ]?([0-3]?\d)\b/);
  if (numeric) {
    return `${numeric[1]}-${numeric[2].padStart(2, "0")}-${numeric[3].padStart(2, "0")}`;
  }

  const shortDate = file.name.match(/\b([0-3]?\d)[-_. /]([01]?\d)[-_. /](20\d{2}|\d{2})\b/);
  if (shortDate) {
    const year = shortDate[3].length === 2 ? `20${shortDate[3]}` : shortDate[3];
    return `${year}-${shortDate[2].padStart(2, "0")}-${shortDate[1].padStart(2, "0")}`;
  }

  return dateInputFromIso(file.modified_time);
}

function matchSongsInDeck(deck: ParsedSlideDeck, songs: Song[]) {
  const matched = new Map<string, { firstSlideIndex: number; song: Song }>();
  const searchableSlides = deck.slides.map((slide) => ({
    index: slide.index,
    text: normalizedTitle(`${slide.title}\n${slide.text}`),
  }));

  for (const song of songs) {
    const keys = songTitleKeys(song);
    const firstSlide = searchableSlides.find((slide) => keys.some((key) => key.length >= 5 && slide.text.includes(key)));
    if (firstSlide) {
      matched.set(song.id, { firstSlideIndex: firstSlide.index, song });
    }
  }

  return [...matched.values()].sort((left, right) => left.firstSlideIndex - right.firstSlideIndex);
}

function detectMissingSongsInDeck(deck: ParsedSlideDeck, songs: Song[]) {
  const existingTitleKeys = songs.flatMap(songTitleKeys).filter((key) => key.length >= 5);
  const titleSlides = deck.slides
    .filter(isProbablySongTitleSlide)
    .map((slide) => ({
      index: slide.index,
      slide,
      title: titleFromSlide(slide),
    }))
    .filter((entry) => entry.title);

  const seenTitles = new Set<string>();
  const missing: WorshipHistoryMissingSong[] = [];

  for (const [anchorIndex, anchor] of titleSlides.entries()) {
    const titleKey = normalizedTitle(anchor.title);
    if (seenTitles.has(titleKey)) {
      continue;
    }
    seenTitles.add(titleKey);

    const exists = existingTitleKeys.some((key) => titleKey === key || titleKey.includes(key) || key.includes(titleKey));
    if (exists) {
      continue;
    }

    const nextTitleSlide = titleSlides[anchorIndex + 1];
    const rangeSlides = deck.slides.filter((slide) => slide.index >= anchor.index && (!nextTitleSlide || slide.index < nextTitleSlide.index));
    const analysis = analyzeImportedSongSlides(rangeSlides.map((slide) => slide.text || slide.title), anchor.title);
    const lyrics = canonicalizeWorshipLyrics(buildLyricsFromSections(analysis.sections) || analysis.lyrics, analysis.sequence);
    const lyricWordCount = lyrics.split(/\s+/).filter(Boolean).length;
    if (!lyrics.trim() || (rangeSlides.length <= 2 && lyricWordCount < 12)) {
      continue;
    }

    missing.push({
      author: analysis.suggestions.author,
      ccliNumber: analysis.suggestions.ccliNumber,
      firstSlideIndex: anchor.index,
      lastSlideIndex: rangeSlides[rangeSlides.length - 1]?.index ?? anchor.index,
      license: analysis.suggestions.license,
      lyrics,
      notes: analysis.notes,
      sequence: analysis.sequence,
      title: analysis.suggestions.title ?? anchor.title,
    });
  }

  return missing;
}

export function WorshipBuilderView({ active = true, canUseMixer = false, isAdmin = false, canShareMusicTiming = isAdmin, canAccessAdminTools, canArchiveSong, canCreateSong, canDeletePlan, canEditSong, canEditPlan: hasPlanEditPermission }: WorshipBuilderViewProps) {
  const { confirm, confirmationDialog } = useConfirmationDialog();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [planTypes, setPlanTypes] = useState<PlanType[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [users, setUsers] = useState<Member[]>([]);
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [linkedServicePlan, setLinkedServicePlan] = useState<PlanDetail | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [setPickerOpen, setSetPickerOpen] = useState(false);
  const [setDraftDate, setSetDraftDate] = useState(() => defaultPlanningDate([]));
  const [leaderAssignments, setLeaderAssignments] = useState<WorshipLeaderAssignment[]>([]);
  const [leaderPickerDate, setLeaderPickerDate] = useState<string | null>(null);
  const [leaderSaving, setLeaderSaving] = useState(false);
  const [archivedSetUndo, setArchivedSetUndo] = useState<{
    id: string;
    title: string;
    replacementId: string;
    archivedServiceId?: string;
    replacementServiceId?: string;
  } | null>(null);
  const [archivedSongUndo, setArchivedSongUndo] = useState<{ id: string; title: string } | null>(null);
  const [query, setQuery] = useState("");
  const [bookSourceFilter, setBookSourceFilter] = useState("all");
  const [keyFilter, setKeyFilter] = useState("all");
  const [themeFilter, setThemeFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const [historyImportOpen, setHistoryImportOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [historyFiles, setHistoryFiles] = useState<GoogleDriveFile[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPreview, setHistoryPreview] = useState<WorshipHistoryPreview | null>(null);
  const [historyImporting, setHistoryImporting] = useState(false);
  const [historyBatchImporting, setHistoryBatchImporting] = useState(false);
  const [suggestionReviewOpen, setSuggestionReviewOpen] = useState(false);
  const [suggestedSongs, setSuggestedSongs] = useState<WorshipSuggestedSong[]>([]);
  const [includedSuggestionIds, setIncludedSuggestionIds] = useState<Set<string>>(new Set());
  const [suggestionRefreshing, setSuggestionRefreshing] = useState(false);
  const [suggestionCategory, setSuggestionCategory] = useState("general");
  const [songUsage, setSongUsage] = useState<Map<string, WorshipSongUsage>>(new Map());
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [songEditorMode, setSongEditorMode] = useState<"create" | "edit">("edit");
  const [newSongPromptOpen, setNewSongPromptOpen] = useState(false);
  const [customImportQuery, setCustomImportQuery] = useState("");
  const [customProviderLoading, setCustomProviderLoading] = useState(false);
  const [customProviderResult, setCustomProviderResult] = useState<CustomProviderSearchResult | null>(null);
  const [selectedCustomProviderMatchId, setSelectedCustomProviderMatchId] = useState<string | null>(null);
  const [customProviderSelection, setCustomProviderSelection] = useState<CustomProviderSelectResult | null>(null);
  const [customProviderSelectionLoading, setCustomProviderSelectionLoading] = useState(false);
  const [customProviderImporting, setCustomProviderImporting] = useState(false);
  const [customImportTargetSong, setCustomImportTargetSong] = useState<Song | null>(null);

  useEffect(() => {
    if (!archivedSongUndo) return;
    const timer = window.setTimeout(() => setArchivedSongUndo(null), 5000);
    return () => window.clearTimeout(timer);
  }, [archivedSongUndo]);
  const [editHistory, setEditHistory] = useState<PlanHistoryEntry[]>([]);
  const [editHistoryIndex, setEditHistoryIndex] = useState(0);
  const [editHistoryOpen, setEditHistoryOpen] = useState(false);
  const [editHistoryApplying, setEditHistoryApplying] = useState(false);
  const [historyTab, setHistoryTab] = useState<"history" | "stashes">("history");
  const [stashedSets, setStashedSets] = useState<StashedWorshipSet[]>([]);
  const [selectedStashId, setSelectedStashId] = useState<string | null>(null);
  const [reorderSaving, setReorderSaving] = useState(false);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [sectionEditor, setSectionEditor] = useState<{ id: string | null; title: string } | null>(null);
  const [sectionSaving, setSectionSaving] = useState(false);
  const [dragSongId, setDragSongId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"builder" | "live">("builder");
  const [serviceSlideshowLive, setServiceSlideshowLive] = useState(false);
  const [mobileBuilderPane, setMobileBuilderPane] = useState<"library" | "set">("set");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [expandedMobileSlideItemId, setExpandedMobileSlideItemId] = useState<string | null>(null);
  const [topbarSlot, setTopbarSlot] = useState<HTMLElement | null>(null);
  const setListRef = useRef<HTMLDivElement | null>(null);
  const slideReviewRef = useRef<HTMLElement | null>(null);
  const setItemRefs = useRef<Record<string, HTMLElement | null>>({});
  const slideGroupRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const loadRequestIdRef = useRef(0);
  const reorderSavingRef = useRef(false);

  useEffect(() => {
    if (!active) {
      setViewMode("builder");
      setSetPickerOpen(false);
    }
  }, [active]);

  const hasDismissiblePopup = suggestionReviewOpen || newSongPromptOpen || historyImportOpen || editHistoryOpen || Boolean(sectionEditor);
  useEscapeClose(hasDismissiblePopup, () => {
    if (sectionEditor && !sectionSaving) setSectionEditor(null);
    else if (suggestionReviewOpen) setSuggestionReviewOpen(false);
    else if (newSongPromptOpen) closeNewSongPrompt();
    else if (historyImportOpen) setHistoryImportOpen(false);
    else if (editHistoryOpen) setEditHistoryOpen(false);
  });
  useEffect(() => {
    if (!editHistoryOpen) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest(".worship-history-popover, .date-navigator-history")) setEditHistoryOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [editHistoryOpen]);

  const worshipSetPlans = useMemo(() => plans.filter(isWorshipSetPlan), [plans]);

  const worshipSetsByDate = useMemo(
    () => new Map(worshipSetPlans.map((worshipSet) => [dateInputFromIso(worshipSet.service_date), worshipSet])),
    [worshipSetPlans],
  );
  const leaderAssignmentsByDate = useMemo(() => {
    const assignments = new Map(
      worshipSetPlans
        .filter((worshipSet) => Boolean(worshipSet.leader_id))
        .map((worshipSet) => [dateInputFromIso(worshipSet.service_date), worshipSet.leader_id!] as const),
    );
    leaderAssignments.forEach((assignment) => assignments.set(assignment.service_date, assignment.leader_id));
    return assignments;
  }, [leaderAssignments, worshipSetPlans]);
  const worshipLeaders = useMemo(
    () =>
      users
        .filter((user) => user.active && (user.roles.includes("worship_leader") || user.approved_serving_areas.includes("worship")))
        .sort((left, right) => left.name.localeCompare(right.name)),
    [users],
  );
  const worshipRotationLeaders = useMemo<SundayLeader[]>(
    () => worshipLeaders.map((leader) => ({
        id: leader.id,
        name: leader.name,
        maxSundaysPerMonth: leader.worship_max_sundays_per_month,
        rotationMode: leader.serving_rotation_modes.worship ?? "auto",
        unavailable: unavailabilityForRole(leader.unavailable, "worship"),
      })),
    [worshipLeaders],
  );
  const worshipLeaderMarkers = useMemo(() => calendarMarkers(worshipLeaders), [worshipLeaders]);
  const worshipLeaderColors = useMemo(() => calendarColors(worshipLeaders), [worshipLeaders]);
  function worshipLeaderIdForDate(date: string) {
    return effectiveLeaderIdForDate(date, worshipRotationLeaders, leaderAssignmentsByDate);
  }
  const selectedWorshipLeaderId = plan ? worshipLeaderIdForDate(dateInputFromIso(plan.service_date)) : null;
  const selectedWorshipLeader = worshipLeaders.find((user) => user.id === selectedWorshipLeaderId) ?? null;
  const servicePlansByDate = useMemo(
    () => new Map(plans.filter((candidate) => !isWorshipSetPlan(candidate)).map((servicePlan) => [dateInputFromIso(servicePlan.service_date), servicePlan])),
    [plans],
  );
  const linkedServicePlanId = plan ? servicePlansByDate.get(dateInputFromIso(plan.service_date))?.id ?? null : null;

  useEffect(() => {
    let cancelled = false;
    if (viewMode !== "live" || !linkedServicePlanId) {
      setLinkedServicePlan(null);
      return undefined;
    }
    void getPlan(linkedServicePlanId)
      .then((servicePlan) => {
        if (!cancelled) setLinkedServicePlan(servicePlan);
      })
      .catch((error) => {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Could not load the linked service plan.");
      });
    return () => {
      cancelled = true;
    };
  }, [linkedServicePlanId, viewMode, plan?.items]);
  const completedPlanLocked = !canAccessAdminTools && isPlanEditingLocked(plan, planTypes, plans);
  const canEditPlan = hasPlanEditPermission && !completedPlanLocked;

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    async function refreshSlideshowStatus() {
      if (inFlight) return;
      if (!linkedServicePlanId) {
        if (!cancelled) setServiceSlideshowLive(false);
        return;
      }
      inFlight = true;
      try {
        const liveServices = await getLivePresentationServices();
        if (!cancelled) setServiceSlideshowLive(liveServices.some((service) => service.plan_id === linkedServicePlanId));
      } catch {
        if (!cancelled) setServiceSlideshowLive(false);
      } finally {
        inFlight = false;
      }
    }
    void refreshSlideshowStatus();
    const timer = window.setInterval(() => void refreshSlideshowStatus(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [linkedServicePlanId]);

  const allCalendarDates = useMemo(
    () => calendarDatesAround(setDraftDate || dateInputFromIso(new Date().toISOString())),
    [setDraftDate],
  );
  const sundayCalendarDates = useMemo(
    () => mergePlannedDatesWithSundays(
      sundayDatesAround(setDraftDate || dateInputFromIso(new Date().toISOString())),
      plans.filter((candidate) => candidate.item_count > 0).map((candidate) => dateInputFromIso(candidate.service_date)),
    ),
    [plans, setDraftDate],
  );
  function worshipCalendarItemCount(dateInput: string) {
    if (dateInputFromIso(plan?.service_date) === dateInput) return explicitPlanningItemCount(plan?.items ?? []);
    return worshipSetsByDate.get(dateInput)?.item_count ?? 0;
  }
  function worshipCalendarDay(dateInput: string) {
    const leaderId = worshipLeaderIdForDate(dateInput);
    return {
      date: dateInput,
      className: `${worshipCalendarItemCount(dateInput) > 0 ? "has-service" : ""} ${
        leaderId ? worshipLeaderColors.get(leaderId) ?? "" : ""
      }`.trim(),
      itemCount: worshipCalendarItemCount(dateInput),
      itemLabel: "set item",
    };
  }

  const worshipItems = useMemo(
    () => sortedWorshipItems(plan?.items ?? []),
    [plan],
  );

  useEffect(() => { setSelectedSectionId(null); setSectionEditor(null); }, [plan?.id]);
  const setSections = useMemo(() => worshipSectionItems(plan?.items ?? []), [plan?.items]);
  const sectionGroups = [{ section: null as PlanItem | null, items: worshipItems.filter(item => !item.parent_item_id || !setSections.some(section => section.id === item.parent_item_id)) }, ...setSections.map(section => ({ section, items: worshipItems.filter(item => item.parent_item_id === section.id) }))];

  const worshipSections = useMemo(
    () =>
      buildPresentationSections(worshipItems, songs).map((section) => ({
        ...section,
        slides: section.slides.filter((slide) => slide.slideKind !== "title"),
      })),
    [songs, worshipItems],
  );
  const selectedWorshipSection = useMemo(
    () => worshipSections.find((section) => section.id === selectedItemId) ?? worshipSections[0] ?? null,
    [selectedItemId, worshipSections],
  );
  const mobilePreviewFontCap = useMemo(
    () => suggestUniformSlideGroupFontCap(worshipSections.flatMap((section) => section.slides.map((slide) => slide.text)), true),
    [worshipSections],
  );

  const libraryMetadata = useMemo(() => new Map(songs.map((song) => [song.id, songLibraryMetadata(song)])), [songs]);
  const filterOptions = useMemo(() => {
    const entries = [...libraryMetadata.values()];
    const sorted = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
    return { keys: sorted(entries.map((entry) => entry.key)), themes: sorted(entries.flatMap((entry) => entry.themes)), sources: sorted(entries.map((entry) => entry.source)) };
  }, [libraryMetadata]);
  const filteredSongs = useMemo(() => songs.filter((song) => matchesSongLibraryFilters(song, libraryMetadata.get(song.id)!, {
    query, key: keyFilter, theme: themeFilter, source: bookSourceFilter,
  })), [songs, libraryMetadata, query, keyFilter, themeFilter, bookSourceFilter]);
  const hasLibraryFilters = Boolean(query || keyFilter !== "all" || themeFilter !== "all" || bookSourceFilter !== "all");
  function clearLibraryFilters() {
    setQuery("");
    setKeyFilter("all");
    setThemeFilter("all");
    setBookSourceFilter("all");
  }

  const selectedCustomProviderMatch =
    customProviderResult?.matches.find((match) => match.id === selectedCustomProviderMatchId) ?? null;

  function findDuplicateSong(title: string) {
    const titleKey = normalizedTitle(title);
    if (!titleKey) {
      return null;
    }
    return songs.find((song) => songTitleKeys(song).some((key) => key === titleKey || key.includes(titleKey) || titleKey.includes(key))) ?? null;
  }

  function snapshotWorshipItems(items: PlanItem[]): PlanHistorySnapshotItem[] {
    return sortedWorshipItems(items).map((item) => ({
      id: item.id,
      parent_item_id: item.parent_item_id ?? null,
      item_type: item.item_type,
      sequence: item.sequence,
      title: item.title,
      planned_start: item.planned_start,
      comment: item.comment,
      key_signature: item.key_signature,
      song_id: item.song_id,
    }));
  }

  function formatHistoryTime(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return date.toLocaleString(undefined, { day: "numeric", hour: "2-digit", minute: "2-digit", month: "short" });
  }

  function formatStashTime(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }

  function formatHistoryLabel(label: string) {
    return label.replace(/^(?:(?:reverting|restoring|restored)\s+)+/gi, "").replace(/^adding\s+/i, "Added ").replace(/^removing\s+/i, "Removed ").replace(/^moving\s+/i, "Moved ").replace(/^importing\s+/i, "Imported ").replace(/^editing\s+/i, "Edited ").replace(/^archiving\s+/i, "Archived ");
  }

  async function recordSetHistory(planId: string, label: string, before: PlanHistorySnapshotItem[], after: PlanHistorySnapshotItem[], affected: string) {
    try {
      const entry = await createPlanHistoryEntry(planId, { label, before, after, affected, change_type: "plan_items", restorable: true });
      setEditHistory((current) => [...current, entry]);
      setEditHistoryIndex((current) => current + 1);
    } catch (error) {
      setMessage(error instanceof Error ? `Saved change, but history was not recorded: ${error.message}` : "Saved change, but history was not recorded.");
    }
  }

  async function applyWorshipSetSnapshot(targetPlanId: string, targetItems: PlanHistorySnapshotItem[]) {
    const latestPlan = await getPlan(targetPlanId);
    const currentItems = sortedWorshipItems(latestPlan.items);
    const targetById = new Map(targetItems.map((item) => [item.id, item]));
    const targetBySongId = new Map(targetItems.flatMap((item) => (item.song_id ? [[item.song_id, item] as const] : [])));

    const matchedTargetIds = new Set<string>();
    const matchedCurrentIds = new Set<string>();

    for (const current of currentItems) {
      const target = targetById.get(current.id) ?? (current.song_id ? targetBySongId.get(current.song_id) : undefined);
      if (!target) {
        await deletePlanItem(current.id);
        continue;
      }
      matchedTargetIds.add(target.id);
      matchedCurrentIds.add(current.id);
      await updatePlanItem(current.id, {
        parent_item_id: latestPlan.items.some(item => item.id === target.parent_item_id && !item.parent_item_id) ? target.parent_item_id : null,
        item_type: target.item_type,
        sequence: target.sequence,
        title: target.title,
        planned_start: target.planned_start,
        comment: target.comment,
        key_signature: target.key_signature,
        song_id: target.song_id,
      });
    }

    for (const target of targetItems) {
      if (matchedTargetIds.has(target.id)) {
        continue;
      }
      const currentBySong = target.song_id ? currentItems.find((item) => item.song_id === target.song_id && !matchedCurrentIds.has(item.id)) : undefined;
      if (currentBySong) {
        matchedCurrentIds.add(currentBySong.id);
        matchedTargetIds.add(target.id);
        await updatePlanItem(currentBySong.id, {
          parent_item_id: latestPlan.items.some(item => item.id === target.parent_item_id && !item.parent_item_id) ? target.parent_item_id : null,
          item_type: target.item_type,
          sequence: target.sequence,
          title: target.title,
          planned_start: target.planned_start,
          comment: target.comment,
          key_signature: target.key_signature,
          song_id: target.song_id,
        });
        continue;
      }
      await createPlanItem(targetPlanId, {
        parent_item_id: latestPlan.items.some(item => item.id === target.parent_item_id && !item.parent_item_id) ? target.parent_item_id : null,
        item_type: target.item_type,
        sequence: target.sequence,
        title: target.title,
        planned_start: target.planned_start,
        comment: target.comment,
        key_signature: target.key_signature,
        song_id: target.song_id,
      });
    }

    await load(targetPlanId);
  }

  async function jumpSetHistory(targetIndex: number) {
    if (!plan || editHistoryApplying || targetIndex === editHistoryIndex) {
      return;
    }
    const restorableHistory = editHistory.filter((entry) => entry.restorable && entry.entity_type !== "song" && entry.after.length > 0);
    const boundedIndex = Math.max(0, Math.min(restorableHistory.length, targetIndex));
    setEditHistoryApplying(true);
    try {
      const entry = restorableHistory[boundedIndex < editHistoryIndex ? boundedIndex : boundedIndex - 1];
      const targetSnapshot = boundedIndex < editHistoryIndex ? entry?.before : entry?.after;
      if (!targetSnapshot) {
        return;
      }
      const before = snapshotWorshipItems((await getPlan(plan.id)).items);
      await applyWorshipSetSnapshot(plan.id, targetSnapshot);
      const after = snapshotWorshipItems((await getPlan(plan.id)).items);
      await recordSetHistory(
        plan.id,
        boundedIndex < editHistoryIndex ? `reverting "${entry.label}"` : `restoring "${entry.label}"`,
        before,
        after,
        entry.affected ?? entry.label,
      );
      setMessage(boundedIndex < editHistoryIndex ? `Reverted ${entry.label}.` : `Restored ${entry.label}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update worship set history.");
    } finally {
      setEditHistoryApplying(false);
    }
  }

  async function restoreSetHistory(targetIndex: number) {
    if (targetIndex === editHistoryIndex) return;
    const confirmed = await confirm({
      confirmLabel: "Restore version",
      message: "Restore the worship set to this point in time? Changes between then and now will be unwound, and this restore will be recorded in history.",
      title: "Restore Worship Set Version",
    });
    if (confirmed) await jumpSetHistory(targetIndex);
  }

  async function undoSetHistoryEntry(entry: PlanHistoryEntry) {
    if (!plan || !entry.restorable || editHistoryApplying) return;
    setEditHistoryApplying(true);
    try {
      if (entry.entity_type === "song" && entry.entity_id) {
        if (entry.change_type === "song_archive") await restoreSong(entry.entity_id);
        else await updateSong(entry.entity_id, (entry.data_before ?? {}) as Parameters<typeof updateSong>[1]);
        await load(plan.id);
        setMessage(`Undid only: ${formatHistoryLabel(entry.label)}.`);
        return;
      }
      const current = await getPlan(plan.id);
      const before = snapshotWorshipItems(current.items);
      const target = undoHistoryEntrySnapshot(before, entry);
      await applyWorshipSetSnapshot(plan.id, target);
      const after = snapshotWorshipItems((await getPlan(plan.id)).items);
      await recordSetHistory(plan.id, `Undid ${formatHistoryLabel(entry.label)}`, before, after, entry.affected ?? entry.label);
      setMessage(`Undid only: ${formatHistoryLabel(entry.label)}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not undo this worship set change.");
    } finally {
      setEditHistoryApplying(false);
    }
  }

  async function openEditHistory() {
    if (!plan || editHistoryApplying) {
      return;
    }
    if (editHistoryOpen) {
      setEditHistoryOpen(false);
      return;
    }
    try {
      const [nextHistory, nextStashes] = await Promise.all([getPlanHistory(plan.id), getStashedWorshipSets()]);
      setEditHistory(nextHistory);
      setStashedSets(nextStashes);
      setSelectedStashId((current) => nextStashes.some((stash) => stash.id === current) ? current : nextStashes[0]?.id ?? null);
      setEditHistoryIndex(nextHistory.filter((entry) => entry.restorable && entry.entity_type !== "song" && entry.after.length > 0).length);
      setEditHistoryOpen(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load worship set history.");
    }
  }

  async function load(targetPlanId?: string, silent = false) {
    const requestId = ++loadRequestIdRef.current;
    if (!silent) setLoading(true);
    try {
      const [nextPlans, nextSongs, nextPlanTypes, nextUsers, nextLeaderAssignments, nextSongUsage] = await Promise.all([
        getPlans(),
        getSongs(),
        getPlanTypes(),
        getMembers(),
        getWorshipLeaderAssignments(),
        getWorshipSongUsage(),
      ]);
      const nextWorshipPlans = nextPlans.filter(isWorshipSetPlan);
      const preferredPlanId = preferredWorshipSetPlanId(nextWorshipPlans);
      const defaultSetDate = dateInputFromIso(
        nextWorshipPlans.find((candidate) => candidate.id === preferredPlanId)?.service_date,
      ) || defaultPlanningDate([]);
      const requestedPlanId =
        targetPlanId !== undefined
          ? targetPlanId
          : sessionStorage.getItem(SELECTED_WORSHIP_SET_SESSION_KEY) || selectedPlanId;
      const requestedPlan = nextWorshipPlans.find((candidate) => candidate.id === requestedPlanId);
      const requestedPlanIsUsable =
        targetPlanId !== undefined || (requestedPlan?.id === preferredPlanId && dateInputFromIso(requestedPlan.service_date) === defaultSetDate);
      const resolvedPlanId = requestedPlan && requestedPlanIsUsable
        ? requestedPlanId
        : preferredPlanId;
      const nextPlan = resolvedPlanId ? await getPlan(resolvedPlanId) : null;
      const nextHistory = resolvedPlanId ? await getPlanHistory(resolvedPlanId) : [];
      if (requestId !== loadRequestIdRef.current) return;
      const nextWorshipItems = sortedWorshipItems(nextPlan?.items ?? []);
      setPlans(nextPlans);
      setSongs(nextSongs);
      setUsers(nextUsers);
      setPlanTypes(nextPlanTypes);
      setLeaderAssignments(nextLeaderAssignments);
      setSongUsage(new Map(nextSongUsage.map((usage) => [usage.song_id, usage])));
      setSelectedPlanId(resolvedPlanId);
      if (resolvedPlanId) {
        sessionStorage.setItem(SELECTED_WORSHIP_SET_SESSION_KEY, resolvedPlanId);
      } else {
        sessionStorage.removeItem(SELECTED_WORSHIP_SET_SESSION_KEY);
      }
      setPlan(nextPlan);
      setSetDraftDate(nextPlan ? dateInputFromIso(nextPlan.service_date) : defaultSetDate);
      setEditHistory(nextHistory);
      setEditHistoryIndex(nextHistory.filter((entry) => entry.restorable).length);
      setEditHistoryOpen(false);
      setSelectedItemId((current) =>
        current && nextWorshipItems.some((item) => item.id === current) ? current : selectedSectionId && nextPlan?.items.some(item => item.id === selectedSectionId) ? null : nextWorshipItems[0]?.id ?? null,
      );
      setMessage(null);
    } catch (error) {
      if (requestId !== loadRequestIdRef.current) return;
      setMessage(error instanceof Error ? error.message : "Could not load worship builder.");
    } finally {
      if (!silent && requestId === loadRequestIdRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useDurableChange(() => {
    void load(selectedPlanId, true);
  }, active, ["planning", "music", "identity"]);

  useEffect(() => {
    setTopbarSlot(document.getElementById("workspace-topbar-slot"));
  }, []);

  useEffect(() => {
    if (!message) {
      return;
    }
    showToast(message);
    const timer = window.setTimeout(() => setMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!selectedItemId) {
      return;
    }
    setItemRefs.current[selectedItemId]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    slideGroupRefs.current[selectedItemId]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedItemId, worshipSections]);

  async function selectPlan(planId: string) {
    const requestId = ++loadRequestIdRef.current;
    setLoading(true);
    try {
      const [nextPlan, nextHistory] = await Promise.all([getPlan(planId), getPlanHistory(planId)]);
      if (requestId !== loadRequestIdRef.current) return;
      const nextItems = sortedWorshipItems(nextPlan.items);
      setSelectedPlanId(planId);
      sessionStorage.setItem(SELECTED_WORSHIP_SET_SESSION_KEY, planId);
      setPlan(nextPlan);
      setSetDraftDate(dateInputFromIso(nextPlan.service_date));
      setEditHistory(nextHistory);
      setEditHistoryIndex(nextHistory.filter((entry) => entry.restorable).length);
      setEditHistoryOpen(false);
      setSelectedItemId((current) => current && nextItems.some((item) => item.id === current) ? current : nextItems[0]?.id ?? null);
      setMessage(null);
    } catch (error) {
      if (requestId === loadRequestIdRef.current) setMessage(error instanceof Error ? error.message : "Could not load worship set.");
    } finally {
      if (requestId === loadRequestIdRef.current) setLoading(false);
    }
  }

  async function stepWorshipSet(direction: "next" | "previous") {
    const currentDate = dateInputFromIso(plan?.service_date) || setDraftDate;
    const targetDate = adjacentPlanningDate(
      currentDate,
      direction,
      plans
        .filter((candidate) => candidate.item_count > 0)
        .map((candidate) => dateInputFromIso(candidate.service_date)),
    );
    if (targetDate) await openSetDate(targetDate);
  }

  function openSetPicker() {
    const draftDate = dateInputFromIso(plan?.service_date) || dateInputFromIso(new Date().toISOString());
    setSetDraftDate(draftDate);
    setSetPickerOpen(true);
  }

  async function assignWorshipLeader(leaderId: string | null) {
    if (!leaderPickerDate) return;
    if (!canEditPlan) {
      setMessage("Only worship team members and leaders can assign worship leaders.");
      return;
    }
    setLeaderSaving(true);
    try {
      await setWorshipLeaderAssignment(leaderPickerDate, leaderId);
      const matchingPlan = worshipSetsByDate.get(leaderPickerDate);
      if (matchingPlan) {
        await updatePlan(matchingPlan.id, { leader_id: leaderId });
      }
      await load(plan?.id);
      setMessage(leaderId ? "Worship leader assigned." : "Automatic worship rotation restored.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save worship leader assignment.");
    } finally {
      setLeaderSaving(false);
    }
  }

  async function swapWorshipLeaders(targetDate: string) {
    if (!leaderPickerDate || targetDate === leaderPickerDate) return;
    const sourceLeaderId = worshipLeaderIdForDate(leaderPickerDate);
    const targetLeaderId = worshipLeaderIdForDate(targetDate);
    if (!sourceLeaderId || !targetLeaderId) return;
    setLeaderSaving(true);
    try {
      await Promise.all([
        setWorshipLeaderAssignment(leaderPickerDate, targetLeaderId),
        setWorshipLeaderAssignment(targetDate, sourceLeaderId),
      ]);
      const sourcePlan = worshipSetsByDate.get(leaderPickerDate);
      const targetPlan = worshipSetsByDate.get(targetDate);
      await Promise.all([
        sourcePlan ? updatePlan(sourcePlan.id, { leader_id: targetLeaderId }) : Promise.resolve(null),
        targetPlan ? updatePlan(targetPlan.id, { leader_id: sourceLeaderId }) : Promise.resolve(null),
      ]);
      await load(plan?.id);
      setMessage("Worship leaders swapped.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not swap worship leaders.");
    } finally {
      setLeaderSaving(false);
    }
  }

  async function openSetDate(dateInput: string) {
    const existing = worshipSetsByDate.get(dateInput);
    if (existing) {
      await selectPlan(existing.id);
      setSetPickerOpen(false);
      return;
    }
    if (!canEditPlan) {
      setMessage("Only worship team members and leaders can prepare worship sets.");
      return;
    }
    const planType = worshipSetType(planTypes);
    if (!planType) {
      setMessage("Worship Sets are temporarily unavailable. Ask an administrator to update and restart the app.");
      return;
    }
    setSetPickerOpen(false);
    try {
      const saved = await createPlan({
        plan_type_id: planType.id,
        service_date: isoFromDateInput(dateInput),
        title: suggestedWorshipSetTitle(dateInput),
        subtitle: null,
        leader_id: null,
        teacher_id: null,
        status: "draft",
        info: null,
      });
      await absorbServiceSongsIntoWorshipSet(saved, dateInput);
      await load(saved.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open this worship set date.");
    }
  }

  async function absorbServiceSongsIntoWorshipSet(worshipSet: PlanDetail, dateInput: string) {
    const matchingService = servicePlansByDate.get(dateInput);
    if (!matchingService) {
      return;
    }

    const servicePlan = await getPlan(matchingService.id);
    const serviceSongs = sortedWorshipItems(servicePlan.items);
    if (!serviceSongs.length) {
      return;
    }

    const targetSet = await getPlan(worshipSet.id);
    const existingSongIds = new Set(targetSet.items.map((item) => item.song_id).filter(Boolean));
    for (const item of serviceSongs) {
      if (!existingSongIds.has(item.song_id)) {
        await createPlanItem(targetSet.id, {
          item_type: "song",
          sequence: item.sequence,
          title: item.title,
          comment: item.comment,
          key_signature: item.key_signature,
          song_id: item.song_id,
        });
        existingSongIds.add(item.song_id);
      }
      await deletePlanItem(item.id);
    }
  }

  async function stashSelectedWorshipSet(options: { confirmFirst?: boolean; successMessage?: boolean } = {}) {
    if (!plan || !canDeletePlan) {
      return null;
    }

    const archived = { id: plan.id, title: plan.title, serviceDate: dateInputFromIso(plan.service_date) };
    if (options.confirmFirst !== false) {
      const confirmed = await confirm({
        confirmLabel: "Stash set",
        message: `Stash worship set “${plan.title}”? The current date will be left with a fresh empty set.`,
        title: "Stash Worship Set",
      });
      if (!confirmed) return null;
    }

    try {
      await deletePlan(plan.id);
      const planType = worshipSetType(planTypes);
      if (!planType) throw new Error("Worship Sets are temporarily unavailable.");
      const replacement = await createPlan({
        plan_type_id: planType.id,
        service_date: isoFromDateInput(archived.serviceDate),
        title: suggestedWorshipSetTitle(archived.serviceDate),
        subtitle: null,
        leader_id: null,
        teacher_id: null,
        status: "draft",
        info: null,
      });
      let archivedServiceId: string | undefined;
      let replacementServiceId: string | undefined;
      const linkedService = servicePlansByDate.get(archived.serviceDate);
      if (linkedService) {
        const service = await getPlan(linkedService.id);
        const serviceType = planTypes.find((type) => type.id === service.plan_type_id);
        const defaults = serviceType?.default_outline ?? [];
        const containsOnlyTemplate = Boolean(defaults.length) && service.items.every((item) => (
          !item.parent_item_id
          && !item.song_id
          && !item.files.length
          && defaults.some((entry) => entry.item_type === item.item_type || entry.title === item.title)
        ));
        if (containsOnlyTemplate) {
          await deletePlan(service.id);
          const emptyService = await createPlan({
            plan_type_id: service.plan_type_id,
            service_date: service.service_date,
            title: service.title,
            subtitle: service.subtitle,
            leader_id: service.leader_id,
            teacher_id: service.teacher_id,
            status: service.status,
            info: service.info,
          });
          archivedServiceId = service.id;
          replacementServiceId = emptyService.id;
        }
      }
      setArchivedSetUndo({ id: archived.id, title: archived.title, replacementId: replacement.id, archivedServiceId, replacementServiceId });
      setSetPickerOpen(false);
      await load(replacement.id);
      if (options.successMessage !== false) setMessage("Worship set stashed.");
      return replacement;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not stash worship set.");
      return null;
    }
  }

  async function applyStashedWorshipSet(stash: StashedWorshipSet) {
    if (!plan || !canDeletePlan || editHistoryApplying) return;
    const targetDate = longDateForInput(dateInputFromIso(plan.service_date));
    const songsToApply = sortedWorshipItems(stash.items);
    const confirmed = await confirm({
      confirmLabel: "Apply set",
      message: `Stash the current set, then apply ${songsToApply.length} song${songsToApply.length === 1 ? "" : "s"} from “${stash.title}” to ${targetDate}?`,
      title: "Apply Stashed Set",
    });
    if (!confirmed) return;
    // Confirming happens in a portal outside the history popover, so the
    // outside-click handler sees it as a dismissal. Restore the stash browser;
    // only the deleted stash preview should close.
    setEditHistoryOpen(true);
    setHistoryTab("stashes");
    setEditHistoryApplying(true);
    try {
      const replacement = await stashSelectedWorshipSet({ confirmFirst: false, successMessage: false });
      if (!replacement) return;
      const before: PlanHistorySnapshotItem[] = [];
      const sourceSnapshot = snapshotWorshipItems(songsToApply);
      await applyWorshipSetSnapshot(replacement.id, sourceSnapshot);
      const applied = await getPlan(replacement.id);
      const after = snapshotWorshipItems(applied.items);
      await recordSetHistory(replacement.id, `applying stashed set “${stash.title}”`, before, after, stash.title);
      await load(replacement.id);
      setMessage(`Applied “${stash.title}”; the previous set was stashed.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not apply the stashed worship set.");
    } finally {
      setEditHistoryApplying(false);
    }
  }

  async function removeStashedWorshipSet(stash: StashedWorshipSet) {
    if (!canDeletePlan || editHistoryApplying) return;
    const confirmed = await confirm({
      confirmLabel: "Delete stash",
      message: `Permanently delete the stashed worship set “${stash.title}”? This cannot be undone.`,
      title: "Delete Stashed Set",
      tone: "danger",
    });
    if (!confirmed) return;
    setEditHistoryApplying(true);
    try {
      await deleteStashedWorshipSet(stash.id);
      const remaining = stashedSets.filter((candidate) => candidate.id !== stash.id);
      setStashedSets(remaining);
      setSelectedStashId(null);
      setMessage(`Deleted stash “${stash.title}”.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the stashed worship set.");
    } finally {
      setEditHistoryApplying(false);
    }
  }

  async function undoArchivedWorshipSet() {
    if (!archivedSetUndo) return;
    try {
      await deletePlan(archivedSetUndo.replacementId);
      if (archivedSetUndo.replacementServiceId) await deletePlan(archivedSetUndo.replacementServiceId);
      if (archivedSetUndo.archivedServiceId) await restorePlan(archivedSetUndo.archivedServiceId);
      const restored = await restorePlan(archivedSetUndo.id);
      setArchivedSetUndo(null);
      await load(restored.id);
      setMessage("Worship set restored.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not restore worship set.");
    }
  }

  async function addSong(song: Song) {
    if (!plan || !canEditPlan) {
      return;
    }
    if (worshipItems.some((item) => item.song_id === song.id)) {
      setMessage(`"${song.title}" is already in this worship set.`);
      return;
    }

    try {
      const targetPlanId = plan.id;
      const before = snapshotWorshipItems(plan.items);
      const createdItem = await createPlanItem(targetPlanId, {
        item_type: "song",
        ...worshipSongInsertion(plan.items, selectedItemId, selectedSectionId),
        title: song.title,
        comment: null,
        key_signature: null,
        song_id: song.id,
      });
      await recordSetHistory(targetPlanId, `adding "${song.title}"`, before, snapshotWorshipItems([...plan.items, createdItem]), song.title);
      await load(targetPlanId);
      setMobileBuilderPane("set");
      setMessage(`Added "${song.title}" after the selected song.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add song.");
    }
  }

  async function suggestWorshipSet() {
    if (!plan || !canEditPlan) {
      return;
    }

    setSuggesting(true);
    try {
      const suggestion = await getWorshipSetSuggestion(5);
      const existingSongIds = new Set(worshipItems.flatMap((item) => (item.song_id ? [item.song_id] : [])));
      const songsToAdd = suggestion.songs.filter((entry) => !existingSongIds.has(entry.song.id));
      setSuggestedSongs(songsToAdd);
      setIncludedSuggestionIds(new Set(songsToAdd.map((entry) => entry.song.id)));
      setSuggestionReviewOpen(true);
      setMessage(songsToAdd.length ? "Review the suggested worship set before adding it." : "No new suggestion found outside the songs already in this set.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not suggest a worship set.");
    } finally {
      setSuggesting(false);
    }
  }

  function suggestionSlot(index: number, count: number) {
    if (index === 0) return "opener";
    if (index === count - 1) return "closer";
    return "middle";
  }

  function usageLabel(songId: string | null) {
    const usage = songId ? songUsage.get(songId) : null;
    return lastUsedLabel(usage?.last_used);
  }

  async function replaceWorshipItems(itemsToReplace: PlanItem[]) {
    if (!plan || !itemsToReplace.length) return 0;
    const before = snapshotWorshipItems(plan.items);
    const blockedSongIds = new Set(worshipItems.flatMap((item) => item.song_id ? [item.song_id] : []));
    let replacementCount = 0;
    for (const item of itemsToReplace) {
      if (item.song_id) blockedSongIds.delete(item.song_id);
      const index = worshipItems.findIndex((candidate) => candidate.id === item.id);
      const slot = suggestionSlot(Math.max(index, 0), worshipItems.length);
      if (item.song_id) {
        await recordWorshipSuggestionRejection(item.song_id, slot);
      }
      const replacement = await suggestionReplacementForSlot(
        slot,
        blockedSongIds,
      );
      if (!replacement) continue;
      await updatePlanItem(item.id, {
        item_type: "song",
        title: replacement.song.title,
        comment: `${replacement.slot}: ${replacement.reason}`,
        key_signature: null,
        song_id: replacement.song.id,
      });
      replacementCount += 1;
    }
    if (replacementCount) {
      const updated = await getPlan(plan.id);
      await recordSetHistory(
        plan.id,
        `swapping ${replacementCount} suggested song${replacementCount === 1 ? "" : "s"}`,
        before,
        snapshotWorshipItems(updated.items),
        `${replacementCount} song${replacementCount === 1 ? "" : "s"} swapped`,
      );
      await load(plan.id);
    }
    return replacementCount;
  }

  async function suggestInlineWorshipSet() {
    if (!plan || !canEditPlan || suggesting || worshipItems.length) return;
    setSuggesting(true);
    try {
      const suggestion = await getWorshipSetSuggestion(
        5,
        [],
        suggestionCategory === "general" ? [] : [suggestionCategory],
      );
      const before = snapshotWorshipItems(plan.items);
      const createdItems: PlanItem[] = [];
      let sequence = 1;
      for (const entry of suggestion.songs.slice(0, 5)) {
        createdItems.push(await createPlanItem(plan.id, {
          item_type: "song",
          sequence: sequence.toFixed(2),
          parent_item_id: plan.items.find(item => item.id === selectedItemId)?.parent_item_id ?? selectedSectionId,
          title: entry.song.title,
          comment: `${entry.slot}: ${entry.reason}`,
          key_signature: null,
          song_id: entry.song.id,
        }));
        sequence += 1;
      }
      await recordSetHistory(plan.id, "adding five suggested songs", before, snapshotWorshipItems([...plan.items, ...createdItems]), `${createdItems.length} songs added`);
      await load(plan.id);
      setMessage(`Added ${createdItems.length} suggested songs.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not suggest this worship set.");
    } finally {
      setSuggesting(false);
    }
  }

  async function swapWorshipItem(item: PlanItem) {
    if (suggestionRefreshing) return;
    setSuggestionRefreshing(true);
    try {
      const count = await replaceWorshipItems([item]);
      setMessage(count ? "Song suggestion swapped." : "No fresh suggestion found.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not swap this song.");
    } finally {
      setSuggestionRefreshing(false);
    }
  }

  async function suggestionReplacementForSlot(slot: string, blockedSongIds: Set<string>) {
    let attempts = 0;
    while (attempts < 4) {
      attempts += 1;
      const suggestion = await getWorshipSetSuggestion(
        8,
        Array.from({ length: 8 }, () => slot),
        suggestionCategory === "general" ? [] : [suggestionCategory],
      );
      for (const entry of suggestion.songs) {
        if (blockedSongIds.has(entry.song.id)) {
          continue;
        }
        blockedSongIds.add(entry.song.id);
        return entry;
      }
    }
    return null;
  }

  async function suggestionReplacements(slots: string[], blockedSongIds: Set<string>) {
    const replacements: Array<WorshipSuggestedSong | null> = [];
    for (const slot of slots) {
      const replacement = await suggestionReplacementForSlot(slot, blockedSongIds);
      replacements.push(replacement);
    }
    return replacements;
  }

  async function regenerateSuggestions(mode: "unchecked" | "all" = "unchecked") {
    if (!plan || !canEditPlan || suggestionRefreshing) {
      return;
    }

    const indexesToReplace =
      mode === "all"
        ? suggestedSongs.map((_entry, index) => index)
        : suggestedSongs.flatMap((entry, index) => (includedSuggestionIds.has(entry.song.id) ? [] : [index]));

    if (!indexesToReplace.length) {
      setMessage("Untick songs you want regenerated, or swap a single row.");
      return;
    }

    setSuggestionRefreshing(true);
    try {
      const existingSongIds = new Set(worshipItems.flatMap((item) => (item.song_id ? [item.song_id] : [])));
      const keptSongIds = new Set(
        suggestedSongs
          .filter((_entry, index) => !indexesToReplace.includes(index))
          .map((entry) => entry.song.id),
      );
      const replacementSlots = indexesToReplace.map((index) => suggestedSongs[index]?.slot ?? "middle");
      const replacements = await suggestionReplacements(replacementSlots, new Set([...existingSongIds, ...keptSongIds]));
      const replacementCount = replacements.filter(Boolean).length;
      if (!replacementCount) {
        setMessage("No fresh suggestions found outside the current list.");
        return;
      }

      setSuggestedSongs((current) => {
        const next = [...current];
        indexesToReplace.forEach((targetIndex, replacementIndex) => {
          const replacement = replacements[replacementIndex];
          if (replacement) {
            next[targetIndex] = replacement;
          }
        });
        return next;
      });
      setIncludedSuggestionIds((current) => {
        const next = new Set(current);
        indexesToReplace.forEach((targetIndex) => {
          const oldEntry = suggestedSongs[targetIndex];
          if (oldEntry) {
            next.delete(oldEntry.song.id);
          }
        });
        replacements.forEach((entry) => {
          if (entry) {
            next.add(entry.song.id);
          }
        });
        return next;
      });
      setMessage(`Regenerated ${replacementCount} suggestion${replacementCount === 1 ? "" : "s"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not regenerate suggestions.");
    } finally {
      setSuggestionRefreshing(false);
    }
  }

  async function swapSuggestedSong(index: number) {
    if (!plan || !canEditPlan || suggestionRefreshing) {
      return;
    }

    setSuggestionRefreshing(true);
    try {
      const existingSongIds = new Set(worshipItems.flatMap((item) => (item.song_id ? [item.song_id] : [])));
      const otherSuggestedIds = new Set(suggestedSongs.filter((_entry, entryIndex) => entryIndex !== index).map((entry) => entry.song.id));
      const replacements = await suggestionReplacements([suggestedSongs[index]?.slot ?? "middle"], new Set([...existingSongIds, ...otherSuggestedIds]));
      const replacement = replacements[0];
      if (!replacement) {
        setMessage("No fresh swap found for that row.");
        return;
      }

      const oldEntry = suggestedSongs[index];
      setSuggestedSongs((current) => current.map((entry, entryIndex) => (entryIndex === index ? replacement : entry)));
      setIncludedSuggestionIds((current) => {
        const next = new Set(current);
        if (oldEntry) {
          next.delete(oldEntry.song.id);
        }
        next.add(replacement.song.id);
        return next;
      });
      setMessage(`Swapped in "${replacement.song.title}".`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not swap that suggestion.");
    } finally {
      setSuggestionRefreshing(false);
    }
  }

  async function addReviewedSuggestions() {
    if (!plan || !canEditPlan || !suggestedSongs.length) {
      return;
    }

    try {
      const targetPlanId = plan.id;
      const before = snapshotWorshipItems(plan.items);
      const createdItems: PlanItem[] = [];
      const songsToAdd = suggestedSongs.filter((entry) => includedSuggestionIds.has(entry.song.id));
      if (!songsToAdd.length) {
        setSuggestionReviewOpen(false);
        setSuggestedSongs([]);
        setIncludedSuggestionIds(new Set());
        setMessage("No suggestions added.");
        return;
      }
      let sequence = Number.parseFloat(sequenceAfterSelected(plan.items, selectedItemId));
      for (const entry of songsToAdd) {
        const createdItem = await createPlanItem(targetPlanId, {
          item_type: "song",
          sequence: sequence.toFixed(2),
          parent_item_id: plan.items.find(item => item.id === selectedItemId)?.parent_item_id ?? selectedSectionId,
          title: entry.song.title,
          comment: `${entry.slot}: ${entry.reason}`,
          key_signature: null,
          song_id: entry.song.id,
        });
        createdItems.push(createdItem);
        sequence += 1;
      }
      setSuggestionReviewOpen(false);
      setSuggestedSongs([]);
      setIncludedSuggestionIds(new Set());
      setMobileBuilderPane("set");
      await recordSetHistory(
        targetPlanId,
        "adding suggested songs",
        before,
        snapshotWorshipItems([...plan.items, ...createdItems]),
        `${songsToAdd.length} song${songsToAdd.length === 1 ? "" : "s"} added`,
      );
      await load(targetPlanId);
      setMessage(`Added ${songsToAdd.length} suggested song${songsToAdd.length === 1 ? "" : "s"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add suggested songs.");
    }
  }

  function moveSuggestedSong(index: number, delta: -1 | 1) {
    setSuggestedSongs((current) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= current.length) {
        return current;
      }
      const next = [...current];
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  }

  function toggleSuggestedSong(songId: string) {
    setIncludedSuggestionIds((current) => {
      const next = new Set(current);
      if (next.has(songId)) {
        next.delete(songId);
      } else {
        next.add(songId);
      }
      return next;
    });
  }

  function openSongEditor(song: Song) {
    setSongEditorMode("edit");
    setEditingSong(song);
  }

  function resetCustomImportState(nextQuery = "") {
    setCustomImportQuery(nextQuery);
    setCustomProviderLoading(false);
    setCustomProviderResult(null);
    setSelectedCustomProviderMatchId(null);
    setCustomProviderSelection(null);
    setCustomProviderSelectionLoading(false);
    setCustomProviderImporting(false);
  }

  function openNewSongPrompt() {
    setCustomImportTargetSong(null);
    resetCustomImportState(query.trim());
    setNewSongPromptOpen(true);
  }

  function openProviderForSong(song: Song) {
    setCustomImportTargetSong(song);
    resetCustomImportState(song.title);
    setNewSongPromptOpen(true);
  }

  function closeNewSongPrompt() {
    setNewSongPromptOpen(false);
    setCustomImportTargetSong(null);
    resetCustomImportState();
  }

  function openNewSongEditor() {
    setNewSongPromptOpen(false);
    setSongEditorMode("create");
    setEditingSong({
      alternate_title: null,
      author: null,
      book_reference: null,
      ccli_number: null,
      chords: null,
      energy: null,
      external_link: null,
      id: "__new-song__",
      license: null,
      lyrics: null,
      lyrics_status: "missing",
      sequence: null,
      tempo: null,
      theme_tags: null,
      title: "",
      worship_role: "any",
      youtube_id: null,
    });
  }

  async function runWorshipCustomSongImportSearch() {
    const searchTerm = customImportQuery.trim();
    if (!searchTerm) {
      setCustomProviderResult(null);
      return;
    }

    setCustomProviderLoading(true);
    setSelectedCustomProviderMatchId(null);
    setCustomProviderSelection(null);
    try {
      const result = await runCustomProviderSearch(searchTerm);
      setCustomProviderResult(result);
      setMessage(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not search your custom provider.");
      setCustomProviderResult(null);
    } finally {
      setCustomProviderLoading(false);
    }
  }

  async function loadWorshipCustomProviderMatch(match: CustomProviderMatch) {
    setSelectedCustomProviderMatchId(match.id);
    setCustomProviderSelectionLoading(true);
    try {
      const selection = await selectCustomProviderMatch(match.id);
      setCustomProviderSelection(selection);
      setMessage(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load imported lyrics.");
      setCustomProviderSelection(null);
    } finally {
      setCustomProviderSelectionLoading(false);
    }
  }

  async function importSelectedWorshipCustomProviderSong() {
    if (customImportTargetSong ? !canEditSong : !canCreateSong) {
      setMessage(customImportTargetSong ? "Editing this song needs song-edit permission." : "Importing a new song into the library needs song-create permission.");
      return;
    }
    if (!selectedCustomProviderMatch || !customProviderSelection?.output_text) {
      setMessage("Choose a matched song with lyrics first.");
      return;
    }

    const resolvedTitle =
      customImportTargetSong?.title ??
      (selectedCustomProviderMatch.title.trim() || customProviderSelection.title?.trim() || "");
    if (!resolvedTitle) {
      setMessage("The imported song needs a title.");
      return;
    }

    const duplicate = customImportTargetSong ? null : findDuplicateSong(resolvedTitle);
    if (duplicate) {
      setQuery(duplicate.title);
      closeNewSongPrompt();
      setMessage(`"${duplicate.title}" is already in the library.`);
      return;
    }

    setCustomProviderImporting(true);
    try {
      const analysis = analyzeWorshipText(customProviderSelection.output_text, { title: resolvedTitle });
      const normalizedLyrics = canonicalizeWorshipLyrics(buildLyricsFromSections(analysis.sections) || analysis.lyrics, analysis.sequence);
      if (customImportTargetSong) {
        const updatedSong = await updateSong(customImportTargetSong.id, {
          author: customImportTargetSong.author ?? selectedCustomProviderMatch.subtitle?.trim() ?? null,
          lyrics: normalizedLyrics,
          sequence: analysis.sequence,
          license: customImportTargetSong.license ?? "Unknown",
        });
        setSongs((current) => current.map((song) => (song.id === updatedSong.id ? updatedSong : song)));
        setQuery(updatedSong.title);
        closeNewSongPrompt();
        setMessage(`Added lyrics to "${updatedSong.title}".`);
        return;
      }
      const importedSong = await createSong({
        title: resolvedTitle,
        alternate_title: null,
        author: selectedCustomProviderMatch.subtitle?.trim() || null,
        lyrics: normalizedLyrics,
        chords: null,
        ccli_number: null,
        book_reference: null,
        license: "Unknown",
        sequence: analysis.sequence,
        youtube_id: null,
        external_link: null,
        worship_role: "any",
        energy: 3,
        tempo: null,
        theme_tags: null,
      });
      setSongs((current) => [importedSong, ...current]);
      setQuery(importedSong.title);
      closeNewSongPrompt();
      setMessage(`Imported "${importedSong.title}" into the song library.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import this song.");
    } finally {
      setCustomProviderImporting(false);
    }
  }

  async function archiveLibrarySong(song: Song) {
    if (!canArchiveSong || songEditorMode !== "edit") {
      return;
    }

    try {
      await deleteSong(song.id);
      setArchivedSongUndo({ id: song.id, title: song.title });
      setEditingSong(null);
      await load(plan?.id);
      setMessage(`Archived "${song.title}".`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not archive song.");
    }
  }

  async function undoArchivedSong() {
    if (!archivedSongUndo) return;
    try {
      await restoreSong(archivedSongUndo.id);
      setArchivedSongUndo(null);
      await load(plan?.id);
      setMessage("Song restored.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not restore the archived song.");
    }
  }

  async function searchHistoryDecks() {
    setHistoryLoading(true);
    setHistoryPreview(null);
    try {
      const files = await searchGoogleDriveFiles(historySearch.trim(), WORSHIP_HISTORY_FOLDER);
      setHistoryFiles(files);
      setMessage(files.length ? null : `No decks found in ${WORSHIP_HISTORY_FOLDER}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not search worship history decks.");
      setHistoryFiles([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function buildHistoryPreview(file: GoogleDriveFile, songCatalog = songs): Promise<WorshipHistoryPreview> {
    const deck = await parseGoogleDriveDeck(file.id);
    const date = inferDeckDate(file);
    return {
      date,
      deck,
      file,
      matchedSongs: matchSongsInDeck(deck, songCatalog),
      missingSongs: detectMissingSongsInDeck(deck, songCatalog),
    };
  }

  async function previewHistoryDeck(file: GoogleDriveFile) {
    setHistoryLoading(true);
    try {
      setHistoryPreview(await buildHistoryPreview(file));
      setMessage(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not parse this worship deck.");
      setHistoryPreview(null);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function createMissingHistorySongs(preview: WorshipHistoryPreview, songCatalog: Song[]) {
    const entries: Array<{ firstSlideIndex: number; song: Song }> = [];
    const localCatalog = [...songCatalog];
    let createdSongCount = 0;

    for (const missing of preview.missingSongs) {
      const titleKey = normalizedTitle(missing.title);
      const existing = localCatalog.find((song) => songTitleKeys(song).some((key) => key === titleKey || key.includes(titleKey) || titleKey.includes(key)));
      if (existing) {
        entries.push({ firstSlideIndex: missing.firstSlideIndex, song: existing });
        continue;
      }

      const song = await createSong({
        alternate_title: null,
        author: missing.author,
        book_reference: null,
        ccli_number: missing.ccliNumber,
        chords: null,
        energy: null,
        external_link: null,
        license: missing.license,
        lyrics: missing.lyrics,
        sequence: missing.sequence,
        tempo: null,
        theme_tags: null,
        title: missing.title,
        worship_role: null,
        youtube_id: null,
      });
      localCatalog.push(song);
      entries.push({ firstSlideIndex: missing.firstSlideIndex, song });
      createdSongCount += 1;
    }

    if (entries.length) {
      setSongs(localCatalog);
    }
    return { createdSongCount, entries, songCatalog: localCatalog };
  }

  async function importHistory(preview: WorshipHistoryPreview, songCatalog = songs) {
    const type = worshipSetType(planTypes);
    if (!type) {
      setMessage("Worship Sets are temporarily unavailable. Ask an administrator to update and restart the app.");
      return { createdSongCount: 0, planSongCount: 0, songCatalog };
    }

    const missingResult = await createMissingHistorySongs(preview, songCatalog);
    const entries = [...preview.matchedSongs, ...missingResult.entries].sort((left, right) => left.firstSlideIndex - right.firstSlideIndex);
    if (!entries.length) {
      setMessage("No songs were matched or detected in that deck.");
      return { createdSongCount: missingResult.createdSongCount, planSongCount: 0, songCatalog: missingResult.songCatalog };
    }

    const existingSummary = worshipSetsByDate.get(preview.date);
    const targetPlan = existingSummary
        ? await getPlan(existingSummary.id)
        : await createPlan({
            plan_type_id: type.id,
            service_date: isoFromDateInput(preview.date),
            title: suggestedWorshipSetTitle(preview.date),
            subtitle: null,
            leader_id: null,
            teacher_id: null,
            status: "draft",
            info: `Imported from ${preview.file.name}`,
          });

    const existingSongIds = new Set(targetPlan.items.map((item) => item.song_id).filter(Boolean));
    let sequence = Number.parseFloat(nextSongSequence(targetPlan.items));
    let planSongCount = 0;
    for (const entry of entries) {
      if (existingSongIds.has(entry.song.id)) {
        continue;
      }
      await createPlanItem(targetPlan.id, {
        item_type: "song",
        sequence: sequence.toFixed(2),
        title: entry.song.title,
        comment: `Imported from ${preview.file.name} slide ${entry.firstSlideIndex}`,
        key_signature: null,
        song_id: entry.song.id,
      });
      existingSongIds.add(entry.song.id);
      sequence += 10;
      planSongCount += 1;
    }

    await load(targetPlan.id);
    return { createdSongCount: missingResult.createdSongCount, planSongCount, songCatalog: missingResult.songCatalog };
  }

  async function importHistoryPreview() {
    if (!historyPreview || !canEditPlan) {
      return;
    }

    setHistoryImporting(true);
    try {
      const result = await importHistory(historyPreview);
      setHistoryImportOpen(false);
      setMessage(`Imported "${historyPreview.file.name}": ${result.planSongCount} set song${result.planSongCount === 1 ? "" : "s"}, ${result.createdSongCount} new song${result.createdSongCount === 1 ? "" : "s"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import worship history.");
    } finally {
      setHistoryImporting(false);
    }
  }

  async function importHistoryBatch(limit?: number) {
    if (!canEditPlan || !historyFiles.length) {
      return;
    }

    setHistoryBatchImporting(true);
    setMessage("Importing worship history. This can take a little while for PowerPoint decks.");
    try {
      const files = typeof limit === "number" ? historyFiles.slice(0, limit) : historyFiles;
      let songCatalog = songs;
      let createdSongCount = 0;
      let planSongCount = 0;
      for (const file of files) {
        const preview = await buildHistoryPreview(file, songCatalog);
        const result = await importHistory(preview, songCatalog);
        songCatalog = result.songCatalog;
        createdSongCount += result.createdSongCount;
        planSongCount += result.planSongCount;
      }
      setHistoryImportOpen(false);
      setMessage(`Imported ${files.length} deck${files.length === 1 ? "" : "s"}: ${planSongCount} set song${planSongCount === 1 ? "" : "s"}, ${createdSongCount} new song${createdSongCount === 1 ? "" : "s"}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import worship history batch.");
    } finally {
      setHistoryBatchImporting(false);
    }
  }

  async function removeSong(item: PlanItem) {
    if (!canEditPlan) {
      return;
    }
    try {
      const targetPlanId = plan?.id;
      const before = snapshotWorshipItems(plan?.items ?? worshipItems);
      await deletePlanItem(item.id);
      if (targetPlanId) {
        await recordSetHistory(targetPlanId, `removing "${item.title}"`, before, before.filter((snapshotItem) => snapshotItem.id !== item.id), item.title);
        await load(targetPlanId);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not remove song.");
    }
  }

  async function saveWorshipSection() {
    if (!plan || !canEditPlan || !sectionEditor?.title.trim() || sectionSaving) return;
    setSectionSaving(true);
    try {
      const section = sectionEditor.id
        ? await updatePlanItem(sectionEditor.id, { title: sectionEditor.title.trim() })
        : await createPlanItem(plan.id, { item_type: "worship_set", title: sectionEditor.title.trim(), sequence: nextSongSequence(plan.items), comment: null, key_signature: null, song_id: null });
      setSelectedSectionId(section.id); setSelectedItemId(null); setSectionEditor(null);
      await load(plan.id, true);
      setSelectedSectionId(section.id); setSelectedItemId(null);
      setMessage(`Section "${section.title}" saved. Place it in the service order in Present.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save section."); }
    finally { setSectionSaving(false); }
  }

  async function moveSongToSection(itemId: string, parentId: string | null, afterId?: string | null) {
    if (!plan || !canEditPlan || reorderSavingRef.current) return;
    const item = plan.items.find(candidate => candidate.id === itemId && candidate.song_id);
    if (!item) return;
    const siblings = worshipItems.filter(candidate => candidate.id !== itemId && (candidate.parent_item_id ?? null) === parentId);
    const before = snapshotWorshipItems(plan.items);
    reorderSavingRef.current = true; setReorderSaving(true);
    try {
      await movePlanItem(itemId, { plan_id: plan.id, parent_item_id: parentId, after_item_id: afterId === undefined ? siblings.slice(-1)[0]?.id ?? null : afterId });
      const fresh = await getPlan(plan.id);
      await recordSetHistory(plan.id, `moving "${item.title}"`, before, snapshotWorshipItems(fresh.items), item.title);
      setSelectedSectionId(parentId); setSelectedItemId(itemId);
      await load(plan.id, true);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not move song."); }
    finally { reorderSavingRef.current = false; setReorderSaving(false); }
  }

  async function moveWorshipSection(section: PlanItem, direction: -1 | 1) {
    if (!plan || !canEditPlan || reorderSavingRef.current) return;
    const index = setSections.findIndex(item => item.id === section.id);
    if (index + direction < 0 || index + direction >= setSections.length) return;
    reorderSavingRef.current = true; setReorderSaving(true);
    try {
      await movePlanItem(section.id, { plan_id: plan.id, parent_item_id: null, after_item_id: direction === 1 ? setSections[index + 1].id : setSections[index - 2]?.id ?? null });
      await load(plan.id, true);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not reorder sections."); }
    finally { reorderSavingRef.current = false; setReorderSaving(false); }
  }

  async function moveSong(item: PlanItem, delta: -1 | 1) {
    if (!plan || !canEditPlan || reorderSavingRef.current) {
      return;
    }
    const sequenceUpdates = reorderedWorshipSequences(worshipItems.filter(candidate => (candidate.parent_item_id ?? null) === (item.parent_item_id ?? null)), item.id, delta);
    if (!sequenceUpdates) {
      return;
    }

    const targetPlanId = plan.id;
    const before = snapshotWorshipItems(plan.items);
    const updatedSequences = new Map(sequenceUpdates.map((update) => [update.id, update.sequence]));
    reorderSavingRef.current = true;
    setReorderSaving(true);
    setPlan((current) => current?.id === targetPlanId
      ? {
          ...current,
          items: current.items.map((currentItem) => ({
            ...currentItem,
            sequence: updatedSequences.get(currentItem.id) ?? currentItem.sequence,
          })),
        }
      : current);

    try {
      await Promise.all(sequenceUpdates.map((update) => updatePlanItem(update.id, { sequence: update.sequence })));
      await recordSetHistory(
        targetPlanId,
        `moving "${item.title}"`,
        before,
        before.map((snapshotItem) => ({
          ...snapshotItem,
          sequence: updatedSequences.get(snapshotItem.id) ?? snapshotItem.sequence,
        })),
        item.title,
      );
      await load(targetPlanId, true);
    } catch (error) {
      await load(targetPlanId, true);
      setMessage(error instanceof Error ? error.message : "Could not reorder worship set.");
    } finally {
      reorderSavingRef.current = false;
      setReorderSaving(false);
    }
  }

  if (viewMode === "live") {
    const liveControlPlanId = plan ? servicePlansByDate.get(dateInputFromIso(plan.service_date))?.id ?? plan.id : null;
    return (
      <>
        <WorshipLiveWorkspace canUseMixer={canUseMixer}>
          {(worshipVisible, workspaceMenu, split) => <MusicianLiveView
            singlePage={split}
            workspaceMenu={workspaceMenu}
            keyboardActive={active && worshipVisible && !editingSong}
            canControlAudio={canAccessAdminTools}
            canAdminStopMusicTiming={isAdmin}
            canUseMusic
            canShareTiming={canShareMusicTiming}
            controlPlanId={liveControlPlanId}
            onSaveRhythm={canEditSong ? async (song, rhythm) => { const updated = await updateSong(song.id, { rhythm }); setSongs(current => current.map(existing => existing.id === updated.id ? updated : existing)); } : undefined}
            onEditSong={openSongEditor}
            onExit={() => setViewMode("builder")}
            plan={plan}
            servicePlan={linkedServicePlan}
            songs={songs}
            topbarSlot={active && worshipVisible ? topbarSlot : null}
          />}
        </WorshipLiveWorkspace>

        {editingSong ? (
          <SongEditorDialog
            canEdit={songEditorMode === "create" ? canCreateSong : canEditSong}
            mode={songEditorMode}
            onArchive={canArchiveSong ? (song) => void archiveLibrarySong(song) : undefined}
            onClose={() => setEditingSong(null)}
            onFindLyrics={(song) => {
              setEditingSong(null);
              setViewMode("builder");
              openProviderForSong(song);
            }}
            onSaved={async (updated) => {
              setSongs((current) => {
                const exists = current.some((song) => song.id === updated.id);
                return exists ? current.map((song) => (song.id === updated.id ? updated : song)) : [updated, ...current];
              });
              if (plan) {
                await load(plan.id);
              }
              setMessage(`Saved "${updated.title}".`);
            }}
            song={editingSong}
            songs={songs}
          />
        ) : null}
      </>
    );
  }

  return (
    <section className={`worship-builder worship-builder-pane-${mobileBuilderPane}`} aria-label="Worship builder">
      {confirmationDialog}
      {archivedSetUndo ? (
        <div className="archive-undo-banner" role="status">
          <span>Stashed “{archivedSetUndo.title}”</span>
          <button className="text-button" onClick={() => void undoArchivedWorshipSet()} type="button">Undo</button>
        </div>
      ) : null}
      {archivedSongUndo ? (
        <div className="archive-undo-banner" role="status">
          <span>Archived “{archivedSongUndo.title}”</span>
          <button className="text-button" onClick={() => void undoArchivedSong()} type="button">Undo</button>
        </div>
      ) : null}
      {active && topbarSlot
          ? createPortal(
            <div className="presentation-topbar-tools worship-topbar-tools">
              <div className="worship-set-picker-tools">
                <DateNavigator
                  assignmentDisabled={!plan || !canEditPlan}
                  assignmentInitial={selectedWorshipLeader?.name?.trim().charAt(0) || null}
                  assignmentLabel={selectedWorshipLeader?.name || "Leader"}
                  assignmentTitle={selectedWorshipLeader ? `Leader: ${selectedWorshipLeader.name}` : "Assign leader"}
                  historyDisabled={!plan || editHistoryApplying}
                  historyExpanded={editHistoryOpen}
                  historyLabel="Worship set edit history"
                  label={plan ? formatNavigatorDate(plan.service_date) : setDraftDate ? formatNavigatorDate(isoFromDateInput(setDraftDate)) : "Choose worship set"}
                  nextDisabled={loading}
                  nextLabel="Next planned date"
                  onHistory={() => void openEditHistory()}
                  onAssignment={() => setLeaderPickerDate(dateInputFromIso(plan?.service_date))}
                  onNext={() => void stepWorshipSet("next")}
                  onOpenPicker={openSetPicker}
                  onPrevious={() => void stepWorshipSet("previous")}
                  pickerLabel="Choose worship set"
                  pickerDisabled={loading}
                  previousDisabled={loading}
                  previousLabel="Previous planned date"
                  historyContent={editHistoryOpen ? (
                  <section className="worship-history-popover" aria-label="Worship set edit history">
                    <div className="worship-history-popover-heading">
                      <strong>Worship sets</strong>
                      {plan && canAccessAdminTools && canDeletePlan ? (
                        <button className="text-button history-archive-button" onClick={() => void stashSelectedWorshipSet()} type="button"><Archive size={14} /> Stash</button>
                      ) : null}
                      <button className="section-icon-button" onClick={() => setEditHistoryOpen(false)} type="button" aria-label="Close edit history">
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="worship-history-tabs" role="tablist" aria-label="Worship set records">
                      <button className={historyTab === "history" ? "active" : ""} onClick={() => setHistoryTab("history")} role="tab" aria-selected={historyTab === "history"} type="button">History</button>
                      <button className={historyTab === "stashes" ? "active" : ""} onClick={() => setHistoryTab("stashes")} role="tab" aria-selected={historyTab === "stashes"} type="button">Stashed sets</button>
                    </div>
                    {historyTab === "history" ? <div className="worship-history-list">
                      <div className={`worship-history-row ${editHistoryIndex === 0 ? "active" : ""}`}>
                        <button className="history-version-button" disabled={editHistoryApplying || editHistoryIndex === 0} onClick={() => void restoreSetHistory(0)} title="Restore the original set" type="button">
                          <span>Original set</span>
                          <small>{editHistoryIndex === 0 ? "Current" : "Past"}</small>
                        </button>
                      </div>
                      {(() => {
                        let restorableEntryIndex = 0;
                        const entryIndexes = new Map<string, number>();
                        editHistory.forEach((entry) => {
                          if (entry.restorable && entry.entity_type !== "song" && entry.after.length > 0) {
                            restorableEntryIndex += 1;
                            entryIndexes.set(entry.id, restorableEntryIndex);
                          }
                        });
                        return [...editHistory].reverse().map((entry) => {
                          const entryIndex = entryIndexes.get(entry.id) ?? null;
                          const relation =
                            entryIndex === null
                              ? "Audit"
                              : entryIndex < editHistoryIndex
                                ? "Past"
                                : entryIndex > editHistoryIndex
                                  ? "Future"
                                  : "Current";
                          const meta = [entry.entity_type === "song" ? "Song" : relation, entry.actor_name, formatHistoryTime(entry.created_at)].filter(Boolean).join(" · ");
                          return (
                            <div
                              aria-disabled={!entry.restorable || entryIndex === null}
                              className={`worship-history-row ${entryIndex === editHistoryIndex ? "active" : ""} ${entry.restorable ? "" : "is-audit"}`}
                              key={entry.id}
                            >
                              <button className="history-version-button" disabled={!entry.restorable || entryIndex === null || entryIndex === editHistoryIndex || editHistoryApplying} onClick={() => { if (entryIndex !== null) void restoreSetHistory(entryIndex); }} title="Restore this point in time" type="button">
                                <span>{formatHistoryLabel(entry.label)}</span>
                                <small>{meta}</small>
                              </button>
                              {entry.restorable ? (
                                <button aria-label={`Undo only ${formatHistoryLabel(entry.label)}`} className="history-single-undo-button" disabled={editHistoryApplying} onClick={() => void undoSetHistoryEntry(entry)} title="Undo only this change" type="button">
                                  <RotateCcw size={15} aria-hidden="true" /><span>Undo change</span>
                                </button>
                              ) : null}
                            </div>
                          );
                        });
                      })()}
                    </div> : (
                      <div className={`worship-stash-browser ${selectedStashId ? "has-preview" : ""}`}>
                        <div className="worship-history-list worship-stash-list">
                          {stashedSets.length ? stashedSets.map((stash) => (
                            <button className={`worship-stash-row ${selectedStashId === stash.id ? "active" : ""}`} key={stash.id} onClick={() => setSelectedStashId(stash.id)} type="button">
                              <strong>{stash.title}</strong>
                              <small>{formatServiceDate(stash.service_date)} · stashed {formatStashTime(stash.stashed_at)} · {sortedWorshipItems(stash.items).length} songs</small>
                            </button>
                          )) : <p className="empty-state">No stashed sets yet.</p>}
                        </div>
                        {stashedSets.find((stash) => stash.id === selectedStashId) ? (() => {
                          const stash = stashedSets.find((candidate) => candidate.id === selectedStashId)!;
                          const stashSongs = sortedWorshipItems(stash.items);
                          return <aside className="worship-stash-preview" aria-label={`Preview ${stash.title}`}>
                            <div className="worship-stash-preview-heading">
                              <div><strong>{stash.title}</strong><small>{longDateForInput(dateInputFromIso(stash.service_date))} · stashed {formatStashTime(stash.stashed_at)}</small></div>
                              <button className="section-icon-button" onClick={() => setSelectedStashId(null)} type="button" aria-label="Close stash preview"><X size={14} aria-hidden="true" /></button>
                            </div>
                            <ol>{stashSongs.map((item) => <li key={item.id}>{item.title}{item.key_signature ? <small> · {item.key_signature}</small> : null}</li>)}</ol>
                            {canDeletePlan ? <div className="worship-stash-preview-actions">
                              <button className="text-button danger-button" disabled={editHistoryApplying} onClick={() => void removeStashedWorshipSet(stash)} type="button"><Trash2 size={14} aria-hidden="true" /> Delete stash</button>
                              <button className="primary-button" disabled={editHistoryApplying} onClick={() => void applyStashedWorshipSet(stash)} type="button">Apply to current date</button>
                            </div> : null}
                          </aside>;
                        })() : null}
                      </div>
                    )}
                  </section>
                  ) : null}
                />
              </div>
              <div className="worship-set-topbar-actions">
                <button
                  aria-label={serviceSlideshowLive ? "Worship Live: service slideshow is live" : "Worship Live: service slideshow is not live"}
                  className={`topbar-primary-button worship-live-launch-button ${serviceSlideshowLive ? "is-live" : "is-idle"}`}
                  onClick={() => setViewMode("live")}
                  title={serviceSlideshowLive ? "Service slideshow is live" : "Service slideshow is not live"}
                  type="button"
                >
                  <MonitorUp size={16} aria-hidden="true" />
                  <span>Worship Live</span>
                </button>
              </div>
            </div>,
            topbarSlot,
          )
        : null}
      <div className="worship-mobile-pane-tabs" aria-label="Worship builder panels">
        <button
          className={mobileBuilderPane === "library" ? "active" : ""}
          onClick={() => setMobileBuilderPane("library")}
          type="button"
        >
          Library <span>{songs.length}</span>
        </button>
        <button
          className={mobileBuilderPane === "set" ? "active" : ""}
          onClick={() => setMobileBuilderPane("set")}
          type="button"
        >
          Set <span>{worshipItems.length}</span>
        </button>
      </div>
      <aside className={`worship-song-browser ${mobileBuilderPane === "library" ? "is-mobile-active" : ""}`}>
        <div className="worship-library-search-row">
          <input
            aria-label="Search songs"
            className="search-input"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search songs"
            value={query}
          />
          <button className="text-button" disabled={!canCreateSong} onClick={openNewSongPrompt} type="button">
            New Song
          </button>
          <div className="worship-library-filters">
            <label>Key
              <select aria-label="Filter songs by key" value={keyFilter} onChange={(event) => setKeyFilter(event.target.value)}>
                <option value="all">Any key</option>
                {filterOptions.keys.map((key) => <option key={key} value={key}>{key}</option>)}
                <option value="none">No key</option>
              </select>
            </label>
            <label>Tag
              <select aria-label="Filter songs by tag" value={themeFilter} onChange={(event) => setThemeFilter(event.target.value)}>
                <option value="all">Any tag</option>
                {filterOptions.themes.map((theme) => <option key={theme} value={theme}>{songTagLabel(theme)}</option>)}
                <option value="none">No tags</option>
              </select>
            </label>
            <label>Source
              <select aria-label="Filter songs by book or source" value={bookSourceFilter} onChange={(event) => setBookSourceFilter(event.target.value)}>
                <option value="all">Any source</option>
                {filterOptions.sources.map((source) => <option key={source} value={source}>{source}</option>)}
                <option value="none">No book or source</option>
              </select>
            </label>
          </div>
          <div className="worship-library-filter-summary">
            <small role="status">{filteredSongs.length} of {songs.length} songs</small>
            {hasLibraryFilters ? <button className="text-button" onClick={clearLibraryFilters} type="button">Clear all</button> : null}
          </div>
        </div>
        <div className="worship-song-list">
          {!filteredSongs.length ? <p className="empty-state">{songs.length ? "No songs match. Try another filter or clear all to start again." : "No songs in the library yet."}</p> : null}
          {filteredSongs.map((song) => (
            <div
              className={`song-library-row ${songLibraryStatusClass(song)}`}
              key={song.id}
            >
              <button
                className="song-library-main"
                disabled={!canEditPlan}
                onClick={() => void addSong(song)}
                title={canEditPlan ? `Add ${song.title}` : "Ask a worship leader to edit the worship set"}
                type="button"
              >
                <span>
                  <strong>{song.title}</strong>
                  <small>
                    {libraryMetadata.get(song.id)?.key ?? "No key"} · {worshipRoleLabel(song.worship_role)} · {usageLabel(song.id)}
                  </small>
                </span>
              </button>
              <button
                aria-label={`Edit ${song.title}`}
                className="section-icon-button song-library-edit"
                disabled={!canEditSong}
                onClick={() => openSongEditor(song)}
                type="button"
              >
                <Pencil size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {sectionEditor ? <div className="app-dialog-backdrop" role="presentation"><form className="app-dialog" role="dialog" aria-modal="true" aria-label={sectionEditor.id ? "Rename worship section" : "Add worship section"} onSubmit={event => { event.preventDefault(); void saveWorshipSection(); }}>
        <h2>{sectionEditor.id ? "Rename section" : "Add section"}</h2>
        <label>Section name<input autoFocus required maxLength={180} value={sectionEditor.title} disabled={sectionSaving} placeholder="Opening worship" onChange={event => setSectionEditor(current => current ? { ...current, title: event.target.value } : current)} /></label>
        <p>Arrange these sections around the sermon in Present.</p>
        <div className="app-dialog-actions"><button className="text-button" type="button" disabled={sectionSaving} onClick={() => setSectionEditor(null)}>Cancel</button><button className="primary-button" type="submit" disabled={sectionSaving || !sectionEditor.title.trim()}>{sectionSaving ? "Saving…" : "Save section"}</button></div>
      </form></div> : null}

      <main className={`worship-set-builder ${mobileBuilderPane === "set" ? "is-mobile-active" : ""}`}>
        <div className="worship-set-layout">
          <section className="worship-set-list" aria-label="Worship set">
            <div className="worship-section-list" ref={setListRef}>
              <div className="worship-section-heading"><strong>Sections</strong><button className="text-button" type="button" disabled={!plan || !canEditPlan || sectionSaving} onClick={() => setSectionEditor({ id: null, title: "" })}><Plus size={14} aria-hidden="true" /><span>Add section</span></button></div>
              {sectionGroups.map(({ section, items: groupItems }, sectionIndex) => (
                <div key={section?.id ?? "unsectioned"} className={`worship-set-section ${selectedSectionId === (section?.id ?? null) ? "is-selected" : ""}`} onDragOver={event => { if (dragSongId && canEditPlan) event.preventDefault(); }} onDrop={event => { event.preventDefault(); event.stopPropagation(); const id = dragSongId || event.dataTransfer.getData("text/plain"); setDragSongId(null); if (id) void moveSongToSection(id, section?.id ?? null); }}>
                  <div className="worship-section-heading">
                    <button className="text-button" type="button" onClick={() => { setSelectedSectionId(section?.id ?? null); setSelectedItemId(null); }}><strong>{section?.title ?? "Outside sections"}</strong><small>{groupItems.length} songs</small></button>
                    {section ? <div className="action-row">
                      <button className="section-icon-button" aria-label={`Rename ${section.title}`} title="Rename section" type="button" disabled={!canEditPlan} onClick={() => setSectionEditor({ id: section.id, title: section.title })}><Pencil size={14} /></button>
                      <button className="section-icon-button" aria-label={`Move section ${section.title} up`} title="Move section up" type="button" disabled={!canEditPlan || reorderSaving || sectionIndex <= 1} onClick={() => void moveWorshipSection(section, -1)}><ChevronUp size={14} /></button>
                      <button className="section-icon-button" aria-label={`Move section ${section.title} down`} title="Move section down" type="button" disabled={!canEditPlan || reorderSaving || sectionIndex === sectionGroups.length - 1} onClick={() => void moveWorshipSection(section, 1)}><ChevronDown size={14} /></button>
                    </div> : null}
                  </div>
                  {!groupItems.length ? <p className="empty-state compact-empty">{section ? "Drop songs here, or select this section and add songs from the library." : "Move songs here to take them out of a section."}</p> : null}
                  {groupItems.map((item, index) => {
                const song = songs.find((candidate) => candidate.id === item.song_id);
                const itemSection = worshipSections.find((section) => section.id === item.id);
                const isSelected = selectedItemId === item.id;
                const slidesExpanded = expandedMobileSlideItemId === item.id;
                return (
                  <article
                    aria-expanded={slidesExpanded}
                    className={`worship-set-item ${song ? songLibraryStatusClass(song) : ""} ${isSelected ? "is-selected" : ""} ${slidesExpanded ? "slides-expanded" : ""}`}
                    key={item.id}
                    draggable={canEditPlan && !reorderSaving}
                    onDragStart={event => { event.dataTransfer.setData("text/plain", item.id); event.dataTransfer.effectAllowed = "move"; setDragSongId(item.id); }}
                    onDragEnd={() => setDragSongId(null)}
                    onDragOver={event => { if (dragSongId && dragSongId !== item.id) { event.preventDefault(); event.stopPropagation(); } }}
                    onDrop={event => { event.preventDefault(); event.stopPropagation(); const source = dragSongId || event.dataTransfer.getData("text/plain"); setDragSongId(null); if (source && source !== item.id) { const before = event.clientY < event.currentTarget.getBoundingClientRect().top + event.currentTarget.getBoundingClientRect().height / 2; void moveSongToSection(source, section?.id ?? null, before ? groupItems.slice(0, index).filter(candidate => candidate.id !== source).slice(-1)[0]?.id ?? null : item.id); } }}
                    onClick={() => {
                      setSelectedSectionId(section?.id ?? null);
                      setSelectedItemId(item.id);
                      setExpandedMobileSlideItemId((current) => (current === item.id ? null : item.id));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                      }
                    }}
                    onKeyUp={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedItemId(item.id);
                        setExpandedMobileSlideItemId((current) => (current === item.id ? null : item.id));
                      }
                    }}
                    ref={(element) => {
                      setItemRefs.current[item.id] = element;
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <div className="worship-set-item-body">
                      <strong>{song ? compactSongTitle(song) : item.title}</strong>
                      {isSelected ? <small>insert next song after this</small> : null}
                      <div className="worship-inline-suggestion-controls">
                        <span>{suggestionSlot(index, worshipItems.length)}</span>
                        <span>{usageLabel(item.song_id)}</span>
                      </div>
                    </div>
                    <div className="worship-set-item-tools" onClick={(event) => event.stopPropagation()}>
                      <label className="worship-song-section-select" title="Move song to section"><select aria-label={`Section for ${item.title}`} disabled={!canEditPlan || reorderSaving} value={item.parent_item_id ?? ""} onChange={event => void moveSongToSection(item.id, event.target.value || null)}><option value="">Outside sections</option>{setSections.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
                      <button
                        aria-label={`Swap suggestion for ${song ? song.title : item.title}`}
                        className="section-icon-button"
                        disabled={!canEditPlan || suggestionRefreshing}
                        onClick={() => void swapWorshipItem(item)}
                        title="Swap song suggestion"
                        type="button"
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                      </button>
                      <button
                        aria-label={`Edit ${song ? song.title : item.title}`}
                        className="section-icon-button"
                        disabled={!song || !canEditSong}
                        onClick={() => {
                          if (song) {
                            openSongEditor(song);
                          }
                        }}
                        type="button"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <button
                        aria-label={`Remove ${item.title}`}
                        className="section-icon-button section-remove-button"
                        disabled={!canEditPlan}
                        onClick={() => void removeSong(item)}
                        type="button"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                      <button
                        aria-label={`Move ${item.title} up`}
                        className="section-icon-button"
                        disabled={!canEditPlan || reorderSaving || index === 0}
                        onClick={() => void moveSong(item, -1)}
                        type="button"
                      >
                        <ChevronUp size={14} aria-hidden="true" />
                      </button>
                      <button
                        aria-label={`Move ${item.title} down`}
                        className="section-icon-button"
                        disabled={!canEditPlan || reorderSaving || index === groupItems.length - 1}
                        onClick={() => void moveSong(item, 1)}
                        type="button"
                      >
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                    </div>
                    {slidesExpanded && itemSection ? (
                      <div className="worship-set-item-slides" aria-label={`${itemSection.title} slides`}>
                        {itemSection.slides.map((slide, slideIndex) => (
                          <button
                            className="slide-tile preview-tile type-song readonly"
                            key={slide.id}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedItemId(item.id);
                            }}
                            type="button"
                          >
                            <span>{String(slideIndex + 1).padStart(2, "0")}</span>
                            <div className="mini-slide-surface stage-theme-light">
                              <pre className="worship-preview-lyrics">{slide.text || "No lyrics"}</pre>
                              <div className="worship-preview-mobile">
                                <AutoFitSlideText compact fixedSize maxFontSize={mobilePreviewFontCap} text={slide.text || "No lyrics"} />
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
                  })}
                </div>
              ))}
              {!worshipItems.length ? (
                <>
                  <button
                    className="worship-empty-suggestion"
                    disabled={!plan || !canEditPlan || suggesting}
                    onClick={() => void suggestInlineWorshipSet()}
                    type="button"
                  >
                    <WandSparkles size={18} aria-hidden="true" />
                    <span>
                      <strong>{suggesting ? "Suggesting…" : "Suggest 5 songs"}</strong>
                      <small>Build a balanced starting set</small>
                    </span>
                  </button>
                  <label className="worship-suggestion-category">
                    <span>Suggestion tag</span>
                    <select onChange={(event) => setSuggestionCategory(event.target.value)} value={suggestionCategory}>
                      <option value="general">General worship</option>
                      <option value="christmas">Christmas</option>
                      <option value="carol">Carol</option>
                      <option value="easter">Easter</option>
                      <option value="hymn">Hymns</option>
                      <option value="gentle">Gentle</option>
                      <option value="unaccompanied">Unaccompanied</option>
                      <option value="big band">Big band</option>
                    </select>
                  </label>
                  <p className="empty-state compact-empty">
                    <Music2 size={18} aria-hidden="true" />
                    Or add songs from the library.
                  </p>
                </>
              ) : null}
            </div>
          </section>

          <section className="worship-slide-review" aria-label="Worship song slides" ref={slideReviewRef}>
            {selectedWorshipSection ? [selectedWorshipSection].map((section) => {
              const sectionItem = worshipItems.find((item) => item.id === section.id);
              const sectionSong = songs.find((song) => song.id === sectionItem?.song_id);
              return (
                <div
                  className={`section-slide-group ${selectedItemId === section.id ? "is-selected" : ""}`}
                  key={section.id}
                  ref={(element) => {
                    slideGroupRefs.current[section.id] = element;
                  }}
                >
                  <div className="worship-sorter-heading">
                    <button className={`section-jump type-song readonly`} onClick={() => setSelectedItemId(section.id)} type="button">
                      <strong>{section.title}</strong>
                    </button>
                    {sectionSong ? (
                      <button
                        aria-label={`Edit ${sectionSong.title}`}
                        className="section-icon-button"
                        disabled={!canEditSong}
                        onClick={() => openSongEditor(sectionSong)}
                        type="button"
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  <div className="section-slide-list worship-slide-list">
                    {compactSongSlides(section.slides, sectionSong).map(({ slide, key, label, repeatSlides }) => (
                      <button
                        className="slide-tile preview-tile type-song readonly"
                        key={key}
                        onClick={() => setSelectedItemId(section.id)}
                        type="button"
                      >
                        <span>{String(section.slides.findIndex(candidate => candidate.id === slide.id) + 1).padStart(2, "0")}{repeatSlides.length > 1 ? ` · ${label} ×${repeatSlides.length}` : ""}</span>
                        <div className="mini-slide-surface stage-theme-light">
                          <pre className="worship-preview-lyrics">{slide.text || "No lyrics"}</pre>
                          <div className="worship-preview-mobile">
                            <AutoFitSlideText compact fixedSize maxFontSize={mobilePreviewFontCap} text={slide.text || "No lyrics"} />
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            }) : <p className="empty-state compact-empty">Select a song to review its slides.</p>}
          </section>
        </div>
      </main>

      {suggestionReviewOpen ? (
        <div className="app-dialog-backdrop" role="presentation" onMouseDown={() => setSuggestionReviewOpen(false)}>
          <section
            aria-labelledby="suggest-worship-set-title"
            aria-modal="true"
            className="app-dialog app-dialog-wide"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">Suggestions</p>
                <h2 id="suggest-worship-set-title">Review Worship Set</h2>
              </div>
              <button className="text-button" onClick={() => setSuggestionReviewOpen(false)} type="button">
                Close
              </button>
            </div>
            <p className="field-help">Tick songs to add. Unticked rows stay visible for comparison and are replaced when you regenerate.</p>
            <div className="suggestion-toolbar">
              <button className="text-button icon-text-button" disabled={suggestionRefreshing || !suggestedSongs.length} onClick={() => void regenerateSuggestions("unchecked")} type="button">
                <RefreshCw size={15} aria-hidden="true" />
                Regenerate Unticked
              </button>
              <button className="text-button" disabled={suggestionRefreshing || !suggestedSongs.length} onClick={() => void regenerateSuggestions("all")} type="button">
                Regenerate All
              </button>
            </div>
            <div className="stack-list compact">
              {suggestedSongs.map((entry, index) => (
                <div className={`stack-row suggestion-row ${includedSuggestionIds.has(entry.song.id) ? "" : "is-excluded"}`} key={entry.song.id}>
                  <label className="suggestion-include">
                    <input
                      checked={includedSuggestionIds.has(entry.song.id)}
                      onChange={() => toggleSuggestedSong(entry.song.id)}
                      type="checkbox"
                    />
                    <span>{includedSuggestionIds.has(entry.song.id) ? "Add" : "Skip"}</span>
                  </label>
                  <div className="suggestion-copy">
                    <strong>{entry.song.title}</strong>
                    <span>
                      {entry.slot} · {entry.reason}
                    </span>
                  </div>
                  <div className="suggestion-actions">
                    <button className="section-icon-button" disabled={suggestionRefreshing} onClick={() => void swapSuggestedSong(index)} type="button" aria-label={`Swap ${entry.song.title}`}>
                      <RefreshCw size={14} aria-hidden="true" />
                    </button>
                    <button className="section-icon-button" disabled={index === 0} onClick={() => moveSuggestedSong(index, -1)} type="button" aria-label={`Move ${entry.song.title} up`}>
                      <ChevronUp size={14} aria-hidden="true" />
                    </button>
                    <button className="section-icon-button" disabled={index === suggestedSongs.length - 1} onClick={() => moveSuggestedSong(index, 1)} type="button" aria-label={`Move ${entry.song.title} down`}>
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                    <button
                      className="section-icon-button section-remove-button"
                      onClick={() => {
                        setSuggestedSongs((current) => current.filter((candidate) => candidate.song.id !== entry.song.id));
                        setIncludedSuggestionIds((current) => {
                          const next = new Set(current);
                          next.delete(entry.song.id);
                          return next;
                        });
                      }}
                      type="button"
                      aria-label={`Remove ${entry.song.title}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
              {!suggestedSongs.length ? <p className="search-empty">No suggestions to add.</p> : null}
            </div>
            <div className="app-dialog-actions">
              <button className="text-button" onClick={() => setSuggestionReviewOpen(false)} type="button">
                Cancel
              </button>
              <button className="primary-button" disabled={!canEditPlan || !suggestedSongs.some((entry) => includedSuggestionIds.has(entry.song.id))} onClick={() => void addReviewedSuggestions()} type="button">
                Add {suggestedSongs.filter((entry) => includedSuggestionIds.has(entry.song.id)).length || ""} Suggestions
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {newSongPromptOpen ? (
        <div className="app-dialog-backdrop" role="presentation" onMouseDown={closeNewSongPrompt}>
          <section
            aria-labelledby="new-song-prompt-title"
            aria-modal="true"
            className="app-dialog app-dialog-wide worship-new-song-dialog"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">Song Library</p>
                <h2 id="new-song-prompt-title">{customImportTargetSong ? `Add lyrics to ${customImportTargetSong.title}` : "New Song"}</h2>
              </div>
              <button className="section-icon-button" onClick={closeNewSongPrompt} type="button" aria-label="Close new song">
                x
              </button>
            </div>

            {!customImportTargetSong ? <div className="new-song-choice-row">
              <button className="primary-button" disabled={!canCreateSong} onClick={openNewSongEditor} type="button">
                <Music2 size={16} aria-hidden="true" />
                Manual Song
              </button>
            </div> : null}

            <div className="custom-provider-panel">
              <div className="custom-provider-header">
                <div>
                  <strong>Import from Provider</strong>
                  <span>Search your custom provider and save lyrics straight into the song library.</span>
                </div>
                <button
                  className="text-button"
                  disabled={customProviderLoading || !customImportQuery.trim()}
                  onClick={() => void runWorshipCustomSongImportSearch()}
                  type="button"
                >
                  <WandSparkles size={16} aria-hidden="true" />
                  {customProviderLoading ? "Searching..." : "Search"}
                </button>
              </div>

              <label className="provider-search-field">
                <span>Search term</span>
                <input
                  className="search-input"
                  onChange={(event) => setCustomImportQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                    }
                  }}
                  onKeyUp={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void runWorshipCustomSongImportSearch();
                    }
                  }}
                  placeholder="Song title or lyric"
                  value={customImportQuery}
                />
              </label>

              {customProviderResult?.notes?.length ? (
                <div className="custom-provider-notes">
                  {customProviderResult.notes.map((note) => (
                    <span key={note}>{note}</span>
                  ))}
                </div>
              ) : null}

              {customProviderResult && !customProviderResult.matches.length ? <p className="search-empty">No provider matches found.</p> : null}

              {customProviderResult?.matches.length ? (
                <div className="custom-provider-matches">
                  {customProviderResult.matches.map((match) => (
                    <button
                      className={`search-result-card ${selectedCustomProviderMatchId === match.id ? "active-import-match" : ""}`}
                      key={match.id}
                      onClick={() => void loadWorshipCustomProviderMatch(match)}
                      type="button"
                    >
                      <strong>{match.title}</strong>
                      <span>{match.subtitle ?? match.summary ?? "Provider match"}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {customProviderSelectionLoading ? <p className="search-empty">Loading imported lyrics...</p> : null}

              {customProviderSelection ? (
                <div className="custom-provider-preview">
                  <div className="custom-provider-preview-header">
                    <div>
                      <strong>{customProviderSelection.title ?? selectedCustomProviderMatch?.title ?? "Imported song"}</strong>
                      <span>{selectedCustomProviderMatch?.subtitle ?? "Lyrics ready to import"}</span>
                    </div>
                    <button
                      className="primary-button"
                      disabled={!customProviderSelection.output_text || customProviderImporting || (customImportTargetSong ? !canEditSong : !canCreateSong)}
                      onClick={() => void importSelectedWorshipCustomProviderSong()}
                      type="button"
                    >
                      {customProviderImporting ? "Importing..." : customImportTargetSong ? "Add Lyrics" : "Import Song"}
                    </button>
                  </div>
                  {customProviderSelection.notes.length ? (
                    <div className="custom-provider-notes">
                      {customProviderSelection.notes.map((note) => (
                        <span key={note}>{note}</span>
                      ))}
                    </div>
                  ) : null}
                  {customProviderSelection.output_text ? (
                    <pre className="import-lyric-preview compact-preview">{customProviderSelection.output_text}</pre>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {editingSong ? (
        <SongEditorDialog
          canEdit={songEditorMode === "create" ? canCreateSong : canEditSong}
          mode={songEditorMode}
          onArchive={canArchiveSong ? (song) => void archiveLibrarySong(song) : undefined}
          onClose={() => setEditingSong(null)}
          onFindLyrics={(song) => {
            setEditingSong(null);
            openProviderForSong(song);
          }}
          onSaved={async (updated) => {
            setSongs((current) => {
              const exists = current.some((song) => song.id === updated.id);
              return exists ? current.map((song) => (song.id === updated.id ? updated : song)) : [updated, ...current];
            });
            if (plan) {
              await load(plan.id);
            }
            setMessage(`Saved "${updated.title}".`);
          }}
          song={editingSong}
          songs={songs}
        />
      ) : null}

      <CalendarPopup
        isOpen={setPickerOpen}
        onClose={() => setSetPickerOpen(false)}
        title="Worship Sets"
        eyebrow="Calendar"
        allDays={allCalendarDates.map(worshipCalendarDay)}
        sundayDays={sundayCalendarDates.map(worshipCalendarDay)}
        selectedDate={setDraftDate}
        resolveDay={worshipCalendarDay}
        onDateSelect={(dateInput) => void openSetDate(dateInput)}
        dayContent={(day) => {
          const leaderId = worshipLeaderIdForDate(day.date);
          const leader = users.find((user) => user.id === leaderId);
          const date = new Date(`${day.date}T12:00:00`);
          return (
            <>
              <span>{date.getDate()}</span>
              {leader ? (
                <span className="calendar-user-marker" aria-label={leader.name} title={leader.name}>
                  {worshipLeaderMarkers.get(leader.id)}
                </span>
              ) : null}
            </>
          );
        }}
      />
      <LeaderAssignmentDialog
        areaLabel="Worship"
        areaKey="worship"
        busy={leaderSaving}
        currentDate={leaderPickerDate}
        explicitLeaderId={leaderPickerDate ? leaderAssignmentsByDate.get(leaderPickerDate) ?? null : null}
        leaderIdForDate={worshipLeaderIdForDate}
        leaders={worshipLeaders}
        maxSundaysForLeader={(leader) => leader.worship_max_sundays_per_month}
        rotationModeForLeader={(leader) => leader.serving_rotation_modes.worship ?? "auto"}
        onAssign={(leaderId) => void assignWorshipLeader(leaderId)}
        onClose={() => setLeaderPickerDate(null)}
        onSwap={(targetDate) => void swapWorshipLeaders(targetDate)}
      />
      {historyImportOpen ? (
        <div className="app-dialog-backdrop" role="presentation" onMouseDown={() => setHistoryImportOpen(false)}>
          <section
            aria-labelledby="worship-history-import-title"
            className="app-dialog app-dialog-wide"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">History</p>
                <h2 id="worship-history-import-title">Import Worship Sets</h2>
              </div>
              <button className="text-button" onClick={() => setHistoryImportOpen(false)} type="button">
                Close
              </button>
            </div>
            <p className="field-help">Searches {WORSHIP_HISTORY_FOLDER} and matches slide text against songs already in the library.</p>
            <div className="dialog-form-grid">
              <label>
                Search
                <input
                  onChange={(event) => setHistorySearch(event.target.value)}
                  placeholder="May 2024, Easter, or leave blank"
                  value={historySearch}
                />
              </label>
              <button className="primary-button" disabled={historyLoading} onClick={() => void searchHistoryDecks()} type="button">
                {historyLoading ? "Searching..." : "Search Folder"}
              </button>
            </div>
            {historyFiles.length ? (
              <div className="action-row">
                <button
                  className="text-button"
                  disabled={historyBatchImporting || historyLoading}
                  onClick={() => void importHistoryBatch(2)}
                  type="button"
                >
                  {historyBatchImporting ? "Importing..." : "Test Import First 2"}
                </button>
                <button
                  className="primary-button"
                  disabled={historyBatchImporting || historyLoading}
                  onClick={() => void importHistoryBatch()}
                  type="button"
                >
                  {historyBatchImporting ? "Importing..." : `Import All ${historyFiles.length}`}
                </button>
              </div>
            ) : null}
            <div className="two-column-review">
              <div className="stack-list compact">
                {historyFiles.map((file) => (
                  <button
                    className={`stack-row ${historyPreview?.file.id === file.id ? "selected" : ""}`}
                    key={file.id}
                    onClick={() => void previewHistoryDeck(file)}
                    type="button"
                  >
                    <strong>{file.name}</strong>
                    <span>{file.modified_time ? formatServiceDate(file.modified_time) : file.source_kind}</span>
                  </button>
                ))}
                {!historyFiles.length ? <p className="search-empty">No history decks loaded yet.</p> : null}
              </div>
              <div className="subsection-panel">
                {historyPreview ? (
                  <>
                    <div className="empty-state import-summary">
                      <strong>{historyPreview.file.name}</strong>
                      <span>Date: {historyPreview.date}</span>
                      <span>{historyPreview.deck.slide_count} parsed slides</span>
                      <span>{historyPreview.matchedSongs.length} matched song{historyPreview.matchedSongs.length === 1 ? "" : "s"}</span>
                      <span>{historyPreview.missingSongs.length} new song candidate{historyPreview.missingSongs.length === 1 ? "" : "s"}</span>
                    </div>
                    {historyPreview.missingSongs.length ? (
                      <>
                        <p className="eyebrow">Will Create Songs</p>
                        <div className="stack-list compact">
                          {historyPreview.missingSongs.map((missing) => (
                            <div className="stack-row readonly" key={`${missing.firstSlideIndex}-${missing.title}`}>
                              <strong>{missing.title}</strong>
                              <span>
                                Slides {missing.firstSlideIndex}-{missing.lastSlideIndex}
                                {missing.sequence ? ` · ${missing.sequence}` : ""}
                              </span>
                              <span>{missing.lyrics.split(/\r?\n/).filter(Boolean).slice(0, 2).join(" / ")}</span>
                              {missing.notes.length ? <span>Check: {missing.notes.join("; ")}</span> : null}
                            </div>
                          ))}
                        </div>
                      </>
                    ) : null}
                    <p className="eyebrow">Matched Library Songs</p>
                    <div className="stack-list compact">
                      {historyPreview.matchedSongs.map((match) => (
                        <div className="stack-row readonly" key={match.song.id}>
                          <strong>{match.song.title}</strong>
                          <span>First seen on slide {match.firstSlideIndex}</span>
                        </div>
                      ))}
                    </div>
                    <div className="action-row">
                      <button
                        className="primary-button"
                        disabled={historyImporting || (!historyPreview.matchedSongs.length && !historyPreview.missingSongs.length)}
                        onClick={() => void importHistoryPreview()}
                        type="button"
                      >
                        {historyImporting ? "Importing..." : "Create Worship Set"}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="search-empty">Select a deck to preview matched songs.</p>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
