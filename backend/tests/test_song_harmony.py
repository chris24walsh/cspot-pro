from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.identity.models import User
from app.modules.music import harmony_songs
from app.modules.music.harmony import get_song_harmony
from app.modules.music.harmony_imports import RecognitionJobs
from app.modules.music.harmony_schemas import HarmonyArrangement
from app.modules.music.models import Song
from app.modules.music.routes import create_song, get_song, update_song
from app.modules.music.schemas import SongCreate, SongUpdate
from app.modules.planning.models import HistoryEntry


def arrangement(**changes):
    return {
        "title": "SATB carol",
        "duration": 2.0,
        "source_key": "D",
        "follow_song_key": True,
        "transpose_offset": -12,
        "parts": [
            {"name": name, "notes": [{"time": 0, "duration": 2, "midi": pitch, "velocity": 0.8}]}
            for name, pitch in [("Soprano", 72), ("Bass", 48)]
        ],
        **changes,
    }


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine, tables=[User.__table__, Song.__table__, HistoryEntry.__table__]
    )
    jobs = RecognitionJobs()
    monkeypatch.setattr(harmony_songs, "recognition_jobs", jobs)
    monkeypatch.setattr(harmony_songs, "HARMONY_ROOT", tmp_path / "scores")
    with Session(engine) as session:
        user = User(id="singer", username="singer", name="Singer", email="singer@example.com")
        session.add(user)
        session.commit()
        yield session, user, jobs
    jobs.shutdown()


def test_arrangement_and_part_names_survive_reopening_and_partial_song_edits(workspace):
    session, user, _jobs = workspace
    saved = create_song(SongCreate(title="Carol", harmony_arrangement=arrangement()), user, session)
    assert saved.harmony.parts == ["Soprano", "Bass"]
    assert "notes" not in saved.model_dump_json()
    session.expunge_all()
    user = session.get(User, "singer")
    row = session.get(Song, saved.id)
    assert "harmony_data" in inspect(row).unloaded
    get_song(saved.id, user, session)
    assert "harmony_data" in inspect(row).unloaded
    data = get_song_harmony(saved.id, user, session)
    assert data["parts"][1]["notes"][0]["midi"] == 48
    assert data["source_key"] == "D"
    assert data["transpose_offset"] == -12
    assert "source_job_id" not in data
    updated = update_song(saved.id, SongUpdate(title="Renamed carol"), user, session)
    assert updated.harmony.revision == saved.harmony.revision
    renamed = arrangement(parts=[{**data["parts"][0], "name": "Descant"}, data["parts"][1]])
    updated = update_song(saved.id, SongUpdate(harmony_arrangement=renamed), user, session)
    assert updated.harmony.parts == ["Descant", "Bass"]
    assert updated.harmony.revision != saved.harmony.revision
    removed = update_song(saved.id, SongUpdate(harmony_arrangement=None), user, session)
    assert removed.harmony is None
    assert removed.title == "Renamed carol"
    with pytest.raises(HTTPException) as error:
        get_song_harmony(saved.id, user, session)
    assert error.value.status_code == 404


def test_source_is_promoted_out_of_temporary_import_storage(workspace):
    session, user, jobs = workspace
    source = b"MThd\x00\x00\x00\x06\x00\x00\x00\x01\x00\x60MTrk\x00\x00\x00\x04\x00\xff\x2f\x00"
    staged = jobs.stage_source(user.id, source, ".mid")
    saved = create_song(
        SongCreate(title="Carol", harmony_arrangement=arrangement(source_job_id=staged["id"])),
        user,
        session,
    )
    jobs.cancel(staged["id"], user.id)
    song = session.get(Song, saved.id)
    path, name = harmony_songs.song_harmony_asset(song, "original")
    assert name == "source.mid"
    assert path.read_bytes() == source
    # Renaming a line retains the durable source rather than needing re-upload.
    changed = update_song(saved.id, SongUpdate(harmony_arrangement=arrangement()), user, session)
    assert changed.harmony.source == saved.harmony.source


def test_cannot_save_another_users_staged_source(workspace):
    session, user, jobs = workspace
    staged = jobs.stage_source("other", b"MThdsource", ".mid")
    with pytest.raises(HTTPException) as error:
        create_song(
            SongCreate(title="Carol", harmony_arrangement=arrangement(source_job_id=staged["id"])),
            user,
            session,
        )
    assert error.value.status_code == 404
    session.rollback()
    assert not list(harmony_songs.HARMONY_ROOT.glob("*"))


def test_copied_source_is_cleaned_if_the_database_save_fails(workspace, monkeypatch):
    session, user, jobs = workspace
    staged = jobs.stage_source(user.id, b"MThdsource", ".mid")

    def fail():
        raise RuntimeError("Database unavailable")

    monkeypatch.setattr(session, "commit", fail)
    with pytest.raises(RuntimeError):
        create_song(
            SongCreate(title="Carol", harmony_arrangement=arrangement(source_job_id=staged["id"])),
            user,
            session,
        )
    assert not list(harmony_songs.HARMONY_ROOT.glob("*"))
    session.rollback()


@pytest.mark.parametrize(
    "changes",
    [
        {"duration": float("inf")},
        {"source_key": "H"},
        {"transpose_offset": 25},
        {"transpose_offset": 1.5},
        {
            "parts": [
                {"name": " ", "notes": [{"time": 0, "duration": 1, "midi": 60, "velocity": 1}]}
            ]
        },
        {"duration": 1},
    ],
)
def test_invalid_or_unbounded_arrangements_are_rejected(changes):
    with pytest.raises(ValidationError):
        HarmonyArrangement.model_validate(arrangement(**changes))


def test_song_harmony_migration_preserves_existing_songs():
    path = Path(__file__).parents[1] / "migrations/versions/0081_song_harmony.py"
    spec = spec_from_file_location("song_harmony_migration", path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE songs (id TEXT PRIMARY KEY, title TEXT NOT NULL)"))
        connection.execute(text("INSERT INTO songs VALUES ('existing', 'Existing song')"))
        with Operations.context(MigrationContext.configure(connection)):
            module.upgrade()
        assert connection.execute(
            text("SELECT title, harmony_summary, harmony_data FROM songs")
        ).one() == ("Existing song", None, None)
