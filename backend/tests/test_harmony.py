import io

import pytest
from fastapi import HTTPException, UploadFile
from music21 import midi, note, stream

from app.modules.music.harmony import convert_harmony_score


def test_musicxml_conversion_preserves_parts(tmp_path):
    score = stream.Score()
    for name, pitch in [("Soprano", "C5"), ("Bass", "C3")]:
        part = stream.Part(id=name)
        part.partName = name
        part.append(note.Note(pitch, quarterLength=1))
        score.append(part)
    path = tmp_path / "score.musicxml"
    score.write("musicxml", fp=path)
    result = convert_harmony_score(
        UploadFile(filename="score.musicxml", file=io.BytesIO(path.read_bytes())), None
    )
    target = tmp_path / "out.mid"
    target.write_bytes(result.body)
    parsed = midi.MidiFile()
    parsed.open(str(target))
    parsed.read()
    parsed.close()
    assert len(parsed.tracks) >= 3
    assert (
        sum(
            event.type == midi.ChannelVoiceMessages.NOTE_ON
            for track in parsed.tracks
            for event in track.events
        )
        == 2
    )


def test_rejects_entity_declarations():
    upload = UploadFile(
        filename="bad.xml", file=io.BytesIO(b'<!DOCTYPE score [<!ENTITY x "bad">]><score/>')
    )
    with pytest.raises(HTTPException) as error:
        convert_harmony_score(upload, None)
    assert error.value.status_code == 400
