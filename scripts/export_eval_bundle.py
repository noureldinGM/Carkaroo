"""Export real trained ML models & verified evaluation report to JSON for the static/Vercel bundle.

Generates `agv_brain/dashboard/static/eval-models.json` from:
  - `models/risk_model.joblib` (114 HistGradientBoosting trees + isotonic calibrator)
  - `models/ranker.joblib` (800 HistGradientBoosting pairwise trees)
  - `agv_brain.evaluation.get_model_evaluation_report()` & `WHATIF_BASELINE`

Both local mode and static/Vercel builds use these exact real models (0 fake numbers).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import joblib  # noqa: E402
import numpy as np  # noqa: E402

from agv_brain.evaluation import (  # noqa: E402
    BASE_PRODUCTION_RATES,
    DEFAULT_LOSS_RATES_EGP,
    DIFFICULTY_SPECS,
    STATION_TEST_LABELS,
    WHATIF_BASELINE,
    get_model_evaluation_report,
)
from agv_brain.features import JOB_FEATURES, PAIR_FEATURES  # noqa: E402
from agv_brain.risk_dataset import RISK_FEATURES  # noqa: E402
from agv_brain.simulator import load_context  # noqa: E402


def export_hgb_trees(hgb) -> dict:
    trees = []
    for pred_list in hgb._predictors:
        nodes = pred_list[0].nodes
        tree = []
        for n in nodes:
            if n["is_leaf"]:
                tree.append([round(float(n["value"]), 6)])
            else:
                tree.append([
                    int(n["feature_idx"]),
                    round(float(n["num_threshold"]), 6),
                    int(n["left"]),
                    int(n["right"]),
                ])
        trees.append(tree)
    return {
        "baseline": round(float(np.asarray(hgb._baseline_prediction).ravel()[0]), 6),
        "trees": trees,
    }


def main() -> None:
    risk_raw = joblib.load(ROOT / "models" / "risk_model.joblib")
    cal_model = risk_raw["model"]
    risk_hgb = cal_model.estimator.estimator
    cal = cal_model.calibrated_classifiers_[0].calibrators[0]

    ranker_raw = joblib.load(ROOT / "models" / "ranker.joblib")
    ranker_hgb = ranker_raw["model"]

    ctx = load_context()
    fmap = ctx.fmap
    s = ctx.settings

    # Export exact track graph & station/material settings for browser-side simulation parity
    edges = sorted({tuple(sorted((a, b))) for a in fmap.nodes for b in fmap.neighbors(a)})
    bundle = {
        "version": 1,
        "risk_model": {
            "features": list(RISK_FEATURES),
            "threshold": round(float(risk_raw["meta"].get("threshold", 0.333333)), 6),
            **export_hgb_trees(risk_hgb),
            "isotonic_x": [round(float(x), 6) for x in cal.X_thresholds_],
            "isotonic_y": [round(float(y), 6) for y in cal.y_thresholds_],
        },
        "ranker_model": {
            "job_features": list(JOB_FEATURES),
            "pair_features": list(PAIR_FEATURES),
            **export_hgb_trees(ranker_hgb),
        },
        "factory": {
            "car": {
                "speed_cm_s": s.car.speed_cm_s,
                "turn_s": s.car.turn_s,
                "uturn_s": s.car.uturn_s,
                "pickup_s": s.car.pickup_s,
                "drop_s": s.car.drop_s,
                "dock": s.car.dock,
                "start_heading": s.car.start_heading,
            },
            "horizon_s": s.automation.horizon_s,
            "nodes": {nid: {"x": n.x, "y": n.y, "type": n.type} for nid, n in fmap.nodes.items()},
            "edges": [[a, b, fmap.neighbors(a)[b][1]] for a, b in edges],
            "materials": {
                mid: {
                    "name": m.name,
                    "rack": m.rack,
                    "warehouse_stock": m.warehouse_stock,
                    "delivery_qty": m.delivery_qty,
                }
                for mid, m in s.materials.items()
            },
            "stations": {
                sid: {
                    "name": st.name,
                    "criticality": st.criticality,
                    "materials": {
                        mid: {
                            "stock": sm.stock,
                            "rate_per_min": sm.rate_per_min,
                            "safety_stock": sm.safety_stock,
                            "capacity": sm.capacity,
                        }
                        for mid, sm in st.materials.items()
                    },
                }
                for sid, st in s.stations.items()
            },
            "base_production_rates": {f"{sid}:{mid}": val for (sid, mid), val in BASE_PRODUCTION_RATES.items()},
            "default_loss_rates_egp": DEFAULT_LOSS_RATES_EGP,
            "station_test_labels": STATION_TEST_LABELS,
            "difficulty_specs": DIFFICULTY_SPECS,
        },
        "report": get_model_evaluation_report(),
        "whatif_baseline": WHATIF_BASELINE,
    }

    out = ROOT / "agv_brain" / "dashboard" / "static" / "eval-models.json"
    text = json.dumps(bundle, separators=(",", ":"))
    out.write_text(text, encoding="utf-8")
    print(f"Exported {out} ({len(text) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
