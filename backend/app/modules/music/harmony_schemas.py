from typing import Literal

from pydantic import BaseModel, Field, model_validator


class HarmonyNote(BaseModel):
    beat: float | None = Field(default=None, ge=0, le=100_000, allow_inf_nan=False)
    duration_beats: float | None = Field(default=None, gt=0, le=100_000, allow_inf_nan=False)
    time: float = Field(ge=0, le=3600, allow_inf_nan=False)
    duration: float = Field(gt=0, le=3600, allow_inf_nan=False)
    midi: int = Field(ge=0, le=127, strict=True)
    velocity: float = Field(ge=0, le=1, allow_inf_nan=False)


class HarmonyPart(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    notes: list[HarmonyNote] = Field(min_length=1, max_length=50_000)


class HarmonyArrangement(BaseModel):
    source_bpm: float | None = Field(default=None, gt=0, le=1000, allow_inf_nan=False)
    start_beat: float = Field(default=0, ge=0, le=100_000, allow_inf_nan=False)
    source_key: Literal["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] | None = (
        None
    )
    follow_song_key: bool = True
    transpose_offset: int = Field(default=0, ge=-24, le=24, strict=True)
    title: str = Field(min_length=1, max_length=220)
    duration: float = Field(gt=0, le=3600, allow_inf_nan=False)
    parts: list[HarmonyPart] = Field(min_length=1, max_length=32)
    source_job_id: str | None = Field(default=None, max_length=80)
    warnings: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def validate_timeline(self):
        if sum(len(part.notes) for part in self.parts) > 50_000:
            raise ValueError("An arrangement can contain up to 50,000 notes.")
        for part in self.parts:
            if not part.name.strip():
                raise ValueError("Give each vocal part a name.")
            for note in part.notes:
                if note.time + note.duration > self.duration + 0.05:
                    raise ValueError("Notes must fit within the arrangement duration.")
        return self


class HarmonySummary(BaseModel):
    revision: str
    title: str
    duration: float
    parts: list[str]
    source: dict | None = None
