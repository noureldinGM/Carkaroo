"""Measure requirement R8: do messages reach the cloud, and how fast?

    python scripts/run_app.py                     (with Supabase or MQTT bridge on, in another terminal)
    python scripts/cloud_check.py --count 20 --interval 0.2

Publishes numbered, time-stamped messages to the local Mosquitto broker (:1883,
authenticated as `brain`) and listens for them on the live cloud stream
(Supabase Realtime WebSocket or cloud MQTT broker), so every message travels
laptop Mosquitto -> edge bridge -> cloud -> WebSocket/TLS subscriber.
Prints delivery rate and delay, and appends the result to logs/cloud_check.csv.
"""

from __future__ import annotations

import argparse
import base64
import csv
import json
import os
import secrets
import socket
import ssl
import struct
import sys
import threading
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import numpy as np  # noqa: E402
import yaml  # noqa: E402

from agv_brain.broker import BRAIN, KEYS_FILE, load_keys  # noqa: E402
from agv_brain.bus import MqttBus  # noqa: E402
from agv_brain.supabase_bridge import load_supabase_config  # noqa: E402

TOPIC = "factory/test/ping"


def local_credentials(keys_file: Path = KEYS_FILE) -> tuple[str | None, str | None]:
    """Return (username, key) for the authenticated local broker when devices.local.yaml exists."""
    if not keys_file.exists():
        return None, None
    keys = load_keys([], keys_file)
    key = keys.get(BRAIN)
    return (BRAIN, key) if key else (None, None)


def connect_local_bus(cfg: dict, keys_file: Path = KEYS_FILE, client_id: str = "capstone-cloud-check-pub",
                      bus_cls=MqttBus):
    """Connect to the local Mosquitto broker using `brain`'s key when available."""
    local_user, local_pw = local_credentials(keys_file)
    return bus_cls(
        cfg["local"]["host"],
        int(cfg["local"]["port"]),
        client_id=client_id,
        username=local_user,
        password=local_pw,
    )


class _SupabaseRealtimeSub:
    """Minimal RFC 6455 TLS WebSocket subscriber for Supabase Realtime postgres_changes."""

    def __init__(self, supabase_url: str, api_key: str, on_ping):
        parsed = urlparse(supabase_url)
        host = parsed.netloc
        path = f"/realtime/v1/websocket?apikey={api_key}&vsn=1.0.0"
        raw_sock = socket.create_connection((host, 443), timeout=10.0)
        ctx = ssl.create_default_context()
        self.sock = ctx.wrap_socket(raw_sock, server_hostname=host)
        ws_key = base64.b64encode(secrets.token_bytes(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {ws_key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))
        hdr = b""
        while b"\r\n\r\n" not in hdr:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("Supabase Realtime WebSocket closed during handshake")
            hdr += chunk
        status_line, rest = hdr.split(b"\r\n\r\n", 1)
        if b"101" not in status_line.splitlines()[0]:
            raise ConnectionError(f"Supabase Realtime handshake failed: {status_line.splitlines()[0].decode(errors='replace')}")
        self._buf = bytearray(rest)
        self._on_ping = on_ping
        self._joined = threading.Event()
        self._closed = threading.Event()
        self._lock = threading.Lock()
        self._send_json({
            "topic": "realtime:carkaroo-check",
            "event": "phx_join",
            "payload": {
                "config": {
                    "postgres_changes": [
                        {"event": "*", "schema": "public", "table": "carkaroo_live", "filter": "id=eq.default"}
                    ]
                },
                "access_token": api_key,
            },
            "ref": "1",
        })
        self._reader = threading.Thread(target=self._read_loop, daemon=True)
        self._reader.start()
        self._hb = threading.Thread(target=self._hb_loop, daemon=True)
        self._hb.start()
        if not self._joined.wait(timeout=8.0):
            self.close()
            raise ConnectionError("Timed out subscribing to public.carkaroo_live on Supabase Realtime")

    def _send_frame(self, opcode: int, data: bytes) -> None:
        mask = secrets.token_bytes(4)
        n = len(data)
        header = bytearray([0x80 | opcode])
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        header.extend(mask)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        with self._lock:
            self.sock.sendall(bytes(header) + masked)

    def _send_json(self, obj: dict) -> None:
        self._send_frame(0x1, json.dumps(obj).encode("utf-8"))

    def _recv_exact(self, n: int) -> bytes:
        while len(self._buf) < n:
            chunk = self.sock.recv(8192)
            if not chunk:
                raise EOFError
            self._buf.extend(chunk)
        out = bytes(self._buf[:n])
        del self._buf[:n]
        return out

    def _read_loop(self) -> None:
        self.sock.settimeout(2.0)
        while not self._closed.is_set():
            try:
                b0, b1 = self._recv_exact(2)
            except socket.timeout:
                continue
            except (EOFError, OSError):
                return
            opcode = b0 & 0x0F
            masked = bool(b1 & 0x80)
            length = b1 & 0x7F
            try:
                if length == 126:
                    length = struct.unpack("!H", self._recv_exact(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", self._recv_exact(8))[0]
                mask = self._recv_exact(4) if masked else b""
                payload = self._recv_exact(length)
            except (EOFError, OSError, socket.timeout):
                return
            if masked:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x8:
                return
            if opcode == 0x9:
                try:
                    self._send_frame(0xA, payload)
                except OSError:
                    return
                continue
            if opcode != 0x1:
                continue
            try:
                msg = json.loads(payload.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            ev = msg.get("event")
            if ev == "phx_reply" and msg.get("ref") == "1":
                if (msg.get("payload") or {}).get("status") == "ok":
                    self._joined.set()
            elif ev == "system" and (msg.get("payload") or {}).get("status") == "ok":
                self._joined.set()
            elif ev == "postgres_changes":
                data = (msg.get("payload") or {}).get("data") or {}
                rec = data.get("record") or {}
                ping = rec.get("ping")
                if isinstance(ping, dict) and "i" in ping and "t" in ping:
                    self._on_ping(TOPIC, ping)

    def _hb_loop(self) -> None:
        ref = 10
        while not self._closed.wait(15.0):
            ref += 1
            try:
                self._send_json({"topic": "phoenix", "event": "heartbeat", "payload": {}, "ref": str(ref)})
            except OSError:
                return

    def close(self) -> None:
        self._closed.set()
        try:
            self._send_frame(0x8, b"")
        except OSError:
            pass
        try:
            self.sock.close()
        except OSError:
            pass


def main() -> None:
    cfg = yaml.safe_load((ROOT / "config" / "mqtt.yaml").read_text(encoding="utf-8"))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--count", type=int, default=300)
    ap.add_argument("--interval", type=float, default=0.5, help="seconds between messages")
    args = ap.parse_args()

    arrived: dict[int, float] = {}
    lock = threading.Lock()

    def on_ping(topic, msg):
        with lock:
            arrived.setdefault(int(msg["i"]), time.time() - float(msg["t"]))

    sb = load_supabase_config(cfg)
    mqtt_host = str((cfg.get("cloud") or {}).get("host") or "").strip()
    mqtt_user, mqtt_pw = os.environ.get("HIVEMQ_USERNAME"), os.environ.get("HIVEMQ_PASSWORD")

    local = connect_local_bus(cfg)
    if sb["url"] and sb["publishable_key"] and not (mqtt_host and mqtt_user and mqtt_pw):
        print(f"Subscribing to Supabase Realtime ({sb['url']}) ...", flush=True)
        cloud = _SupabaseRealtimeSub(sb["url"], sb["publishable_key"], on_ping)
    elif mqtt_host and mqtt_user and mqtt_pw:
        cloud = MqttBus(mqtt_host, int(cfg["cloud"].get("port", 8883)), client_id="capstone-cloud-check-sub",
                        username=mqtt_user, password=mqtt_pw, tls=True)
        cloud.subscribe(TOPIC, on_ping)
    else:
        local.close()
        sys.exit("Configure supabase.url / supabase.publishable_key in config/mqtt.yaml (with run_app.py running), "
                 "or set cloud.host + HIVEMQ_USERNAME / HIVEMQ_PASSWORD.")

    time.sleep(1.0)
    print(f"Sending {args.count} messages, one every {args.interval} s ...", flush=True)
    for i in range(args.count):
        local.publish(TOPIC, {"i": i, "t": time.time()}, qos=1)
        time.sleep(args.interval)
    time.sleep(3.0)
    local.close()
    cloud.close()

    delays = np.array(list(arrived.values())) * 1000
    rate = len(arrived) / args.count
    print(f"delivered {len(arrived)}/{args.count} = {rate:.1%} (target >= 99 %)")
    if len(delays):
        print(f"delay: mean {delays.mean():.0f} ms, p95 {np.percentile(delays, 95):.0f} ms, "
              f"max {delays.max():.0f} ms (target <= 5000 ms)")
    out = ROOT / "logs" / "cloud_check.csv"
    out.parent.mkdir(exist_ok=True)
    new = not out.exists()
    with open(out, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["date", "sent", "delivered", "rate", "mean_ms", "p95_ms", "max_ms"])
        w.writerow([datetime.now().isoformat(timespec="seconds"), args.count, len(arrived), f"{rate:.4f}",
                    f"{delays.mean():.0f}" if len(delays) else "", f"{np.percentile(delays, 95):.0f}" if len(delays) else "",
                    f"{delays.max():.0f}" if len(delays) else ""])
    print(f"saved to {out}")


if __name__ == "__main__":
    main()
