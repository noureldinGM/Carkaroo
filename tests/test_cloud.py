"""Tests for HiveMQ Cloud layout/bridge sync, cloud_check auth, and viewer config."""

from __future__ import annotations

import copy
import json
import socket
import time
import urllib.request
from types import SimpleNamespace

import pytest

from agv_brain import factories
from agv_brain import protocol as P
from agv_brain import tracks
from agv_brain.app import App
from agv_brain.broker import BRAIN, Broker, acl_text, build_config, find_tool, save_keys
from agv_brain.bus import MemoryBus, topic_matches
from agv_brain.dashboard import DashboardServer
from agv_brain.simulator import load_context
from scripts import cloud_check


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_protocol_prefix_updates_layout_and_bridge():
    assert P.AI_LAYOUT == "factory/ai/layout"
    assert P.AI_BRIDGE == "factory/ai/bridge"
    try:
        P.set_prefix("custom")
        assert P.AI_LAYOUT == "custom/ai/layout"
        assert P.AI_BRIDGE == "custom/ai/bridge"
    finally:
        P.set_prefix("factory")


def test_app_publishes_retained_layout_and_bridge_across_lifecycle(tmp_path, monkeypatch):
    monkeypatch.setattr(factories, "FACTORIES_DIR", tmp_path / "factories")
    monkeypatch.setattr(tracks, "TRACKS_DIR", tmp_path / "tracks")

    bus = MemoryBus()
    layouts: list[dict] = []
    bridges: list = []
    bus.subscribe(P.AI_LAYOUT, lambda t, p: layouts.append(p))
    bus.subscribe(P.AI_BRIDGE, lambda t, p: bridges.append(p))

    fake_broker = SimpleNamespace(
        keys={BRAIN: "k0", "AGV-1": "k1", "S1": "k2"},
        port=1883,
        bridged=True,
        stop=lambda: None,
    )
    app = App(bus, fake_broker, port=free_port(), state_file=None, log=False)
    bus.flush()

    # 1. Initial retained layout on App startup
    assert layouts
    assert layouts[-1]["running"] is False
    assert layouts[-1]["factory"] is None
    assert {n["id"] for n in layouts[-1]["layout"]["nodes"]} >= {"HOME", "S1", "W-A"}

    # Check retained delivery to a brand-new late subscriber (like a Vercel browser connecting later)
    late: list[dict] = []
    bus.subscribe(P.AI_LAYOUT, lambda t, p: late.append(p))
    bus.flush()
    assert len(late) == 1 and late[0]["layout_version"] == layouts[-1]["layout_version"]

    # 2. Login publishes factory metadata & layout
    v0 = layouts[-1]["layout_version"]
    app.login("Cloud Factory")
    bus.flush()
    assert layouts[-1]["factory"] == {"id": "cloud-factory", "name": "Cloud Factory"}
    assert layouts[-1]["running"] is False
    assert layouts[-1]["layout_version"] > v0

    # 3. Starting session publishes running=True
    app.run("sim")
    bus.flush()
    assert layouts[-1]["running"] is True
    assert layouts[-1]["mode"]["id"] == "sim"

    # 4. Saving factory settings updates station name in published layout
    editable = factories.editable("cloud-factory")
    editable["stations"][0]["name"] = "Laser Cell"
    app.save_factory_settings({"materials": editable["materials"], "stations": editable["stations"]})
    bus.flush()
    assert layouts[-1]["layout"]["stations"]["S1"]["name"] == "Laser Cell"
    assert layouts[-1]["running"] is True

    # 5. Saving & switching track publishes updated layout
    raw_track = copy.deepcopy(tracks.load_raw("sample"))
    tid = app.save_track("Mirror Track", raw_track)
    app.configure(track=tid)
    bus.flush()
    assert app.track == "mirror-track"
    assert layouts[-1]["running"] is True

    # 6. Stopping session publishes running=False
    app.stop_session()
    bus.flush()
    assert layouts[-1]["running"] is False

    # 7. Bridge live status updates setup(True)["broker"]["bridged"]
    assert app.setup(True)["broker"]["bridged"] is True
    bus.publish(P.AI_BRIDGE, 0, retain=True)
    bus.flush()
    assert app.setup(True)["broker"]["bridged"] is False
    bus.publish(P.AI_BRIDGE, 1, retain=True)
    bus.flush()
    assert app.setup(True)["broker"]["bridged"] is True

    # 8. Logout resets factory to None and publishes layout
    app.logout()
    bus.flush()
    assert layouts[-1]["factory"] is None
    assert layouts[-1]["running"] is False

    # 9. App.stop() publishes clean stopped layout and bridge=0 before closing bus
    bridges.clear()
    app.stop()
    assert layouts[-1]["running"] is False
    assert bridges and bridges[-1] == 0


def test_broker_config_enables_bridge_notifications_and_allows_ping(tmp_path, monkeypatch):
    monkeypatch.setenv("HIVEMQ_USERNAME", "laptop-bridge")
    monkeypatch.setenv("HIVEMQ_PASSWORD", "bridge-secret")
    conf, bridged = build_config(
        1883,
        {"host": "wss://demo.s1.eu.hivemq.cloud:8884/mqtt", "port": 8883},
        tmp_path,
    )
    assert bridged is True
    assert "address demo.s1.eu.hivemq.cloud:8883" in conf
    assert "notifications true" in conf
    assert "notifications_local_only false" in conf
    assert "notification_topic factory/ai/bridge" in conf
    assert "topic factory/# out 1" in conf
    assert topic_matches("factory/#", cloud_check.TOPIC)

    acl = acl_text(["AGV-1"], ["S1"])
    assert f"user {BRAIN}\ntopic readwrite factory/#" in acl


def test_cloud_check_loads_brain_credentials(tmp_path):
    missing = tmp_path / "missing.yaml"
    assert cloud_check.local_credentials(missing) == (None, None)

    keys_file = tmp_path / "devices.local.yaml"
    save_keys({BRAIN: "secret-brain-key", "AGV-1": "car-key"}, keys_file)
    assert cloud_check.local_credentials(keys_file) == (BRAIN, "secret-brain-key")

    captured = {}

    def fake_bus(host, port, client_id="", username=None, password=None, **kw):
        captured.update(host=host, port=port, client_id=client_id, username=username, password=password)
        return "ok-bus"

    res = cloud_check.connect_local_bus({"local": {"host": "localhost", "port": 1883}}, keys_file, bus_cls=fake_bus)
    assert res == "ok-bus"
    assert captured == {
        "host": "localhost",
        "port": 1883,
        "client_id": "capstone-cloud-check-pub",
        "username": BRAIN,
        "password": "secret-brain-key",
    }


@pytest.mark.skipif(not find_tool("mosquitto"), reason="Mosquitto is not installed")
def test_cloud_check_authenticates_with_real_secure_mosquitto(tmp_path):
    port = free_port()
    keys_file = tmp_path / "devices.local.yaml"
    broker = Broker(port, {}, ["AGV-1"], ["S1"], keys_file=keys_file, folder=tmp_path)
    assert broker.start(), broker.error
    try:
        cfg = {"local": {"host": "localhost", "port": port}}
        pub = cloud_check.connect_local_bus(cfg, keys_file=keys_file, client_id="capstone-cloud-check-pub")
        sub = cloud_check.connect_local_bus(cfg, keys_file=keys_file, client_id="capstone-cloud-check-sub")
        got = []
        sub.subscribe(cloud_check.TOPIC, lambda t, p: got.append(p))
        time.sleep(0.3)
        pub.publish(cloud_check.TOPIC, {"i": 0, "t": 123.4}, qos=1)
        time.sleep(0.5)
        pub.close()
        sub.close()
        assert got == [{"i": 0, "t": 123.4}]
    finally:
        broker.stop()


def test_dashboard_serves_vendor_bundles_and_safe_cloud_config(monkeypatch):
    monkeypatch.setenv("HIVEMQ_USERNAME", "bridge-write-user")
    monkeypatch.setenv("HIVEMQ_PASSWORD", "bridge-write-secret")
    monkeypatch.setenv("SUPABASE_BRIDGE_KEY", "secret-supabase-bridge-key")
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "")
    monkeypatch.delenv("HIVEMQ_VIEWER_USERNAME", raising=False)
    monkeypatch.delenv("HIVEMQ_VIEWER_PASSWORD", raising=False)

    bus = MemoryBus()
    port = free_port()
    dash = DashboardServer(bus, load_context(), port=port)
    base = f"http://127.0.0.1:{port}"
    try:
        # Local mqtt.min.js & supabase.min.js bundles are served from /static/vendor/
        for name, token in [("mqtt.min.js", b"mqtt"), ("supabase.min.js", b"supabase")]:
            resp = urllib.request.urlopen(f"{base}/static/vendor/{name}")
            assert resp.status == 200 and token in resp.read(4096)

        # CSP allows self + Supabase + HiveMQ WSS without unsafe-eval
        html_resp = urllib.request.urlopen(base)
        csp_hdr = html_resp.headers["Content-Security-Policy"]
        assert "wss://*.supabase.co" in csp_hdr and "wss://*.hivemq.cloud:8884" in csp_hdr
        assert "'unsafe-eval'" not in csp_hdr

        # Bridge write credentials are NEVER exposed through /api/cloud-config
        cfg_resp = urllib.request.urlopen(f"{base}/api/cloud-config")
        assert cfg_resp.headers["Cache-Control"] == "no-store"
        unconfigured = json.loads(cfg_resp.read())
        assert unconfigured["cloud_only"] is False
        assert unconfigured["configured"] is False
        assert "secret-supabase-bridge-key" not in json.dumps(unconfigured)

        # Supabase publishable config is returned cleanly when configured
        monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co/")
        monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_demo")
        sb_cfg = json.loads(urllib.request.urlopen(f"{base}/api/cloud-config").read())
        assert sb_cfg == {
            "cloud_only": False,
            "configured": True,
            "provider": "supabase",
            "supabase_url": "https://example.supabase.co",
            "supabase_key": "sb_publishable_demo",
        }

        # Read-only MQTT viewer credentials ARE returned when explicitly set
        monkeypatch.setenv("HIVEMQ_HOST", "wss://demo.s1.eu.hivemq.cloud:8884/mqtt")
        monkeypatch.setenv("HIVEMQ_VIEWER_USERNAME", "vercel-viewer")
        monkeypatch.setenv("HIVEMQ_VIEWER_PASSWORD", "viewer-readonly")
        configured = json.loads(urllib.request.urlopen(f"{base}/api/cloud-config").read())
        assert configured == {
            "cloud_only": False,
            "configured": True,
            "provider": "mqtt",
            "host": "demo.s1.eu.hivemq.cloud",
            "ws_port": 8884,
            "username": "vercel-viewer",
            "password": "viewer-readonly",
        }
    finally:
        dash.stop()
        bus.close()


def test_supabase_bridge_mirrors_layout_state_pings_and_stop():
    from agv_brain.supabase_bridge import PING_TOPIC, SupabaseBridge

    bus = MemoryBus()
    sent: list[dict] = []
    bridge_events: list = []
    bus.subscribe(P.AI_BRIDGE, lambda t, p: bridge_events.append(p))

    def fake_send(patch: dict, timeout: float = 4.0) -> bool:
        sent.append(copy.deepcopy(patch))
        return True

    sb = SupabaseBridge(bus, "https://example.supabase.co", "test-key", send_fn=fake_send)
    bus.publish(P.AI_LAYOUT, {"layout": {"nodes": [], "edges": []}, "layout_version": 2, "running": True,
                              "factory": {"id": "f1", "name": "F1"}, "mode": {"id": "real", "name": "Real"}}, retain=True)
    bus.publish(P.AI_STATE, {"ts": 5.0, "car": {"online": True}}, retain=True)
    bus.publish(PING_TOPIC, {"i": 1, "t": 100.0})
    deadline = time.monotonic() + 3.0
    while not any("ping" in p for p in sent) and time.monotonic() < deadline:
        time.sleep(0.05)
    assert sb.connected is True
    assert any(p.get("ping") == {"i": 1, "t": 100.0} for p in sent)
    assert any("layout" in p for p in sent)
    sb.stop()
    assert sent[-1]["bridge_online"] is False and sent[-1]["running"] is False
    bus.close()
