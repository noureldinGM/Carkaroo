"""Tests for the 100% live Capstone Test Plan & Evaluation suite (Tests 2, 4, 6 & Rubric #8, and Test 7)."""

from __future__ import annotations

import json
import socket
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from agv_brain import evaluation as E
from agv_brain import protocol as P
from agv_brain.bus import Clock, MemoryBus
from agv_brain.controller import Controller
from agv_brain.dashboard import DashboardServer
from agv_brain.dispatcher import Dispatcher
from agv_brain.risk_dataset import RISK_FEATURES
from agv_brain.simulator import load_context

ROOT = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_no_static_model_database_bundle_exists():
    """Ensure the static JSON tree database and its exporter are completely removed."""
    assert not (ROOT / "agv_brain" / "dashboard" / "static" / "eval-models.json").exists()
    assert not (ROOT / "scripts" / "export_eval_bundle.py").exists()


def test_test2_pure_ai_stopwatch_and_live_mqtt_logging():
    ctx = load_context()
    bus = MemoryBus()
    clock = Clock(1.0)
    disp = Dispatcher(ctx, policy="ml", ranker=E.get_models()[0])
    ctrl = Controller(bus, disp, clock, period_s=10.0)
    try:
        # Boot / idle tick without any MQTT sensor or manual request MUST NOT record fake runs
        ctrl.tick()
        bus.flush()
        assert ctrl.snapshot()["response_log"]["count"] == 0
        assert ctrl.snapshot()["response_log"]["passed"] is None

        # Publishing a real manual MQTT request immediately logs pure AI latency (<= 2.0 s)
        bus.publish(P.car_status("AGV-1"), {"state": "IDLE", "battery": 95.0}, retain=True)
        bus.publish(P.AI_REQUEST, {"material": "C", "station": "S4"}, qos=1)
        bus.flush()

        rlog = ctrl.snapshot()["response_log"]
        assert rlog["count"] == 1
        assert rlog["passed"] is True
        assert 0.0 < rlog["latest_s"] <= 2.0
        assert rlog["runs"][0]["source"] == "live-manual"
        assert "S4" in rlog["runs"][0]["request"]

        # Publishing a low station stock sensor reading over MQTT logs a live-sensor AI decision
        bus.publish(P.station_stock("S1"), {"material": "B", "stock": 1.0})
        bus.flush()
        rlog2 = ctrl.snapshot()["response_log"]
        assert rlog2["count"] == 2
        assert rlog2["runs"][0]["source"] == "live-sensor"
        assert rlog2["passed"] is True

        # Live 20-request AI stress burst runs on the active Controller and meets the 20-run target
        ctrl.response_log.reset()
        burst = E.run_live_response_burst(ctrl, n_runs=20, seed=42)
        assert burst["count"] == 20
        assert burst["met_20_runs"] is True
        assert burst["passed"] is True
        assert 0.0 < burst["avg20_s"] <= 2.0
        assert all(r["source"] == "live-stress" and r["passed"] for r in burst["runs"])
    finally:
        ctrl.stop()
        bus.close()


def test_test4_pure_ml_ranker_vs_fifo_downtime_cost_reduction():
    ctx = load_context()
    res = E.run_all_downtime_levels(ctx, seed=42)
    assert set(res["levels"]) == {"low", "medium", "high"}
    assert res["loss_rates_egp"] == {"S1": 100.0, "S2": 150.0, "S3": 200.0, "S4": 250.0}
    assert res["overall_reduction_pct"] >= 20.0
    assert res["passed"] is True

    for lvl in ("low", "medium", "high"):
        trial = res["levels"][lvl]
        assert trial["fifo"]["policy"] == "fifo"
        assert trial["ai"]["policy"] == "ml"
        assert trial["c_fifo_egp"] > trial["c_ai_egp"]
        # Verify C_i = T_i * R_i per station
        for st in trial["stations"]:
            assert st["fifo_cost_egp"] == pytest.approx(st["fifo_min"] * st["rate_egp_min"], abs=0.2)
            assert st["ai_cost_egp"] == pytest.approx(st["ai_min"] * st["rate_egp_min"], abs=0.2)

    # Custom EGP/min rates mapped by letter or station ID
    custom = E.run_downtime_trial(ctx, "low", loss_rates={"A": 120, "B": 180, "C": 220, "D": 300}, seed=42)
    assert custom["loss_rates_egp"] == {"S1": 120.0, "S2": 180.0, "S3": 220.0, "S4": 300.0}


def test_test6_live_unseen_accuracy_evaluation_ranker_and_risk():
    ctx = load_context()
    meta = E.get_dataset_and_model_metadata()
    assert sum(fg["count"] for fg in meta["risk_classifier"]["feature_groups"]) == len(RISK_FEATURES)

    # 1. Main System Dispatch Brain (PairwiseRanker vs Exact Mathematical Optimizer)
    rk_eval = E.run_live_accuracy_evaluation(ctx, model_kind="ranker", n_samples=40, seed=101)
    assert rk_eval["model_kind"] == "ranker"
    assert rk_eval["primary_accuracy_pct"] >= 80.0
    assert rk_eval["passed"] is True
    cm_rk = rk_eval["confusion_matrix"]
    assert cm_rk["tp"] + cm_rk["tn"] + cm_rk["fp"] + cm_rk["fn"] == cm_rk["total"]
    assert cm_rk["total"] > 0

    # 2. Shortage-Risk Classifier on freshly simulated unseen 1-hr timelines
    rm_eval = E.run_live_accuracy_evaluation(ctx, model_kind="risk", n_samples=6, seed=101)
    assert rm_eval["model_kind"] == "risk"
    assert rm_eval["primary_accuracy_pct"] >= 80.0
    assert rm_eval["passed"] is True
    cm_rm = rm_eval["confusion_matrix"]
    assert cm_rm["tp"] + cm_rm["tn"] + cm_rm["fp"] + cm_rm["fn"] == cm_rm["total"]
    assert cm_rm["total"] > 100


def test_test7_open_factory_single_variable_whatif():
    ctx = load_context()
    base = E.evaluate_what_if(ctx, focus_station="S2")
    assert base["destination_changed"] is False
    assert all(not inp["changed"] for inp in base["inputs"])
    top_before = base["before"]["top_station"]
    assert top_before != "S2"

    # Dropping S2 inventory to 1 unit while holding the other 3 inputs constant switches #1 to S2
    mod_inv = E.evaluate_what_if(ctx, focus_station="S2", variable="inventory", value=1.0)
    changed_keys = [inp["key"] for inp in mod_inv["inputs"] if inp["changed"]]
    assert changed_keys == ["inventory"]
    assert mod_inv["after"]["top_station"] == "S2"
    assert mod_inv["destination_changed"] is True
    s2_before = next(s for s in mod_inv["before"]["stations"] if s["station"] == "S2")
    s2_after = next(s for s in mod_inv["after"]["stations"] if s["station"] == "S2")
    assert s2_after["risk_pct"] > s2_before["risk_pct"]


def test_eval_http_endpoints_and_stopped_guard():
    ctx = load_context()
    bus = MemoryBus()
    clock = Clock(1.0)
    disp = Dispatcher(ctx, policy="ml", ranker=E.get_models()[0])
    ctrl = Controller(bus, disp, clock, period_s=10.0)
    port = _free_port()

    class DummyApp:
        running = False
        track = "sample"
        materials = {}
        session = None
        factory = {"id": "demo", "name": "Demo Factory"}
        layout = None
        layout_version = 1
        sim_parts = {"car": False, "stations": False}
        mode = "practice"
        mode_name = "Practice"

        def factory_info(self):
            return self.factory

    app = DummyApp()
    from agv_brain.dashboard.server import layout_json
    app.layout = layout_json(ctx)

    dash = DashboardServer(bus, ctx, port=port, app=app)
    base = f"http://127.0.0.1:{port}"
    try:
        html = urllib.request.urlopen(base).read()
        assert b'data-page="eval"' in html
        assert b'/static/eval.js' in html
        assert urllib.request.urlopen(f"{base}/static/eval.js").status == 200

        # Static JSON database must 404
        with pytest.raises(urllib.error.HTTPError) as e404:
            urllib.request.urlopen(f"{base}/static/eval-models.json")
        assert e404.value.code == 404

        st = json.loads(urllib.request.urlopen(f"{base}/api/eval/state").read())
        assert st["running"] is False
        assert st["response_log"]["count"] == 0

        def post_json(path: str, payload: dict, headers: dict | None = None):
            req = urllib.request.Request(
                f"{base}{path}",
                data=json.dumps(payload).encode(),
                method="POST",
                headers=headers or {"Content-Type": "application/json"},
            )
            return json.loads(urllib.request.urlopen(req).read())

        # When stopped, Test 2 live triggers must return 409 Conflict
        with pytest.raises(urllib.error.HTTPError) as e_stop1:
            post_json("/api/eval/live-request", {})
        assert e_stop1.value.code == 409

        with pytest.raises(urllib.error.HTTPError) as e_stop2:
            post_json("/api/eval/response-burst", {"runs": 5})
        assert e_stop2.value.code == 409

        # Start session and verify live Test 2 endpoints work
        class DummySession:
            controller = ctrl
        app.running = True
        app.session = DummySession()

        r_live = post_json("/api/eval/live-request", {})
        assert r_live["response_log"]["count"] >= 1

        r_burst = post_json("/api/eval/response-burst", {"runs": 5, "seed": 7})
        assert r_burst["count"] >= 6 and r_burst["passed"] is True

        r_rst = post_json("/api/eval/response-reset", {})
        assert r_rst["count"] == 0

        # Test 4, Test 6, and Test 7 live HTTP endpoints
        d_res = post_json("/api/eval/downtime", {"level": "high", "seed": 42})
        assert d_res["passed"] is True and d_res["reduction_pct"] >= 20.0

        a_res = post_json("/api/eval/accuracy", {"model": "ranker", "samples": 25, "seed": 11})
        assert a_res["passed"] is True and a_res["primary_accuracy_pct"] >= 80.0

        w_res = post_json("/api/eval/whatif", {"station": "S2", "variable": "inventory", "value": 1.0})
        assert w_res["destination_changed"] is True and w_res["after"]["top_station"] == "S2"

        # Cross-origin POST is rejected (CSRF protection)
        with pytest.raises(urllib.error.HTTPError) as exc:
            post_json("/api/eval/downtime", {"level": "low"}, {"Content-Type": "application/json", "Origin": "http://evil.example"})
        assert exc.value.code == 403
    finally:
        dash.stop()
        ctrl.stop()
        bus.close()
