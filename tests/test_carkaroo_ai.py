"""Needs the Colab export in models/carkaroo/ (skipped until it is there)."""
import pytest

from agv_brain.models import ROOT, Request, initial_state

pytestmark = pytest.mark.skipif(not (ROOT / "models" / "carkaroo" / "carkaroo_bundle.joblib").exists(),
                                reason="copy the Colab export into models/carkaroo/ first")


def test_carkaroo_policy_decides_and_explains():
    from agv_brain.dispatcher import Dispatcher
    d = Dispatcher.from_config(policy="carkaroo")
    assert d.policy == "carkaroo" and d.carkaroo is not None, d.notes
    state = initial_state(d.ctx.settings)
    combos = [(sid, mid) for sid, st in state.stations.items() for mid in st.materials][:3]
    assert len(combos) >= 2
    for sid, mid in combos:                                  # five minutes of readings, stock falling
        sm = state.stations[sid].materials[mid]
        for t in range(0, 301, 5):
            d.carkaroo.observe(sid, mid, float(t), max(0.0, round(sm.stock - sm.rate_per_min * t / 60)))
    state.now_s = 300.0
    decision = d.decide(state, [Request(f"r{i}", mid, sid, 250.0) for i, (sid, mid) in enumerate(combos)])
    assert decision.tasks, decision.alerts
    assert any("Carkaroo" in r for r in decision.reasons), decision.reasons
    view = d.carkaroo.view(state, 300.0)
    assert view and all(0.0 <= v["risk"] <= 1.0 for v in view.values())
