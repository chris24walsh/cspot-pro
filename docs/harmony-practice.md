# Vocal arrangements and score recognition

In Worship, open a song's editor → Harmony. Import MIDI/MusicXML or a score PDF
or photo, review the detected parts and name them, then Save the song. The
Harmony tab stays mounted across editor tabs so its staged source survives until
Save copies it into permanent storage. The former standalone Harmony page is
removed. Read-only song viewers can audition saved parts; only song editors can
upload or change arrangements. Existing song create/edit permissions apply.

Worship Live offers Parts only when the selected song has a saved arrangement.
The player loads notes on demand and provides a part selector with full, solo,
highlighted (selected 100%, others 25%) or custom mixes. Speed, loop boundaries,
volumes and transposition settings are expandable. Local practice audio players
have one owner; starting vocals stops local chord practice, and starting chord
practice stops vocals. Closing the panel, changing the song/revision, entering
song editing, hiding the workspace or browser tab stops vocal playback. Vocal
playback does not provide lyric/page timing synchronization.

## Key alignment

Score key identifies the key of the actual uploaded notes. MIDI key signatures
supply it when available; otherwise the current song key becomes its initial
reference. Correct it in the editor if needed. The saved song's absolute key is
the sounding key, not the guitar shape. A legacy capo key can derive it when no
absolute key exists. With Follow song key enabled, the player's shift is the
shortest pitch-class distance from source to the current live sounding key,
plus Extra transpose (−24 to +24 semitones). This avoids counting capo twice.
Use Extra transpose for register/octave choices; switch following off to hear
the source plus manual offset. An unknown source key follows the live change
relative to the base song and the manual offset. Key changes stop playback so
newly scheduled notes use the new key. Original pitches and source files do not
change. Editor settings persist as defaults; live overrides are session choices.

## Storage and recovery

Migration 0081 adds `harmony_summary` and deferred `harmony_data` JSON columns on
songs. Only the small summary goes through normal song lists. The full data
contains validated notes, names, source key, playback defaults, revision and
source metadata. Song creation/update commits the ordinary form and arrangement
in one transaction. Other partial song edits preserve the arrangement; explicit
null removes it from the song. Full note snapshots are not copied into service
history. Harmony-changing history entries are currently non-restorable there.

Ready imports are private to the uploader and expire after 30 minutes. On Save,
source files and score previews/MusicXML are copied into immutable directories
under `storage/uploads/harmony`. Successful saves no longer depend on the import
job, and song readers can fetch the saved source through authenticated music
endpoints. Failed saves clean new copies. Replaced/removed source versions remain
for recovery rather than being physically deleted. Back up these files together
with PostgreSQL. There is one current arrangement per song.

To correct notation, download MusicXML from Saved source score, edit it in a
notation editor, then re-import and Save. CSpot does not include a notation
editor. The recognition engine is [Audiveris](https://github.com/Audiveris/audiveris),
using its [batch CLI](https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/).
The checksum-pinned installer and English OCR data are included in API Docker
builds. `backend/install-audiveris.sh` pins the version/checksum. No external
recognition service receives uploaded scores.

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
- Unsaved uploads and generated staging files expire 30 minutes after completion. Maintenance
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

Worship Live vocal parts use the existing Play transport with independent Metronome, Guitar and Voices switches (Guitar + Metronome by default), song BPM and meter, count-in, intro and chart-bar navigation. The Parts panel controls solo/highlight/custom volumes, key following and bar-range loops; loops stay local rather than publishing a non-looping shared clock. Without lyric bar markers, MIDI beats provide a simple bar timeline. Imports retain MIDI beat positions and source tempo; older arrangements recover these from the saved source. Song edit offers MIDI lead-in beats to align score bar 1 with chart bar 1. The Parts panel scrolls within the live content area on small screens.

Selecting a vocal part highlights it by default, keeping other voices quieter; Solo remains available. Scores repeat across the full song timeline by default, including later slide/bar starts. Turn off Repeat score through song for a full-length score that should play once. The repeat length is rounded to complete bars after the configured MIDI lead-in. Source switches combine guitar, click and voices on one clock; all off follows lyrics silently.

The live Parts panel uses direct part buttons and Highlight / Solo / All voices choices. Individual voice levels and repeat, bar-loop and key settings expand on demand. Controls wrap on narrow screens, share rows on larger screens, and scroll within a capped panel so lyrics remain visible.

Chord edit supports an optional With voices alternative at each chord position. The usual progression plays with Voices off; the alternative is used for guitar synthesis and displayed live chords when Voices is on, falling back to the usual chord when blank. Both progressions retain the same timing and follow key/capo transposition. Alternatives are stored in the song chord document and survive copying and moving chords.
