from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator, model_validator


class BroadcastCameraSource(BaseModel):
    enabled: bool = True
    id: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    label: str = Field(min_length=1, max_length=120)
    url: str = Field(min_length=1, max_length=2000)
    dwell_seconds: int | None = Field(default=None, ge=1, le=3600)
    b_roll: bool = False
    digital_pan: bool = False
    zoom: float = Field(default=1, ge=1, le=4)
    crop_x: float = Field(default=50, ge=0, le=100)
    crop_y: float = Field(default=50, ge=0, le=100)


class BroadcastAudioSource(BaseModel):
    id: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    label: str = Field(min_length=1, max_length=120)
    url: str = Field(min_length=1, max_length=2000)
    gain_db: float = Field(default=0, ge=-30, le=24)
    mix_enabled: bool = True
    role: Literal["room", "desk", "media", "other"] = "other"


class BroadcastAudioSourceRead(BaseModel):
    id: str
    label: str
    url: str | None = None
    stream_name: str | None = None
    gain_db: float = 0
    mix_enabled: bool = True
    role: Literal["room", "desk", "media", "other"] = "other"


class BroadcastAudioSceneChannel(BaseModel):
    gain_db: float = Field(default=0, ge=-30, le=24)
    enabled: bool = False


class BroadcastAudioScene(BaseModel):
    id: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    label: str = Field(min_length=1, max_length=80)
    channels: dict[str, BroadcastAudioSceneChannel] = Field(default_factory=dict)
    room_media_enabled: bool = False


class ServiceScheduleRule(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=120)
    plan_type: str = Field(min_length=1, max_length=120)
    weekday: int = Field(ge=0, le=6)
    pre_service_start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    countdown_start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    service_start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    cleanup_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    enabled: bool = True

    @model_validator(mode="after")
    def validate_time_order(self) -> "ServiceScheduleRule":
        times = [
            self.pre_service_start,
            self.countdown_start,
            self.service_start,
            self.cleanup_time,
        ]
        if times != sorted(times):
            raise ValueError(
                "Schedule times must run from Welcome through countdown, service start, and cleanup"
            )
        return self


class RemoteContributionRead(BaseModel):
    id: str
    label: str
    stream_name: str


class BroadcastViewerSettingsRead(BaseModel):
    remote_contribution: RemoteContributionRead | None = None
    audio_mix_mode: Literal["mixer"] = "mixer"
    mixer_program_source_id: str | None = None
    stream_title: str
    stream_description: str | None = None
    camera_url: str | None = None
    camera_sources: list[BroadcastCameraSource] = Field(default_factory=list)
    audio_sources: list[BroadcastAudioSourceRead] = Field(default_factory=list)
    audio_scenes: list[BroadcastAudioScene] = Field(default_factory=list)
    active_audio_scene: str = "pastor"
    audio_scene_automation: bool = True
    active_camera_id: str | None = None
    camera_cycle_seconds: int
    camera_cycle_started_at: datetime | None = None
    camera_fade_ms: int
    live_audio_url: str | None = None
    live_audio_source: str
    live_audio_stream_name: str | None = None
    manual_live_audience: Literal["off", "public", "admins"] = "off"
    mixer_name: str | None = None
    mixer_protocol: str
    mixer_control_url: str | None = None
    mixer_notes: str | None = None
    slide_delay_ms: int
    auto_record_sermons: bool
    recording_grace_seconds: int
    pre_service_audio_url: str | None = None
    pre_service_room_audio_enabled: bool = True
    pre_service_minutes: int
    service_schedules: list[ServiceScheduleRule] = Field(default_factory=list)
    starting_soon_message: str
    offline_message: str


class BroadcastViewerSettingsUpdate(BaseModel):
    audio_mix_mode: Literal["mixer"] | None = None
    mixer_program_source_id: str | None = Field(default=None, max_length=80)
    stream_title: str | None = Field(default=None, max_length=180)
    stream_description: str | None = None
    camera_url: str | None = None
    camera_sources: list[BroadcastCameraSource] | None = Field(default=None, max_length=8)
    audio_sources: list[BroadcastAudioSource] | None = Field(default=None, max_length=8)
    audio_scenes: list[BroadcastAudioScene] | None = Field(default=None, max_length=12)
    active_audio_scene: str | None = Field(default=None, max_length=40)
    audio_scene_automation: bool | None = None
    active_camera_id: str | None = Field(default=None, max_length=80)
    camera_cycle_seconds: int | None = Field(default=None, ge=0, le=3600)
    camera_fade_ms: int | None = Field(default=None, ge=0, le=10000)
    live_audio_url: str | None = None
    live_audio_source: str | None = Field(default=None, max_length=100)
    mixer_name: str | None = Field(default=None, max_length=160)
    mixer_protocol: str | None = Field(default=None, max_length=40)
    mixer_control_url: str | None = Field(default=None, max_length=2000)
    mixer_notes: str | None = Field(default=None, max_length=2000)
    slide_delay_ms: int | None = Field(default=None, ge=0, le=10000)
    auto_record_sermons: bool | None = None
    recording_grace_seconds: int | None = Field(default=None, ge=0, le=600)
    pre_service_audio_url: str | None = None
    pre_service_room_audio_enabled: bool | None = None
    pre_service_minutes: int | None = Field(default=None, ge=0, le=180)
    service_schedules: list[ServiceScheduleRule] | None = Field(default=None, max_length=24)
    starting_soon_message: str | None = Field(default=None, max_length=240)
    offline_message: str | None = Field(default=None, max_length=240)

    @field_validator("mixer_control_url")
    @classmethod
    def validate_mixer_control_url(cls, value: str | None) -> str | None:
        if value and urlsplit(value).scheme.lower() not in {"http", "https"}:
            raise ValueError("Mixer control URL must use http or https")
        return value


class ManualLivestreamUpdate(BaseModel):
    audience: Literal["off", "public", "admins"]


class LivestreamHeartbeat(BaseModel):
    client_session_id: str = Field(min_length=8, max_length=80)
    plan_id: str | None = None
    viewing: bool = True
    playback_active: bool = False


class LivestreamViewerRead(BaseModel):
    user_id: str
    name: str
    email: str
    started_at: datetime
    last_seen_at: datetime
    duration_seconds: int
    watching_now: bool


class LivestreamEventRead(BaseModel):
    id: str
    title: str
    audience: str
    plan_id: str | None = None
    started_at: datetime
    ended_at: datetime | None = None
    watching_now: int
    unique_viewers: int
    total_watch_seconds: int
    viewers: list[LivestreamViewerRead] = Field(default_factory=list)


class BroadcastRecordingStart(BaseModel):
    plan_id: str
    plan_item_id: str | None = None


class BroadcastRecordingTrim(BaseModel):
    remove_selection: bool = False
    start_seconds: float = Field(ge=0, allow_inf_nan=False)
    end_seconds: float = Field(gt=0, allow_inf_nan=False)
    replace_original: bool = False


class BroadcastRecordingRename(BaseModel):
    title: str | None = Field(default=None, max_length=220)


class RecordingVisualSegment(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    start_seconds: float = Field(ge=0, allow_inf_nan=False)
    end_seconds: float = Field(gt=0, allow_inf_nan=False)
    kind: Literal["bible", "image", "montage", "background"]
    title: str | None = Field(default=None, max_length=220)
    text: str | None = Field(default=None, max_length=1200)
    file_ids: list[str] = Field(default_factory=list, max_length=100)
    dwell_seconds: float | None = Field(default=None, ge=1, le=3600, allow_inf_nan=False)


class RecordingVisualUpdate(BaseModel):
    segments: list[RecordingVisualSegment] = Field(max_length=500)


class RecordingVisualPreview(RecordingVisualUpdate):
    at_seconds: float = Field(ge=0, allow_inf_nan=False)


class BroadcastRecordingRead(BaseModel):
    id: str
    file_name: str = "recording.m4a"
    source: str = "obs"
    plan_id: str | None = None
    plan_item_id: str | None = None
    title: str
    custom_title: str | None = None
    status: str
    media_kind: str
    content_type: str | None = None
    size_bytes: int | None = None
    duration_seconds: int | None = None
    recorded_at: datetime | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    pending_stop_at: datetime | None = None
    pending_stop_reason: str | None = None
    end_reason: str | None = None
    visible_at: datetime | None = None
    public_token: str | None = None
    published_at: datetime | None = None
    archived_at: datetime | None = None
    timeline: list[dict[str, object]] = Field(default_factory=list)
    visual_segments: list[RecordingVisualSegment] = Field(default_factory=list)


class PublicRecordingRead(BaseModel):
    title: str
    recorded_at: datetime | None = None
    duration_seconds: int | None = None
    audio_url: str
    slides: list[dict[str, object]] = Field(default_factory=list)
