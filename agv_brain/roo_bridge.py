"""Wireless provisioning bridge for AGV Car "Roo" (BW20-12F / RTL8721Dx).

Talks to Roo without a USB cable across all three wireless paths:
  1. Direct LAN HTTP (:80) using auto-discovered IP from Roo's UDP beacon (:41234)
     — works even when the MQTT key is wrong or the broker IP changed!
  2. Fallback SoftAP HTTP (http://192.168.4.1/api/config on "Roo-Setup" Wi-Fi)
     — works even when moving Roo to a brand-new Wi-Fi network!
  3. Live MQTT command (factory/car/AGV-1/cmd with {"type": "config", ...})
     — works anytime Roo is already connected to the broker!
"""

from __future__ import annotations

import ipaddress
import json
import secrets
import socket
import threading
import time
import urllib.error
import urllib.request
from typing import Any

from agv_brain import protocol as P
from agv_brain.broker import lan_addresses

DISCOVERY_PORT = 41234
ROO_HTTP_PORT = 80
AP_FALLBACK_IPS = ("192.168.4.1", "192.168.43.1")
BEACON_TTL_S = 18.0


def preferred_broker_ip() -> str:
    """Pick the best laptop IP for Roo (prefers Windows Mobile Hotspot 192.168.137.1)."""
    addrs = lan_addresses()
    for ip in addrs:
        if ip == "192.168.137.1":
            return ip
    for ip in addrs:
        if ip.startswith("192.168."):
            return ip
    return addrs[0] if addrs else "192.168.137.1"


def _mask_key(key: str | None) -> str:
    if not key:
        return ""
    if len(key) <= 6:
        return "***"
    return f"{key[:3]}...{key[-3:]}"


def _valid_ip(ip: str) -> bool:
    try:
        ipaddress.ip_address(ip.strip())
        return True
    except ValueError:
        return False


def http_get_roo(ip: str, timeout: float = 0.85) -> dict | None:
    if not _valid_ip(ip):
        return None
    url = f"http://{ip.strip()}:{ROO_HTTP_PORT}/api/config"
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
            return data if isinstance(data, dict) else None
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError):
        return None


def http_post_roo(ip: str, payload: dict, timeout: float = 2.2) -> tuple[bool, dict | str]:
    if not _valid_ip(ip):
        return False, "Invalid IP address."
    url = f"http://{ip.strip()}:{ROO_HTTP_PORT}/api/config"
    raw = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=raw,
        method="POST",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            data = json.loads(body) if body else {"ok": True}
            if 200 <= resp.status < 300 and isinstance(data, dict) and data.get("ok", True):
                return True, data
            return False, str(data.get("error") if isinstance(data, dict) else f"HTTP {resp.status}")
    except urllib.error.HTTPError as exc:
        return False, f"Roo returned HTTP {exc.code}"
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError) as exc:
        return False, str(exc)


class RooBridge:
    """Listens for Roo's UDP LAN beacons and handles multi-transport wireless config pushes."""

    def __init__(self, car_id: str = "AGV-1", listen: bool = True):
        self.car_id = car_id
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._beacons: dict[str, dict[str, Any]] = {}
        self._sock: socket.socket | None = None
        self._thread: threading.Thread | None = None
        if listen:
            self._start_listener()

    def _start_listener(self) -> None:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        except OSError:
            pass
        sock.settimeout(0.8)
        try:
            sock.bind(("0.0.0.0", DISCOVERY_PORT))
        except OSError:
            sock.close()
            return
        self._sock = sock
        self._thread = threading.Thread(target=self._rx_loop, name="roo-udp", daemon=True)
        self._thread.start()

    def _rx_loop(self) -> None:
        assert self._sock is not None
        while not self._stop.is_set():
            try:
                data, addr = self._sock.recvfrom(1024)
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                msg = json.loads(data.decode("utf-8", errors="strict"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            if not isinstance(msg, dict) or not msg.get("id"):
                continue
            cid = str(msg["id"])
            rx_ip = addr[0]
            if not msg.get("sta_ip") and rx_ip not in AP_FALLBACK_IPS:
                msg["sta_ip"] = rx_ip
            msg["rx_ip"] = rx_ip
            msg["seen_at"] = time.time()
            with self._lock:
                self._beacons[cid] = msg

    def stop(self) -> None:
        self._stop.set()
        if self._sock:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None

    def probe_udp(self) -> None:
        """Broadcast a lightweight discovery ping so Roo replies immediately."""
        targets = {"255.255.255.255", "192.168.137.255", "192.168.4.255"}
        for ip in lan_addresses():
            parts = ip.split(".")
            if len(parts) == 4:
                targets.add(f"{parts[0]}.{parts[1]}.{parts[2]}.255")
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            for tgt in targets:
                try:
                    sock.sendto(b"ROO_DISCOVER", (tgt, DISCOVERY_PORT))
                except OSError:
                    pass
        finally:
            sock.close()

    def latest_beacon(self, car_id: str | None = None) -> dict[str, Any] | None:
        cid = car_id or self.car_id
        with self._lock:
            b = self._beacons.get(cid)
            if not b:
                return None
            age = time.time() - float(b.get("seen_at", 0))
            if age > BEACON_TTL_S:
                return None
            out = dict(b)
            out["age_s"] = round(age, 1)
            return out

    def status(self, app, local: bool, probe: bool = False) -> dict[str, Any]:
        car_id = app.car_id if app else self.car_id
        mqtt_online = False
        if app:
            for d in app.devices():
                if d.get("id") == car_id:
                    mqtt_online = bool(d.get("online"))
                    break

        if probe:
            self.probe_udp()
            time.sleep(0.18)

        beacon = self.latest_beacon(car_id)
        lan_ip = None
        if beacon:
            cand = str(beacon.get("sta_ip") or beacon.get("rx_ip") or "").strip()
            if _valid_ip(cand) and cand not in AP_FALLBACK_IPS:
                lan_ip = cand

        roo_info: dict[str, Any] | None = dict(beacon) if beacon else None
        ap_ip: str | None = None

        if probe and lan_ip:
            live = http_get_roo(lan_ip, timeout=0.65)
            if live:
                roo_info = live
                roo_info["rx_ip"] = lan_ip

        if probe or (not mqtt_online and not lan_ip):
            for cand in AP_FALLBACK_IPS:
                ap_data = http_get_roo(cand, timeout=0.35 if not probe else 0.65)
                if ap_data:
                    ap_ip = cand
                    roo_info = ap_data
                    break

        if ap_ip:
            transport = "ap"
        elif lan_ip:
            transport = "lan"
        elif mqtt_online:
            transport = "mqtt"
        else:
            transport = "none"

        key = app.broker.keys.get(car_id) if (local and app and app.broker) else None
        return {
            "car_id": car_id,
            "local": local,
            "mqtt_online": mqtt_online,
            "lan_ip": lan_ip,
            "ap_ip": ap_ip,
            "transport": transport,
            "roo": {
                "wifi_ssid": str(roo_info.get("wifi_ssid") or "") if roo_info else "",
                "broker_ip": str(roo_info.get("broker_ip") or "") if roo_info else "",
                "key_hint": str(roo_info.get("key_hint") or "") if roo_info else "",
                "wifi_up": bool(roo_info.get("wifi_up")) if roo_info else False,
                "mqtt_ready": bool(roo_info.get("mqtt_ready")) if roo_info else mqtt_online,
                "ap_active": bool(roo_info.get("ap_active")) if roo_info else bool(ap_ip),
                "sta_ip": str(roo_info.get("sta_ip") or lan_ip or "") if roo_info else (lan_ip or ""),
                "state": str(roo_info.get("state") or ("ONLINE" if mqtt_online else "OFFLINE")) if roo_info else ("ONLINE" if mqtt_online else "OFFLINE"),
                "battery": roo_info.get("battery") if roo_info else None,
            },
            "defaults": {
                "broker_ip": preferred_broker_ip(),
                "broker_port": app.broker.port if (app and app.broker) else 1883,
                "device_key": key,
                "key_hint": _mask_key(key),
                "setup_ap_ssid": "Roo-Setup",
                "setup_ap_ip": "192.168.4.1",
            },
        }

    def push_config(self, app, bus, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        car_id = app.car_id if app else self.car_id
        payload: dict[str, str] = {}

        if isinstance(body.get("wifi_ssid"), str) and body["wifi_ssid"].strip():
            ssid = body["wifi_ssid"].strip()
            if len(ssid) > 63:
                return 400, {"error": "Wi-Fi name is too long (max 63 characters)."}
            payload["wifi_ssid"] = ssid

        if "wifi_password" in body and body["wifi_password"] is not None:
            if not isinstance(body["wifi_password"], str):
                return 400, {"error": "Wi-Fi password must be text."}
            if body["wifi_password"] != "":
                if len(body["wifi_password"]) > 63:
                    return 400, {"error": "Wi-Fi password is too long (max 63 characters)."}
                payload["wifi_password"] = body["wifi_password"]
            elif body.get("open_wifi"):
                payload["wifi_password"] = ""

        if isinstance(body.get("broker_ip"), str) and body["broker_ip"].strip():
            bip = body["broker_ip"].strip()
            if not _valid_ip(bip):
                return 400, {"error": "Broker IP must be a valid IPv4 address (e.g. 192.168.137.1)."}
            payload["broker_ip"] = bip

        if isinstance(body.get("device_key"), str) and body["device_key"].strip():
            dkey = body["device_key"].strip()
            if len(dkey) > 47:
                return 400, {"error": "API key is too long (max 47 characters)."}
            payload["device_key"] = dkey

        if not payload:
            return 400, {"error": "Enter at least one value (Wi-Fi name, password, broker IP, or API key)."}

        target_ip = str(body.get("target_ip") or "").strip()
        if target_ip and not _valid_ip(target_ip):
            return 400, {"error": "Roo IP must be a valid IPv4 address."}

        # Build prioritized HTTP candidate list: explicit IP -> discovered LAN IP -> Roo-Setup AP
        candidates: list[tuple[str, str]] = []
        if target_ip:
            candidates.append((target_ip, "http"))
        beacon = self.latest_beacon(car_id)
        if beacon:
            bip = str(beacon.get("sta_ip") or beacon.get("rx_ip") or "").strip()
            if _valid_ip(bip) and bip not in [c[0] for c in candidates]:
                candidates.append((bip, "lan_http"))
        for ap_ip in AP_FALLBACK_IPS:
            if ap_ip not in [c[0] for c in candidates]:
                candidates.append((ap_ip, "ap_http"))

        # 1. Try direct HTTP first (gives immediate confirmation that Roo wrote to flash!)
        last_err = ""
        for ip, mode in candidates:
            timeout = 1.6 if mode != "ap_http" else 0.9
            ok, res = http_post_roo(ip, payload, timeout=timeout)
            if ok:
                return 200, {
                    "ok": True,
                    "via": mode,
                    "ip": ip,
                    "saved": True,
                    "message": f"Saved to Roo's flash via {ip}. Roo is applying settings now.",
                }
            last_err = str(res)

        # 2. Fallback to live MQTT command if Roo is connected to the broker
        mqtt_online = False
        if app:
            for d in app.devices():
                if d.get("id") == car_id:
                    mqtt_online = bool(d.get("online"))
                    break
        if mqtt_online and bus is not None:
            mqtt_msg = {"type": "config", **payload}
            bus.publish(P.car_cmd(car_id), mqtt_msg, qos=1)
            return 200, {
                "ok": True,
                "via": "mqtt",
                "saved": True,
                "message": "Sent to Roo over MQTT. Roo saved to flash and is reconnecting.",
            }

        return 503, {
            "error": (
                "Roo was not reachable on Wi-Fi or Roo-Setup AP. "
                "Power Roo on, wait ~20 s for the 'Roo-Setup' Wi-Fi hotspot if it isn't on your Wi-Fi, "
                "connect your laptop to 'Roo-Setup', and click Sync again."
            ),
            "detail": last_err,
        }

    def rotate_and_sync_key(self, app, bus) -> tuple[int, dict[str, Any]]:
        """Generate a new AGV-1 key and push it wirelessly to Roo without losing sync."""
        if not app or not app.broker:
            return 409, {"error": "The MQTT broker is not running."}
        car_id = app.car_id
        new_key = secrets.token_urlsafe(12)

        # If Roo is reachable over HTTP (LAN or AP), rotate broker first then push via HTTP
        beacon = self.latest_beacon(car_id)
        http_targets: list[str] = []
        if beacon:
            bip = str(beacon.get("sta_ip") or beacon.get("rx_ip") or "").strip()
            if _valid_ip(bip):
                http_targets.append(bip)
        http_targets.extend(ip for ip in AP_FALLBACK_IPS if ip not in http_targets)

        for ip in http_targets:
            if http_get_roo(ip, timeout=0.5):
                app.broker.set_key(car_id, new_key)
                ok, _ = http_post_roo(ip, {"device_key": new_key}, timeout=1.8)
                if ok:
                    return 200, {
                        "ok": True,
                        "key": new_key,
                        "synced": True,
                        "via": "http",
                        "message": f"New key generated and synced straight to Roo ({ip})!",
                    }

        # Else if Roo is online via MQTT, send the new key BEFORE invalidating the old one!
        mqtt_online = any(d.get("id") == car_id and d.get("online") for d in app.devices())
        if mqtt_online and bus is not None:
            bus.publish(P.car_cmd(car_id), {"type": "config", "device_key": new_key}, qos=1)
            time.sleep(0.35)
            app.broker.set_key(car_id, new_key)
            return 200, {
                "ok": True,
                "key": new_key,
                "synced": True,
                "via": "mqtt",
                "message": "New key pushed to Roo over MQTT and activated on the broker!",
            }

        # Roo is offline: still rotate on broker and show the new key so user can sync once connected
        app.broker.set_key(car_id, new_key)
        return 200, {
            "ok": True,
            "key": new_key,
            "synced": False,
            "via": "broker_only",
            "message": "New key generated on Carkroo. Connect to Roo and click Sync to push it.",
        }
