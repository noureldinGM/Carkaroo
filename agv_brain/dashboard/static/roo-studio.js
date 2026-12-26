(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const form = $("roo-form");
  const fSsid = $("f-ssid");
  const fPass = $("f-pass");
  const fKey = $("f-key");
  const fBroker = $("f-broker");
  const fTarget = $("f-target");
  const brokerPreview = $("broker-preview");

  const navChip = $("nav-chip");
  const navChipText = $("nav-chip-text");
  const viaBadge = $("via-badge");
  const syncBtn = $("btn-sync");
  const syncLabel = syncBtn.querySelector(".btn-label");
  const syncMsg = $("sync-msg");
  const btnScan = $("btn-scan");
  const btnPullKey = $("btn-pull-key");
  const btnRotateKey = $("btn-rotate-key");
  const togglePass = $("toggle-pass");

  // Launch the real 3D emerald-green 4WD Roo sweeping across the full-bleed poster!
  const stage = window.RooPosterStage
    ? window.RooPosterStage($("roo-3d-canvas"))
    : { celebrate() {}, resize() {} };

  let lastStatus = null;
  let userEditedSsid = false;
  let userEditedKey = false;
  let userEditedBroker = false;

  fSsid.addEventListener("input", () => { userEditedSsid = true; });
  fKey.addEventListener("input", () => { userEditedKey = true; });
  fBroker.addEventListener("input", () => {
    userEditedBroker = true;
    brokerPreview.textContent = fBroker.value.trim() || "192.168.137.1";
  });

  togglePass.addEventListener("click", () => {
    const show = fPass.type === "password";
    fPass.type = show ? "text" : "password";
    togglePass.textContent = show ? "Hide" : "Show";
  });

  function setMessage(text, tone = "") {
    syncMsg.textContent = text;
    syncMsg.className = tone ? `sync-msg ${tone}` : "sync-msg";
  }

  function renderStatus(data) {
    lastStatus = data;
    const t = data.transport || "none";
    const roo = data.roo || {};
    const defs = data.defaults || {};

    if (t === "ap") {
      navChip.dataset.state = "ap";
      navChipText.textContent = `Roo-Setup AP · ${data.ap_ip || "192.168.4.1"}`;
      viaBadge.textContent = "SETUP AP";
      viaBadge.className = "via-badge ap";
    } else if (t === "lan") {
      navChip.dataset.state = "online";
      navChipText.textContent = roo.mqtt_ready
        ? `Online · ${data.lan_ip}`
        : `LAN Found · ${data.lan_ip}`;
      viaBadge.textContent = roo.mqtt_ready ? "ONLINE · LAN" : "LAN DIRECT";
      viaBadge.className = "via-badge ok";
    } else if (t === "mqtt") {
      navChip.dataset.state = "online";
      navChipText.textContent = `Online · MQTT`;
      viaBadge.textContent = "MQTT LIVE";
      viaBadge.className = "via-badge ok";
    } else {
      navChip.dataset.state = "offline";
      navChipText.textContent = "Waiting for Roo";
      viaBadge.textContent = "NOT FOUND";
      viaBadge.className = "via-badge";
    }

    // Auto-fill fields gently without clobbering user edits
    if (!userEditedSsid && roo.wifi_ssid && !fSsid.value) {
      fSsid.value = roo.wifi_ssid;
    }
    if (!userEditedBroker) {
      const bip = defs.broker_ip || roo.broker_ip || "192.168.137.1";
      fBroker.value = bip;
      brokerPreview.textContent = bip;
    }
    if (!userEditedKey && defs.device_key && !fKey.value) {
      fKey.value = defs.device_key;
    }

    if (!data.local) {
      syncBtn.disabled = true;
      setMessage("Open this page on the Carkaroo laptop (localhost) to sync Roo.", "warn");
    }
  }

  async function refreshStatus(probe = false) {
    if (probe) btnScan.classList.add("spinning");
    try {
      const res = await fetch(`/api/roo/status${probe ? "?probe=1" : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      renderStatus(data);
    } catch (_) {
      // Quiet retry on next poll
    } finally {
      if (probe) btnScan.classList.remove("spinning");
    }
  }

  btnScan.addEventListener("click", () => {
    setMessage("Scanning Wi-Fi & Roo-Setup hotspot…");
    refreshStatus(true).then(() => {
      if (lastStatus && lastStatus.transport !== "none") {
        setMessage("Roo detected and ready to sync.", "ok");
      } else {
        setMessage('Not found yet. Connect laptop Wi-Fi to "Roo-Setup" and try again.', "warn");
      }
    });
  });

  btnPullKey.addEventListener("click", () => {
    const key = lastStatus?.defaults?.device_key;
    if (key) {
      fKey.value = key;
      userEditedKey = true;
      setMessage("Loaded active AGV-1 key from Carkaroo.", "ok");
    } else {
      setMessage("No active broker key available on this host.", "warn");
    }
  });

  btnRotateKey.addEventListener("click", async () => {
    if (!confirm("Generate a brand-new AGV-1 API key and sync it to Roo?")) return;
    btnRotateKey.disabled = true;
    setMessage("Rotating key and syncing to Roo…");
    try {
      const res = await fetch("/api/roo/rotate-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Could not rotate key.", "err");
        return;
      }
      if (data.key) {
        fKey.value = data.key;
        userEditedKey = true;
      }
      if (data.synced) {
        stage.celebrate();
        setMessage(data.message || "New key synced to Roo!", "ok");
      } else {
        setMessage(data.message || "New key created. Click Sync to push it.", "warn");
      }
      refreshStatus(false);
    } catch (err) {
      setMessage("Could not reach the Carkaroo server.", "err");
    } finally {
      btnRotateKey.disabled = false;
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {};
    if (fSsid.value.trim()) payload.wifi_ssid = fSsid.value.trim();
    if (fPass.value) payload.wifi_password = fPass.value;
    if (fKey.value.trim()) payload.device_key = fKey.value.trim();
    if (fBroker.value.trim()) payload.broker_ip = fBroker.value.trim();
    if (fTarget.value.trim()) payload.target_ip = fTarget.value.trim();

    if (!payload.wifi_ssid && !payload.wifi_password && !payload.device_key && !payload.broker_ip) {
      setMessage("Enter Wi-Fi name, password, or API key first.", "warn");
      return;
    }

    syncBtn.disabled = true;
    syncLabel.textContent = "Syncing to Roo…";
    setMessage("Writing configuration to Roo's flash…");

    try {
      const res = await fetch("/api/roo/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Could not reach Roo.", "err");
        return;
      }
      stage.celebrate();
      fPass.value = "";
      setMessage(data.message || "Saved to Roo's flash! Reconnecting now.", "ok");
      setTimeout(() => refreshStatus(true), 2200);
    } catch (_) {
      setMessage("Could not reach the Carkaroo server.", "err");
    } finally {
      syncBtn.disabled = false;
      syncLabel.textContent = "Sync to Roo";
    }
  });

  refreshStatus(true);
  setInterval(() => refreshStatus(false), 4000);
})();
