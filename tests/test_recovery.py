"""Tests for live car IR stop recovery, mid-edge routing, and dashboard recovery API."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request

import pytest

from agv_brain import protocol as P
from agv_brain.bus import Clock, MemoryBus
from agv_brain.controller import Controller
from agv_brain.dashboard.server import DashboardServer
from agv_brain.dispatcher import Dispatcher
from agv_brain.factory_map import FactoryMap
from agv_brain.factory_sim import FactorySim
from agv_brain.simulator import load_context


def _wait(cond, timeout_s: float = 6.0) -> bool:
    end = time.monotonic() + timeout_s
    while time.monotonic() < end:
        if cond():
            return True
        time.sleep(0.03)
    return False


def _post(url: str, body: dict) -> tuple[int, dict]:
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read().decode("utf-8"))


def test_route_from_edge_straight_and_uturn():
    fmap = FactoryMap.from_yaml()

    # On J1-J2 facing E toward S1: continuing STRAIGHT to J2 is faster
    r_fwd = fmap.route_from_edge("J1", "J2", "E", "S1")
    assert r_fwd.path[0] == "J1"
    assert r_fwd.path[1] == "J2"
    assert r_fwd.path[-1] == "S1"
    assert r_fwd.commands[0] == "STRAIGHT"
    assert r_fwd.commands[-1] == "STOP"

    # On J1-J2 facing W toward S1 (facing away): UTURN back to J2 is valid or straight to J1 then loop
    # On dead-end spur J1-W-A facing N toward HOME: UTURN back to J1 is the only way off the spur!
    r_rev = fmap.route_from_edge("J1", "W-A", "N", "HOME")
    assert r_rev.path[0] == "W-A"
    assert r_rev.path[1] == "J1"
    assert r_rev.path[-1] == "HOME"
    assert r_rev.commands[0] == "UTURN"
    assert r_rev.commands[-1] == "STOP"

    # Invalid heading perpendicular to horizontal edge J1-J2
    with pytest.raises(ValueError):
        fmap.route_from_edge("J1", "J2", "N", "S1")

    # Non-existent edge
    with pytest.raises(ValueError):
        fmap.route_from_edge("HOME", "S1", "E", "S1")


def test_controller_mid_lap_ir_error_recovery_and_completion():
    sim = FactorySim(policy="carkaroo", speed=40.0, log=False)
    try:
        c = sim.controller
        car = sim.car
        assert _wait(lambda: c.car_mode == "IDLE" and c.car_ir is not None)

        # Trigger a manual delivery so Roo starts driving
        sim.bus.publish(P.AI_REQUEST, {"material": "B", "station": "S3"}, qos=1)
        assert _wait(lambda: c.active is not None and car.mode == "DRIVING")

        # Simulate an IR line-lost error mid-lap
        sim.bus.publish(P.SIM_CONTROL, {"cmd": "force_ir_error", "reason": "line lost > timeout while driving"})
        assert _wait(lambda: c.recovery is not None and c.car_mode == "ERROR")

        snap = c.snapshot()
        assert snap["car"]["needs_recovery"] is True
        assert snap["car"]["ir"] == [0, 0, 0]
        rec = snap["car"]["recovery"]
        assert "line lost" in rec["reason"]
        assert rec["legacy_firmware"] is False

        # Recover using the suggested position/heading (mid-edge or node) and IR state
        res = c.recover_car(
            location=rec["suggested_location"],
            heading=rec["suggested_heading"],
            ir_state="on_line",
            black_level=1,
            action="continue",
        )
        assert res["mode"] == "continue"
        assert res["native"] is True
        assert c.recovery is None

        # Roo should seamlessly finish the delivery
        assert _wait(lambda: c.stats["deliveries"] >= 1, timeout_s=10.0)
    finally:
        sim.stop()


def test_controller_node_mismatch_and_abort_recovery():
    ctx = load_context()
    bus = MemoryBus()
    clock = Clock(scale=1.0)
    ctrl = Controller(bus, Dispatcher(ctx, policy="carkaroo"), clock, log=False)
    sent_cmds: list[dict] = []
    bus.subscribe(P.car_cmd("AGV-1"), lambda _t, m: sent_cmds.append(m))
    try:
        # Bring car online with native IR status
        bus.publish(P.car_status("AGV-1"), {
            "state": "IDLE", "battery": 90.0, "ir": [1, 1, 1], "black_level": 1
        })
        bus.publish(P.AI_REQUEST, {"material": "A", "station": "S1"}, qos=1)
        assert _wait(lambda: ctrl.active is not None)
        tid = ctrl.active.task_id

        # Simulate an impossible node_index event (extra false [B B B] markers)
        bus.publish(P.car_event("AGV-1"), {"type": "node", "task_id": tid, "leg": 0, "node_index": 99})
        assert _wait(lambda: ctrl.recovery is not None and ctrl.recovery["source"] == "mismatch")
        assert any(m.get("type") == "stop" for m in sent_cmds)
        assert ctrl.active is not None  # active lap preserved for operator recovery

        # Abort lap and park idle at J2 facing E with inverted polarity
        res = ctrl.recover_car(
            location={"kind": "node", "node": "J2"},
            heading="E",
            ir_state="on_node",
            black_level=0,
            action="abort",
        )
        assert res["mode"] == "idle"
        assert ctrl.active is None
        assert ctrl.recovery is None
        assert ctrl.state.car.node == "J2"
        assert ctrl.state.car.heading == "E"
        assert _wait(lambda: any(m.get("type") == "recover" for m in sent_cmds))
        recover_cmds = [m for m in sent_cmds if m.get("type") == "recover"]
        assert recover_cmds and recover_cmds[-1]["mode"] == "idle"
        assert recover_cmds[-1]["black_level"] == 0
    finally:
        ctrl.stop()


def test_controller_legacy_firmware_fallback_on_leg_1():
    """Verify recovery still works if BW20-12F hasn't been reflashed with live IR yet."""
    ctx = load_context()
    bus = MemoryBus()
    clock = Clock(scale=1.0)
    ctrl = Controller(bus, Dispatcher(ctx, policy="carkaroo"), clock, log=False)
    sent_cmds: list[dict] = []
    bus.subscribe(P.car_cmd("AGV-1"), lambda _t, m: sent_cmds.append(m))
    try:
        # Legacy status packet WITHOUT "ir" field
        bus.publish(P.car_status("AGV-1"), {"state": "IDLE", "battery": 95.0})
        bus.publish(P.AI_REQUEST, {"material": "A", "station": "S1"}, qos=1)
        assert _wait(lambda: ctrl.active is not None)
        tid = ctrl.active.task_id

        # Complete Leg 0 (LIFT at W-A) so we are now on Leg 1
        bus.publish(P.car_event("AGV-1"), {
            "type": "done", "task_id": tid, "leg": 0, "node": "W-A", "action": "LIFT", "material": "A"
        })
        assert _wait(lambda: ctrl.active is not None and ctrl.active.leg == 1)

        # Trigger IR error during Leg 1
        bus.publish(P.car_event("AGV-1"), {"type": "error", "task_id": tid, "reason": "line lost"})
        assert _wait(lambda: ctrl.recovery is not None and ctrl.recovery["legacy_firmware"] is True)

        sent_cmds.clear()
        res = ctrl.recover_car(
            location={"kind": "node", "node": "J2"},
            heading="E",
            ir_state="on_node",
            action="continue",
        )
        assert res["native"] is False
        assert ctrl.active.leg == 0  # aligned to 1-leg task leg index for legacy firmware
        assert _wait(lambda: len(sent_cmds) >= 2)
        types = [m["type"] for m in sent_cmds]
        assert types == ["stop", "task"]
        task_cmd = sent_cmds[-1]
        assert len(task_cmd["legs"]) == 1
        assert task_cmd["legs"][0]["action"] == "LOWER"
        assert task_cmd["legs"][0]["to"] == "S1"

        # Legacy car finishes 1-leg task and emits done with leg=0, action=LOWER
        bus.publish(P.car_event("AGV-1"), {
            "type": "done", "task_id": task_cmd["task_id"], "leg": 0, "node": "S1", "action": "LOWER", "material": "A"
        })
        assert _wait(lambda: ctrl.stats["deliveries"] == 1 and ctrl.active is None)
    finally:
        ctrl.stop()


def test_dashboard_recovery_http_api():
    ctx = load_context()
    bus = MemoryBus()
    clock = Clock(scale=1.0)
    ctrl = Controller(bus, Dispatcher(ctx, policy="carkaroo"), clock, log=False)
    dash = DashboardServer(bus, ctx, host="127.0.0.1", port=0, controller=ctrl)
    port = dash.httpd.server_address[1]
    base = f"http://127.0.0.1:{port}"
    try:
        bus.publish(P.car_status("AGV-1"), {
            "state": "IDLE", "battery": 88.0, "ir": [0, 1, 0], "black_level": 1
        })
        assert _wait(lambda: ctrl.car_mode == "IDLE")

        # Manual pause opens recovery
        code, data = _post(f"{base}/api/car/pause", {"reason": "Testing pause"})
        assert code == 200 and data["ok"] is True
        assert data["recovery"]["source"] == "manual"
        assert ctrl.recovery is not None

        # Invalid node rejected with 400
        code, err = _post(f"{base}/api/car/recover", {
            "location": {"kind": "node", "node": "NO_SUCH_NODE"},
            "heading": "E",
            "ir_state": "on_node",
            "action": "abort",
        })
        assert code == 400 and "error" in err

        # Invalid heading on edge rejected with 400
        code, err = _post(f"{base}/api/car/recover", {
            "location": {"kind": "edge", "from": "J1", "to": "J2"},
            "heading": "N",
            "ir_state": "on_line",
            "action": "abort",
        })
        assert code == 400 and "error" in err

        # Valid recovery succeeds with 200
        code, ok = _post(f"{base}/api/car/recover", {
            "location": {"kind": "node", "node": "J3"},
            "heading": "S",
            "ir_state": "on_node",
            "black_level": 1,
            "action": "abort",
        })
        assert code == 200 and ok["ok"] is True
        assert ctrl.recovery is None
        assert ctrl.state.car.node == "J3"
        assert ctrl.state.car.heading == "S"
    finally:
        dash.stop()
        ctrl.stop()


def test_controller_idle_desync_and_stall_auto_recovery():
    """Detect both IDLE-without-task desync (e.g. reset/missed task) and DRIVING stall."""
    ctx = load_context()
    bus = MemoryBus()
    clock = Clock(scale=1.0)
    ctrl = Controller(bus, Dispatcher(ctx, policy="carkaroo"), clock, log=False)
    sent_cmds: list[dict] = []
    bus.subscribe(P.car_cmd("AGV-1"), lambda _t, m: sent_cmds.append(m))
    try:
        bus.publish(P.car_status("AGV-1"), {
            "state": "IDLE", "battery": 90.0, "task_id": None, "ir": [0, 1, 0], "black_level": 1
        })
        bus.publish(P.AI_REQUEST, {"material": "A", "station": "S1"}, qos=1)
        assert _wait(lambda: ctrl.active is not None)

        # Simulate elapsed wall time > 2.5 s while car keeps publishing IDLE with task_id=None
        ctrl._active_cmd_wall -= 5.0
        for _ in range(3):
            bus.publish(P.car_status("AGV-1"), {
                "state": "IDLE", "battery": 90.0, "task_id": None, "ir": [0, 1, 0], "black_level": 1
            })
            time.sleep(0.05)
        assert _wait(lambda: ctrl.recovery is not None and ctrl.recovery["source"] == "desync")

        # Recover back into DRIVING, then simulate stall on edge (no node reached for > stall_limit)
        ctrl.recover_car({"kind": "node", "node": "HOME"}, "E", ir_state="on_node", action="continue")
        assert ctrl.recovery is None
        bus.publish(P.car_status("AGV-1"), {
            "state": "DRIVING", "battery": 90.0, "task_id": ctrl.active.task_id, "ir": [0, 1, 0], "black_level": 1
        })
        ctrl.active.node_time = clock.now() - 40.0
        sent_cmds.clear()
        ctrl.tick()
        assert ctrl.recovery is not None and ctrl.recovery["source"] == "stall"
        assert _wait(lambda: any(m.get("type") == "stop" for m in sent_cmds))
    finally:
        ctrl.stop()
