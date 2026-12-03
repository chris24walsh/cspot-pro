import io
import time
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from music21 import converter, instrument, meter, note, stream, tempo
from PIL import Image
from pypdf import PdfWriter

from app.core.config import settings
from app.modules.music.harmony import router
from app.modules.music.harmony_conversion import convert_musicxml
from app.modules.music.harmony_imports import (
    MAX_UPLOAD,
    RETENTION_SECONDS,
    RecognitionJobs,
    prepare_source,
)


def picture():
    data = io.BytesIO()
    Image.new("RGB", (640, 480), "white").save(data, "PNG")
    return data.getvalue()


def finish(job):
    deadline = time.monotonic() + 15
    while job.completed_at is None and time.monotonic() < deadline:
        time.sleep(0.02)
    assert job.completed_at is not None, "Recognition did not finish"


@pytest.fixture
def manager(tmp_path, monkeypatch):
    score = stream.Score()
    part = stream.Part()
    part.partName = "Soprano"
    part.append(note.Note("C5", quarterLength=4))
    score.append(part)
    source = tmp_path / "sample.musicxml"
    score.write("musicxml", fp=source)
    engine = tmp_path / "recogniser"
    engine.write_text(
        "#!/usr/bin/env python3\nimport shutil, sys\nfrom pathlib import Path\n"
        "output = Path(sys.argv[sys.argv.index('-output') + 1])\n"
        f"shutil.copy({str(source)!r}, output / 'score.xml')\n"
    )
    engine.chmod(0o755)
    monkeypatch.setattr(settings, "harmony_audiveris_bin", str(engine))
    jobs = RecognitionJobs()
    yield jobs
    jobs.shutdown()


def test_image_job_outputs_preview_musicxml_and_playable_midi(manager):
    state = manager.start("singer", picture(), ".png", True)
    job = manager.owned(state["id"], "singer")
    finish(job)
    assert job.status == "ready", job.error
    assert (job.directory / "preview-1.png").is_file()
    assert (job.directory / "arrangement.musicxml").is_file()
    music = converter.parse(job.directory / "arrangement.mid")
    assert len(music.recurse().notes) == 1
    assert music.parts[0].recurse().notes[0].pitch.nameWithOctave == "C5"
    directory = job.directory
    manager.cancel(job.id, "singer")
    assert not directory.exists()
    with pytest.raises(HTTPException) as error:
        manager.owned(job.id, "singer")
    assert error.value.status_code == 404


def test_job_ownership_and_expiry(manager):
    state = manager.start("owner", picture(), ".png", False)
    with pytest.raises(HTTPException) as error:
        manager.owned(state["id"], "other")
    assert error.value.status_code == 404
    job = manager.owned(state["id"], "owner")
    finish(job)
    job.completed_at = time.monotonic() - RETENTION_SECONDS - 1
    directory = job.directory
    manager.cleanup()
    assert not directory.exists()
    assert not manager.jobs


def test_busy_and_cancellation_kill_background_process(manager, tmp_path, monkeypatch):
    engine = Path(settings.harmony_audiveris_bin)
    marker = tmp_path / "started"
    engine.write_text(
        "#!/usr/bin/env python3\nimport time\nfrom pathlib import Path\n"
        f"Path({str(marker)!r}).touch()\ntime.sleep(30)\n"
    )
    state = manager.start("owner", picture(), ".png", False)
    job = manager.owned(state["id"], "owner")
    deadline = time.monotonic() + 3
    while not marker.exists() and time.monotonic() < deadline:
        time.sleep(0.01)
    assert marker.exists()
    with pytest.raises(HTTPException) as error:
        manager.start("other", picture(), ".png", False)
    assert error.value.status_code == 409
    directory = job.directory
    manager.cancel(job.id, "owner")
    finish(job)
    assert job.status == "cancelled"
    assert not directory.exists()


def test_recognition_timeout_remains_recoverable(manager, monkeypatch):
    import app.modules.music.harmony_imports as imports

    monkeypatch.setattr(imports, "JOB_SECONDS", 0)
    state = manager.start("owner", picture(), ".png", False)
    job = manager.owned(state["id"], "owner")
    finish(job)
    assert job.status == "failed"
    assert "too long" in job.error


def test_pdf_limits_and_invalid_image(tmp_path):
    writer = PdfWriter()
    for _ in range(9):
        writer.add_blank_page(width=595, height=842)
    data = io.BytesIO()
    writer.write(data)
    for payload, suffix, message in [
        (data.getvalue(), ".pdf", "8 score pages"),
        (b"not an image", ".png", "could not be opened"),
        (b"x" * (MAX_UPLOAD + 1), ".png", "12 MB"),
    ]:
        with pytest.raises(HTTPException) as error:
            prepare_source(payload, suffix, tmp_path)
        assert message in error.value.detail


def test_photo_rotation_and_transparency_are_normalised(tmp_path):
    original = Image.new("RGBA", (20, 10), (0, 0, 0, 0))
    data = io.BytesIO()
    original.save(data, "PNG")
    assert prepare_source(data.getvalue(), ".png", tmp_path) == 1
    assert (tmp_path / "original.png").read_bytes() == data.getvalue()
    with Image.open(tmp_path / "source.png") as normalised:
        assert normalised.mode == "RGB"
        assert normalised.getpixel((0, 0)) == (255, 255, 255)


def test_shared_staff_voices_remain_separate_with_tempo_and_order(tmp_path):
    score = stream.Score()
    part = stream.Part()
    part.partName = "SA"
    part.insert(0, instrument.Piano())
    for number in [1, 2]:
        measure = stream.Measure(number=number)
        measure.insert(0, meter.TimeSignature("4/4"))
        if number == 1:
            measure.insert(0, tempo.MetronomeMark(number=60))
        for voice_id in ["1", "2"] if number == 1 else ["2", "1"]:
            voice = stream.Voice(id=voice_id)
            voice.append(note.Note("C5" if voice_id == "1" else "G4", quarterLength=4))
            measure.insert(0, voice)
        part.append(measure)
    score.append(part)
    source = tmp_path / "source.musicxml"
    score.write("musicxml", fp=source)
    convert_musicxml(source.read_bytes(), tmp_path, split_voices=True)
    result = converter.parse(tmp_path / "arrangement.mid")
    assert len(result.parts) == 2
    assert [{n.pitch.nameWithOctave for n in p.recurse().notes} for p in result.parts] == [
        {"C5"},
        {"G4"},
    ]
    assert result.recurse().getElementsByClass(tempo.MetronomeMark).first().number == 60
    names = [p.partName for p in result.parts]
    assert names == ["SA · voice 1", "SA · voice 2"]


def test_recognition_routes_require_authentication():
    app = FastAPI()
    app.include_router(router)
    with TestClient(app) as client:
        for path in [
            "/harmony/recognitions/missing",
            "/harmony/recognitions/missing/preview/1",
            "/harmony/recognitions/missing/files/mid",
        ]:
            assert client.get(path).status_code == 401


def test_incomplete_repeat_directions_play_printed_order_with_warning(tmp_path):
    from music21 import repeat

    score = stream.Score()
    part = stream.Part()
    measure = stream.Measure(number=1)
    measure.append(note.Note("C5", quarterLength=4))
    # A partial scan may include a return direction but omit its segno marker.
    measure.insert(0, repeat.DalSegno())
    part.append(measure)
    score.append(part)
    source = tmp_path / "source.musicxml"
    score.write("musicxml", fp=source)
    messages = convert_musicxml(source.read_bytes(), tmp_path, split_voices=True)
    assert any("printed order" in message for message in messages)
    result = converter.parse(tmp_path / "arrangement.mid")
    assert len(result.recurse().notes) == 1
    assert b"Dal Segno" in (tmp_path / "arrangement.musicxml").read_bytes()
