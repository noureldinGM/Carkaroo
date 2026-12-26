/* ==========================================================================
   CARKAROO — MULTI-PHONE REMOTE CONTROLLER ENGINE
   Simultaneous multi-phone WebSocket sync + Context-Aware Hotkeys + Touchpad
   ========================================================================== */
(() => {
  "use strict";

  const statusEl = document.getElementById("r-status");
  const myNameEl = document.getElementById("r-my-name");
  const myDotEl = document.getElementById("r-my-dot");
  const slideBadgeEl = document.getElementById("r-slide-badge");
  const peersPillEl = document.getElementById("r-peers-pill");
  const slideTitleEl = document.getElementById("r-slide-title");
  const lastActEl = document.getElementById("r-last-act");
  const notesToggleBtn = document.getElementById("r-notes-toggle");
  const notesBoxEl = document.getElementById("r-notes-box");
  const notesTextEl = document.getElementById("r-notes-text");
  const nextSubEl = document.getElementById("btn-next-sub");
  const dynTitleEl = document.getElementById("r-dyn-title");
  const dynHintEl = document.getElementById("r-dyn-hint");
  const dynGridEl = document.getElementById("r-dyn-grid");
  const jumpGridEl = document.getElementById("r-jump-grid");
  const jumpToggleBtn = document.getElementById("btn-jump-toggle");
  const touchpadEl = document.getElementById("r-touchpad");
  const padDotEl = document.getElementById("r-pad-dot");
  const padLabelEl = document.getElementById("r-pad-label");
  const laserBtn = document.getElementById("btn-laser");
  const sensBtn = document.getElementById("btn-sens");

  const nameSheet = document.getElementById("r-name-sheet");
  const nameInput = document.getElementById("r-name-input");

  let myName = localStorage.getItem("carkaroo_remote_name") || "";
  let ws = null;
  let deckConnected = false;
  let deckState = {
    slide: 1,
    total: 20,
    act: 1,
    actName: "THE STORY",
    headline: "Outside the factory — Carkaroo.",
    notes: "",
    presenting: false,
    notesOpen: false,
    backupOpen: false,
    backupTab: 0,
    pairOpen: false,
    skipActive: false,
    nextLabel: "ENTER FACTORY",
    slideState: {},
  };

  let laserOn = false;
  let sensModes = [1.0, 1.4, 2.0];
  let sensIdx = 1;
  let connectedPhonesCount = 1;
  let lastDynKey = "";
  let wsConnected = false;
  let currentDeckCount = 0;
  let liveRttMs = null;
  const rtcPeers = new Map(); // deckId -> { pc, dc, pendingIce: [] }

  function getOpenUdpChannels() {
    const open = [];
    for (const peer of rtcPeers.values()) {
      if (peer.dc && peer.dc.readyState === "open") open.push(peer.dc);
    }
    return open;
  }

  function refreshStatusPill() {
    statusEl.classList.remove("live", "nodeck");
    if (!wsConnected) {
      statusEl.innerHTML = `<i class="dot"></i>RECONNECTING`;
      return;
    }
    if (currentDeckCount > 0) {
      statusEl.classList.add("live");
      const udpOpen = getOpenUdpChannels().length > 0;
      const mode = udpOpen ? "UDP" : "WS";
      const rttTxt = typeof liveRttMs === "number" ? ` · ${liveRttMs}ms` : "";
      statusEl.innerHTML = `<i class="dot"></i>${mode}${rttTxt}`;
    } else {
      statusEl.classList.add("nodeck");
      statusEl.innerHTML = `<i class="dot"></i>OPEN DECK`;
    }
  }

  function buzz(ms = 10) {
    try { navigator.vibrate?.(ms); } catch (_) {}
  }

  function send(obj) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (_) { return false; }
  }

  function sendCmd(action, value, label) {
    buzz(10);
    send({ type: "cmd", action, value, label: label || action });
  }

  // Build Slide Jump 1..20 grid
  for (let i = 1; i <= 20; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "r-jump-btn";
    b.dataset.slideJump = String(i);
    b.textContent = String(i);
    b.addEventListener("click", () => sendCmd("jump", i, `Slide ${i}`));
    jumpGridEl.appendChild(b);
  }
  const jumpBtns = [...jumpGridEl.querySelectorAll(".r-jump-btn")];

  jumpToggleBtn.addEventListener("click", () => {
    const show = jumpGridEl.hidden;
    jumpGridEl.hidden = !show;
    jumpToggleBtn.classList.toggle("y-on", show);
  });

  notesToggleBtn.addEventListener("click", () => {
    const show = notesBoxEl.hidden;
    notesBoxEl.hidden = !show;
    notesToggleBtn.classList.toggle("on", show);
  });

  // Primary Clicker
  document.getElementById("btn-prev").addEventListener("click", () => sendCmd("back", null, "Prev"));
  document.getElementById("btn-next").addEventListener("click", () => sendCmd("advance", null, deckState.nextLabel || "Next"));

  // Universal Hotkeys
  document.querySelectorAll(".r-key-btn").forEach((btn) => {
    btn.addEventListener("click", () => sendCmd(btn.dataset.act, undefined, btn.dataset.lbl || btn.dataset.act));
  });

  // ---------- Dynamic Context-Aware Controls Builder ----------
  function buildDynamicButtons(st) {
    const dynKey = JSON.stringify([st.slide, st.backupOpen, st.backupTab, st.skipActive, st.slideState]);
    if (dynKey === lastDynKey) return;
    lastDynKey = dynKey;

    const s = st.slide || 1;
    const ss = st.slideState || {};
    let title = `SLIDE ${s} CONTROLS`;
    let hint = "SYNCED LIVE";
    let cols3 = false;
    let items = [];

    if (st.backupOpen) {
      title = "BACKUP DECK OPEN · CONTROLS";
      hint = "KEYS 1-3 & X";
      items = [
        { k: "1", txt: "20-Run Latency", act: "backupTab", val: 0, cls: st.backupTab === 0 ? "active" : "" },
        { k: "2", txt: "Learning Transfer", act: "backupTab", val: 1, cls: st.backupTab === 1 ? "active" : "" },
        { k: "3", txt: "References", act: "backupTab", val: 2, cls: st.backupTab === 2 ? "active" : "" },
        { k: "X", txt: "Close Backup", act: "backup", val: false, cls: "danger" },
      ];
    } else if (st.skipActive) {
      title = "ANIMATION PLAYING";
      hint = "ANY TAP SKIPS";
      items = [
        { k: "SKIP", txt: "Skip Current Animation", act: "skip", cls: "active wide" },
      ];
    } else if (s === 1) {
      title = "SLIDE 1 · START GRID";
      items = [
        { k: "GO", txt: "Launch Race", act: "advance", cls: "active" },
        { k: "K", txt: "Boop Roo", act: "boop" },
      ];
    } else if (s === 2) {
      title = "SLIDE 2 · 3D FACTORY SHOCK";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Reset Factory" : "\"What is that?!\" Loss", act: "s2_trigger", cls: ss.interacted ? "danger wide" : "active wide" },
      ];
    } else if (s === 3) {
      title = "SLIDE 3 · LOSS & OLD TOOLS";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Reset Slide" : "Drop 90%->66% & Ask", act: "s3_trigger", cls: ss.interacted ? "danger wide" : "active wide" },
      ];
    } else if (s === 4) {
      title = "SLIDE 4 · ENTER CARKAROO";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Reset Question" : "Activate Carkaroo 3D", act: "s4_trigger", cls: ss.interacted ? "ok wide" : "active wide" },
      ];
    } else if (s === 5) {
      title = "SLIDE 5 · MEET ROO (PARTS 1-6)";
      hint = `${(ss.s5Counted || []).length} / 6 EXTRACTED`;
      cols3 = true;
      const counted = new Set(ss.s5Counted || []);
      const names = ["BW20-12F", "4WD+Motors", "3x IR", "L298N", "LM2596S", "Breadboard"];
      items = [
        { k: "DECK", txt: ss.s5Opened ? "Close Deck" : "Expand Deck", act: "s5_shell", cls: ss.s5Opened ? "ok" : "active" },
        { k: "A", txt: "Extract All 6", act: "s5_all", cls: counted.size === 6 ? "ok" : "" },
        { k: "K", txt: "Boop Roo", act: "boop" },
        ...names.map((n, i) => ({
          k: String(i + 1),
          txt: n,
          act: "s5_part",
          val: i,
          cls: ss.s5ActiveIdx === i ? "active" : counted.has(i) ? "ok" : "",
        })),
      ];
    } else if (s === 6) {
      title = "SLIDE 6 · OFFICE: TTE MODEL";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Next Slide" : "Hand TTE Paper (P20/50/80)", act: "advance", cls: "active wide" },
      ];
    } else if (s === 7) {
      title = "SLIDE 7 · OFFICE: SHORTAGE RISK";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Next Slide" : "Hand Risk Paper (0.85/0.20)", act: "advance", cls: "active wide" },
      ];
    } else if (s === 8) {
      title = "SLIDE 8 · OFFICE: PLANNER (1-3 & P)";
      hint = ss.s6Planned ? "PLANNER DISPATCHED S2" : "JUDGE PICK FIRST";
      items = [
        { k: "1", txt: "Judge Pick S1", act: "s6_pick", val: 0, cls: ss.s6JudgeIdx === 0 ? "active" : "" },
        { k: "2", txt: "Judge Pick S2", act: "s6_pick", val: 1, cls: ss.s6JudgeIdx === 1 ? "active" : "" },
        { k: "3", txt: "Judge Pick S3", act: "s6_pick", val: 2, cls: ss.s6JudgeIdx === 2 ? "active" : "" },
        { k: "P", txt: ss.s6Planned ? "Reset Planner" : "Run Planner (P)", act: ss.s6Planned ? "s6_reset" : "s6_plan", cls: ss.s6Planned ? "ok" : "active" },
      ];
    } else if (s === 9) {
      title = "SLIDE 9 · PAPER 4: TRAINING DATA";
      items = [
        { k: "SPACE", txt: "Enter Screening Room", act: "advance", cls: "active wide" },
      ];
    } else if (s >= 10 && s <= 13) {
      const n = s - 9;
      title = `SLIDE ${s} · SCREENING ROOM (TEST ${n})`;
      hint = ss.cinemaShowingResult ? "RESULT SHOWN" : (ss.cinemaMediaFs ? "FULLSCREEN" : (ss.s7Playing ? "VIDEO PLAYING" : "TEST MEDIA"));
      items = [
        { k: "SPACE", txt: ss.cinemaShowingResult ? (s === 13 ? "Enter Analysis Board" : `Next Test (${n + 1})`) : "Reveal Result", act: "advance", cls: "active wide" },
        { k: "V", txt: ss.s7Playing ? "Pause Video" : "Play Video", act: "s7_video", cls: ss.s7Playing ? "ok" : "" },
        { k: "M", txt: ss.cinemaMediaFs ? "Exit Fullscreen" : "Fullscreen Media", act: "s7_fs", cls: ss.cinemaMediaFs ? "active" : "" },
      ];
    } else if (s === 14) {
      title = "SLIDE 14 · ANALYSIS BOARD (LOSS)";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Next Board Graph" : "Write Explanation", act: "advance", cls: "active wide" },
      ];
    } else if (s === 15) {
      title = "SLIDE 15 · ANALYSIS BOARD (FORECAST)";
      hint = ss.s10Mode === "029" ? "0.29 ALARM ACTIVE" : "0.50 DEFAULT ACTIVE";
      items = [
        { k: "0.50", txt: "Default (90.9% Acc)", act: "s10_thresh", val: "050", cls: ss.s10Mode !== "029" ? "active" : "" },
        { k: "0.29", txt: "Alarm (96.3% Rec)", act: "s10_thresh", val: "029", cls: ss.s10Mode === "029" ? "active" : "" },
      ];
    } else if (s === 16) {
      title = "SLIDE 16 · BOARD: TRIP #15 LIMIT (R)";
      items = [
        { k: "R", txt: "Replay Trip #15 on Board", act: "s11_replay", cls: ss.s11Failed ? "danger wide" : "active wide" },
      ];
    } else if (s === 17) {
      title = "SLIDE 17 · CONCLUSION (SAVED FACTORY)";
      items = [
        { k: "NEXT", txt: "Multi-AGV Fleet", act: "advance", cls: "active" },
        { k: "K", txt: "Celebrate Wave", act: "boop" },
      ];
    } else if (s === 18) {
      title = "SLIDE 18 · REC 1: MULTI-AGV FLEET";
      items = [
        { k: "NEXT", txt: "Upgrade Roo v2.0", act: "advance", cls: "active" },
        { k: "K", txt: "Pulse Wave", act: "boop" },
      ];
    } else if (s === 19) {
      title = "SLIDE 19 · REC 2: ROO v2.0 UPGRADES";
      const onSet = new Set(ss.s12Upgrades || []);
      hint = `${onSet.size} / 5 ACTIVE`;
      cols3 = true;
      const upgs = [
        ["1", "cam", "Vision AI"],
        ["2", "steer", "Steering"],
        ["3", "batt", "Battery"],
        ["4", "radar", "Encoders"],
        ["5", "metal", "Metal+Spr"],
      ];
      items = [
        ...upgs.map(([k, id, txt]) => ({ k, txt, act: "s12_toggle", val: id, cls: onSet.has(id) ? "active" : "" })),
        { k: "C", txt: "Next Upgrade", act: "s12_next" },
        { k: "A", txt: onSet.size === 5 ? "Clear All" : "All 5 ON", act: "s12_all", cls: onSet.size === 5 ? "ok" : "" },
        { k: "K", txt: "Pulse Wave", act: "boop" },
      ];
    } else {
      const step = typeof ss.s20Step === "number" ? ss.s20Step : 0;
      title = "SLIDE 20 · AUTO FINALE (THE END)";
      hint = step === 0 ? "DRIFTING OUT..." : step === 1 ? "CHASING ROO..." : "UNDER ARREST!";
      items = [
        { k: "REPLAY", txt: step < 2 ? "Skip to Arrest Photo" : "Replay Full Finale", act: "s20_drop", cls: step === 2 ? "ok wide" : "active wide" },
        { k: "B", txt: "Open Backup Deck", act: "backup", val: true },
        { k: "HOME", txt: "Restart Slide 1", act: "home" },
      ];
    }

    dynTitleEl.textContent = title;
    dynHintEl.textContent = hint;
    dynGridEl.classList.toggle("cols-3", cols3);
    dynGridEl.innerHTML = "";
    items.forEach((it) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `r-dyn-btn ${it.cls || ""}`.trim();
      btn.innerHTML = `<span class="k-tag">${it.k}</span><span class="k-txt">${it.txt}</span>`;
      btn.addEventListener("click", () => sendCmd(it.act, it.val, it.txt));
      dynGridEl.appendChild(btn);
    });
  }

  function renderState() {
    const st = deckState;
    slideBadgeEl.textContent = `SLIDE ${st.slide} / ${st.total} · ACT ${st.act}`;
    slideTitleEl.textContent = st.headline || `Slide ${st.slide}`;
    notesTextEl.textContent = st.notes || "No speaker notes for this slide.";
    nextSubEl.textContent = st.nextLabel || "NEXT";

    document.getElementById("gk-presenting")?.classList.toggle("active", Boolean(st.presenting));
    document.getElementById("gk-backup")?.classList.toggle("active", Boolean(st.backupOpen));
    document.getElementById("gk-notes")?.classList.toggle("active", Boolean(st.notesOpen));
    document.getElementById("gk-pair")?.classList.toggle("active", Boolean(st.pairOpen));
    jumpBtns.forEach((b) => b.classList.toggle("active", parseInt(b.dataset.slideJump, 10) === st.slide));

    buildDynamicButtons(st);
  }

  function updateConnectionUi(connected, deckCount, remotes = [], lastAction = null, decksList = null) {
    wsConnected = connected;
    currentDeckCount = deckCount || 0;
    deckConnected = connected && currentDeckCount > 0;
    refreshStatusPill();

    if (!connected) {
      closeAllRtcPeers();
    } else if (Array.isArray(decksList)) {
      syncRtcPeers(decksList);
    }

    const count = remotes.length;
    connectedPhonesCount = Math.max(1, count);
    peersPillEl.textContent = `${count} ${count === 1 ? "PHONE" : "PHONES"}`;
    if (lastAction && lastAction.by && lastAction.label) {
      lastActEl.textContent = `Last: ${lastAction.by} -> ${lastAction.label}`;
    } else if (count > 1) {
      lastActEl.textContent = `Active team: ${remotes.map((r) => r.name).join(", ")}`;
    }
  }

  // ---------- Direct P2P WebRTC UDP DataChannel (ordered:false, maxRetransmits:0) ----------
  // Eliminates TCP head-of-line blocking & Node relay hop over Wi-Fi / hotspot!
  const udpBuf = new ArrayBuffer(16);
  const udpView = new DataView(udpBuf);

  function packUdpPacket(type, flags, seq, nx, ny, ts) {
    udpView.setUint8(0, type);
    udpView.setUint8(1, flags);
    udpView.setUint16(2, seq & 0xffff, true);
    udpView.setFloat32(4, nx, true);
    udpView.setFloat32(8, ny, true);
    udpView.setUint32(12, ts >>> 0, true);
    return udpBuf;
  }

  function closeRtcPeer(deckId) {
    const peer = rtcPeers.get(deckId);
    if (!peer) return;
    rtcPeers.delete(deckId);
    try { peer.dc?.close(); } catch (_) {}
    try { peer.pc?.close(); } catch (_) {}
  }

  function closeAllRtcPeers() {
    for (const id of [...rtcPeers.keys()]) closeRtcPeer(id);
    liveRttMs = null;
    refreshStatusPill();
  }

  async function startRtcToDeck(deckId) {
    if (typeof RTCPeerConnection === "undefined") return;
    if (rtcPeers.has(deckId)) return;
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      const dc = pc.createDataChannel("carkaroo-cursor", { ordered: false, maxRetransmits: 0 });
      dc.binaryType = "arraybuffer";
      const peer = { pc, dc, pendingIce: [], remoteSet: false };
      rtcPeers.set(deckId, peer);

      dc.addEventListener("open", () => {
        liveRttMs = null;
        refreshStatusPill();
        sendLatencyPing();
      });
      dc.addEventListener("close", () => {
        refreshStatusPill();
      });
      dc.addEventListener("message", (ev) => {
        if (!(ev.data instanceof ArrayBuffer) || ev.data.byteLength < 16) return;
        const dv = new DataView(ev.data);
        if (dv.getUint8(0) === 4) {
          const sentTs = dv.getUint32(12, true);
          const nowTs = performance.now() >>> 0;
          const rtt = Math.max(1, Math.min(999, (nowTs - sentTs) >>> 0));
          liveRttMs = rtt;
          refreshStatusPill();
        }
      });

      pc.addEventListener("icecandidate", (ev) => {
        if (ev.candidate) {
          send({ type: "rtc_ice", toId: deckId, candidate: ev.candidate });
        }
      });
      pc.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          closeRtcPeer(deckId);
          refreshStatusPill();
        }
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: "rtc_offer", toId: deckId, sdp: pc.localDescription });
    } catch (_) {
      closeRtcPeer(deckId);
    }
  }

  function syncRtcPeers(decksList) {
    const activeIds = new Set(decksList.map((d) => d.id));
    for (const id of [...rtcPeers.keys()]) {
      if (!activeIds.has(id)) closeRtcPeer(id);
    }
    for (const id of activeIds) {
      if (!rtcPeers.has(id)) startRtcToDeck(id);
    }
  }

  async function handleRtcAnswer(msg) {
    const peer = rtcPeers.get(msg.fromId);
    if (!peer || !msg.sdp) return;
    try {
      await peer.pc.setRemoteDescription(msg.sdp);
      peer.remoteSet = true;
      while (peer.pendingIce.length) {
        const cand = peer.pendingIce.shift();
        await peer.pc.addIceCandidate(cand).catch(() => {});
      }
    } catch (_) {
      closeRtcPeer(msg.fromId);
    }
  }

  async function handleRtcIce(msg) {
    const peer = rtcPeers.get(msg.fromId);
    if (!peer || !msg.candidate) return;
    if (!peer.remoteSet) {
      peer.pendingIce.push(msg.candidate);
      return;
    }
    try { await peer.pc.addIceCandidate(msg.candidate); } catch (_) {}
  }

  function sendLatencyPing() {
    if (!wsConnected || currentDeckCount <= 0) return;
    const openDcs = getOpenUdpChannels();
    if (openDcs.length > 0) {
      try {
        openDcs[0].send(packUdpPacket(3, 0, 0, 0, 0, performance.now() >>> 0));
        return;
      } catch (_) {}
    }
    send({ type: "ping", t: Math.round(performance.now()) });
  }
  setInterval(sendLatencyPing, 2500);

  // ---------- Zero-Jitter Touchpad (WebRTC UDP Fast-Path + Absolute Position + Mini-Dot) ----------
  let activePointerId = null;
  let lastX = 0, lastY = 0, startTime = 0, totalDist = 0;
  let curNx = 0.5, curNy = 0.5;
  let padW = 280, padH = 174;
  let posDirty = false;
  let rafId = 0;
  let lastSendAt = 0;
  let moveSeq = 0;

  function renderMiniDot() {
    if (!padDotEl) return;
    const px = curNx * padW - 7;
    const py = curNy * padH - 7;
    padDotEl.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
  }

  function measurePad() {
    const rect = touchpadEl.getBoundingClientRect();
    padW = Math.max(180, rect.width || 280);
    padH = Math.max(120, rect.height || 174);
    renderMiniDot();
  }
  window.addEventListener("resize", measurePad, { passive: true });
  measurePad();

  function sendCursorState(isEnd = false) {
    const now = performance.now();
    const dt = lastSendAt > 0 ? Math.min(200, Math.max(8, Math.round(now - lastSendAt))) : 16;
    moveSeq = (moveSeq + 1) & 0xffff;
    const flags = laserOn ? 1 : 0;

    // Fast path: Direct LAN WebRTC UDP DataChannel (16-byte binary, 0 TCP stalls, 0 server hop)
    const openDcs = getOpenUdpChannels();
    let sentViaUdp = false;
    if (openDcs.length > 0) {
      const pkt = packUdpPacket(isEnd ? 2 : 1, flags, moveSeq, curNx, curNy, now >>> 0);
      for (let i = 0; i < openDcs.length; i++) {
        const dc = openDcs[i];
        if (!isEnd && dc.bufferedAmount > 512) continue;
        try {
          dc.send(pkt);
          sentViaUdp = true;
        } catch (_) {}
      }
      if (sentViaUdp && openDcs.length >= currentDeckCount) {
        lastSendAt = now;
        posDirty = false;
        return;
      }
    }

    // Fallback path: Zero-wait WebSocket with backpressure guard (absolute nx, ny -> zero drift)
    if (!isEnd && ws && ws.readyState === WebSocket.OPEN && ws.bufferedAmount > 1024) {
      return;
    }
    if (!isEnd && now - lastSendAt < 9) return;

    lastSendAt = now;
    posDirty = false;
    const nx = Math.round(curNx * 10000) / 10000;
    const ny = Math.round(curNy * 10000) / 10000;
    const payload = { type: isEnd ? "cursor_end" : "cursor_move", nx, ny, dt, seq: moveSeq, laser: laserOn };
    if (isEnd) payload.end = true;
    send(payload);
  }

  function cursorRafTick() {
    rafId = 0;
    if (posDirty) {
      sendCursorState(false);
    }
    if (posDirty) {
      rafId = requestAnimationFrame(cursorRafTick);
    }
  }

  function scheduleCursorSend() {
    posDirty = true;
    // Leading-edge immediate send cuts 8-16ms of RAF wait latency on phones!
    if (performance.now() - lastSendAt >= 9) {
      sendCursorState(false);
    }
    if (posDirty && !rafId) {
      rafId = requestAnimationFrame(cursorRafTick);
    }
  }

  // Prevent iOS Safari / Android Chrome from hijacking long drags on the touchpad
  touchpadEl.addEventListener("touchmove", (e) => {
    if (activePointerId !== null) e.preventDefault();
  }, { passive: false });

  touchpadEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    touchpadEl.setPointerCapture?.(e.pointerId);
    measurePad();
    activePointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    startTime = performance.now();
    lastSendAt = startTime;
    totalDist = 0;
    touchpadEl.classList.add("touching");
    padLabelEl.textContent = laserOn ? "LASER POINTER ACTIVE" : "MOVING CURSOR ON SCREEN...";
  });

  touchpadEl.addEventListener("pointermove", (e) => {
    if (e.pointerId !== activePointerId) return;
    e.preventDefault();
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (dx === 0 && dy === 0) return;
    const stepPx = Math.hypot(dx, dy);
    totalDist += stepPx;
    const mult = sensModes[sensIdx];
    // Natural pointer acceleration: pinpoint at low speed, effortless across 16:9 on flicks
    const accel = 1 + Math.min(0.65, stepPx * 0.025);
    curNx = Math.max(0.01, Math.min(0.99, curNx + (dx / padW) * 1.15 * mult * accel));
    curNy = Math.max(0.01, Math.min(0.99, curNy + (dy / padH) * 1.05 * mult * accel));
    renderMiniDot();
    scheduleCursorSend();
  });

  function endTouch(e) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    touchpadEl.classList.remove("touching");
    padLabelEl.textContent = laserOn ? "LASER LOCKED ON · DRAG TO POINT" : "DRAG TO MOVE CURSOR · TAP TO CLICK";
    const dt = performance.now() - startTime;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    sendCursorState(true);
    // Crisp tap-to-click with exact coordinates
    if (totalDist < 9 && dt < 280 && !laserOn) {
      buzz(14);
      send({ type: "cursor_click", nx: Math.round(curNx * 10000) / 10000, ny: Math.round(curNy * 10000) / 10000 });
    }
  }
  touchpadEl.addEventListener("pointerup", endTouch);
  touchpadEl.addEventListener("pointercancel", endTouch);

  document.getElementById("btn-pad-click").addEventListener("click", () => {
    buzz(14);
    send({ type: "cursor_click", nx: Math.round(curNx * 10000) / 10000, ny: Math.round(curNy * 10000) / 10000 });
  });

  laserBtn.addEventListener("click", () => {
    laserOn = !laserOn;
    laserBtn.classList.toggle("on", laserOn);
    touchpadEl.classList.toggle("laser-on", laserOn);
    padLabelEl.textContent = laserOn ? "LASER LOCKED ON · DRAG TO POINT" : "DRAG TO MOVE CURSOR · TAP TO CLICK";
    buzz(12);
    send({ type: "cursor_laser", active: laserOn });
  });

  sensBtn.addEventListener("click", () => {
    sensIdx = (sensIdx + 1) % sensModes.length;
    sensBtn.textContent = `${sensModes[sensIdx].toFixed(1)}x`;
  });

  document.getElementById("btn-center").addEventListener("click", () => {
    buzz(8);
    curNx = 0.5;
    curNy = 0.5;
    renderMiniDot();
    send({ type: "cursor_center" });
    sendCursorState(true);
  });

  document.getElementById("btn-hide-cur").addEventListener("click", () => {
    laserOn = false;
    laserBtn.classList.remove("on");
    touchpadEl.classList.remove("laser-on");
    padLabelEl.textContent = "DRAG TO MOVE CURSOR · TAP TO CLICK";
    send({ type: "cursor_hide" });
  });

  // ---------- Teammate Name Picker ----------
  function openNameSheet(open) {
    nameSheet.classList.toggle("open", open);
    nameSheet.setAttribute("aria-hidden", String(!open));
    if (open) { nameInput.value = myName; nameInput.focus(); }
  }
  function applyName(nextName) {
    const clean = String(nextName || "").trim().slice(0, 18);
    if (!clean) return;
    myName = clean;
    localStorage.setItem("carkaroo_remote_name", myName);
    myNameEl.textContent = myName;
    send({ type: "rename", name: myName });
    openNameSheet(false);
  }
  document.getElementById("r-name-btn").addEventListener("click", () => openNameSheet(true));
  document.getElementById("r-sheet-close").addEventListener("click", () => openNameSheet(false));
  nameSheet.addEventListener("click", (e) => { if (e.target === nameSheet) openNameSheet(false); });
  document.querySelectorAll(".r-preset-names button").forEach((b) => b.addEventListener("click", () => applyName(b.dataset.preset)));
  document.getElementById("r-name-form").addEventListener("submit", (e) => { e.preventDefault(); applyName(nameInput.value); });

  // ---------- Laptop Keyboard Shortcuts (when /remote is opened on a laptop) ----------
  window.addEventListener("keydown", (e) => {
    if (nameSheet.classList.contains("open")) return;
    if (document.activeElement && document.activeElement.matches("input, textarea")) return;
    const k = e.key.toLowerCase();
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
      e.preventDefault();
      sendCmd("advance", null, deckState.nextLabel || "Next");
    } else if (e.key === "ArrowLeft" || e.key === "PageUp" || e.key === "Backspace") {
      e.preventDefault();
      sendCmd("back", null, "Prev");
    } else if (k === "l") {
      e.preventDefault();
      laserBtn.click();
    } else if (k === "b") {
      e.preventDefault();
      sendCmd("backup", undefined, "Backup Deck");
    } else if (k === "n") {
      e.preventDefault();
      sendCmd("nextSlide", undefined, "Next Slide");
    } else if (k === "k") {
      e.preventDefault();
      sendCmd("boop", undefined, "Boop Roo");
    } else if (e.key === "Home") {
      e.preventDefault();
      sendCmd("home", undefined, "Slide 1");
    } else if (e.key === "End") {
      e.preventDefault();
      sendCmd("end", undefined, "Slide 20");
    }
  });

  // ---------- WebSocket Connection (Auto-Reconnect!) ----------
  function connect() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const q = myName ? `&name=${encodeURIComponent(myName)}` : "";
    const url = `${proto}//${location.host}/ws?role=remote${q}`;
    const sock = new WebSocket(url);
    ws = sock;

    sock.addEventListener("message", (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      if (msg.type === "welcome") {
        if (!myName && msg.name) myName = msg.name;
        myNameEl.textContent = myName || msg.name || "Phone";
        if (msg.color) {
          myDotEl.style.background = msg.color;
          if (padDotEl) {
            padDotEl.style.background = msg.color;
            padDotEl.style.boxShadow = `0 0 12px ${msg.color}`;
          }
        }
        updateConnectionUi(true, msg.deckCount || 0, msg.remotes || [], null, msg.decks || []);
        sendLatencyPing();
      } else if (msg.type === "presence") {
        updateConnectionUi(true, msg.deckCount || 0, msg.remotes || [], msg.lastAction, msg.decks || null);
      } else if (msg.type === "deck_state" && msg.state) {
        deckState = msg.state;
        renderState();
      } else if (msg.type === "rtc_answer") {
        handleRtcAnswer(msg);
      } else if (msg.type === "rtc_ice") {
        handleRtcIce(msg);
      } else if (msg.type === "pong" && typeof msg.t === "number") {
        if (getOpenUdpChannels().length === 0) {
          liveRttMs = Math.max(1, Math.min(999, Math.round(performance.now() - msg.t)));
          refreshStatusPill();
        }
      }
    });

    sock.addEventListener("close", () => {
      if (ws === sock) ws = null;
      updateConnectionUi(false, 0, []);
      setTimeout(connect, 1500);
    });
    sock.addEventListener("error", () => { try { sock.close(); } catch (_) {} });
  }

  renderState();
  connect();
})();
