"""Carkaroo AI: the model trained in the Colab notebook, plugged into the live system.

What it adds to the existing brain
    forecast   for every station bin: when will it be empty? (P20 / P50 / P80, in seconds)
    risk       probability that the bin runs empty before a box requested now arrives
    ordering   which request the car serves first, chosen by the lowest EXPECTED LOSS:
               sum over stations of  (stoppage seconds) x (damage per minute)  averaged over the forecast range

The model files live in models/carkaroo/ (copied from the Colab export):
    carkaroo_bundle.joblib, carkaroo_core.py, carkaroo_brain.py, model_card.json

Real route times come from the factory map (agv_brain.simulator.job_leg), so the ordering uses the car's real
position, turns, pickup and drop times. Everything is in seconds and units, like the rest of the package.
"""

from __future__ import annotations

import itertools
import sys
from collections import deque
from pathlib import Path

import numpy as np

from agv_brain.models import ROOT, CarState, FactoryState, Job
from agv_brain.simulator import Context, job_leg

MODEL_DIR = ROOT / "models" / "carkaroo"
PLAN_LEN = 400              # the model looks this many steps ahead in the production plan
STEPS_PER_DEPL = 160        # the model's time grid: one step = (time a full bin lasts) / 160. Do not change (trained this way).
GRID_POINTS = 64            # how many grid points of history are given to the model


class CarkarooAI:
    def __init__(self, ctx: Context, model_dir: str | Path = MODEL_DIR, damage_per_criticality: float = 10.0,
                 max_candidates: int = 6, refill_jump: float = 3.0, view_every_s: float = 2.0):
        """damage_per_criticality: cost of one minute of stoppage at a station of criticality 1 (any currency).
        A station of criticality 3 costs three times as much. These are the numbers the factory must supply."""
        model_dir = Path(model_dir)
        bundle = model_dir / "carkaroo_bundle.joblib"
        if not bundle.exists():
            raise FileNotFoundError(f"{bundle} not found: copy the Colab export into models/carkaroo/")
        if str(model_dir) not in sys.path:
            sys.path.insert(0, str(model_dir))
        from carkaroo_brain import CarkarooBrain           # the exact code that was tested in the notebook
        self.brain = CarkarooBrain.load(bundle)
        self.ctx = ctx
        self.damage = damage_per_criticality
        self.max_candidates = max_candidates
        self.refill_jump = refill_jump
        self.view_every_s = view_every_s
        self._hist: dict[tuple[str, str], deque] = {}      # (station, material) -> recent (time_s, stock)
        self._plan = np.ones(PLAN_LEN)                      # no production plan yet: "usage as usual"
        self._view: dict[tuple[str, str], dict] = {}
        self._view_t = -1e9

    # -- feeding it ------------------------------------------------------------------

    def observe(self, station: str, material: str, t_s: float, stock: float) -> None:
        """Call for every load-cell reading (the controller does it in on_stock)."""
        d = self._hist.setdefault((station, material), deque(maxlen=2000))
        if d and stock - d[-1][1] > self.refill_jump:       # a delivery: the old readings no longer describe the bin
            d.clear()
        d.append((float(t_s), float(stock)))

    # -- building the model's input --------------------------------------------------

    def _dt(self, station: str, material: str) -> float | None:
        sm = self.ctx.settings.stations[station].materials[material]       # configured (nominal) values
        if sm.rate_per_min <= 0:
            return None
        return sm.capacity / (sm.rate_per_min / 60.0) / STEPS_PER_DEPL

    def _readings(self, key: tuple[str, str], now: float, dt: float) -> np.ndarray | None:
        """The history on the regular time grid the model was trained on (last value carried forward)."""
        h = self._hist.get(key)
        if not h:
            return None
        ts = np.array([x[0] for x in h]); vs = np.array([x[1] for x in h])
        t0 = max(ts[0], now - (GRID_POINTS - 1) * dt)
        n = int(np.floor((now - t0) / dt)) + 1
        grid = now - dt * np.arange(n - 1, -1, -1)
        r = vs[np.clip(np.searchsorted(ts, grid, side="right") - 1, 0, len(ts) - 1)]
        if len(r) < 3:                                      # too little history: the model then trusts the plan
            r = np.concatenate([np.full(3 - len(r), r[0]), r])
        return r

    def _bin(self, state: FactoryState, sid: str, mid: str, now: float, leg_s: float) -> dict | None:
        dt = self._dt(sid, mid)
        readings = self._readings((sid, mid), now, dt) if dt else None
        if readings is None:
            return None
        nominal = self.ctx.settings.stations[sid].materials[mid]
        st = state.stations[sid]
        return dict(id=f"{sid}/{mid}", material=mid, readings=readings, since=0, dt_s=dt, capacity=nominal.capacity,
                    rate_per_min=nominal.rate_per_min, plan_path=self._plan, to_shift_s=1e9,
                    cost_per_min=st.criticality * self.damage,
                    dist_m=leg_s / 1.05)          # with speed 1 m/s and no handling time the model's trip time equals leg_s

    def _leg_s(self, car: CarState, material: str, station: str) -> float | None:
        probe = Job(id="probe", material=material, station=station, rack=self.ctx.settings.materials[material].rack,
                    stock=0, rate_per_s=0, safety_stock=0, criticality=1, wait_s=0)
        try:
            return job_leg(self.ctx, car, probe).duration_s
        except ValueError:                                  # blocked line: not reachable right now
            return None

    def _assess(self, state: FactoryState, keys: list[tuple[str, str]], now: float) -> dict[tuple[str, str], dict]:
        """Forecast + risk for these (station, material) pairs, grouped by material (the box size is per material)."""
        out: dict[tuple[str, str], dict] = {}
        for mid in {m for _, m in keys}:
            bins, bkeys = [], []
            for sid, m in keys:
                if m != mid:
                    continue
                leg_s = self._leg_s(state.car, mid, sid)
                b = self._bin(state, sid, mid, now, leg_s) if leg_s is not None else None
                if b:
                    bins.append(b); bkeys.append((sid, m))
            if not bins:
                continue
            fleet = dict(speed_m_s=1.0, handling_s=0.0, box_qty=float(self.ctx.settings.materials[mid].delivery_qty))
            for key, a in zip(bkeys, self.brain.assess(bins, fleet)):
                out[key] = a
        return out

    # -- what the dashboard shows ----------------------------------------------------

    def view(self, state: FactoryState, now: float) -> dict[tuple[str, str], dict]:
        """Per bin: risk %, alarm flag and the time-to-empty range. Refreshed every `view_every_s` seconds."""
        if now - self._view_t >= self.view_every_s:
            keys = [(sid, mid) for sid, st in state.stations.items() for mid in st.materials]
            self._view = {k: dict(risk=round(a["risk"], 3), alarm=a["alarm"], empty_p20_s=round(a["tte_p20_s"], 1),
                                  empty_p50_s=round(a["tte_p50_s"], 1), empty_p80_s=round(a["tte_p80_s"], 1))
                          for k, a in self._assess(state, keys, now).items()}
            self._view_t = now
        return self._view

    # -- the decision ----------------------------------------------------------------

    def order(self, jobs: list[Job], state: FactoryState) -> tuple[list[Job], list[str]]:
        """The jobs in the order that minimises the expected loss, and the reasons in plain words."""
        now, car = state.now_s, state.car
        assessed = self._assess(state, [(j.station, j.material) for j in jobs], now)
        usable = [j for j in jobs if (j.station, j.material) in assessed]
        rest = [j for j in jobs if j not in usable]           # no history yet / unreachable: served after the others
        if len(usable) < 2:
            ordered = usable + rest
            return ordered, ([f"Only one station with usable data: {usable[0].station}."] if usable else [])
        w = self.brain.b["weights"]
        T = {j.id: [assessed[(j.station, j.material)][k] for k in ("tte_p20_s", "tte_p50_s", "tte_p80_s")] for j in usable}
        cost_s = {j.id: j.criticality * self.damage / 60.0 for j in usable}
        cands = sorted(usable, key=lambda j: T[j.id][0])[:self.max_candidates]
        tail = [j for j in sorted(usable, key=lambda j: T[j.id][0]) if j not in cands]

        legs: dict[tuple, object] = {}
        def leg(s: CarState, j: Job):
            k = (s.node, s.heading, j.rack, j.station)
            if k not in legs:
                legs[k] = job_leg(self.ctx, s, j)
            return legs[k]

        best, best_loss, by_first = None, float("inf"), {}
        for perm in itertools.permutations(cands):
            t, s, total = 0.0, car, 0.0
            try:
                for j in perm:
                    lg = leg(s, j)
                    t += lg.duration_s; s = lg.end
                    total += cost_s[j.id] * sum(wi * max(0.0, t - Tq) for Tq, wi in zip(T[j.id], w))
            except ValueError:
                continue
            total += 1e-6 * t                                 # equal losses: prefer the faster plan
            if total < by_first.get(perm[0].id, float("inf")):
                by_first[perm[0].id] = total
            if total < best_loss:
                best, best_loss = list(perm), total
        if best is None:                                      # nothing routable: keep the order we were given
            return usable + rest, []
        first = best[0]; a = assessed[(first.station, first.material)]
        name = self.ctx.settings.stations[first.station].name
        reasons = [f"Carkaroo: {first.material} to {first.station} ({name}) first. It is expected to run empty in about "
                   f"{a['tte_p50_s'] / 60:.1f} min (likely {a['tte_p20_s'] / 60:.1f} to {a['tte_p80_s'] / 60:.1f} min); "
                   f"shortage risk {a['risk']:.0%}; a stoppage there costs {first.criticality * self.damage:.0f} per minute."]
        by_id = {j.id: j for j in cands}
        for jid, loss in sorted(by_first.items(), key=lambda kv: kv[1]):
            if jid != first.id:
                o = by_id[jid]
                reasons.append(f"If {o.material} to {o.station} went first instead, the expected loss would be "
                               f"{loss - best_loss:+.1f} higher.")
        return best + tail + rest, reasons
