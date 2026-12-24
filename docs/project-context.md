# Project Context


## Livestream operation — 9 November 2026

The viewer provides minimize/maximize controls for each panel and places slides
and camera side by side in landscape, including phones and tablets. Sound uses a
small central target with a status icon and delayed fade. Admins can scroll below
the panels to category accordions for broadcast status, camera routing/framing,
service-user cameras, physical pan, program audio, switching/sync and today’s
watchers. Opening a control category contracts the others. Camera and audio controls
come first; each collapsed row shows its current state. Today’s watcher count is
current / unique today, deduplicated across service sessions. New connected
service-user cameras (including teachers) move Service cameras to the top with
an amber request badge and a local two-note sound. Opening the group, acknowledging
or bringing the camera on air clears the request. Browsers may require the
Enable alert sound button or another interaction before playing the cue. Camera sources persist an `enabled` flag in their existing JSON settings;
disabled sources are excluded from manual fallback and automatic cycling. Taking
all cameras off air shows a holding panel while keeping program audio available.
The configuration tab groups installation settings into collapsed categories.
Camera invitations are removed from the operator UI: signed-in users enable
Camera & mic in Service, and operators preview and bring those cameras on/off air
from the viewer. Existing invitation endpoints remain for compatibility.

## Live scene stability — 1 November 2026

Presenter loading and remote state application do not publish navigation. Local
slide timers arm only after local navigation, and remote updates disarm them.
Presenter, Worship Live and output updates include the timestamp of the state
being edited; competing presenter writes are serialized and stale edits return
the current state without changing scenes. Omitted service timing fields preserve
the current stage. Reload all controller devices after upgrading to use these guards.

XR18 reconnect/resync retains the last applied scene and manual levels. Unrelated
preset edits and preview-to-live handoff do not recall an unchanged scene; explicit
scene application still works. Mixer authorization releases its DB connection before
OSC work, and state/stream configuration reads run off the event loop. Scene/cue
transitions and rejected stale writes are logged. These are initial mitigations;
database exhaustion and incident attribution still require observation. See
[incident notes](mixer-incident-2026-11-01.md).


The main mixer dashboard includes a Scene dropdown and an Auto scenes switch.
Manual selection applies the saved preset immediately. With Auto scenes on,
the next automatic presentation cue replaces that choice. Switching Auto scenes
off holds the current scene while allowing manual selections; switching it on
clears the manual override and resumes service cues. These controls update only
scene selection/following, preserve saved preset edits and do not enable disabled
hardware control. The Audio scenes editor retains Apply & hold for explicit holds.

Pre-service opens mapped band (`worship`) inputs in the room at their saved
Worship levels while disabling their livestream bus sends. Pre-service media
remains stream-only in suggested presets. Migration 0077 updates existing band
presets without enabling livestream bus control or changing USB routing. Until
the isolated bus feed is connected and capture is verified, the legacy desk
feed cannot be assumed to exclude room rehearsal audio.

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

## Service template workflow

Service and section templates are selected in compact presenter dialogs. The
outline control is an accessible icon at every viewport size. Existing edits
stay with the service unless the operator chooses to update its template; new
sections default to joining the template so it can grow during preparation.
Templates copied from another service type become local defaults for the current
type. Saving a child configuration must not overwrite its parent's settings.
The section editor follows the expandable configuration groups used for roles,
including dated starts, inline YouTube backing audio, and an item fade-out cue.

This document captures the intent that has been communicated while shaping
`cspot-pro`. It is meant to be useful both for humans joining the project
and for coding agents that need durable context between sessions.

Song video selection stays inside the song editor: search with thumbnails,
watch an embedded preview, and choose the video before saving the song.

## Core Purpose

`cspot-pro` is a complete reimplementation of the legacy `cspot` church
service planning tool using a stack that is easier to maintain, extend, test,
and deploy.

The aim is not just technical replacement. The project is also a rethink of the
product experience:

- more modern appearance
- better performance
- clearer architecture
- easier portability through containers
- simpler future feature growth
- a stronger presenter workflow
- a church television that can follow a server-connected presenter without
  being an external monitor

## Product Priorities

In rough order:

1. Build and manage a church service plan end to end.
2. Present that plan reliably in a live setting.
3. Make songs, Bible passages, and sermon decks easy to add and operate.
4. Keep the system modular enough that future features can be added without
   major rework.
5. Preserve the useful behaviour of the original app while improving the
   information density, workflow, and maintainability.
6. Support real multi-user church operation with authentication and role-based
   permissions before public hosting.
7. Support prepared Sunday School lesson material so a cover teacher can run
   a lesson at short notice.

## Guiding Product Principles

### 1. Presentation is central

The presentation workflow is not a side feature. It is a primary operational
surface of the app.

The app should support:

- preparing a service
- navigating it in real time
- selecting a specific slide quickly
- adjusting Bible passages while presenting
- moving naturally between songs, readings, and sermon content

### 2. Sections are first-class

A plan is not just a flat list of slides.

The app should treat sections as meaningful units such as:

- Welcome
- Worship
- Reading
- Sermon
- Other service segments

Sections should remain visible and directly navigable while presenting.

The default Sunday template contains Welcome, Worship, Open time, Sermon,
Announcements, and Post-service. Welcome contains individually selectable
Montage, Countdown, and Please be seated items. Automation starts the template
once; each item owns its duration, automatic advance, output destinations, and
audio scene. The seeded flow shows a 25-minute montage followed by a five-minute
countdown, then selects Please be seated. Welcome navigation preserves the
montage's original countdown; each entry to the final countdown starts a fresh
five minutes, capped by that original deadline.
At zero the final countdown advances to Please be seated. Countdown and
auto-advance settings are grouped under Timing. Operators configure the selected
service's actual start time from the Start menu; the pre-service start is
calculated from the timed Welcome cues. Welcome photos
can be scoped to one service or retained for future services. Montage photos start their transition clock when selected, preserve configured order by default, and can be randomized per item. They crossfade gently, including the final transition back
to the holding background. Scene changes independently determine livestream
mixing and whether media plays through the room. Starting the service shows the
currently selected cue; worship starts only on the operator's next advance. Open time is a neutral LCF background transition. Empty Sermon and Announcements sections are clickable
deck placeholders; imported decks replace their filler backgrounds. Existing
Sunday plans can add only their missing standard sections, preserving content.

### 3. Different content types behave differently

Not all service content should be processed the same way.

- Songs should be formatted and split into usable lyric slides.
- Bible passages should be reference-driven and navigable by verse/chapter.
- Sermon and external slide decks should be preserved as rendered slide decks
  rather than transformed into lyric-style text slides.

### 4. Dense, work-focused UI

The preferred interface style is compact and operational:

- little wasted vertical space
- strong use of dropdowns, context menus, and overlays
- fewer sprawling edit forms on the page at once
- less scrolling
- more direct manipulation near the content being worked on

### 5. Stable project memory matters

Important intent, architecture, and workflow decisions should be written down in
the repo rather than existing only in chat history.

### 6. Public hosting must be permission-aware

The app is expected to become publicly reachable. That means:

- authentication is not optional
- browser-only trust is not enough
- the backend must enforce role-based permissions
- the UI should expose read-only versus edit/create/admin affordances clearly

## Confirmed UX Preferences

These preferences have been made explicit and should guide future changes.

### Presenter workflow

- `Present` should be the default landing view.
- The presenter UI should prioritize the actual service flow rather than acting
  as a passive preview page.
- The main preview should be balanced against a visible slide sorter and section
  rail.
- Section management belongs in the section rail, not on every slide tile.
  Sections are colour-coded outline groups containing named content items. Group
  and item ordering are separate: groups reorder globally, items only within
  their parent group, and nested rail items are collapsed by default.
- Insert actions should happen in context, especially between sections.

### Interaction style

- Use app-native confirmation dialogs rather than browser prompts.
- Avoid persistent success banners that clutter the interface.
- Keep error messages visible enough to be actionable.
- Use keyboard navigation aggressively where it helps live operation.
- Calendar navigation should default to a continuously scrolling, month-grouped
  all-days timeline, with a compact Sunday-only alternative. Both timelines
  should extend seamlessly in either direction as the user scrolls. Populated
  cards should use their available space for a terse service, set, or lesson
  status, while blank cards remain visually quiet. Item counts use the shared
  compact calendar badge and remain visible at mobile widths. In the all-days
  view, the selected date's full Sunday-to-Saturday week should be visually grouped.
- Sunday services, worship sets, and lessons should behave as available
  planning slots without requiring a separate create action. Records may be
  materialized lazily when a slot is first opened or edited.
- Initial date selection should use whichever comes first: the next Sunday or
  the next non-empty plan date. Empty records created by calendar browsing do
  not count, and a non-Sunday without planned content must not default to today.
- Worship and Sunday School leaders should be allocated by a simple,
  capacity-aware monthly rotation. Manual assignment and Sunday swaps belong
  behind the Leader control, not inside the calendar. Dedicated service
  accounts such as `cspot_tablet` use Manual mode: they remain assignable and
  swappable but do not enter automatic rotation. Disabled roles are hidden from
  assignment and swap controls without removing their workspace access.
  Rotation defaults apply only to current and future
  dates; historical dates retain their stored assignments and are excluded
  from swapping.
- General account onboarding uses an admin-toggleable QR/link. Self-registered
  accounts remain inactive and alert admins until explicitly approved; the
  baseline Viewer role opens only the Broadcast workspace and has the minimum
  plan, song, and library read permissions needed for livestream and recording
  playback.
- Broadcast audio can use one independent source or a limited multi-source mix.
  Per-source digital trim and mute state are shared by livestream and sermon
  recording, with compact live controls available beside the admin camera view.
- Authenticated livestream viewing is recorded by event and user. Broadcast
  administrators can see who is currently watching and review unique viewers
  and accumulated watch time for previous livestreams. Background tabs and
  locked phones continue to count while livestream audio is enabled; mobile
  playback uses a native stream so the operating system can keep it alive.
  Runtime mix changes update the active server-side audio filter graph and do
  not replace the viewer's browser stream.
  Saved Pastor, Congregation, Worship, Media, and Pre-service scenes can be
  recalled manually; presenter item and media-playback state can recall them
  automatically. Pastor, Congregation, and Worship use desk/room feeds with
  direct PC media excluded. Media and Pre-service are the inverse mix-minus:
  direct PC media is enabled while the desk return and room microphone are
  excluded, avoiding a doubled PC line-out → desk → USB-return signal.
- A playing song backing track remains on Worship rather than switching to
  Media. The complete desk return carries that track once alongside live vocals
  and instruments. Combining live desk channels with direct PC media would
  require a desk aux/matrix mix-minus that excludes the PC input; it cannot be
  reconstructed reliably from the stereo record-out in software.
- A direct PC-media bridge source is only a capture endpoint. A designated
  Windows player must feed its loopback or virtual cable; running the capture
  bridge headlessly does not create that playback. Configured pre- and post-service music is rendered once by the dedicated media receiver and distributed through the selected remote live-audio route; viewers and slideshow displays do not render local copies.

### Song handling

- New songs should support paste-in lyrics and formatting assistance.
- Worship songs should be normalized into a consistent slide structure.
- Elapsed worship-set order should add opening, middle, and closing song-type
  tags without replacing manually assigned tags. Manual removals remain in
  force until a later elapsed set provides new evidence for that position.
- Every song save should prune invalid or deprecated part labels and renumber
  lyric and sequence verses together without gaps.
- A sequence longer than the lyric label list may encode deliberate repeats and
  should be preserved, with newly introduced lyric labels merged into it.
- Worship-song lyrics should store each distinct song part once where possible.
  Repeated parts belong in the song sequence, or as bare section labels when
  preserving imported lyric order.
- The final slides do not need visible labels such as "verse" or "chorus" if
  the content already reads clearly as separate slides.

### Deck handling

- Imported sermon and external slide decks should remain visually intact.
- The system should store them as slide-deck content that can be inserted into
  plans.
- Fidelity to PowerPoint is preferred, but the current implementation uses a
  LibreOffice-based render pipeline and may need improvement.

### Bible handling

- Multiple translations should be available.
- Reference lookup should be fast.
- Keyword search should be possible.
- Search should be available directly from the presenter workflow.
- Bible slides should be navigable by verse and chapter without leaving Present.

### Sunday School handling

- Sunday School lessons should be stored by Sunday/date.
- Each lesson keeps lightweight Theme and Bible Reference metadata plus a flexible,
  ordered board of resources, uploads, links, or notes. Legacy structured lesson
  fields remain supported so existing prepared lessons are not lost.
- Sunday School resources are available source material that can be added to a
  Sunday's board directly, with suggestions guided by its theme and reference.

## Import Intent

### Songs

Song import is a desired capability, but it should be treated as a workflow
rather than a brittle one-off scrape.

Desired characteristics:

- manual paste always available
- bulk import support
- parsing/normalization after import
- provider-specific logic where practical
- personal-use oriented workflow

### Sermons and slide decks

Imported sermon decks should not be reparsed into worship-song structures. They
should stay as decks with rendered slides and be selectable inside a plan and
while presenting.

## What the Legacy App Is For

The legacy repo is still valuable for:

- feature parity reference
- behavioural comparison
- data model migration planning
- visual cues worth preserving

It should not dictate the new architecture.

## Current Known Tension

The current slide-deck render pipeline can diverge from PowerPoint layout and
text alignment because the deck is rendered through LibreOffice. This is now a
known architectural concern, not just a UI bug.

## How To Use This Document

If a future change seems technically sensible but pushes against the principles
above, stop and re-evaluate before shipping it. This document should be treated
as a durable expression of product intent.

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

Broadcast admins can edit recording visuals against the audio, adding timed Bible
passages, library images, image montages or the default background. These intervals
cover the captured slides without replacing them; the current captured slide resumes
at the end. Signed-in and public playback and MP4 exports share the visual timeline.
Opening **Edit visuals** pauses the recording and reuses the service Bible search.
The generic **Sermon** placeholder uses the default service background image.
Consecutive visual insertions shorten the preceding visual instead of overlapping.
The editor previews unsaved changes with the shared renderer while playback remains
available; saving does not close the editor.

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


Sermon recording must follow the service lifecycle, not output-window ownership.
A scheduled service can remain live without a local slideshow window. Automatic
stop/trim must retain recoverable source audio; short automatic captures belong
in Archived recordings rather than being permanently deleted.

Production browser compatibility includes an iOS 12 / Safari 12 JavaScript fallback
via `@vitejs/plugin-legacy`, with usage-based runtime polyfills in both modern and legacy bundles (Safari 12
can select the modern bundle). Older Safari uses native HLS camera playback and
CSS viewport, camera-ratio, and toolbar positioning fallbacks. Verify older devices
against a production build; the Vite development server requires a modern browser.
Presentation views tolerate missing BroadcastChannel and ResizeObserver; local
output retains storage-event synchronization. Device testing is still needed for
older Safari media playback and layout capabilities.

For dedicated older worship devices, assign musician and remove viewer. This hides
Broadcast and My Profile while retaining worship-set and Worship Live access. Worship
Live avoids software-keyboard focus and reduces background work on touch devices.
In Admin, select another direct role before removing the final one; approved serving
assignments can grant effective access but appear separately from direct role toggles.
Worship-only accounts without viewer access do not show the Website navigation link.

## Sunday School presentation (September 2026)

The classroom has a permanent `/media/sundayschool` receiver, one live lesson at
a time, and Service-style shared controls. The lesson sequence is Action Songs,
one combined Memory Verse Game (recall then learn), Bible Story, Questions,
Printout/Craft, and Game/Free Play. The teacher's board remains empty until they
choose activities. Jonah is the first data-driven interactive story; teacher
narration stays off the TV. Local short sounds require one initial TV gesture.
Story authoring, full action-song backing media and PDF generation remain out of scope.

Livestream camera sources support digital close-ups (zoom and horizontal/vertical centre) and optional B-roll inserts. With automation enabled, the selected main camera anchors each insert and returns after its exact configured dwell (default 8 seconds, allowing a 2.5-second fade to settle), using the existing camera crossfade. Close-ups are viewer-side crops, not separately encoded or recorded streams. ONVIF slow cruise uses server-side PTZ_HOST, PTZ_PORT (default 80), PTZ_USERNAME and PTZ_PASSWORD. The controller discovers the media/PTZ profile, checks continuous movement support, refreshes a two-second motion lease, and eases pan reversals. It starts only on operator request and stops on shutdown; hardware speed fidelity must be checked on the camera.

Imou IPC-S2XE-6M0S calibration: ONVIF accepts 0.03 and 0.12 pan commands without visible movement; 0.13 produces visible but brisk motion. Physical cruise defaults to 0.13 with a five-second sweep rather than an ineffective low-speed command. The Livestream settings poll controller status and show asynchronous failures; controller activity does not guarantee physical movement.

Smooth digital pan adds a minimum 1.25× crop and gently shifts its horizontal centre over a roughly 16.7-second leg, alternating direction. CSS animation keeps movement smooth between camera-clock updates; a shared time anchor synchronizes the sweep between viewers. Main-view priority, eight-second inserts and 2.5-second fades remain configured independently. Sample left/right uses a bounded 0.75-second physical movement to select a new live-feed angle before broadcasting, then stops the motor. Sampling is rejected while manual streaming or live presentation output is active. It does not record or replay samples; physical resampling during a live broadcast is not automated.

Additional physical PTZ devices are configured privately through PTZ_CAMERAS_JSON, an object keyed by device ID with host, port (default 80), username (default admin), password and label. The original device retains PTZ_HOST/PTZ_PORT/PTZ_USERNAME/PTZ_PASSWORD and the default ID. Livestream settings select the physical device for sampling, cruise and status; each controller has independent state and all stop on shutdown. Camera feed choices and digital framing remain per-source settings.

The presenter live preview includes a Pointer toggle. When enabled, moving over the preview shows a circular 2× magnifier of the rendered slide on connected live displays. Coordinates scale with the display; leaving the preview, changing slides, blanking, or losing the connection hides the pointer. Mouse/trackpad hover shows the magnifier; click and drag draws translucent yellow highlighter strokes. On touchscreens, tap to magnify briefly or drag to highlight; pointer capture keeps the gesture attached to the slide, secondary touches are ignored, and drawing prevents scrolling only inside the enabled preview. Switch Pointer off to erase annotations; strokes remain until the slide changes or Pointer is switched off. Pointer replaces the rarely used Dark toggle. Pointer updates use a separate authenticated presentation endpoint and local BroadcastChannel, with a two-second cursor expiry, without changing slide selection or timing.

Pointer uses the same checked switch styling as Audio and Recording, thicker highlighter strokes, and a larger magnifier that copies the rendered text/image visual without starting duplicate presentation components. The lens follows slide updates and display resizing. Video slides retain an emphasis ring because embedded video frames cannot be copied as slide content.

Historical service replays use the same explicit Start/Stop ownership as current services. Cleanup must not blank or stop a manually started replay merely because its output heartbeat is stale or there is no local output window. Legacy heartbeat-only sessions still expire, and starting another service still closes the previous service.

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
See [shared timing requirements](worship-timing-requirements.md) for permission
boundaries, recovery behavior and acceptance criteria.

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

The Broadcast Mixer now includes direct XR18 hardware control over local UDP,
with live meters, processing, sends, routing and cspot snapshots. Connecting
reads the desk without applying defaults. Snapshot recall preserves headamps;
advanced FX controls use normalized values and some algorithms retain indexed
parameter labels. See [XR18 setup](xr18-mixer.md).

The XR18 desk now targets approximately 10-inch tablets with adaptive channel
banks and a pinned main fader, collapsible setup/channel editing, expanded desk
view and relative multi-pointer faders. Desktop keyboard controls and compact
phone navigation remain available. See [XR18 layout](xr18-mixer.md#desktop-tablet-and-phone-layout).

XR18 realtime verification must cover the complete public website route: proxy
compression previously stalled SSE despite fast local commands. Events now
forbid compression/transformation, recover automatically, and command batches
retain only the latest pending value per parameter on slow connections.

Lyric chords support an optional saved playback count independent of their text anchor. In the chord editor, timing controls appear only when editing an existing chord inside a bar; adding chords and editing bar-start chords keep the compact input. Use **Play on** for whole or half counts, then **Loop bar** to audition it with the metronome. Bar markers are required; the first chord starts on count 1. Unassigned changes retain even spacing, or interpolate between assigned counts. Both generated charts and lyric playback use these counts, and the lyric cursor reaches each chord at its assigned count. Moving a chord within the bar preserves its timing. Counts use the meter’s written unit (eighth notes in 6/8).

Existing bar markers support meter and strumming-pattern changes: switch to Bars and click a marker (or right-click it in Chords). Choose **This bar only** to restore the preceding settings afterwards, or **Continue until next change** to affect following bars in lyric-chart order. Repeated sections reuse their resolved source-bar settings. **Song defaults** with a continuing scope returns to the song meter and section patterns; **Clear change** removes the override. Moving a marker preserves its settings. Custom strokes and shared strum presets are available. Playback, metronome, chord count selectors, lyric guidance, shared follower timing, and MIDI exports use variable bar lengths while keeping the quarter-note tempo steady. Bar changes are stored in the existing rhythm JSON; no database migration is needed.

Bar settings include **Save changes** to persist the edited bar and all current song edits immediately. **Apply** keeps the bar settings in the song draft for preview. Failed saves leave the dialog and its edits available for retry.

## Delegated management

Account approval, ordinary account administration and serving-team management
are separate responsibilities. Full administrators delegate these powers through
explicit management roles or individual serving-role scopes. User administrators
can grant standard workspace roles but cannot delegate management or modify
accounts with management powers. A role such as Chores uses the existing serving
role/category model; its manager needs no presentation or system privileges.
Team managers invite existing members and review their own team's serving
relationships; membership and management grants remain independent.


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

The XR18 desk uses compact native menus in expanded mode, per-strip Level,
Gain/USB trim and Pan/balance sections, and explicit unity/centre resets. Tapping with
touch/pen opens a persistent full-screen relative control. Release and capture
loss end only the drag; × or Escape closes the control. Offline state or routing
changes also close it. Gain follows physical input assignments; missing gain, source and pan readbacks retry automatically.
See [XR18 controls](xr18-mixer.md).

Review notifications follow delegated responsibilities: active registration
approvers receive verified registration requests, while team managers receive
requests only for their assigned serving roles. Full and user administrators
receive serving requests across teams. New/resubmitted requests and invitation
responses notify reviewers; routine edits do not produce duplicate emails.
Emails link directly to the review context. Failure to deliver one email must
not block other recipients or discard a saved request.

Presenter search adds content inside the current section, after the selected child
item (or at the end of an empty/unselected group). Explicit section insertion
controls retain their chosen position. Songs added in Worship remain in the
linked worship set; songs added elsewhere belong to that service section.

The presenter section rail supports dragging titles to reorder sections and items,
move items between sections, or move them out into the main running order.
Drop in the middle of a section header to append inside it, beside another item
to insert before/after it, or on a gap between sections to move outside. Empty
sections remain available as destinations. Moves preserve attachments and notes,
support Undo, and transfer songs between the service and its linked worship set
when needed. Groups with children stay at the top level. Arrow buttons remain
available for keyboard and touch users.

Rail moves should appear locally as soon as dropped, including destination group
expansion. Saving and confirmation must not block a visible reorder; failures
restore the previous state and report an error. Item settings reuse loaded data
and routine service refreshes avoid reloading the song library.

Mobile rail dragging uses a dedicated grip handle with Pointer Events, so users
can scroll normally elsewhere. A short movement threshold prevents taps from
moving items. Touch, pen and mouse handles share section drop targets and
autoscroll; cancellation and release outside a valid destination never save a
move. Desktop title dragging and the arrow buttons remain available.

XR18 audio scenes can now follow service sections on the server, independently
of open mixer browsers. Presets hold separate room Main L/R assignments/faders
and pre-fader stereo bus sends. The existing broadcast scene selection is the
single cue source; section overrides are inherited by children, and stopping a
service selects Post-service. Defaults remain hardware automation off and
software audio mixing. Stereo USB program capture requires on-site validation;
see [setup and operating behavior](xr18-audio-scenes.md).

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

Remote pastor participation is available through Broadcast → Livestream → Remote
speaker. Operators create expiring private invitations, preview camera/mic input,
and explicitly bring a guest on air. Guests need only a tablet/laptop browser,
headphones, and HTTPS; their page includes church return audio and current-slide
confidence previews. Guest selection temporarily replaces livestream video/audio
and recording audio. Church settings remain saved and resume after disconnect or
Take off air. Reliable hotel/mobile connectivity requires a configured TURN
relay; it is not provisioned automatically. See
[remote contributions](remote-contributions.md) for deployment and operation.

Teachers can self-publish from **Service → Camera & mic** without invitation links
or Broadcast administration access. Their account supplies the source name and
original church program return. A compact camera panel leaves the service UI
available; leaving Service stops capture and ends that owned connection. Operator
approval is still required before the teacher’s feed reaches the broadcast.

The teacher preview shows only Pointer and Camera & mic toggles. The camera
control sits beside Pointer; production toggles are hidden for teacher-only
accounts. Operators retain Audio, Recording, and Blank controls.

For every Service role, the date navigator remains in the header above the
preview. Compact camera controls dock below the preview in the notes area; notes remain editable
alongside the camera on wider layouts. The dock can be minimized without ending
capture, and its session persists across slide/note changes.

Camera contribution starts with camera hardware off and a landscape placeholder published in its place. Camera on opens the camera; Camera off replaces the video track with the placeholder and releases the camera without restarting the microphone or publishing session. Native background blur is offered only when the active camera reports support; other devices can use system video effects.

The main `/app/tv` display (including `?presentation=tv`) opens without login
and survives expired or missing browser sessions. Its read-only `/api/v1/tv`
API exposes active service content and matching worship sets, referenced songs
and attached media, live state and pointer, plus display schedules. Inactive
plans and unrelated files remain protected; presenter and editing APIs, `/app/media`
and Sunday School displays continue to require authentication.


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
gate. See [audio scenes](xr18-audio-scenes.md) for control semantics and hardware limits.


### Presentation lock recovery (2026-11-22)

Presentation polling must finish row-lock transactions before FastAPI response validation. No-op cleanup/auto-advance paths now commit and exception paths roll back; stale live/output updates explicitly release their locks. Otherwise waiting row locks and pool acquisition can fill the request workers while the lock holder waits for response validation. Regression tests cover no-op transaction completion and rollback; 71 presentation/countdown/audio-scene tests passed. A targeted cancellation drained the production incident without API or audio restart. This source fix requires an API deployment. Do not restart the API during a live service without accounting for its deliberate mixer startup-mute behavior.

Vocal practice is part of Worship: the song editor's Harmony tab imports and
reviews MIDI/MusicXML/PDF/images, and the normal Save persists the arrangement,
part names and source files for the team. Worship Live has a Parts switch with
solo, highlighted and full/custom mixes, relative volumes, tempo and looping.
Playback follows the saved sounding key and current live transposition/capo,
with an editable source key, Follow song key switch and extra semitone offset.
Editor defaults persist; live changes are local. Key changes stop playback before
using the new pitches. Unsaved recognition jobs expire after 30 minutes; saved
arrangements and sources remain with the song. Recognition needs musical review.

Worship Live vocal parts use the existing Play transport with independent Metronome, Guitar and Voices switches (Guitar + Metronome by default), song BPM and meter, count-in, intro and chart-bar navigation. The Parts panel controls solo/highlight/custom volumes, key following and bar-range loops; loops stay local rather than publishing a non-looping shared clock. Without lyric bar markers, MIDI beats provide a simple bar timeline. Imports retain MIDI beat positions and source tempo; older arrangements recover these from the saved source. Song edit offers MIDI lead-in beats to align score bar 1 with chart bar 1. The Parts panel scrolls within the live content area on small screens.

Selecting a vocal part highlights it by default, keeping other voices quieter; Solo remains available. Scores repeat across the full song timeline by default, including later slide/bar starts. Turn off Repeat score through song for a full-length score that should play once. The repeat length is rounded to complete bars after the configured MIDI lead-in. Source switches combine guitar, click and voices on one clock; all off follows lyrics silently.

The live Parts panel uses direct part buttons and Highlight / Solo / All voices choices. Individual voice levels and repeat, bar-loop and key settings expand on demand. Controls wrap on narrow screens, share rows on larger screens, and scroll within a capped panel so lyrics remain visible.

Chord edit supports an optional With voices alternative at each chord position. The usual progression plays with Voices off; the alternative is used for guitar synthesis and displayed live chords when Voices is on, falling back to the usual chord when blank. Both progressions retain the same timing and follow key/capo transposition. Alternatives are stored in the song chord document and survive copying and moving chords.

In Worship Live, the saved song key is shown as the guitar key alongside the
saved capo; for example, D with capo 2 is labelled D2 (sounding E). The saved
chord symbols remain unchanged in the original setup.

### Mixer operation

Automatic service cues select microphones and routing while preserving working
room faders; explicit scene selection still recalls presets. Auto toggles for an
unchanged scene retain live adjustments. Fine control offers mute and Level/Gain
switching, with soft ceilings (0 dB level/USB trim, +30 dB analog gain) and an
explicit per-popup boost override. These safeguards cannot guarantee acoustic
feedback prevention. Landscape desks hide chrome with a sliders button to restore
menus; scene changes scroll to enabled channels and sync details stay collapsed.

Headphone monitoring continues across app workspaces and yields to audible
service media and local music playback. Silent lyric timing does not interrupt it.
Each device can select configured Livestream/Main mix capture feeds. Main LR
requires a real audio capture; OSC carries no audio.

- Seasonal services can interleave songs and Scripture readings, with a separate
  sermon anywhere in the running order. Rail insertion offers direct song and
  reading choices. Explicit service song placement is independent of the shared
  worship set.
- Songs and Scripture passages support service-specific background images via
  item settings, inheriting a section image unless overridden on the item.

Worship Live includes Scripture readings and images inside worship sections in
its slide/pedal navigation and service sync. Non-song items show their actual
content in either reading mode, and local music playback stops on entry.

Large presenter backgrounds and image-item uploads are compressed in the browser
to fit common proxy upload limits, while small images and imported decks remain
unchanged.

Prepared Bible readings have an explicit verse range and a configurable number
of verses per slide (or the whole passage). Present and Worship Live show current
references and passage progress. Present defaults to bounded verse navigation;
free browsing is opt-in and retains the original passage for a quick return.

## Scene mute behavior (24 December 2026)

Hardware audio scenes only change mapped channel mute states. Automatic service
cues, source scene buttons and Apply & hold preserve current room faders, stream
sends, routing, offsets and desk stream gate restore levels. Saved preset dB
values remain compatible but are never recalled by scenes. This also applies to
Pre-service: separate output routing must be configured manually, rather than
by changing send levels during a scene. A channel is unmuted when either enabled
output needs it; channel mute affects all outputs. This supersedes earlier
descriptions of scene level recall or separate pre-service scene routing.

Worship view now supports named sections within the day's single worship set.
Teams can create/rename/reorder sections and drag songs within or between them,
or use the section selector to move songs in or out on touch devices. Section
selection controls library-song insertion. The corresponding service sections
can straddle the sermon, and Worship Live waits at the handoff before following
the presenter into the next worship section.
