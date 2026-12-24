# cspot-pro


## Livestream operation — 9 November 2026

The viewer provides minimize/maximize controls for each panel and places slides
and camera side by side in landscape, including phones and tablets. Sound uses a
small central target with a status icon and delayed fade. Admins can scroll below
the panels to category accordions for broadcast status, camera routing/framing,
service-user cameras, physical pan, program audio, switching/sync and today’s
watchers. Opening one control category closes the others; collapsed rows show
current state, including current / unique watchers today. New service-user camera
connections rise to the top with a request badge and a local two-note alert; open
the group or acknowledge to dismiss. Enable alert sound if the browser has not
yet allowed audio. Camera sources persist an `enabled` flag in their existing JSON settings;
disabled sources are excluded from manual fallback and automatic cycling. Taking
all cameras off air shows a holding panel while keeping program audio available.
The configuration tab groups installation settings into collapsed categories.
Camera invitations are removed from the operator UI: signed-in users enable
Camera & mic in Service, and operators preview and bring those cameras on/off air
from the viewer. Existing invitation endpoints remain for compatibility.

Live scene stability now guards stale device updates, preserves service stage,
and retains manual mixer levels across reconnects. Reload controller devices after
upgrading. See [incident and hardening notes](docs/mixer-incident-2026-11-01.md).

## Audio mixing retirement — 25 October 2026

Software source mixing is retired. The XR18 mixes locally and supplies one stereo
program feed at unity gain to livestream and recording. Broadcast → Mixer keeps
hardware controls and scene automation; software source faders and software scene
routing are archived in `archive/software-audio-mixer`. Existing source/scene JSON
is retained for recovery. Migration 0076 replaces a legacy mix with its unique
`desk` source; ambiguous mixes require operator selection. Viewers use the shared
go2rtc audio transport when configured, with single-feed API relay compatibility.
FFmpeg remains for capture, transport and recording encoding, without multi-input
mixing, software trims, limiting or ZMQ gain control. Room sound should use direct
desk outputs. Streaming/browser delay remains and requires on-site measurement.
This supersedes earlier software-mixer descriptions below.

Website visual-editor sign-in is specified in
[`docs/website-editor-sso.md`](docs/website-editor-sso.md).

## Service outlines and section settings

The icon beside Sections opens the service template picker. New services prefer
the scheduled weekday template, then a matching weekday name or Midweek Meeting.
Create a template there, apply it, and populate it with section templates from
any service type. New sections are kept in the current template by default.

Section and item settings use compact expandable groups for visuals, timing,
audio, overlays and media. Existing edits default to this service only; select
“Save configuration to template” to evolve that service's template. The overlay
editor has a 25–200% font-size control in 1% steps. Timed Welcome cues use the
same control for their built-in message and clock, with one text layer. Present
marks the section after Pre-service as the service start; Welcome countdowns can
target that start or a clock time, with a maximum duration. Template sections can
be reordered in Present, and imported sections sharing a position are separated.
The Sunday template keeps Pre-service and Welcome as separate sections.
The outline picker can also save the current structure and order. Songs, uploads and dated
announcement details are not copied by that action. Backing audio uses inline
YouTube search, continues through section items, and can fade at a marked item.
Automated section starts use the service date and the configured church timezone;
manual presenter control continues to take precedence over the scheduler.

Modern reimplementation of c-SPOT, the church service online planning tool.

This repository is intentionally separate from the legacy Laravel application in
`../cspot`. The old project remains the reference for behaviour, data model, and
migration planning; this project starts clean with a container-first stack.

## Stack

- Backend: Python, FastAPI, Pydantic settings
- Frontend: React, TypeScript, Vite
- Database: PostgreSQL
- Runtime: Docker Compose for local development
- Auth: cookie-based sessions with backend-enforced RBAC
- Tests: pytest for backend, browser tests to follow once flows exist

## Live audio

CSpot can take live and recorded service audio from the portable
[CSpot Audio Bridge](audio-bridge/README.md), with independent USB microphone
and mixing-desk inputs on Windows or Raspberry Pi. A Windows playback-loopback
or virtual-cable source can add church-PC media to the server-side source mix.
Five presentation-aware scenes keep Pastor, Congregation, and Worship on the
desk/room feeds while Media and Pre-service use the direct media feed as a
mix-minus, excluding the desk return and room microphone. That avoids sending
the same PC playback both directly and back through the desk, and makes the
media route independent of the desk's audio signal. The bridge only captures a
Windows endpoint: a browser or other designated player must still render audio
to that endpoint. Song backing tracks deliberately remain on the Worship/desk
route so the livestream keeps the live musicians and vocals and receives the
PC track once through the desk return; standalone video uses the direct Media
route.

Configured pre- and post-service music is rendered only by the dedicated /app/media receiver and captured into the selected remote program-audio route. Livestream viewers and slideshow displays never render their own local copy, so every listener hears the same source and timeline. The original
[single-input Pi/Icecast setup](docs/raspberry-pi-live-audio.md) remains
supported. Independent HTTP/MP3 inputs are normalized to AAC by go2rtc for the
same fragmented-MP4 MSE/HLS browser transport used by camera audio. Real
multi-input or gain-adjusted mixes use an authenticated 200 ms fragmented-AAC
stream with a bounded browser buffer and MP3 fallback; the raw relay remains
available for compatibility and recording.

## Network TV display

The live slideshow can run directly in a
[church TV's native browser](docs/tv-browser-display.md), following a presenter
over the server without an HDMI cable or extended desktop. Use the short
`/app/tv` production route; public HTTP visits are upgraded to HTTPS. Once the
presenter selects **Start**, the TV output remains active until a presenter
stops it or starts another service. Only one service can be live system-wide,
including historical services started for a replay. Explicitly started services
remain live without output heartbeats; legacy heartbeat-only and unclaimed
past-service sessions still expire.

Song editing includes inline YouTube search under Details. Preview a result in
the popup, choose **Use this video**, then save the song to keep its YouTube link.
Search uses the same shared Google integration as service video search.

## Local Development

Copy the environment file:

```bash
cp .env.example .env
```

Start the stack:

```bash
docker compose up --build
```

If your Docker install uses the older standalone Compose command, use:

```bash
docker-compose up --build
```

Older `docker-compose` 1.x can throw a Python `KeyError: 'id'` from its attached
log watcher even while the containers keep running normally. If you see that,
use detached mode and follow logs separately:

```bash
docker-compose up --build -d
docker-compose logs -f api web
```

`docker-compose` 1.x can also throw `KeyError: 'ContainerConfig'` when recreating
containers with newer Docker image metadata. The best fix is to install/use
Compose v2 (`docker compose`). If you must stay on Compose v1, recreate the app
containers without deleting volumes:

```bash
sudo docker-compose up --build --force-recreate
```

Avoid `docker-compose down -v` unless you intentionally want to delete the local
database volume.

If Compose v2 is installed as a user-level plugin but your user cannot access
the Docker socket yet, start the app with:

```bash
sudo ./scripts/start-app.sh
```

This runs `up --build -d` and does not delete volumes.

On startup, the API container runs database migrations, seeds reference data, and then
starts FastAPI.

Fresh installs now use first-admin bootstrap instead of a shared demo password.
Open the web app, create the first administrator account, and then invite the
rest of the team from the Admin screen.

For the current frontend wireframe only:

```bash
npm install
npm run dev
```

Services:

- API: http://localhost:8000
- API docs: http://localhost:8000/docs
- Web app: http://localhost:5173
- Postgres: localhost:5432

## Church Windows Deployment

For the simplest real-world deployment right now, run `cspot-pro` directly on
the church Windows PC with Docker Desktop.

See:

- [docs/windows-church-deployment.md](docs/windows-church-deployment.md)

Key files:

- `docker-compose.church.yml`
- `.env.church.example`
- `scripts/start-church.ps1`
- `scripts/update-church.ps1`
- `scripts/stop-church.ps1`

## Home Tailscale Deployment

For the best first shared-host setup, run `cspot-pro` on an always-on home
machine and publish it privately with Tailscale Serve.

See:

- [docs/tailscale-home-deployment.md](docs/tailscale-home-deployment.md)

Key files:

- `docker-compose.tailscale.yml`
- `.env.tailscale.example`

## Nginx Proxy Manager Deployment

If you already run a Docker VM and expose apps through Nginx Proxy Manager,
`cspot-pro` can also be deployed that way behind your normal domain/subdomain.

See:

- [docs/nginx-proxy-manager-deployment.md](docs/nginx-proxy-manager-deployment.md)

Key files:

- `docker-compose.npm.yml`
- `.env.npm.example`

## Public Website

The Listowel Christian Fellowship public website is kept in a separate private
repository so church-specific content and images do not have to live in this
open-source app repository.

Private website repo:

- <https://github.com/chris24walsh/lcf-website>

`cspot-pro` still exposes the generic site-content API used by the private site
for logged-in admin editing:

- `GET /api/v1/site/content`
- `GET /api/v1/site/content/admin`
- `PATCH /api/v1/site/content/{key}`

When building the member app, set `VITE_PUBLIC_WEBSITE_URL` to the public site
URL if the Website shortcut should link back there, for example:

```bash
VITE_PUBLIC_WEBSITE_URL=https://lcf.walsh.qzz.io
```

Pull requests are checked automatically. For production-like testing from a
remote device, use the isolated Tailscale sandbox described in
[docs/collaboration-and-sandbox.md](docs/collaboration-and-sandbox.md).

Run the checks:

```bash
npm run check
docker compose run --rm api pytest
```

## Project Layout

```text
backend/     FastAPI app, domain modules, backend tests
frontend/    React app
docs/        decision records and architecture notes
docker/      shared container/database setup
```

## Current Build Shape

The first scaffold covers the major legacy c-SPOT domains:

- `identity`: users, roles, permissions, social login records
- `planning`: plans, running-order items, defaults, notes, history, caches
- `music`: songs, lyrics, chords, song parts, OnSong sections
- `people`: instruments, team assignments, availability/confirmation
- `library`: resources, files, file categories, Bible data
- `presentation`: presenter sessions and sync position
- `communication`: message threads, participants, reminders/notifications
- `imports`: review-first content and lyrics import workflows
- `sunday_school`: lesson runner with an autosaved teacher board, one live classroom session, a permanent room TV, a combined memory verse game and teacher-paced interactive stories

See [docs/legacy-feature-map.md](docs/legacy-feature-map.md) for the rebuild
coverage map. For durable product and architecture context, also see:

- [docs/project-context.md](docs/project-context.md)
- [docs/current-architecture.md](docs/current-architecture.md)
- [docs/security-todo.md](docs/security-todo.md)
- [AGENTS.md](AGENTS.md)

The first persistent slice is now in place for:

- plan types
- plans
- running-order plan items
- songs
- song parts
- users and roles
- team assignments and instruments
- resources and plan resource assignments
- messages and replies
- manual lyrics import
- Bible version/book/passage lookup

The frontend reads those live API endpoints when FastAPI is available and falls
back to the static wireframe data when it is not.

## Working Screens

- Service: use an endlessly extending, month-grouped all-days timeline (or switch to a compact Sunday-only timeline), and use the adjacent arrows to move between actual planned-service dates rather than fixed weekly offsets. Every selected date opens immediately as an empty durable plan: Sundays default to Sunday Service and other days to Midweek Meeting. The applicable outline is added only with the first explicit set, deck, or content item. Archiving preserves the date slot by replacing its content with a fresh empty plan, with Undo still available. The compact type control on an existing service can correct its type while preserving content and adding missing sections. Administrators manage service types in the dedicated Service templates tab, including nested default items and one automated template start. Template items and direct service editors share visual, timing, overlay, scene, and destination settings; administrator-only controls can promote reusable defaults. A section can auto-contract its items or end the service after its final timed slide. Outline sections are compact colour-coded containers which can contain several named, locally reorderable items such as sermon decks, announcement images, videos, or decks; groups reorder only among groups. Each child item is independently expandable in the rail and sorter. Section and item pencils open scoped native editors: section images act as fallback content only while no children exist, songs route to the song editor, Welcome/Open time support timed overlays and montage controls, Announcements store structured event details, and sermon decks expose presentation-safe fit/transition controls. One group-level add button opens the item dialog, defaults Sermon and Announcements to Slide Deck, and includes an Images tab for creating one sortable item from one or more uploaded images. Presenters cannot move or remove template outline groups. The seeded Sunday template runs a 25-minute Welcome montage and five-minute countdown before selecting Please be seated, with no separate automation clock for each cue. Returning to the montage preserves its original countdown; each entry to the final countdown starts a fresh five minutes, capped by the original deadline, and advances to Please be seated at zero. Countdown and auto-advance controls live together under Timing. Its Post-service montage selects a room-enabled ambiance scene. The Start menu lets operators set the selected service's actual start time and shows the pre-service start calculated from its timed Welcome cues, alongside manual slideshow options.
- Edit history uses the same interaction in Service, Worship, and Sunday School: selecting the body of a version restores that complete point in time after confirmation, while the separate Undo change action reverses only that entry and preserves unrelated later edits. Song edits store field-level snapshots for per-change undo. Worship history also keeps reusable stashed sets: stashing archives the current list and leaves its date empty, while applying first stashes the current list and then copies the selected stash into that date.
- Worship and Sunday School: Sunday cards show compact plan/lesson summaries and use capacity-aware leader rotations for current and future dates, while historical assignments remain unchanged; assignment and upcoming-Sunday swaps stay behind the compact Leader control, and the `cspot_tablet` account remains available for manual worship assignment but is excluded from automatic rotation
- Songs: create/edit/archive songs, import and clean lyrics, edit details/chords, and prepare song slides
- Broadcast: viewer-first remote service page plus admin tabs for sermon recordings, low-latency multi-camera livestream settings, and shared mixer-desk integration; the mixer dashboard offers manual scene selection and an Auto scenes toggle; admins use one stereo program feed from the digital desk with presentation-aware hardware scenes shared by livestream and recording, start a public or admin-only test livestream, and operate synchronized slides, per-camera service-aware dwell timing, automatic stream recovery, holding messages, and pre-service audio. The Livestream tab shows signed-in viewers who are watching now and per-user watch time for current and previous streams. An open TV or livestream viewer activates scheduled pre-service at 10:30 without starting the main slideshow; starting or stopping the slideshow keeps the currently selected slide visible rather than blanking the output.
- Admin: share an optional self-registration link/QR code, approve or reject inactive registration requests, invite users, send password resets, manage grouped roles and rotation eligibility, configure Google Drive, and test SMTP email

## Access Control

`cspot-pro` now supports:

- first-admin bootstrap for empty installs
- password login
- invite-based account setup with one-time links
- forgot-password email reset links
- cookie-backed sessions that work with presenter/live-output windows
- backend-enforced permissions for read, edit, create, and admin actions

Public hosting should still set a strong `AUTH_SECRET_KEY`, run behind HTTPS,
turn on secure cookies, and configure `PUBLIC_APP_URL` so invite/reset links
point back to the correct host. SMTP is optional but recommended; Brevo,
Mailtrap, or any normal SMTP relay can be used.

## Reference Project

Legacy clone:

```text
../cspot
```

Current legacy stack summary:

- Laravel/PHP application
- Blade-rendered views
- MySQL/MariaDB data store
- Bootstrap-era frontend
- Existing Dockerfile based on Ubuntu 16.04/LAMP
- Core domains: users, roles, plans, plan items, songs, teams, resources, files,
  Bible passages, messages, presentation sync, and OnSong support

## Initial Product Goals

- Plan church services, events, running orders, teams, resources, songs, notes,
  lyrics, chords, files, and presentation views.
- Keep the system portable through containers and reproducible local
  development.
- Make future features easy to add through clear module boundaries.
- Improve visual design, responsiveness, accessibility, and perceived
  performance.
- Support safe import workflows for song metadata and lyrics, with source
  provenance and licensing/status recorded alongside imported content.

New recordings and trimmed copies are hidden from non-admins until a broadcast admin
selects **Publish recording** after reviewing and trimming them. **Unpublish recording**
hides them again and revokes public links. Existing completed recordings remain visible.
Publishing for signed-in viewers does not create a public link; making a recording public
also publishes it for signed-in viewers. Playback and download endpoints enforce visibility.

Each recording has one share/download menu for a compatible MP3 audio export, synchronized MP4 export,
and admin-controlled public access. Public recordings are opt-in and available
only through a random individual link; removing public access revokes that link.
The public page plays the original audio with its synchronized slide images and
does not require an account. Recordings are named from the sermon deck, with the
recorded timestamp shown as secondary information. Admins can set a custom name
or clear it to restore the deck-derived name; public links use the current name.
The archive action revokes public access and hides the recording from the current
list. Admins can filter, play, download, and restore archived recordings. Archived
media is permanently cleaned up after one year.

The sermon player includes a full-width seek bar, ±30-second skips, playback speed,
and volume controls. Broadcast admins can select start/end times, mark the current
playhead, preview the selection or its final five seconds, and either replace the
original or save a separate copy. Choose **Remove selected part** to cut a middle
section and join the audio on either side; repeat for further cuts. Slides and visual
overlays are rebased across each join. The trim endpoint requires `broadcast:use`, validates
against the audio duration, and retains compact mono Opus at 48 kbps. Replacement
uses a temporary backup and restores the original if media or database work fails. Slide
snapshots are retained and timings are rebased; `trimmed-sermon` copies contain
actual slide display times, so the player does not apply its camera delay again.

Broadcast admins can also edit a recording's visuals while listening to its audio.
Timed Bible passages, library images, image montages and the default background can
cover intervals of the captured slides. The captured presentation remains available
underneath, and playback returns to the current captured slide when an interval ends.
Signed-in playback, public playback and MP4 exports use the same visual timeline.
Open a recording and choose **Edit visuals** to pause playback. Seek to the desired
point, choose **Search** to find a Bible reference or passage, or select a background,
PNG/JPEG image, or ordered montage. Set its start and end, choose **Add visual**, then
**Save changes**. Bible passages are saved as text snapshots (up to 1,200 characters
per visual); split longer readings into shorter passages. The generic **Sermon**
placeholder now uses the default service background image.
Consecutive insertions automatically end the preceding visual at the new start and
default to the next visual's start or the recording's end. Use **Add & preview from
start** to test local changes with playback before saving. Preview and playback
controls remain visible while editing, and saving keeps the editor open.

Song library search combines text with immediately applied Key, Theme and Source
filters, a matching-song count, and Clear all. Options come from saved library
metadata, including missing-value choices. Themes use comma-separated categories;
sources group book references without song numbers. Key uses the saved sounding
key (or derives it from the capo key and position), and is shown in library rows.
In the song editor Chords tab, switch off the transpose icon beside Key and Capo
to correct the saved key while preserving chord symbols and positions.
The capo stays unchanged and its derived key follows the corrected song key.
Chord controls sit beside the editor tabs on desktop and directly below on mobile.

The Rhythm button in the Chords tab opens meter and strumming guidance without
using permanent chord-panel space. Select a common meter (or a custom count and
beat unit), choose a meter-matched preset, and click strokes to cycle through down,
up, rest and muted strokes. Whole-song patterns can have verse, chorus and bridge
variations, with optional feel notes. Save the song to keep the guidance. Musician
view shows the meter and current section's pattern beside the key; click it for
beat counts, all patterns and notes. Rhythm guidance is optional. Meter and strum strokes stay unchanged when the key
or capo changes.
Custom meters and named strums can be saved to the shared library and selected
in other songs. Saved strums select their associated meter and are copied into
the song, so later edits do not change the shared preset. Library writes require
song edit/create permission; all players with song read access can use them.

Listen strum previews the selected pattern over a chosen chord. Bars & chords
stores an optional chart for the whole song or a named lyric part such as V1 or C.
Use `C | Am | F G | C *2`: bars are separated by pipes or new lines, multiple
chords divide a bar evenly, and `*2` repeats a bar. `C@1 G@3` gives exact change
counts; counts use the written meter unit (eighth notes in 6/8). Starting from
existing song chords places one chord per bar for the user to refine.
Listen chart/part combines those chords with the matching strum. Listen song
uses the whole-song chart when present; otherwise it follows the lyric sequence
and requires a chart for every part. Without a section strum, the default strum
applies, or one downstroke per main beat if no default exists.
Practice controls offer BPM, count-in, metronome, loop and a real `.mid` download.
6/8 and 12/8 BPM uses the dotted-quarter pulse. Audio is synthesized practice
sound rather than a recording. Playback stops on close, edits or navigation.
Transposing a song key also transposes its bar-chart chord symbols; metadata-only
key corrections preserve them. Musician previews follow the selected sounding key.
The chord/bar mode switch beside the tabs changes what clicking and dragging in
this same lyric grid does. Chords mode edits and moves chord symbols. Bars mode
adds a boundary immediately on click, moves it by dragging, and removes it by
clicking it again. Existing chords remain visible and their positions are kept.
Markers are saved with rhythm metadata using section-relative lyric anchors.
An opening chord before a section's first marker runs on from the preceding
bar in song playback; section headings do not create extra bars. For example,
an incoming G and the chorus's D share a bar until the next C marker. Directly
starting or reseating that chorus begins at the incoming G downbeat, preserving
D's within-bar count. Repeats join the actual preceding sequence occurrence.
Standalone section practice can still play its opening fragment on its own.
They generate the marked part's playback chart: chord changes within a bar divide
its time evenly, and empty later bars hold the previous chord. Unmarked parts keep
manual charts. Marked lyric parts use the same timing map for playback and MIDI;
unmarked songs retain the whole-song/part chart workflow. Fuller chord voicings,
brighter harmonics and sustained envelopes make chord quality audible.
Worship Live's **Musician** menu (guitar icon) groups Chords, Bars, Rhythm,
and page/scroll view. Edit song is directly on the toolbar. Bars and guided
practice remain admin-only for now;
Dynamics is shown as unavailable until annotations exist. A compact **Play**
dropdown selects Metronome, MIDI strum, or Backing track; active playback becomes
a direct Stop button. In Worship Live, guided playback starts at the first bar
on the selected slide, then continues through the song. Opening bars remain silent
until the first annotated chord change; chords before the playback starting point
are not inherited. Metronome clicks begin one bar before that first change. Opening
rests supply the lead-in, so only any missing preparation time is added.
The selected sequence occurrence is preserved, including repeated verses.
A slide needs a bar boundary to start guided playback there. Backing track keeps existing service-audio permissions and requires Sync.
Menus support keyboard navigation, Escape and outside-click dismissal.
**Silent guide** starts from the current slide without sound, with a one-bar visual count-in, showing
the dot and turning pages. **Musician → Chords / Bars / Dot** each has Auto, On
and Off choices. Auto keeps chords visible and shows bars/dot while playing
(including shared timing). On stays visible while idle, playing and stopped;
Off stays hidden through playback changes. An always-on dot parks at its last
position on the current page, or at that page's first bar before playback.
Administrators and worship leaders automatically share timing when starting
synced playback; independent playback and musicians' practice remain private.
Enable **Follow shared timing** on receiving devices for local timing and page
turns without audio or duplicate service commands. Authorized controllers can
reseat from either Worship Live or Service, including the current lyric section.
The server schedules the next-bar transition without waiting for the playback
owner. Administrators can stop shared timing from either view and return to
manual navigation; delayed updates cannot restart a stopped clock. Owner health
is separate from the shared timeline, which continues if the owner disconnects;
congregation/display screens do not receive the dot. A bouncing dot follows the lyrics using the audio clock.
Pages turn at their first bar. When synced, the service display advances too;
with Sync off, page turns stay local.
Place boundaries in each sequenced part to enable the whole-song timing guide.
After the first annotated change has played, empty bars carry the last played chord,
including across parts and repeats.
Before any chord has played, they use metronome-only playback.
The editor uses the same guide and source anchors. Lyrics retain normal character
and word spacing when chords or bars move, including while Music is hidden.
The dot varies its speed between anchors to follow musical time without stretching text.
Pages resolve chords and timing by section, sequence occurrence and source line
range, so identical lyric pages retain their own chords and active timing dot.
Overlays occupy existing lyric/chord rows; the positional framework can also host
future dynamics and player directions.


Sermon recording follows the live service session, including scheduled services
without a separate output window. Short automatic captures remain recoverable
in Archived recordings; automatic grace trimming first preserves the full audio
and slide metadata under `storage/recordings/recovery/`.
Interrupted recordings are reconciled after an API restart; available capture
segments are recovered while their original files are retained.

Production browser compatibility includes an iOS 12 / Safari 12 JavaScript fallback
via `@vitejs/plugin-legacy`, with usage-based runtime polyfills in both modern and legacy bundles (Safari 12
can select the modern bundle). Older Safari uses native HLS camera playback and
CSS viewport, camera-ratio, and toolbar positioning fallbacks. Verify older devices
against a production build; the Vite development server requires a modern browser.
Presentation views tolerate missing BroadcastChannel and ResizeObserver; local
output retains storage-event synchronization. Device testing is still needed for
older Safari media playback and layout capabilities.

Worship-only accounts can use the musician role without the viewer role. Removing
viewer access hides Broadcast and My Profile, leaving the Worship workspace and
sign-out available. Worship Live includes older-WebKit scrolling and compact tablet
page-mode sizing fallbacks. Touch devices do not focus the hidden hardware-keyboard
capture input, and use a lower-cost live-state polling cadence.
Admin requires another direct access role to be selected before the final direct
role can be removed; approved serving assignments are displayed separately.
Accounts without the viewer role also omit the Website navigation link.

Livestream camera sources support digital close-ups (zoom and horizontal/vertical centre) and optional B-roll inserts. With automation enabled, the selected main camera anchors each insert and returns after its exact configured dwell (default 8 seconds, allowing a 2.5-second fade to settle), using the existing camera crossfade. Close-ups are viewer-side crops, not separately encoded or recorded streams. ONVIF slow cruise uses server-side PTZ_HOST, PTZ_PORT (default 80), PTZ_USERNAME and PTZ_PASSWORD. The controller discovers the media/PTZ profile, checks continuous movement support, refreshes a two-second motion lease, and eases pan reversals. It starts only on operator request and stops on shutdown; hardware speed fidelity must be checked on the camera.

Imou IPC-S2XE-6M0S calibration: ONVIF accepts 0.03 and 0.12 pan commands without visible movement; 0.13 produces visible but brisk motion. Physical cruise defaults to 0.13 with a five-second sweep rather than an ineffective low-speed command. The Livestream settings poll controller status and show asynchronous failures; controller activity does not guarantee physical movement.

Smooth digital pan adds a minimum 1.25× crop and gently shifts its horizontal centre over a roughly 16.7-second leg, alternating direction. CSS animation keeps movement smooth between camera-clock updates; a shared time anchor synchronizes the sweep between viewers. Main-view priority, eight-second inserts and 2.5-second fades remain configured independently. Sample left/right uses a bounded 0.75-second physical movement to select a new live-feed angle before broadcasting, then stops the motor. Sampling is rejected while manual streaming or live presentation output is active. It does not record or replay samples; physical resampling during a live broadcast is not automated.

Additional physical PTZ devices are configured privately through PTZ_CAMERAS_JSON, an object keyed by device ID with host, port (default 80), username (default admin), password and label. The original device retains PTZ_HOST/PTZ_PORT/PTZ_USERNAME/PTZ_PASSWORD and the default ID. Livestream settings select the physical device for sampling, cruise and status; each controller has independent state and all stop on shutdown. Camera feed choices and digital framing remain per-source settings.

The presenter live preview includes a Pointer toggle. When enabled, moving over the preview shows a circular 2× magnifier of the rendered slide on connected live displays. Coordinates scale with the display; leaving the preview, changing slides, blanking, or losing the connection hides the pointer. Mouse/trackpad hover shows the magnifier; click and drag draws translucent yellow highlighter strokes. On touchscreens, tap to magnify briefly or drag to highlight; pointer capture keeps the gesture attached to the slide, secondary touches are ignored, and drawing prevents scrolling only inside the enabled preview. Switch Pointer off to erase annotations; strokes remain until the slide changes or Pointer is switched off. Pointer replaces the rarely used Dark toggle. Pointer updates use a separate authenticated presentation endpoint and local BroadcastChannel, with a two-second cursor expiry, without changing slide selection or timing.

Pointer uses the same checked switch styling as Audio and Recording, thicker highlighter strokes, and a larger magnifier that copies the rendered text/image visual without starting duplicate presentation components. The lens follows slide updates and display resizing. Video slides retain an emphasis ring because embedded video frames cannot be copied as slide content.

### Responsive action buttons

Use icons with short action labels on larger screens, and compact icon-only
controls on smaller screens when space is tight. Preserve accessible names and
tooltips when labels are hidden. This is an app-wide UI principle; recording
controls use Play, Share / download, Publish / Unpublish, and Archive / Restore.

While dragging, the magnifier is hidden on both the preview and live output so highlighter strokes remain visible as they are drawn. It stays hidden after a stroke until the next hover or tap. Lens width and height are fixed together from the original stage size, with isolated layout to prevent mobile stretching.

Right-click or press and hold the Pointer switch for marker colour and thickness options. A long press opens the picker without toggling Pointer. Each stroke keeps its original style. Completed highlights are retained separately from the expiring cursor and are shown on other devices’ live previews, even with their Pointer switch off, until cleared or the slide changes.

The Pointer dropdown includes Zoom, off by default. With Zoom off, pointing shows an emphasis ring; enable Zoom for the 2× magnifier. Highlight drawing and marker styles work in either mode, and the zoom choice follows the pointer to live displays.

The preview has no Clear highlights button. Switching Pointer off clears its highlights across connected displays and previews, including when the last stroke update is still in flight.

Worship Live’s Musician menu includes **Band sync**, enabled by default per device.
With service Sync off, manual navigation and playback page turns share a separate
musician-only page position; turning Band sync off allows independent browsing.
Service Sync takes priority on every device, regardless of the Band sync setting.
The band position is stored separately in the presentation payload and polled via
`/api/v1/presentation/band-sync/{plan_id}`; it never changes congregation output.

Worship Live scroll mode has a per-device **Auto-scroll** option (enabled by
default) that follows the active source lyric line during guided playback or followed
shared timing. The sung line stays near the centre (with at most 15% viewport
height of forward lookahead), and scroll movement eases between line targets.
Early page cues do not move unfinished lyrics above the viewport. Manual wheel/touch scrolling pauses this motion until the next
live page change. Playback turns pages half a bar before the next page’s first bar; the dot and audio keep their actual
musical timing. The same early turn drives Band sync and coupled service output.

Non-looping guitar previews finish with a gentle down-strum of the last sounded
chord, sustained for four seconds with a soft decay. Exported practice MIDI adds
held guitar notes and an expression fade for the same ending. Metronome-only
and silent guides keep their original duration; loops have no ending pause.

Guitar previews use bundled FluidR3_GM steel-string and muted-guitar samples
(CC BY 3.0; attribution shipped with the assets). Only required notes load on
Listen, and compressed samples are cached for reuse. X strokes use the muted
guitar bank; MIDI exports use a separate muted-guitar channel.

Saving a strum with an existing shared name (case-insensitive) asks for confirmation
before updating that library entry. Cancel keeps it unchanged. Song patterns
already applied remain copies; future selections use the updated shared strum.

Guitar strings ring through skipped strokes for up to 2.5 seconds. Replucking a
string replaces its previous voice; X strokes and chord changes damp ringing
strings. These durations apply to both live playback and MIDI downloads, while
the final chord retains its four-second fade.

Strumming patterns can span one or two bars. The rhythm editor selects the length
and shows a separate row per bar with repeated counts. Shared strums preserve
the full cycle, and playback alternates its bars at the song tempo. Annotated
playback retains the cycle phase when starting from a later lyric page. Existing
one-bar patterns keep their previous behavior.

During Worship Live metronome or MIDI playback, selecting another lyric page
queues “play from here” for the next downbeat. The running audio clock finishes
its current bar, then starts the selected page without another count-in. Repeat
sections and different songs use the same player; the destination’s bar markers,
chords, pattern phase and tempo apply after the transition. Automatic early page
turns do not trigger jumps, and manual shared band/service selections can redirect
the device running playback. Shared timing changes to the destination on the
downbeat. Independent scrolling does not redirect playback.

Worship Live has a translucent beat keeper at the lyric panel’s top-left. Its
Musician-menu toggle defaults to enabled and shows it during guided playback or
followed shared timing. The song rhythm panel saves its visual count, which can
follow the meter or use a separate 1–12 count: selecting four shows 1–2–3–4 evenly across an 8/8 bar without changing
the meter, tempo, strum or MIDI. Count-in beats use the same audio clock.

Silent guide also supports manual slide changes during playback: it switches to
the selected slide on the next bar boundary, keeping the timing overlays and
automatic advance aligned without creating an audio session.

There is no Share timing preference. Follow shared timing and Auto-scroll are
device preferences; Band sync off keeps uncoupled browsing and playback private.
See [shared timing requirements](docs/worship-timing-requirements.md) for the
permission boundaries, recovery behavior and acceptance criteria.

The song chord editor keeps chord/bar editing, Play, and Rhythm beside its tabs.
A compact Chord tools menu groups key, capo, transposition, copy-verse and clear
actions. On mobile, the controls sit just below the tabs to preserve chord-panel
space. Clear retains its confirmation dialog.

Right-click or hold the chord/bar mode toggle to enter Both mode, moving chords
and bar boundaries at the same position together. Click returns to Chords.
Chord tools → Bars at chords adds missing boundaries at existing chord positions
without removing existing bars, providing a quick starting rhythm layout.

Chord/bar dragging highlights the exact destination slot and lyric character,
with a vertical guide through both rows. The preview uses the same source anchor
as the drop handler, including wrapped lines and leading/trailing positions.

Musician settings use consistent compact segmented controls. Chords, Dot, Beat
keeper, Band sync, Follow shared timing and Auto-scroll use On/Off;
Bars retains Auto/On/Off. Enabled chords stay visible; the dot and beat keeper
appear only during playback. Existing saved Auto/On values remain enabled.

Worship Live auto-scroll averages the lyric trajectory over four bars and blends
it with the overall song pace, reducing pauses and abrupt changes in speed.
The active sung line constrains the target to 32–65% of the viewport; manual
scrolling still pauses following until the next slide advance.

Manual live navigation immediately centres the selected slide in scroll mode,
including synced devices, while playback finishes its current bar. Scroll
following waits for the musical destination before resuming. MIDI carries the
last sounding chord through unannotated destination bars until the next change;
a fresh playback start still leaves opening unannotated bars silent.

All users with Worship Live access can use Play for metronome, MIDI strum and
silent guidance, including musicians and worship leaders. Sharing the timing
clock is available to administrators and worship leaders; musicians can follow
shared timing but cannot publish it. The API enforces the same role boundary.

Manual playback segues finish the current bar, then enter at the destination
slide’s first annotated chord as beat 1, skipping earlier unannotated bars.
If no chord is annotated on that slide, its first bar carries the previous chord.
An entry-stop index in the shared clock keeps follower dots aligned with a
mid-bar entry; saved bars and normal fresh playback remain unchanged.

Guitar upstrokes use lower velocity even on accented beats. Muted strokes brush
high-to-low like a soft upstroke, with lower velocity and a gentler attack while
still damping sustained strings. The velocity balance also applies to MIDI export.

Muted guitar strokes now decay for up to 300 ms (bounded by strum spacing),
with a longer smooth release instead of the earlier short cutoff.

The Play menu offers MIDI only for guitar chords and strumming with a metronome count-in, then without
metronome clicks during the MIDI, retaining guided slide following
and the same manual segue behaviour as MIDI with metronome.

Strumming includes ⇣ Soft downstroke between Up and Muted in the stroke cycle.
It plays a quiet pitched downstroke with a shorter, lightly damped sustain,
available in saved songs, shared patterns, live playback and MIDI export.

⇡ Soft upstroke complements ⇣ Soft downstroke with the same quiet level and
lightly damped sustain, brushing high strings to low. Both can be saved in
songs and shared patterns and are supported by playback and MIDI export.

Users with song-edit permission can enable Edit in the Worship Live Rhythm
popout to click-edit existing strum strokes, then explicitly Save. The popout is read-only by default; Cancel discards the draft.
Full meter and shared-preset editing remains in the song editor.

The Worship Live rhythm popout groups Edit beside Close, retains the stroke
legend and offers Listen strum / Listen song without part preview, MIDI download
or synthesis help text. Playback checkboxes have larger, spaced tap targets.

Worship Live keeps rhythm playback/tempo options expanded by default. Edit
enables the tempo input as well as stroke editing; Save persists BPM with the
pattern, and Cancel restores both to the saved song values.

Strum grids support 1, 2 or 4 strokes per beat; four uses 1 e & a counts.
Migration 0071 converts existing 8/8 songs and shared strums to 4/4 with doubled
subdivision and half song BPM, preserving the same number of bars, stroke order
and elapsed bar/stroke/chord timing. Explicit chart beat positions are rescaled;
original converted values are backed up for rollback. Custom meter presets remain.

Strum bars with more than eight subdivisions wrap over two rows in the song
rhythm editor and Worship Live reference/edit popout. Counts and stroke order
remain aligned; wrapping changes no musical timing or saved pattern values.

Clicking the current lyrics page during local playback queues a restart of that
slide at the next bar, using the same first-chord entry as other manual segues.
The current bar continues uninterrupted; scroll-mode part clicks work likewise.

Mobile auto-scroll pauses only after an actual vertical touch movement, not
on touch-down. Manual navigation/restarting the same slide and segue completion
resume following; failed segues clear the scroll destination hold.

Worship Live’s Musician menu includes a per-device **Lyric highlight** switch.
Enable it alongside Dot or turn Dot off for lyric highlighting alone; the beat
keeper remains independent. Highlighting progressively fills the current bar using the existing bar/chord timing, including
shared timing, without changing wrapping or auto-scroll. It waits during count-in
and clears when playback stops. This is an approximate lyric guide rather than
syllable-level vocal alignment. Beat one uses a larger, brighter tile and halo
for peripheral visibility, including during count-in.

Shared Worship Live timing recognises worship-leader access from approved
serving roles as well as directly assigned roles, matching the rest of the app’s
authorization. Musicians can follow timing; publishing remains limited to
administrators and worship leaders.

In Worship Live scroll view, scrolling manually pauses automatic following.
A Service-view-style up/down catch-up arrow points toward the current singing
position. Tap it to return to the live lyric position and resume auto-scroll
without seeking playback or changing the shared service selection. Automatic
page changes preserve the manual pause; local and shared timing both support
catch-up.

Paused lyric auto-scroll resumes independently on each device when the live
scroll target reaches the manually chosen position (within 12% of viewport
height, bounded to 12–64 pixels). It waits until touch and momentum scrolling
have settled for 1.2 seconds. The catch-up arrow still resumes immediately.

Lyric highlighting follows the cursor with a twelve-character wave across words, blank timing slots and bar boundaries.
It holds soft amber for the first one-and-a-half visual beats, blending to green afterwards,
aligned with the beat keeper. A soft trail fades continuously over the preceding twelve character positions,
creating a wave with consistent width and a fixed one-em highlight height. A subtle brightness swell follows each
visual beat without moving the timing edge. Previous bars fade out over 450 ms; colour changes
blend over 280 ms. No underline is used. Reduced-motion preferences disable
these transitions.

The lyric wave includes whitespace and blank leading/trailing timing slots.
While following an active shared clock, the receiving device derives its song
and lyric page directly from that clock, even if the band or service selection
still points elsewhere. Followers do not republish those local page changes.

The amber downbeat accent starts at the current bar boundary and extends only
to its right; the fading trail in the preceding bar stays green.

Silent guide shares its clock during a full one-bar visual lead-in, giving
followers time to receive timing before the first lyric/downbeat. Opening rests
do not shorten this preparation bar. Manual segues still have no new count-in.

### Worship Live sync responsiveness

Band page writes collapse queued navigation to the latest selection while a
request is in flight. Service-state reads discard responses from an old plan
or from before local navigation. Shared timing uses revisioned server commands;
heartbeats report owner health rather than replace the timeline. Local clock
interpolation keeps animation independent of network polling.


Worship Live playback offers **Lyrics only**, **Click only**, **Guitar + click**,
and **Guitar only**, plus **Backing track** where available. Pedal mode is opt-in
and off on entry. Select a mode to arm it; the right pedal starts on keydown,
and releasing that starting press does not issue another command. Pedal mode and
the armed playback mix persist between songs in the set. Songs without bar
boundaries use normal pedal slide navigation. After playback finishes, the next
right-pedal press opens the next song without starting it; another press starts
its armed playback. The Play
menu retains the inline Pedal toggle and per-song **Intro** dropdown (0–16 bars,
default 2, saved in `rhythm.intro_bars` with song editing permission).

Both Play menu and pedal starts use one full count-in bar, then the configured number of musical
intro bars on the song's first chord, falling back to its root key. Lyrics only
keeps both phases silent; Click only provides clicks; Guitar + click strums the
intro with clicks; Guitar only clicks the count-in then strums without clicks.
Lyrics, highlighting and page-following wait until the intro finishes. The beat
keeper labels the count-in, then fills a square one segment per intro bar and
shows the chord and bars remaining. A zero-bar intro still has the one-bar
count-in. The same preparation applies when resuming; manual live segues do not
insert a new intro. Shared timing accepts the full negative preparation window.

During playback, right tap advances a slide. Left tap restarts the current slide
unless a destination is queued or playback is within its pickup/entry bar or the
first half of its first full bar; in those cases it steps back. Repeated taps can
walk back several slides without waiting for each segue. Decisions use keydown
timing; tap/hold actions execute on release. Hold left for 0.6 seconds to choose
a section; tap left/right to select, hold right to confirm, or hold left to cancel.
Hold right during playback to pause. Hardware repeats are ignored. Before arming,
pedal presses navigate manually. Superseded jumps cannot release newer holds.

Service and Worship share `SlideKeyCapture`, read-only on mobile with
`inputMode="none"`, focused on initial mount and activation. Worship menus share
`SlideKeyboardCaptureContext` to restore capture on close; lyric taps restore
capture after the focusable lyric block's click. Actual form editing retains
native focus. The diagnostic pedal test and topbar pedal instructions have been
removed. The key picker has its own bounded hit area; mobile Worship toolbar
buttons have at least 44×44-pixel targets, including the landscape control rail.

Worship applies one action-focus policy to the whole view and its portalled
controls: ordinary action clicks (rail, title, slide/song controls and toolbar)
return to pedal capture after the action. Native fields, labels, content editing
and open popups retain focus while in use. Touch key-picker commits and keyboard
Enter/Escape return capture. The shared capture component also recovers idle
body focus after a focused popup is removed or the window regains focus; it does
not reclaim focus from an editing field or open popup. Left/right and Page
Up/Down pedal modes use the same capture policy; changing hardware mode is not
required.

XR18 hardware control is available in **Broadcast → Mixer**, using a local OSC/UDP
connection from the API and live meter/parameter streaming to the browser. See
[XR18 mixer setup and controls](docs/xr18-mixer.md) for LAN setup and FX/snapshot details.
The XR18 desk adapts channel banks to desktop, tablet and phone widths and offers
a viewport-fitting expanded view, horizontal scrolling in every bank, explicit
channel editing and relative touch faders for tablet use.

Mixer live updates bypass proxy compression and reconnect automatically after
stalls or returning to a backgrounded tab. Commands coalesce into bounded batches
so slower mobile connections do not replay a backlog of fader movements.

Lyric chords support an optional saved playback count independent of their text anchor. In the chord editor, timing controls appear only when editing an existing chord inside a bar; adding chords and editing bar-start chords keep the compact input. Use **Play on** for whole or half counts, then **Loop bar** to audition it with the metronome. Bar markers are required; the first chord starts on count 1. A single unassigned mid-bar change defaults to halfway through. Only anchors before 25% or after 75% of the bar use relative lyric position, rounded to the nearest half-count and clamped inside the bar. Multiple unassigned changes retain even spacing, or interpolate between assigned counts. Explicit counts override positioning. Lyric playback and its cursor use the same resolved counts. If a change has no pitched stroke on its resolved count, playback adds a soft downstroke at that count rather than waiting for the next pattern stroke. This applies to default/interpolated counts as well as explicit assignments; existing pitched pattern strokes retain their dynamics. Moving an explicitly timed chord within the bar preserves its timing. Counts use the meter’s written unit (eighth notes in 6/8).

Existing bar markers support meter and strumming-pattern changes: switch to Bars and click a marker (or right-click it in Chords). Choose **This bar only** to restore the preceding settings afterwards, or **Continue until next change** to affect following bars in lyric-chart order. Repeated sections reuse their resolved source-bar settings. **Song defaults** with a continuing scope returns to the song meter and section patterns; **Clear change** removes the override. Moving a marker preserves its settings. Custom strokes and shared strum presets are available. Playback, metronome, chord count selectors, lyric guidance, shared follower timing, and MIDI exports use variable bar lengths while keeping the quarter-note tempo steady. Bar changes are stored in the existing rhythm JSON; no database migration is needed.

Bar settings include **Save changes** to persist the edited bar and all current song edits immediately. **Apply** keeps the bar settings in the song draft for preview. Failed saves leave the dialog and its edits available for retry.

## Delegated user and team management

In **Admin → Manage users → Roles & serving**, a full administrator can grant
**Registration approver** (approve/reject registrations) or **User administrator**
(also manage ordinary accounts and grant standard workspace roles). These roles
open a focused management view without system settings, integrations or service
template administration. Registration review emails reach all three account
approval roles.

The **Team management** selections on the same user form delegate individual
serving roles. For example, create a Chores serving role in Settings, then select
it for the person managing that team. They can review requests, invite existing
members, change serving frequency, suspend/resume and remove assignments for that
role. Invitations still require acceptance. Delegating a team does not enroll the
manager as a volunteer or grant that team's service workspace access.

Only full administrators can delegate management roles/scopes or change accounts
that already hold those powers. Team managers cannot edit accounts, reset
passwords or approve account registrations. Existing standard roles continue to
control workspace access, including access inherited from approved serving roles.


Hardware mixer access uses `mixer:use`, independently of livestream and recording
management (`broadcast:use`). Assign **Mixer operator** (`mixer_operator`) to grant
hardware mixer access independently of worship access. Worship leaders and approved
worship volunteers do not receive mixer access automatically. Assign the
**Broadcast operator** (`broadcast_operator`) role
to livestream and recording operators; it also includes hardware mixer control.
Administrators retain both permissions. Mixer-only accounts open the XR18 panel
without loading broadcast settings, recording lists, or the software livestream
mix. Published recording playback remains available through existing viewer access.

XR18 faders, mutes, and send levels now recover missing UDP readbacks automatically
through paced read-only retries; the desk shows “Reading level…” until a value arrives.

The expanded XR18 desk now uses compact auto-closing selection menus and per-strip
Level, Gain/USB trim, and Pan/balance sections. Unity and centre buttons use the
correct hardware conversions. Tapping with touch/pen opens a persistent full-screen
control without changing the initial value. Release ends a drag; × or Escape
closes the control. Connection/source changes also close it. Physical gain follows
the channel’s assigned input. See
[XR18 controls](docs/xr18-mixer.md).

Registration review emails go to active full administrators, user administrators,
and registration approvers after the applicant verifies their email. New and
resubmitted serving requests notify active managers assigned to that exact serving
role, plus full and user administrators. Invitation accept/decline responses use
the same serving recipients. Being a volunteer or a registration approver alone
does not subscribe someone to team emails. Review links open the relevant member
and serving role; routine preference edits do not resend request notifications.
A delivery error for one reviewer is logged without skipping other recipients or
undoing the saved request. These notifications require configured SMTP and
`PUBLIC_APP_URL`; failed deliveries are not automatically retried.

The presenter rail supports dragging items into, out of, and between sections,
including empty sections. Drop on the middle of a section header to add inside,
or between sections to move into the main running order. Moves support Undo and
preserve item files and notes, including songs moved to/from the linked worship set.
Rail moves and arrow reorders update locally before saving, with rollback if the
save fails. Item settings open from loaded service data; routine planning refreshes
reuse the song catalog and fetch service/worship details concurrently.

On touchscreens, drag the grip handle on a rail section or item. Normal title
taps and scrolling remain available; dragging near the rail edge scrolls to
further destinations. Touch moves share desktop drop markers and Undo.

Service-driven XR18 presets now support separate room levels and stereo stream
sends. Mixer → Audio scenes provides input mapping, draft presets, capture,
manual hold, pause and section following. Hardware control defaults off; the
legacy software audio path remains the default. See the
[Sunday setup and audio scene guide](docs/xr18-audio-scenes.md).

The XR18 fader toolbar provides one Mute all / confirmed Unmute all toggle for all input,
aux and FX-return channels across banks. Masters, buses and DCAs are excluded.
Both actions require live complete channel mute readbacks and affect room and
livestream together. Normal scenes retain room and stream routes while using
channel mute for on/off. Pre-service retains independent routing. Manual mute
changes last until the next scene.

On every cspot API startup, the saved mixer connection starts without requiring
an open browser. All 16 inputs, stereo aux and four FX returns are muted as their
readbacks arrive. Controls and automatic scenes wait until all 21 mute states
are confirmed. Startup also holds scene following until an operator explicitly
applies a scene, enables/resumes hardware control, or unmutes a channel. This also silences an ongoing service if the API restarts. Ordinary
network reconnects do not reapply a completed startup mute. If startup muting
was incomplete when the connection dropped, all channels are verified again.

For XR18 power-on protection before cspot connects, enable **X AIR Edit → Setup
→ Audio/MIDI → Safe Levels → Mute outputs at power cycle** on the desk. This
native output setting must be enabled and power-cycle tested locally; cspot has
not changed it remotely. Output muting and channel muting are separate: release
any native output mute separately when ready. Hardware startup protection cannot
be guaranteed by cspot while the mixer is unreachable.

Explicit source-mixer scene buttons temporarily apply the matching configured
XR18 preset when hardware control is enabled, including outside a live service.
The next presenter item/section cue restores following; only Apply & hold
creates a persistent hold.
Disabled hardware keeps the original software-only behavior. Missing or empty
hardware presets show an error rather than claiming to apply a desk mix. An explicit persistent hold can be released with **Resume service cues**. The
hardware preset dropdown is labelled **Edit preset**; selecting it edits the
preset, while **Apply & hold** sends it.

Normal service scenes keep mapped inputs assigned to Main L/R and their
livestream buses at saved levels, even while muted. Channel mute controls scene
on/off, so manually unmuting an excluded mic restores audio without hidden route
changes. Normal presets link room and livestream on/off and dB; old split presets
use the room setting (or stream setting if room is absent), without a database
migration. Pre-service retains independent routes for room-only rehearsal and
streamed media. Output-control switches still limit which hardware routes are
changed. Muting affects all outputs, including monitors; manual adjustments last
until the next scene. Capture reads mute state as well as routes and levels.
Startup mute protection and input mapping requirements remain in effect.
Bus sends remain pre-fader: manual desk fader and send adjustments are still
separate hardware controls; linked scene levels are reapplied on the next cue.

The fader toolbar also provides a separate **Desk → stream** mute. It gates only
stereo livestream sends for mapped pastor, leader, congregation, worship and
ambience inputs. Channels mapped as PC media, and unmapped inputs/returns, are
left untouched. The control requires an explicit media mapping, complete desk
readbacks, linked stream buses and pre-fader sends with subgroup off. Channel
mute buttons continue to write the physical channel switches directly; the
all-channel control is one toggle (mixed states choose Mute all, and Unmute all
requires confirmation).

The desk stream gate affects both livestream and recordings because they share
the same captured program feed. It never changes channel switches, room faders,
Main L/R assignments, bus masters or media sends. Desired send levels are retained
behind the gate, updated by scenes/manual send changes and persisted for restart
recovery. Scene selection cannot release it. Turning it off restores the retained
sends, including zero sends required by pre-service. Preset/snapshot capture saves
the intended send levels rather than baking in the temporary gate. Input mapping,
stream bus and desk host changes are blocked while the gate is active. This does
not introduce software mixing or a second playback stream. Confirm the physical
media mapping and USB capture routing on site after the live service.


Input mapping distinguishes a service leader/opening mic (`leader`) from the
pastor/message mic. Draft generation adds a separate `service_leader` preset
when a leader input is mapped; installations without one retain the standard
six drafts. Use a matching named broadcast scene to expose it in source buttons
and section Audio scene overrides. Generating drafts still requires review and
does not enable hardware control.

Presenter selection drives enabled hardware scene following even without an
active slideshow output. Ready presentation selections qualify for 30 minutes
from the latest item navigation; ended sessions remain excluded except recent
Post-service. Software-only scene following keeps its existing live-output
behavior. Startup scene hold is released by an explicit presenter navigation,
not by simply loading the saved selection. Item and inherited section Audio
scene overrides take precedence over type inference. Source buttons provide a
temporary override until the next cue, while Apply & hold remains persistent.

### Worship Live and mixer workspace

Users with `mixer:use` can open Mixer from Worship Live's existing **Musician**
menu; screens at least 1100px wide also offer **Split**. In Split, page mode
shows one lyric page using the full worship pane; scroll view remains available. No extra toolbar row
is added. On touch devices, swipe inward from the right edge of Worship to
open Mixer, or from the left edge of Mixer to return. Normal lyric page
swipes and mixer faders keep their existing gestures. The mixer's **Workspace**
menu in its existing header also switches views. Each view stays mounted,
preserving the selected song and mixer bank. The mixer opens expanded and
fits the fixed workspace pane; faders use the remaining height without page
scrolling. Setup and other mixer pages scroll within that pane when needed.
Narrowing a split workspace shows Worship. Worship slide shortcuts pause
while Mixer fills the workspace and ignore mixer controls in Split view.

The shared top-bar Fullscreen button is available on desktop, laptop, tablet,
and phone. It hides app navigation and requests browser fullscreen to maximise
the workspace, including livestream views. Use Exit fullscreen to restore
navigation; leaving native fullscreen with Escape also restores the app layout.

Remote pastors can join from a tablet or laptop using **Broadcast → Livestream →
Remote speaker**. Expiring invitation links support backstage preview, operator
on-air selection, camera/microphone controls, church return audio, and the current
service slide. The temporary remote feed replaces broadcast video/audio and
sermon-recording audio while selected; saved church sources resume on disconnect
or Take off air. Travelling connections should use a configured TURN relay. See
[remote contribution setup and operation](docs/remote-contributions.md).

Signed-in teachers can enable their own camera/microphone directly from
the **Camera & mic** toggle on the **Service preview**, keeping the service preview and slide controls open.
No invitation is needed; the broadcast operator still chooses when to bring the
teacher on air. Stop the camera from the same preview toggle or close its panel.

Camera starts off, publishing a landscape placeholder until you choose **Camera on**. The dock shows your camera beside the church camera, with a volume-only church audio control. Native background blur is available when supported by the active camera.

Teacher preview controls show Pointer and Camera & mic. Audio, Recording, and
Blank switches remain available to production operators.

Service keeps date navigation in the header above the preview. Compact camera
controls dock in the notes area
below the preview, with editable notes alongside when space permits.

The main `/app/tv` display (including `?presentation=tv`) opens without login
and survives expired or missing browser sessions. Its read-only `/api/v1/tv`
API exposes active service content and matching worship sets, referenced songs
and attached media, live state and pointer, plus display schedules. Inactive
plans and unrelated files remain protected; presenter and editing APIs, `/app/media`
and Sunday School displays continue to require authentication.

For phone-only service streaming, enable **Camera & mic** in Service view, use the camera flip icon to select the rear camera, then turn **Cam** on. The broadcast operator selects the phone contribution for the livestream.


The song editor lists chord and bar positions that fall outside the current
lyrics, including positions in removed sections or lines. These positions must
be resolved by restoring the text or removing the listed anchor before saving.
Removing a stale bar also regenerates its marked section chart. The song API
validates musical positions on creation and on lyric, chord, or rhythm updates;
valid leading/trailing padding remains available for musical holds.


Song sequences support section multipliers: `V1 Cx2 V2 Cx3` repeats the complete
chorus twice after verse 1 and three times after verse 2. Numbered sections such
as `C2x3`, spaced forms such as `C x2`, uppercase `X`, and `×` are accepted.
Saving keeps compact `xN` notation; slides and guided musical playback expand
it into separate section occurrences. Counts must be whole numbers from 1 to
99. A multiplier repeats one section; grouped repeats are not supported.


Consecutive identical song sections are shown once with an `×N` label in Worship
Live, the Present slide sorter, and worship planning previews. Multi-page sections
keep each distinct lyric page. In Worship Live and Present, the compact repeat
badge opens a menu for direct access to each playback occurrence and the next
unique section. Choruses separated by verses remain separate sequence entries.


Worship Live auto-scroll holds a compact repeated section in a fixed frame when
it fits on screen during the earlier repetitions. On the final repetition it
gradually resumes following, so the next unique section comes into view smoothly.
Repetitions share the same visual line positions, avoiding needless movement and
rewinding between earlier repeats. For sections taller than the viewport,
auto-scroll keeps the section start visible as long as possible, then keeps the
active line near the bottom to reduce the return movement between repeats.
Manual scroll pause and Catch up still work during repeats.


XR18 live faders now have Room/Livestream output selection, including the pinned
master, a global stream offset and per-channel Linked/Resync controls replacing
Solo on strips. Linked app room adjustments follow into pre-fader stream sends;
independent stream adjustments survive scenes until Resync. The offset is applied
once at channel sends, remains fixed during individual adjustments and is preserved
by scene changes. Desk stream mute retains intended levels without releasing its
gate. See [audio scenes](docs/xr18-audio-scenes.md) for control semantics and hardware limits.

## Vocal parts in Worship

Open a song's editor → Harmony to upload MIDI, uncompressed MusicXML, PDF,
JPEG, PNG or WebP. Review recognised scores, name the vocal parts, set the source
score key if needed, and use the normal song Save. The arrangement, source file
and available MusicXML/page previews are saved with the song for the whole team.
The former standalone Harmony navigation entry is now part of Worship.

In Worship Live, switch on Parts for a song with an arrangement. Select a vocal
line and choose Full arrangement, Only this part, Highlight this part, or Custom
mix. Expand Volumes, tempo and loop for individual levels, speed, a loop range,
and transposition controls. Playback is local to the musician's device. Starting
vocal playback stops other local practice playback; changing songs, hiding the
workspace or closing Parts stops the vocal player.

The uploaded score's key is detected from MIDI key signatures when available,
otherwise it initially uses the song's saved sounding key. Correct Score key in
the Harmony editor if the source differs. By default playback follows the saved
song key and the current Worship Live key/capo setup, with capo counted once.
Follow song key can be switched off and Extra transpose provides ±24 semitones.
The editor saves defaults; Worship Live adjustments are local to that player.
Key changes stop playback so the next start uses the new pitches. Original notes
and source files are preserved. Unkeyed uploads use the live song transposition
and the manual offset until a source key is supplied.

Recognition accepts up to eight PDF pages or one image (12 MB, photos up to
20 megapixels). Check recognised voices before saving; correct notation errors
in an external score editor using the MusicXML download. Unsaved imports expire
after 30 minutes. Saved source files and arrangements persist with the song.
Migration `0081_song_harmony` adds summary and deferred note-data columns, so the
song library does not download all MIDI notes. Back up the database together with
`storage/uploads/harmony`. See [recognition operations](docs/harmony-practice.md).

Worship Live vocal parts use the existing Play transport with independent Metronome, Guitar and Voices switches (Guitar + Metronome by default), song BPM and meter, count-in, intro and chart-bar navigation. The Parts panel controls solo/highlight/custom volumes, key following and bar-range loops; loops stay local rather than publishing a non-looping shared clock. Without lyric bar markers, MIDI beats provide a simple bar timeline. Imports retain MIDI beat positions and source tempo; older arrangements recover these from the saved source. Song edit offers MIDI lead-in beats to align score bar 1 with chart bar 1. The Parts panel scrolls within the live content area on small screens.

Selecting a vocal part highlights it by default, keeping other voices quieter; Solo remains available. Scores repeat across the full song timeline by default, including later slide/bar starts. Turn off Repeat score through song for a full-length score that should play once. The repeat length is rounded to complete bars after the configured MIDI lead-in. Source switches combine guitar, click and voices on one clock; all off follows lyrics silently.

The live Parts panel uses direct part buttons and Highlight / Solo / All voices choices. Individual voice levels and repeat, bar-loop and key settings expand on demand. Controls wrap on narrow screens, share rows on larger screens, and scroll within a capped panel so lyrics remain visible.

Chord edit supports an optional With voices alternative at each chord position. The usual progression plays with Voices off; the alternative is used for guitar synthesis and displayed live chords when Voices is on, falling back to the usual chord when blank. Both progressions retain the same timing and follow key/capo transposition. Alternatives are stored in the song chord document and survive copying and moving chords.

In Worship Live, the saved song key is shown as the guitar key alongside the
saved capo; for example, D with capo 2 is labelled D2 (sounding E). The saved
chord symbols remain unchanged in the original setup.

### Mixer controls and headphone listening

Mixer fine control includes mute, a side Level/Gain switch, and soft ceilings
with an explicit **Allow boost** override. Landscape mode shows faders only;
the sliders button restores menus. Scene cues preserve working room levels and
scroll to enabled channels. Toggling Auto for the same scene retains adjustments.
Headphone monitoring persists across Mixer, Worship Live, and Service view,
yielding to audible local playback. Main-mix listening requires a captured Main LR
feed, selected under **Listen → Feeds**. See [Mixer operation](docs/xr18-mixer.md).

In Present, use a section-rail **+** and choose **Add Scripture reading** or
**Add song** to place an item anywhere in the service, including either side of
a sermon. Within a section, use the item **+** and the Bible search tab to
interleave readings and carols. Open an item's settings and **Images and
backgrounds** to upload its background. Songs and passage text remain visible
above the image. A section's first image supplies the background for its songs
and readings unless an individual item has its own image.
Worship Live also follows readings and images inside the worship section. Slide
arrows and the pedal visit them in order; the separate song arrows skip directly
to the previous or next song.
Large background photos and image-item uploads are compressed automatically to
fit upload limits; small images remain unchanged.

Bible search accepts ranges such as **Luke 2:1-20** and also offers exact book,
chapter and verse controls. Choose **Verses per slide** before adding, or edit an
existing reading's passage reference and slide size in item settings. Prepared
readings show their position within the planned passage. Enable **Browse beyond
passage** for free navigation, then use **Return to passage** to restore it.

## Scene mute behavior (24 December 2026)

Hardware audio scenes only change mapped channel mute states. Automatic service
cues, source scene buttons and Apply & hold preserve current room faders, stream
sends, routing, offsets and desk stream gate restore levels. Saved preset dB
values remain compatible but are never recalled by scenes. This also applies to
Pre-service: separate output routing must be configured manually, rather than
by changing send levels during a scene. A channel is unmuted when either enabled
output needs it; channel mute affects all outputs. This supersedes earlier
descriptions of scene level recall or separate pre-service scene routing.

In Worship view, choose **Add section** to create Opening worship, Closing
worship, or other named sections. Select a section before adding songs, drag
songs between sections, or use each song's section selector. Choose **Outside
sections** to take a song out; song arrows reorder within its current section.
Section arrows reorder the worship sections while retaining their service slots.
In Present, position the named sections around the Sermon section as needed.
Worship Live hands off at the sermon and keeps Sync enabled so musicians follow
when the presenter enters the next worship section; starting it early requires
an explicit **Start [section]** action.
