import pytest

from agv_brain.factory_map import FactoryMap, Node, relative_turn
from agv_brain.models import CarParams


@pytest.fixture
def fmap():
    return FactoryMap.from_yaml()


def test_relative_turns():
    assert relative_turn("N", "N") == "STRAIGHT"
    assert relative_turn("N", "E") == "RIGHT"
    assert relative_turn("N", "W") == "LEFT"
    assert relative_turn("S", "E") == "LEFT"   # facing south, east is on the left
    assert relative_turn("E", "W") == "UTURN"


def test_route_from_dock_to_rack(fmap):
    r = fmap.route("HOME", "W-B", "N")
    assert r.path == ("HOME", "J1", "J2", "W-B")
    assert r.commands == ("STRAIGHT", "RIGHT", "LEFT", "STOP")
    assert r.distance_cm == 200


def test_leaving_a_dead_end_needs_a_uturn(fmap):
    r = fmap.route("W-A", "S1", fmap.arrival_heading("W-A"))
    assert r.commands[0] == "UTURN"
    assert r.commands[-1] == "STOP"
    assert len(r.commands) == len(r.path)


def test_turns_cost_time():
    car = CarParams(speed_cm_s=10, turn_s=5, uturn_s=7)
    fmap = FactoryMap.from_yaml(car=car)
    r = fmap.route("HOME", "W-B", "N")   # 200 cm, one right + one left
    assert r.time_s == pytest.approx(200 / 10 + 2 * 5)


def test_blocked_line_reroutes(fmap):
    direct = fmap.route("W-B", "S3", "N")
    assert "J5" in direct.path and direct.path[1:3] == ("J2", "J5")
    fmap.block_edge("J2", "J5")
    around = fmap.route("W-B", "S3", "N")
    assert ("J2", "J5") not in zip(around.path, around.path[1:])
    assert around.time_s > direct.time_s
    fmap.unblock_edge("J2", "J5")
    assert fmap.route("W-B", "S3", "N") == direct


def test_reroute_after_obstacle(fmap):
    # car drove W-B > J2 > J5 heading to S3 and the ultrasonic sensor sees an obstacle on J2-J5
    r = fmap.reroute_from_edge("J2", "J5", "S3")
    assert r.commands[0] == "UTURN"
    assert r.path[:2] == ("J5", "J2")          # back to J2 (the path starts on the blocked line)
    assert r.path[-1] == "S3" and r.commands[-1] == "STOP"
    assert len(r.commands) == len(r.path)
    assert frozenset(("J2", "J5")) in fmap.blocked


def test_unreachable_raises(fmap):
    fmap.block_edge("J5", "S3")
    with pytest.raises(ValueError):
        fmap.route("HOME", "S3", "N")


def test_diagonal_edge_rejected():
    nodes = {"a": Node("a", 0, 0, "junction"), "b": Node("b", 10, 10, "junction")}
    with pytest.raises(ValueError):
        FactoryMap(nodes, [("a", "b", None)])


def test_swap_turns_mirrors_outgoing_commands_only(fmap):
    from agv_brain import protocol as P
    from agv_brain.models import Job

    to_rack = fmap.route("HOME", "W-B", "N")        # ("STRAIGHT", "RIGHT", "LEFT", "STOP")
    to_station = fmap.route("W-B", "S3", to_rack.end_heading)
    job = Job("j1", "B", "S3", "W-B", 2.0, 0.05, 4.0, 2, 0.0)

    normal = P.task_message(1, job, to_rack, to_station, swap_turns=False)
    swapped = P.task_message(1, job, to_rack, to_station, swap_turns=True)
    assert normal["legs"][0]["commands"] == ["STRAIGHT", "RIGHT", "LEFT", "STOP"]
    assert swapped["legs"][0]["commands"] == ["STRAIGHT", "LEFT", "RIGHT", "STOP"]
    # route_dict (used by dashboard) stays unswapped
    assert P.route_dict(to_rack)["commands"] == ["STRAIGHT", "RIGHT", "LEFT", "STOP"]

    chg = P.charge_message(2, to_rack, swap_turns=True)
    assert chg["commands"] == ["STRAIGHT", "LEFT", "RIGHT", "STOP"]
    rer = P.reroute_message(3, 0, to_rack, swap_turns=True)
    assert rer["commands"] == ["STRAIGHT", "LEFT", "RIGHT", "STOP"]


def test_controller_and_sim_car_roundtrip_with_swap_turns():
    import time
    from agv_brain import protocol as P
    from agv_brain.bus import Clock, MemoryBus
    from agv_brain.controller import Controller
    from agv_brain.dispatcher import Dispatcher
    from agv_brain.sim_devices import SimulatedCar
    from agv_brain.simulator import load_context

    bus = MemoryBus()
    clock = Clock(scale=60.0)
    disp = Dispatcher.from_config(policy="weighted_rules")
    ctrl = Controller(bus, disp, clock, log=None, period_s=0.05, swap_turns=True)
    ctx = load_context()
    car = SimulatedCar(bus, clock, ctx.fmap, ctx.settings, swap_turns=True)
    cmds_seen = []
    bus.subscribe(P.car_cmd("AGV-1"), lambda t, m: cmds_seen.append(m))
    try:
        bus.publish(P.AI_REQUEST, {"station": "S3", "material": "B"}, qos=1)
        deadline = time.monotonic() + 10.0
        while ctrl.stats["deliveries"] < 1 and time.monotonic() < deadline:
            time.sleep(0.05)
        assert ctrl.stats["deliveries"] == 1
        task_cmd = next(m for m in cmds_seen if m.get("type") == "task")
        # HOME -> J1 -> J2 -> W-B is geometrically STRAIGHT, RIGHT, LEFT, STOP -> swapped on wire
        assert task_cmd["legs"][0]["commands"] == ["STRAIGHT", "LEFT", "RIGHT", "STOP"]
    finally:
        ctrl.stop()
        car.stop()
