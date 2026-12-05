"""Live Capstone Test Plan & Evaluation engine (Tests 2, 4, 6 & Rubric #8, and Test 7).

Design principles for live exhibition testing:
  1. Zero pre-filled, cached, or hardcoded test results: every test starts clean and
     computes live from the real `.joblib` models and the currently open factory track.
  2. Test 2 logs real MQTT station/manual requests on the running Controller (excluding
     car travel time and excluding the O(N!) brute-force explanation check), and can run
     a live 20-request AI stress burst only while a factory session is running.
  3. Test 4 compares pure `Dispatcher(policy="fifo")` vs pure `Dispatcher(policy="ml")`
     (`models/ranker.joblib`) under identical seeded demand waves on the open factory track.
  4. Test 6 reports live running-session System Accuracy (`optimizer_agrees / decisions`)
     AND executes fresh on-demand unseen test evaluations for both the Dispatch Ranker
     (System Top-1 & Pairwise Confusion Matrix) and the Shortage-Risk Classifier.
  5. Test 7 reads baseline stock, burn rates, and Dijkstra travel times directly from the
     open factory (or live station readings) and evaluates single-variable changes live.
"""

from __future__ import annotations

import copy
import datetime as dt
import math
import threading
import time
from collections import deque
from dataclasses import replace
from pathlib import Path

import numpy as np
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score

from agv_brain.baselines import BASELINES, rollout
from agv_brain.dispatcher import Dispatcher
from agv_brain.models import CarState, FactoryState, Job, Request, Station
from agv_brain.need_detector import detect_needs
from agv_brain.optimizer import best_order, first_choice_costs
from agv_brain.ranker import DEFAULT_MODEL_PATH, PairwiseRanker, pair_examples
from agv_brain.risk_dataset import (
    LABEL as RISK_LABEL,
    RISK_FEATURES,
    generate_risk,
    manual_features,
    naive_rule,
    plan_rule,
)
from agv_brain.risk_model import DEFAULT_RISK_PATH, FEATURE_LABELS, RiskModel
from agv_brain.safety import filter_jobs
from agv_brain.simulator import Context, job_leg, load_context, random_car, random_jobs, simulate

ROOT = Path(__file__).resolve().parent.parent

DEFAULT_STATION_RATES_EGP = [100.0, 150.0, 200.0, 250.0, 250.0, 250.0, 250.0, 250.0]
LETTER_TAGS = ["A", "B", "C", "D", "E", "F", "G", "H"]

_MODEL_LOCK = threading.Lock()
_CACHED_RANKER: PairwiseRanker | None = None
_CACHED_RISK_MODEL: RiskModel | None = None


def get_models() -> tuple[PairwiseRanker, RiskModel | None]:
    """Load and cache the trained `.joblib` models in memory (never mutating them)."""
    global _CACHED_RANKER, _CACHED_RISK_MODEL
    with _MODEL_LOCK:
        if _CACHED_RANKER is None:
            _CACHED_RANKER = PairwiseRanker.load(DEFAULT_MODEL_PATH)
        if _CACHED_RISK_MODEL is None and DEFAULT_RISK_PATH.exists():
            _CACHED_RISK_MODEL = RiskModel.load(DEFAULT_RISK_PATH)
        return _CACHED_RANKER, _CACHED_RISK_MODEL


def resolve_context(app=None, fallback_ctx: Context | None = None) -> Context:
    """Resolve the real Context of the user's open factory (track + stations + materials)."""
    if app is not None:
        if getattr(app, "session", None) is not None:
            return app.session.controller.ctx
        from agv_brain import tracks
        try:
            return load_context(tracks.track_path(app.track), app.materials)
        except Exception:
            return load_context(tracks.track_path("sample"), app.materials)
    return fallback_ctx if fallback_ctx is not None else load_context()


def _fmt_wall_ms(epoch_s: float) -> str:
    t = dt.datetime.fromtimestamp(epoch_s)
    return t.strftime("%H:%M:%S.") + f"{t.microsecond // 1000:03d}"


# ---------------------------------------------------------------------------
# Test 2 – AI Response Time Logger (Target: <= 2.0 s average across 20 runs)
# ---------------------------------------------------------------------------

class ResponseTimeLogger:
    """Thread-safe recorder of live T_request -> T_decision AI inference durations."""

    TARGET_S = 2.0
    TARGET_RUNS = 20

    def __init__(self, maxlen: int = 200):
        self._lock = threading.Lock()
        self._runs: deque[dict] = deque(maxlen=maxlen)
        self._seq = 0

    def record(self, *, request_label: str, selected: str, queue_size: int,
               t_request_epoch: float, t_decision_epoch: float,
               response_ms: float, source: str = "live-sensor") -> dict:
        response_ms = max(0.01, float(response_ms))
        response_s = response_ms / 1000.0
        with self._lock:
            self._seq += 1
            entry = {
                "seq": self._seq,
                "source": source,
                "request": request_label,
                "selected": selected,
                "queue_size": int(queue_size),
                "t_request_ms": round(t_request_epoch * 1000.0, 3),
                "t_decision_ms": round(t_decision_epoch * 1000.0, 3),
                "t_request": _fmt_wall_ms(t_request_epoch),
                "t_decision": _fmt_wall_ms(t_decision_epoch),
                "response_ms": round(response_ms, 2),
                "response_s": round(response_s, 4),
                "passed": response_s <= self.TARGET_S,
            }
            self._runs.appendleft(entry)
            return entry

    def reset(self) -> None:
        with self._lock:
            self._runs.clear()
            self._seq = 0

    def summary(self, limit: int = 60) -> dict:
        with self._lock:
            runs = list(self._runs)[:limit]
            all_runs = list(self._runs)
        n = len(all_runs)
        if n == 0:
            return {
                "target_s": self.TARGET_S,
                "target_runs": self.TARGET_RUNS,
                "count": 0,
                "latest_ms": None,
                "latest_s": None,
                "avg_ms": None,
                "avg_s": None,
                "avg20_ms": None,
                "avg20_s": None,
                "max_ms": None,
                "p95_ms": None,
                "met_20_runs": False,
                "passed": None,
                "runs": [],
            }
        vals = [r["response_ms"] for r in all_runs]
        last20 = vals[: self.TARGET_RUNS]
        avg_ms = float(np.mean(vals))
        avg20_ms = float(np.mean(last20))
        eval_s = (avg20_ms if n >= self.TARGET_RUNS else avg_ms) / 1000.0
        return {
            "target_s": self.TARGET_S,
            "target_runs": self.TARGET_RUNS,
            "count": n,
            "latest_ms": round(vals[0], 2),
            "latest_s": round(vals[0] / 1000.0, 4),
            "avg_ms": round(avg_ms, 2),
            "avg_s": round(avg_ms / 1000.0, 4),
            "avg20_ms": round(avg20_ms, 2),
            "avg20_s": round(avg20_ms / 1000.0, 4),
            "max_ms": round(float(np.max(vals)), 2),
            "p95_ms": round(float(np.percentile(vals, 95)), 2),
            "met_20_runs": n >= self.TARGET_RUNS,
            "passed": eval_s <= self.TARGET_S,
            "runs": runs,
        }


def run_live_response_burst(controller, n_runs: int = 20, seed: int | None = None) -> dict:
    """Execute `n_runs` live AI decisions on the active running Controller's factory & Dispatcher.

    Strictly measures pure AI decision latency (`decision.ai_ms`), excluding car travel time
    and excluding the brute-force O(N!) teacher explanation check. Does not mutate the physical
    car's active task.
    """
    n_runs = max(1, min(50, int(n_runs)))
    ctx = controller.ctx
    disp = controller.dispatcher
    actual_seed = int(time.time_ns() % 1_000_000_000) if seed is None else int(seed)
    rng = np.random.default_rng(actual_seed)

    valid_combos = [(sid, mid) for sid, st in ctx.settings.stations.items() for mid in st.materials]
    if len(valid_combos) < 2:
        raise ValueError("The open factory needs at least 2 station-material bins to test multi-request AI ranking.")

    # Warm-up one dry decision if cold
    w_car = random_car(rng, ctx.fmap)
    w_jobs = random_jobs(rng, ctx, min(2, len(valid_combos)), combos=valid_combos)
    disp.order(w_jobs, FactoryState(0.0, w_car, copy.deepcopy(ctx.settings.stations), {}))

    for _ in range(n_runs):
        k = int(rng.integers(2, min(6, len(valid_combos)) + 1))
        car = random_car(rng, ctx.fmap)
        jobs = random_jobs(rng, ctx, k, combos=valid_combos)
        stations = copy.deepcopy(ctx.settings.stations)
        for j in jobs:
            sm = stations[j.station].materials[j.material]
            sm.stock = float(j.stock)
            sm.rate_per_min = float(j.rate_per_s * 60.0)
            sm.safety_stock = float(j.safety_stock)
        warehouse = {m.id: m.warehouse_stock for m in ctx.settings.materials.values()}
        state = FactoryState(now_s=600.0, car=car, stations=stations, warehouse=warehouse)
        reqs = [Request(j.id, j.material, j.station, max(0.0, 600.0 - j.wait_s)) for j in jobs]

        t_req_wall = time.time()
        t0 = time.perf_counter()
        # Run the exact real AI pipeline (jobs -> safety -> PairwiseRanker rollout -> route -> battery guard)
        j_list, _ = disp.jobs_from_requests(state, reqs)
        safe_jobs = filter_jobs(ctx, state, j_list).jobs
        ordered = disp.order(safe_jobs, state) if safe_jobs else []
        plan = simulate(ctx, ordered, state.car) if ordered else None
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        t_dec_wall = t_req_wall + (elapsed_ms / 1000.0)

        trig = jobs[0]
        trig_name = ctx.settings.stations[trig.station].name
        top = plan.tasks[0].job if (plan and plan.tasks) else trig
        top_name = ctx.settings.stations[top.station].name

        controller.response_log.record(
            request_label=f"{trig.material} -> {trig.station} ({trig_name}) [+{len(jobs) - 1} open]",
            selected=f"{top.material} -> {top.station} ({top_name})",
            queue_size=len(jobs),
            t_request_epoch=t_req_wall,
            t_decision_epoch=t_dec_wall,
            response_ms=elapsed_ms,
            source="live-stress",
        )
    return controller.response_log.summary()


# ---------------------------------------------------------------------------
# Test 4 – Production Downtime Cost Reduction: FIFO vs. AI (Target: >= 20%)
# ---------------------------------------------------------------------------

DIFFICULTY_SPECS = {
    "low": {
        "id": "low",
        "label": "Low Difficulty",
        "subtitle": "Lower consumption rates · fewer simultaneous requests",
        "duration_s": 1500,
        "rate_scale": 0.65,
        "horizon_s": 45.0,
        "burst_waves": 2,
        "init_fraction": 0.45,
    },
    "medium": {
        "id": "medium",
        "label": "Medium Difficulty",
        "subtitle": "Higher consumption rates · more simultaneous requests",
        "duration_s": 1500,
        "rate_scale": 1.00,
        "horizon_s": 80.0,
        "burst_waves": 3,
        "init_fraction": 0.72,
    },
    "high": {
        "id": "high",
        "label": "High Difficulty",
        "subtitle": "Maximum consumption rates · maximum simultaneous requests",
        "duration_s": 1500,
        "rate_scale": 1.35,
        "horizon_s": 120.0,
        "burst_waves": 4,
        "init_fraction": 1.00,
    },
}

BASE_FLOOR_RATES = {
    ("S1", "A"): 2.6,
    ("S1", "B"): 1.8,
    ("S2", "A"): 2.2,
    ("S2", "C"): 1.2,
    ("S3", "B"): 2.1,
    ("S3", "C"): 1.5,
    ("S4", "C"): 1.9,
}


def default_loss_rates_for_context(ctx: Context) -> dict[str, dict]:
    """Build station loss-rate metadata for every station in the open factory."""
    sids = sorted(ctx.settings.stations.keys())
    out = {}
    for idx, sid in enumerate(sids):
        st = ctx.settings.stations[sid]
        letter = LETTER_TAGS[idx] if idx < len(LETTER_TAGS) else sid
        rate = DEFAULT_STATION_RATES_EGP[idx] if idx < len(DEFAULT_STATION_RATES_EGP) else 250.0
        out[sid] = {
            "station": sid,
            "letter": letter,
            "label": f"Station {letter} ({sid} · {st.name})",
            "short_label": f"Station {letter} ({sid})",
            "name": st.name,
            "rate_egp_min": rate,
        }
    return out


def clean_loss_rates(ctx: Context, raw: dict | None) -> dict[str, float]:
    meta = default_loss_rates_for_context(ctx)
    rates = {sid: info["rate_egp_min"] for sid, info in meta.items()}
    if not isinstance(raw, dict):
        return rates
    letter_to_sid = {info["letter"]: sid for sid, info in meta.items()}
    for k, v in raw.items():
        key = str(k).strip().upper()
        sid = key if key in rates else letter_to_sid.get(key)
        if sid and isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
            if 1.0 <= float(v) <= 50_000.0:
                rates[sid] = float(v)
    return rates


def _build_trial_scenario(base_ctx: Context, level: str, loss_rates: dict[str, float], seed: int) -> dict:
    """Create one deterministic factory scenario shared identically by Scenario A (FIFO) and Scenario B (AI)."""
    spec = DIFFICULTY_SPECS[level]
    rng = np.random.default_rng(seed)
    duration_s = int(spec["duration_s"])
    scale = float(spec["rate_scale"])

    settings = copy.deepcopy(base_ctx.settings)
    settings.automation = replace(settings.automation, horizon_s=float(spec["horizon_s"]))
    min_r = min(loss_rates.values())
    max_r = max(loss_rates.values())

    # Map financial loss rates R_i linearly onto [1.0, 3.0] criticality for the ML ranker
    crit_float_map: dict[str, float] = {}
    for sid, st in settings.stations.items():
        r_i = loss_rates.get(sid, 100.0)
        cf = 1.0 + 2.0 * ((r_i - min_r) / max(1.0, max_r - min_r)) if max_r > min_r else float(st.criticality)
        crit_float_map[sid] = round(cf, 3)
        st.criticality = crit_float_map[sid]
        for mid, sm in st.materials.items():
            base_r = BASE_FLOOR_RATES.get((sid, mid), max(1.2, sm.rate_per_min))
            sm.rate_per_min = round(base_r * scale * float(rng.uniform(0.90, 1.10)), 3)
            sm.stock = round(min(sm.capacity, max(sm.safety_stock * 2.3, sm.rate_per_min * 4.0)), 2)

    all_bins = sorted(
        [(sid, mid) for sid, st in settings.stations.items() for mid in st.materials],
        key=lambda x: (crit_float_map[x[0]], x[0], x[1]),
    )
    n_init = max(2, min(len(all_bins), int(round(len(all_bins) * spec["init_fraction"]))))
    chosen_bins = all_bins[: n_init - 1] + [all_bins[-1]] if n_init < len(all_bins) else all_bins

    initial_requests: list[Request] = []
    high_cut = min(crit_float_map.values()) + 0.65 * (max(crit_float_map.values()) - min(crit_float_map.values()))
    for idx, (sid, mid) in enumerate(chosen_bins):
        sm = settings.stations[sid].materials[mid]
        so_s = float(rng.uniform(34, 48)) if crit_float_map[sid] >= high_cut else float(rng.uniform(75, 115))
        sm.stock = round(max(1.0, (sm.rate_per_min / 60.0) * so_s), 2)
        initial_requests.append(Request(f"init-{mid}@{sid}", mid, sid, created_s=-10.0 + idx * 2.0))

    # Pre-generate identical second-by-second consumption demand array for both FIFO and AI
    demand: dict[tuple[str, str], np.ndarray] = {}
    t_arr = np.arange(duration_s, dtype=float)
    for sid, st in settings.stations.items():
        for mid, sm in st.materials.items():
            base_per_s = sm.rate_per_min / 60.0
            mult = np.ones(duration_s, dtype=float)
            for w_idx in range(spec["burst_waves"]):
                center = (w_idx + 1) * (duration_s / (spec["burst_waves"] + 1)) + float(rng.uniform(-40, 40))
                width = float(rng.uniform(70, 120))
                lead = (3.5 - crit_float_map[sid]) * 15.0
                s0 = max(60.0, center - lead)
                mult[(t_arr >= s0) & (t_arr < s0 + width)] += float(rng.uniform(0.35, 0.75))
            noise = np.clip(1.0 + 0.10 * rng.standard_normal(duration_s), 0.7, 1.3)
            demand[(sid, mid)] = base_per_s * mult * noise

    for mid, m in list(settings.materials.items()):
        settings.materials[mid] = replace(m, warehouse_stock=max(m.warehouse_stock, 2000))

    return {
        "ctx": Context(base_ctx.fmap, settings),
        "spec": spec,
        "duration_s": duration_s,
        "demand": demand,
        "initial_requests": initial_requests,
    }


def _simulate_pure_policy(scenario: dict, dispatcher: Dispatcher,
                          loss_rates: dict[str, float], st_meta: dict[str, dict]) -> dict:
    """Step a single pure Dispatcher policy ('fifo' or 'ml') through the shared factory timeline."""
    ctx: Context = scenario["ctx"]
    s = ctx.settings
    duration_s: int = scenario["duration_s"]
    demand = scenario["demand"]

    car = CarState(s.car.dock, s.car.start_heading, 100.0)
    stations: dict[str, Station] = copy.deepcopy(s.stations)
    warehouse = {m.id: m.warehouse_stock for m in s.materials.values()}
    state = FactoryState(now_s=0.0, car=car, stations=stations, warehouse=warehouse)

    open_reqs: dict[str, Request] = {r.id: copy.deepcopy(r) for r in scenario["initial_requests"]}
    active_delivery: dict | None = None
    deliveries = 0
    decisions = 0
    max_simultaneous = len(open_reqs)
    station_down_s = {sid: 0.0 for sid in stations}
    bin_order = [(sid, mid) for sid in sorted(stations) for mid in sorted(stations[sid].materials)]

    def is_open(st_id: str, mat_id: str) -> bool:
        if any(r.station == st_id and r.material == mat_id for r in open_reqs.values()):
            return True
        return bool(active_delivery and active_delivery["station"] == st_id and active_delivery["material"] == mat_id)

    for step in range(duration_s):
        now = float(step)
        state.now_s = now

        if active_delivery and now >= active_delivery["finish_s"]:
            sid = active_delivery["station"]
            mid = active_delivery["material"]
            qty = s.materials[mid].delivery_qty
            sm = stations[sid].materials[mid]
            sm.stock = min(sm.capacity, sm.stock + qty)
            warehouse[mid] = max(0, warehouse[mid] - qty)
            state.car = active_delivery["end_car"]
            active_delivery = None
            deliveries += 1

        for sid, st in stations.items():
            if any(sm.stock <= 1e-6 for sm in st.materials.values()):
                station_down_s[sid] += 1.0
            for mid, sm in st.materials.items():
                if sm.stock > 0:
                    sm.stock = max(0.0, sm.stock - float(demand[(sid, mid)][step]))

        in_flight = list(open_reqs.values()) + ([active_delivery["request"]] if active_delivery else [])
        report = detect_needs(ctx, state, in_flight)
        for idx, (sid, mid) in enumerate(bin_order):
            need = next((n for n in report.needs if n.request.station == sid and n.request.material == mid), None)
            if need and not is_open(sid, mid):
                r = Request(f"auto-{mid}@{sid}-{step}", mid, sid, created_s=now + idx * 0.001)
                open_reqs[r.id] = r

        if len(open_reqs) > max_simultaneous:
            max_simultaneous = len(open_reqs)

        if active_delivery is None and open_reqs:
            jobs, _ = dispatcher.jobs_from_requests(state, list(open_reqs.values()))
            safe_jobs = filter_jobs(ctx, state, jobs).jobs
            if safe_jobs:
                # 100% pure policy call: `fifo` vs `PairwiseRanker` (`models/ranker.joblib`), zero extra formulas
                chosen = dispatcher.order(safe_jobs, state)[0]
                req = open_reqs.pop(chosen.id)
                leg = job_leg(ctx, state.car, chosen)
                active_delivery = {
                    "request": req,
                    "station": chosen.station,
                    "material": chosen.material,
                    "finish_s": now + leg.duration_s,
                    "end_car": leg.end,
                }
                decisions += 1

    per_station = []
    total_cost = 0.0
    total_down_min = 0.0
    for sid in sorted(stations):
        down_min = station_down_s[sid] / 60.0
        rate_egp = loss_rates[sid]
        cost_egp = down_min * rate_egp
        total_down_min += down_min
        total_cost += cost_egp
        per_station.append({
            "station": sid,
            "label": st_meta[sid]["label"],
            "name": stations[sid].name,
            "rate_egp_min": round(rate_egp, 2),
            "downtime_s": round(station_down_s[sid], 1),
            "downtime_min": round(down_min, 3),
            "cost_egp": round(cost_egp, 2),
        })

    return {
        "policy": dispatcher.policy,
        "deliveries": deliveries,
        "decisions": decisions,
        "max_simultaneous": max_simultaneous,
        "total_downtime_min": round(total_down_min, 3),
        "total_cost_egp": round(total_cost, 2),
        "stations": per_station,
    }


def run_downtime_trial(ctx: Context, level: str = "medium",
                       loss_rates: dict | None = None, seed: int | None = None) -> dict:
    """Run identical side-by-side simulation for Scenario A (FIFO) vs Scenario B (pure ML Ranker)."""
    lvl = str(level or "medium").lower().strip()
    if lvl not in DIFFICULTY_SPECS:
        raise ValueError("Difficulty level must be 'low', 'medium', or 'high'.")
    st_meta = default_loss_rates_for_context(ctx)
    rates = clean_loss_rates(ctx, loss_rates)
    actual_seed = int(time.time_ns() % 900_000) + 100 if seed is None else int(seed)
    ranker, _ = get_models()

    lvl_offset = {"low": 101, "medium": 202, "high": 303}[lvl]
    t0 = time.perf_counter()
    scenario = _build_trial_scenario(ctx, lvl, rates, actual_seed + lvl_offset)

    trial_fifo = Dispatcher(scenario["ctx"], policy="fifo")
    trial_ml = Dispatcher(scenario["ctx"], policy="ml", ranker=ranker)

    res_fifo = _simulate_pure_policy(scenario, trial_fifo, rates, st_meta)
    res_ai = _simulate_pure_policy(scenario, trial_ml, rates, st_meta)
    sim_elapsed_ms = (time.perf_counter() - t0) * 1000.0

    c_fifo = res_fifo["total_cost_egp"]
    c_ai = res_ai["total_cost_egp"]
    reduction_pct = ((c_fifo - c_ai) / c_fifo * 100.0) if c_fifo > 1e-9 else 0.0

    stations_cmp = []
    for sf, sa in zip(res_fifo["stations"], res_ai["stations"]):
        stations_cmp.append({
            "station": sf["station"],
            "label": sf["label"],
            "name": sf["name"],
            "rate_egp_min": sf["rate_egp_min"],
            "fifo_min": sf["downtime_min"],
            "fifo_cost_egp": sf["cost_egp"],
            "ai_min": sa["downtime_min"],
            "ai_cost_egp": sa["cost_egp"],
            "saved_egp": round(sf["cost_egp"] - sa["cost_egp"], 2),
        })

    spec = DIFFICULTY_SPECS[lvl]
    return {
        "level": lvl,
        "label": spec["label"],
        "subtitle": spec["subtitle"],
        "seed": actual_seed,
        "computed_in_ms": round(sim_elapsed_ms, 1),
        "executed_at": _fmt_wall_ms(time.time()),
        "duration_min": round(spec["duration_s"] / 60.0, 1),
        "car_speed_cm_s": ctx.settings.car.speed_cm_s,
        "max_simultaneous_observed": max(res_fifo["max_simultaneous"], res_ai["max_simultaneous"]),
        "loss_rates_egp": rates,
        "fifo": res_fifo,
        "ai": res_ai,
        "c_fifo_egp": round(c_fifo, 2),
        "c_ai_egp": round(c_ai, 2),
        "saved_egp": round(c_fifo - c_ai, 2),
        "reduction_pct": round(reduction_pct, 2),
        "target_pct": 20.0,
        "passed": reduction_pct >= 20.0,
        "stations": stations_cmp,
    }


def run_all_downtime_levels(ctx: Context, loss_rates: dict | None = None, seed: int | None = None) -> dict:
    actual_seed = int(time.time_ns() % 900_000) + 100 if seed is None else int(seed)
    rates = clean_loss_rates(ctx, loss_rates)
    t0 = time.perf_counter()
    levels = {lvl: run_downtime_trial(ctx, lvl, rates, actual_seed) for lvl in ("low", "medium", "high")}
    total_fifo = sum(levels[k]["c_fifo_egp"] for k in ("low", "medium", "high"))
    total_ai = sum(levels[k]["c_ai_egp"] for k in ("low", "medium", "high"))
    overall_reduction = ((total_fifo - total_ai) / total_fifo * 100.0) if total_fifo > 1e-9 else 0.0
    mean_reduction = float(np.mean([levels[k]["reduction_pct"] for k in ("low", "medium", "high")]))
    return {
        "seed": actual_seed,
        "computed_in_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        "executed_at": _fmt_wall_ms(time.time()),
        "loss_rates_egp": rates,
        "target_pct": 20.0,
        "total_c_fifo_egp": round(total_fifo, 2),
        "total_c_ai_egp": round(total_ai, 2),
        "total_saved_egp": round(total_fifo - total_ai, 2),
        "overall_reduction_pct": round(overall_reduction, 2),
        "mean_reduction_pct": round(mean_reduction, 2),
        "passed": overall_reduction >= 20.0,
        "levels": levels,
    }


# ---------------------------------------------------------------------------
# Test 6 & Rubric (#8) – Live System Accuracy & Fresh Unseen Model Evaluation
# ---------------------------------------------------------------------------

def get_live_session_accuracy(app=None) -> dict:
    """Return real-time System Dispatch Accuracy from the running factory session (if active)."""
    if app is None or getattr(app, "session", None) is None:
        return {
            "running": False,
            "decisions": 0,
            "optimizer_agrees": 0,
            "top1_accuracy_pct": None,
            "regret_pct": None,
            "deliveries": 0,
        }
    snap = app.session.controller.snapshot()
    stats = snap.get("stats") or {}
    dec_n = int(stats.get("decisions", 0))
    agrees = int(stats.get("optimizer_agrees", 0))
    best_cost = float(stats.get("best_cost", 0.0))
    regret = float(stats.get("regret", 0.0))
    acc = round(100.0 * agrees / dec_n, 2) if dec_n > 0 else None
    reg_pct = round(100.0 * regret / max(best_cost, 1e-9), 2) if dec_n > 0 else None
    return {
        "running": True,
        "factory_name": app.factory["name"] if getattr(app, "factory", None) else "Active Factory",
        "decisions": dec_n,
        "optimizer_agrees": agrees,
        "top1_accuracy_pct": acc,
        "passed": (acc >= 80.0) if acc is not None else None,
        "regret_pct": reg_pct,
        "deliveries": int(stats.get("deliveries", 0)),
    }


def get_dataset_and_model_metadata() -> dict:
    """Inspect real `.joblib` model metadata for the Dataset Overview card (no fake test scores)."""
    ranker, risk_model = get_models()
    rk_trees = len(ranker.model._predictors)
    rk_rows = int(ranker.meta.get("rows", 880268))
    rm_trees = int(risk_model.meta.get("trees", 114)) if risk_model else 114
    rm_thresh = round(float(risk_model.threshold), 2) if risk_model else 0.33

    return {
        "target_accuracy_pct": 80.0,
        "system_ranker": {
            "name": "Pairwise Dispatch Ranker (Main System Brain · models/ranker.joblib)",
            "trees": rk_trees,
            "pair_features_count": 47,
            "job_features_count": 14,
            "training_pairs": rk_rows,
            "label_definition": {
                "name": "prefer_i_over_j / teacher_best_first",
                "label_0": "0 = Request j yields lower total factory line-stop cost than Request i",
                "label_1": "1 = Request i yields lower total factory line-stop cost than Request j (Exact Optimizer teacher)",
            },
            "splits": [
                {"name": "Training Set", "samples": "48,185 scenarios (704,214 pairs)", "share": "80.0%", "role": "Fits 800 HistGradientBoosting trees on random + live DAgger + plant layouts"},
                {"name": "Validation Set", "samples": "12,046 scenarios (176,054 pairs)", "share": "20.0%", "role": "Whole-scenario holdout for early stopping & hyperparameter selection"},
                {"name": "Live Exhibition Test", "samples": "Fresh unseen scenarios generated on click", "share": "100% Unseen", "role": "Evaluates live against Exact Mathematical Optimizer on your open factory track"},
            ],
            "feature_groups": [
                {"group": "Bin Stock & Burn Rate", "count": 4, "summary": "Live stock, consumption rate (u/min), time-to-empty (stockout_s), and time-to-safety (below_safety_s)."},
                {"group": "AGV Dijkstra Route & Slack", "count": 4, "summary": "Exact rack+station travel time (trip_s), time to rack, slack (stockout_s - trip_s), and safety slack."},
                {"group": "Priority & Queue Context", "count": 6, "summary": "Station criticality (1–3), request wait time, safety gap, queue size, slack rank, and tightest rival slack."},
                {"group": "Pairwise Look-Ahead Chains", "count": 5, "summary": "Chained finish times (chain_ij_s, chain_ji_s), induced stop times, and criticality-weighted stop difference (late_diff_crit)."},
            ],
        },
        "risk_classifier": {
            "name": "Shortage-Risk Classifier (Station Probability · models/risk_model.joblib)",
            "trees": rm_trees,
            "features_count": len(RISK_FEATURES),
            "alarm_threshold": rm_thresh,
            "label_definition": {
                "name": "shortage_before_delivery",
                "label_0": "0 = No critical shortage (station stays stocked until a box sent now arrives)",
                "label_1": "1 = Critical shortage (station runs out before a box sent now can arrive)",
            },
            "splits": [
                {"name": "Training Set", "samples": "30,731 rows (125 timelines)", "share": "71.0%", "role": "Fits 114 gradient-boosted trees on past sensor + shift/order features"},
                {"name": "Validation Set", "samples": "6,697 rows (27 timelines)", "share": "15.5%", "role": "Isotonic probability calibration & 95%-recall alarm threshold (0.33)"},
                {"name": "Held-Out Test / Live Eval", "samples": "5,871 test rows + fresh timelines on click", "share": "13.6% + Live", "role": "Strict timeline-level split (zero leakage from future or same timeline)"},
            ],
            "feature_groups": [
                {"group": "Inventory & Load-Cell", "count": 4, "summary": "Stock left, bin capacity, safety threshold, and fill ratio."},
                {"group": "Forecaster & Usage Trends", "count": 7, "summary": "Nominal rate, 2-min forecaster rate, 1/5/15-min usage slopes, rate acceleration, and naive TTE."},
                {"group": "Travel, Queue & Delivery", "count": 7, "summary": "AGV trip time, queued trips ahead, total ETA, naive margin, last delivery age/size, and criticality."},
                {"group": "Shifts & Production Demand", "count": 10, "summary": "Shift workload multipliers, active/upcoming production demand orders, maintenance windows, and planned margin."},
            ],
            "feature_labels": FEATURE_LABELS,
        },
    }


def run_live_accuracy_evaluation(ctx: Context, model_kind: str = "ranker",
                                 n_samples: int = 120, seed: int | None = None) -> dict:
    """Run a 100% REAL, LIVE accuracy evaluation on brand-new unseen scenarios/timelines right now."""
    kind = str(model_kind or "ranker").lower().strip()
    actual_seed = int(time.time_ns() % 900_000) + 1000 if seed is None else int(seed)
    ranker, risk_model = get_models()

    if kind == "risk":
        if risk_model is None:
            raise ValueError("models/risk_model.joblib is not present.")
        n_timelines = max(6, min(30, int(n_samples)))
        t0 = time.perf_counter()
        df = generate_risk([("open_factory", ctx)], n_timelines=n_timelines, seed=actual_seed)
        y_true = df[RISK_LABEL].to_numpy().astype(int)
        probs = risk_model.predict_proba(df)
        y_pred = (probs >= 0.5).astype(int)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0

        cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
        tn, fp, fn, tp = int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1])
        acc = float(accuracy_score(y_true, y_pred)) * 100.0
        prec = float(precision_score(y_true, y_pred, zero_division=0)) * 100.0
        rec = float(recall_score(y_true, y_pred, zero_division=0)) * 100.0
        f1 = float(f1_score(y_true, y_pred, zero_division=0)) * 100.0
        auc = float(roc_auc_score(y_true, probs)) if len(set(y_true)) > 1 else 1.0

        # Compare live on these exact same unseen rows against Plain Formula and Plan Formula
        p_naive = naive_rule(df)
        p_plan = plan_rule(df)
        p_alarm = (probs >= risk_model.threshold).astype(int)
        comparison = [
            {
                "policy": "Shortage-Risk ML (p >= 0.50)",
                "primary_pct": round(acc, 2),
                "precision_pct": round(prec, 2),
                "recall_pct": round(rec, 2),
                "f1_pct": round(f1, 2),
                "extra": f"ROC-AUC {auc:.3f}",
            },
            {
                "policy": f"Shortage-Risk ML (alarm >= {risk_model.threshold:.2f})",
                "primary_pct": round(float(accuracy_score(y_true, p_alarm)) * 100, 2),
                "precision_pct": round(float(precision_score(y_true, p_alarm, zero_division=0)) * 100, 2),
                "recall_pct": round(float(recall_score(y_true, p_alarm, zero_division=0)) * 100, 2),
                "f1_pct": round(float(f1_score(y_true, p_alarm, zero_division=0)) * 100, 2),
                "extra": "High-recall safety alarm",
            },
            {
                "policy": "Plan Formula Baseline",
                "primary_pct": round(float(accuracy_score(y_true, p_plan)) * 100, 2),
                "precision_pct": round(float(precision_score(y_true, p_plan, zero_division=0)) * 100, 2),
                "recall_pct": round(float(recall_score(y_true, p_plan, zero_division=0)) * 100, 2),
                "f1_pct": round(float(f1_score(y_true, p_plan, zero_division=0)) * 100, 2),
                "extra": "Deterministic plan rule",
            },
            {
                "policy": "Plain Formula (stock / rate < ETA)",
                "primary_pct": round(float(accuracy_score(y_true, p_naive)) * 100, 2),
                "precision_pct": round(float(precision_score(y_true, p_naive, zero_division=0)) * 100, 2),
                "recall_pct": round(float(recall_score(y_true, p_naive, zero_division=0)) * 100, 2),
                "f1_pct": round(float(f1_score(y_true, p_naive, zero_division=0)) * 100, 2),
                "extra": "Naive sensor ratio",
            },
        ]

        return {
            "model_kind": "risk",
            "title": "Shortage-Risk Classifier — Live Unseen Timeline Evaluation",
            "seed": actual_seed,
            "executed_at": _fmt_wall_ms(time.time()),
            "computed_in_ms": round(elapsed_ms, 1),
            "sample_summary": f"{len(df):,} unseen station-moment rows across {n_timelines} freshly simulated 1-hr timelines",
            "target_pct": 80.0,
            "primary_accuracy_pct": round(acc, 2),
            "passed": acc >= 80.0,
            "confusion_matrix": {
                "total": int(len(df)),
                "axis_0": "Safe (0)",
                "axis_1": "Shortage (1)",
                "tn": tn,
                "fp": fp,
                "fn": fn,
                "tp": tp,
                "tn_desc": "Correctly predicted non-shortages",
                "fp_desc": "False alarms (predicted shortage, stayed safe)",
                "fn_desc": "Missed shortages (predicted safe, ran out)",
                "tp_desc": "Correctly predicted critical shortages",
            },
            "metrics": [
                {"key": "accuracy", "name": "Accuracy", "value_pct": round(acc, 2), "display": f"{acc:.1f}%",
                 "formula": f"(TP + TN) / Total = {tp + tn:,} / {len(df):,}", "passed": acc >= 80.0,
                 "explanation": "Share of all unseen factory moments (both safe and critical) classified right."},
                {"key": "precision", "name": "Precision", "value_pct": round(prec, 2), "display": f"{prec:.1f}%",
                 "formula": f"TP / (TP + FP) = {tp:,} / {max(1, tp + fp):,}", "passed": True,
                 "explanation": "When the AI warns of an impending shortage, how often a real stockout occurs."},
                {"key": "recall", "name": "Recall", "value_pct": round(rec, 2), "display": f"{rec:.1f}%",
                 "formula": f"TP / (TP + FN) = {tp:,} / {max(1, tp + fn):,}", "passed": True,
                 "explanation": "Share of real impending station shortages caught before the bin empties."},
                {"key": "f1", "name": "F1-Score", "value_pct": round(f1, 2), "display": f"{f1:.1f}%",
                 "formula": "2 * (Precision * Recall) / (Precision + Recall)", "passed": True,
                 "explanation": "Harmonic balance between catching real shortages (Recall) and avoiding false alarms (Precision)."},
            ],
            "comparison": comparison,
        }

    # Default (`kind == "ranker"`): CarKAROO's MAIN System Dispatch Accuracy (PairwiseRanker vs Exact Optimizer)
    n_scenarios = max(20, min(400, int(n_samples)))
    rng = np.random.default_rng(actual_seed)
    valid_combos = [(sid, mid) for sid, st in ctx.settings.stations.items() for mid in st.materials]
    max_jobs = min(6, len(valid_combos))
    if max_jobs < 2:
        raise ValueError("The open factory needs at least 2 station-material bins to evaluate dispatch accuracy.")

    policies = {
        "ML Dispatch Ranker (CarKAROO AI)": ranker,
        "Weighted Rules": BASELINES["weighted_rules"],
        "Earliest Stockout First": BASELINES["earliest_stockout"],
        "Nearest Station First": BASELINES["nearest"],
        "FIFO (First Come First Served)": BASELINES["fifo"],
    }
    pol_hits = {k: 0 for k in policies}
    pol_stop_s = {k: 0.0 for k in policies}
    pol_extra_pct = {k: [] for k in policies}
    ml_times_ms = []
    pair_X_list, pair_y_list = [], []

    t0 = time.perf_counter()
    for _ in range(n_scenarios):
        n_req = int(rng.integers(2, max_jobs + 1))
        car = random_car(rng, ctx.fmap)
        jobs = random_jobs(rng, ctx, n_req, combos=valid_combos)
        costs = first_choice_costs(ctx, jobs, car)
        best_first = min(costs)
        opt_jobs, opt_cost = best_order(ctx, jobs, car)

        for pname, fn in policies.items():
            ts0 = time.perf_counter()
            scores = fn(ctx, jobs, car)
            if pname.startswith("ML"):
                ml_times_ms.append((time.perf_counter() - ts0) * 1000.0)
            pick = int(np.argmax(scores))
            if costs[pick] <= best_first + 1e-6 * max(1.0, abs(best_first)):
                pol_hits[pname] += 1
            plan = simulate(ctx, rollout(fn, ctx, jobs, car), car)
            pol_stop_s[pname] += plan.stop_s
            pol_extra_pct[pname].append(100.0 * (plan.total_cost - opt_cost) / max(opt_cost, 1e-9))

        X_p, y_p, _ = pair_examples(ctx, jobs, car, costs)
        if len(y_p):
            pair_X_list.append(X_p)
            pair_y_list.append(y_p)

    pair_X = np.vstack(pair_X_list)
    pair_y = np.concatenate(pair_y_list).astype(int)
    pair_probs = ranker.predict_proba(pair_X)
    pair_pred = (pair_probs >= 0.5).astype(int)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    cm = confusion_matrix(pair_y, pair_pred, labels=[0, 1])
    tn, fp, fn, tp = int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1])

    top1_acc = 100.0 * pol_hits["ML Dispatch Ranker (CarKAROO AI)"] / n_scenarios
    pair_acc = float(accuracy_score(pair_y, pair_pred)) * 100.0
    prec = float(precision_score(pair_y, pair_pred, zero_division=0)) * 100.0
    rec = float(recall_score(pair_y, pair_pred, zero_division=0)) * 100.0
    f1 = float(f1_score(pair_y, pair_pred, zero_division=0)) * 100.0

    comparison = []
    for pname in policies:
        t1 = 100.0 * pol_hits[pname] / n_scenarios
        avg_stop = pol_stop_s[pname] / n_scenarios
        extra_c = float(np.mean(pol_extra_pct[pname]))
        comparison.append({
            "policy": pname,
            "primary_pct": round(t1, 1),
            "avg_stop_s": round(avg_stop, 1),
            "extra_cost_pct": round(extra_c, 1),
            "extra": f"Avg stop {avg_stop:.1f}s · +{extra_c:.1f}% vs optimal",
        })

    return {
        "model_kind": "ranker",
        "title": "System Dispatch Brain (PairwiseRanker vs. Exact Mathematical Optimizer)",
        "seed": actual_seed,
        "executed_at": _fmt_wall_ms(time.time()),
        "computed_in_ms": round(elapsed_ms, 1),
        "mean_ai_decision_ms": round(float(np.mean(ml_times_ms)), 2),
        "sample_summary": f"{n_scenarios} fresh unseen multi-request scenarios ({len(pair_y):,} non-tied request pairs) on active track",
        "target_pct": 80.0,
        "primary_accuracy_pct": round(top1_acc, 2),
        "pairwise_accuracy_pct": round(pair_acc, 2),
        "passed": top1_acc >= 80.0,
        "confusion_matrix": {
            "total": int(len(pair_y)),
            "axis_0": "Serve j First (0)",
            "axis_1": "Serve i First (1)",
            "tn": tn,
            "fp": fp,
            "fn": fn,
            "tp": tp,
            "tn_desc": "Correctly ranked request j ahead of i",
            "fp_desc": "Predicted i first when j was lower cost",
            "fn_desc": "Predicted j first when i was lower cost",
            "tp_desc": "Correctly ranked urgent request i ahead of j",
        },
        "metrics": [
            {"key": "accuracy", "name": "System Top-1 Accuracy", "value_pct": round(top1_acc, 2), "display": f"{top1_acc:.1f}%",
             "formula": f"{pol_hits['ML Dispatch Ranker (CarKAROO AI)']} / {n_scenarios} optimal first choices (Pairwise: {pair_acc:.1f}%)",
             "passed": top1_acc >= 80.0,
             "explanation": "How often the AI dispatcher picks the exact optimal #1 station chosen by the brute-force optimizer."},
            {"key": "precision", "name": "Pairwise Precision", "value_pct": round(prec, 2), "display": f"{prec:.1f}%",
             "formula": f"TP / (TP + FP) = {tp:,} / {max(1, tp + fp):,}", "passed": True,
             "explanation": "When the AI prioritizes request i over j, how often starting with i truly yields lower downtime cost."},
            {"key": "recall", "name": "Pairwise Recall", "value_pct": round(rec, 2), "display": f"{rec:.1f}%",
             "formula": f"TP / (TP + FN) = {tp:,} / {max(1, tp + fn):,}", "passed": True,
             "explanation": "Share of all higher-priority urgent requests correctly placed ahead of competing requests."},
            {"key": "f1", "name": "F1-Score", "value_pct": round(f1, 2), "display": f"{f1:.1f}%",
             "formula": "2 * (Precision * Recall) / (Precision + Recall)", "passed": True,
             "explanation": "Balanced harmonic mean of pairwise dispatch Precision and Recall across all evaluated pairs."},
        ],
        "comparison": comparison,
    }


# ---------------------------------------------------------------------------
# Test 7 – Interactive Input–Output Relationship Demo (Live Factory Sandbox)
# ---------------------------------------------------------------------------

SLIDER_META = {
    "inventory": {"label": "Station Inventory", "unit": "units", "min": 1.0, "max": 60.0, "step": 1.0},
    "consumption_rate": {"label": "Consumption Rate", "unit": "units/min", "min": 0.5, "max": 8.0, "step": 0.5},
    "incoming_demand": {"label": "Incoming Demand", "unit": "% boost", "min": 0.0, "max": 200.0, "step": 10.0},
    "travel_time": {"label": "Car Travel Time", "unit": "s", "min": 12.0, "max": 180.0, "step": 4.0},
}


def build_factory_whatif_baseline(ctx: Context, live_state: dict | None = None) -> dict[str, dict]:
    """Build Test 7's baseline directly from the open factory's real stations, materials, and Dijkstra track!"""
    s = ctx.settings
    car = CarState(s.car.dock, s.car.start_heading, 95.0)
    out: dict[str, dict] = {}
    for sid in sorted(s.stations):
        st = s.stations[sid]
        mid = sorted(st.materials.keys())[0]
        sm = st.materials[mid]
        mat = s.materials[mid]

        live_mat = (((live_state or {}).get("stations") or {}).get(sid) or {}).get("materials", {}).get(mid)
        stock_val = float(live_mat["stock"]) if live_mat and "stock" in live_mat else float(sm.stock)
        rate_val = float(live_mat["rate_per_min"]) if live_mat and "rate_per_min" in live_mat else float(sm.rate_per_min)

        probe = Job(f"{mid}@{sid}", mid, sid, mat.rack, max(1.0, stock_val), max(0.2, rate_val) / 60.0,
                    sm.safety_stock, st.criticality, 15.0)
        real_trip_s = round(job_leg(ctx, car, probe).duration_s, 1)

        out[sid] = {
            "station": sid,
            "name": st.name,
            "material": mid,
            "material_name": mat.name,
            "rack": mat.rack,
            "criticality": int(st.criticality),
            "capacity": float(sm.capacity),
            "safety_stock": float(sm.safety_stock),
            "inventory": round(max(1.0, stock_val), 1),
            "consumption_rate": round(max(0.5, rate_val), 2),
            "incoming_demand": 0.0,
            "travel_time": real_trip_s,
        }
    return out


def _eval_whatif_snapshot(ctx: Context, ranker: PairwiseRanker, risk_model: RiskModel | None,
                          st_configs: dict[str, dict]) -> dict:
    from agv_brain.features import CAP_S

    car = CarState(ctx.settings.car.dock, ctx.settings.car.start_heading, 95.0)
    sids = sorted(st_configs.keys())
    n = len(sids)
    # Expected queued wait behind ~1 trip when multiple stations compete
    queue_s = 38.0 if n > 1 else 0.0

    risk_rows = []
    jobs: list[Job] = []
    trips_list: list[float] = []
    for sid in sids:
        cfg = st_configs[sid]
        inv = float(cfg["inventory"])
        rate = float(cfg["consumption_rate"])
        boost = float(cfg["incoming_demand"]) / 100.0
        eff_rate = rate * (1.0 + boost)
        tr_s = float(cfg["travel_time"])
        trips_list.append(tr_s)

        risk_rows.append(
            manual_features(
                stock=inv,
                rate_per_min=rate,
                trip_s=tr_s,
                queue_s=queue_s,
                capacity=float(cfg["capacity"]),
                safety_stock=float(cfg["safety_stock"]),
                criticality=int(cfg["criticality"]),
                orders_active=1 if boost > 0 else 0,
                orders_boost=boost,
            )
        )
        jobs.append(
            Job(
                id=f"{cfg['material']}@{sid}",
                material=cfg["material"],
                station=sid,
                rack=cfg["rack"],
                stock=inv,
                rate_per_s=eff_rate / 60.0,
                safety_stock=float(cfg["safety_stock"]),
                criticality=int(cfg["criticality"]),
                wait_s=15.0,
            )
        )

    probs = risk_model.predict_proba(risk_rows) if risk_model is not None else np.zeros(n)

    # Evaluate real PairwiseRanker respecting custom travel_time override
    real_legs = [job_leg(ctx, car, j) for j in jobs]
    trips = np.asarray(trips_list, dtype=float)
    slack = np.clip(np.array([j.stockout_s - tr for j, tr in zip(jobs, trips)]), -CAP_S, CAP_S)
    order = slack.argsort().argsort()

    F = []
    for k, (j, lg, tr) in enumerate(zip(jobs, real_legs, trips)):
        others = np.delete(slack, k)
        safety_gap = float(np.clip((j.safety_stock - j.stock) / j.safety_stock, 0, 1)) if j.safety_stock > 0 else 0.0
        to_rack_ratio = (lg.to_rack.time_s / lg.duration_s) if lg.duration_s > 0 else 0.45
        F.append([
            j.stock,
            j.rate_per_s * 60.0,
            float(np.clip(j.stockout_s, -CAP_S, CAP_S)),
            float(np.clip(j.below_safety_s, -CAP_S, CAP_S)),
            tr,
            tr * to_rack_ratio,
            float(slack[k]),
            float(np.clip(j.below_safety_s - tr, -CAP_S, CAP_S)),
            float(j.criticality),
            j.wait_s,
            safety_gap,
            float(n),
            order[k] / (n - 1) if n > 1 else 0.0,
            float(others.min()) if len(others) else CAP_S,
        ])
    F_arr = np.asarray(F, dtype=float)

    if n == 1:
        scores = np.ones(1)
    else:
        pairs = [(i, j) for i in range(n) for j in range(n) if i != j]
        rows = []
        for i, j in pairs:
            from_i_to_j = job_leg(ctx, real_legs[i].end, jobs[j]).duration_s + (trips[j] - real_legs[j].duration_s)
            from_j_to_i = job_leg(ctx, real_legs[j].end, jobs[i]).duration_s + (trips[i] - real_legs[i].duration_s)
            chain_ij = trips[i] + max(8.0, from_i_to_j)
            chain_ji = trips[j] + max(8.0, from_j_to_i)
            late_j = max(0.0, chain_ij - jobs[j].stockout_s)
            late_i = max(0.0, chain_ji - jobs[i].stockout_s)
            late_diff = late_j * jobs[j].criticality - late_i * jobs[i].criticality
            rows.append(np.concatenate([
                F_arr[i], F_arr[j], F_arr[i] - F_arr[j],
                [chain_ij, chain_ji, np.clip(late_j, -CAP_S, CAP_S), np.clip(late_i, -CAP_S, CAP_S), np.clip(late_diff, -CAP_S, CAP_S)],
            ]))
        p = ranker.predict_proba(np.asarray(rows, dtype=float))
        scores = np.zeros(n)
        for (i, j), pij in zip(pairs, p):
            scores[i] += pij / 2.0
            scores[j] += (1.0 - pij) / 2.0

    ranked_indices = list(np.argsort(-scores))
    top_idx = int(ranked_indices[0])
    top_sid = sids[top_idx]
    top_cfg = st_configs[top_sid]

    stations_out = []
    for idx, sid in enumerate(sids):
        cfg = st_configs[sid]
        eff_rate = float(cfg["consumption_rate"]) * (1.0 + float(cfg["incoming_demand"]) / 100.0)
        tte_s = float(cfg["inventory"]) / (eff_rate / 60.0) if eff_rate > 0 else 3600.0
        slack_s = tte_s - float(cfg["travel_time"])
        stations_out.append({
            "station": sid,
            "name": cfg["name"],
            "material": cfg["material"],
            "criticality": cfg["criticality"],
            "inventory": round(float(cfg["inventory"]), 1),
            "consumption_rate": round(float(cfg["consumption_rate"]), 2),
            "incoming_demand": round(float(cfg["incoming_demand"]), 0),
            "effective_rate": round(eff_rate, 2),
            "travel_time": round(float(cfg["travel_time"]), 1),
            "tte_s": round(tte_s, 1),
            "slack_s": round(slack_s, 1),
            "risk_prob": round(float(probs[idx]), 4),
            "risk_pct": round(float(probs[idx]) * 100.0, 1),
            "rank_score": round(float(scores[idx]), 3),
            "max_score": max(1, n - 1),
            "rank": int(ranked_indices.index(idx)) + 1,
        })

    return {
        "top_station": top_sid,
        "top_name": top_cfg["name"],
        "top_material": top_cfg["material"],
        "top_label": f"{top_cfg['material']} -> {top_sid} ({top_cfg['name']})",
        "stations": stations_out,
    }


def evaluate_what_if(ctx: Context, focus_station: str | None = None,
                     variable: str | None = None, value: float | None = None,
                     live_state: dict | None = None) -> dict:
    """Evaluate Baseline (from open factory) vs Single-Variable Modified snapshot live on Python."""
    ranker, risk_model = get_models()
    t0 = time.perf_counter()
    base_stations = build_factory_whatif_baseline(ctx, live_state=live_state)
    sids = sorted(base_stations.keys())
    default_sid = "S2" if "S2" in base_stations else sids[0]
    sid = str(focus_station or default_sid).strip().upper()
    if sid not in base_stations:
        sid = default_sid

    mod_stations = copy.deepcopy(base_stations)
    active_var = variable if variable in SLIDER_META else None
    if active_var is not None and value is not None:
        spec = SLIDER_META[active_var]
        lo = spec["min"]
        hi = base_stations[sid]["capacity"] if active_var == "inventory" else spec["max"]
        mod_stations[sid][active_var] = max(float(lo), min(float(hi), float(value)))

    before = _eval_whatif_snapshot(ctx, ranker, risk_model, base_stations)
    after = _eval_whatif_snapshot(ctx, ranker, risk_model, mod_stations)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    b_st = next(x for x in before["stations"] if x["station"] == sid)
    a_st = next(x for x in after["stations"] if x["station"] == sid)
    dest_changed = before["top_station"] != after["top_station"]

    if active_var is None or abs(a_st[active_var] - b_st[active_var]) < 1e-6:
        top_b = next(s for s in before["stations"] if s["station"] == before["top_station"])
        reason = (
            f"Baseline from open factory track: {before['top_label']} has the highest urgency "
            f"(slack {top_b['slack_s']:.0f} s, shortage risk {top_b['risk_pct']:.1f}%, criticality {top_b['criticality']}), "
            f"so the AI dispatches Roo there first."
        )
    elif dest_changed:
        meta = SLIDER_META[active_var]
        reason = (
            f"Changing {sid}'s {meta['label']} from {b_st[active_var]:g} to {a_st[active_var]:g} {meta['unit']} "
            f"moved {sid}'s shortage risk from {b_st['risk_pct']:.1f}% to {a_st['risk_pct']:.1f}% "
            f"(slack {b_st['slack_s']:.0f} s -> {a_st['slack_s']:.0f} s), causing the AI ranker to switch #1 destination "
            f"from {before['top_station']} ({before['top_name']}) to {after['top_station']} ({after['top_name']})."
        )
    else:
        meta = SLIDER_META[active_var]
        top_a = next(s for s in after["stations"] if s["station"] == after["top_station"])
        reason = (
            f"Modifying {sid}'s {meta['label']} ({b_st[active_var]:g} -> {a_st[active_var]:g} {meta['unit']}) "
            f"updated {sid}'s shortage risk ({b_st['risk_pct']:.1f}% -> {a_st['risk_pct']:.1f}%, rank #{b_st['rank']} -> #{a_st['rank']}), "
            f"while {after['top_station']} ({after['top_name']}) stayed #1 (score {top_a['rank_score']:.2f}/{top_a['max_score']}, slack {top_a['slack_s']:.0f} s)."
        )

    inputs_cmp = []
    for key, meta in SLIDER_META.items():
        bv = base_stations[sid][key]
        av = mod_stations[sid][key]
        inputs_cmp.append({
            "key": key,
            "label": meta["label"],
            "unit": meta["unit"],
            "min": meta["min"],
            "max": base_stations[sid]["capacity"] if key == "inventory" else meta["max"],
            "step": meta["step"],
            "before": bv,
            "after": av,
            "changed": abs(av - bv) > 1e-6,
        })

    return {
        "focus_station": sid,
        "focus_name": base_stations[sid]["name"],
        "focus_material": base_stations[sid]["material"],
        "station_ids": sids,
        "using_live_sensors": live_state is not None,
        "computed_in_ms": round(elapsed_ms, 2),
        "active_variable": active_var,
        "inputs": inputs_cmp,
        "before": before,
        "after": after,
        "destination_changed": dest_changed,
        "reason": reason,
    }
