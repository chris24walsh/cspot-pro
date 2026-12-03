"""Convert an uploaded MusicXML score to standard MIDI for practice."""
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response

from app.modules.identity.auth import require_permission
from app.modules.identity.models import User

router = APIRouter()


@router.post("/harmony/convert")
def convert_harmony_score(
    file: Annotated[UploadFile, File()],
    _user: Annotated[User, Depends(require_permission("songs:read"))],
) -> Response:
    if not (file.filename or "").lower().endswith((".musicxml", ".xml")):
        raise HTTPException(400, "Upload an uncompressed MusicXML file (.musicxml or .xml).")
    data = file.file.read(2_000_001)
    if len(data) > 2_000_000:
        raise HTTPException(413, "MusicXML files must be smaller than 2 MB.")
    try:
        data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(400, "MusicXML must use UTF-8 encoding.") from exc
    if b"\x00" in data:
        raise HTTPException(400, "MusicXML must use UTF-8 encoding.")
    if b"<!ENTITY" in data.upper() or re.search(br"<!DOCTYPE[^>]*\[", data, re.I):
        raise HTTPException(400, "MusicXML files containing entity declarations are not supported.")
    # Standard MusicXML files often include an external DTD; remove it rather
    # than letting an XML parser fetch it or rejecting ordinary exports.
    data = re.sub(br"<!DOCTYPE[^>]*>", b"", data, flags=re.I)
    try:
        from music21 import converter

        with TemporaryDirectory() as directory:
            source = Path(directory) / "score.musicxml"
            source.write_bytes(data)
            score = converter.parse(source, format="musicxml")
            target = Path(directory) / "score.mid"
            score.write("midi", fp=target)
            midi = target.read_bytes()
    except Exception as exc:
        raise HTTPException(400, "Could not convert this MusicXML score to MIDI.") from exc
    return Response(content=midi, media_type="audio/midi")
