"""Notation conversion and owner-scoped recognition routes for practice."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.modules.identity.auth import require_any_permission, require_permission
from app.modules.identity.models import User
from app.modules.music.harmony_conversion import convert_musicxml
from app.modules.music.harmony_imports import MAX_UPLOAD, recognition_jobs
from app.modules.music.harmony_songs import song_harmony_asset
from app.modules.music.routes import get_song_or_404

router = APIRouter()


@router.post("/harmony/sources", status_code=201)
def stage_harmony_source(
    file: Annotated[UploadFile, File()],
    user: Annotated[User, Depends(require_any_permission("songs:edit", "songs:create"))],
) -> dict:
    return recognition_jobs.stage_source(
        str(user.id),
        file.file.read(2_000_001),
        Path(file.filename or "").suffix.lower(),
    )


@router.get("/songs/{song_id}/harmony")
def get_song_harmony(
    song_id: str,
    _user: Annotated[User, Depends(require_permission("songs:read"))],
    session: Annotated[Session, Depends(get_session)],
) -> dict:
    song = get_song_or_404(session, song_id)
    if not song.harmony_data:
        raise HTTPException(404, "No harmony arrangement is saved for this song.")
    return song.harmony_data


@router.get("/songs/{song_id}/harmony/files/{kind}")
def get_song_harmony_file(
    song_id: str,
    kind: str,
    _user: Annotated[User, Depends(require_permission("songs:read"))],
    session: Annotated[Session, Depends(get_session)],
) -> FileResponse:
    path, name = song_harmony_asset(get_song_or_404(session, song_id), kind)
    return FileResponse(
        path,
        filename=None if kind.startswith("page-") else name,
        headers={"Cache-Control": "no-store"},
    )


@router.post("/harmony/convert")
def convert_harmony_score(
    file: Annotated[UploadFile, File()],
    _user: Annotated[User, Depends(require_permission("songs:read"))],
    split_voices: Annotated[bool, Form()] = False,
) -> Response:
    if not (file.filename or "").lower().endswith((".musicxml", ".xml")):
        raise HTTPException(400, "Upload an uncompressed MusicXML file (.musicxml or .xml).")
    data = file.file.read(2_000_001)
    if len(data) > 2_000_000:
        raise HTTPException(413, "MusicXML files must be smaller than 2 MB.")
    try:
        with TemporaryDirectory() as directory:
            messages = convert_musicxml(data, Path(directory), split_voices=split_voices)
            midi = (Path(directory) / "arrangement.mid").read_bytes()
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(400, "Could not convert this MusicXML score to MIDI.") from exc
    return Response(
        content=midi,
        media_type="audio/midi",
        headers={"X-Harmony-Warnings": json.dumps(messages), "Cache-Control": "no-store"},
    )


@router.post("/harmony/recognitions", status_code=202)
def recognise_harmony_score(
    file: Annotated[UploadFile, File()],
    user: Annotated[User, Depends(require_permission("songs:read"))],
    split_voices: Annotated[bool, Form()] = True,
) -> dict:
    return recognition_jobs.start(
        str(user.id),
        file.file.read(MAX_UPLOAD + 1),
        Path(file.filename or "").suffix.lower(),
        split_voices,
    )


@router.get("/harmony/recognitions/{job_id}")
def harmony_recognition_status(
    job_id: str,
    user: Annotated[User, Depends(require_permission("songs:read"))],
) -> dict:
    return recognition_jobs.owned(job_id, str(user.id)).read()


@router.delete("/harmony/recognitions/{job_id}", status_code=204)
def cancel_harmony_recognition(
    job_id: str,
    user: Annotated[User, Depends(require_permission("songs:read"))],
) -> Response:
    recognition_jobs.cancel(job_id, str(user.id))
    return Response(status_code=204)


@router.get("/harmony/recognitions/{job_id}/preview/{page}")
def harmony_recognition_preview(
    job_id: str,
    page: int,
    user: Annotated[User, Depends(require_permission("songs:read"))],
) -> FileResponse:
    job = recognition_jobs.owned(job_id, str(user.id))
    if not 1 <= page <= job.pages:
        raise HTTPException(404, "Score page not found.")
    path = job.directory / f"preview-{page}.png"
    if not path.is_file():
        raise HTTPException(404, "The score preview is not ready yet.")
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "no-store"})


@router.get("/harmony/recognitions/{job_id}/files/{kind}")
def harmony_recognition_file(
    job_id: str,
    kind: str,
    user: Annotated[User, Depends(require_permission("songs:read"))],
) -> FileResponse:
    job = recognition_jobs.owned(job_id, str(user.id))
    if job.status != "ready" or kind not in {"mid", "musicxml"}:
        raise HTTPException(404, "This score file is not available.")
    return FileResponse(
        job.directory / f"arrangement.{kind}",
        filename=f"arrangement.{kind}",
        media_type="audio/midi" if kind == "mid" else "application/vnd.recordare.musicxml+xml",
        headers={"Cache-Control": "no-store"},
    )
