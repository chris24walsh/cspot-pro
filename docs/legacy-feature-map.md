# Legacy Feature Map

## Service template customisation

The presenter now selects or creates service and section templates in place,
saves configuration into the current service type explicitly, and keeps dated
service edits independent. Section scheduling and YouTube backing audio/fade
cues are configured with the section's other presentation settings.

This map keeps the rewrite honest. The legacy Laravel project remains the
behavioural reference, while cspot-pro uses clearer module boundaries.

| Legacy capability | Legacy area | New module | First target |
| --- | --- | --- | --- |
| Users, roles, role rights | `users`, `roles`, `role_user` | `identity` | Local auth, first-admin bootstrap, role policies |
| Social logins | `social_logins`, Socialite controllers | `identity` | Provider adapter boundary |
| Plan calendar and next service | `PlanController` | `planning` | Plan list, calendar, next plan |
| Running order items | `ItemController` | `planning` | Ordered item CRUD and soft delete |
| Plan notes and item notes | `notes`, `item_notes` | `planning` | Notes with read markers |
| Default plan items | `default_items` | `planning` | Templates per plan type |
| Songs, lyrics, chords | `SongController`, `songs` | `music` | Song library CRUD and search; shared custom meters and named strums, section variations, part/song bar charts, synthesized practice playback and MIDI export (new capabilities) |
| OnSong sections/files | `on_songs`, song upload routes | `music` | OnSong import/export and section editor |
| Sheet music and attachments | `files`, `file_item` | `library` | Upload storage and linking |
| Teams and instruments | `plan_team`, `instruments` | `people` | Working assignment CRUD, status, instrument selection |
| Resources | `resources`, `plan_resource` | `library` | Working resource CRUD and plan-resource assignment |
| Bible references/text | `bibleversions`, `biblebooks`, `bibles` | `library` | Working seeded passage lookup; broader import still needed |
| Presentation and sync | presentation routes, `plan_caches` | `presentation` | Working projector-style preview; sync/cache still needed |
| Internal messages | messenger tables/routes | `communication` | Working threads and replies |
| Email reminders | mailers/jobs | `communication` | Queue-backed notification adapters |
| History/audit trail | `histories` | `planning` | Entity event log |
| Customization/admin | admin controllers | cross-module admin | User admin working; settings/reference maintenance still needed |

## Build Order

1. Database models and migrations for the full legacy domain.
2. Plan and song CRUD APIs.
3. Plan editor UI with running order and song picker.
4. Team/resource assignment.
5. Presentation mode and controller sync.
6. File uploads, OnSong, Bible lookup, and lyrics import.
7. Messaging, reminders, admin hardening, and migration scripts from legacy data.

XR18 hardware mixer control is a new cspot-pro feature, independent of legacy
presentation parity. Broadcast → Mixer exposes the local hardware desk as well
with one stereo program feed for broadcast operators; the software source mixer
is archived in `archive/software-audio-mixer`. Worship
leaders receive the hardware panel independently through `mixer:use`; see
[XR18 details](xr18-mixer.md).

XR18 hardware audio scene automation extends the software scene model: one
section cue can now drive separate room and stereo livestream levels, while
software-only churches keep the existing path. Section scene overrides inherit
to children; item overrides take precedence, and service stop now selects
Post-service. Hardware control is opt-in and requires verified bus/USB routing.
See [audio scene setup](xr18-audio-scenes.md).

Manual source-mixer scene buttons now apply matching enabled XR18 presets as a
manual hold, even outside a live service. Hardware scenes set mapped channel
mutes along with routing/sends; startup holds audio until explicit operator
release. Software-only mode remains available without a hardware configuration.

Enabled XR18 automation follows presenter item/section selection without needing
a slideshow output. Source-button overrides last until the next presentation
cue; explicit Apply & hold remains persistent. Software-only output gating stays
unchanged. Recent ready sessions are eligible for hardware following.

Remote speaker contribution is a new capability beyond legacy parity: expiring
guest links, tablet/browser camera and microphone publishing, operator backstage
preview/on-air controls, church audio return, and current-slide confidence
previews. It uses the existing livestream gateway, with optional TURN relay
configuration for travelling speakers. See [remote contributions](remote-contributions.md).

Teachers can also publish their own camera/mic directly inside the Service
workspace, without invitation links or broadcast-control permissions. This is a
new account-owned contribution workflow; going on air still requires an operator.

Songs and Scripture readings can be interspersed in a service section or placed
as separate running-order entries around a sermon. Attached item images now act
as text backgrounds for songs and passages; a section image is inherited unless
overridden per item. Imported sermon/deck slides retain their original rendering.
Worship Live navigation now retains readings and images within worship sections,
including after the final song, rather than filtering the service to songs only.

Bible range selection now supports prepared verse groups with range progress,
bounded navigation, optional free browsing and return to the planned passage.
Older single-slide readings remain unchanged until configured in item settings.

Multi-section worship sets are supported with persisted song ownership,
section/song reordering, and separate service placements around the sermon.
Worship Live includes readings/images in each section and retains sync through
an intermediate sermon handoff instead of skipping to the next song.
