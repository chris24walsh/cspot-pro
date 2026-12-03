"""Durable song arrangements; source versions are immutable for recovery."""

import shutil
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException

from app.modules.music.harmony_imports import recognition_jobs
from app.modules.music.harmony_schemas import HarmonyArrangement
from app.modules.music.models import Song

HARMONY_ROOT = Path("/app/storage/uploads/harmony")


def set_song_harmony(song: Song, value: dict | None, owner: str) -> Path | None:
    """Set both columns in the caller's transaction; return newly copied assets."""
    if value is None:
        song.harmony_data = None
        song.harmony_summary = None
        return None
    arrangement = HarmonyArrangement.model_validate(value)
    current = song.harmony_data or {}
    source = current.get("source")
    copied = None
    if arrangement.source_job_id:
        with recognition_jobs.lock:
            job = recognition_jobs.owned(arrangement.source_job_id, owner)
            if job.status != "ready":
                raise HTTPException(409, "Wait for the score import to finish before saving.")
            asset_id = str(uuid4())
            copied = HARMONY_ROOT / asset_id
            copied.mkdir(parents=True)
            try:
                originals = [path for path in job.directory.glob("original.*") if path.is_file()]
                if not originals:
                    originals = [path for path in job.directory.glob("source.*") if path.is_file()]
                if len(originals) != 1:
                    raise HTTPException(
                        409, "The source score has expired. Please import it again."
                    )
                original = originals[0]
                shutil.copyfile(original, copied / f"source{original.suffix}")
                files = [
                    job.directory / "arrangement.musicxml",
                    *job.directory.glob("preview-*.png"),
                ]
                for path in files:
                    if path.is_file():
                        shutil.copyfile(path, copied / path.name)
                source = {
                    "id": asset_id,
                    "extension": original.suffix,
                    "pages": job.pages,
                    "musicxml": (copied / "arrangement.musicxml").is_file(),
                }
            except Exception:
                shutil.rmtree(copied, ignore_errors=True)
                raise
    data = arrangement.model_dump(exclude={"source_job_id"})
    revision = str(uuid4())
    data.update(revision=revision, source=source)
    song.harmony_data = data
    song.harmony_summary = {
        "revision": revision,
        "title": data["title"],
        "duration": data["duration"],
        "parts": [part["name"] for part in data["parts"]],
        "source": source,
    }
    return copied


def song_harmony_asset(song: Song, kind: str) -> tuple[Path, str]:
    source = (song.harmony_summary or {}).get("source")
    if not source:
        raise HTTPException(404, "No source score is saved for this song.")
    try:
        from uuid import UUID

        root = HARMONY_ROOT / str(UUID(source["id"]))
    except (ValueError, KeyError, TypeError) as exc:
        raise HTTPException(404, "Source score not found.") from exc
    if kind == "original":
        name = f"source{source['extension']}"
    elif kind == "musicxml":
        name = "arrangement.musicxml"
    elif kind.startswith("page-") and kind[5:].isdigit():
        page = int(kind[5:])
        if not 1 <= page <= source["pages"]:
            raise HTTPException(404, "Score page not found.")
        name = f"preview-{page}.png"
    else:
        raise HTTPException(404, "Score file not found.")
    path = root / name
    if not path.is_file():
        raise HTTPException(404, "The saved source score is unavailable.")
    return path, name
