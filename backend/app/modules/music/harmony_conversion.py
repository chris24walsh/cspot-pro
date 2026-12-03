"""Bounded MusicXML conversion, also callable in an isolated worker process."""

import copy
import json
import re
import sys
from pathlib import Path


def clean_musicxml(data: bytes) -> bytes:
    if len(data) > 2_000_000:
        raise ValueError("MusicXML files must be smaller than 2 MB.")
    try:
        data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("MusicXML must use UTF-8 encoding.") from exc
    if b"\x00" in data:
        raise ValueError("MusicXML must use UTF-8 encoding.")
    if b"<!ENTITY" in data.upper() or re.search(rb"<!DOCTYPE[^>]*\[", data, re.I):
        raise ValueError("MusicXML files containing entity declarations are not supported.")
    # Ordinary notation exports include an external DTD. Never fetch that DTD.
    return re.sub(rb"<!DOCTYPE[^>]*>", b"", data, flags=re.I)


def convert_musicxml(data: bytes, directory: Path, *, split_voices: bool = False) -> list[str]:
    from music21 import bar, converter, instrument, repeat, spanner, stream, tempo

    source = directory / "arrangement.musicxml"
    source.write_bytes(clean_musicxml(data))
    score = converter.parse(source, format="musicxml", forceSource=True)
    if not isinstance(score, stream.Score) or not score.parts:
        raise ValueError("Upload a single score containing separate musical parts.")
    warnings = []
    # OMR can produce incomplete repeat/ending directions. Expand before
    # separating voices, so every line follows the same musical order.
    try:
        score = score.expandRepeats()
    except repeat.ExpanderException:
        warnings.append(
            "Repeat directions could not be followed. Playback uses printed order; "
            "check the original score and correct its repeats in a notation editor."
        )
        # MIDI export expands repeats too. Remove broken repeat instructions
        # from the playback copy, preserving the original MusicXML download.
        for item in list(
            score.recurse().getElementsByClass(
                (bar.Repeat, repeat.RepeatExpression, spanner.RepeatBracket),
            )
        ):
            item.activeSite.remove(item)
    if split_voices:
        # Preserve score-wide tempo changes: voicesToParts only carries selected
        # measure attributes, so tempo directions inside measures need copying.
        tempos = [
            (mark.getOffsetInHierarchy(score), copy.deepcopy(mark))
            for mark in score.recurse().getElementsByClass(tempo.MetronomeMark)
        ]
        result = stream.Score()
        for index, part in enumerate(score.parts):
            name = part.partName or f"Part {index + 1}"
            if part.recurse().getElementsByClass(stream.Voice):
                extracted = list(part.voicesToParts(separateById=True).parts)
            else:
                extracted = [part]
            for voice_index, voice in enumerate(extracted):
                if not voice.recurse().notes:
                    continue
                voice.partName = f"{name} · voice {voice_index + 1}" if len(extracted) > 1 else name
                # Each track must have its own instrument object/name/channel.
                # Source MIDI instrument ids may otherwise join vocal lines.
                for item in list(voice.recurse().getElementsByClass(instrument.Instrument)):
                    item.activeSite.remove(item)
                sound = instrument.Piano()
                sound.partName = voice.partName
                voice.insert(0, sound)
                result.insert(0, voice)
        for offset, mark in tempos:
            result.insert(offset, mark)
        score = result
    if not score.recurse().notes:
        raise ValueError("No playable notes were recognised. Try a clearer score.")
    if len(score.parts) > 32 or len(score.recurse().notes) > 50_000:
        raise ValueError("This score contains too many notes or parts for practice playback.")
    score.write("midi", fp=directory / "arrangement.mid")
    return warnings


if __name__ == "__main__":
    source_path, output_path, split = sys.argv[1:]
    try:
        messages = convert_musicxml(
            Path(source_path).read_bytes(),
            Path(output_path),
            split_voices=split == "true",
        )
        (Path(output_path) / "warnings.json").write_text(json.dumps(messages))
    except Exception:
        # Details belong in the private job log, not in an API response.
        import traceback

        traceback.print_exc()
        sys.exit(1)
