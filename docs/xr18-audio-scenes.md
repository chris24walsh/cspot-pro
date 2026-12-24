# Service-driven room and livestream audio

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

The XR18 **Audio scenes** tab can follow the current service section and apply
linked channel levels for the room and livestream, except during pre-service. It runs on the server;
leaving the mixer browser closed does not stop it. Hardware automation defaults
to **off**, and existing installations retain the software audio mixer.

## Prepare before Sunday

1. In Mixer → Audio scenes, map the actual inputs: pastor/reader, congregation,
   worship voice/instrument, PC media/backing tracks, and room ambience. Leave
   unused inputs untouched. Removing a mapping removes that input from the draft
   presets; save afterward.
2. Generate suggested presets and review every level. These are starting points,
   not calibrated mixes. They include media during Worship for backing tracks,
   exclude ambience from the room, and keep room media off during Pre-service.
   Adjust those choices for your church.
3. Edit the shared on/off and dB controls in normal presets, or the separate
   Room and Stream controls in Pre-service. **Capture current mix** reads mute
   states, routes and levels for mapped channels. Normal capture uses room
   levels when room control is enabled, otherwise stream levels, and links the
   saved values for both mixes. Pre-service preserves independent values. Save with hardware control
   disabled until routing and listening checks are complete. Export setup for a
   local copy.
4. Set a section's **Audio scene** override where automatic type selection is
   insufficient. Child items inherit it unless they specify their own override.
   Pre-service and Post-service stages take priority. Custom section scene IDs
   can be added as hardware presets using **Add section scene**.

## Sunday connection and listening checks

### Church USB setup — 25 October 2026

The church PC uses the Music Tribe-signed BEHRINGER X-AIR driver 5.72.0.21015.
The generic Microsoft USB audio drivers failed with Code 10; installing the
manufacturer's driver restored the XR18 recording endpoints without a reboot.

Linked buses 5/6 supply the dedicated stereo livestream mix. Mapped scene
channels use pre-fader sends with subgroup off. USB outputs 1/2 take Bus5/Bus6
at the post-fader tap, and the saved scene configuration enables livestream
control alongside the existing room control.

The headless Windows bridge's existing `desk` source captures
`IN 1-2 (BEHRINGER X-AIR)`, with `OutputChannels: 2`, 48 kHz output, 192 kbps MP3
and unity gain. Its existing URL and access token are retained, so CSpot's
selected Desk feed continues to identify this source. The old USB Audio CODEC
device is no longer the capture source. Use a stereo-capable bridge executable:
older installations ignore `OutputChannels` and always encode mono.

### General setup

Connect the XR18 USB-B port to the church PC using the USB A–B cable. Verify the
Windows driver and the actual stereo recording endpoint before changing the
bridge configuration. The provided DirectShow example requires an endpoint that
FFmpeg can capture as stereo; an ASIO-only endpoint is not sufficient for that
example. Do not replace the working bridge configuration until capture works.

Choose a genuinely unused adjacent bus pair (1/2, 3/4 or 5/6), link it for stereo,
and set every controlled channel's sends to **Pre fader**, with subgroup off.
Route the bus pair's post-fader outputs to the USB capture channels exposed by
the selected Windows stereo endpoint. The software verifies bus linking and
send taps before applying any scene, but USB routing, bus master level and
Windows capture routing still need a listening test. Existing monitor mixes
must keep their own buses. Main L/R continues to feed the room amplifier.

Route PC media playback into a chosen mixer input/USB return and include that
input in the scene mapping. Check both channels with a left/right test signal.
Keep capture monitoring out of that playback return to avoid a feedback loop.
Confirm room changes do not change livestream levels, and vice versa. Channel
Mute affects both mixes; a manual mute lasts until the next applied scene.

Copy settings from [the stereo bridge example](../audio-bridge/appsettings.XR18.example.json)
into the church PC bridge configuration, retaining its real token, URLs and
other sources. Replace the device placeholder with the verified capture name.
`OutputChannels: 2` opts into stereo; existing sources default to mono. Register
the bridge's XR18 program URL as a broadcast audio source. In Livestream
settings select **Digital mixer stereo program** and choose that source. This
pins both livestream and recording to the desk's program output at unity gain;
section scenes do not change the old software source gains. Software mixing is
still available for churches without a digital mixer.

Start a rehearsal presentation with audio scene automation enabled. Review the
saved presets, enable hardware control, choose the desired room/stream outputs,
and save. Watch for hardware confirmation and listen through each section.
**Apply & hold** auditions a saved preset and pauses service following;
**Resume service cues** restores it. **Pause changes** disables further automatic
writes and leaves the desk at its current levels.

## Runtime behavior

Each scene applies once; manual fader adjustments remain until the next scene.
Room on/off controls the channel's Main L/R assignment rather than global Mute,
so room exclusion does not remove that channel from the independent stream bus.
Stream on/off controls bus send levels. Scenes do not touch preamps, phantom
power, Solo, EQ, dynamics, bus masters or Main L/R master. Existing
channel and bus processing remains available in the normal mixer view.

Service cues require a recent live presentation and the existing global audio
scene automation switch. Stopping a service selects Post-service; its hardware
cue remains eligible for two hours. No old cue sequence is replayed after a
network outage: once readbacks and routing are ready, only the current scene is
applied. Scene changes wake the worker immediately, with a one-second fallback
poll. Missing readbacks block the complete scene before writes begin. Status
reports confirmation, operator adjustments and unconfirmed changes.

Mixing moves into the XR18 DSP. USB capture, compression, streaming and recording
still need the bridge/FFmpeg transport and encoding; this does not eliminate all
latency. The physical USB, stereo routing and end-to-end listening checks must
be completed on site before this mode is ready for Sunday use.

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
Bus sends remain pre-fader. In the app, **Room / Livestream** selects which
output the channel faders and pinned main fader control. Room uses Main LR;
Livestream uses the configured stereo stream buses. Switching views only reads
levels. Shared preamp and processing controls still affect the input itself.

Room fader moves also move the paired stream sends while a channel is linked.
Changing a stream fader makes that channel independent; later room moves leave
its stream level alone. The former Solo position now holds **Linked / Resync**.
Resync restores following using the current room level. Independent stream levels
persist across scenes and API restarts until Resync; scene channel mutes still
apply. The main fader follows the same rule, controlling both linked stream bus
masters in Livestream view. Physical desk/X AIR changes and raw Routing controls
remain direct hardware controls; live following applies to app fader commands.

**Offset**, next to the mute controls, opens a −30 to +12 dB slider and **Zero
offset** button. The global offset is applied once at the stream channel sends,
not again at the stream master. Independent stream levels retain their own nominal
setting when the offset changes; individual adjustments and Resync never change
the global offset. Zero offset does not clear independent channels. Fader limits
are clamped and minus infinity stays silent. Inputs mapped as Other stay untouched.

The **Room mute** button changes Main LR mute only. Channel mute and Mute all
still affect both outputs. Desk → stream mute continues to gate only desk-input
stream sends. Faders display intended send levels while gated; adjustments update
the restore targets without unmuting the stream. PC media keeps its separate path.
Missing paired readbacks or invalid pre-fader routing reject the entire linked
move before changing either output. Opening the page never resyncs or writes levels.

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

## Operator feedback and implementation (8 November 2026)

Product requirement: room and livestream mixes should generally match. The
pre-service exception allows room audio without carrying it into the livestream.
Linked normal preset controls and mute-based normal scene routing are now
implemented in source. This change has not been deployed during the service.

During a live service, an operator raised and unmuted the pastor microphone in
the preceding section without hearing it in the room. Entering the sermon then
opened the microphone in both room and livestream. The deployed scenes control global
mute, Main L/R assignment and independent bus sends: unmuting alone does not
restore routes disabled by the preceding scene. Physical input identification
and actual desk readbacks were not verified during this report.

The implemented fix keeps normal scene routes connected while muted, so the
existing unmute action works without an additional routing action. Pre-service
remains the explicit exception. Manual adjustments last until the next cue.
Verify physical routing and listen to both mixes after the service before
relying on this change in production. Do not deploy during the live service.

## Scene mute behavior (24 December 2026)

Hardware audio scenes only change mapped channel mute states. Automatic service
cues, source scene buttons and Apply & hold preserve current room faders, stream
sends, routing, offsets and desk stream gate restore levels. Saved preset dB
values remain compatible but are never recalled by scenes. This also applies to
Pre-service: separate output routing must be configured manually, rather than
by changing send levels during a scene. A channel is unmuted when either enabled
output needs it; channel mute affects all outputs. This supersedes earlier
descriptions of scene level recall or separate pre-service scene routing.
