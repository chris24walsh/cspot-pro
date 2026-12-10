import asyncio

import pytest
from pydantic import ValidationError

from app.modules.mixer.automation import (
    AutomationConfiguration,
    AutomationState,
    MixerScene,
    SceneAutomation,
    SceneChannel,
    SceneLevel,
    fader_wire,
    scene_commands,
    suggested_scenes,
)
from app.modules.mixer.engine import validate_value
from app.modules.mixer.stream_gate import DeskStreamGate


class Desk:
    def __init__(self):
        self.stream_gate = DeskStreamGate()
        self.connected = True
        self.syncing = False
        self.recalling = False
        self.host = None
        self.pending = {}
        self.pending_origins = {}
        self.failed = {}
        self.writes = []
        self.values = {
            "/config/buslink/5-6": 1,
            "/ch/01/mix/lr": 1,
            "/ch/01/mix/on": 1,
            "/ch/01/mix/fader": 0.5,
            "/ch/01/mix/05/level": 0.1,
            "/ch/01/mix/06/level": 0.1,
            "/ch/01/mix/05/tap": 3,
            "/ch/01/mix/06/tap": 3,
            "/ch/01/mix/05/grpon": 0,
            "/ch/01/mix/06/grpon": 0,
        }

    async def configure(self, host):
        self.host = host

    def command_value(self, path, value):
        validate_value(path, value)
        if path not in self.values:
            raise ValueError("Parameter has not been read from this mixer")
        return value

    async def write(self, path, value, *, origin):
        self.stream_gate.remember(path, value)
        value = self.stream_gate.effective(path, value)
        self.writes.append((path, value))
        self.values[path] = value


def config(**overrides):
    scene = MixerScene(
        id="pastor",
        label="Pastor",
        channels={
            "/ch/01": SceneChannel(
                room=SceneLevel(enabled=True, level_db=-6),
                livestream=SceneLevel(enabled=True, level_db=-12),
            )
        },
    )
    other = MixerScene(
        id="worship",
        label="Worship",
        channels={
            "/ch/01": SceneChannel(
                room=SceneLevel(enabled=False),
                livestream=SceneLevel(enabled=False),
            )
        },
    )
    return AutomationConfiguration(**{"enabled": True, "scenes": [scene, other], **overrides})


def cue(cfg, scene="pastor", service="service-1", automation=True):
    return AutomationState(cfg, "192.168.4.106", scene, service, automation)


def test_configuration_is_inert_and_protects_hardware_scope():
    assert not AutomationConfiguration().enabled
    for path in ["/lr", "/headamp/01", "/bus/5", "/config"]:
        with pytest.raises(ValidationError):
            MixerScene(id="bad", label="Bad", channels={path: SceneChannel()})
    with pytest.raises(ValidationError):
        AutomationConfiguration(livestream_bus=6)
    with pytest.raises(ValidationError):
        SceneLevel(level_db=float("nan"))
    cfg = config()
    commands = scene_commands(cfg, cfg.scenes[0])
    assert commands["/ch/01/mix/fader"] == pytest.approx(0.6)
    assert commands["/ch/01/mix/05/level"] == pytest.approx(0.6)
    assert all(path.endswith(("/lr", "/fader", "/level", "/on")) for path in commands)
    assert not any("headamp" in path or "phantom" in path for path in commands)


def test_disabled_drafts_do_not_connect_or_write():
    desk = Desk()
    controller = SceneAutomation(desk)
    asyncio.run(controller.tick(cue(config(enabled=False))))
    assert desk.host is None
    assert not desk.writes


@pytest.mark.parametrize("fault", ["unlinked", "post_fader", "missing", "syncing", "recalling"])
def test_preflight_prevents_partial_house_changes(fault):
    desk = Desk()
    if fault == "unlinked":
        desk.values["/config/buslink/5-6"] = 0
    if fault == "post_fader":
        desk.values["/ch/01/mix/06/tap"] = 4
    if fault == "missing":
        desk.values.pop("/ch/01/mix/06/level")
    if fault == "syncing":
        desk.syncing = True
    if fault == "recalling":
        desk.recalling = True
    controller = SceneAutomation(desk)
    asyncio.run(controller.tick(cue(config())))
    assert not desk.writes
    assert controller.status["state"] == "waiting"


def test_each_scene_applies_once_and_manual_adjustments_are_preserved():
    async def scenario():
        desk = Desk()
        controller = SceneAutomation(desk)
        cfg = config()
        await controller.tick(cue(cfg))
        assert len(desk.writes) == 2
        await controller.tick(cue(cfg))
        assert controller.status["state"] == "applied"
        desk.values["/ch/01/mix/fader"] = 0.3
        await controller.tick(cue(cfg))
        assert len(desk.writes) == 2
        assert controller.status["state"] == "adjusted"
        await controller.tick(cue(cfg, "worship"))
        assert desk.values["/ch/01/mix/lr"] == 1
        assert desk.values["/ch/01/mix/05/level"] == 0.3
        assert desk.values["/ch/01/mix/fader"] == 0.3

    asyncio.run(scenario())


@pytest.mark.parametrize("interruption", ["connected", "syncing", "recalling"])
def test_recovery_does_not_recall_unchanged_scene_over_manual_levels(interruption):
    async def scenario():
        desk = Desk()
        controller = SceneAutomation(desk)
        cfg = config()
        await controller.tick(cue(cfg))
        desk.values["/ch/01/mix/fader"] = 0.2
        count = len(desk.writes)
        setattr(desk, interruption, interruption != "connected")
        await controller.tick(cue(cfg))
        setattr(desk, interruption, interruption == "connected")
        await controller.tick(cue(cfg))
        assert len(desk.writes) == count
        assert desk.values["/ch/01/mix/fader"] == 0.2
        assert controller.status["state"] == "adjusted"
        await controller.tick(cue(cfg, "worship"))
        assert len(desk.writes) > count

    asyncio.run(scenario())


def test_unrelated_configuration_and_preview_handoff_do_not_recall_scene():
    async def scenario():
        desk = Desk()
        controller = SceneAutomation(desk)
        cfg = config()
        await controller.tick(cue(cfg, service="preview:service-1"))
        desk.values["/ch/01/mix/fader"] = 0.2
        count = len(desk.writes)
        cfg.roles["/ch/01"] = "pastor"
        cfg.scenes[1].label = "Changed an inactive scene"
        await controller.tick(cue(cfg, service="service-1"))
        assert len(desk.writes) == count
        cfg.manual_revision += 1
        cfg.manual_scene_id = "pastor"
        await controller.tick(cue(cfg))
        assert desk.values["/ch/01/mix/fader"] == 0.6
        assert len(desk.writes) > count

    asyncio.run(scenario())


def test_offline_recovery_applies_only_the_latest_section():
    async def scenario():
        desk = Desk()
        desk.connected = False
        controller = SceneAutomation(desk)
        cfg = config()
        await controller.tick(cue(cfg, "pastor"))
        await controller.tick(cue(cfg, "worship"))
        assert not desk.writes
        desk.connected = True
        await controller.tick(cue(cfg, "worship"))
        assert set(desk.writes) == {
            ("/ch/01/mix/on", 0),
            ("/ch/01/mix/05/level", 0.5),
            ("/ch/01/mix/06/level", 0.5),
        }

    asyncio.run(scenario())


def test_pause_discards_automation_retries_but_preserves_manual_commands():
    desk = Desk()
    desk.pending = {"auto": (0, 0, 0), "manual": (1, 0, 0)}
    desk.pending_origins = {"auto": "automation", "manual": "manual"}
    controller = SceneAutomation(desk)
    asyncio.run(controller.tick(cue(config(enabled=False))))
    assert desk.pending == {"manual": (1, 0, 0)}
    assert desk.pending_origins == {"manual": "manual"}


def test_room_only_and_stream_only_have_independent_scope():
    room = config(livestream_enabled=False)
    assert set(scene_commands(room, room.scenes[0])) == {
        "/ch/01/mix/lr",
        "/ch/01/mix/fader",
        "/ch/01/mix/on",
    }
    stream = config(room_enabled=False)
    assert set(scene_commands(stream, stream.scenes[0])) == {
        "/ch/01/mix/on",
        "/ch/01/mix/05/level",
        "/ch/01/mix/06/level",
    }


def test_follow_requires_live_service_but_manual_hold_can_be_used_in_rehearsal():
    async def scenario():
        desk = Desk()
        controller = SceneAutomation(desk)
        await controller.tick(cue(config(), service=None))
        await controller.tick(cue(config(), automation=False))
        assert not desk.writes
        cfg = config(follow_service=False, manual_scene_id="worship")
        await controller.tick(cue(cfg, "pastor", service=None, automation=False))
        assert desk.values["/ch/01/mix/lr"] == 1

    asyncio.run(scenario())


def test_suggestions_keep_ambience_out_of_house_and_preserve_unmapped_inputs():
    scenes = {
        scene.id: scene for scene in suggested_scenes({"/ch/01": "ambience", "/rtn/aux": "media"})
    }
    assert scenes["worship"].channels["/rtn/aux"].room.enabled
    assert scenes["worship"].channels["/rtn/aux"].livestream.enabled
    assert not scenes["pre_service"].channels["/rtn/aux"].room.enabled
    assert all(not scene.channels["/ch/01"].room.enabled for scene in scenes.values())
    assert all("/ch/02" not in scene.channels for scene in scenes.values())
    assert fader_wire(0) == 0.75
    assert fader_wire(-90) == 0


def test_service_scene_waits_for_startup_mutes():
    async def scenario():
        desk = Desk()
        desk.startup_muting = True
        worker = SceneAutomation(desk)
        await worker.tick(cue(config()))
        assert not desk.writes
        assert worker.status["detail"] == "Waiting for startup mute confirmation"
        desk.startup_muting = False
        await worker.tick(cue(config()))
        assert desk.writes

    asyncio.run(scenario())


def test_scene_opens_needed_inputs_after_levels_and_closes_unused_inputs():
    cfg = config()
    scene = cfg.scenes[0]
    commands = scene_commands(cfg, scene)
    assert commands["/ch/01/mix/on"] == 1
    assert list(commands)[-1] == "/ch/01/mix/on"
    assert scene_commands(cfg, cfg.scenes[1])["/ch/01/mix/on"] == 0
    scene = MixerScene(id="pre_service", label="Pre-service", channels=scene.channels)
    scene.channels["/ch/01"].room.enabled = False
    assert scene_commands(cfg, scene)["/ch/01/mix/on"] == 1, "Stream-only input must remain open"
    cfg.livestream_enabled = False
    assert scene_commands(cfg, scene)["/ch/01/mix/on"] == 0


def test_startup_hold_requires_operator_release_before_scene_can_open_audio():
    async def scenario():
        desk = Desk()
        desk.startup_scene_hold = True
        desk.values["/ch/01/mix/on"] = 0
        worker = SceneAutomation(desk)
        await worker.tick(cue(config()))
        assert not desk.writes
        assert "Startup muted" in worker.status["detail"]
        desk.startup_scene_hold = False
        await worker.tick(cue(config()))
        assert desk.values["/ch/01/mix/on"] == 1
        assert desk.writes[-1] == ("/ch/01/mix/on", 1)
        desk.values["/ch/01/mix/on"] = 0
        count = len(desk.writes)
        await worker.tick(cue(config()))
        assert len(desk.writes) == count
        assert worker.status["state"] == "adjusted"

    asyncio.run(scenario())


def test_service_leader_role_has_an_independent_scene_and_preserves_existing_defaults():
    scenes = {
        scene.id: scene
        for scene in suggested_scenes(
            {"/ch/07": "pastor", "/ch/08": "leader", "/ch/03": "congregation", "/ch/01": "worship"}
        )
    }
    assert scenes["service_leader"].channels["/ch/08"].room.enabled
    assert scenes["service_leader"].channels["/ch/08"].livestream.enabled
    assert not scenes["service_leader"].channels["/ch/07"].room.enabled
    assert not scenes["pastor"].channels["/ch/08"].room.enabled
    assert not scenes["congregation"].channels["/ch/07"].room.enabled
    assert scenes["congregation"].channels["/ch/03"].room.enabled
    assert scenes["worship"].channels["/ch/01"].room.enabled
    assert "service_leader" not in {scene.id for scene in suggested_scenes({"/ch/07": "pastor"})}
    assert AutomationConfiguration(roles={"/ch/08": "leader"}).roles["/ch/08"] == "leader"


@pytest.mark.parametrize("output", ["room", "livestream"])
def test_single_output_scene_mutes_channels_left_open_by_previous_scene(output):
    async def scenario():
        desk = Desk()
        cfg = config(room_enabled=output == "room", livestream_enabled=output == "livestream")
        worker = SceneAutomation(desk)
        await worker.tick(cue(cfg, "pastor"))
        assert desk.values["/ch/01/mix/on"] == 1
        await worker.tick(cue(cfg, "worship"))
        assert desk.values["/ch/01/mix/on"] == 0
        await worker.tick(cue(cfg, "pastor"))
        assert desk.values["/ch/01/mix/on"] == 1
        assert desk.writes[-1] == ("/ch/01/mix/on", 1)

    asyncio.run(scenario())


def test_temporary_source_scene_works_without_service_then_section_selection_takes_over():
    async def scenario():
        desk = Desk()
        worker = SceneAutomation(desk)
        cfg = config(manual_scene_id="worship", follow_service=True)
        await worker.tick(cue(cfg, "pastor", service=None))
        assert desk.values["/ch/01/mix/on"] == 0
        cfg.manual_scene_id = None
        await worker.tick(cue(cfg, "pastor", service="preview:service-1"))
        assert desk.values["/ch/01/mix/on"] == 1
        assert worker.status["scene_id"] == "pastor"

    asyncio.run(scenario())


def test_preservice_band_opens_in_room_with_stream_sends_off():
    roles = {"/ch/01": "worship", "/ch/02": "worship", "/ch/07": "pastor", "/rtn/aux": "media"}
    scene = next(scene for scene in suggested_scenes(roles) if scene.id == "pre_service")
    cfg = AutomationConfiguration(enabled=True)
    commands = scene_commands(cfg, scene)
    for strip in ("/ch/01", "/ch/02"):
        assert commands[f"{strip}/mix/on"] == 1
        assert commands[f"{strip}/mix/lr"] == 1
        assert commands[f"{strip}/mix/05/level"] == 0
        assert commands[f"{strip}/mix/06/level"] == 0
    assert commands["/ch/07/mix/on"] == 0
    assert commands["/rtn/aux/mix/lr"] == 0
    assert commands["/rtn/aux/mix/05/level"] > 0


@pytest.mark.parametrize("bus", [1, 3, 5])
@pytest.mark.parametrize("enabled", [False, True])
def test_normal_scene_keeps_both_routes_and_matching_levels_when_muted(bus, enabled):
    scene = MixerScene(id="custom", label="Custom", channels={
        "/ch/07": SceneChannel(room=SceneLevel(enabled=enabled, level_db=-9),
                               livestream=SceneLevel(enabled=not enabled, level_db=-30)),
    })
    commands = scene_commands(AutomationConfiguration(livestream_bus=bus), scene)
    assert commands["/ch/07/mix/on"] == int(enabled)
    assert commands["/ch/07/mix/lr"] == 1
    assert commands["/ch/07/mix/fader"] == fader_wire(-9)
    for send in (bus, bus + 1):
        assert commands[f"/ch/07/mix/{send:02}/level"] == fader_wire(-9)
    assert all(path.startswith("/ch/07/") for path in commands)
    if not enabled:
        assert next(iter(commands)) == "/ch/07/mix/on", "Mute before restoring routes"
    else:
        assert list(commands)[-1] == "/ch/07/mix/on", "Open only after setting levels"


def test_old_presets_link_without_changing_saved_json_and_stream_only_presets_work():
    import json
    from types import SimpleNamespace

    from app.modules.mixer.automation import configuration
    raw = json.dumps({"scenes": [{"id": "pastor", "label": "Pastor", "channels": {
        "/ch/07": {"room": {"enabled": False, "level_db": -9},
                   "livestream": {"enabled": True, "level_db": -20}},
    }}]})
    stored = SimpleNamespace(automation_json=raw)
    cfg = configuration(stored)
    channel = cfg.scenes[0].channels["/ch/07"]
    assert channel.room == channel.livestream == SceneLevel(enabled=False, level_db=-9)
    assert stored.automation_json == raw
    scene = MixerScene(id="custom", label="Custom", channels={
        "/ch/07": SceneChannel(livestream=SceneLevel(enabled=True, level_db=-12)),
    })
    assert scene.channels["/ch/07"].room == SceneLevel(enabled=True, level_db=-12)


def test_pastor_can_be_unmuted_in_congregation_then_sermon_preserves_live_level():
    async def scenario():
        desk = Desk()
        scenes = [MixerScene(id=key, label=key, channels={
            "/ch/01": SceneChannel(room=SceneLevel(enabled=key == "pastor", level_db=-9)),
        }) for key in ("congregation", "pastor")]
        cfg = config(scenes=scenes)
        worker = SceneAutomation(desk)
        await worker.tick(cue(cfg, "congregation"))
        assert desk.values["/ch/01/mix/on"] == 0
        # The operator's unmute is sufficient: routes and audible levels exist.
        desk.values["/ch/01/mix/on"] = 1
        count = len(desk.writes)
        await worker.tick(cue(cfg, "congregation"))
        assert len(desk.writes) == count
        assert worker.status["state"] == "adjusted"
        assert desk.values["/ch/01/mix/lr"] == 1
        assert desk.values["/ch/01/mix/fader"] == 0.5
        assert desk.values["/ch/01/mix/05/level"] == 0.5
        await worker.tick(cue(cfg, "pastor"))
        assert desk.values["/ch/01/mix/on"] == 1
        assert desk.values["/ch/01/mix/fader"] == 0.5
    asyncio.run(scenario())


def test_preservice_to_service_restores_room_only_band_stream_routes():
    async def scenario():
        desk = Desk()
        cfg = config(scenes=suggested_scenes({"/ch/01": "worship"}))
        worker = SceneAutomation(desk)
        await worker.tick(cue(cfg, "pre_service"))
        assert desk.values["/ch/01/mix/on"] == 1
        assert desk.values["/ch/01/mix/05/level"] == 0
        await worker.tick(cue(cfg, "pastor"))
        assert desk.values["/ch/01/mix/on"] == 0
        assert desk.values["/ch/01/mix/lr"] == 1
        assert desk.values["/ch/01/mix/05/level"] > 0
        desk.values["/ch/01/mix/on"] = 1
        count = len(desk.writes)
        await worker.tick(cue(cfg, "pastor"))
        assert len(desk.writes) == count
        await worker.tick(cue(cfg, "pre_service"))
        assert desk.values["/ch/01/mix/05/level"] == 0
    asyncio.run(scenario())


def test_turning_auto_off_and_on_does_not_recall_the_current_preset():
    async def scenario():
        desk = Desk()
        worker = SceneAutomation(desk)
        cfg = config()
        await worker.tick(cue(cfg))
        desk.values["/ch/01/mix/fader"] = 0.25
        desk.values["/ch/01/mix/05/level"] = 0.35
        count = len(desk.writes)
        cfg.follow_service = False
        cfg.manual_scene_id = "pastor"
        await worker.tick(cue(cfg))
        assert len(desk.writes) == count
        cfg.follow_service = True
        cfg.manual_scene_id = None
        await worker.tick(cue(cfg))
        assert len(desk.writes) == count
        assert desk.values["/ch/01/mix/fader"] == 0.25
    asyncio.run(scenario())
