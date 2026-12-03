# Harmony score recognition

Open Harmony, choose a PDF or score photo, wait for recognition, then audition
and name the detected lines while comparing the original pages. Use arrangement
accepts the review and keeps the existing volume, tempo and loop controls.
Highlight sets the chosen line to 100% and the other lines to 25%; Solo silences
the other lines. Names are session edits. Downloads retain the recognition output.

For corrections, download MusicXML and open it in a notation editor, correct the
notes/voices, export uncompressed MusicXML and import that file into Harmony.
CSpot does not include a notation editor. The original source is preserved as a
private preview rather than replaced by a reconstructed notation rendering.
The recognition engine is [Audiveris](https://github.com/Audiveris/audiveris),
using its [batch CLI](https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/).
The official, checksum-pinned installer is included in API Docker builds and
keeps its bundled JVM. `backend/install-audiveris.sh` pins the version/checksum.
Rebuild the API image to install it; no Compose service or database change is
required. No external recognition service receives uploaded scores.

## Limits and lifecycle

- Input: PDF (1–8 pages), JPEG, PNG or WebP; up to 12 MB. One image per import.
- Images: up to 20 megapixels, one frame; phone EXIF orientation and transparency
  are normalised. PDF pages must be at most 20 inches on either side.
- One recognition job globally, with immediate busy feedback instead of a queue.
- Four-minute total deadline for preview, OMR and MIDI preparation. Java heap
  is capped at 768 MiB with two active processors; subprocesses run at lower CPU
  priority. This is a heap cap, not a total process memory reservation.
- Explicit cancel or API shutdown terminates the child process group and removes
  the job files. Errors/timeouts free the recognition slot for another attempt.
- Up to 20 retained jobs, each private to its uploader and protected by
  `songs:read`. Job identifiers are unguessable and ownership is checked for
  status, preview, downloads and cancellation.
- Uploads and all generated files expire 30 minutes after completion. Maintenance
  runs every ten seconds and on job access; stale directories from a hard restart
  also expire. Files are held under the container's temporary directory, outside
  the shared library. Browser unload cancellation is best-effort; expiry covers
  disconnected users.
- Recognition jobs are in-memory and assume one API process. A server restart
  loses the job registry; clients report an unavailable import and can retry.
- MusicXML is UTF-8, at most 2 MB; entity declarations are rejected and external
  DTD declarations are stripped. Up to 32 tracks / 50,000 notes / one hour of
  playback are accepted by the browser. Multi-movement scan output requires
  uploading one piece at a time.

The automatic installer supports Linux amd64. Other architectures can supply
`HARMONY_AUDIVERIS_BIN` and OCR data through `TESSDATA_PREFIX`. Missing recognition
support produces a clear 503 response while MIDI/MusicXML practice still works.

## Validation

Automated tests cover owner-only access, expiry/removal, busy feedback,
cancellation of a running process, timeout recovery, file limits, preparation of
images, and MIDI conversion preserving separate voice IDs and tempo. Frontend
tests cover upload/polling, review, cancellation, expiry and retry after errors.
A real Audiveris smoke test should additionally recognise a known image/PDF in
the built API image whenever the installer version changes.
