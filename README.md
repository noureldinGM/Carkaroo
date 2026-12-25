<p align="center">
  <img src="design/logo/carkaroo-logo.svg" alt="Carkaroo" width="320" />
</p>

<h1 align="center">Carkaroo: Predictive AI + Autonomous Factory AGV</h1>

<p align="center">
  <strong>Car + Kangaroo.</strong> A kangaroo carries what matters in its pouch; our autonomous car <strong>Roo</strong> predicts factory shortages before they happen and delivers materials before any production line can stop.
</p>

<p align="center">
  <strong>Alexandria STEM School</strong> &middot; Grade 12 Capstone (2026/2027) &middot; <strong>Group 12328</strong><br/>
  Abdelrahman Adel &middot; Arsany Nasser &middot; Nour El-dein Mohamed
</p>

---

## Why Carkaroo?

One empty bin can freeze an entire assembly line. Traditional replenishment (fixed schedules, Kanban cards, or First-Come-First-Served queues) reacts *after* demand spikes hit.

**Carkaroo** flips factory logistics from reactive to predictive:

1. **Predict** — Supervised machine learning forecasts each workstation's **Time-to-Empty** (`P20 / P50 / P80` quantiles) and calibrated **Shortage Risk** before material runs out.
2. **Optimize** — A cost-aware dispatcher evaluates delivery sequences in milliseconds to minimize total expected production loss, respecting hard safety constraints (warehouse stock, payload capacity, battery, and blocked lanes).
3. **Deliver** — Route instructions (`STRAIGHT`, `LEFT`, `RIGHT`, `UTURN`, `STOP`, `LIFT`, `LOWER`) stream wirelessly over MQTT/Wi-Fi to **Roo**, our **1,130 EGP** physical AGV powered by an Ai-Thinker BW20-12F microcontroller.

---

## Headline Results

### Physical Prototype & Capstone Evaluation (Poster Benchmarks)

| Metric | Carkaroo | Baseline / Target |
|---|---|---|
| **Real AGV Delivery Accuracy** | **93.3%** (14 / 15 physical trips) | Target >= 80% |
| **Average Decision Response Time** | **23.76 ms** (0.07 ms min / 43.13 ms max) | Target <= 100 ms |
| **Factory Loss Reduction vs Classic FIFO** | **-87.5%** (-58.9% vs Least-TTE) | 24 factory-scale sim runs |
| **Time-to-Empty Forecast Error (MdAPE)** | **25%** | 44% classic formula |
| **Shortage-Risk Classifier Accuracy** | **90.9%** at 0.50 (or **96.3% recall** at 0.29) | Calibrated probabilities |
| **IR Line-Following Stability** | **4 / 4 levels passed** | Straight, slight turn, sharp turn, long curve |
| **Total Hardware Prototype Cost** | **1,130 EGP** | Budget-friendly physical AGV |

### Generalization Across Unseen & Real Industrial Factories

| Benchmark (Exact Optimizer = 100%) | ML Ranker | Weighted Rules | First Come, First Served |
|---|---|---|---|
| **Our Track** (1,000 unseen situations) | **91.6%** | 61.3% | 26.2% |
| **200 Unseen Random Factories** | **91.1%** | 57.7% | 27.3% |
| **Live Operation** (40 one-hour runs) | **83.8%** (0.8% extra cost) | 46.8% | 37.7% |
| **14 Real German Factories** (KIT IEEE Dataset) | **85.6%** | 41.7% | 26.6% |

The ML ranker cuts simulated line-stop time by **42%** vs First-Come-First-Served and generalizes straight onto 14 real industrial layouts (KIT AGV dataset, never seen in training) with zero retraining. Full reports: [reports/evaluation.md](reports/evaluation.md), [reports/real_layouts.md](reports/real_layouts.md), and [reports/risk_model.md](reports/risk_model.md).

![Accuracy by number of requests](reports/accuracy_by_requests.png)

---

## What Is Inside This Repo

- **Carkaroo AI Brain (`agv_brain/`, `models/carkaroo/`, `models/`):** Default `carkaroo` policy combining P20/P50/P80 Time-to-Empty quantile forecasting, calibrated shortage-risk classification, and expected-loss dispatch optimization (with `--policy ml`, `optimal`, `fifo`, `nearest`, `earliest_stockout`, and `weighted_rules` also available for live comparison).
- **Live Web Dashboard & Mobile PWA** (`agv_brain/dashboard/`, deployed to Vercel): real-time factory map (including the `exhibition.yaml` 90 × 60 cm board track), factory creation/deletion, AI decision explainer, live Capstone Test Plan & Evaluation sandbox (response-time logger, FIFO vs AI cost comparison, what-if simulator), Supabase Realtime cloud bridge, HiveMQ/EMQX WebSocket viewer, and Roo the live animated mascot.
- **3-Act Offline Exhibition Presentation & Multi-Phone Remote** (`presentation/`, `scripts/presentation_server.mjs`): 100% offline, zero-dependency 13-slide Night Race deck with a living Three.js 3D Roo, interactive System A dispatch simulation, Backup Modal (`B`), Speaker Notes (`S`), and simultaneous **Multi-Phone Remote Control** (`/remote`) with live touchpad/laser pointer and scannable offline QR pairing (`Q`).
- **Carkaroo Simulator** (`scripts/run_simulator.py`): standalone virtual car and station simulator that speaks the exact same authenticated MQTT protocol as the physical hardware.
- **Physical AGV & Station Firmware** (`firmware/`): complete Realtek Ameba-RTOS C and Arduino firmware for the Ai-Thinker BW20-12F-Kit car (`agv_car/`), offline bench tester (`bw20_test/`), and HX711 load-cell station nodes (`station_node/`).
- **Night Race Design System** (`design/`): shared CSS/JSON/JS design tokens, live SVG logos, Roo mood engine (`roo.js` / `roo.css`), and print assets (`design/print/`).
- **Google Colab Training Notebook** ([notebooks/carkaroo_ai_colab.ipynb](notebooks/carkaroo_ai_colab.ipynb)): train and evaluate both AI models step by step in the browser — [Open in Colab](https://colab.research.google.com/github/noureldinGM/Carkaroo/blob/main/notebooks/carkaroo_ai_colab.ipynb).

---

## Quick Start

**Prerequisites:** Python **3.11+** (for the AI engine, dashboard, and simulator) and Node.js **18+** (zero `npm install` required — used by the offline presentation remote server and Vercel static build).

```bash
git clone https://github.com/noureldinGM/Carkaroo.git
cd Carkaroo

# Windows (PowerShell / CMD)
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt

# macOS / Linux
# python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt
```

*(On macOS/Linux, substitute `.venv/bin/python` wherever `.venv\Scripts\python` appears below.)*

### 1. Run the Full Carkaroo App (Broker + AI + Live Dashboard)

```bash
.venv\Scripts\python scripts\run_app.py
```

Open `http://localhost:8050`, log in with your factory name (or create/delete factories), pick a track such as `exhibition` (`config/tracks/exhibition.yaml`) or draw your own on **Setup**, and hit **Start**. The default AI policy is `carkaroo`; pass `--policy ml` to compare with the pairwise ML ranker, or `--host 0.0.0.0` to view from phones on the same Wi-Fi.

### 2. Practice Without Hardware (Virtual Car + Stations)

```bash
.venv\Scripts\python scripts\run_simulator.py
```

Open `http://localhost:8060` and connect with the same device keys from Setup.

### 3. Launch the Exhibition Presentation + Multi-Phone Remote Control

```bash
node scripts/presentation_server.mjs
```

- **Presentation (Laptop / Projector):** `http://localhost:8077/`
- **Phone Remote Control (All Team Phones):** `http://<YOUR-LAN-IP>:8077/remote` (printed automatically in the terminal)
- **Offline QR Pairing:** press **`Q`** on the presentation to display a scannable offline QR code and live connected-phone count. Every connected phone gets context-aware slide buttons, private speaker notes, and a live **Touchpad & Laser Pointer**.
- **Presenter Hotkeys:** `Space` / `PageDown` / `Right` for next beat/slide, `F` for clean fullscreen presenting mode, `B` for the Backup Deck modal, `S` for Speaker Notes, and `K` to boop Roo. See [presentation/README.md](presentation/README.md) for the complete control table.

*(The deck also works offline as a static file by opening `presentation/index.html` directly in any modern browser, or online at `/presentation/` on Vercel.)*

### 4. Run a Quick Terminal AI Decision Demo

```bash
.venv\Scripts\python scripts\demo.py --policy carkaroo
```

Try live what-if overrides:
- `--stock S3:B=8` — change a bin sensor reading and watch the priority flip
- `--block J2-J5` — place an obstacle so Roo reroutes automatically
- `--battery 15` — trigger automatic safety docking to charge first
- `--policy fifo` (or `--policy ml`) — compare policies side by side

---

## Hardware Architecture (1,130 EGP Prototype)

| Component | Qty | Role | Cost |
|---|---|---|---|
| Ai-Thinker BW20-12F-Kit (Wi-Fi + BLE 5.0) | 1 | Onboard AGV controller (Realtek Ameba SDK) | 450 EGP |
| 4WD Car Chassis Kit + 4 DC Motors | 1 + 4 | Differential-drive mobility platform | 440 EGP |
| Calibrated IR Line Sensors | 3 | Track following & junction detection | 75 EGP |
| L298N Dual H-Bridge Motor Driver | 1 | Motor PWM speed control & braking | 75 EGP |
| LM2596S Buck Converter (5V) | 1 | Clean regulated microcontroller power | 45 EGP |
| Breadboard + Jumper Wires | 1 + 20 | Circuit assembly & prototyping | 45 EGP |
| **Total** | | | **1,130 EGP** |

*Station nodes use HX711 + load cells on BW20 boards; optional HC-SR04 ultrasonic and servo fork lift wiring are documented in [firmware/README.md](firmware/README.md).*

---

## Repository Structure

```text
Carkaroo/
├── agv_brain/        Core AI engine: map, forecaster, shortage risk, Carkaroo & ML dispatchers,
│                     safety rules, MQTT broker/controller, simulator, and web dashboard
├── api/              Vercel serverless endpoint for live cloud config
├── config/           Factory layouts, tracks (including exhibition.yaml), materials, and MQTT settings
├── data/             Sample training datasets and 30 real KIT industrial layouts (CC BY 4.0)
├── design/           "Night Race" design system (tokens, SVG logos, live Roo moods, print drafts)
├── docs/             Architecture, Carkaroo model integration, protocol, calibration, dashboard, security
├── firmware/         BW20-12F car firmware, bench tester, HX711 station nodes, and host tools
├── models/           Pre-trained Carkaroo bundle (`models/carkaroo/`), ML ranker, and risk models
├── notebooks/        Step-by-step Google Colab training & evaluation notebook
├── presentation/     Offline 3-Act Night Race exhibition deck, 3D Roo, and multi-phone remote UI
├── reports/          Evaluation metrics, CSV benchmarks, and generated charts
├── scripts/          App/simulator/presentation launchers, trainers, evaluators, and Vercel builder
├── tests/            Automated pytest verification suite
└── vercel.json       Static bundle routing, CSP security headers, and PWA configuration
```

---

## Rebuild Models & Run Tests

The trained models are committed in `models/`, so everything runs immediately. To regenerate data, retrain from scratch, evaluate, and run the test suite:

```bash
.venv\Scripts\python scripts\generate_dataset.py
.venv\Scripts\python scripts\train_ranker.py
.venv\Scripts\python scripts\train_live.py
.venv\Scripts\python scripts\evaluate.py
.venv\Scripts\python scripts\evaluate_real_layouts.py
.venv\Scripts\python -m pytest
```

To build the static Vercel bundle (including `/design/` and `/presentation/`):

```bash
node scripts/build_vercel.mjs
```

---

## Documentation Index

- [Architecture & Data Flow](docs/architecture.md)
- [Carkaroo AI Model Integration](docs/carkaroo_integration.md)
- [Friend Setup & Flashing Guide](docs/FRIEND_SETUP_GUIDE.md)
- [Live Dashboard & Simulator Guide](docs/dashboard.md)
- [Car & Station Firmware (BW20-12F)](firmware/README.md)
- [MQTT Communication Protocol](docs/protocol.md)
- [Measurable Design Requirements](docs/design-requirements.md)
- [Dataset](docs/dataset.md) & [ML Rubric](docs/ml-rubric.md)
- [Sensor Calibration](docs/calibration.md) & [Security Model](docs/security.md)
- [Night Race Design System](design/README.md) & [Interactive Presentation](presentation/README.md)
- [Contributing Guide](CONTRIBUTING.md)
