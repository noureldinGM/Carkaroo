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
    total: 13,
    act: 1,
    actName: "PROBLEM",
    headline: "Carkaroo: fewer line stops.",
    notes: "",
    presenting: false,
    notesOpen: false,
    backupOpen: false,
    backupTab: 0,
    pairOpen: false,
    skipActive: false,
    nextLabel: "LAUNCH RACE",
    slideState: {},
  };

  let laserOn = false;
  let sensModes = [1.0, 1.4, 2.0];
  let sensIdx = 1;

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

  // Build Slide Jump 1..13 grid
  for (let i = 1; i <= 13; i++) {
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
      title = "SLIDE 2 · EMPTY BIN";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Reset Line" : "Empty Bin & Stop", act: "s2_trigger", cls: ss.interacted ? "danger" : "active" },
        { k: "K", txt: "Boop Roo", act: "boop" },
      ];
    } else if (s === 3) {
      title = "SLIDE 3 · OECD PRODUCTIVITY";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Reset to 90%" : "Drop 90% -> 66%", act: "s3_trigger", cls: ss.interacted ? "danger wide" : "active wide" },
      ];
    } else if (s === 4) {
      title = "SLIDE 4 · THE GAP";
      items = [
        { k: "SPACE", txt: ss.interacted ? "Reset Roo" : "Drive Roo Into Gap", act: "s4_trigger", cls: ss.interacted ? "ok" : "active" },
        { k: "K", txt: "Boop Roo", act: "boop" },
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
      title = "SLIDE 6 · LOSS PLANNER (1-3 & P)";
      hint = ss.s6Planned ? "PLANNER DISPATCHED S2" : "JUDGE PICK FIRST";
      items = [
        { k: "1", txt: "Judge Pick S1", act: "s6_pick", val: 0, cls: ss.s6JudgeIdx === 0 ? "active" : "" },
        { k: "2", txt: "Judge Pick S2", act: "s6_pick", val: 1, cls: ss.s6JudgeIdx === 1 ? "active" : "" },
        { k: "3", txt: "Judge Pick S3", act: "s6_pick", val: 2, cls: ss.s6JudgeIdx === 2 ? "active" : "" },
        { k: "P", txt: ss.s6Planned ? "Reset Planner" : "Run Planner (P)", act: ss.s6Planned ? "s6_reset" : "s6_plan", cls: ss.s6Planned ? "ok" : "active" },
      ];
    } else if (s === 7) {
      title = "SLIDE 7 · FOUR TESTS (V & 1-4)";
      hint = ss.s7Playing ? "VIDEO PLAYING" : "VIDEO PAUSED";
      items = [
        { k: "V", txt: ss.s7Playing ? "Pause Video" : "Play Video", act: "s7_video", cls: ss.s7Playing ? "ok wide" : "active wide" },
        { k: "1", txt: "Accuracy (15)", act: "s7_lit", val: 0, cls: ss.s7LitIdx === 0 ? "active" : "" },
        { k: "2", txt: "Decision Time", act: "s7_lit", val: 1, cls: ss.s7LitIdx === 1 ? "active" : "" },
        { k: "3", txt: "Line Follow", act: "s7_lit", val: 2, cls: ss.s7LitIdx === 2 ? "active" : "" },
        { k: "4", txt: "Factory Loss", act: "s7_lit", val: 3, cls: ss.s7LitIdx === 3 ? "active" : "" },
      ];
    } else if (s === 8) {
      title = "SLIDE 8 · FLIP RESULT CARDS (1-4)";
      const fl = ss.s8Flipped || [false, false, false, false];
      const lbls = ["93.3% Trips", "23.76 ms", "4/4 Levels", "-87.5% Loss"];
      items = [
        ...lbls.map((txt, i) => ({ k: String(i + 1), txt, act: "s8_flip", val: i, cls: fl[i] ? "ok" : "" })),
        { k: "ALL", txt: fl.every(Boolean) ? "Unflip All Cards" : "Flip All 4 Cards", act: "s8_all", cls: "active wide" },
      ];
    } else if (s === 9) {
      title = "SLIDE 9 · 5-CART LOSS RACE";
      items = [
        { k: "GO", txt: ss.s9Raced ? "Reset Race" : "Start 5-Cart Race", act: "s9_race", cls: ss.s9Raced ? "ok wide" : "active wide" },
      ];
    } else if (s === 10) {
      title = "SLIDE 10 · ALARM THRESHOLD (T)";
      hint = ss.s10Mode === "029" ? "0.29 ALARM ACTIVE" : "0.50 DEFAULT ACTIVE";
      items = [
        { k: "0.50", txt: "Default (90.9% Acc)", act: "s10_thresh", val: "050", cls: ss.s10Mode !== "029" ? "active" : "" },
        { k: "0.29", txt: "Alarm (96.3% Rec)", act: "s10_thresh", val: "029", cls: ss.s10Mode === "029" ? "active" : "" },
      ];
    } else if (s === 11) {
      title = "SLIDE 11 · TRIP #15 LIMIT (R)";
      items = [
        { k: "R", txt: "Replay IR Failure", act: "s11_replay", cls: ss.s11Failed ? "danger wide" : "active wide" },
      ];
    } else if (s === 12) {
      title = "SLIDE 12 · ROO v2.0 UPGRADES";
      const onSet = new Set(ss.s12Upgrades || []);
      hint = `${onSet.size} / 6 ACTIVE`;
      cols3 = true;
      const upgs = [
        ["1", "fleet", "Fleet"],
        ["2", "cam", "Vision AI"],
        ["3", "steer", "Steering"],
        ["4", "batt", "Battery"],
        ["5", "radar", "Encoders"],
        ["6", "metal", "Metal+Spr"],
      ];
      items = [
        ...upgs.map(([k, id, txt]) => ({ k, txt, act: "s12_toggle", val: id, cls: onSet.has(id) ? "active" : "" })),
        { k: "C", txt: "Next Upgrade", act: "s12_next" },
        { k: "A", txt: onSet.size === 6 ? "Clear All" : "All 6 ON", act: "s12_all", cls: onSet.size === 6 ? "ok" : "" },
        { k: "K", txt: "Boop Roo", act: "boop" },
      ];
    } else {
      title = "SLIDE 13 · THE END (Q&A)";
      items = [
        { k: "B", txt: "Open Backup Deck", act: "backup", val: true, cls: "active" },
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

  function updateConnectionUi(connected, deckCount, remotes = [], lastAction = null) {
    deckConnected = connected && deckCount > 0;
    statusEl.classList.remove("live", "nodeck");
    if (!connected) {
      statusEl.innerHTML = `<i class="dot"></i>RECONNECTING`;
    } else if (deckCount > 0) {
      statusEl.classList.add("live");
      statusEl.innerHTML = `<i class="dot"></i>LIVE SYNC`;
    } else {
      statusEl.classList.add("nodeck");
      statusEl.innerHTML = `<i class="dot"></i>OPEN DECK`;
    }
    const count = remotes.length;
    peersPillEl.textContent = `${count} ${count === 1 ? "PHONE" : "PHONES"}`;
    if (lastAction && lastAction.by && lastAction.label) {
      lastActEl.textContent = `Last: ${lastAction.by} -> ${lastAction.label}`;
    } else if (count > 1) {
      lastActEl.textContent = `Active team: ${remotes.map((r) => r.name).join(", ")}`;
    }
  }

  // ---------- Smooth Relative Touchpad (1-Finger Move + Tap-to-Click + Laser) ----------
  let activePointerId = null;
  let lastX = 0, lastY = 0, startX = 0, startY = 0, startTime = 0, totalDist = 0;
  let pendingDx = 0, pendingDy = 0, rafScheduled = false;

  function flushCursorMove() {
    rafScheduled = false;
    if (pendingDx === 0 && pendingDy === 0) return;
    const rect = touchpadEl.getBoundingClientRect();
    const mult = sensModes[sensIdx];
    // Convert pad drag pixels into normalized screen deltas (responsive 1-hand reach across 16:9!)
    const dx = (pendingDx / Math.max(180, rect.width)) * 1.15 * mult;
    const dy = (pendingDy / Math.max(120, rect.height)) * 1.05 * mult;
    pendingDx = 0;
    pendingDy = 0;
    send({ type: "cursor_move", dx, dy, laser: laserOn });
  }

  touchpadEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    touchpadEl.setPointerCapture?.(e.pointerId);
    activePointerId = e.pointerId;
    lastX = startX = e.clientX;
    lastY = startY = e.clientY;
    startTime = performance.now();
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
    totalDist += Math.hypot(dx, dy);
    pendingDx += dx;
    pendingDy += dy;
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(flushCursorMove);
    }
  });

  function endTouch(e) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    touchpadEl.classList.remove("touching");
    padLabelEl.textContent = laserOn ? "LASER LOCKED ON · DRAG TO POINT" : "DRAG TO MOVE CURSOR · TAP TO CLICK";
    const dt = performance.now() - startTime;
    // Crisp tap-to-click when finger didn't drag
    if (totalDist < 9 && dt < 280 && !laserOn) {
      buzz(14);
      send({ type: "cursor_click" });
    }
  }
  touchpadEl.addEventListener("pointerup", endTouch);
  touchpadEl.addEventListener("pointercancel", endTouch);

  document.getElementById("btn-pad-click").addEventListener("click", () => {
    buzz(14);
    send({ type: "cursor_click" });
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
    send({ type: "cursor_center" });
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
        if (msg.color) myDotEl.style.background = msg.color;
        updateConnectionUi(true, msg.deckCount || 0, msg.remotes || []);
      } else if (msg.type === "presence") {
        updateConnectionUi(true, msg.deckCount || 0, msg.remotes || [], msg.lastAction);
      } else if (msg.type === "deck_state" && msg.state) {
        deckState = msg.state;
        renderState();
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
