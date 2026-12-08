"""Trim sermon audio as a replacement or a separate compact copy."""

import json
import math
import subprocess
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

from sqlalchemy.orm import Session

from app.modules.broadcast.models import BroadcastRecording
from app.modules.broadcast.recording import _media_duration


def trimmed_timeline(
    timeline: list[dict],
    start: float,
    end: float,
    slide_delay: float = 1.5,
) -> list[dict]:
    # Trimmed copies store display times with camera latency already applied.
    ordered = sorted(timeline, key=lambda event: event["at"])
    active = next(
        (event for event in reversed(ordered) if event["at"] + slide_delay <= start),
        ordered[0] if ordered else None,
    )
    result = [{**active, "at": 0}] if active else []
    for event in ordered:
        if event is not active and start < event["at"] + slide_delay < end:
            result.append({**event, "at": round(event["at"] + slide_delay - start, 3)})
    return result


def create_trimmed_recording(
    session: Session,
    recording: BroadcastRecording,
    start: float,
    end: float,
    timeline: list[dict],
    user_id: str,
    replace_original: bool = False,
    timeline_is_display_time: bool = False,
    remove_selection: bool = False,
) -> BroadcastRecording:
    if recording.status != "ready":
        raise ValueError("Only finished recordings can be trimmed")
    path = Path(recording.audio_file_path or recording.file_path)
    if not path.is_file():
        raise FileNotFoundError("Recording audio not found")
    duration = _media_duration(path)
    if duration is None:
        raise RuntimeError("Could not read recording duration")
    if not all(math.isfinite(value) for value in (start, end)) or not 0 <= start < end:
        raise ValueError("Choose a start before the end of the recording")
    # The stored duration is rounded to whole seconds; allow that rounding only.
    if end > duration + 0.5 or end - start < 1:
        raise ValueError("Select at least one second within the recording")
    end = min(end, duration)
    if end - start < 1:
        raise ValueError("Select at least one second within the recording")
    ranges = [(0.0, start), (end, duration)] if remove_selection else [(start, end)]
    ranges = [(a, b) for a, b in ranges if b > a]
    if sum(b - a for a, b in ranges) < 1:
        raise ValueError("Keep at least one second of the recording")
    output = path.with_name(f"sermon-trimmed-{uuid4().hex}.webm")
    backup: Path | None = None
    try:
        command = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error"]
        if remove_selection:
            command += ["-i", str(path)]
            filters = [
                f"[0:a:0]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[a{i}]"
                for i, (a, b) in enumerate(ranges)
            ]
            filters.append(
                "".join(f"[a{i}]" for i in range(len(ranges)))
                + f"concat=n={len(ranges)}:v=0:a=1[out]"
            )
            command += ["-filter_complex", ";".join(filters), "-map", "[out]"]
        else:
            command += [
                "-ss",
                f"{start:.3f}",
                "-i",
                str(path),
                "-t",
                f"{end - start:.3f}",
                "-map",
                "0:a:0",
            ]
        command += ["-vn", "-c:a", "libopus", "-b:a", "48k", str(output)]
        result = subprocess.run(command, capture_output=True, timeout=300, check=False)
        actual_duration = _media_duration(output) if output.is_file() else None
        if result.returncode or actual_duration is None or actual_duration <= 0:
            raise RuntimeError("Could not trim recording audio")
        rebased_timeline = []
        segments = json.loads(recording.visual_segments_json or "[]")
        rebased_segments = []
        offset = 0.0
        for range_start, range_end in ranges:
            rebased_timeline.extend(
                {**event, "at": round(event["at"] + offset, 3)}
                for event in trimmed_timeline(
                    timeline,
                    range_start,
                    range_end,
                    0 if timeline_is_display_time or recording.source == "trimmed-sermon" else 1.5,
                )
            )
            for segment in segments:
                a, b = (
                    max(range_start, segment["start_seconds"]),
                    min(range_end, segment["end_seconds"]),
                )
                if a >= b:
                    continue
                rebased = {
                    **segment,
                    "id": uuid4().hex,
                    "start_seconds": offset + a - range_start,
                    "end_seconds": offset + b - range_start,
                }
                if segment["kind"] == "montage" and a > segment["start_seconds"]:
                    dwell = segment.get("dwell_seconds") or 5
                    elapsed = a - segment["start_seconds"]
                    index = math.floor(elapsed / dwell + 1e-9)
                    ids = segment["file_ids"]
                    phase = max(0.0, elapsed - index * dwell)
                    remaining = dwell - phase
                    split = min(b, a + remaining)
                    first = {
                        **rebased,
                        "id": uuid4().hex,
                        "kind": "image",
                        "file_ids": [ids[index % len(ids)]],
                        "dwell_seconds": None,
                        "end_seconds": offset + split - range_start,
                    }
                    rebased_segments.append(first)
                    if split >= b:
                        continue
                    rebased["start_seconds"] = offset + split - range_start
                    index = (index + 1) % len(ids)
                    rebased["file_ids"] = ids[index:] + ids[:index]
                rebased_segments.append(rebased)
            offset += range_end - range_start
        start = ranges[0][0]
        if replace_original:
            backup = path.with_name(f".{path.name}.{uuid4().hex}.backup")
            path.replace(backup)
            output.replace(path)
            recording.size_bytes = path.stat().st_size
            recording.duration_seconds = math.ceil(actual_duration)
            recording.started_at = (
                recording.started_at + timedelta(seconds=start) if recording.started_at else None
            )
            recording.ended_at = (
                recording.started_at + timedelta(seconds=actual_duration)
                if recording.started_at
                else None
            )
            recording.end_reason = "Trimmed"
            recording.timeline_json = json.dumps(rebased_timeline)
            recording.visual_segments_json = json.dumps(rebased_segments)
            recording.source = "trimmed-sermon"
            session.commit()
            session.refresh(recording)
            backup.unlink(missing_ok=True)
            return recording
        copy = BroadcastRecording(
            plan_id=recording.plan_id,
            plan_item_id=recording.plan_item_id,
            created_by_user_id=user_id,
            title=f"{recording.title.removesuffix(' (trimmed)')[:210]} (trimmed)",
            custom_title=recording.custom_title,
            source="trimmed-sermon",
            media_kind="audio-slides",
            status="ready",
            file_path=str(output),
            audio_file_path=str(output),
            file_name=output.name,
            content_type="audio/webm; codecs=opus",
            size_bytes=output.stat().st_size,
            duration_seconds=math.ceil(actual_duration),
            recorded_at=recording.recorded_at,
            started_at=recording.started_at + timedelta(seconds=start)
            if recording.started_at
            else None,
            ended_at=recording.started_at + timedelta(seconds=start + actual_duration)
            if recording.started_at
            else None,
            end_reason="Trimmed copy",
            timeline_json=json.dumps(rebased_timeline),
            visual_segments_json=json.dumps(rebased_segments),
        )
        session.add(copy)
        session.commit()
    except Exception:
        session.rollback()
        output.unlink(missing_ok=True)
        if backup is not None and backup.is_file():
            path.unlink(missing_ok=True)
            backup.replace(path)
        raise
    session.refresh(copy)
    return copy
