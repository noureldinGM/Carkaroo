"""Tests for Capstone Test Plan & Evaluation (Tests 2, 4, 6 & Rubric #8, Test 7, and static bundle parity)."""

from __future__ import annotations

import json
import socket
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import pytest

from agv_brain import evaluation as E
from agv_brain import protocol as P
from agv_brain.bus import Clock, MemoryBus
from agv_brain.controller import Controller
from agv_brain.dashboard import DashboardServer
from agv_brain.dispatcher import Dispatcher
from agv_brain.risk_dataset import RISK_FEATURES, manual_features
from agv_brain.risk_model import RiskModel
from agv_brain.simulator import load_context

ROOT = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_test2_benchmark_and_live_controller_logging():
    log = E.ResponseTimeLogger()
    summary = E.run_response_benchmark(n_runs=20, seed=42, logger=log, reset_first=True)
    assert summary["count"] == 20
    assert summary["met_20_runs"] is True
    assert summary["passed"] is True
    assert 0.0 < summary["avg_s"] <= 2.0
    assert len(summary["runs"]) == 20
    assert all(r["response_ms"] > 0 and r["passed"] for r in summary["runs"])

    # Live controller request -> decision timestamp capture (excluding car travel time)
    bus = MemoryBus()
    clock = Clock(1.0)
    disp = Dispatcher.from_config("ml")
    ctrl = Controller(bus, disp, clock, period_s=10.0)
    try:
        bus.publish(P.car_status("AGV-1"), {"state": "IDLE", "battery": 95.0}, retain=True)
        bus.publish(P.AI_REQUEST, {"material": "C", "station": "S4"}, qos=1)
        bus.flush()
        ctrl.tick()
        bus.flush()
        snap = ctrl.snapshot()
        rlog = snap["response_log"]
        assert rlog["count"] >= 1
        assert rlog["passed"] is True
        assert rlog["latest_s"] <= 2.0
        assert any("S4" in r["request"] for r in rlog["runs"])
    finally:
        ctrl.stop()
        bus.close()


def test_test4_fifo_vs_ai_downtime_cost_reduction():
    res = E.run_all_downtime_levels(seed=42)
    assert set(res["levels"]) == {"low", "medium", "high"}
    assert res["loss_rates_egp"] == {"S1": 100.0, "S2": 150.0, "S3": 200.0, "S4": 250.0}
    assert res["overall_reduction_pct"] >= 20.0
    assert res["passed"] is True

    for lvl in ("low", "medium", "high"):
        trial = res["levels"][lvl]
        assert trial["c_fifo_egp"] > trial["c_ai_egp"]
        assert trial["reduction_pct"] >= 20.0
        assert trial["passed"] is True
        # Verify C_i = T_i * R_i per station
        for st in trial["stations"]:
            assert st["fifo_cost_egp"] == pytest.approx(st["fifo_min"] * st["rate_egp_min"], abs=0.2)
            assert st["ai_cost_egp"] == pytest.approx(st["ai_min"] * st["rate_egp_min"], abs=0.2)

    # Custom EGP/min rates are respected
    custom = E.run_downtime_trial("low", loss_rates={"A": 120, "B": 180, "C": 220, "D": 300}, seed=42)
    assert custom["loss_rates_egp"] == {"S1": 120.0, "S2": 180.0, "S3": 220.0, "S4": 300.0}


def test_test6_model_evaluation_report_integrity():
    rep = E.get_model_evaluation_report()
    assert rep["passed"] is True
    ds = rep["dataset"]
    assert ds["total_rows"] == 43299
    assert sum(sp["rows"] for sp in ds["splits"]) == 43299
    cm = rep["confusion_matrix"]
    assert cm["tp"] + cm["tn"] + cm["fp"] + cm["fn"] == 5871
    acc_metric = next(m for m in rep["metrics"] if m["key"] == "accuracy")
    assert acc_metric["value_pct"] >= 80.0
    assert acc_metric["passed"] is True
    assert sum(fg["count"] for fg in ds["feature_groups"]) == len(RISK_FEATURES)


def test_test7_single_variable_whatif_sandbox():
    base = E.evaluate_what_if("S3")
    assert base["destination_changed"] is False
    assert base["before"]["top_station"] == "S1"
    assert all(not inp["changed"] for inp in base["inputs"])

    # Lowering S3 inventory flips #1 destination to S3 while holding the other 3 inputs constant
    mod_inv = E.evaluate_what_if("S3", "inventory", 2.0)
    changed_keys = [inp["key"] for inp in mod_inv["inputs"] if inp["changed"]]
    assert changed_keys == ["inventory"]
    assert mod_inv["after"]["top_station"] == "S3"
    assert mod_inv["destination_changed"] is True
    s3_before = next(s for s in mod_inv["before"]["stations"] if s["station"] == "S3")
    s3_after = next(s for s in mod_inv["after"]["stations"] if s["station"] == "S3")
    assert s3_after["risk_pct"] > s3_before["risk_pct"] + 50.0


def test_exported_static_bundle_matches_sklearn_models():
    bundle_path = ROOT / "agv_brain" / "dashboard" / "static" / "eval-models.json"
    assert bundle_path.exists()
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    rm_spec = bundle["risk_model"]
    assert rm_spec["features"] == RISK_FEATURES

    sk_model = RiskModel.load()
    row = manual_features(stock=3.0, rate_per_min=4.2, trip_s=50.0, queue_s=40.0)
    sk_prob = float(sk_model.predict_proba(row)[0])

    vec = [row[f] for f in rm_spec["features"]]
    raw = rm_spec["baseline"]
    for tree in rm_spec["trees"]:
        idx = 0
        while len(tree[idx]) > 1:
            f_i, thr, left, right = tree[idx]
            idx = left if vec[f_i] <= thr else right
        raw += tree[idx][0]
    js_prob = float(np.interp(raw, rm_spec["isotonic_x"], rm_spec["isotonic_y"]))
    assert abs(sk_prob - js_prob) < 1e-5


def test_eval_http_endpoints_and_security():
    bus = MemoryBus()
    port = _free_port()
    dash = DashboardServer(bus, load_context(), port=port)
    base = f"http://127.0.0.1:{port}"
    try:
        html = urllib.request.urlopen(base).read()
        assert b'data-page="eval"' in html
        assert b'/static/eval.js' in html
        assert urllib.request.urlopen(f"{base}/static/eval.js").status == 200
        assert urllib.request.urlopen(f"{base}/static/eval-models.json").status == 200

        st = json.loads(urllib.request.urlopen(f"{base}/api/eval/state").read())
        assert st["report"]["passed"] is True

        def post_json(path: str, payload: dict, headers: dict | None = None):
            req = urllib.request.Request(
                f"{base}{path}",
                data=json.dumps(payload).encode(),
                method="POST",
                headers=headers or {"Content-Type": "application/json"},
            )
            return json.loads(urllib.request.urlopen(req).read())

        b_res = post_json("/api/eval/benchmark", {"runs": 3, "seed": 7, "reset": True})
        assert b_res["count"] == 3 and b_res["passed"] is True

        d_res = post_json("/api/eval/downtime", {"level": "low", "seed": 42})
        assert d_res["passed"] is True and d_res["reduction_pct"] >= 20.0

        w_res = post_json("/api/eval/whatif", {"station": "S3", "variable": "consumption_rate", "value": 6.5})
        assert w_res["destination_changed"] is True and w_res["after"]["top_station"] == "S3"

        # Cross-origin POST is rejected
        with pytest.raises(urllib.error.HTTPError) as exc:
            post_json("/api/eval/benchmark", {"runs": 1}, {"Content-Type": "application/json", "Origin": "http://evil.example"})
        assert exc.value.code == 403
    finally:
        dash.stop()
        bus.close()
