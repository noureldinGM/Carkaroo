"""Tests for Roo wireless provisioning bridge and /roo Studio routes."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
import threading

import pytest

from agv_brain.bus import MemoryBus
from agv_brain.dashboard.server import DashboardServer
from agv_brain.roo_bridge import RooBridge, http_get_roo, http_post_roo
from agv_brain.simulator import load_context


def _req(url: str, method: str = "GET", body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=3) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def test_roo_studio_route_and_status():
    bus = MemoryBus()
    ctx = load_context()
    srv = DashboardServer(bus, ctx, host="127.0.0.1", port=0)
    port = srv.httpd.server_address[1]
    base = f"http://127.0.0.1:{port}"
    try:
        code, html = _req(f"{base}/roo")
        assert code == 200
        assert b"Roo Wireless" in html
        assert b"/static/roo-3d.js" in html

        code, raw = _req(f"{base}/api/roo/status")
        assert code == 200
        data = json.loads(raw)
        assert data["car_id"] == "AGV-1"
        assert data["local"] is True
        assert "defaults" in data
        assert "roo" in data

        # Empty config payload is rejected cleanly with 400
        code, raw = _req(f"{base}/api/roo/config", method="POST", body={})
        assert code == 400
        assert "error" in json.loads(raw)

        # Invalid IP rejected with 400
        code, raw = _req(f"{base}/api/roo/config", method="POST", body={"broker_ip": "not-an-ip"})
        assert code == 400
    finally:
        srv.stop()


def test_roo_bridge_pushes_via_http_mock(monkeypatch):
    received = []

    class FakeRooHandler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            body = json.dumps({"ok": True, "id": "AGV-1", "wifi_ssid": "LabWiFi", "broker_ip": "192.168.137.1"}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            n = int(self.headers.get("Content-Length") or 0)
            received.append(json.loads(self.rfile.read(n)))
            body = b'{"ok":true,"saved":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    httpd = HTTPServer(("127.0.0.1", 0), FakeRooHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    try:
        monkeypatch.setattr("agv_brain.roo_bridge.ROO_HTTP_PORT", port)
        info = http_get_roo("127.0.0.1")
        assert info is not None and info["wifi_ssid"] == "LabWiFi"

        bridge = RooBridge(listen=False)
        code, resp = bridge.push_config(
            app=None,
            bus=None,
            body={
                "wifi_ssid": "NewHotspot",
                "wifi_password": "secretpassword",
                "broker_ip": "192.168.137.1",
                "device_key": "NEWKEY1234567890",
                "target_ip": "127.0.0.1",
            },
        )
        assert code == 200
        assert resp["ok"] is True
        assert resp["via"] == "http"
        assert received == [{
            "wifi_ssid": "NewHotspot",
            "wifi_password": "secretpassword",
            "broker_ip": "192.168.137.1",
            "device_key": "NEWKEY1234567890",
        }]
    finally:
        httpd.shutdown()
