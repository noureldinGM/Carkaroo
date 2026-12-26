"""The controller: runs the AI brain on live messages from the factory.

    station stock readings ──> forecaster ──> need detector ──> requests
    car status / events    ──> where the car is, what it is doing
    car idle + requests    ──> Dispatcher.decide() ──> task sent to the car
    obstacle               ──> wait ──> block the line and re-route
    every half second      ──> publish the AI's view (factory/ai/state) for the dashboard

The same controller runs with simulated devices (MemoryBus) or real hardware
(MqttBus + Mosquitto). It only uses messages, so it cannot tell the difference.
"""

from __future__ import annotations

import itertools
import threading
import time
from collections import deque
from dataclasses import dataclass, replace

from agv_brain import protocol as P
from agv_brain.bus import Clock
from agv_brain.dispatcher import Dispatcher
from agv_brain.evaluation import ResponseTimeLogger
from agv_brain.eventlog import EventLog
from agv_brain.factory_map import HEADINGS, Route, opposite
from agv_brain.forecaster import ConsumptionForecaster
from agv_brain.models import CarState, FactoryState, Job, Request, initial_state
from agv_brain.need_detector import detect_needs, fmt_s


@dataclass
class ActiveTask:
    task_id: int
    kind: str                     # "delivery" or "charge"
    request: Request | None
    job: Job | None
    legs: list[Route]
    leg: int = 0
    node_index: int = 0           # index in legs[leg].path of the last node reached
    node_time: float = 0.0        # sim time the last node was reached
    sent_s: float = 0.0
    blocked_since: float | None = None
    waiting_action: bool = False  # at the end of a leg, lifting / lowering


class Controller:
    def __init__(self, bus, dispatcher: Dispatcher, clock: Clock, car_id: str = "AGV-1",
                 log: EventLog | None = None, period_s: float = 0.5, preview_every_s: float = 1.5,
                 swap_turns: bool = False):
        self.bus, self.dispatcher, self.clock = bus, dispatcher, clock
        self.ctx = dispatcher.ctx
        self.car_id, self.log, self.period_s = car_id, log, period_s
        self.preview_every_s = preview_every_s
        self.swap_turns = swap_turns
        s = self.ctx.settings
        self.state: FactoryState = initial_state(s, CarState(s.car.dock, s.car.start_heading, 100.0))
        self.forecaster = ConsumptionForecaster()
        self.requests: dict[str, Request] = {}
        self.active: ActiveTask | None = None
        self.car_mode, self.car_seen = "OFFLINE", -1e9
        self.car_ir: list[int] | None = None
        self.car_black_level: int | None = None
        self.recovery: dict | None = None
        self._recovery_seq = itertools.count(1)
        self._recover_grace_until = 0.0
        self._active_cmd_wall = 0.0
        self._idle_desync_hits = 0
        self._ids = itertools.count(1)
        self.stats = dict(deliveries=0, decisions=0, reroutes=0, obstacles=0, charges=0,
                          optimizer_agrees=0, regret=0.0, best_cost=0.0)
        self.stopped_s: dict[tuple[str, str], float] = {}
        self._last_reading: dict[tuple[str, str], tuple[float, float]] = {}
        self.blocked_at: dict[frozenset, float] = {}
        self.alerts: deque = deque(maxlen=10)
        self._alert_seen: dict[str, float] = {}
        self.events: deque = deque(maxlen=25)
        self.decision: dict | None = None
        self.response_log = ResponseTimeLogger(maxlen=100)
        self._pending_req_meta: dict | None = None
        self._last_preview = 0.0
        self._lock = threading.RLock()
        self._stop = threading.Event()

        bus.subscribe(P.station_stock("+"), self.on_stock)
        bus.subscribe(P.car_status(car_id), self.on_status)
        bus.subscribe(P.car_event(car_id), self.on_event)
        bus.subscribe(P.AI_REQUEST, self.on_manual_request)
        bus.subscribe(P.WAREHOUSE_REFILL, self.on_refill)
        self._thread = threading.Thread(target=self._loop, name="controller", daemon=True)
        self._thread.start()

    # -- helpers ---------------------------------------------------------------

    def _event(self, text: str, type_: str = "info", **details) -> None:
        now = self.clock.now()
        self.events.appendleft({"ts": round(now, 1), "type": type_, "text": text})
        if self.log:
            self.log.event(now, "controller", type_, {"text": text, **details})

    def _alert(self, text: str) -> None:
        now = self.clock.now()
        if now - self._alert_seen.get(text, -1e9) < 60:   # same alert at most once a minute
            return
        self._alert_seen[text] = now
        self.alerts.appendleft({"ts": round(now, 1), "text": text})
        self.bus.publish(P.AI_ALERTS, {"ts": round(now, 1), "text": text}, qos=1)
        if self.log:
            self.log.event(now, "controller", "alert", {"text": text})

    def _label(self, material: str, station: str) -> str:
        return f"{material} -> {station} ({self.ctx.settings.stations[station].name})"

    def _suggested_location(self) -> tuple[dict, str]:
        """Best guess of where the car stopped (edge if mid-segment, else last node)."""
        car = self.state.car
        a = self.active
        if a:
            route = a.legs[a.leg]
            if a.node_index < len(route.path) - 1 and not a.waiting_action:
                frm, to = route.path[a.node_index], route.path[a.node_index + 1]
                heading = self.ctx.fmap.neighbors(frm)[to][0]
                return {"kind": "edge", "from": frm, "to": to}, heading
        return {"kind": "node", "node": car.node}, car.heading

    def _open_recovery(self, reason: str, source: str = "error") -> dict:
        now = self.clock.now()
        loc, heading = self._suggested_location()
        a = self.active
        task_info = None
        if a:
            route = a.legs[a.leg]
            task_info = {
                "task_id": a.task_id,
                "kind": a.kind,
                "leg": a.leg,
                "total_legs": len(a.legs),
                "goal": route.path[-1],
                "material": a.job.material if a.job else None,
                "station": a.job.station if a.job else None,
            }
        rec = {
            "id": next(self._recovery_seq),
            "ts": round(now, 1),
            "reason": str(reason),
            "source": source,
            "suggested_location": loc,
            "suggested_heading": heading,
            "task": task_info,
            "legacy_firmware": self.car_ir is None,
        }
        self.recovery = rec
        return rec

    def pause_for_recovery(self, reason: str = "Operator paused car to fix position") -> dict:
        """Stop the car and open recovery mode while preserving the active lap."""
        with self._lock:
            self.bus.publish(P.car_cmd(self.car_id), {"type": "stop"}, qos=1)
            rec = self._open_recovery(reason, source="manual")
            self._event("Car paused for manual position & IR recovery", "recover")
            self.bus.publish(P.AI_STATE, self.snapshot(self.clock.now()), retain=True)
            return dict(rec)

    def recover_car(
        self,
        location: dict,
        heading: str,
        ir_state: str = "auto",
        black_level: int | None = None,
        action: str = "continue",
    ) -> dict:
        """Apply operator-verified car position, heading, and IR state, then resume or park IDLE."""
        with self._lock:
            now = self.clock.now()
            fmap = self.ctx.fmap
            if heading not in HEADINGS:
                raise ValueError("Choose a valid heading: N, E, S, or W.")
            if ir_state not in ("auto", "on_node", "on_line", "left", "right", "lost"):
                raise ValueError("Choose a valid IR sensor state.")
            if black_level is not None and black_level not in (0, 1):
                raise ValueError("IR black level must be 0 or 1.")
            if action not in ("continue", "abort"):
                raise ValueError("Recovery action must be 'continue' or 'abort'.")
            if not isinstance(location, dict):
                raise ValueError("Provide the car's location.")

            kind = location.get("kind")
            if kind == "node":
                node = location.get("node")
                if not isinstance(node, str) or node not in fmap.nodes:
                    raise ValueError("Choose a known node on this track.")
                loc_label = node
                car_node = node
            elif kind == "edge":
                frm, to = location.get("from"), location.get("to")
                if not (isinstance(frm, str) and isinstance(to, str) and to in fmap.neighbors(frm)):
                    raise ValueError("Choose a valid track segment between two connected nodes.")
                h_ab = fmap.neighbors(frm)[to][0]
                h_ba = opposite(h_ab)
                if heading not in (h_ab, h_ba):
                    raise ValueError(f"On segment {frm}-{to}, heading must be {h_ab} or {h_ba}.")
                car_node = frm if heading == h_ab else to
                loc_label = f"{frm}-{to}"
            else:
                raise ValueError("Location kind must be 'node' or 'edge'.")

            self.state.car = CarState(car_node, heading, self.state.car.battery_pct)
            if black_level in (0, 1):
                self.car_black_level = int(black_level)

            use_native = self.car_ir is not None
            a = self.active

            if action == "abort" or a is None:
                self.active = None
                self.recovery = None
                self._recover_grace_until = time.monotonic() + 2.5
                if use_native:
                    self.bus.publish(
                        P.car_cmd(self.car_id),
                        P.recover_message(mode="idle", ir_state=ir_state, black_level=black_level),
                        qos=1,
                    )
                else:
                    self.bus.publish(P.car_cmd(self.car_id), {"type": "stop"}, qos=1)
                self.car_mode = "IDLE"
                self._event(f"Car resynced at {loc_label} ({heading}) -> IDLE", "recover")
                self.bus.publish(P.AI_STATE, self.snapshot(now), retain=True)
                return {"mode": "idle", "node": car_node, "heading": heading, "native": use_native}

            # Continue active lap from corrected position & heading
            goal = a.legs[a.leg].path[-1]
            if kind == "node":
                new_route = fmap.route(location["node"], goal, heading)
            else:
                new_route = fmap.route_from_edge(location["from"], location["to"], heading, goal)

            a.legs[a.leg] = new_route
            a.node_index = 0
            a.node_time = now
            a.blocked_since = None
            a.waiting_action = len(new_route.path) == 1

            if a.kind == "charge":
                legs_spec = [{"to": goal, "commands": new_route.commands, "action": "CHARGE"}]
            else:
                if a.leg == 0 and len(a.legs) >= 2:
                    a.legs[1] = fmap.route(a.job.rack, a.job.station, new_route.end_heading)
                    legs_spec = [
                        {"to": a.job.rack, "commands": a.legs[0].commands, "action": "LIFT"},
                        {"to": a.job.station, "commands": a.legs[1].commands, "action": "LOWER"},
                    ]
                else:
                    legs_spec = [
                        {"to": a.job.station, "commands": a.legs[a.leg].commands, "action": "LOWER"},
                    ]

            if use_native:
                cmd_msg = P.recover_message(
                    a.task_id,
                    mode="continue",
                    leg=a.leg,
                    material=a.job.material if a.job else None,
                    legs=legs_spec,
                    ir_state=ir_state,
                    black_level=black_level,
                    swap_turns=self.swap_turns,
                )
                self.bus.publish(P.car_cmd(self.car_id), cmd_msg, qos=1)
            else:
                # Backward-compatible fallback for firmware flashed before native `recover`
                new_tid = next(self._ids)
                a.task_id = new_tid
                self.bus.publish(P.car_cmd(self.car_id), {"type": "stop"}, qos=1)
                if a.kind == "charge":
                    self.bus.publish(
                        P.car_cmd(self.car_id),
                        P.charge_message(new_tid, new_route, swap_turns=self.swap_turns),
                        qos=1,
                    )
                elif a.leg == 0 and len(a.legs) >= 2:
                    self.bus.publish(
                        P.car_cmd(self.car_id),
                        P.task_message(new_tid, a.job, a.legs[0], a.legs[1], swap_turns=self.swap_turns),
                        qos=1,
                    )
                else:
                    # Legacy firmware executes a 1-leg task as leg 0; align controller's leg slot to 0
                    a.legs = [new_route]
                    a.leg = 0
                    self.bus.publish(
                        P.car_cmd(self.car_id),
                        {
                            "type": "task",
                            "task_id": new_tid,
                            "material": a.job.material,
                            "legs": [{
                                "to": a.job.station,
                                "commands": P.wire_commands(new_route.commands, self.swap_turns),
                                "action": "LOWER",
                            }],
                        },
                        qos=1,
                    )

            self.recovery = None
            self._recover_grace_until = time.monotonic() + 2.5
            self._active_cmd_wall = time.monotonic()
            self._idle_desync_hits = 0
            self.car_mode = "DRIVING"
            self._event(
                f"Recovered at {loc_label} ({heading}, IR {ir_state}) -> continuing to {goal}",
                "recover",
            )
            self.bus.publish(P.AI_STATE, self.snapshot(now), retain=True)
            return {
                "mode": "continue",
                "task_id": a.task_id,
                "leg": a.leg,
                "goal": goal,
                "path": list(new_route.path),
                "commands": list(new_route.commands),
                "native": use_native,
            }

    # -- incoming messages -----------------------------------------------------

    def on_stock(self, topic: str, msg: dict) -> None:
        t_arr_wall = time.time()
        t_arr_perf = time.perf_counter()
        station = topic.rsplit("/", 2)[-2]
        material = msg.get("material")
        with self._lock:
            st = self.state.stations.get(station)
            if st is None or material not in st.materials:
                return
            now = self.clock.now()
            stock = float(msg["stock"])
            key = (station, material)
            last = self._last_reading.get(key)
            if last and last[1] <= 0:
                self.stopped_s[key] = self.stopped_s.get(key, 0.0) + (now - last[0])
            self._last_reading[key] = (now, stock)
            sm = st.materials[material]
            sm.stock = stock
            self.forecaster.update(station, material, now, stock)
            if self.dispatcher.carkaroo:
                self.dispatcher.carkaroo.observe(station, material, now, stock)
            base = self.ctx.settings.stations[station].materials[material].rate_per_min
            sm.rate_per_min = self.forecaster.rate_per_min(station, material, base)
            if self.log:
                self.log.reading(now, station, material, stock)
            # In real-time sessions (scale <= 10x), immediately evaluate newly triggered station needs
            # so Test 2 captures pure arrival -> AI decision latency with zero tick-polling wait.
            horizon_s = self.ctx.settings.automation.horizon_s
            near_need = stock <= sm.safety_stock + (sm.rate_per_min / 60.0) * horizon_s * 1.25
            if self.clock.scale <= 10.0 and near_need and not self._is_open(station, material):
                self._detect(now, arrival=(t_arr_wall, t_arr_perf, "live-sensor"))
                if self._pending_req_meta is not None:
                    if self.active is None and self.recovery is None and self.car_mode == "IDLE" and now - self.car_seen < 5:
                        self._dispatch(now)
                    else:
                        self._preview(now)

    def on_status(self, topic: str, msg: dict) -> None:
        with self._lock:
            self.car_mode = msg.get("state", "IDLE")
            # OFFLINE comes from the car's MQTT "last will" (or a stopped simulation)
            self.car_seen = -1e9 if self.car_mode == "OFFLINE" else self.clock.now()
            if "battery" in msg:
                self.state.car = replace(self.state.car, battery_pct=float(msg["battery"]))
            ir = msg.get("ir")
            if isinstance(ir, list) and len(ir) == 3:
                self.car_ir = [1 if x else 0 for x in ir]
            if msg.get("black_level") in (0, 1):
                self.car_black_level = int(msg["black_level"])
            if self.car_mode == "ERROR" and self.recovery is None and time.monotonic() >= self._recover_grace_until:
                self._open_recovery("Car stopped in ERROR state (IR / line tracking issue)", source="error")
            elif self.active is not None and self.recovery is None:
                msg_tid = msg.get("task_id")
                now_wall = time.monotonic()
                if (self.car_mode == "IDLE" and msg_tid != self.active.task_id
                        and now_wall >= self._recover_grace_until
                        and now_wall - self._active_cmd_wall >= 2.5):
                    self._idle_desync_hits += 1
                    if self._idle_desync_hits >= 2:
                        self._idle_desync_hits = 0
                        reason = (f"Car stopped in IDLE without active Task #{self.active.task_id} "
                                  "(missed command, reset, or IR stop). Confirm its position & IR state to continue.")
                        self._alert(reason)
                        self._event(reason, "error")
                        self._open_recovery(reason, source="desync")
                else:
                    self._idle_desync_hits = 0

    def on_event(self, topic: str, msg: dict) -> None:
        with self._lock:
            now = self.clock.now()
            a = self.active
            kind = msg.get("type")
            if kind == "error":
                reason = msg.get("reason", "unknown")
                self._alert(f"Car error: {reason}")
                self._event(f"Car stopped: {reason}", "error")
                self._open_recovery(reason, source="error")
                return
            if a is None or msg.get("task_id") != a.task_id:
                return
            if kind == "node":
                leg = int(msg.get("leg", a.leg))
                route = a.legs[leg]
                idx = int(msg["node_index"])
                if not 0 < idx < len(route.path):
                    reason = (f"Car reported node {idx}, but the route has {len(route.path) - 1}. "
                              "Stopped to verify its position.")
                    self._alert(reason)
                    self._event(reason, "error")
                    self.bus.publish(P.car_cmd(self.car_id), {"type": "stop"}, qos=1)
                    self._open_recovery(reason, source="mismatch")
                    return
                node, prev = route.path[idx], route.path[idx - 1]
                heading = self.ctx.fmap.neighbors(prev)[node][0]
                self.state.car = CarState(node, heading, self.state.car.battery_pct)
                a.leg, a.node_index, a.node_time = leg, idx, now
                a.waiting_action = idx == len(route.path) - 1
            elif kind == "done":
                action = msg.get("action")
                # MQTT QoS 1 is "at least once": ignore a repeated done for a leg already finished
                if action in ("LIFT", "LOWER") and int(msg.get("leg", a.leg)) != a.leg:
                    return
                if action == "LIFT":
                    qty = self.ctx.settings.materials[a.job.material].delivery_qty
                    self.state.warehouse[a.job.material] -= qty
                    a.leg, a.node_index, a.node_time, a.waiting_action = 1, 0, now, False
                    self._event(f"Picked up {a.job.material} at {a.job.rack}", "pickup")
                elif action == "LOWER":
                    qty = self.ctx.settings.materials[a.job.material].delivery_qty
                    sm = self.state.stations[a.job.station].materials[a.job.material]
                    sm.stock += qty  # the load cell will confirm it with its next reading
                    self.stats["deliveries"] += 1
                    took = now - a.sent_s
                    self._event(f"Delivered {qty} {a.job.material} to {a.job.station} "
                                f"({fmt_s(took)} after the order)", "delivered", took_s=round(took, 1))
                    self.active = None
                elif action == "CHARGE":
                    self._event("At the dock: charging", "charging")
                    self.active = None
            elif kind == "obstacle":
                a.blocked_since = now
                self.stats["obstacles"] += 1
                route = a.legs[a.leg]
                edge = route.path[a.node_index:a.node_index + 2]
                self._event(f"Obstacle between {' and '.join(edge)}: car stopped", "obstacle")
                self._alert(f"Obstacle on the line {'-'.join(edge)}. Waiting "
                            f"{fmt_s(self.ctx.settings.automation.obstacle_wait_s)} before re-routing.")
            elif kind == "clear":
                if a.blocked_since is not None:
                    a.blocked_since = None
                    self.bus.publish(P.car_cmd(self.car_id), {"type": "resume", "task_id": a.task_id}, qos=1)
                    self._event("Obstacle cleared: car continues", "clear")

    def on_manual_request(self, topic: str, msg: dict) -> None:
        t_arr_wall = time.time()
        t_arr_perf = time.perf_counter()
        with self._lock:
            material, station = msg.get("material"), msg.get("station")
            st = self.state.stations.get(station)
            if st is None or material not in st.materials:
                self._alert(f"Manual request ignored: {station} does not use {material}.")
                return
            if self._is_open(station, material):
                self._alert(f"{material} for {station} is already requested.")
                return
            now = self.clock.now()
            r = Request(f"manual-{material}@{station}-{now:.0f}", material, station, now)
            self.requests[r.id] = r
            self._pending_req_meta = {
                "label": self._label(material, station),
                "source": "live-manual",
                "t_req_wall": t_arr_wall,
                "t_req_perf": t_arr_perf,
            }
            self._event(f"Manual request: {self._label(material, station)}", "request")
            # Evaluate AI destination choice immediately upon request arrival (excluding car travel)
            if self.active is None and self.recovery is None and self.car_mode == "IDLE" and now - self.car_seen < 5:
                self._dispatch(now)
            else:
                self._preview(now)

    def on_refill(self, topic: str, msg: dict) -> None:
        """The warehouse has no sensor: a person reports a refill (the dashboard button).
        Without "units" the rack goes back to its full stock from config/materials.yaml."""
        with self._lock:
            m = msg.get("material")
            material = self.ctx.settings.materials.get(m)
            if material is None:
                self._alert(f"Refill ignored: unknown material {m}.")
                return
            try:
                units = int(msg.get("units", material.warehouse_stock))
            except (TypeError, ValueError):
                self._alert(f"Refill ignored: bad number of units for {m}.")
                return
            self.state.warehouse[m] = max(0, units)
            box = material.delivery_qty
            self._event(f"Warehouse refilled: {units} {m} ({units // box} boxes)", "refill")

    def _is_open(self, station: str, material: str) -> bool:
        if any(r.station == station and r.material == material for r in self.requests.values()):
            return True
        a = self.active
        return bool(a and a.job and a.job.station == station and a.job.material == material)

    # -- the loop --------------------------------------------------------------

    def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                self.tick()
            except Exception as exc:
                print(f"[controller] tick error: {exc!r}")
            time.sleep(self.period_s)

    def tick(self) -> None:
        with self._lock:
            now = self.clock.now()
            self.state.now_s = now
            self._expire_blocks(now)
            if self.recovery is None:
                self._handle_obstacle(now)
                self._check_stall(now)
            self._detect(now)
            if self.active is None and self.recovery is None and self.car_mode == "IDLE" and now - self.car_seen < 5:
                self._dispatch(now)
            elif self.requests and (self._pending_req_meta is not None
                                    or time.monotonic() - self._last_preview > self.preview_every_s):
                self._preview(now)
            self.bus.publish(P.AI_STATE, self.snapshot(now), retain=True)

    def _expire_blocks(self, now: float) -> None:
        for edge, t in list(self.blocked_at.items()):
            if now - t > self.ctx.settings.automation.block_expiry_s:
                self.ctx.fmap.unblock_edge(*edge)
                del self.blocked_at[edge]
                self._event(f"Line {'-'.join(sorted(edge))} will be tried again", "unblock")

    def _handle_obstacle(self, now: float) -> None:
        a = self.active
        if a is None or a.blocked_since is None:
            return
        if now - a.blocked_since < self.ctx.settings.automation.obstacle_wait_s:
            return
        route = a.legs[a.leg]
        last, nxt = route.path[a.node_index], route.path[a.node_index + 1]
        try:
            new = self.ctx.fmap.reroute_from_edge(last, nxt, route.path[-1])
        except ValueError:
            # no way around: forget the block (the car is still on that line) and keep waiting
            self.ctx.fmap.unblock_edge(last, nxt)
            a.blocked_since = now
            self._alert(f"No way around the obstacle on {last}-{nxt}. Please clear the line.")
            return
        self.blocked_at[frozenset((last, nxt))] = now
        a.legs[a.leg] = new
        a.node_index, a.node_time, a.blocked_since = 0, now, None
        self.stats["reroutes"] += 1
        self.bus.publish(P.car_cmd(self.car_id), P.reroute_message(a.task_id, a.leg, new, swap_turns=self.swap_turns), qos=1)
        self._event(f"Re-routed around {last}-{nxt}: {' > '.join(new.path[1:])}", "reroute")

    def _check_stall(self, now: float) -> None:
        """Detect when the car stays DRIVING on one segment far longer than possible (missed bar / stalled)."""
        a = self.active
        if (a is None or a.blocked_since is not None or a.waiting_action
                or self.car_mode != "DRIVING" or now - self.car_seen >= 5):
            return
        route = a.legs[a.leg]
        if a.node_index >= len(route.path) - 1:
            return
        frm, to = route.path[a.node_index], route.path[a.node_index + 1]
        _, length = self.ctx.fmap.neighbors(frm)[to]
        edge_s = self.ctx.fmap.turn_cost(route.commands[a.node_index]) + length / self.ctx.settings.car.speed_cm_s
        stall_limit = max(15.0, edge_s * 3.0 + 8.0, self.clock.scale * 2.0)
        elapsed = now - a.node_time
        if elapsed >= stall_limit:
            reason = (f"Car stalled on {frm}-{to} (no junction detected for {int(elapsed)} s). "
                      "Confirm its position & IR state to continue.")
            self.bus.publish(P.car_cmd(self.car_id), {"type": "stop"}, qos=1)
            self._alert(reason)
            self._event(reason, "error")
            self._open_recovery(reason, source="stall")

    def _detect(self, now: float, arrival: tuple[float, float, str] | None = None) -> None:
        open_reqs = list(self.requests.values())
        if self.active and self.active.request:
            open_reqs.append(self.active.request)
        report = detect_needs(self.ctx, self.state, open_reqs)
        added = []
        for need in report.needs:
            r = need.request
            if not self._is_open(r.station, r.material):
                self.requests[r.id] = r
                added.append(self._label(r.material, r.station))
                self._event(f"Needs {self._label(r.material, r.station)}: {need.reason}", "request")
        # Only log into Test 2 when triggered by an actual incoming device reading (`arrival` is set)
        if added and arrival is not None and self._pending_req_meta is None:
            t_wall, t_perf, src = arrival
            extra = f" [+{len(added) - 1} more]" if len(added) > 1 else ""
            self._pending_req_meta = {
                "label": added[0] + extra,
                "source": src,
                "t_req_wall": t_wall,
                "t_req_perf": t_perf,
            }
        for text in report.alerts:
            self._alert(text)

    def _decide(self, now: float):
        reqs = list(self.requests.values())
        meta = self._pending_req_meta
        self._pending_req_meta = None
        t_req_wall = meta["t_req_wall"] if meta else time.time()
        pre_ms = (time.perf_counter() - meta["t_req_perf"]) * 1000.0 if meta else 0.0
        decision = self.dispatcher.decide(self.state, reqs)
        # Pure AI response time: arrival -> forecaster -> need detector -> Dispatcher AI choice (excludes O(N!) explain)
        elapsed_ms = max(0.05, pre_ms + decision.ai_ms)
        t_dec_wall = t_req_wall + (elapsed_ms / 1000.0)
        jobs = [t.job for t in decision.tasks]
        msg = P.decision_message(self.ctx, decision, self.state.car, now, jobs, self.requests)
        msg["response_ms"] = round(elapsed_ms, 2)
        if meta and reqs:
            top = decision.first.job if decision.first else (jobs[0] if jobs else None)
            sel = self._label(top.material, top.station) if top else "Standby"
            self.response_log.record(
                request_label=meta["label"],
                selected=sel,
                queue_size=len(reqs),
                t_request_epoch=t_req_wall,
                t_decision_epoch=t_dec_wall,
                response_ms=elapsed_ms,
                source=meta["source"],
            )
        return decision, msg

    def _preview(self, now: float) -> None:
        """While the car is busy: show what the AI would choose next."""
        self._last_preview = time.monotonic()
        _, msg = self._decide(now)
        msg["preview"] = True
        self.decision = msg
        self.bus.publish(P.AI_DECISION, msg, retain=True)

    def _dispatch(self, now: float) -> None:
        if not self.requests:
            return
        decision, msg = self._decide(now)
        for text in decision.alerts:
            self._alert(text)
        if not decision.tasks and not decision.charge_first:
            # nothing can be served (e.g. the warehouse is empty): still show the dashboard why
            if time.monotonic() - self._last_preview > self.preview_every_s:
                self._last_preview = time.monotonic()
                msg["preview"] = True
                self.decision = msg
                self.bus.publish(P.AI_DECISION, msg, retain=True)
            return
        msg["preview"] = False
        self.decision = msg
        self.stats["decisions"] += 1
        self.stats["optimizer_agrees"] += int(msg["optimizer_agrees"])
        self.stats["regret"] = round(self.stats["regret"] + msg["regret"], 2)
        self.stats["best_cost"] = round(self.stats["best_cost"] + (msg["best_cost"] or 0.0), 2)
        self.bus.publish(P.AI_DECISION, msg, retain=True)
        if self.log:
            self.log.decision(now, msg)
        task_id = next(self._ids)
        if decision.charge_first:
            route = decision.charge_route
            self.active = ActiveTask(task_id, "charge", None, None, [route], sent_s=now, node_time=now)
            self._active_cmd_wall = time.monotonic()
            self._idle_desync_hits = 0
            self.stats["charges"] += 1
            self.bus.publish(P.car_cmd(self.car_id), P.charge_message(task_id, route, swap_turns=self.swap_turns), qos=1)
            self._event(f"Battery low: going to {route.path[-1]} to charge", "charge")
            return
        t = decision.first
        request = self.requests.pop(t.job.id)
        self.active = ActiveTask(task_id, "delivery", request, t.job, [t.to_rack, t.to_station],
                                 sent_s=now, node_time=now)
        self._active_cmd_wall = time.monotonic()
        self._idle_desync_hits = 0
        self.bus.publish(P.car_cmd(self.car_id),
                         P.task_message(task_id, t.job, t.to_rack, t.to_station, swap_turns=self.swap_turns), qos=1)
        why = decision.reasons[0] if decision.reasons else ""
        self._event(f"Task {task_id}: {self._label(t.job.material, t.job.station)} first. {why}", "task",
                    task_id=task_id)

    # -- what the dashboard sees -------------------------------------------------

    def snapshot(self, now: float | None = None) -> dict:
        with self._lock:
            now = self.clock.now() if now is None else now
            car = self.state.car
            task = None
            a = self.active
            if a:
                route = a.legs[a.leg]
                edge, progress = None, 0.0
                if a.node_index < len(route.path) - 1 and not a.waiting_action:
                    frm, to = route.path[a.node_index], route.path[a.node_index + 1]
                    if a.blocked_since is None and self.recovery is None:
                        heading, length = self.ctx.fmap.neighbors(frm)[to]
                        edge_s = (self.ctx.fmap.turn_cost(route.commands[a.node_index])
                                  + length / self.ctx.settings.car.speed_cm_s)
                        progress = min(0.97, max(0.0, (now - a.node_time) / max(edge_s, 0.1)))
                    else:
                        progress = 0.5
                    edge = [frm, to]
                task = {"task_id": a.task_id, "kind": a.kind,
                        "material": a.job.material if a.job else None,
                        "station": a.job.station if a.job else None,
                        "leg": a.leg, "node_index": a.node_index,
                        "legs": [P.route_dict(r) for r in a.legs],
                        "edge": edge, "edge_progress": round(progress, 3),
                        "blocked": a.blocked_since is not None, "waiting_action": a.waiting_action,
                        "age_s": round(now - a.sent_s, 1)}
            ai = self.dispatcher.carkaroo.view(self.state, now) if self.dispatcher.carkaroo else {}
            stations = {}
            for sid, st in self.state.stations.items():
                mats = {}
                for mid, sm in st.materials.items():
                    rate = sm.rate_per_min / 60.0
                    mats[mid] = {"stock": round(sm.stock, 1), "rate_per_min": round(sm.rate_per_min, 2),
                                 "safety_stock": sm.safety_stock, "capacity": sm.capacity,
                                 "stockout_s": round(sm.stock / rate, 1) if rate > 0 else None,
                                 "stopped_s": round(self.stopped_s.get((sid, mid), 0.0), 1),
                                 "requested": self._is_open(sid, mid)}
                    if (sid, mid) in ai:
                        mats[mid]["ai"] = ai[(sid, mid)]
                stations[sid] = {"name": st.name, "criticality": st.criticality, "materials": mats}
            return {
                "ts": round(now, 1), "scale": self.clock.scale, "policy": self.dispatcher.policy,
                "car": {"node": car.node, "heading": car.heading, "battery": round(car.battery_pct, 1),
                        "mode": self.car_mode, "online": now - self.car_seen < 5, "task": task,
                        "ir": list(self.car_ir) if self.car_ir is not None else None,
                        "black_level": self.car_black_level,
                        "needs_recovery": self.recovery is not None,
                        "recovery": dict(self.recovery) if self.recovery is not None else None},
                "stations": stations, "warehouse": dict(self.state.warehouse),
                "requests": [{"id": r.id, "material": r.material, "station": r.station,
                              "waiting_s": round(now - r.created_s, 1), "auto": r.id.startswith("auto-")}
                             for r in self.requests.values()],
                "blocked": [sorted(e) for e in self.blocked_at],
                "stats": dict(self.stats), "alerts": list(self.alerts), "events": list(self.events),
                "response_log": self.response_log.summary(limit=25),
            }

    def stop(self) -> None:
        self._stop.set()
        self._thread.join(timeout=2)
