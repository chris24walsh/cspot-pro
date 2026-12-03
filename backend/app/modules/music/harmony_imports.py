"""Short-lived, owner-scoped OMR jobs for the single-process API deployment."""

import io
import json
import logging
import os
import shutil
import signal
import subprocess
import sys
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from tempfile import TemporaryDirectory, gettempdir
from threading import Event, RLock

from fastapi import HTTPException
from PIL import Image, ImageOps
from pypdf import PdfReader

from app.core.config import settings

MAX_UPLOAD = 12_000_000
MAX_PAGES = 8
MAX_PIXELS = 20_000_000
JOB_SECONDS = 240
RETENTION_SECONDS = 30 * 60
logger = logging.getLogger(__name__)


@dataclass
class RecognitionJob:
    id: str
    owner: str
    temporary: TemporaryDirectory
    pages: int
    split_voices: bool
    status: str = "processing"
    stage: str = "Preparing score pages"
    error: str | None = None
    messages: list[str] = field(default_factory=list)
    completed_at: float | None = None
    cancelled: Event = field(default_factory=Event)

    @property
    def directory(self) -> Path:
        return Path(self.temporary.name)

    def read(self) -> dict:
        return {
            "id": self.id,
            "status": self.status,
            "stage": self.stage,
            "pages": self.pages,
            "error": self.error,
            "warnings": self.messages,
        }


def prepare_source(data: bytes, suffix: str, directory: Path) -> int:
    """Validate file contents and normalise phone photos before recognition."""
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "Score uploads must be smaller than 12 MB.")
    try:
        if suffix == ".pdf":
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise ValueError("Please upload an unlocked PDF.")
            pages = len(reader.pages)
            if not 1 <= pages <= MAX_PAGES:
                raise ValueError("Upload between 1 and 8 score pages at a time.")
            for page in reader.pages:
                width, height = float(page.mediabox.width), float(page.mediabox.height)
                # Bound rasterisation, including unusual PDF coordinate scales.
                if width <= 0 or height <= 0 or max(width, height) * page.user_unit > 1440:
                    raise ValueError("PDF pages must be no larger than 20 inches per side.")
            (directory / "source.pdf").write_bytes(data)
            return pages
        if suffix not in {".jpg", ".jpeg", ".png", ".webp"}:
            raise HTTPException(400, "Choose a PDF, JPEG, PNG or WebP score.")
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as original:
                if original.format not in {"JPEG", "PNG", "WEBP"}:
                    raise ValueError("Choose a PDF, JPEG, PNG or WebP score.")
                if original.width * original.height > MAX_PIXELS:
                    raise ValueError("Score photos must be no larger than 20 megapixels.")
                if getattr(original, "n_frames", 1) != 1:
                    raise ValueError("Upload a single still image or a multi-page PDF.")
                image = ImageOps.exif_transpose(original).convert("RGBA")
                background = Image.new("RGBA", image.size, "white")
                background.alpha_composite(image)
                background.convert("RGB").save(directory / "source.png")
                # Keep the uploaded photo as well as the normalised OMR input.
                (directory / f"original{suffix}").write_bytes(data)
        return 1
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(400, "This file could not be opened as a score PDF or image.") from exc


class RecognitionJobs:
    def __init__(self):
        self.lock = RLock()
        self.jobs: dict[str, RecognitionJob] = {}
        self.root = Path(gettempdir()) / "cspot-harmony-imports"
        self.root.mkdir(mode=0o700, exist_ok=True)
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="harmony-import")

    def cleanup(self) -> None:
        with self.lock:
            now = time.monotonic()
            for key, job in list(self.jobs.items()):
                if job.completed_at is not None and now - job.completed_at > RETENTION_SECONDS:
                    job.temporary.cleanup()
                    del self.jobs[key]
            # A hard restart may leave temporary directories without a live
            # registry entry. Expire those too; active jobs last at most 4 min.
            active = {job.directory for job in self.jobs.values()}
            for directory in self.root.glob("job-*"):
                if directory not in active and directory.is_dir():
                    try:
                        if time.time() - directory.stat().st_mtime > RETENTION_SECONDS:
                            shutil.rmtree(directory)
                    except FileNotFoundError:
                        pass

    def start(self, owner: str, data: bytes, suffix: str, split_voices: bool) -> dict:
        import secrets

        if not Path(settings.harmony_audiveris_bin).is_file():
            raise HTTPException(503, "Score recognition is not installed on this server.")
        self.cleanup()
        with self.lock:
            if any(job.completed_at is None for job in self.jobs.values()):
                raise HTTPException(
                    409,
                    "Another score is being recognised. Please try again shortly.",
                )
            if len(self.jobs) >= 20:
                raise HTTPException(429, "The score import workspace is full. Try again later.")
            temporary = TemporaryDirectory(prefix="job-", dir=self.root)
            try:
                pages = prepare_source(data, suffix, Path(temporary.name))
                job = RecognitionJob(
                    secrets.token_urlsafe(24),
                    owner,
                    temporary,
                    pages,
                    split_voices,
                )
                self.jobs[job.id] = job
                self.pool.submit(self._recognise, job)
                return job.read()
            except Exception:
                temporary.cleanup()
                raise

    def stage_source(self, owner: str, data: bytes, suffix: str) -> dict:
        """Keep a MIDI/XML source until the song editor saves or closes."""
        import secrets

        from app.modules.music.harmony_conversion import clean_musicxml

        if len(data) > 2_000_000:
            raise HTTPException(413, "MIDI and MusicXML sources must be smaller than 2 MB.")
        if suffix in {".xml", ".musicxml"}:
            try:
                xml = clean_musicxml(data)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
            suffix = ".musicxml"
        elif suffix not in {".mid", ".midi"} or not data.startswith(b"MThd"):
            raise HTTPException(400, "Choose a valid MIDI or MusicXML source.")
        self.cleanup()
        with self.lock:
            if len(self.jobs) >= 20:
                raise HTTPException(429, "The score import workspace is full. Try again later.")
            temporary = TemporaryDirectory(prefix="job-", dir=self.root)
            job = RecognitionJob(
                secrets.token_urlsafe(24),
                owner,
                temporary,
                0,
                False,
                status="ready",
                stage="Ready to save",
                completed_at=time.monotonic(),
            )
            try:
                (job.directory / f"source{suffix}").write_bytes(data)
                if suffix == ".musicxml":
                    (job.directory / "arrangement.musicxml").write_bytes(xml)
                self.jobs[job.id] = job
                return job.read()
            except Exception:
                temporary.cleanup()
                raise

    def owned(self, job_id: str, owner: str) -> RecognitionJob:
        self.cleanup()
        with self.lock:
            job = self.jobs.get(job_id)
            if job is None or job.owner != owner:
                raise HTTPException(404, "This score import has expired or is unavailable.")
            return job

    def cancel(self, job_id: str, owner: str) -> None:
        with self.lock:
            job = self.owned(job_id, owner)
            job.cancelled.set()
            if job.completed_at is not None:
                job.temporary.cleanup()
                del self.jobs[job_id]

    def _run(self, job: RecognitionJob, command: list[str], deadline: float) -> None:
        if job.cancelled.is_set():
            raise InterruptedError
        environment = os.environ.copy()
        environment.update(
            {
                "JAVA_TOOL_OPTIONS": (
                    f"-Xmx768m -XX:ActiveProcessorCount=2 -Djava.awt.headless=true "
                    f"-Duser.home={job.directory}"
                ),
                "XDG_CONFIG_HOME": str(job.directory / "config"),
                "XDG_CACHE_HOME": str(job.directory / "cache"),
            }
        )
        # A separate process group lets cancellation/timeout terminate Java and
        # its children. Logs stay private and are removed with the job files.
        with (job.directory / "recognition.log").open("ab") as log:
            with subprocess.Popen(
                ["nice", "-n", "10", *command],
                stdout=log,
                stderr=log,
                env=environment,
                start_new_session=True,
                cwd=job.directory,
            ) as process:
                try:
                    while True:
                        if job.cancelled.is_set():
                            raise InterruptedError
                        if time.monotonic() >= deadline:
                            raise TimeoutError
                        try:
                            result = process.wait(timeout=0.25)
                            break
                        except subprocess.TimeoutExpired:
                            continue
                    if result:
                        raise RuntimeError("Score recognition process failed")
                finally:
                    if process.poll() is None:
                        try:
                            os.killpg(process.pid, signal.SIGKILL)
                        except ProcessLookupError:
                            pass
                        process.wait()

    def _recognise(self, job: RecognitionJob) -> None:
        deadline = time.monotonic() + JOB_SECONDS
        try:
            source = job.directory / "source.pdf"
            if source.is_file():
                self._run(
                    job,
                    [
                        "pdftoppm",
                        "-png",
                        "-scale-to",
                        "1800",
                        str(source),
                        str(job.directory / "page"),
                    ],
                    deadline,
                )
                for index, preview in enumerate(sorted(job.directory.glob("page-*.png")), 1):
                    preview.rename(job.directory / f"preview-{index}.png")
            else:
                source = job.directory / "source.png"
                with Image.open(source) as image:
                    image.thumbnail((1800, 1800))
                    image.save(job.directory / "preview-1.png")
            job.stage = "Recognising notes and voices"
            output = job.directory / "recognised"
            output.mkdir()
            self._run(
                job,
                [
                    settings.harmony_audiveris_bin,
                    "-batch",
                    "-export",
                    "-constant",
                    "org.audiveris.omr.sheet.BookManager.useCompression=false",
                    "-output",
                    str(output),
                    "--",
                    str(source),
                ],
                deadline,
            )
            xml_files = list(output.rglob("*.xml")) + list(output.rglob("*.musicxml"))
            if not xml_files:
                raise ValueError("No music was recognised. Try a clearer, straight-on scan.")
            if len(xml_files) != 1:
                raise ValueError("Several scores were detected. Upload one piece at a time.")
            job.stage = "Preparing practice parts"
            # Run music21 outside API workers too, under the same time limit.
            # PYTHONPATH is explicit because the child runs in a private folder.
            conversion = Path(__file__).with_name("harmony_conversion.py")
            self._run(
                job,
                [
                    sys.executable,
                    str(conversion),
                    str(xml_files[0]),
                    str(job.directory),
                    str(job.split_voices).lower(),
                ],
                deadline,
            )
            job.messages = json.loads((job.directory / "warnings.json").read_text())
            if job.cancelled.is_set():
                raise InterruptedError
            job.status = "ready"
            job.stage = "Ready to review"
        except InterruptedError:
            job.status = "cancelled"
            job.stage = "Cancelled"
        except TimeoutError:
            job.status = "failed"
            job.error = "Recognition took too long. Try fewer pages or a clearer scan."
        except ValueError as exc:
            job.status = "failed"
            job.error = str(exc)
        except Exception:
            logger.exception("Harmony recognition failed (%s)", job.id)
            job.status = "failed"
            job.error = "Could not recognise this score. Try a clearer scan or upload MusicXML."
        finally:
            with self.lock:
                job.completed_at = time.monotonic()
                if job.cancelled.is_set():
                    job.temporary.cleanup()
                    self.jobs.pop(job.id, None)

    def shutdown(self) -> None:
        with self.lock:
            for job in self.jobs.values():
                job.cancelled.set()
        self.pool.shutdown(wait=True)
        with self.lock:
            for job in self.jobs.values():
                job.temporary.cleanup()
            self.jobs.clear()


recognition_jobs = RecognitionJobs()
