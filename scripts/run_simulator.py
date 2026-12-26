"""The Carkaroo Simulator: a pretend car and pretend stations, on their own website.

It is a separate program from the Carkaroo website. Start the website first
(scripts/run_app.py), then this one, and open http://localhost:8060:

    python scripts/run_simulator.py              simulator at http://localhost:8060
    python scripts/run_simulator.py --host 0.0.0.0   also open from other devices on Wi-Fi

On the simulator, choose your factory, paste the keys from the website's
Setup -> Devices -> "Copy all for the simulator", and connect. Each pretend device logs in
to the broker with its own key, exactly like the real car and stations will.
"""

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import yaml  # noqa: E402
from agv_brain import factories  # noqa: E402
from agv_brain.broker import port_in_use  # noqa: E402
from agv_brain.models import CONFIG_DIR  # noqa: E402
from agv_brain.practice import Practice  # noqa: E402
from agv_brain.practice_server import PracticeServer  # noqa: E402


def _default_factory() -> str | None:
    saved = CONFIG_DIR / "app.local.yaml"
    if saved.exists():
        fid = (yaml.safe_load(saved.read_text(encoding="utf-8")) or {}).get("factory")
        if fid and factories.exists(fid):
            return fid
    listed = factories.list_factories()
    return listed[0]["id"] if listed else None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8060)
    ap.add_argument("--host", default="127.0.0.1", help="0.0.0.0 to also open the simulator from other devices")
    args = ap.parse_args()
    if port_in_use(args.port):       # one copy at a time
        print(f"The Carkaroo Simulator is already running at http://localhost:{args.port} (another copy).\n"
              "Open that one, or stop it with Ctrl+C in its window and start this again.")
        sys.exit(1)
    practice = Practice()
    fid = _default_factory()
    if fid:
        try:
            practice.choose(fid)
        except ValueError:
            pass
    server = PracticeServer(practice=practice, host=args.host, port=args.port)
    print(f"Carkaroo Simulator: {server.url}  (the Carkaroo website runs separately, scripts/run_app.py)")
    print("Press Ctrl+C to stop.", flush=True)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        server.stop()


if __name__ == "__main__":
    main()
