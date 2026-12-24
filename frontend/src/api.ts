import { isNetworkDisplayLocation } from "./browserRouting";
import type { RhythmPreset, SongRhythm } from "./songRhythm";
import type { HarmonyArrangement, HarmonySummary } from "./harmonyImport";
import { appApiBasePath } from "./paths";

function defaultApiBaseUrl() {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }

  if (typeof window !== "undefined" && window.location.port === "5173") {
    return "http://localhost:8000";
  }

  return appApiBasePath();
}

export const API_BASE_URL = defaultApiBaseUrl();
export const AUTH_REQUIRED_EVENT = "cspot-pro:auth-required";
const DEFAULT_REQUEST_TIMEOUT_MS = 8000;
const DRIVE_SEARCH_TIMEOUT_MS = 30000;
const DECK_IMPORT_TIMEOUT_MS = 180000;
const DECK_RENDER_TIMEOUT_MS = 180000;
const LIVE_SYNC_TIMEOUT_MS = 30000;

export type ChangeDomain = "planning" | "music" | "identity";
export type ChangeRevisions = Record<ChangeDomain, number>;

export async function getChangeRevisions(): Promise<ChangeRevisions> {
  const response = await getJson<{ revisions: ChangeRevisions }>("/api/v1/change-revision");
  return response.revisions;
}

function buildApiUrl(path: string) {
  // Only the TV bookmark uses the anonymous display API. Management and media
  // receiver URLs retain their normal authentication requirements.
  if (typeof window !== "undefined" && isNetworkDisplayLocation(window.location)
    && /^\/api\/v1\/(presentation\/(live|pointer)(\/|$)|planning\/plans(\/|$)|music\/songs$|broadcast\/viewer-settings$|library\/files\/)/.test(path)) {
    path = path.replace("/api/v1/", "/api/v1/tv/");
  }
  const base = API_BASE_URL.endsWith("/") ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
  if (base.endsWith("/api") && path.startsWith("/api/")) {
    return `${base}${path.slice(4)}`;
  }
  return `${base}${path}`;
}

export function buildAbsoluteApiUrl(path: string) {
  return buildApiUrl(path);
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface PlanSummary {
  id: string;
  title: string;
  subtitle: string | null;
  service_date: string;
  status: string;
  plan_type: string;
  leader_id: string | null;
  item_count: number;
}

export interface WorshipLeaderAssignment {
  service_date: string;
  leader_id: string;
}

export interface PlanType {
  id: string;
  name: string;
  description: string | null;
  starts_at: string | null;
  automation_start: string | null;
  default_duration_minutes: number | null;
  active: boolean;
  default_outline: Array<{
    id?: string | null;
    parent_id?: string | null;
    item_type: string;
    title: string;
    sequence: string;
    comment: string | null;
    presentation_options?: PresentationOptions;
  }>;
}

export interface PlanItem {
  id: string;
  plan_id: string;
  parent_item_id?: string | null;
  song_id: string | null;
  item_type: string;
  sequence: string;
  title: string;
  planned_start?: string | null;
  comment: string | null;
  key_signature: string | null;
  files: PlanItemFile[];
  teacher_notes: string | null;
  montage_random?: boolean;
  auto_collapse_items?: boolean;
  presentation_options?: PresentationOptions;
}

export interface BibleReadingOptions {
  reference: string;
  text: string;
  verses_per_slide: number;
  limit_to_passage: boolean;
}

export interface PresentationOptions {
  bible_reading?: BibleReadingOptions;
  worship_section_id?: string;
  service_placement?: boolean;
  template_id?: string;
  scheduled_start?: string;
  backing_audio_id?: string;
  stop_backing_audio?: boolean;
  auto_collapse_items?: boolean;
  end_after_section?: boolean;
  dwell_seconds?: number;
  auto_advance_seconds?: number;
  transition?: "fade" | "cut" | "slide";
  fit_mode?: "contain" | "cover";
  overlay_text?: string;
  overlay_mode?: "none" | "static" | "countdown";
  overlay_countdown_seconds?: number;
  overlay_countdown_until?: string;
  overlay_position?: "top-left" | "top" | "top-right" | "left" | "centre" | "right" | "bottom-left" | "bottom" | "bottom-right";
  overlay_size?: "small" | "medium" | "large";
  overlay_font_scale?: number;
  overlay_font?: "sans" | "serif" | "display" | "mono";
  overlay_panel_opacity?: number;
  overlay_background_dim?: number;
  auto_advance?: boolean;
  repeat?: boolean;
  announcement_date?: string;
  announcement_location?: string;
  announcement_contact?: string;
  announcement_url?: string;
  announcement_layout?: "image" | "text" | "split" | "background";
  audio_scene_id?: string;
  display_targets?: Array<"church" | "livestream">;
}

export interface PlanHistorySnapshotItem {
  id: string;
  parent_item_id?: string | null;
  item_type: string;
  sequence: string;
  title: string;
  planned_start?: string | null;
  comment: string | null;
  key_signature: string | null;
  song_id: string | null;
}

export interface PlanHistoryEntry {
  id: string;
  entity_id?: string;
  entity_type?: string;
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
  label: string;
  before: PlanHistorySnapshotItem[];
  after: PlanHistorySnapshotItem[];
  affected: string | null;
  change_type: string;
  restorable: boolean;
  data_before?: Record<string, unknown>;
  data_after?: Record<string, unknown>;
}

export interface PlanItemFile {
  id: string;
  file_id: string;
  sort_order: number;
  persistent?: boolean;
  display_name: string;
  content_type: string | null;
}

export interface PlanDetail {
  id: string;
  plan_type_id: string;
  plan_type: string;
  service_date: string;
  title: string;
  subtitle: string | null;
  leader_id: string | null;
  teacher_id: string | null;
  status: string;
  info: string | null;
  queued_start: string | null;
  service_start: string | null;
  items: PlanItem[];
}

export interface Song {
  harmony?: HarmonySummary | null;
  id: string;
  title: string;
  alternate_title: string | null;
  author: string | null;
  lyrics: string | null;
  chords: string | null;
  rhythm?: SongRhythm | null;
  ccli_number: string | null;
  book_reference: string | null;
  license: string | null;
  sequence: string | null;
  youtube_id: string | null;
  external_link: string | null;
  worship_role: string | null;
  energy: number | null;
  tempo: string | null;
  theme_tags: string | null;
  lyrics_status: string;
}

export interface WorshipSuggestedSong {
  song: Song;
  slot: string;
  score: number;
  reason: string;
  usage: {
    use_count: number;
    last_used: string | null;
  };
}

export interface WorshipSetSuggestion {
  songs: WorshipSuggestedSong[];
}

export interface WorshipSongUsage {
  song_id: string;
  use_count: number;
  last_used: string | null;
}

export interface Role {
  id: string;
  name: string;
  description: string | null;
  system_role: boolean;
}

export interface Instrument {
  id: string;
  name: string;
  sort_order: number;
}

export interface TeamAssignment {
  id: string;
  plan_id: string;
  user_id: string | null;
  user_name: string | null;
  role_label: string;
  instrument_id: string | null;
  instrument_name: string | null;
  status: string;
  notes: string | null;
  confirmed: boolean;
  requested: boolean;
  available: boolean;
}

export interface TeamAssignmentPayload {
  plan_id: string;
  user_id: string | null;
  role_label: string;
  instrument_id: string | null;
  status: string;
  notes: string | null;
}

export interface Resource {
  id: string;
  name: string;
  description: string | null;
  resource_type: string | null;
}

export interface ResourcePayload {
  name: string;
  description: string | null;
  resource_type: string | null;
}

export interface PlanResource {
  id: string;
  plan_id: string;
  resource_id: string;
  resource_name: string;
  resource_type: string | null;
  notes: string | null;
}

export interface PlanResourcePayload {
  plan_id: string;
  resource_id: string;
  notes: string | null;
}

export interface StoredFile {
  id: string;
  category_id: string | null;
  song_id: string | null;
  display_name: string;
  content_type: string | null;
  checksum: string | null;
  flatten_builds: boolean;
}

export interface ItemFile {
  id: string;
  plan_item_id: string;
  file_id: string;
  sort_order: number;
  persistent: boolean;
  display_name: string;
  content_type: string | null;
}

export interface RenderedSlide {
  index: number;
  image_url: string;
  original_index: number | null;
  build_index: number;
  build_count: number;
}

export interface PresentationLiveSyncState {
  plan_id: string;
  session_id: string | null;
  presenter_id: string | null;
  status: string;
  index: number;
  plan_item_id: string | null;
  slide_offset: number;
  updated_at: number;
  countdown_started_at?: Record<string, number>;
  theme: "dark" | "light";
  blanked: boolean;
  fullscreen: boolean;
  video_action: "play" | "pause" | "stop" | "fade-stop" | null;
  video_action_at: number | null;
  service_stage?: "pre_service" | "ready" | "service" | "post_service";
  pre_service_phase?: "waiting" | "montage" | "countdown" | "complete" | null;
  auto_started?: boolean;
  worship_coupled?: boolean;
}

export interface PresentationLiveService {
  plan_id: string;
  title: string;
  subtitle: string | null;
  service_date: string;
  plan_type: string;
  item_count: number;
  session_id: string;
  status: string;
  index: number;
  plan_item_id: string | null;
  slide_offset: number;
  updated_at: number;
  countdown_started_at?: Record<string, number>;
  output_owner_id: string;
  output_heartbeat_at: number;
  output_active?: boolean;
  service_stage?: "pre_service" | "ready" | "service" | "post_service";
  pre_service_phase?: "waiting" | "montage" | "countdown" | "complete" | null;
  rehearsal?: boolean;
}

export interface PresentationOutputStatus {
  plan_id: string;
  active: boolean;
  owner_id: string | null;
  heartbeat_at: number | null;
  claimed: boolean;
}

export interface BibleVersion {
  id: string;
  code: string;
  name: string;
  language: string | null;
  license: string | null;
}

export interface BibleBook {
  id: string;
  name: string;
  abbreviation: string;
  testament: string;
  sort_order: number;
}

export interface BiblePassage {
  version: string;
  reference: string;
  text: string;
}

export interface BibleSearchHit {
  version: string;
  reference: string;
  text: string;
  book: string;
  chapter: number;
  verse_from: number;
  verse_to: number;
}

export interface Message {
  id: string;
  thread_id: string;
  sender_id: string | null;
  sender_name: string | null;
  body: string;
  created_at: string;
}

export interface MessageThread {
  id: string;
  subject: string;
  creator_id: string | null;
  creator_name: string | null;
  participant_count: number;
  message_count: number;
  latest_message: string | null;
  created_at: string;
}

export interface MessageThreadDetail extends MessageThread {
  messages: Message[];
}

export interface MessageThreadPayload {
  subject: string;
  creator_id: string | null;
  participant_ids: string[];
  body: string;
}

export interface MessagePayload {
  sender_id: string | null;
  body: string;
}

export interface LyricsImportPayload {
  title: string;
  author: string | null;
  lyrics: string;
  source_url: string | null;
  source_label: string | null;
  song_id: string | null;
}

export interface LyricsImportResult {
  song_id: string;
  title: string;
  status: string;
}

export interface ParsedSlide {
  index: number;
  title: string;
  text: string;
}

export interface ParsedSlideDeck {
  filename: string;
  format: string;
  slide_count: number;
  slides: ParsedSlide[];
  notes: string[];
}

export interface CustomProviderSearchResult {
  provider: string;
  status: string;
  matches: CustomProviderMatch[];
  notes: string[];
}

export interface CustomProviderMatch {
  id: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
}

export interface CustomProviderSelectResult {
  provider: string;
  status: string;
  title: string | null;
  output_text: string | null;
  notes: string[];
}

export interface User {
  id: string;
  email: string;
  username: string;
  name: string;
  start_page: string | null;
  calendar_color: string | null;
  calendar_avatar: string | null;
  worship_max_sundays_per_month: number | null;
  sunday_school_max_sundays_per_month: number | null;
  email_confirmed: boolean;
  active: boolean;
  roles: string[];
  password_set: boolean;
  invite_pending: boolean;
  registration_pending: boolean;
  registration_requested_at: string | null;
}

export interface SelfRegistrationStatus { enabled: boolean; registration_url: string | null; }
export interface SelfRegistrationResult { detail: string; email_sent: boolean; }

export interface Member {
  id: string;
  email: string;
  username: string;
  name: string;
  active: boolean;
  roles: string[];
  calendar_color: string | null;
  calendar_avatar: string | null;
  worship_max_sundays_per_month: number | null;
  sunday_school_max_sundays_per_month: number | null;
  approved_serving_areas: string[];
  serving_rotation_modes: Record<string, VolunteerRotationMode>;
  unavailable: VolunteerUnavailability[];
}

export type VolunteerFrequency = "weekly" | "monthly" | "quarterly" | "semi_yearly" | "occasional";
export type VolunteerStatus = "pending" | "approved" | "declined";
export type VolunteerRotationMode = "auto" | "manual" | "disabled";
export type ServingAssignmentInterval = "weekly" | "biweekly" | "triweekly" | "monthly";
export interface ServingArea { id: string; key: string; name: string; category: string; description: string | null; assignment_interval: ServingAssignmentInterval; legacy_role_name: string | null; }
export interface ServingRoleCategory { id: string; name: string; }
export interface VolunteerPreference { id: string; user_id: string; area: ServingArea; status: VolunteerStatus; initiated_by: "volunteer" | "admin"; admin_attention_pending: boolean; preferred_frequency: VolunteerFrequency; frequency_count: number; frequency_period: VolunteerFrequencyPeriod; rotation_mode: VolunteerRotationMode; suspended_by: "user" | "admin" | null; availability_notes: string | null; admin_notes: string | null; reviewed_at: string | null; }
export type VolunteerFrequencyPeriod = "week" | "month" | "quarter" | "year";
export interface VolunteerUnavailability { id: string; starts_on: string; ends_on: string; note: string | null; role_keys: string[] | null; }
export interface ServingProfile { user: User; areas: ServingArea[]; preferences: VolunteerPreference[]; unavailable: VolunteerUnavailability[]; }
export interface VolunteerAdminRecord { user_id: string; user_name: string; user_email: string; preference: VolunteerPreference; unavailable: VolunteerUnavailability[]; }

export interface SessionUser extends User {
  permissions: string[];
}

export interface BootstrapStatus {
  available: boolean;
}

export interface PlanPayload {
  plan_type_id: string;
  service_date: string;
  title: string;
  subtitle: string | null;
  leader_id: string | null;
  teacher_id: string | null;
  status: string;
  info: string | null;
  queued_start?: string | null;
  service_start?: string | null;
}

export interface PlanItemPayload {
  parent_item_id?: string | null;
  item_type: string;
  sequence: string;
  title: string;
  planned_start?: string | null;
  comment: string | null;
  key_signature: string | null;
  song_id: string | null;
  teacher_notes?: string | null;
  montage_random?: boolean;
  auto_collapse_items?: boolean;
  presentation_options?: PresentationOptions;
  default_groups?: string[];
  save_template?: boolean;
}

export interface PlanHistoryPayload {
  label: string;
  before: PlanHistorySnapshotItem[];
  after: PlanHistorySnapshotItem[];
  affected?: string | null;
  change_type?: string;
  restorable?: boolean;
}

export interface UserPayload {
  email: string;
  username: string | null;
  name: string;
  start_page: string | null;
  calendar_color: string | null;
  calendar_avatar: string | null;
  worship_max_sundays_per_month: number | null;
  sunday_school_max_sundays_per_month: number | null;
  email_confirmed: boolean;
  active: boolean;
  role_names: string[];
  password?: string | null;
}

export interface UserInvitePayload {
  email: string;
  username: string | null;
  name: string;
  start_page: string | null;
  calendar_color: string | null;
  calendar_avatar: string | null;
  worship_max_sundays_per_month: number | null;
  sunday_school_max_sundays_per_month: number | null;
  email_confirmed: boolean;
  active: boolean;
  role_names: string[];
}

export interface UserInviteResponse {
  user: User;
  invitation_url: string;
  email_sent: boolean;
  expires_at: string;
}

export interface PasswordResetAdminResponse {
  reset_url: string;
  email_sent: boolean;
  expires_at: string;
}

export interface EmailTestResponse {
  sent: boolean;
  recipient: string;
}

export interface BroadcastCameraSource {
  enabled?: boolean;
  id: string;
  label: string;
  url: string;
  dwell_seconds?: number | null;
  b_roll?: boolean;
  digital_pan?: boolean;
  zoom?: number;
  crop_x?: number;
  crop_y?: number;
}

export interface BroadcastAudioSource {
  id: string;
  label: string;
  url: string | null;
  stream_name: string | null;
  gain_db: number;
  mix_enabled: boolean;
  role: "room" | "desk" | "media" | "other";
}

export interface BroadcastAudioScene {
  id: string;
  label: string;
  channels: Record<string, { gain_db: number; enabled: boolean }>;
  room_media_enabled?: boolean;
}

export interface ServiceScheduleRule {
  id: string;
  name: string;
  plan_type: string;
  weekday: number;
  pre_service_start: string;
  countdown_start: string;
  service_start: string;
  cleanup_time: string;
  enabled: boolean;
}

export interface BroadcastViewerSettings {
  remote_contribution?: { id: string; label: string; stream_name: string } | null;
  audio_mix_mode?: "mixer";
  mixer_program_source_id?: string | null;
  stream_title: string;
  stream_description: string | null;
  camera_url: string | null;
  camera_sources: BroadcastCameraSource[];
  audio_sources: BroadcastAudioSource[];
  audio_scenes: BroadcastAudioScene[];
  active_audio_scene: string;
  audio_scene_automation: boolean;
  active_camera_id: string | null;
  camera_cycle_seconds: number;
  camera_cycle_started_at: string | null;
  camera_fade_ms: number;
  live_audio_url: string | null;
  live_audio_source: string;
  live_audio_stream_name: string | null;
  manual_live_audience: "off" | "public" | "admins";
  mixer_name: string | null;
  mixer_protocol: "none" | "web" | "bridge" | "audio-only";
  mixer_control_url: string | null;
  mixer_notes: string | null;
  slide_delay_ms: number;
  auto_record_sermons: boolean;
  recording_grace_seconds: number;
  pre_service_audio_url: string | null;
  pre_service_room_audio_enabled: boolean;
  pre_service_minutes: number;
  service_schedules: ServiceScheduleRule[];
  starting_soon_message: string;
  offline_message: string;
}

export interface RecordingVisualSegment {
  id: string;
  start_seconds: number;
  end_seconds: number;
  kind: "bible" | "image" | "montage" | "background";
  title?: string;
  text?: string;
  file_ids?: string[];
  dwell_seconds?: number;
}

export interface BroadcastRecording {
  visual_segments?: RecordingVisualSegment[];
  source?: string;
  visible_at?: string | null;
  public_token: string | null;
  published_at: string | null;
  archived_at: string | null;
  id: string;
  file_name: string;
  plan_id: string | null;
  plan_item_id: string | null;
  title: string;
  custom_title: string | null;
  status: "recording" | "paused" | "ready" | "failed";
  media_kind: string;
  content_type: string | null;
  size_bytes: number | null;
  duration_seconds: number | null;
  recorded_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  pending_stop_at: string | null;
  pending_stop_reason: string | null;
  end_reason: string | null;
  timeline: Array<{
    at: number;
    plan_item_id: string;
    slide_offset: number;
    item_title?: string;
    item_type?: string;
    files?: Array<{
      file_id: string;
      display_name: string;
      content_type: string | null;
      sort_order: number;
    }>;
  }>;
}

export interface LivestreamViewer {
  user_id: string;
  name: string;
  email: string;
  started_at: string;
  last_seen_at: string;
  duration_seconds: number;
  watching_now: boolean;
}

export interface LivestreamEvent {
  id: string;
  title: string;
  audience: string;
  plan_id: string | null;
  started_at: string;
  ended_at: string | null;
  watching_now: number;
  unique_viewers: number;
  total_watch_seconds: number;
  viewers: LivestreamViewer[];
}

export interface GoogleDriveStatus {
  configured: boolean;
  connected: boolean;
  account_email: string | null;
  account_name: string | null;
  scope: string | null;
  connected_at: string | null;
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mime_type: string;
  modified_time: string | null;
  web_view_link: string | null;
  source_kind: string;
}

export interface GoogleDriveImportResponse {
  file: StoredFile;
  source: GoogleDriveFile;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  channel_title: string;
  thumbnail_url: string | null;
}

export interface YouTubeSearchResult {
  items: YouTubeVideo[];
  next_page_token: string | null;
}

export interface SiteContentBlock {
  id: string;
  key: string;
  label: string;
  block_type: string;
  value: string;
  draft_value: string | null;
  published: boolean;
  updated_at: string;
}

export interface SiteContentBlockPayload {
  label?: string | null;
  block_type?: string | null;
  value: string;
  published?: boolean;
}

export interface SundaySchoolLesson {
  id: string;
  lesson_date: string;
  status: string;
  teacher_name: string;
  theme: string;
  bible_reference: string;
  bible_story: string;
  crafts: string;
  songs: string;
  games: string;
  source_notes: string;
  teacher_notes: string;
  board_items: SundaySchoolBoardItem[];
  created_at: string;
  updated_at: string;
}

export interface SundaySchoolLessonPayload {
  lesson_date: string;
  status: string;
  teacher_name: string;
  theme: string;
  bible_reference: string;
  bible_story: string;
  crafts: string;
  songs: string;
  games: string;
  source_notes: string;
  teacher_notes: string;
  board_items: SundaySchoolBoardItem[];
}

export interface SundaySchoolBoardItem {
  id: string;
  kind: "resource" | "file" | "content";
  title: string;
  detail?: string;
  resource_id?: string;
  file_id?: string;
  file_name?: string;
  element_type?: string;
  reference?: string;
  story_id?: string;
  verse_game?: SundaySchoolVerseGame;
}

export interface SundaySchoolVerse {
  text: string;
  reference: string;
}

export interface SundaySchoolVerseGame {
  last_week: SundaySchoolVerse;
  this_week: SundaySchoolVerse;
  translation?: string;
}

export interface SundaySchoolDisplayState extends SundaySchoolVerseGame {
  kind: "idle" | "song" | "verse" | "story" | "text";
  element_id: string;
  title: string;
  detail: string;
  story_id: string;
  step: number;
  blanked: boolean;
}

export interface SundaySchoolDisplayRead {
  lesson_date: string | null;
  lesson_title: string;
  state: SundaySchoolDisplayState;
  revision: number;
  connected: boolean;
  sound_ready: boolean;
}

export interface SundaySchoolCommand {
  action: "start" | "present" | "update" | "end_element" | "end";
  lesson_date: string;
  revision: number;
  lesson_title?: string;
  state?: SundaySchoolDisplayState;
  step?: number;
  blanked?: boolean;
}

export function getSundaySchoolDisplay(): Promise<SundaySchoolDisplayRead> {
  return getJson("/api/v1/sunday-school/display");
}

export function controlSundaySchoolDisplay(payload: SundaySchoolCommand): Promise<SundaySchoolDisplayRead> {
  return sendJson("/api/v1/sunday-school/display/control", "POST", payload);
}

export function heartbeatSundaySchoolDisplay(soundReady: boolean): Promise<SundaySchoolDisplayRead> {
  return sendJson("/api/v1/sunday-school/display/heartbeat", "POST", { sound_ready: soundReady });
}

export interface SundaySchoolHistoryEntry {
  id: string;
  actor_name: string | null;
  created_at: string;
  label: string;
  before: SundaySchoolLessonPayload;
  after: SundaySchoolLessonPayload;
}

export interface SundaySchoolResource {
  id: string;
  title: string;
  resource_type: string;
  age_group: string;
  source_title: string;
  theme: string;
  bible_reference: string;
  lesson_date: string | null;
  week_number: number | null;
  translation: string;
  file_name: string;
  file_path: string;
  page_start: number | null;
  page_end: number | null;
  summary: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SundaySchoolImportResult {
  scanned: number;
  imported: number;
}

export interface AuthActionToken {
  purpose: string;
  email: string;
  name: string;
  expires_at: string;
}

async function parseError(response: Response, suppressAuthEvent = false): Promise<never> {
  const text = await response.text();

  if (response.status === 401 && !suppressAuthEvent) {
    window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
  }

  if (response.status === 413) {
    throw new ApiError("The uploaded file is too large for the server or proxy to accept.", response.status);
  }

  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new ApiError("The server or proxy could not complete that request right now.", response.status);
  }

  if (text) {
    try {
      const parsed = JSON.parse(text) as { detail?: unknown };
      if (typeof parsed.detail === "string") {
        throw new ApiError(parsed.detail, response.status);
      }
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
    }
  }

  throw new ApiError(text || `API request failed: ${response.status}`, response.status);
}

async function fetchWithTimeout(
  input: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), init?.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("The server took too long to respond.", 408);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function getJson<T>(
  path: string,
  options?: { suppressAuthEvent?: boolean; timeoutMs?: number },
): Promise<T> {
  const response = await fetchWithTimeout(buildApiUrl(path), {
    credentials: "include",
    cache: "no-store",
    timeoutMs: options?.timeoutMs,
  });

  if (!response.ok) {
    return parseError(response, options?.suppressAuthEvent);
  }
  return response.json() as Promise<T>;
}

async function sendJson<T>(
  path: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body: unknown,
  options?: { suppressAuthEvent?: boolean; timeoutMs?: number },
): Promise<T> {
  const response = await fetchWithTimeout(buildApiUrl(path), {
    method,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    timeoutMs: options?.timeoutMs,
  });

  if (!response.ok) {
    return parseError(response, options?.suppressAuthEvent);
  }

  return response.json() as Promise<T>;
}

async function deleteRequest(path: string, options?: { suppressAuthEvent?: boolean }): Promise<void> {
  const response = await fetchWithTimeout(buildApiUrl(path), {
    method: "DELETE",
    credentials: "include",
  });

  if (!response.ok) {
    return parseError(response, options?.suppressAuthEvent);
  }
}

async function uploadForm<T>(path: string, body: FormData, options?: { suppressAuthEvent?: boolean }): Promise<T> {
  const response = await fetchWithTimeout(buildApiUrl(path), {
    method: "POST",
    credentials: "include",
    body,
  });

  if (!response.ok) {
    return parseError(response, options?.suppressAuthEvent);
  }

  return response.json() as Promise<T>;
}

export async function getBootstrapStatus(): Promise<BootstrapStatus> {
  return getJson<BootstrapStatus>("/api/v1/identity/auth/bootstrap-status");
}

export async function bootstrapAdmin(payload: {
  email: string;
  name: string;
  password: string;
}): Promise<SessionUser> {
  return sendJson<SessionUser>("/api/v1/identity/auth/bootstrap", "POST", payload, {
    suppressAuthEvent: true,
  });
}

export async function login(payload: { identifier: string; password: string; remember?: boolean }): Promise<SessionUser> {
  return sendJson<SessionUser>("/api/v1/identity/auth/login", "POST", payload, {
    suppressAuthEvent: true,
  });
}

export async function getAuthActionToken(token: string): Promise<AuthActionToken> {
  const encoded = window.encodeURIComponent(token);
  return getJson<AuthActionToken>(`/api/v1/identity/auth/action-token?token=${encoded}`, {
    suppressAuthEvent: true,
  });
}

export async function completeAuthAction(payload: {
  token: string;
  password: string;
}): Promise<SessionUser> {
  return sendJson<SessionUser>("/api/v1/identity/auth/action-token/complete", "POST", payload, {
    suppressAuthEvent: true,
  });
}

export async function requestPasswordReset(payload: { email: string }): Promise<{ detail: string }> {
  return sendJson<{ detail: string }>("/api/v1/identity/auth/password-reset/request", "POST", payload, {
    suppressAuthEvent: true,
  });
}

export async function getSelfRegistrationStatus(): Promise<SelfRegistrationStatus> {
  return getJson<SelfRegistrationStatus>("/api/v1/identity/auth/registration-status", { suppressAuthEvent: true });
}

export async function selfRegister(payload: { name: string; email: string; username: string | null; password: string }): Promise<SelfRegistrationResult> {
  return sendJson<SelfRegistrationResult>("/api/v1/identity/auth/register", "POST", payload, { suppressAuthEvent: true });
}

export async function verifyRegistrationEmail(token: string): Promise<SelfRegistrationResult> {
  return sendJson<SelfRegistrationResult>("/api/v1/identity/auth/email-verification/complete", "POST", { token }, { suppressAuthEvent: true });
}

export async function logout(): Promise<void> {
  return deleteRequest("/api/v1/identity/auth/logout", { suppressAuthEvent: true });
}

export async function getSessionUser(): Promise<SessionUser> {
  return getJson<SessionUser>("/api/v1/identity/auth/me", { suppressAuthEvent: true });
}

export async function updateMyProfile(payload: { name?: string; email?: string; username?: string; calendar_avatar?: string | null }): Promise<SessionUser> {
  return sendJson<SessionUser>("/api/v1/identity/auth/me", "PATCH", payload);
}

export async function getServingProfile(): Promise<ServingProfile> { return getJson<ServingProfile>("/api/v1/identity/serving/profile"); }
export async function getServingAreas(): Promise<ServingArea[]> { return getJson<ServingArea[]>("/api/v1/identity/serving/areas"); }
export async function getServingRoleCategories(): Promise<ServingRoleCategory[]> { return getJson<ServingRoleCategory[]>("/api/v1/identity/serving/admin/categories"); }
export async function createServingRoleCategory(name: string): Promise<ServingRoleCategory> { return sendJson<ServingRoleCategory>("/api/v1/identity/serving/admin/categories", "POST", { name }); }
export async function updateServingRoleCategory(id: string, name: string): Promise<ServingRoleCategory> { return sendJson<ServingRoleCategory>(`/api/v1/identity/serving/admin/categories/${id}`, "PATCH", { name }); }
export async function removeServingRoleCategory(id: string): Promise<void> { return deleteRequest(`/api/v1/identity/serving/admin/categories/${id}`); }
export async function createServingRole(payload: { name: string; category: string; description: string | null; assignment_interval: ServingAssignmentInterval }): Promise<ServingArea> { return sendJson<ServingArea>("/api/v1/identity/serving/admin/roles", "POST", payload); }
export async function updateServingRole(id: string, payload: { name: string; category: string; description: string | null; assignment_interval: ServingAssignmentInterval }): Promise<ServingArea> { return sendJson<ServingArea>(`/api/v1/identity/serving/admin/roles/${id}`, "PATCH", payload); }
export async function removeServingRole(id: string): Promise<void> { return deleteRequest(`/api/v1/identity/serving/admin/roles/${id}`); }
export async function saveVolunteerPreference(areaKey: string, payload: { preferred_frequency: VolunteerFrequency; frequency_count: number; frequency_period: VolunteerFrequencyPeriod; rotation_mode: VolunteerRotationMode; availability_notes: string | null }): Promise<VolunteerPreference> { return sendJson<VolunteerPreference>(`/api/v1/identity/serving/preferences/${areaKey}`, "PUT", payload); }
export async function withdrawVolunteerPreference(areaKey: string): Promise<void> { return deleteRequest(`/api/v1/identity/serving/preferences/${areaKey}`); }
export async function decideServingInvitation(areaKey: string, status: "approved" | "declined"): Promise<VolunteerPreference> { return sendJson<VolunteerPreference>(`/api/v1/identity/serving/preferences/${areaKey}/decision`, "PATCH", { status }); }
export async function updateOwnServingSuspension(areaKey: string, suspended: boolean): Promise<VolunteerPreference> { return sendJson<VolunteerPreference>(`/api/v1/identity/serving/preferences/${areaKey}/suspension`, "PATCH", { suspended }); }
export async function addVolunteerUnavailability(payload: { starts_on: string; ends_on: string; note: string | null; role_keys: string[] | null }): Promise<VolunteerUnavailability> { return sendJson<VolunteerUnavailability>("/api/v1/identity/serving/unavailability", "POST", payload); }
export async function removeVolunteerUnavailability(id: string): Promise<void> { return deleteRequest(`/api/v1/identity/serving/unavailability/${id}`); }
export async function getUserUnavailability(userId: string): Promise<VolunteerUnavailability[]> { return getJson<VolunteerUnavailability[]>(`/api/v1/identity/serving/admin/users/${userId}/unavailability`); }
export async function addUserUnavailability(userId: string, payload: { starts_on: string; ends_on: string; note: string | null; role_keys: string[] | null }): Promise<VolunteerUnavailability> { return sendJson<VolunteerUnavailability>(`/api/v1/identity/serving/admin/users/${userId}/unavailability`, "POST", payload); }
export async function updateUserUnavailability(userId: string, id: string, payload: { starts_on: string; ends_on: string; note: string | null; role_keys: string[] | null }): Promise<VolunteerUnavailability> { return sendJson<VolunteerUnavailability>(`/api/v1/identity/serving/admin/users/${userId}/unavailability/${id}`, "PATCH", payload); }
export async function removeUserUnavailability(userId: string, id: string): Promise<void> { return deleteRequest(`/api/v1/identity/serving/admin/users/${userId}/unavailability/${id}`); }
export async function getVolunteerAdminRecords(): Promise<VolunteerAdminRecord[]> { return getJson<VolunteerAdminRecord[]>("/api/v1/identity/serving/admin/volunteers"); }
export async function reviewVolunteerPreference(id: string, payload: { status: VolunteerStatus; preferred_frequency?: VolunteerFrequency; frequency_count?: number; frequency_period?: VolunteerFrequencyPeriod; rotation_mode?: VolunteerRotationMode; admin_notes?: string | null }): Promise<VolunteerPreference> { return sendJson<VolunteerPreference>(`/api/v1/identity/serving/admin/volunteers/${id}`, "PATCH", payload); }
export async function updateAdminServingSuspension(id: string, suspended: boolean): Promise<VolunteerPreference> { return sendJson<VolunteerPreference>(`/api/v1/identity/serving/admin/volunteers/${id}/suspension`, "PATCH", { suspended }); }
export async function inviteVolunteer(userId: string, areaKey: string, payload: { preferred_frequency: VolunteerFrequency; frequency_count: number; frequency_period: VolunteerFrequencyPeriod; rotation_mode: VolunteerRotationMode; availability_notes: string | null }): Promise<VolunteerPreference> { return sendJson<VolunteerPreference>(`/api/v1/identity/serving/admin/users/${userId}/preferences/${areaKey}`, "PUT", payload); }
export async function acknowledgeVolunteerAttention(userId: string): Promise<void> { await sendJson<{ ok: boolean }>(`/api/v1/identity/serving/admin/users/${userId}/attention/read`, "POST", {}); }
export async function removeVolunteerPreference(id: string): Promise<void> { return deleteRequest(`/api/v1/identity/serving/admin/volunteers/${id}`); }

export async function getPlanTypes(): Promise<PlanType[]> {
  return getJson<PlanType[]>("/api/v1/planning/plan-types");
}

export async function createPlanType(payload: Omit<PlanType, "id">): Promise<PlanType> {
  return sendJson<PlanType>("/api/v1/planning/plan-types", "POST", payload);
}

export async function updatePlanType(planTypeId: string, payload: Partial<Omit<PlanType, "id">>): Promise<PlanType> {
  return sendJson<PlanType>(`/api/v1/planning/plan-types/${planTypeId}`, "PATCH", payload);
}

export async function getPlans(): Promise<PlanSummary[]> {
  return getJson<PlanSummary[]>("/api/v1/planning/plans");
}

export interface StashedWorshipSet extends PlanDetail {
  stashed_at: string;
}

export async function getStashedWorshipSets(): Promise<StashedWorshipSet[]> {
  return getJson<StashedWorshipSet[]>("/api/v1/planning/plans/stashed-worship-sets");
}

export async function deleteStashedWorshipSet(planId: string): Promise<void> {
  return deleteRequest(`/api/v1/planning/plans/${planId}/stash`);
}

export async function getWorshipLeaderAssignments(): Promise<WorshipLeaderAssignment[]> {
  return getJson<WorshipLeaderAssignment[]>("/api/v1/planning/worship-leader-assignments");
}

export async function setWorshipLeaderAssignment(serviceDate: string, leaderId: string | null): Promise<WorshipLeaderAssignment | null> {
  return sendJson<WorshipLeaderAssignment | null>(`/api/v1/planning/worship-leader-assignments/${serviceDate}`, "PATCH", {
    leader_id: leaderId,
  });
}

export async function getPlan(planId: string): Promise<PlanDetail> {
  return getJson<PlanDetail>(`/api/v1/planning/plans/${planId}`);
}

export async function getPlanHistory(planId: string): Promise<PlanHistoryEntry[]> {
  return getJson<PlanHistoryEntry[]>(`/api/v1/planning/plans/${planId}/history`);
}

export async function getLivePresentationServices(): Promise<PresentationLiveService[]> {
  return getJson<PresentationLiveService[]>("/api/v1/presentation/live");
}

export async function getPresentationLiveState(planId: string): Promise<PresentationLiveSyncState> {
  return getJson<PresentationLiveSyncState>(`/api/v1/presentation/live/${planId}`);
}

export async function updatePresentationLiveState(
  planId: string,
  payload: {
    plan_id: string;
    index: number;
    plan_item_id: string | null;
    slide_offset: number;
    updated_at: number;
    expected_updated_at?: number;
    theme: "dark" | "light";
    blanked: boolean;
    fullscreen: boolean;
    video_action?: "play" | "pause" | "stop" | "fade-stop" | null;
    video_action_at?: number | null;
    service_stage?: "pre_service" | "ready" | "service" | "post_service";
    pre_service_phase?: "waiting" | "montage" | "countdown" | "complete" | null;
    worship_coupled?: boolean;
  },
): Promise<PresentationLiveSyncState> {
  return sendJson<PresentationLiveSyncState>(`/api/v1/presentation/live/${planId}`, "PATCH", payload, {
    timeoutMs: LIVE_SYNC_TIMEOUT_MS,
  });
}

export async function getPresentationOutputStatus(planId: string, now = Date.now()): Promise<PresentationOutputStatus> {
  return getJson<PresentationOutputStatus>(`/api/v1/presentation/output/${planId}?now=${now}`, {
    timeoutMs: LIVE_SYNC_TIMEOUT_MS,
  });
}

export async function updatePresentationOutputStatus(
  planId: string,
  payload: { owner_id: string; heartbeat_at: number; release?: boolean },
): Promise<PresentationOutputStatus> {
  return sendJson<PresentationOutputStatus>(`/api/v1/presentation/output/${planId}`, "PATCH", payload, {
    timeoutMs: LIVE_SYNC_TIMEOUT_MS,
  });
}

export async function createPlan(payload: PlanPayload): Promise<PlanDetail> {
  return sendJson<PlanDetail>("/api/v1/planning/plans", "POST", payload);
}

export async function updatePlan(planId: string, payload: Partial<PlanPayload>): Promise<PlanDetail> {
  return sendJson<PlanDetail>(`/api/v1/planning/plans/${planId}`, "PATCH", payload);
}

export async function createPlanHistoryEntry(planId: string, payload: PlanHistoryPayload): Promise<PlanHistoryEntry> {
  return sendJson<PlanHistoryEntry>(`/api/v1/planning/plans/${planId}/history`, "POST", payload);
}

export async function deletePlan(planId: string): Promise<void> {
  return deleteRequest(`/api/v1/planning/plans/${planId}`);
}

export async function restorePlan(planId: string): Promise<PlanDetail> {
  return sendJson<PlanDetail>(`/api/v1/planning/plans/${planId}/restore`, "POST", {});
}

export async function createPlanItem(planId: string, payload: PlanItemPayload): Promise<PlanItem> {
  return sendJson<PlanItem>(`/api/v1/planning/plans/${planId}/items`, "POST", payload);
}

export async function addMissingServiceSections(planId: string): Promise<PlanDetail> {
  return sendJson<PlanDetail>(`/api/v1/planning/plans/${planId}/service-scaffold`, "POST", {});
}

export async function saveServiceOutline(planId: string): Promise<PlanType> {
  return sendJson<PlanType>(`/api/v1/planning/plans/${planId}/save-outline`, "POST", {});
}

export async function insertSectionTemplate(planId: string, payload: { template_id: string | null; title: string; sequence: string; save_template: boolean }): Promise<PlanItem> {
  return sendJson<PlanItem>(`/api/v1/planning/plans/${planId}/sections`, "POST", payload);
}

export async function updatePlanItem(
  itemId: string,
  payload: Partial<PlanItemPayload>,
): Promise<PlanItem> {
  return sendJson<PlanItem>(`/api/v1/planning/items/${itemId}`, "PATCH", payload);
}

export type PlanItemMove = { plan_id: string; parent_item_id: string | null; after_item_id: string | null };

export async function movePlanItem(itemId: string, payload: PlanItemMove): Promise<PlanItem> {
  return sendJson<PlanItem>(`/api/v1/planning/items/${itemId}/move`, "POST", payload);
}

export async function deletePlanItem(itemId: string): Promise<void> {
  return deleteRequest(`/api/v1/planning/items/${itemId}`);
}

export async function getRhythmPresets(): Promise<RhythmPreset[]> {
  return getJson<RhythmPreset[]>("/api/v1/music/rhythm-presets");
}

export async function createRhythmPreset(payload: Omit<RhythmPreset, "id">): Promise<RhythmPreset> {
  return sendJson<RhythmPreset>("/api/v1/music/rhythm-presets", "POST", payload);
}

export async function getSongs(): Promise<Song[]> {
  return getJson<Song[]>("/api/v1/music/songs");
}

export async function getWorshipSetSuggestion(limit = 5, slots: string[] = [], categories: string[] = []): Promise<WorshipSetSuggestion> {
  const search = new URLSearchParams({ limit: String(limit) });
  slots.forEach((slot) => search.append("slots", slot));
  categories.forEach((category) => search.append("categories", category));
  return getJson<WorshipSetSuggestion>(`/api/v1/music/worship-suggestions?${search.toString()}`);
}

export async function recordWorshipSuggestionRejection(songId: string, slot: string): Promise<void> {
  await sendJson("/api/v1/music/worship-suggestion-feedback", "POST", {
    song_id: songId,
    slot,
    action: "rejected",
  });
}

export async function getWorshipSongUsage(): Promise<WorshipSongUsage[]> {
  return getJson<WorshipSongUsage[]>("/api/v1/music/worship-usage");
}

export type SongSave = Omit<Song, "id" | "lyrics_status" | "harmony"> & { harmony_arrangement?: HarmonyArrangement | null };

export async function getSongHarmony(songId: string): Promise<HarmonyArrangement> {
  return getJson<HarmonyArrangement>(`/api/v1/music/songs/${songId}/harmony`);
}

export async function createSong(payload: SongSave): Promise<Song> {
  return sendJson<Song>("/api/v1/music/songs", "POST", payload);
}

export async function updateSong(
  songId: string,
  payload: Partial<SongSave>,
): Promise<Song> {
  return sendJson<Song>(`/api/v1/music/songs/${songId}`, "PATCH", payload);
}

export async function deleteSong(songId: string): Promise<void> {
  return deleteRequest(`/api/v1/music/songs/${songId}`);
}

export async function restoreSong(songId: string): Promise<Song> {
  return sendJson<Song>(`/api/v1/music/songs/${songId}/restore`, "POST", {});
}

export async function getRoles(): Promise<Role[]> {
  return getJson<Role[]>("/api/v1/identity/roles");
}

export async function getUsers(): Promise<User[]> {
  return getJson<User[]>("/api/v1/identity/users");
}

export async function getMembers(): Promise<Member[]> {
  return getJson<Member[]>("/api/v1/identity/members");
}

export async function createUser(payload: UserPayload): Promise<User> {
  return sendJson<User>("/api/v1/identity/users", "POST", payload);
}

export async function inviteUser(payload: UserInvitePayload): Promise<UserInviteResponse> {
  return sendJson<UserInviteResponse>("/api/v1/identity/users/invite", "POST", payload);
}

export async function updateUser(userId: string, payload: Partial<UserPayload>): Promise<User> {
  return sendJson<User>(`/api/v1/identity/users/${userId}`, "PATCH", payload);
}

export async function deactivateUser(userId: string): Promise<void> {
  return deleteRequest(`/api/v1/identity/users/${userId}`);
}

export async function approveSelfRegistration(userId: string): Promise<User> {
  return sendJson<User>(`/api/v1/identity/users/${userId}/registration/approve`, "POST", {});
}

export async function rejectSelfRegistration(userId: string): Promise<void> {
  return deleteRequest(`/api/v1/identity/users/${userId}/registration`);
}

export async function resendInvite(userId: string): Promise<UserInviteResponse> {
  return sendJson<UserInviteResponse>(`/api/v1/identity/users/${userId}/invite`, "POST", {});
}

export async function sendPasswordReset(userId: string): Promise<PasswordResetAdminResponse> {
  return sendJson<PasswordResetAdminResponse>(`/api/v1/identity/users/${userId}/password-reset`, "POST", {});
}

export async function sendTestEmail(payload: { email: string }): Promise<EmailTestResponse> {
  return sendJson<EmailTestResponse>("/api/v1/identity/email/test", "POST", payload);
}

export async function getBroadcastViewerSettings(): Promise<BroadcastViewerSettings> {
  return getJson<BroadcastViewerSettings>("/api/v1/broadcast/viewer-settings");
}

export async function updateBroadcastViewerSettings(
  payload: Partial<BroadcastViewerSettings>,
): Promise<BroadcastViewerSettings> {
  return sendJson<BroadcastViewerSettings>("/api/v1/broadcast/viewer-settings", "PATCH", payload);
}

export async function updateManualLivestream(
  audience: "off" | "public" | "admins",
): Promise<BroadcastViewerSettings> {
  return sendJson<BroadcastViewerSettings>("/api/v1/broadcast/manual-live", "PATCH", { audience });
}

export async function sendLivestreamHeartbeat(payload: {
  client_session_id: string;
  plan_id: string | null;
  viewing: boolean;
  playback_active: boolean;
}): Promise<void> {
  const response = await fetch(buildApiUrl("/api/v1/broadcast/viewer-heartbeat"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: !payload.viewing,
  });
  if (!response.ok) await parseError(response, true);
}

export async function getLivestreamViewership(): Promise<LivestreamEvent[]> {
  return getJson<LivestreamEvent[]>("/api/v1/broadcast/viewership");
}

export async function getBroadcastRecordings(includeArchived = false): Promise<BroadcastRecording[]> {
  return getJson<BroadcastRecording[]>(`/api/v1/broadcast/recordings${includeArchived ? "?include_archived=true" : ""}`);
}

export async function startBroadcastRecording(payload: {
  plan_id: string;
  plan_item_id: string | null;
}): Promise<BroadcastRecording> {
  return sendJson<BroadcastRecording>("/api/v1/broadcast/recordings/start", "POST", payload);
}

export async function stopBroadcastRecording(): Promise<BroadcastRecording | null> {
  return sendJson<BroadcastRecording | null>("/api/v1/broadcast/recordings/stop", "POST", {});
}

export async function pauseBroadcastRecording(): Promise<BroadcastRecording | null> {
  return sendJson<BroadcastRecording | null>("/api/v1/broadcast/recordings/pause", "POST", {});
}

export async function resumeBroadcastRecording(): Promise<BroadcastRecording | null> {
  return sendJson<BroadcastRecording | null>("/api/v1/broadcast/recordings/resume", "POST", {});
}

export function archiveBroadcastRecording(recordingId: string) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/archive`, "POST", {});
}

export function restoreBroadcastRecording(recordingId: string) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/archive`, "DELETE", {});
}

export function saveRecordingVisuals(recordingId: string, segments: RecordingVisualSegment[]) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/visuals`, "PUT", { segments });
}

export async function previewRecordingVisuals(recordingId: string, segments: RecordingVisualSegment[], atSeconds: number, signal: AbortSignal) {
  const response = await fetch(buildApiUrl(`/api/v1/broadcast/recordings/${recordingId}/visuals/preview`), {
    method: "POST", credentials: "include", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ segments, at_seconds: atSeconds }),
  });
  if (!response.ok) return parseError(response);
  const start = Number(response.headers.get("X-Preview-Start"));
  const end = Number(response.headers.get("X-Preview-End"));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new Error("Invalid preview timing.");
  return { blob: await response.blob(), start, end };
}

export function broadcastRecordingSlideUrl(recordingId: string, eventIndex: number, cacheKey = "") {
  return buildApiUrl(`/api/v1/broadcast/recordings/${recordingId}/slides/${eventIndex}.png${cacheKey ? `?v=${encodeURIComponent(cacheKey)}` : ""}`);
}

export function broadcastRecordingAudioUrl(recordingId: string) {
  return buildApiUrl(`/api/v1/broadcast/recordings/${recordingId}/audio`);
}

export function broadcastRecordingMp3Url(recordingId: string) {
  return buildApiUrl(`/api/v1/broadcast/recordings/${recordingId}/audio.mp3`);
}

export function broadcastLiveAudioUrl(mixKey?: string) {
  const query = mixKey ? `?mix=${encodeURIComponent(mixKey)}` : "";
  return buildApiUrl(`/api/v1/broadcast/live-audio${query}`);
}

export function broadcastLiveAudioMseUrl(mixKey?: string) {
  const query = mixKey ? `?mix=${encodeURIComponent(mixKey)}` : "";
  return buildApiUrl(`/api/v1/broadcast/live-audio.mp4${query}`);
}

export function broadcastAudioSourceTestUrl(sourceId: string) {
  return buildApiUrl(`/api/v1/broadcast/audio-sources/${encodeURIComponent(sourceId)}/test`);
}

export async function getGoogleDriveStatus(): Promise<GoogleDriveStatus> {
  return getJson<GoogleDriveStatus>("/api/v1/integrations/google-drive/status");
}

export async function disconnectGoogleDrive(): Promise<void> {
  return deleteRequest("/api/v1/integrations/google-drive/connection");
}

export async function searchGoogleDriveFiles(
  query: string,
  folderPath?: string,
  kind: "deck" | "video" = "deck",
): Promise<GoogleDriveFile[]> {
  const search = new URLSearchParams({ q: query });
  if (folderPath) {
    search.set("folder_path", folderPath);
  }
  search.set("kind", kind);
  return getJson<GoogleDriveFile[]>(`/api/v1/integrations/google-drive/files?${search.toString()}`, {
    timeoutMs: DRIVE_SEARCH_TIMEOUT_MS,
  });
}

export async function searchYouTubeVideos(query: string, pageToken?: string): Promise<YouTubeSearchResult> {
  const search = new URLSearchParams({ q: query });
  if (pageToken) search.set("page_token", pageToken);
  return getJson<YouTubeSearchResult>(`/api/v1/integrations/youtube/search?${search.toString()}`);
}

export async function importGoogleDriveDeck(payload: {
  file_id: string;
  display_name?: string | null;
  flatten_builds?: boolean;
}): Promise<GoogleDriveImportResponse> {
  return sendJson<GoogleDriveImportResponse>("/api/v1/integrations/google-drive/import", "POST", payload, {
    timeoutMs: DECK_IMPORT_TIMEOUT_MS,
  });
}

export async function parseGoogleDriveDeck(fileId: string): Promise<ParsedSlideDeck> {
  return sendJson<ParsedSlideDeck>("/api/v1/integrations/google-drive/parse", "POST", { file_id: fileId }, {
    timeoutMs: DECK_IMPORT_TIMEOUT_MS,
  });
}

export async function getSiteContent(): Promise<SiteContentBlock[]> {
  return getJson<SiteContentBlock[]>("/api/v1/site/content", { suppressAuthEvent: true });
}

export async function getAdminSiteContent(): Promise<SiteContentBlock[]> {
  return getJson<SiteContentBlock[]>("/api/v1/site/content/admin", { suppressAuthEvent: true });
}

export async function updateSiteContentBlock(
  key: string,
  payload: SiteContentBlockPayload,
): Promise<SiteContentBlock> {
  return sendJson<SiteContentBlock>(
    `/api/v1/site/content/${encodeURIComponent(key)}`,
    "PATCH",
    payload,
    { suppressAuthEvent: true },
  );
}

export async function getSundaySchoolLessons(params?: {
  from_date?: string;
  to_date?: string;
}): Promise<SundaySchoolLesson[]> {
  const search = new URLSearchParams();
  if (params?.from_date) {
    search.set("from_date", params.from_date);
  }
  if (params?.to_date) {
    search.set("to_date", params.to_date);
  }
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return getJson<SundaySchoolLesson[]>(`/api/v1/sunday-school/lessons${suffix}`);
}

export async function createSundaySchoolLesson(
  payload: SundaySchoolLessonPayload,
): Promise<SundaySchoolLesson> {
  return sendJson<SundaySchoolLesson>("/api/v1/sunday-school/lessons", "POST", payload);
}

export async function updateSundaySchoolLesson(
  lessonId: string,
  payload: Partial<SundaySchoolLessonPayload>,
): Promise<SundaySchoolLesson> {
  return sendJson<SundaySchoolLesson>(`/api/v1/sunday-school/lessons/${lessonId}`, "PATCH", payload);
}

export async function getSundaySchoolLessonHistory(lessonId: string): Promise<SundaySchoolHistoryEntry[]> {
  return getJson<SundaySchoolHistoryEntry[]>(`/api/v1/sunday-school/lessons/${lessonId}/history`);
}

export async function getSundaySchoolResources(params?: {
  lesson_date?: string;
  week_number?: number;
  age_group?: string;
  resource_type?: string;
  query?: string;
}): Promise<SundaySchoolResource[]> {
  const search = new URLSearchParams();
  if (params?.lesson_date) {
    search.set("lesson_date", params.lesson_date);
  }
  if (params?.week_number) {
    search.set("week_number", String(params.week_number));
  }
  if (params?.age_group) {
    search.set("age_group", params.age_group);
  }
  if (params?.resource_type) {
    search.set("resource_type", params.resource_type);
  }
  if (params?.query) {
    search.set("query", params.query);
  }
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return getJson<SundaySchoolResource[]>(`/api/v1/sunday-school/resources${suffix}`);
}

export async function importSundaySchoolResources(): Promise<SundaySchoolImportResult> {
  return sendJson<SundaySchoolImportResult>("/api/v1/sunday-school/resources/import-local", "POST", {});
}

export function sundaySchoolResourceFileUrl(resourceId: string): string {
  return `/api/v1/sunday-school/resources/${encodeURIComponent(resourceId)}/file`;
}

export async function getInstruments(): Promise<Instrument[]> {
  return getJson<Instrument[]>("/api/v1/people/instruments");
}

export async function getTeamAssignments(planId: string): Promise<TeamAssignment[]> {
  return getJson<TeamAssignment[]>(`/api/v1/people/plans/${planId}/team`);
}

export async function createTeamAssignment(
  planId: string,
  payload: TeamAssignmentPayload,
): Promise<TeamAssignment> {
  return sendJson<TeamAssignment>(`/api/v1/people/plans/${planId}/team`, "POST", payload);
}

export async function updateTeamAssignment(
  assignmentId: string,
  payload: Partial<TeamAssignmentPayload>,
): Promise<TeamAssignment> {
  return sendJson<TeamAssignment>(`/api/v1/people/team/${assignmentId}`, "PATCH", payload);
}

export async function deleteTeamAssignment(assignmentId: string): Promise<void> {
  return deleteRequest(`/api/v1/people/team/${assignmentId}`);
}

export async function getResources(): Promise<Resource[]> {
  return getJson<Resource[]>("/api/v1/library/resources");
}

export async function createResource(payload: ResourcePayload): Promise<Resource> {
  return sendJson<Resource>("/api/v1/library/resources", "POST", payload);
}

export async function updateResource(
  resourceId: string,
  payload: Partial<ResourcePayload>,
): Promise<Resource> {
  return sendJson<Resource>(`/api/v1/library/resources/${resourceId}`, "PATCH", payload);
}

export async function deleteResource(resourceId: string): Promise<void> {
  return deleteRequest(`/api/v1/library/resources/${resourceId}`);
}

export async function getPlanResources(planId: string): Promise<PlanResource[]> {
  return getJson<PlanResource[]>(`/api/v1/library/plans/${planId}/resources`);
}

export async function createPlanResource(
  planId: string,
  payload: PlanResourcePayload,
): Promise<PlanResource> {
  return sendJson<PlanResource>(`/api/v1/library/plans/${planId}/resources`, "POST", payload);
}

export async function updatePlanResource(
  planResourceId: string,
  payload: Partial<PlanResourcePayload>,
): Promise<PlanResource> {
  return sendJson<PlanResource>(`/api/v1/library/plan-resources/${planResourceId}`, "PATCH", payload);
}

export async function deletePlanResource(planResourceId: string): Promise<void> {
  return deleteRequest(`/api/v1/library/plan-resources/${planResourceId}`);
}

export async function getBibleVersions(): Promise<BibleVersion[]> {
  return getJson<BibleVersion[]>("/api/v1/library/bible/versions");
}

export async function getFiles(params?: {
  song_id?: string;
  category_id?: string;
}): Promise<StoredFile[]> {
  const search = new URLSearchParams();
  if (params?.song_id) {
    search.set("song_id", params.song_id);
  }
  if (params?.category_id) {
    search.set("category_id", params.category_id);
  }

  const suffix = search.size ? `?${search.toString()}` : "";
  return getJson<StoredFile[]>(`/api/v1/library/files${suffix}`);
}

export async function uploadStoredFile(payload: {
  file: File;
  display_name?: string;
  category_id?: string;
  song_id?: string;
  flatten_builds?: boolean;
}): Promise<StoredFile> {
  const body = new FormData();
  body.set("upload", payload.file);
  if (payload.display_name) {
    body.set("display_name", payload.display_name);
  }
  if (payload.category_id) {
    body.set("category_id", payload.category_id);
  }
  if (payload.song_id) {
    body.set("song_id", payload.song_id);
  }
  if (payload.flatten_builds) {
    body.set("flatten_builds", "true");
  }
  return uploadForm<StoredFile>("/api/v1/library/files", body);
}

export async function getPreServiceMedia(): Promise<StoredFile[]> {
  return getJson<StoredFile[]>("/api/v1/library/pre-service-media");
}

export async function uploadPreServiceMedia(file: File): Promise<StoredFile> {
  const body = new FormData();
  body.set("upload", file);
  body.set("display_name", file.name);
  return uploadForm<StoredFile>("/api/v1/library/pre-service-media", body);
}

export async function deletePreServiceMedia(fileId: string): Promise<void> {
  return deleteRequest(`/api/v1/library/pre-service-media/${fileId}`);
}

export async function getItemFiles(planItemId: string): Promise<ItemFile[]> {
  return getJson<ItemFile[]>(`/api/v1/library/items/${planItemId}/files`);
}

export async function getFileSlides(fileId: string): Promise<RenderedSlide[]> {
  const slides = await getJson<RenderedSlide[]>(`/api/v1/library/files/${fileId}/slides`, {
    timeoutMs: DECK_RENDER_TIMEOUT_MS,
  });
  return slides.map((slide) => ({
    ...slide,
    image_url: slide.image_url.startsWith("http") ? slide.image_url : buildApiUrl(slide.image_url),
  }));
}

export async function attachItemFile(
  planItemId: string,
  payload: { file_id: string; sort_order: number; persistent?: boolean },
): Promise<ItemFile> {
  return sendJson<ItemFile>(`/api/v1/library/items/${planItemId}/files`, "POST", payload);
}

export async function updateItemFile(
  itemFileId: string,
  payload: { persistent: boolean },
): Promise<ItemFile> {
  return sendJson<ItemFile>(`/api/v1/library/item-files/${itemFileId}`, "PATCH", payload);
}

export async function deleteItemFile(itemFileId: string): Promise<void> {
  return deleteRequest(`/api/v1/library/item-files/${itemFileId}`);
}

export async function getBibleBooks(): Promise<BibleBook[]> {
  return getJson<BibleBook[]>("/api/v1/library/bible/books");
}

export async function getBiblePassage(
  versionCode: string,
  bookName: string,
  chapter: number,
  verseFrom: number,
  verseTo?: number,
): Promise<BiblePassage> {
  const params = verseTo ? `?verse_to=${verseTo}` : "";
  return getJson<BiblePassage>(
    `/api/v1/library/bible/passage/${encodeURIComponent(versionCode)}/${encodeURIComponent(
      bookName,
    )}/${chapter}/${verseFrom}${params}`,
  );
}

export async function searchBible(params: {
  q: string;
  version_code: string;
  search_type?: "auto" | "reference" | "keyword";
  limit?: number;
  offset?: number;
}): Promise<BibleSearchHit[]> {
  const search = new URLSearchParams({
    q: params.q,
    version_code: params.version_code,
    search_type: params.search_type ?? "auto",
  });
  if (params.limit) {
    search.set("limit", String(params.limit));
  }
  if (params.offset) {
    search.set("offset", String(params.offset));
  }
  return getJson<BibleSearchHit[]>(`/api/v1/library/bible/search?${search.toString()}`);
}

export async function getMessageThreads(): Promise<MessageThread[]> {
  return getJson<MessageThread[]>("/api/v1/communication/threads");
}

export async function getMessageThread(threadId: string): Promise<MessageThreadDetail> {
  return getJson<MessageThreadDetail>(`/api/v1/communication/threads/${threadId}`);
}

export async function createMessageThread(
  payload: MessageThreadPayload,
): Promise<MessageThreadDetail> {
  return sendJson<MessageThreadDetail>("/api/v1/communication/threads", "POST", payload);
}

export async function createMessage(
  threadId: string,
  payload: MessagePayload,
): Promise<Message> {
  return sendJson<Message>(`/api/v1/communication/threads/${threadId}/messages`, "POST", payload);
}

export async function deleteMessageThread(threadId: string): Promise<void> {
  return deleteRequest(`/api/v1/communication/threads/${threadId}`);
}

export async function saveLyricsImport(
  payload: LyricsImportPayload,
): Promise<LyricsImportResult> {
  return sendJson<LyricsImportResult>("/api/v1/imports/lyrics/save", "POST", payload);
}

export async function parseSlideDeck(file: File): Promise<ParsedSlideDeck> {
  const body = new FormData();
  body.set("upload", file);
  return uploadForm<ParsedSlideDeck>("/api/v1/imports/slides/parse", body);
}

export async function runCustomProviderSearch(searchTerm: string): Promise<CustomProviderSearchResult> {
  return sendJson<CustomProviderSearchResult>("/api/v1/imports/custom-provider/search", "POST", {
    search_term: searchTerm,
  });
}

export async function selectCustomProviderMatch(matchId: string): Promise<CustomProviderSelectResult> {
  return sendJson<CustomProviderSelectResult>("/api/v1/imports/custom-provider/select", "POST", {
    match_id: matchId,
  });
}

export function trimBroadcastRecording(recordingId: string, startSeconds: number, endSeconds: number, replaceOriginal = false, removeSelection = false) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/trim`, "POST", {
    start_seconds: startSeconds,
    end_seconds: endSeconds,
    replace_original: replaceOriginal,
    remove_selection: removeSelection,
  }, { timeoutMs: 330000 });
}

export interface RecordingVideoStatus {
  status: "idle" | "preparing" | "ready" | "failed" | "busy";
  message?: string;
}

export function getRecordingVideoStatus(recordingId: string) {
  return getJson<RecordingVideoStatus>(`/api/v1/broadcast/recordings/${recordingId}/video-export`);
}

export function prepareRecordingVideo(recordingId: string) {
  return sendJson<RecordingVideoStatus>(`/api/v1/broadcast/recordings/${recordingId}/video-export`, "POST", {});
}

export function broadcastRecordingVideoUrl(recordingId: string) {
  return buildApiUrl(`/api/v1/broadcast/recordings/${recordingId}/video`);
}

export function publishBroadcastRecording(recordingId: string) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/publish`, "POST", {});
}

export function renameBroadcastRecording(recordingId: string, title: string | null) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/title`, "PATCH", { title });
}

export function unpublishBroadcastRecording(recordingId: string) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/publish`, "DELETE", {});
}

export interface PublicRecording {
  title: string;
  recorded_at: string | null;
  duration_seconds: number | null;
  audio_url: string;
  slides: Array<{ at: number; image_url: string }>;
}

export function getPublicRecording(token: string) {
  return getJson<PublicRecording>(`/api/v1/broadcast/public-recordings/${encodeURIComponent(token)}`,
    { suppressAuthEvent: true });
}

export function publicRecordingAssetUrl(path: string) {
  const suffix = path.startsWith("/api/") ? path.slice(4) : path;
  return buildApiUrl(suffix.startsWith("/") ? suffix : `/${suffix}`);
}

export function controlPtzCruise(enabled: boolean, speed: number, sweep_seconds: number, camera_id = "default") {
  return sendJson<{ running: boolean; error: string | null }>("/api/v1/broadcast/ptz/cruise", "POST", { enabled, speed, sweep_seconds, camera_id });
}

export function getPtzCruiseStatus(cameraId = "default") {
  return getJson<{ running: boolean; error: string | null; devices: { id: string; label: string }[] }>(`/api/v1/broadcast/ptz/cruise?camera_id=${encodeURIComponent(cameraId)}`);
}

export function samplePtzAngle(direction: "left" | "right", camera_id = "default") {
  return sendJson<{ running: boolean; error: string | null }>("/api/v1/broadcast/ptz/sample", "POST", { direction, camera_id });
}

export interface PresentationMarkerStyle { color: string; thickness: number; }

export interface PresentationPointerState {
  zoom?: boolean;
  stroke_styles?: PresentationMarkerStyle[];
  strokes?: Array<Array<{ x: number; y: number }>>;
  slide_id: string;
  x: number;
  y: number;
  visible: boolean;
  updated_at: number;
}

export function getPresentationPointer(planId: string) {
  return getJson<PresentationPointerState | null>(`/api/v1/presentation/pointer/${planId}`);
}

export function updatePresentationPointer(planId: string, pointer: PresentationPointerState) {
  return sendJson<PresentationPointerState>(`/api/v1/presentation/pointer/${planId}`, "PATCH", pointer);
}

export function setRecordingVisibility(recordingId: string, visible: boolean) {
  return sendJson<BroadcastRecording>(`/api/v1/broadcast/recordings/${recordingId}/visibility`, visible ? "POST" : "DELETE", {});
}


export interface WorshipMusicTiming {
  owner_id: string; active: boolean; song_id: string; plan_item_id: string;
  start_index: number; first_bar_stop: number; position: number; bar_duration_ms: number; bar_durations_ms: number[] | null; total_bars: number; updated_at: number;
}
export interface WorshipMusicTimingRead {
  plan_id: string | null; revision: number; session_id: string | null; status: "stopped" | "running";
  timing: WorshipMusicTiming | null;
  pending: { timing: WorshipMusicTiming; effective_at: number; command_id: string } | null;
  command_id: string | null;
  server_now: number;
  owner: { owner_id: string | null; last_seen_at: number | null; connected: boolean };
}
export type WorshipMusicTimingCommand = {
  command_id: string; expected_revision: number; action: "start" | "reseat" | "stop";
  timing?: WorshipMusicTiming; owner_id?: string;
};
export function getWorshipMusicTiming(planId: string): Promise<WorshipMusicTimingRead> {
  return getJson<WorshipMusicTimingRead>(`/api/v1/presentation/music-timing/${planId}`);
}
export function commandWorshipMusicTiming(planId: string, command: WorshipMusicTimingCommand): Promise<WorshipMusicTimingRead & { command_id: string }> {
  return sendJson<WorshipMusicTimingRead & { command_id: string }>(`/api/v1/presentation/music-timing/${planId}/commands`, "POST", command);
}
export function heartbeatWorshipMusicTiming(planId: string, heartbeat: { session_id: string; revision: number; owner_id: string }): Promise<WorshipMusicTimingRead> {
  return sendJson<WorshipMusicTimingRead>(`/api/v1/presentation/music-timing/${planId}/heartbeat`, "PATCH", heartbeat);
}

export interface BandSelection { slide_id: string; updated_at: number }
export function getBandSelection(planId: string): Promise<{ selection: BandSelection | null }> {
  return getJson(`/api/v1/presentation/band-sync/${planId}`);
}
export function updateBandSelection(planId: string, slideId: string): Promise<{ selection: BandSelection | null }> {
  return sendJson(`/api/v1/presentation/band-sync/${planId}`, "PATCH", { slide_id: slideId });
}

export function updateRhythmPreset(id: string, payload: Omit<RhythmPreset, "id">): Promise<RhythmPreset> {
  return sendJson(`/api/v1/music/rhythm-presets/${encodeURIComponent(id)}`, "PATCH", payload);
}

export interface ServingManagement { areas: ServingArea[]; members: Array<{ id: string; name: string; direct_area_keys: string[] }>; }
export function getServingManagement(): Promise<ServingManagement> { return getJson<ServingManagement>("/api/v1/identity/serving/management"); }
export function getPendingRegistrations(): Promise<User[]> { return getJson<User[]>("/api/v1/identity/registrations"); }
export function getManagedServingAreas(userId: string): Promise<string[]> { return getJson<string[]>(`/api/v1/identity/users/${userId}/managed-serving-areas`); }
export function setManagedServingAreas(userId: string, areaIds: string[]): Promise<string[]> { return sendJson<string[]>(`/api/v1/identity/users/${userId}/managed-serving-areas`, "PUT", { area_ids: areaIds }); }
