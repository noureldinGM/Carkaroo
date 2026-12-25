# Contributing to Carkaroo

A practical map for anyone working on or extending Carkaroo. See [README.md](README.md) for the project overview and results.

## Current Project Status

- **AI & Simulation (`agv_brain/`, `models/`, `reports/`):** Complete — Time-to-Empty quantile forecasting, calibrated shortage-risk classification, cost-aware ML ranker, real-factory KIT benchmarks, and live Test Plan evaluation tools.
- **Web Dashboard & Cloud (`agv_brain/dashboard/`, `api/`, `vercel.json`):** Complete — Night Race UI, mobile PWA, authenticated MQTT broker, live simulator (`agv_brain/practice_server.py`), Supabase Realtime bridge, and Vercel deployment bundle (`scripts/build_vercel.mjs`).
- **Hardware Firmware (`firmware/`):** Complete — Realtek Ameba-RTOS & Arduino firmware for the BW20-12F AGV car (`agv_car/`), offline bench tester (`bw20_test/`), and HX711 station nodes (`station_node/`).
- **Presentation & Design (`design/`, `presentation/`, `scripts/presentation_server.mjs`):** Complete — Unified Night Race design tokens, live Roo character (`roo.js`), print/poster assets (`design/print/`), offline 3-Act exhibition deck with 3D Roo (`presentation/`), and zero-dependency multi-phone remote server (`scripts/presentation_server.mjs`).

## Where to Change What

| Goal | File / Folder |
|---|---|
| Tune Carkaroo AI policy or ML ranker | `agv_brain/carkaroo_ai.py`, `models/carkaroo/`, `agv_brain/features.py`, `agv_brain/ranker.py` |
| Adjust hard safety constraints | `agv_brain/safety.py` |
| Edit factory layouts, stations, or materials | `config/factory_layout.yaml`, `config/materials.yaml`, or the Setup track editor |
| Update MQTT topics or payloads | `agv_brain/protocol.py`, [docs/protocol.md](docs/protocol.md), and `firmware/agv_car/mqtt_protocol.h` |
| Edit the live dashboard | `agv_brain/dashboard/static/` and `agv_brain/dashboard/server.py` |
| Edit the virtual simulator | `agv_brain/practice.py`, `agv_brain/practice_server.py`, `agv_brain/practice_static/` |
| Update car or station firmware | `firmware/agv_car/`, `firmware/station_node/`, [firmware/README.md](firmware/README.md) |
| Edit Night Race tokens, logo, or Roo | `design/` (see [design/README.md](design/README.md)) |
| Edit the interactive presentation or phone remote | `presentation/index.html`, `presentation/app.js`, `presentation/remote.*`, `scripts/presentation_server.mjs` |
| Re-run evaluation benchmarks | `scripts/evaluate.py`, `scripts/evaluate_real_layouts.py`, `scripts/evaluate_risk.py` |

## Everyday Commands

```bash
.venv\Scripts\python scripts\run_app.py
.venv\Scripts\python scripts\run_simulator.py
node scripts/presentation_server.mjs
.venv\Scripts\python -m pytest
node scripts/build_vercel.mjs
```

Note: MQTT tests require port `1883` to be free. Stop `run_app.py` before running `pytest`.

## Git & Public Repository Hygiene

- Keep `main` always passing CI (`.github/workflows/tests.yml`).
- Never commit secrets (`config/*.local.yaml`, `.env`, keys, or credentials) — `.gitignore` blocks them automatically (see [docs/security.md](docs/security.md)).
- Keep generated artifacts (`data/generated/`, `logs/`, `dist/`, firmware build trees) out of git.
