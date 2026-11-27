"""Live edge-to-cloud mirror from the laptop bus to Supabase Realtime.

The local factory runs 100% on local Mosquitto (:1883) and works offline. When
`supabase.url` (in config/mqtt.yaml or SUPABASE_URL) and a local bridge key
(in git-ignored config/supabase.local.yaml or SUPABASE_BRIDGE_KEY) are present,
this background worker mirrors `factory/ai/{layout,state,decision}` (plus
`factory/test/ping` for R8 latency checks) to the `carkaroo-bridge` Edge Function
over a persistent HTTPS keep-alive connection.
"""

from __future__ import annotations

import http.client
import json
import os
import ssl
import threading
import time
from collections import deque
from pathlib import Path
from urllib.parse import urlparse

import yaml

from agv_brain import protocol as P
from agv_brain.models import CONFIG_DIR

SUPABASE_KEYS_FILE = CONFIG_DIR / "supabase.local.yaml"
PING_TOPIC = "factory/test/ping"


def load_supabase_config(mqtt_cfg: dict | None = None, keys_file: Path = SUPABASE_KEYS_FILE) -> dict:
    """Resolve Supabase URL, publishable key, and secret bridge key (if present)."""
    if mqtt_cfg is None and (CONFIG_DIR / "mqtt.yaml").exists():
        mqtt_cfg = yaml.safe_load((CONFIG_DIR / "mqtt.yaml").read_text(encoding="utf-8")) or {}
    sb = (mqtt_cfg or {}).get("supabase") or {}
    url = (os.environ.get("SUPABASE_URL") or sb.get("url") or "").strip().rstrip("/")
    pub_key = (
        os.environ.get("SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("SUPABASE_ANON_KEY")
        or sb.get("publishable_key")
        or ""
    ).strip()
    bridge_key = (os.environ.get("SUPABASE_BRIDGE_KEY") or "").strip()
    if not bridge_key and keys_file.exists():
        local_data = yaml.safe_load(keys_file.read_text(encoding="utf-8")) or {}
        bridge_key = str(local_data.get("bridge_key") or "").strip()
    return {"url": url, "publishable_key": pub_key, "bridge_key": bridge_key}


class SupabaseBridge:
    """Coalescing background mirror from the local message bus to Supabase."""

    HEARTBEAT_S = 3.5

    def __init__(self, bus, url: str, bridge_key: str, send_fn=None):
        self.bus = bus
        self.url = url.rstrip("/")
        self.bridge_key = bridge_key
        parsed = urlparse(self.url)
        self._host = parsed.netloc
        self._path = f"{parsed.path}/functions/v1/carkaroo-bridge"
        self._ssl_ctx = ssl.create_default_context()
        self._conn: http.client.HTTPSConnection | None = None
        self._send_fn = send_fn or self._post_patch

        self.connected = False
        self._dirty: dict = {"bridge_online": True}
        self._pings: deque[dict] = deque(maxlen=500)
        self._wakeup = threading.Event()
        self._stop = threading.Event()
        self._lock = threading.Lock()
        self._last_sent = 0.0

        bus.subscribe(P.AI_LAYOUT, self._on_layout)
        bus.subscribe(P.AI_STATE, self._on_state)
        bus.subscribe(P.AI_DECISION, self._on_decision)
        bus.subscribe(PING_TOPIC, self._on_ping)

        self._thread = threading.Thread(target=self._loop, name="supabase-bridge", daemon=True)
        self._thread.start()

    def _on_layout(self, topic: str, msg: dict) -> None:
        running = bool(msg.get("running"))
        with self._lock:
            self._dirty.update(
                bridge_online=True,
                running=running,
                layout=msg.get("layout"),
                layout_version=int(msg.get("layout_version") or 0),
                factory=msg.get("factory"),
                mode=msg.get("mode"),
            )
            if not running:
                self._dirty["state"] = None
                self._dirty["decision"] = None
        self._wakeup.set()

    def _on_state(self, topic: str, msg: dict) -> None:
        with self._lock:
            self._dirty.update(bridge_online=True, running=True, state=msg)
        self._wakeup.set()

    def _on_decision(self, topic: str, msg: dict) -> None:
        with self._lock:
            self._dirty.update(bridge_online=True, decision=msg)
        self._wakeup.set()

    def _on_ping(self, topic: str, msg: dict) -> None:
        with self._lock:
            self._pings.append(msg)
        self._wakeup.set()

    def _set_connected(self, up: bool) -> None:
        if up != self.connected:
            self.connected = up
            self.bus.publish(P.AI_BRIDGE, 1 if up else 0, qos=1, retain=True)

    def _post_patch(self, patch: dict, timeout: float = 4.0) -> bool:
        body = json.dumps(patch).encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "Content-Length": str(len(body)),
            "Connection": "keep-alive",
            "x-carkaroo-key": self.bridge_key,
        }
        for attempt in range(2):
            try:
                if self._conn is None:
                    self._conn = http.client.HTTPSConnection(self._host, timeout=timeout, context=self._ssl_ctx)
                self._conn.timeout = timeout
                self._conn.request("POST", self._path, body=body, headers=headers)
                resp = self._conn.getresponse()
                resp.read()
                if 200 <= resp.status < 300:
                    return True
                if resp.status in (401, 403):
                    return False
                self._close_conn()
            except (OSError, http.client.HTTPException):
                self._close_conn()
                if attempt == 1:
                    return False
        return False

    def _close_conn(self) -> None:
        if self._conn is not None:
            try:
                self._conn.close()
            except OSError:
                pass
            self._conn = None

    def _loop(self) -> None:
        while not self._stop.is_set():
            self._wakeup.wait(timeout=self.HEARTBEAT_S)
            self._wakeup.clear()
            if self._stop.is_set():
                break

            while not self._stop.is_set():
                with self._lock:
                    ping = self._pings.popleft() if self._pings else None
                    patch = dict(self._dirty)
                    self._dirty.clear()
                if ping is not None:
                    patch["ping"] = ping
                    patch["bridge_online"] = True
                elif not patch:
                    if time.monotonic() - self._last_sent >= self.HEARTBEAT_S:
                        patch = {"bridge_online": True}
                    else:
                        break

                ok = self._send_fn(patch)
                self._set_connected(ok)
                if ok:
                    self._last_sent = time.monotonic()
                else:
                    # Restore non-heartbeat fields so layout/state syncs once Wi-Fi returns
                    restore = {k: v for k, v in patch.items() if k not in ("ping", "bridge_online")}
                    if restore:
                        with self._lock:
                            for k, v in restore.items():
                                self._dirty.setdefault(k, v)
                    break

                with self._lock:
                    more = bool(self._pings or self._dirty)
                if not more:
                    break

    def stop(self) -> None:
        self._stop.set()
        self._wakeup.set()
        self._thread.join(timeout=2.0)
        try:
            self._send_fn(
                {"bridge_online": False, "running": False, "state": None, "decision": None},
                timeout=2.0,
            )
        except TypeError:
            self._send_fn({"bridge_online": False, "running": False, "state": None, "decision": None})
        except Exception:
            pass
        self._close_conn()
