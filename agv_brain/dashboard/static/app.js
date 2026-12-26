// Carkaroo App: Night-Race Scroll-Track Landing Page + 3-Tab Zero-Scroll Control Room + Real PWA.
"use strict";

// Load web fonts asynchronously after first paint so local LAN/offline sessions render immediately
requestAnimationFrame(() => {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap";
  document.head.appendChild(link);
});

// Register PWA Service Worker whenever running in a Secure Context (localhost / HTTPS / trusted LAN flag)
if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  });
}

const $ = (s) => document.querySelector(s);
const SVGNS = "http://www.w3.org/2000/svg";
const OUT = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const ANGLE = { N: -90, E: 0, S: 90, W: 180 };
const SPUR = 26;
const PAGES = ["login", "map", "stations", "setup", "eval"];
const LIVE = new Set(["stations"]);

let layout = null;
let layoutSig = "";
let simCar = false;
let simStations = false;
let layoutVersion = -1;
let page = "";
let factory = null;
let running = false;
let local = true;
let cloudMode = new URLSearchParams(location.search).get("cloud") === "1";
let nodes = {};
let map = {};
const obstacles = new Map();
let lastTs = 0;
let lastSnap = null;
let bootDone = false;

const DEFAULT_LAYOUT = {
  nodes: [
    { id: "W-A", x: 0, y: 0, type: "rack", out: "N" },
    { id: "W-B", x: 100, y: 0, type: "rack", out: "N" },
    { id: "W-C", x: 200, y: 0, type: "rack", out: "N" },
    { id: "J1", x: 0, y: 50, type: "junction", out: null },
    { id: "J2", x: 100, y: 50, type: "junction", out: null },
    { id: "J3", x: 200, y: 50, type: "junction", out: null },
    { id: "J4", x: 300, y: 50, type: "junction", out: null },
    { id: "S1", x: 400, y: 50, type: "station", out: "E" },
    { id: "HOME", x: 0, y: 100, type: "dock", out: "S" },
    { id: "J5", x: 100, y: 100, type: "junction", out: null },
    { id: "J6", x: 200, y: 100, type: "junction", out: null },
    { id: "J7", x: 300, y: 100, type: "junction", out: null },
    { id: "S2", x: 400, y: 100, type: "station", out: "E" },
    { id: "S3", x: 100, y: 150, type: "station", out: "S" },
    { id: "S4", x: 300, y: 150, type: "station", out: "S" },
  ],
  edges: [
    ["HOME", "J1"], ["J1", "J2"], ["J1", "W-A"], ["J2", "J3"], ["J2", "J5"], ["J2", "W-B"],
    ["J3", "J4"], ["J3", "J6"], ["J3", "W-C"], ["J4", "J7"], ["J4", "S1"], ["J5", "J6"],
    ["J5", "S3"], ["J6", "J7"], ["J7", "S2"], ["J7", "S4"],
  ],
  materials: {
    A: { name: "Steel bolts", rack: "W-A", box: 20, full: 500 },
    B: { name: "Plastic housings", rack: "W-B", box: 15, full: 400 },
    C: { name: "Copper wire", rack: "W-C", box: 10, full: 300 },
  },
  stations: {
    S1: { name: "Assembly line 1", criticality: 3, materials: ["A", "B"] },
    S2: { name: "Assembly line 2", criticality: 2, materials: ["A", "C"] },
    S3: { name: "Packaging", criticality: 2, materials: ["B", "C"] },
    S4: { name: "Quality lab", criticality: 1, materials: ["C"] },
  },
  dock: "HOME",
  warehouse_low_boxes: 3,
};

const cloudState = {
  configured: true,
  mqttConnected: false,
  bridgeState: null,
  livePulseSeen: false,
  running: false,
  factory: null,
  mode: { id: "real", name: "Real factory" },
  layout: null,
  layoutVersion: 0,
  state: null,
  decision: null,
  error: "",
};

let stTab = "stock";
let stPage = 0;
let stationDomKey = "";
let devPage = 0;
let activeSheetKind = null;
let aiSheetTab = "queue";
let logSheetTab = "deliveries";
let logPage = 0;
let dismissedRecoveryId = 0;
let recoverDraft = null;

// Detect standalone PWA mode
const isStandalonePwa = () =>
  location.search.includes("pwa=1")
  || matchMedia("(display-mode: standalone)").matches
  || window.navigator.standalone === true;

let enteredApp = isStandalonePwa();
try {
  if (sessionStorage.getItem("carkaroo-entered") === "1") enteredApp = true;
} catch (e) {}

// ---------- Universal Modal / Slide-Up Sheet ----------
function openSheet(titleHtml, bodyHtml, wireFn, kind = "custom") {
  const existingBox = kind !== "custom" && activeSheetKind === kind ? $("#sheet-host .sheet-box") : null;
  activeSheetKind = kind;
  if (existingBox) {
    const h3 = existingBox.querySelector(".sheet-head h3");
    const oldBody = existingBox.querySelector("#sheet-body");
    if (h3) setHtml(h3, titleHtml);
    if (oldBody) {
      const freshBody = document.createElement("div");
      freshBody.id = "sheet-body";
      freshBody.innerHTML = bodyHtml;
      oldBody.replaceWith(freshBody);
      if (wireFn) wireFn(freshBody);
    }
    return;
  }
  const host = $("#sheet-host");
  host.innerHTML = `
    <div class="sheet-backdrop" id="sheet-bg">
      <div class="sheet-box" role="dialog" aria-modal="true">
        <div class="sheet-head">
          <h3>${titleHtml}</h3>
          <button type="button" class="ghost small" id="sheet-close">Close</button>
        </div>
        <div id="sheet-body">${bodyHtml}</div>
      </div>
    </div>`;
  $("#sheet-close").addEventListener("click", closeSheet);
  $("#sheet-bg").addEventListener("click", (ev) => { if (ev.target.id === "sheet-bg") closeSheet(); });
  if (wireFn) wireFn(host.querySelector("#sheet-body"));
}
function closeSheet() {
  if (activeSheetKind === "recover" && recoverDraft && recoverDraft.recId) {
    dismissedRecoveryId = recoverDraft.recId;
  }
  activeSheetKind = null;
  $("#sheet-host").innerHTML = "";
}
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && activeSheetKind) closeSheet(); });

// ---------- Real Standalone PWA Installer ----------
let deferredPwaPrompt = null;
window.addEventListener("beforeinstallprompt", (ev) => {
  ev.preventDefault();
  deferredPwaPrompt = ev;
});
window.addEventListener("appinstalled", () => {
  deferredPwaPrompt = null;
  toast("Carkaroo installed as a standalone app.");
});

$("#pwa-btn").addEventListener("click", async () => {
  if (deferredPwaPrompt) {
    deferredPwaPrompt.prompt();
    await deferredPwaPrompt.userChoice.catch(() => {});
    deferredPwaPrompt = null;
    return;
  }
  const ua = navigator.userAgent || "";
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  const isAndroid = /android/i.test(ua);
  const origin = location.origin;
  const flagScheme = /brave/i.test(ua) ? "brave" : /edg/i.test(ua) ? "edge" : "chrome";
  const flagUrl = `${flagScheme}://flags/#unsafely-treat-insecure-origin-as-secure`;

  if (!window.isSecureContext && isAndroid) {
    openSheet("Install Real Standalone PWA", `
      <p class="quiet" style="margin:0">Android browsers turn plain local Wi-Fi HTTP links into shortcuts unless you mark your laptop's IP as trusted once:</p>
      <div class="sh-rows">
        <div class="sh-mrow">
          <div class="sh-mrow-top"><b>1. Open Browser Security Flag</b><button type="button" class="ghost small" id="cp-flag">Copy Flag</button></div>
          <code>${esc(flagUrl)}</code>
        </div>
        <div class="sh-mrow">
          <div class="sh-mrow-top"><b>2. Paste This Server Origin &amp; Enable</b><button type="button" class="go small" id="cp-orig">Copy Origin</button></div>
          <code>${esc(origin)}</code>
          <span class="quiet" style="font-size:12px">Set to <b>Enabled</b>, tap <b>Relaunch</b>, then tap <b>Install</b> here to install the full-screen app (not a shortcut).</span>
        </div>
      </div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="ghost small" id="pwa-ok">Done</button></div>`,
      (box) => {
        const copyTxt = async (txt, msg) => {
          try { await navigator.clipboard.writeText(txt); toast(msg); }
          catch (e) {
            const ta = document.createElement("textarea");
            ta.value = txt; document.body.appendChild(ta); ta.select();
            try { document.execCommand("copy"); toast(msg); } catch (_) {}
            ta.remove();
          }
        };
        box.querySelector("#cp-flag").addEventListener("click", () => copyTxt(flagUrl, "Flag address copied. Paste in browser bar."));
        box.querySelector("#cp-orig").addEventListener("click", () => copyTxt(origin, "Origin copied."));
        box.querySelector("#pwa-ok").addEventListener("click", closeSheet);
      }, "pwa");
    return;
  }

  openSheet("Install Carkaroo App", `
    <p class="quiet" style="margin:0">Install Carkaroo as a full-screen standalone app with zero browser bars:</p>
    <div class="sh-rows">
      ${isIOS ? `
        <div class="sh-mrow"><b>1. Tap Share in Safari</b><span class="quiet">Bottom toolbar of Safari.</span></div>
        <div class="sh-mrow"><b>2. Tap Add to Home Screen</b><span class="quiet">Launches full-screen standalone with no Safari bar.</span></div>
      ` : `
        <div class="sh-mrow"><b>1. Open Browser Menu</b><span class="quiet">Top-right menu in Chrome, Edge, or Brave.</span></div>
        <div class="sh-mrow"><b>2. Select Install Carkaroo / Install App</b><span class="quiet">Creates a standalone Control Room window.</span></div>
      `}
    </div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="go small" id="pwa-ok">Close</button></div>`,
    (box) => box.querySelector("#pwa-ok").addEventListener("click", closeSheet), "pwa");
});

// ---------- Roo: Live Brand Logos + Drift Character + Pet ----------
const rooLogo = Roo.logo($("#logo"));
const landLogo = Roo.logo($("#land-logo"));
const driftRoo = Roo.buddy($("#lp-roo-char"), { mood: "happy", say: "Ready at the grid!" });
const rooLogin = Roo.buddy($("#roo-login"));
const rooMem = {};
function lapCargo() {
  const mats = layout ? Object.keys(layout.materials) : ["A", "B", "C"];
  const m = mats[Math.floor(Math.random() * mats.length)];
  return { letter: m, name: layout && layout.materials[m] ? layout.materials[m].name : m };
}
const rooPet = Roo.pet($("#roo-pet"), { secret: ".top .finish", cargo: lapCargo });
let loginAt = 0;

function pageLine(d, r) {
  if (page === "eval" && window.EvalSuite) return window.EvalSuite.getRooLine();
  const st = d.state;
  if (page === "setup") {
    const off = setup && setup.devices ? setup.devices.filter((x) => !x.online) : [];
    return !off.length ? "All hardware online." : `Waiting for ${off.length} device${off.length === 1 ? "" : "s"}.`;
  }
  if (!st) return r.say;
  if (page === "stations") {
    let low = null;
    for (const [sid, s] of Object.entries(st.stations))
      for (const [m, v] of Object.entries(s.materials))
        if (v.stock > 0 && Number.isFinite(v.stockout_s) && (!low || v.stockout_s < low.t)) low = { t: v.stockout_s, name: s.name || sid, m };
    return low ? `${low.name} needs ${low.m} first (${fmtS(low.t)}).` : r.say;
  }
  return r.say;
}

function renderRoo(d) {
  if (page === "overview") {
    landLogo.set("happy");
    rooPet.hide();
    return;
  }
  if (page === "eval") {
    rooLogo.set("happy");
    rooPet.show();
    rooPet.set("happy", window.EvalSuite ? window.EvalSuite.getRooLine() : "Ready for Capstone evaluation!");
    return;
  }
  if (!d.factory && d.setup) {
    rooLogo.set("happy"); rooLogin.set("happy", "Hi! Name your factory to begin.");
    if (Date.now() - loginAt > 3000) rooPet.hide();
    return;
  }
  rooPet.show();
  if (!d.running) {
    rooLogo.set("asleep");
    const msg = cloudMode && d.cloud
      ? (!d.cloud.configured ? "Cloud viewer is not configured yet."
        : !d.cloud.connected ? "Connecting to live cloud stream…"
        : !d.cloud.bridge ? "Edge laptop is offline right now."
        : "Edge laptop is online — waiting for Start.")
      : "Press Start in the top bar when ready.";
    rooPet.set("asleep", msg);
    return;
  }
  const r = Roo.read(d, rooMem);
  rooLogo.set(r.mood);
  rooPet.set(r.mood, ["asleep", "shocked", "sad"].includes(r.mood) ? r.say : pageLine(d, r));
}
function rooVisit() {
  if (page === "overview") return;
  rooPet.fresh();
  if (lastSnap) renderRoo(lastSnap);
  const sel = innerWidth <= 768 ? ".mobile-nav a[aria-current='page']" : ".tabs a[aria-current='page']";
  const a = document.querySelector(sel);
  if (a) rooPet.visit(a);
}

// ---------- Light / Dark / System Theme (Synced Across Control Room & Footer Capsule) ----------
function savedThemePref() {
  try { return localStorage.getItem("carkaroo-theme") || "system"; } catch (e) { return "system"; }
}
function darkNow() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function applyThemePref(pref) {
  if (pref === "light" || pref === "dark") {
    document.documentElement.dataset.theme = pref;
    try { localStorage.setItem("carkaroo-theme", pref); } catch (e) {}
  } else {
    delete document.documentElement.dataset.theme;
    try { localStorage.removeItem("carkaroo-theme"); } catch (e) {}
  }
  themeLabel();
}
function themeLabel() {
  const dark = darkNow();
  const txt = dark ? "Light" : "Dark";
  if ($("#theme")) $("#theme").textContent = txt;
  if ($("#land-theme")) $("#land-theme").textContent = txt;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#0b0e14" : "#f6f3ec");
}
function toggleTheme() {
  applyThemePref(darkNow() ? "light" : "dark");
}
$("#theme").addEventListener("click", toggleTheme);
if ($("#land-theme")) $("#land-theme").addEventListener("click", toggleTheme);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeLabel);
themeLabel();

// ---------- 60/120Hz LUT Spline Drift Physics, Pooled Smoke & Strict Post-Pass Reveals ----------
const LandingTrack = (() => {
  const LUT_N = 500;
  let xs = null, ys = null, vxs = null, curves = null, totalLen = 1;
  let puffPool = [];
  let puffIdx = 0;
  let raf = 0;
  let lastNow = null;
  let curP = 0.012;
  let targetP = 0.012;
  let wantDir = 1;
  let smoothDir = 1;
  let smoothTilt = 0;
  let spinDeg = 0;
  let lastPuffAt = 0;
  let active = false;
  let stageBand = -1;

  function buildLut() {
    const basePath = $("#lp-road-base");
    const activePath = $("#lp-road-active");
    if (!basePath || !activePath) return false;
    totalLen = basePath.getTotalLength() || 1;
    if (totalLen < 10) return false;
    xs = new Float32Array(LUT_N);
    ys = new Float32Array(LUT_N);
    vxs = new Float32Array(LUT_N);
    curves = new Float32Array(LUT_N);
    for (let i = 0; i < LUT_N; i++) {
      const d = (i / (LUT_N - 1)) * totalLen;
      const p = basePath.getPointAtLength(d);
      xs[i] = p.x;
      ys[i] = p.y;
    }
    for (let i = 0; i < LUT_N; i++) {
      const i0 = Math.max(0, i - 4), i1 = Math.min(LUT_N - 1, i + 4);
      vxs[i] = xs[i1] - xs[i0];
      curves[i] = (xs[i1] - xs[i]) - (xs[i] - xs[i0]);
    }
    activePath.style.strokeDasharray = `${totalLen.toFixed(1)}`;
    return true;
  }

  function ensurePuffPool() {
    const host = $("#lp-puffs");
    if (!host || puffPool.length) return;
    for (let i = 0; i < 12; i++) {
      const s = document.createElement("span");
      s.className = "lp-puff";
      host.appendChild(s);
      puffPool.push(s);
    }
  }

  function firePuff(x, y, facing) {
    if (!puffPool.length) return;
    const p = puffPool[puffIdx % puffPool.length];
    puffIdx++;
    p.classList.remove("fire");
    p.style.setProperty("--sx", `${(x - facing * 34).toFixed(1)}px`);
    p.style.setProperty("--sy", `${(y + 12).toFixed(1)}px`);
    p.style.setProperty("--dx", `${(-facing * (18 + Math.random() * 22)).toFixed(1)}px`);
    p.style.setProperty("--dy", `${(-6 - Math.random() * 14).toFixed(1)}px`);
    void p.offsetWidth;
    p.classList.add("fire");
  }

  function sampleLut(p) {
    const f = Math.max(0, Math.min(LUT_N - 1.0001, p * (LUT_N - 1)));
    const i = Math.floor(f), t = f - i;
    return {
      x: xs[i] + (xs[i + 1] - xs[i]) * t,
      y: ys[i] + (ys[i + 1] - ys[i]) * t,
      vx: vxs[i] + (vxs[i + 1] - vxs[i]) * t,
      curve: curves[i] + (curves[i + 1] - curves[i]) * t,
    };
  }

  function computeTarget() {
    const circuit = $("#lp-story");
    if (!circuit) return 0.012;
    const rect = circuit.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const anchor = vh * 0.54;
    const raw = (anchor - rect.top) / Math.max(1, rect.height - vh * 0.14);
    return Math.max(0.012, Math.min(0.995, raw));
  }

  function updateMood(ptY) {
    const band = ptY < 240 ? 0 : ptY < 780 ? 1 : ptY < 1320 ? 2 : ptY < 1820 ? 3 : 4;
    if (band === stageBand) return;
    stageBand = band;
    if (band === 0) driftRoo.set("happy", "Ready at the grid!");
    else if (band === 1) driftRoo.set("driving", "Weighing every bin live!");
    else if (band === 2) driftRoo.set("thinking", "20 ms brain picking #1!");
    else if (band === 3) driftRoo.set("shocked", "Obstacle! Taking bypass!");
    else driftRoo.set("proud", "Docked & ready to launch!");
  }

  function step(now) {
    if (!active) return;
    if (lastNow === null) lastNow = now;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastNow) / 1000));
    lastNow = now;

    if (!xs && !buildLut()) {
      raf = requestAnimationFrame(step);
      return;
    }

    targetP = computeTarget();
    const prevP = curP;
    const follow = 1 - Math.exp(-dt * 10.5);
    curP += (targetP - curP) * follow;
    if (Math.abs(targetP - curP) < 0.00015) curP = targetP;
    const dp = curP - prevP;

    const circuit = $("#lp-story");
    const activePath = $("#lp-road-active");
    const drifter = $("#lp-drifter");
    const charEl = $("#lp-roo-char");
    const rooBody = charEl && charEl.querySelector(".roo-body");
    const skid = drifter && drifter.querySelector(".lp-skid-glow");

    if (circuit && activePath && drifter && rooBody) {
      activePath.style.strokeDashoffset = `${(totalLen * (1 - curP)).toFixed(1)}`;

      const s = sampleLut(curP);
      const cw = circuit.clientWidth || 1000;
      const ch = circuit.clientHeight || 2200;
      const rx = (s.x / 1000) * cw;
      const ry = (s.y / 2200) * ch;

      if (Math.abs(s.vx) > 1.8) wantDir = s.vx >= 0 ? 1 : -1;
      smoothDir += (wantDir - smoothDir) * (1 - Math.exp(-dt * 15));
      const safeScaleX = Math.abs(smoothDir) < 0.18 ? (wantDir * 0.18) : smoothDir;

      const velRate = dp / dt; // progress per second
      const wantTilt = Math.max(-13, Math.min(13, (s.curve * 0.85 + velRate * 9.5) * wantDir));
      smoothTilt += (wantTilt - smoothTilt) * (1 - Math.exp(-dt * 13));

      spinDeg = (spinDeg + dp * totalLen * 1.4) % 360;

      drifter.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0)`;
      rooBody.style.transform = `scaleX(${safeScaleX.toFixed(3)}) rotate(${smoothTilt.toFixed(2)}deg)`;
      charEl.querySelectorAll(".wheel").forEach((w) => {
        w.style.transform = `rotate(${spinDeg.toFixed(1)}deg)`;
      });
      if (skid) {
        const glow = Math.min(1, Math.abs(velRate) * 1.4 + (Math.abs(velRate) > 0.04 ? Math.abs(s.curve) * 0.08 : 0));
        skid.style.opacity = glow.toFixed(2);
      }

      if ((Math.abs(velRate) > 0.22 || (Math.abs(velRate) > 0.06 && Math.abs(s.curve) > 3.2)) && now - lastPuffAt > 85) {
        lastPuffAt = now;
        firePuff(rx, ry, wantDir);
      }

      updateMood(s.y);

      // STRICT POST-PASS REVEAL: Feature cards ONLY appear AFTER Roo physically passes each turn!
      document.querySelectorAll(".lp-stage").forEach((stEl) => {
        const passY = Number(stEl.dataset.passY || 400);
        if (s.y >= passY + 45) stEl.classList.add("is-passed");
        else if (s.y < passY - 15) stEl.classList.remove("is-passed");
      });
    }

    raf = requestAnimationFrame(step);
  }

  return {
    start() {
      if (active) return;
      active = true;
      lastNow = null;
      stageBand = -1;
      xs = null;
      ensurePuffPool();
      curP = computeTarget();
      targetP = curP;
      raf = requestAnimationFrame(step);
    },
    stop() {
      active = false;
      lastNow = null;
      cancelAnimationFrame(raf);
    },
  };
})();

// ---------- Single-Trigger Spotlight Tour & Single Video Trigger ----------
$("#video-btn").addEventListener("click", () => {
  if (window.ConnectVideo) window.ConnectVideo.open("real");
});

const LiveTour = (() => {
  function activeSteps() {
    const base = [
      {
        sel: "#logo",
        title: cloudMode ? "Carkaroo Live Cloud Viewer" : "Carkaroo Control Room",
        desc: "Organized into zero-scroll workspaces so every factory metric stays immediately visible.",
        bullets: [
          "Click the <b>Carkaroo</b> wordmark anytime to explore the scroll-track project overview.",
          "Triple-click the checkered finish line to watch Roo run a lap.",
        ],
      },
      cloudMode ? {
        sel: "#run-pill",
        title: "Live Edge Bridge Status",
        desc: "Real-time cloud mirror of the edge laptop.",
        bullets: [
          "Streams live state from Supabase Realtime in read-only viewer mode.",
          "Automatically detects whether the edge laptop is <b>Live</b>, on <b>Standby</b>, or <b>Offline</b>.",
        ],
      } : {
        sel: "#run-pill",
        title: "Master Start & Stop",
        desc: "Single master control for the factory AI dispatcher.",
        bullets: [
          "Press <b>Start</b> on the laptop to wake up the Mosquitto broker and AI loop.",
          "Status switches live between <b>Stopped</b> and <b>Running</b>.",
        ],
      },
      {
        sel: () => innerWidth <= 768 ? '.mobile-nav a[data-tab="map"]' : '.tabs a[data-tab="map"]',
        page: "map",
        title: "1. Live Telemetry & Floor",
        desc: "Real-time car position, battery gauge, and active route.",
        bullets: [
          "<b>Yellow band</b> shows the active route; <b>red dashes</b> mark blocked tape.",
          "Open <b>AI Brain</b> or <b>Activity Log</b> cards to inspect ML scores and trip history.",
        ],
      },
      {
        sel: () => innerWidth <= 768 ? '.mobile-nav a[data-tab="stations"]' : '.tabs a[data-tab="stations"]',
        page: "stations",
        title: "2. Stock & Warehouse",
        desc: "Compact 2x2 station cards with live progress bars.",
        bullets: cloudMode ? [
          "Tap any station card to inspect bin levels, safety thresholds, and exact seconds-to-empty.",
          "Switch to <b>Warehouse</b> to monitor live rack box inventory.",
        ] : [
          "Tap any station card to inspect exact seconds-to-empty or send a manual box order.",
          "Use the <b>Warehouse</b> switch to refill racks.",
        ],
      },
    ];
    if (!cloudMode) {
      base.push({
        sel: () => innerWidth <= 768 ? '.mobile-nav a[data-tab="setup"]' : '.tabs a[data-tab="setup"]',
        page: "setup",
        setupTab: "factory",
        title: "3. Factory, Track & Keys",
        desc: "Configure stations, draw your 10 cm floor tape, and pair devices.",
        bullets: [
          "<b>1. Factory</b>: Edit station priorities, bin capacities, and burn rates.",
          "<b>2. Track</b>: Draw and validate your 19 mm black tape layout.",
          "<b>3. Connect</b>: Copy secret MQTT keys for Simulator (:8060) or BW20-12F boards.",
        ],
      });
    }
    base.push({
      sel: () => innerWidth <= 768 ? '.mobile-nav a[data-tab="eval"]' : '.tabs a[data-tab="eval"]',
      page: "eval",
      title: cloudMode ? "3. Capstone Test Plan & Evaluation" : "4. Capstone Test Plan & Evaluation",
      desc: "Live verification suite for Capstone evaluation criteria.",
      bullets: [
        "<b>Test 2</b>: Live AI request-to-decision latency logger (&le; 2.0 s target).",
        "<b>Test 4</b>: Side-by-side FIFO vs. AI financial downtime simulation (&ge; 20% cut).",
        "<b>Test 6 &amp; Test 7</b>: Verified 97.8% ML accuracy report &amp; single-variable What-If sandbox.",
      ],
    });
    return base;
  }
  let idx = -1;
  const layer = () => $("#tour-layer"), spot = () => $("#tour-spot"), card = () => $("#tour-card");

  function targetEl(step) {
    const q = typeof step.sel === "function" ? step.sel() : step.sel;
    const el = document.querySelector(q);
    return el && el.getBoundingClientRect().width > 0 ? el : null;
  }

  function place() {
    const steps = activeSteps();
    if (idx < 0 || idx >= steps.length) return;
    const step = steps[idx];
    const el = targetEl(step);
    const pad = 6, vw = innerWidth, vh = innerHeight;
    const r = el ? el.getBoundingClientRect() : { left: vw / 2 - 40, top: vh / 2 - 20, width: 80, height: 40 };
    const sx = Math.max(4, r.left - pad), sy = Math.max(4, r.top - pad);
    const sw = Math.min(vw - sx - 4, r.width + pad * 2), sh = Math.min(vh - sy - 4, r.height + pad * 2);
    Object.assign(spot().style, { left: `${sx}px`, top: `${sy}px`, width: `${sw}px`, height: `${sh}px` });

    const c = card();
    const cw = Math.min(370, vw - 20), ch = c.offsetHeight || 195;
    if (vw <= 768) {
      const cx = Math.max(10, Math.round((vw - cw) / 2));
      const inBottom = (sy + sh / 2) > vh * 0.55;
      const cy = inBottom ? Math.max(54, sy - ch - 14) : Math.min(vh - ch - 76, sy + sh + 14);
      Object.assign(c.style, { left: `${cx}px`, top: `${Math.max(10, Math.min(vh - ch - 74, cy))}px` });
      return;
    }
    const cx = Math.max(12, Math.min(vw - cw - 12, sx));
    let cy = sy + sh + 12;
    if (cy + ch > vh - 12) cy = Math.max(12, sy - ch - 12);
    Object.assign(c.style, { left: `${cx}px`, top: `${cy}px` });
  }

  function show(i) {
    const steps = activeSteps();
    if (i < 0 || i >= steps.length) return;
    closeSheet();
    idx = i;
    const step = steps[idx];
    if (step.page && factory && page !== step.page) { location.hash = `#${step.page}`; route(); }
    if (step.setupTab && !cloudMode) setSetupTab(step.setupTab);
    layer().hidden = false;
    layer().classList.add("active");
    $("#tour-step").textContent = `Step ${idx + 1} / ${steps.length}`;
    $("#tour-dots").innerHTML = steps.map((_, k) => `<i class="${k === idx ? "on" : ""}"></i>`).join("");
    $("#tour-title").textContent = step.title;
    $("#tour-desc").textContent = step.desc;
    $("#tour-bullets").innerHTML = (step.bullets || []).map((b) => `<li>${b}</li>`).join("");
    $("#tour-prev").hidden = idx === 0;
    $("#tour-next").textContent = idx === steps.length - 1 ? "Finish" : "Next";
    requestAnimationFrame(() => requestAnimationFrame(place));
  }

  function close() {
    idx = -1;
    layer().hidden = true;
    layer().classList.remove("active");
    try { localStorage.setItem("carkaroo-tour-v4", "1"); } catch (e) {}
  }

  $("#guide-btn").addEventListener("click", () => { if (idx >= 0) close(); else show(0); });
  $("#tour-skip").addEventListener("click", close);
  $("#tour-prev").addEventListener("click", () => { if (idx > 0) show(idx - 1); });
  $("#tour-next").addEventListener("click", () => {
    const steps = activeSteps();
    if (idx < steps.length - 1) show(idx + 1); else close();
  });
  window.addEventListener("resize", place);

  return {
    close,
    maybeAutoStart() {
      if (cloudMode || !factory || page === "overview" || page === "login") return;
      let done = false;
      try { done = localStorage.getItem("carkaroo-tour-v4") === "1"; } catch (e) {}
      if (!done && idx < 0) setTimeout(() => { if (!cloudMode && factory && page !== "overview" && idx < 0) show(0); }, 500);
    },
  };
})();

// ---------- Helpers ----------
function esc(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtS(s) {
  if (s === null || s === undefined) return "–";
  if (!isFinite(s)) return "never";
  return Math.abs(s) < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`;
}
function clock(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
function sv(tag, attrs = {}, parent = null) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function setHtml(el, html) {
  if (el && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}
const chip = (m, cls = "") => `<span class="mat ${esc(m)} ${cls}" aria-label="material ${esc(m)}">${esc(m)}</span>`;

async function post(url, body) {
  const r = await postJson(url, body);
  if (!r.ok) toast(r.data.error || "Request could not be completed.");
  return r.ok;
}
async function postJson(url, body) {
  if (cloudMode) {
    return { ok: false, status: 403, data: { error: "Read-only cloud viewer mode." } };
  }
  let r;
  try {
    r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) { return { ok: false, status: 0, data: { error: "Cannot reach the Carkaroo server." } }; }
  let data = {};
  try { data = await r.json(); } catch (e) {}
  return { ok: r.ok, status: r.status, data };
}
let toastTimer = 0;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}
function ordered(dec) {
  if (!dec || !dec.queue) return [];
  return dec.queue[0] && dec.queue[0].score === null ? dec.queue
    : [...dec.queue].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

// ---------- Sliding Tab Indicators (Desktop .tab-ink + Mobile .mob-ink) ----------
const tabInk = document.createElement("span");
tabInk.className = "tab-ink";
tabInk.setAttribute("aria-hidden", "true");
$(".tabs").prepend(tabInk);

function moveTabInks() {
  const da = document.querySelector('.tabs a[aria-current="page"]');
  if (da && da.offsetWidth) {
    tabInk.style.opacity = "1";
    tabInk.style.width = `${da.offsetWidth}px`;
    tabInk.style.transform = `translateX(${da.offsetLeft}px)`;
  } else tabInk.style.opacity = "0";

  const mobInk = $(".mob-ink");
  const ma = document.querySelector('.mobile-nav a[aria-current="page"]');
  if (mobInk && ma && ma.offsetWidth) {
    mobInk.style.opacity = "1";
    mobInk.style.width = `${ma.offsetWidth}px`;
    mobInk.style.transform = `translateX(${ma.offsetLeft}px)`;
  } else if (mobInk) mobInk.style.opacity = "0";
}
window.addEventListener("resize", moveTabInks);
requestAnimationFrame(() => requestAnimationFrame(() => $(".tabs").classList.add("ready")));

// ---------- Routing (Seamless Transfer Between Scroll Landing & Locked 100dvh App) ----------
function markEntered() {
  enteredApp = true;
  try { sessionStorage.setItem("carkaroo-entered", "1"); } catch (e) {}
}

let pendingEvalSubTab = null;

function wanted() {
  let want = location.hash.slice(1);
  if (want.startsWith("eval-")) {
    pendingEvalSubTab = want.slice(5);
    want = "eval";
  } else if (want === "tests") {
    want = "eval";
  }
  if (cloudMode) {
    if (!want || want === "overview" || want.startsWith("lp-")) return "overview";
    if (want === "eval") return "eval";
    if (want === "ai") { setTimeout(() => openAISheet(), 60); return "map"; }
    if (want === "history") { setTimeout(() => openLogSheet(), 60); return "map"; }
    if (want === "stations") return "stations";
    return "map";
  }
  if ((!want && !isStandalonePwa()) || want === "overview" || want.startsWith("lp-")) return "overview";
  if (want === "eval") return "eval";
  if (want === "enter") return factory ? "map" : "login";
  if (want === "now" || want === "try" || want === "start") want = "map";
  if (want === "ai") { setTimeout(() => openAISheet(), 60); want = "map"; }
  if (want === "history") { setTimeout(() => openLogSheet(), 60); want = "map"; }
  if (PAGES.includes(want)) return !factory ? "login" : want;
  if (!factory) return "login";
  return "map";
}

function renderCloudBanner(d) {
  const bar = $("#cloud-banner");
  if (!bar) return;
  if (!cloudMode || !d || !d.cloud || page === "overview") {
    bar.hidden = true;
    return;
  }
  const c = d.cloud;
  if (c.configured && c.connected && c.bridge && d.running) {
    bar.hidden = true;
    return;
  }
  let offline = false, title = "", sub = "";
  if (!c.configured) {
    offline = true;
    title = "Cloud Viewer Not Configured";
    sub = "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (or MQTT viewer credentials) in environment variables.";
  } else if (!c.connected) {
    offline = Boolean(c.error);
    title = c.error ? "Cloud Stream Connection Issue" : "Connecting to Live Cloud Stream…";
    sub = c.error ? esc(c.error) : "Opening secure real-time WebSocket stream.";
  } else if (!c.bridge) {
    offline = true;
    title = "Edge Laptop Offline";
    sub = "localhost:8050 is closed or disconnected from the cloud stream. Showing last synced floor layout.";
  } else {
    title = "Edge Laptop Online · Dispatcher Stopped";
    sub = "Connected to localhost:8050 live. Press Start on the laptop to stream live telemetry.";
  }
  bar.hidden = false;
  bar.className = `cloud-banner${offline ? " offline" : ""}`;
  setHtml(bar, `<div><b>${title}</b><span class="cb-sub">${sub}</span></div><span class="cloud-ro-tag">Read-Only Viewer</span>`);
}

function route() {
  if (!lastSnap) return;
  const before = page;
  page = wanted();

  if (page === "overview") {
    LiveTour.close();
    closeSheet();
    document.body.classList.remove("booting");
    document.body.classList.add("on-landing");
    $("#landing").hidden = false;
    renderCloudBanner(lastSnap);
    if (location.hash.startsWith("#lp-")) {
      const sec = document.getElementById(location.hash.slice(1));
      if (sec) requestAnimationFrame(() => sec.scrollIntoView({ behavior: "smooth" }));
    } else if (before !== "overview") {
      window.scrollTo(0, 0);
    }
    LandingTrack.start();
    renderRoo(lastSnap);
    return;
  }

  LandingTrack.stop();
  if (document.body.classList.contains("on-landing")) {
    window.scrollTo(0, 0);
    document.body.classList.remove("on-landing");
  }
  $("#landing").hidden = true;

  if (`#${page}` !== location.hash) history.replaceState(null, "", `#${page}`);
  if (page !== before && before && before !== "overview") setTimeout(rooVisit, 40);
  document.body.classList.remove("booting");
  document.body.classList.toggle("logged-out", !cloudMode && !factory && page !== "eval");
  document.querySelectorAll(".page").forEach((s) => { s.hidden = s.dataset.page !== page; });
  document.querySelectorAll(".tabs a, .mobile-nav a").forEach((a) =>
    a.dataset.tab === page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  requestAnimationFrame(moveTabInks);
  placeMap();
  showIdle();
  if (!cloudMode && page === "login") loadFactories();
  if (page === "eval" && window.EvalSuite) {
    const sub = pendingEvalSubTab;
    pendingEvalSubTab = null;
    window.EvalSuite.open(sub);
  }
  render(lastSnap);
  if (!cloudMode && page === "setup") loadSetup();
  LiveTour.maybeAutoStart();
}
window.addEventListener("hashchange", route);
window.addEventListener("carkaroo-eval-tab", () => { if (lastSnap) renderRoo(lastSnap); });
document.addEventListener("click", (ev) => {
  if (!ev.target.closest("#factory-chip") && $("#factory-chip")) $("#factory-chip").open = false;
  const more = $("#more-menu");
  if (more && !ev.target.closest("#more-menu")) more.open = false;
  const moreLink = ev.target.closest("#more-menu a");
  if (moreLink && more) {
    more.open = false;
    if (moreLink.dataset.moreTab && page === "eval" && window.EvalSuite) {
      ev.preventDefault();
      window.EvalSuite.setSubTab(moreLink.dataset.moreTab);
      renderRoo(lastSnap);
    }
  }
});

function setSetupTab(name) {
  document.querySelectorAll("[data-setup-tab]").forEach((b) =>
    b.setAttribute("aria-selected", String(b.dataset.setupTab === name)));
  document.querySelectorAll("[data-setup-pane]").forEach((p) => { p.hidden = p.dataset.setupPane !== name; });
}
document.querySelectorAll("[data-setup-tab]").forEach((b) =>
  b.addEventListener("click", () => setSetupTab(b.dataset.setupTab)));

document.querySelectorAll("[data-st-tab]").forEach((b) =>
  b.addEventListener("click", () => {
    stTab = b.dataset.stTab; stPage = 0; stationDomKey = "";
    document.querySelectorAll("[data-st-tab]").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.stTab === stTab)));
    document.querySelectorAll("[data-st-pane]").forEach((p) => { p.hidden = p.dataset.stPane !== stTab; });
    if (lastSnap && lastSnap.state) renderStations(lastSnap.state);
  }));

function placeMap() {
  if (!layout) return;
  const svg = $("#map");
  if (svg.parentNode !== $("#slot-map")) $("#slot-map").appendChild(svg);
  svg.classList.add("placed");
  svg.classList.toggle("clickable", simCar && running);
}

// Single Start control lives in header (#run-action); idle card informs without duplicate Start button
function showIdle() {
  let title = "Factory is Stopped";
  let sub = local ? "Use Start in the top bar to activate live bin telemetry." : "Start the factory from the laptop server.";
  if (cloudMode && lastSnap && lastSnap.cloud) {
    const c = lastSnap.cloud;
    if (!c.configured) {
      title = "Cloud Viewer Not Configured";
      sub = "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in environment variables to stream live stock levels.";
    } else if (!c.connected) {
      title = c.error ? "Cloud Stream Disconnected" : "Connecting to Live Cloud Stream…";
      sub = c.error ? esc(c.error) : "Establishing secure connection to the live factory feed.";
    } else if (!c.bridge) {
      title = "Edge Laptop Offline";
      sub = "Live bin & warehouse telemetry resumes automatically as soon as localhost:8050 connects.";
    } else {
      title = "Factory is Stopped";
      sub = "Edge laptop is online. Press Start on localhost:8050 to stream live bin telemetry.";
    }
  }
  const html = running ? "" : `<div class="idle"><svg viewBox="0 0 44 30" aria-hidden="true"><use href="#roo"/></svg>
    <div><b>${title}</b><span>${sub}</span></div></div>`;
  document.querySelectorAll(".idle-slot").forEach((el) => setHtml(el, html));
  if (!running && map.car) {
    map.routes.innerHTML = ""; map.marks.innerHTML = "";
    map.car.g.style.display = "none";
    for (const e of Object.values(map.box)) {
      if (e.dot) e.dot.setAttribute("class", "dot ok");
      e.rect.setAttribute("class", "box");
    }
  }
  document.querySelectorAll(".page[data-page]").forEach((s) => s.classList.toggle("is-idle", !running && LIVE.has(s.dataset.page)));
}

async function startFactory(goMap = false) {
  if (await post("/api/run", {})) {
    toast("Factory dispatcher started.");
    running = true; setupShape = ""; stationDomKey = "";
    if (goMap && page !== "map") location.hash = "#map";
    if (page === "setup") loadSetup();
  }
}
async function stopFactory() {
  if (!confirm(`Stop ${factory ? factory.name : "the factory"}?`)) return;
  if (await post("/api/stop", {})) {
    running = false; setupShape = "";
    toast("Factory stopped.");
    if (page === "setup") loadSetup();
  }
}
$("#run-action").addEventListener("click", async () => {
  const b = $("#run-action");
  b.disabled = true;
  if (running) await stopFactory(); else await startFactory(false);
  b.disabled = false;
});

// ---------- Login ----------
async function loadFactories() {
  let list = [];
  try { list = (await (await fetch("/api/factories", { cache: "no-store" })).json()).factories || []; } catch (e) {}
  setHtml($("#login-list"), !local ? `<p class="quiet">Open a factory on the laptop first.</p>`
    : list.length ? `<div class="row">${list.map((f) =>
      `<span class="factory-pill"><button class="ghost small" type="button" data-open="${esc(f.name)}">${esc(f.name)}</button><button class="ghost small factory-del" type="button" data-del-factory="${esc(f.id)}" data-del-name="${esc(f.name)}" title="Delete ${esc(f.name)}" aria-label="Delete ${esc(f.name)}">&times;</button></span>`).join("")}</div>` : "");
  $("#login-form").querySelectorAll("input, button").forEach((e) => { e.disabled = !local; });
}
async function deleteFactoryById(id, name) {
  if (!confirm(`Delete factory "${name}"? This cannot be undone.`)) return;
  const r = await postJson("/api/factory/delete", { id });
  if (!r.ok) { toast(r.data.error || "Could not delete factory."); return; }
  if (factory && factory.id === id) {
    factory = null; running = false; FactoryEditor.forget();
  }
  toast(`Deleted ${name}.`);
  if (page === "login") loadFactories();
  else { location.hash = "#login"; route(); }
}
async function login(name) {
  const r = await postJson("/api/login", { name });
  if (!r.ok) { $("#login-err").textContent = r.data.error || "Could not open."; return; }
  $("#login-err").textContent = "";
  markEntered();
  factory = r.data.factory; running = false; layout = null; loginAt = Date.now();
  const loginCar = $("#roo-login .car");
  if (loginCar) rooPet.arriveFrom(loginCar.getBoundingClientRect());
  rooPet.play("love", 1600, `Opened ${factory.name}.`);
  location.hash = "#map";
  route();
}
$("#login-form").addEventListener("submit", (ev) => { ev.preventDefault(); login($("#login-name").value); });
$("#login-list").addEventListener("click", (ev) => {
  const del = ev.target.closest("[data-del-factory]");
  if (del) { deleteFactoryById(del.dataset.delFactory, del.dataset.delName); return; }
  const b = ev.target.closest("[data-open]");
  if (b) login(b.dataset.open);
});
$("#switch-factory").addEventListener("click", async () => {
  if (running && !confirm(`Stop ${factory.name} and switch factory?`)) return;
  if (!(await post("/api/logout", {}))) return;
  factory = null; running = false; FactoryEditor.forget();
  location.hash = "#login"; route();
});
$("#delete-factory").addEventListener("click", async () => {
  if (!factory) return;
  if ($("#factory-chip")) $("#factory-chip").open = false;
  await deleteFactoryById(factory.id, factory.name);
});

// ---------- Map SVG ----------
function boxSize(n) { return n.type === "station" ? [156, 52] : [104, 52]; }
function placeBoxes() {
  const boxes = layout.nodes.filter((n) => n.type !== "junction").map((n) => {
    const [w, h] = boxSize(n), [dx, dy] = OUT[n.out || "S"], p = nodes[n.id];
    return { n, w, h, dx, dy, cx: p.x + dx * (SPUR + w / 2), cy: p.y + dy * (SPUR + h / 2) };
  });
  const GAP = 12;
  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ox = (a.w + b.w) / 2 + GAP - Math.abs(a.cx - b.cx);
        const oy = (a.h + b.h) / 2 + GAP - Math.abs(a.cy - b.cy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (a.dy !== 0 && b.dy !== 0) { const s = (a.cx <= b.cx ? -1 : 1) * ox / 2; a.cx += s; b.cx -= s; }
        else if (a.dx !== 0 && b.dx !== 0) { const s = (a.cy <= b.cy ? -1 : 1) * oy / 2; a.cy += s; b.cy -= s; }
        else { const m = a.dx !== 0 ? a : b; m.cx += m.dx * ox; m.cy += m.dy * oy; }
      }
    }
    if (!moved) break;
  }
  return boxes;
}

function buildMap() {
  const svg = $("#map");
  svg.innerHTML = "";
  const lengths = layout.edges.map(([a, b]) => {
    const A = layout.nodes.find((n) => n.id === a), B = layout.nodes.find((n) => n.id === b);
    return Math.abs(A.x - B.x) + Math.abs(A.y - B.y);
  }).sort((p, q) => p - q);
  const K = Math.min(4, Math.max(0.3, 80 / lengths[Math.floor(lengths.length / 2)]));
  for (const n of layout.nodes) nodes[n.id] = { ...n, x: n.x * K, y: n.y * K };
  const layer = (cls) => sv("g", { class: cls }, svg);
  map = { edges: layer("edges"), routes: layer("routes"), marks: layer("marks"), boxes: layer("boxes"), car: null, box: {} };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x, y) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  const placed = Object.fromEntries(placeBoxes().map((b) => [b.n.id, b]));

  for (const [a, b] of layout.edges) {
    const A = nodes[a], B = nodes[b], g = sv("g", {}, map.edges);
    const line = sv("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "track" }, g);
    const hit = sv("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "hit" }, g);
    hit.addEventListener("click", () => {
      if (!simCar || !running) return;
      if (confirm(`Block ${a}–${b} for 60 s?`)) post("/api/sim", { cmd: "obstacle", edge: [a, b], duration_s: 60 });
    });
    hit.addEventListener("mouseenter", () => simCar && running && line.classList.add("hover"));
    hit.addEventListener("mouseleave", () => line.classList.remove("hover"));
  }
  for (const raw of layout.nodes) {
    const n = nodes[raw.id]; grow(n.x, n.y);
    if (n.type === "junction") { sv("circle", { cx: n.x, cy: n.y, r: 5, class: "junction" }, map.edges); continue; }
    const { w, h, dx, dy, cx, cy } = placed[n.id], x = cx - w / 2, y = cy - h / 2;
    grow(x, y); grow(x + w, y + h);
    const mx = n.x + dx * SPUR / 2, my = n.y + dy * SPUR / 2;
    const ex = dx !== 0 ? cx - dx * w / 2 : cx, ey = dy !== 0 ? cy - dy * h / 2 : cy;
    sv("polyline", { points: `${n.x},${n.y} ${mx},${my} ${dx !== 0 ? `${mx},${ey}` : `${ex},${my}`} ${ex},${ey}`, class: "spur" }, map.boxes);
    const g = sv("g", { transform: `translate(${x},${y})` }, map.boxes);
    const rect = sv("rect", { width: w, height: h, rx: 8, class: "box" }, g);
    const entry = { rect };
    if (n.type === "station") {
      const st = layout.stations[n.id] || { name: "unused" };
      sv("text", { x: 12, y: 22, class: "box-title" }, g).textContent = n.id;
      sv("text", { x: 12, y: 41, class: "box-sub" }, g).textContent = st.name.length > 15 ? st.name.slice(0, 14) + "…" : st.name;
      entry.dot = sv("circle", { cx: w - 15, cy: 16, r: 6, class: "dot ok" }, g);
    } else if (n.type === "rack") {
      const m = Object.keys(layout.materials).find((k) => layout.materials[k].rack === n.id);
      if (m) {
        sv("rect", { x: 10, y: 12, width: 28, height: 28, rx: 5, class: `chip ${m}` }, g);
        sv("text", { x: 24, y: 31, "text-anchor": "middle", class: "chip-text" }, g).textContent = m;
      }
      sv("text", { x: 46, y: 22, class: "box-title" }, g).textContent = n.id;
      sv("text", { x: 46, y: 41, class: "box-sub" }, g).textContent = "rack";
    } else {
      sv("text", { x: 12, y: 22, class: "box-title" }, g).textContent = n.id;
      sv("text", { x: 12, y: 41, class: "box-sub" }, g).textContent = "charger";
    }
    map.box[n.id] = entry;
  }
  const pad = 22;
  svg.setAttribute("viewBox", `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`);

  const car = sv("g", { class: "car" }, svg), body = sv("g", {}, car);
  for (const y of [-19, 12]) sv("rect", { x: -13, y, width: 15, height: 7, rx: 2, class: "car-tire" }, body);
  sv("rect", { x: -17, y: -12, width: 34, height: 24, rx: 5, class: "car-body" }, body);
  sv("rect", { x: -17, y: -2, width: 28, height: 4, class: "car-stripe" }, body);
  for (const y of [-13, 9]) sv("rect", { x: -11, y, width: 11, height: 4, rx: 1, class: "car-motor" }, body);
  for (const y of [-5, 5]) { sv("circle", { cx: 13, cy: y, r: 4, class: "car-eye" }, body); sv("circle", { cx: 14.5, cy: y, r: 1.7, class: "car-pupil" }, body); }
  const cargo = sv("g", { transform: "translate(0,-32)" }, car);
  const cargoRect = sv("rect", { x: -11, y: -11, width: 22, height: 22, rx: 5, class: "chip" }, cargo);
  const cargoText = sv("text", { x: 0, y: 5, "text-anchor": "middle", class: "chip-text" }, cargo);
  map.car = { g: car, body, cargo, cargoRect, cargoText };
}

function stationLevel(st) {
  const ms = Object.values(st.materials);
  if (ms.some((v) => v.stock <= 0)) return "out";
  if (ms.some((v) => v.stock < v.safety_stock)) return "low";
  return "ok";
}

function renderMap(state) {
  for (const [sid, st] of Object.entries(state.stations)) {
    const e = map.box[sid]; if (!e) continue;
    const level = stationLevel(st);
    const requested = Object.values(st.materials).some((v) => v.requested);
    e.dot.setAttribute("class", `dot ${level}`);
    e.rect.setAttribute("class", `box${level === "out" ? " stopped" : requested ? " requested" : ""}`);
  }
  map.routes.innerHTML = ""; map.marks.innerHTML = "";
  const task = state.car.task;
  const pts = (path) => path.map((id) => `${nodes[id].x},${nodes[id].y}`).join(" ");
  if (task && !task.legs.every((leg) => leg.path.every((id) => nodes[id]))) return;
  if (task) {
    task.legs.forEach((leg, i) => {
      if (i < task.leg) return;
      const cls = task.kind === "charge" ? " charge" : i > task.leg ? " later" : "";
      sv("polyline", { points: pts(leg.path), class: `route${cls}` }, map.routes);
    });
  }
  for (const [a, b] of state.blocked) {
    const A = nodes[a], B = nodes[b];
    if (A && B) sv("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "blocked" }, map.marks);
  }
  const car = state.car;
  if (!nodes[car.node]) return;
  let x = nodes[car.node].x, y = nodes[car.node].y, heading = car.heading;
  if (task && task.edge) {
    const A = nodes[task.edge[0]], B = nodes[task.edge[1]], p = task.edge_progress;
    x = A.x + (B.x - A.x) * p; y = A.y + (B.y - A.y) * p;
    heading = B.x > A.x ? "E" : B.x < A.x ? "W" : B.y > A.y ? "S" : "N";
  }
  map.car.g.style.display = "";
  map.car.g.style.transform = `translate(${x}px, ${y}px)`;
  map.car.body.setAttribute("transform", `rotate(${ANGLE[heading] ?? 0})`);
  const mode = !car.online ? "offline" : car.mode === "BLOCKED" || car.mode === "ERROR" ? "blocked"
    : car.mode === "CHARGING" ? "charging" : "";
  map.car.g.setAttribute("class", `car ${mode}`);
  const carrying = task && task.kind === "delivery" && task.leg === 1;
  map.car.cargo.style.display = carrying ? "" : "none";
  if (carrying) { map.car.cargoRect.setAttribute("class", `chip ${task.material}`); map.car.cargoText.textContent = task.material; }
}

// ---------- Circular Battery Ring + Hero (Zero Duplicate Start / Video Buttons!) ----------
function batteryRing(state) {
  const on = state && state.car && state.car.online;
  const bat = on ? Math.max(0, Math.min(100, Math.round(state.car.battery))) : 0;
  const C = 150.8;
  const off = C - (bat / 100) * C;
  const cls = !on ? "" : bat < 20 ? "low" : bat < 50 ? "mid" : "";
  return `<div class="bat-ring" title="Car battery">
    <svg viewBox="0 0 56 56" aria-hidden="true">
      <circle class="ring-bg" cx="28" cy="28" r="24"/>
      <circle class="ring-fg ${cls}" cx="28" cy="28" r="24" stroke-dasharray="${C}" stroke-dashoffset="${on ? off.toFixed(1) : C}"/>
    </svg>
    <span class="ring-txt">${on ? `${bat}%` : "OFF"}</span>
  </div>`;
}

function renderStoppedHero() {
  let eyebrow = "Standby", title = "Dispatcher Stopped";
  let why = local
    ? "Press <b>Start</b> in the top bar to wake up the edge AI and MQTT broker."
    : "Start the dispatcher on the laptop server to begin live telemetry.";
  if (cloudMode && lastSnap && lastSnap.cloud) {
    const c = lastSnap.cloud;
    if (!c.configured) {
      eyebrow = "Cloud Viewer";
      title = "Cloud Stream Not Configured";
      why = "Set <b>SUPABASE_URL</b> and <b>SUPABASE_PUBLISHABLE_KEY</b> (or MQTT viewer credentials) to connect.";
    } else if (!c.connected) {
      eyebrow = "Cloud Viewer";
      title = c.error ? "Cloud Stream Offline" : "Connecting to Cloud…";
      why = c.error ? esc(c.error) : "Connecting to the live cloud stream over HTTPS / WebSockets.";
    } else if (!c.bridge) {
      eyebrow = "Edge Offline";
      title = "Laptop Disconnected";
      why = "Start <code>python scripts/run_app.py</code> on the edge laptop to resume live telemetry.";
    } else {
      eyebrow = "Edge Online · Standby";
      title = "Dispatcher Stopped";
      why = "The edge laptop is connected to the live cloud stream. Press <b>Start</b> on <code>localhost:8050</code>.";
    }
  }
  setHtml($("#hero"), `
    <div class="hero-top">
      <div class="hero-main">
        <span class="eyebrow">${eyebrow}</span>
        <h1>${title}</h1>
      </div>
      ${batteryRing(null)}
    </div>
    <p class="why">${why}</p>`);
  setHtml($("#next"), "");
}

function renderHero(dec, state) {
  const car = state.car, t = car.task, q = ordered(dec);
  let label = "All Stocked", title = "Roo at Standby", why = "Every station bin is above safety level.", extra = "";

  if (car.online && car.needs_recovery && car.recovery) {
    label = "Car Stopped · Recovery";
    title = "IR Tracking Stopped";
    why = esc(car.recovery.reason || "IR sensors lost the track. Confirm Roo's position and sensor state to continue.");
    extra = local && !cloudMode
      ? `<div class="hero-actions"><button type="button" class="go small" data-hero-recover>Fix Position &amp; Continue</button></div>`
      : `<span class="badge crit">Stopped · Waiting for Control Room recovery</span>`;
  } else if (car.online && t) {
    label = "Active Dispatch";
    if (t.kind === "charge") {
      title = car.mode === "CHARGING" ? "Charging at Dock" : "Returning to Dock";
      why = "Recharging battery before next trip.";
    } else {
      const st = state.stations[t.station] || { name: t.station, materials: {} };
      const v = st.materials[t.material];
      title = `${t.leg === 0 ? "Fetching" : "Delivering"} ${chip(t.material, "big")} ${esc(st.name)}`;
      why = v ? `<b>${Math.round(v.stock)} ${esc(t.material)}</b> left · empty in <b>${fmtS(v.stockout_s)}</b>.` : "";
      if (t.blocked) extra = `<span class="badge crit">Obstacle detected · rerouting in 10 s</span>`;
    }
    if (local && !cloudMode) {
      extra += `<div class="hero-actions"><button type="button" class="ghost small" data-hero-pause>Car Stopped? Fix Position</button></div>`;
    }
  } else if (!car.online) {
    label = "Waiting for Car";
    title = "AGV-1 Offline";
    why = "Connect Simulator (:8060) or power on the BW20-12F chassis with its key from <b>Setup -> 3. Connect</b>.";
  } else if (q.length) {
    const first = q[0];
    label = "Selected Next";
    title = `Bring ${chip(first.material, "big")} ${esc(first.station_name)}`;
    why = `<b>${Math.round(first.stock)} ${esc(first.material)}</b> left · empty in <b>${fmtS(first.stockout_s)}</b>.`;
    if (q.length >= 2) extra = dec.optimizer_agrees ? `<span class="badge good">Matches optimal schedule</span>` : `<span class="badge warn">Near-optimal schedule</span>`;
    if (local && !cloudMode) {
      extra += `<div class="hero-actions"><button type="button" class="ghost small" data-hero-pause>Fix Car Position</button></div>`;
    }
  } else if (car.online && local && !cloudMode) {
    extra = `<div class="hero-actions"><button type="button" class="ghost small" data-hero-pause>Fix Car Position</button></div>`;
  }

  setHtml($("#hero"), `
    <div class="hero-top">
      <div class="hero-main">
        <span class="eyebrow">${label}</span>
        <h1>${title}</h1>
      </div>
      ${batteryRing(state)}
    </div>
    <p class="why">${why}</p>
    ${extra}`);
}

$("#hero").addEventListener("click", async (ev) => {
  if (ev.target.closest("[data-hero-recover]")) {
    if (lastSnap && lastSnap.state) {
      dismissedRecoveryId = 0;
      openRecoverySheet(lastSnap.state);
    }
    return;
  }
  const pauseBtn = ev.target.closest("[data-hero-pause]");
  if (pauseBtn) {
    pauseBtn.disabled = true;
    const r = await postJson("/api/car/pause", { reason: "Paused by operator to adjust position & IR state" });
    pauseBtn.disabled = false;
    if (!r.ok) {
      toast(r.data.error || "Could not pause car.");
      return;
    }
    dismissedRecoveryId = 0;
    if (lastSnap && lastSnap.state) {
      const merged = {
        ...lastSnap.state,
        car: { ...lastSnap.state.car, needs_recovery: true, recovery: r.data.recovery },
      };
      openRecoverySheet(merged);
    }
  }
});

// ---------- Live Car Recovery Modal (Place on Track + 3 Simple IR Questions) ----------
function edgeHeadings(a, b) {
  const A = nodes[a], B = nodes[b];
  if (!A || !B) return ["N", "E", "S", "W"];
  if (Math.abs(B.x - A.x) >= Math.abs(B.y - A.y)) return ["E", "W"];
  return ["N", "S"];
}

function edgeDirection(a, b) {
  const A = nodes[a], B = nodes[b];
  if (!A || !B) return "E";
  if (Math.abs(B.x - A.x) >= Math.abs(B.y - A.y)) return B.x >= A.x ? "E" : "W";
  return B.y >= A.y ? "S" : "N";
}

function bitsToIrState(bits) {
  const [l, c, r] = bits;
  if (l && c && r) return "on_node";
  if (!l && c && !r) return "on_line";
  if (l && !r) return "left";
  if (r && !l) return "right";
  if (l && !c && r) return "on_node";
  return "lost";
}

function updateRecoveryLiveIr(state) {
  if (!recoverDraft || !state || !state.car) return;
  const ir = state.car.ir;
  if (!Array.isArray(ir) || ir.length !== 3) return;
  const note = $("#rec-live-note");
  if (note) {
    const names = ir.map((v) => (v ? "Black" : "White")).join(" · ");
    note.textContent = `Car reads: ${names}`;
  }
  if (!recoverDraft.irUserPicked) {
    recoverDraft.irBits = [ir[0] ? 1 : 0, ir[1] ? 1 : 0, ir[2] ? 1 : 0];
    document.querySelectorAll("[data-rec-s]").forEach((btn) => {
      const idx = Number(btn.dataset.recS);
      const val = Number(btn.dataset.recV);
      btn.setAttribute("aria-pressed", String(recoverDraft.irBits[idx] === val));
    });
  }
}

function buildRecoveryMiniMap(svgEl, draft) {
  if (!svgEl || !layout) return;
  svgEl.innerHTML = "";
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of Object.values(nodes)) {
    minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x); maxY = Math.max(maxY, n.y);
  }
  const pad = 42;
  svgEl.setAttribute("viewBox", `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`);

  const gEdges = sv("g", {}, svgEl);
  const gNodes = sv("g", {}, svgEl);
  const gPin = sv("g", {}, svgEl);

  for (const [a, b] of layout.edges) {
    const A = nodes[a], B = nodes[b];
    if (!A || !B) continue;
    const isSel = draft.locKind === "edge" &&
      ((draft.edgeFrom === a && draft.edgeTo === b) || (draft.edgeFrom === b && draft.edgeTo === a));
    sv("line", {
      x1: A.x, y1: A.y, x2: B.x, y2: B.y,
      class: `rec-edge${isSel ? " sel" : ""}`,
    }, gEdges);
    const hit = sv("line", {
      x1: A.x, y1: A.y, x2: B.x, y2: B.y,
      class: "rec-edge-hit", "data-rec-edge": `${a}|${b}`,
    }, gEdges);
    hit.innerHTML = `<title>Line ${esc(a)} – ${esc(b)}</title>`;
  }

  for (const n of Object.values(nodes)) {
    const isSel = draft.locKind === "node" && draft.nodeId === n.id;
    const g = sv("g", { class: `rec-node${isSel ? " sel" : ""} t-${n.type}`, "data-rec-node": n.id }, gNodes);
    sv("circle", { cx: n.x, cy: n.y, r: n.type === "junction" ? 11 : 14, class: "rec-dot" }, g);
    let lx = n.x, ly = n.y - 18, anchor = "middle";
    if (n.out === "S") { ly = n.y + 28; }
    else if (n.out === "W") { lx = n.x - 19; ly = n.y + 4; anchor = "end"; }
    else if (n.out === "E") { lx = n.x + 19; ly = n.y + 4; anchor = "start"; }
    const lbl = sv("text", { x: lx, y: ly, "text-anchor": anchor, class: "rec-lbl" }, g);
    lbl.textContent = n.id;
  }

  let px = 0, py = 0;
  if (draft.locKind === "node" && nodes[draft.nodeId]) {
    px = nodes[draft.nodeId].x;
    py = nodes[draft.nodeId].y;
  } else if (draft.locKind === "edge" && nodes[draft.edgeFrom] && nodes[draft.edgeTo]) {
    px = (nodes[draft.edgeFrom].x + nodes[draft.edgeTo].x) / 2;
    py = (nodes[draft.edgeFrom].y + nodes[draft.edgeTo].y) / 2;
  }
  const pin = sv("g", { transform: `translate(${px},${py}) rotate(${ANGLE[draft.heading] ?? 0})`, class: "rec-pin" }, gPin);
  sv("circle", { cx: 0, cy: 0, r: 12, class: "rec-pin-bg" }, pin);
  sv("polygon", { points: "9,0 -5,-6 -2,0 -5,6", class: "rec-pin-arrow" }, pin);
}

function openRecoverySheet(state) {
  if (!state || !state.car || !layout) return;
  const car = state.car;
  const rec = car.recovery || {
    id: 0,
    reason: "Car stopped",
    suggested_location: { kind: "node", node: car.node },
    suggested_heading: car.heading || "N",
    task: car.task ? {
      task_id: car.task.task_id, kind: car.task.kind, leg: car.task.leg,
      total_legs: car.task.legs.length,
      goal: car.task.legs[car.task.leg].path.slice(-1)[0],
      material: car.task.material, station: car.task.station,
    } : null,
  };

  const sugLoc = rec.suggested_location || { kind: "node", node: car.node };
  const initKind = sugLoc.kind === "edge" ? "edge" : "node";
  const firstNode = (nodes[car.node] ? car.node : Object.keys(nodes)[0]) || "HOME";
  const firstEdge = layout.edges[0] || [firstNode, firstNode];
  const initBits = (Array.isArray(car.ir) && car.ir.length === 3)
    ? [car.ir[0] ? 1 : 0, car.ir[1] ? 1 : 0, car.ir[2] ? 1 : 0]
    : (initKind === "edge" ? [0, 1, 0] : [1, 1, 1]);

  recoverDraft = {
    recId: rec.id || 0,
    locKind: initKind,
    nodeId: initKind === "node" && nodes[sugLoc.node] ? sugLoc.node : firstNode,
    edgeFrom: initKind === "edge" && nodes[sugLoc.from] ? sugLoc.from : firstEdge[0],
    edgeTo: initKind === "edge" && nodes[sugLoc.to] ? sugLoc.to : firstEdge[1],
    heading: rec.suggested_heading || car.heading || "N",
    irBits: initBits,
    irUserPicked: false,
  };

  if (recoverDraft.locKind === "edge") {
    const allowed = edgeHeadings(recoverDraft.edgeFrom, recoverDraft.edgeTo);
    if (!allowed.includes(recoverDraft.heading)) recoverDraft.heading = allowed[0];
  }

  const task = rec.task;
  const lapText = task
    ? (task.kind === "charge"
        ? `Going to ${esc(task.goal)} to charge`
        : `${task.leg === 0 ? "Fetching" : "Delivering"} ${esc(task.material || "")} → ${esc(task.goal)}`)
    : "No active lap";

  const locOptions = [
    ...layout.nodes.map((n) => `<option value="node:${esc(n.id)}">At ${esc(n.id)}</option>`),
    ...layout.edges.map(([a, b]) => `<option value="edge:${esc(a)}|${esc(b)}">Between ${esc(a)} – ${esc(b)}</option>`),
  ].join("");

  const sensorQuestions = [
    { idx: 0, title: "Left IR sensor",   q: "What is the Left sensor on?" },
    { idx: 1, title: "Middle IR sensor", q: "What is the Middle sensor on?" },
    { idx: 2, title: "Right IR sensor",  q: "What is the Right sensor on?" },
  ];

  const liveNote = (Array.isArray(car.ir) && car.ir.length === 3)
    ? `Car reads: ${car.ir.map((v) => (v ? "Black" : "White")).join(" · ")}`
    : "";

  const bodyHtml = `
    <div class="rec-strip">
      <b>${lapText}</b>
      <span class="quiet" id="rec-pos-summary">Tap the track below</span>
    </div>

    <div class="rec-section">
      <div class="rec-sec-head">
        <b>1. Put the car on the track</b>
        <span class="quiet">Tap where it is &amp; arrow direction</span>
      </div>
      <div class="rec-map-wrap">
        <svg id="rec-minimap" class="rec-minimap" role="img" aria-label="Tap where the car is on the track"></svg>
      </div>
      <div class="rec-pos-controls">
        <select id="rec-loc-select" aria-label="Car position">${locOptions}</select>
        <div class="rec-headings" role="group" aria-label="Facing direction">
          <button type="button" class="ghost small" data-rec-h="N" title="Up / North">↑</button>
          <button type="button" class="ghost small" data-rec-h="E" title="Right / East">→</button>
          <button type="button" class="ghost small" data-rec-h="S" title="Down / South">↓</button>
          <button type="button" class="ghost small" data-rec-h="W" title="Left / West">←</button>
        </div>
      </div>
    </div>

    <div class="rec-section">
      <div class="rec-sec-head">
        <b>2. What does each IR sensor see?</b>
        <span class="quiet" id="rec-live-note">${esc(liveNote)}</span>
      </div>
      <div class="rec-ir-list">
        ${sensorQuestions.map((s) => `
          <div class="rec-ir-q">
            <div>
              <b>${s.title}</b>
              <span>${s.q}</span>
            </div>
            <div class="rec-bw" role="group" aria-label="${s.title}">
              <button type="button" class="rec-bw-btn is-w" data-rec-s="${s.idx}" data-rec-v="0" aria-pressed="${recoverDraft.irBits[s.idx] === 0}">White</button>
              <button type="button" class="rec-bw-btn is-b" data-rec-s="${s.idx}" data-rec-v="1" aria-pressed="${recoverDraft.irBits[s.idx] === 1}">Black</button>
            </div>
          </div>`).join("")}
      </div>
    </div>

    <div class="rec-foot">
      ${task ? `<button type="button" class="btn-danger small" id="rec-abort">Cancel Lap</button>` : `<span></span>`}
      <button type="button" class="go" id="rec-submit">${task ? "Continue Lap" : "Save Position"}</button>
    </div>`;

  openSheet(`Car Stopped`, bodyHtml, (box) => {
    const sheetBox = box.closest(".sheet-box");
    if (sheetBox) sheetBox.classList.add("recover-sheet");

    const svgEl = box.querySelector("#rec-minimap");
    const locSel = box.querySelector("#rec-loc-select");
    const posSum = box.querySelector("#rec-pos-summary");

    function syncUi() {
      const d = recoverDraft;
      const allowedH = d.locKind === "edge" ? edgeHeadings(d.edgeFrom, d.edgeTo) : ["N", "E", "S", "W"];
      if (!allowedH.includes(d.heading)) d.heading = allowedH[0];

      locSel.value = d.locKind === "node" ? `node:${d.nodeId}` : `edge:${d.edgeFrom}|${d.edgeTo}`;
      const arrow = { N: "↑", E: "→", S: "↓", W: "←" }[d.heading] || d.heading;
      posSum.textContent = d.locKind === "node"
        ? `At ${d.nodeId} (${arrow})`
        : `Between ${d.edgeFrom} – ${d.edgeTo} (${arrow})`;

      box.querySelectorAll("[data-rec-h]").forEach((b) => {
        const h = b.dataset.recH;
        const ok = allowedH.includes(h);
        b.disabled = !ok;
        b.classList.toggle("active", d.heading === h);
      });
      box.querySelectorAll("[data-rec-s]").forEach((b) => {
        const idx = Number(b.dataset.recS);
        const val = Number(b.dataset.recV);
        b.setAttribute("aria-pressed", String(d.irBits[idx] === val));
      });
      buildRecoveryMiniMap(svgEl, d);
    }

    svgEl.addEventListener("click", (ev) => {
      const nEl = ev.target.closest("[data-rec-node]");
      if (nEl) {
        const nid = nEl.dataset.recNode;
        recoverDraft.locKind = "node";
        recoverDraft.nodeId = nid;
        const nd = nodes[nid];
        if (nd && nd.out) recoverDraft.heading = nd.out;
        syncUi();
        return;
      }
      const eEl = ev.target.closest("[data-rec-edge]");
      if (eEl) {
        const [a, b] = eEl.dataset.recEdge.split("|");
        recoverDraft.locKind = "edge";
        recoverDraft.edgeFrom = a;
        recoverDraft.edgeTo = b;
        recoverDraft.heading = edgeDirection(a, b);
        syncUi();
      }
    });

    locSel.addEventListener("change", () => {
      const v = locSel.value;
      if (v.startsWith("node:")) {
        recoverDraft.locKind = "node";
        recoverDraft.nodeId = v.slice(5);
      } else if (v.startsWith("edge:")) {
        const [a, b] = v.slice(5).split("|");
        recoverDraft.locKind = "edge";
        recoverDraft.edgeFrom = a;
        recoverDraft.edgeTo = b;
        recoverDraft.heading = edgeDirection(a, b);
      }
      syncUi();
    });

    box.querySelectorAll("[data-rec-h]").forEach((b) =>
      b.addEventListener("click", () => { recoverDraft.heading = b.dataset.recH; syncUi(); }));

    box.querySelectorAll("[data-rec-s]").forEach((b) =>
      b.addEventListener("click", () => {
        const idx = Number(b.dataset.recS);
        const val = Number(b.dataset.recV);
        recoverDraft.irBits[idx] = val;
        recoverDraft.irUserPicked = true;
        syncUi();
      }));

    async function sendRecovery(action) {
      const d = recoverDraft;
      const irState = bitsToIrState(d.irBits);
      const location = d.locKind === "node"
        ? { kind: "node", node: d.nodeId }
        : { kind: "edge", from: d.edgeFrom, to: d.edgeTo };
      const submitBtn = box.querySelector("#rec-submit");
      const abortBtn = box.querySelector("#rec-abort");
      if (submitBtn) submitBtn.disabled = true;
      if (abortBtn) abortBtn.disabled = true;
      const r = await postJson("/api/car/recover", {
        location,
        heading: d.heading,
        ir_state: irState,
        action,
      });
      if (submitBtn) submitBtn.disabled = false;
      if (abortBtn) abortBtn.disabled = false;
      if (!r.ok) {
        toast(r.data.error || "Could not continue lap.");
        return;
      }
      dismissedRecoveryId = 0;
      recoverDraft = null;
      activeSheetKind = null;
      $("#sheet-host").innerHTML = "";
      toast(action === "abort" ? "Lap cancelled." : "Continuing lap!");
    }

    box.querySelector("#rec-submit").addEventListener("click", () => sendRecovery(task ? "continue" : "abort"));
    const abortBtn = box.querySelector("#rec-abort");
    if (abortBtn) abortBtn.addEventListener("click", () => sendRecovery("abort"));

    syncUi();
  }, "recover");
}

function renderNext(dec, state) {
  const q = ordered(dec);
  const busy = !!(state.car.online && state.car.task), offline = !state.car.online;
  if ((!busy && !offline) || !q.length) { setHtml($("#next"), ""); return; }
  const first = q[0];
  setHtml($("#next"), `<div class="up-next">
    <div class="nx-info">
      <div class="nx-label">${offline ? "Queued #1" : "Up Next"}</div>
      <div class="nx">${chip(first.material)}<span>${esc(first.station_name)}</span></div>
      <p class="nx-why"><span class="${first.slack_s < 60 ? "urgent" : ""}">${fmtS(first.stockout_s)}</span> · trip ${fmtS(first.trip_s)}</p>
    </div>
    ${dec.optimizer_agrees && q.length >= 2 ? `<span class="tag done">Optimal</span>` : ""}
  </div>`);
}

function updateBranchPills(dec, state) {
  const logBtn = $("#open-log");
  if (!state) {
    $("#ai-pill-txt").textContent = "AI Brain";
    $("#log-pill-txt").textContent = "Activity Log";
    logBtn.classList.remove("has-alert");
    return;
  }
  const s = state.stats;
  const pct = s.decisions ? `${Math.round(100 * s.optimizer_agrees / s.decisions)}% Match` : "Ready";
  $("#ai-pill-txt").textContent = `AI Brain · ${pct}`;
  const alerts = state.alerts.length;
  $("#log-pill-txt").textContent = alerts ? `${alerts} Active Alert${alerts > 1 ? "s" : ""}` : `${s.deliveries} Trips Logged`;
  logBtn.classList.toggle("has-alert", alerts > 0);
}

// ---------- AI Brain Sheet ----------
function openAISheet() {
  if (!lastSnap || !lastSnap.state) { toast("Start the factory first to inspect live AI rankings."); return; }
  const dec = lastSnap.decision, state = lastSnap.state, s = state.stats;
  const pct = s.decisions ? `${Math.round(100 * s.optimizer_agrees / s.decisions)}%` : "–";
  const q = ordered(dec).slice(0, 4);
  const others = Math.max(1, (ordered(dec).length || 1) - 1);

  const queueHtml = !q.length ? `<p class="quiet">Queue clear — every station has safe stock.</p>`
    : `<table class="rank"><thead><tr><th>#</th><th>Station</th><th>Score</th><th>Empty</th></tr></thead><tbody>
      ${q.map((r, i) => `<tr class="${i === 0 ? "first" : ""}"><td class="num">${i + 1}</td>
        <td><span class="req">${chip(r.material)}${esc(r.station_name)}</span></td>
        <td class="num">${r.score === null ? "–" : `${r.score.toFixed(1)}/${others}`}</td>
        <td class="num${r.slack_s < 60 ? " urgent" : ""}">${fmtS(r.stockout_s)}</td></tr>`).join("")}
    </tbody></table>`;

  const whyHtml = !q.length ? `<p class="quiet">Waiting for the next sensor request.</p>`
    : `<div class="sh-rows">${(dec.reasons || []).slice(0, 3).map((r) => `<div class="log-card"><span>${esc(r)}</span></div>`).join("")}</div>`;

  openSheet("AI Brain", `
    <div class="ai-banner">
      <div class="big">${pct}</div>
      <p>Matched exact mathematical optimizer in <b>${s.optimizer_agrees} of ${s.decisions}</b> decisions (~20 ms pairwise ML).</p>
    </div>
    <div class="seg" role="tablist">
      <button type="button" data-ai-t="queue" aria-selected="${aiSheetTab === "queue"}">Priority Queue</button>
      <button type="button" data-ai-t="why" aria-selected="${aiSheetTab === "why"}">Reasoning</button>
    </div>
    <div>${aiSheetTab === "queue" ? queueHtml : whyHtml}</div>`, (box) => {
    box.querySelectorAll("[data-ai-t]").forEach((b) => b.addEventListener("click", () => {
      aiSheetTab = b.dataset.aiT; openAISheet();
    }));
  }, "ai");
}
$("#open-ai").addEventListener("click", openAISheet);

// ---------- Activity Log Sheet ----------
function openLogSheet() {
  if (!lastSnap || !lastSnap.state) { toast("Start the factory first to inspect trip history."); return; }
  const state = lastSnap.state;
  const stop = Object.values(state.stations).reduce((acc, st) =>
    acc + Object.values(st.materials).reduce((a, v) => a + v.stopped_s, 0), 0);
  const bat = state.car.online ? `${Math.round(state.car.battery)}%` : "OFF";

  const items = logSheetTab === "alerts"
    ? state.alerts.map((a) => ({ t: "", txt: a.text, tag: `<span class="tag out">Alert</span>` }))
    : state.events.filter((e) => logSheetTab === "all" || e.type === "delivered" || e.type === "task")
        .map((e) => ({
          t: clock(e.ts),
          txt: e.text.split(" first.")[0],
          tag: e.type === "delivered" ? `<span class="tag done">Done</span>` : `<span class="tag way">Trip</span>`,
        }));

  const PER = 3, pages = Math.max(1, Math.ceil(items.length / PER));
  if (logPage >= pages) logPage = pages - 1;
  const slice = items.slice(logPage * PER, logPage * PER + PER);

  openSheet("Activity Log", `
    <div class="kpis-mini">
      <div class="kpi"><b>${state.stats.deliveries}</b><span>Trips</span></div>
      <div class="kpi${stop > 0.5 ? " bad" : ""}"><b>${fmtS(stop)}</b><span>Downtime</span></div>
      <div class="kpi"><b>${bat}</b><span>Battery</span></div>
    </div>
    <div class="row" style="justify-content:space-between">
      <div class="seg" role="tablist">
        <button type="button" data-lg-t="deliveries" aria-selected="${logSheetTab === "deliveries"}">Trips</button>
        <button type="button" data-lg-t="all" aria-selected="${logSheetTab === "all"}">Events</button>
        <button type="button" data-lg-t="alerts" aria-selected="${logSheetTab === "alerts"}">Alerts (${state.alerts.length})</button>
      </div>
      ${pages > 1 ? `<div class="pager">
        <button type="button" data-lg-pg="-1"${logPage <= 0 ? " disabled" : ""}>Prev</button>
        <span>${logPage + 1}/${pages}</span>
        <button type="button" data-lg-pg="1"${logPage >= pages - 1 ? " disabled" : ""}>Next</button>
      </div>` : ""}
    </div>
    <div class="sh-rows">
      ${slice.length ? slice.map((it) => `<div class="log-card">
        ${it.t ? `<span class="log-time">${it.t}</span>` : ""}
        <b>${esc(it.txt)}</b>${it.tag}
      </div>`).join("") : `<p class="quiet" style="margin:6px 0">No entries yet.</p>`}
    </div>`, (box) => {
    box.querySelectorAll("[data-lg-t]").forEach((b) => b.addEventListener("click", () => {
      logSheetTab = b.dataset.lgT; logPage = 0; openLogSheet();
    }));
    box.querySelectorAll("[data-lg-pg]").forEach((b) => b.addEventListener("click", () => {
      logPage += +b.dataset.lgPg; openLogSheet();
    }));
  }, "log");
}
$("#open-log").addEventListener("click", openLogSheet);

// ---------- Tab 2: Stock (Compact Animated 2x2 Cards + Smooth In-Place Bar Updates) ----------
function renderPager(el, total, cur) {
  const pages = Math.max(1, Math.ceil(total / 4));
  el.hidden = pages <= 1;
  if (pages <= 1) return;
  setHtml(el, `<button type="button" data-pg="-1"${cur <= 0 ? " disabled" : ""}>Prev</button>
    <span>${cur + 1}/${pages}</span>
    <button type="button" data-pg="1"${cur >= pages - 1 ? " disabled" : ""}>Next</button>`);
}
$("#st-pager").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-pg]");
  if (!b || !lastSnap || !lastSnap.state) return;
  stPage += +b.dataset.pg;
  stationDomKey = "";
  renderStations(lastSnap.state);
});

// Carkaroo AI: shortage risk and the likely time-to-empty range (only when the Carkaroo model decides)
function aiTag(a) {
  if (!a) return "";
  const risk = Math.round(100 * a.risk);
  const cls = a.alarm || a.risk >= 0.5 ? "out" : a.risk >= 0.2 ? "way" : "done";
  const range = `${(a.empty_p20_s / 60).toFixed(1)}–${(a.empty_p80_s / 60).toFixed(1)} min`;
  return `<span class="tag ${cls}" title="Carkaroo forecast: median empty in ${fmtS(a.empty_p50_s)}">risk ${risk}% · likely ${range}</span>`;
}

function renderStations(state) {
  const t = state.car.task;
  const onTheWay = t && t.kind === "delivery" ? `${t.station}:${t.material}` : null;

  if (stTab === "stock") {
    const entries = Object.entries(state.stations);
    const pages = Math.max(1, Math.ceil(entries.length / 4));
    if (stPage >= pages) stPage = pages - 1;
    renderPager($("#st-pager"), entries.length, stPage);
    const slice = entries.slice(stPage * 4, stPage * 4 + 4);
    const key = slice.map(([sid, st]) => `${sid}:${Object.keys(st.materials).join(",")}`).join("|");

    // Build DOM skeleton once per page/shape so staggered entrance animates cleanly and bars transition smoothly!
    if (key !== stationDomKey) {
      stationDomKey = key;
      $("#station-list").innerHTML = slice.map(([sid, st]) => {
        const bars = Object.entries(st.materials).slice(0, 3).map(([m]) => `
          <div class="st-mini-row" data-m-row="${esc(m)}">
            ${chip(m)}
            <div class="sbar">
              <div class="fill ok" data-m-fill="${esc(m)}"></div>
              <div class="safety" data-m-safe="${esc(m)}"></div>
            </div>
            <span class="st-mini-qty" data-m-qty="${esc(m)}">0</span>
          </div>`).join("");
        return `<button type="button" class="tile st-tile ok" data-open-st="${esc(sid)}">
          <div class="st-tile-head">
            <span class="st-tile-title"><span class="st-tile-sid">${esc(sid)}</span><b>${esc(st.name)}</b></span>
            <span class="tag done" data-st-tag>OK</span>
          </div>
          <div class="st-mini-list">${bars}</div>
          <div class="st-tile-foot"><span>${cloudMode ? "Inspect bin telemetry" : "Inspect &amp; order box"}</span><strong>Details</strong></div>
        </button>`;
      }).join("");
    }

    // Update live bar widths, counts & status badges smoothly in place
    for (const [sid, st] of slice) {
      const card = document.querySelector(`[data-open-st="${CSS.escape(sid)}"]`);
      if (!card) continue;
      const lvl = stationLevel(st);
      const coming = Object.keys(st.materials).some((m) => onTheWay === `${sid}:${m}`);
      card.className = `tile st-tile ${lvl === "out" ? "stopped" : lvl === "low" || coming ? "low" : "ok"}`;
      const tag = card.querySelector("[data-st-tag]");
      if (tag) {
        if (lvl === "out") { tag.className = "tag out"; tag.textContent = "Stopped"; }
        else if (coming) { tag.className = "tag way"; tag.textContent = "En Route"; }
        else if (lvl === "low") { tag.className = "tag sim"; tag.textContent = "Low"; }
        else { tag.className = "tag done"; tag.textContent = "OK"; }
      }
      for (const [m, v] of Object.entries(st.materials)) {
        const fill = card.querySelector(`[data-m-fill="${CSS.escape(m)}"]`);
        const safe = card.querySelector(`[data-m-safe="${CSS.escape(m)}"]`);
        const qty = card.querySelector(`[data-m-qty="${CSS.escape(m)}"]`);
        if (!fill) continue;
        const frac = Math.max(0, Math.min(1, v.stock / v.capacity));
        const cls = v.stock <= 0 ? "out" : v.stock < v.safety_stock ? "low" : "ok";
        fill.className = `fill ${cls}`;
        fill.style.width = `${(100 * frac).toFixed(1)}%`;
        if (safe) safe.style.left = `${(100 * Math.min(1, v.safety_stock / v.capacity)).toFixed(1)}%`;
        if (qty) qty.textContent = String(Math.round(v.stock));
      }
    }
  } else {
    const entries = Object.entries(layout.materials);
    const pages = Math.max(1, Math.ceil(entries.length / 4));
    if (stPage >= pages) stPage = pages - 1;
    renderPager($("#st-pager"), entries.length, stPage);
    const low = layout.warehouse_low_boxes ?? 3;

    setHtml($("#warehouse"), entries.slice(stPage * 4, stPage * 4 + 4).map(([m, info]) => {
      const units = Math.max(0, state.warehouse[m] ?? 0), boxes = Math.floor(units / info.box);
      const cls = boxes < 1 ? "empty" : boxes < low ? "low" : "";
      return `<div class="tile rack-tile ${cls}">
        <div class="st-tile-head">
          <span class="st-tile-title">${chip(m)}<b>${esc(info.name)}</b></span>
          <span class="st-tile-sid">${esc(info.rack)}</span>
        </div>
        <div class="rack-big">${boxes} <span class="quiet" style="font-size:13px">${boxes === 1 ? "box" : "boxes"} (${units})</span></div>
        <div class="st-tile-foot">
          <span>${boxes < 1 ? "Empty rack" : boxes < low ? "Low supply" : "Ready"}</span>
          ${cloudMode ? `<strong class="quiet">Read-only</strong>` : `<button type="button" class="go small" data-refill="${esc(m)}">Refill</button>`}
        </div>
      </div>`;
    }).join(""));
  }

  if (activeSheetKind && activeSheetKind.startsWith("station:")) {
    openStationDetail(activeSheetKind.split(":")[1]);
  }
}

function openStationDetail(sid) {
  if (!lastSnap || !lastSnap.state || !lastSnap.state.stations[sid]) return;
  const st = lastSnap.state.stations[sid];
  const rows = Object.entries(st.materials).map(([m, v]) => {
    const frac = Math.max(0, Math.min(1, v.stock / v.capacity));
    const cls = v.stock <= 0 ? "out" : v.stock < v.safety_stock ? "low" : "ok";
    const info = layout.materials[m] || { name: m };
    return `<div class="sh-mrow">
      <div class="sh-mrow-top">${chip(m)}<b>${esc(info.name)}</b><span class="sh-mrow-qty">${Math.round(v.stock)} / ${v.capacity}</span></div>
      <div class="sbar"><div class="fill ${cls}" style="width:${(100 * frac).toFixed(1)}%"></div>
        <div class="safety" style="left:${(100 * Math.min(1, v.safety_stock / v.capacity)).toFixed(1)}%"></div></div>
      <div class="sh-mrow-sub">
        <span>${v.stock <= 0 ? "Empty — line stopped" : `Empty in ${fmtS(v.stockout_s)} (alert ${v.safety_stock})`} ${aiTag(v.ai)}</span>
        ${cloudMode ? "" : `<button type="button" class="go small" data-order-m="${esc(m)}">Order Box</button>`}
      </div>
    </div>`;
  }).join("");

  openSheet(`${esc(st.name)} <span class="st-tile-sid">${esc(sid)}</span>`, `<div class="sh-rows">${rows}</div>`, (box) => {
    box.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-order-m]");
      if (!b) return;
      if (await post("/api/request", { material: b.dataset.orderM, station: sid })) {
        toast(`Ordered ${b.dataset.orderM} for ${st.name}.`);
        Roo.poke(rooMem);
        closeSheet();
      }
    });
  }, `station:${sid}`);
}

$("#station-list").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-open-st]");
  if (b) openStationDetail(b.dataset.openSt);
});
$("#warehouse").addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-refill]");
  if (!b) return;
  const m = b.dataset.refill;
  if (await post("/api/refill", { material: m })) {
    toast(`Rack ${layout.materials[m].rack} refilled.`);
    rooPet.play("love", 1800, `Rack ${m} restocked.`);
  }
});

// ---------- Tab 3: Setup (Compact 2x2 Device Cards + Key Sheet, Zero Duplicate Video/Start Buttons) ----------
let setup = null;
let setupShape = "";
const shownKeys = new Set();

function agoText(s) {
  if (s === null || s === undefined) return "Waiting";
  return s < 60 ? `${Math.max(1, Math.round(s))}s ago` : `${Math.round(s / 60)}m ago`;
}

async function loadSetup() {
  if (cloudMode) return;
  try {
    const r = await fetch("/api/setup", { cache: "no-store" });
    if (!r.ok) return;
    setup = await r.json();
  } catch (e) { return; }
  const shape = JSON.stringify([setup.track, setup.local, setup.broker.ok, setup.broker.bridged, setup.running,
    setup.track_problems, setup.key_error, setup.tracks.map((x) => x.id), setup.devices.map((d) => [d.id, d.key]), devPage]);
  if (shape !== setupShape) { setupShape = shape; buildSetup(); }
  updateDevices();
  if (setup.factory) FactoryEditor.load(setup.factory.id, !setup.local);
}

function openDeviceSheet(id) {
  const d = setup && setup.devices.find((x) => x.id === id);
  if (!d) return;
  const b = setup.broker;
  const addr = b.addresses.length ? b.addresses.join(" / ") : "laptop IP";
  openSheet(esc(d.kind === "car" ? `Car ${d.id}` : `${d.id} · ${d.name}`), `
    <dl class="dev-dl">
      <dt>Server</dt><dd><code>${esc(addr)}</code> : <code>${b.port ?? 1883}</code></dd>
      <dt>Device ID</dt><dd><code>${esc(d.id)}</code></dd>
      <dt>Key</dt><dd>${d.key ? `<code>${shownKeys.has(d.id) ? esc(d.key) : "••••••••••••"}</code>
        <button class="ghost small" type="button" data-sh-show="${esc(d.id)}">${shownKeys.has(d.id) ? "Hide" : "Show"}</button>
        <button class="ghost small" type="button" data-sh-copy="${esc(d.id)}">Copy</button>
        <button class="ghost small" type="button" data-sh-new="${esc(d.id)}">Reset</button>`
        : `<span class="quiet">Visible on laptop only</span>`}</dd>
    </dl>
    <pre class="snippet">client.connect("${esc(d.id)}", "${esc(d.id)}", "&lt;key&gt;");</pre>`, (box) => {
    box.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("button"); if (!btn) return;
      if (btn.dataset.shShow) {
        if (shownKeys.has(id)) shownKeys.delete(id); else shownKeys.add(id);
        openDeviceSheet(id);
      } else if (btn.dataset.shCopy) {
        try { await navigator.clipboard.writeText(d.key); toast("Key copied."); } catch (e) { toast("Copy failed."); }
      } else if (btn.dataset.shNew) {
        if (!confirm(`Generate a new key for ${id}?`)) return;
        const r = await postJson(`/api/device/${encodeURIComponent(id)}/key`, {});
        if (r.ok) { shownKeys.add(id); setupShape = ""; await loadSetup(); openDeviceSheet(id); toast("New key generated."); }
      }
    });
  });
}

function buildSetup() {
  const s = setup, b = s.broker, readOnly = !s.local;
  $("#setup-note").innerHTML = (!b.ok ? `<div class="alert crit"><b>Broker offline:</b> ${esc(b.error || "")}</div>` : "")
    + (s.track_problems.length ? `<div class="alert crit"><b>Track mismatch:</b> ${esc(s.track_problems[0])}</div>` : "");

  // Track selector applies automatically on change — no duplicate Start button here!
  const trackOpts = s.tracks.map((x) => `<option value="${esc(x.id)}"${x.id === s.track ? " selected" : ""}>Track: ${esc(x.name)}</option>`).join("");
  $("#setup-mode").innerHTML = `<select id="set-track" aria-label="Active track"${readOnly ? " disabled" : ""}>${trackOpts}</select>`;
  $("#set-track").addEventListener("change", async () => {
    const r = await postJson("/api/mode", { track: $("#set-track").value });
    toast(r.ok ? "Active track switched." : (r.data.error || "Could not switch track."));
    setupShape = ""; loadSetup();
  });

  const keys = s.devices.every((d) => d.key);
  const pages = Math.max(1, Math.ceil(s.devices.length / 4));
  if (devPage >= pages) devPage = pages - 1;
  const slice = s.devices.slice(devPage * 4, devPage * 4 + 4);

  $("#setup-devices").innerHTML = `
    <div class="fac-subbar">
      <div class="row" style="gap:8px">
        <a class="button go small" href="/roo">Roo Wireless Studio &rarr;</a>
        ${keys ? `<button class="ghost small" id="copy-all" type="button">Copy All Keys</button>` : `<span class="quiet">MQTT Devices (${s.devices.length})</span>`}
        <span class="quiet" style="font-size:12.5px">Broker port <code>${b.port ?? 1883}</code></span>
        <span class="badge ${b.bridged ? "good" : "off"}">Cloud Bridge: ${b.bridged ? "Connected" : "Off"}</span>
      </div>
      ${pages > 1 ? `<div class="pager">
        <button type="button" data-dv-pg="-1"${devPage <= 0 ? " disabled" : ""}>Prev</button>
        <span>${devPage + 1}/${pages}</span>
        <button type="button" data-dv-pg="1"${devPage >= pages - 1 ? " disabled" : ""}>Next</button>
      </div>` : ""}
    </div>
    <div class="tile-grid">
      ${slice.map((d) => `<button type="button" class="tile st-tile dev-tile ${d.online ? "ok" : ""}" data-dev="${esc(d.id)}">
        <div class="st-tile-head">
          <span class="st-tile-title"><span class="st-tile-sid">${esc(d.id)}</span><b>${esc(d.kind === "car" ? "AGV Car" : d.name)}</b></span>
          <span class="tag dev-tag ${d.online ? "done" : ""}">${d.online ? "Online" : "Waiting"}</span>
        </div>
        <div class="quiet dev-ago" style="font-size:12.5px">${d.online ? `Seen ${agoText(d.last_seen_s)}` : "Awaiting MQTT login"}</div>
        <div class="st-tile-foot"><span>User: ${esc(d.id)}</span><strong>Key &amp; Code</strong></div>
      </button>`).join("")}
    </div>`;

  const cur = s.tracks.find((x) => x.id === s.track) || { id: s.track, name: s.track };
  $("#setup-track").innerHTML = `
    <span class="eyebrow">Step 2 · Floor Tape Digital Twin</span>
    <h3>Active Track: ${esc(cur.name)}</h3>
    <p>Draw your factory's 19 mm matte-black floor tape on a 10 cm grid. Validates every station, warehouse rack, and charger reachability.</p>
    <div class="row">
      <button id="edit-track" class="go" type="button"${readOnly ? " disabled" : ""}>Open Track Editor</button>
      <button class="ghost" id="new-track" type="button"${readOnly ? " disabled" : ""}>New Empty Track</button>
    </div>`;
  $("#edit-track").addEventListener("click", async () => {
    const r = await fetch(`/api/track/${encodeURIComponent(s.track)}`);
    if (r.ok) TrackEditor.open(await r.json(), cur.id === "sample" ? "" : cur.name);
  });
  $("#new-track").addEventListener("click", () => TrackEditor.open({ nodes: {}, edges: [] }, ""));
}

$("#setup-devices").addEventListener("click", async (ev) => {
  if (!setup) return;
  const copyBtn = ev.target.closest("#copy-all");
  if (copyBtn) {
    const text = [`# Carkaroo devices for ${factory ? factory.name : "factory"}`,
      "broker: localhost", `port: ${setup.broker.port ?? 1883}`,
      ...setup.devices.map((d) => `${d.id}: ${d.key}`)].join("\n");
    try { await navigator.clipboard.writeText(text); toast("All device keys copied."); } catch (e) { toast("Copy failed."); }
    return;
  }
  const pg = ev.target.closest("[data-dv-pg]");
  if (pg) { devPage += +pg.dataset.dvPg; setupShape = ""; buildSetup(); updateDevices(); return; }
  const tile = ev.target.closest(".dev-tile[data-dev]");
  if (tile) openDeviceSheet(tile.dataset.dev);
});

function markSteps() {
  if (!setup) return;
  const trkBtn = document.querySelector('[data-setup-tab="track"]');
  if (trkBtn) trkBtn.classList.toggle("step-err", setup.track_problems.length > 0);
}

function updateDevices() {
  markSteps();
  for (const d of setup.devices) {
    const tile = document.querySelector(`.dev-tile[data-dev="${CSS.escape(d.id)}"]`);
    if (!tile) continue;
    tile.classList.toggle("ok", !!d.online);
    const tag = tile.querySelector(".dev-tag"), ago = tile.querySelector(".dev-ago");
    if (tag) { tag.textContent = d.online ? "Online" : "Waiting"; tag.className = `tag dev-tag ${d.online ? "done" : ""}`; }
    if (ago) ago.textContent = d.online ? `Seen ${agoText(d.last_seen_s)}` : "Awaiting MQTT login";
  }
}

function setMode(d) {
  const pill = $("#mode-pill"), label = $("#run-label"), act = $("#run-action"), chipEl = $("#factory-chip");
  if (cloudMode) {
    const c = d.cloud || {};
    pill.hidden = false;
    act.hidden = true;
    chipEl.open = false;
    chipEl.hidden = !(factory && factory.name);
    if (factory && factory.name) $("#factory-name").textContent = factory.name;
    if (!c.configured) {
      label.textContent = "Unconfigured";
      pill.className = "run-state offline";
    } else if (!c.connected) {
      label.textContent = c.error ? "Disconnected" : "Connecting…";
      pill.className = `run-state ${c.error ? "offline" : "stopped"}`;
    } else if (!c.bridge) {
      label.textContent = "Edge Offline";
      pill.className = "run-state offline";
    } else if (!d.running) {
      label.textContent = "Edge Standby";
      pill.className = "run-state stopped";
    } else {
      label.textContent = "Live · Cloud";
      pill.className = "run-state running";
    }
    return;
  }
  const show = !!(d.mode && factory);
  pill.hidden = !show;
  chipEl.hidden = !factory || !d.setup;
  if (factory) $("#factory-name").textContent = factory.name;
  $("#switch-factory").disabled = !local;
  $("#delete-factory").disabled = !local;
  if (!show) { act.hidden = true; return; }
  label.textContent = d.running ? "Running" : "Stopped";
  pill.className = `run-state ${d.running ? "running" : "stopped"}`;
  act.hidden = !local;
  act.className = `run-action ${d.running ? "stop" : "start"}`;
  act.textContent = d.running ? "Stop" : "Start";
}

// ---------- Main Snapshot Pipeline, Local HTTP Poll & Cloud WSS Stream ----------
function finishBoot() {
  if (bootDone) return;
  bootDone = true;
  const loader = $("#app-loader");
  if (loader) {
    setTimeout(() => {
      loader.classList.add("done");
      setTimeout(() => { loader.hidden = true; }, 260);
    }, 340);
  }
}

function render(d) {
  renderCloudBanner(d);
  if (page === "overview") return;
  const state = d.state, dec = d.decision;
  $("#clock").hidden = !state;
  updateBranchPills(dec, state);
  if (!state) {
    dismissedRecoveryId = 0;
    if (page === "map") renderStoppedHero();
    return;
  }
  $("#clock").textContent = clock(state.ts);
  if (page === "map") { renderMap(state); renderHero(dec, state); renderNext(dec, state); }
  else if (page === "stations") renderStations(state);
  if (activeSheetKind === "ai") openAISheet();
  else if (activeSheetKind === "log") openLogSheet();
  else if (activeSheetKind === "recover") {
    if (!state.car.needs_recovery && recoverDraft && recoverDraft.recId) {
      recoverDraft = null;
      activeSheetKind = null;
      $("#sheet-host").innerHTML = "";
    } else {
      updateRecoveryLiveIr(state);
    }
  }
  if (local && !cloudMode && page === "map" && state.car.needs_recovery && state.car.recovery) {
    const recId = state.car.recovery.id || 0;
    if (recId && recId !== dismissedRecoveryId && activeSheetKind !== "recover") {
      openRecoverySheet(state);
    }
  }
}

setInterval(() => { if (!cloudMode && !document.hidden && page === "setup" && !TrackEditor.isOpen()) loadSetup(); }, 1200);

function applySnapshot(d) {
  const parts = cloudMode ? { car: false, stations: false } : (d.sim_parts || { car: d.sim, stations: d.sim });
  const first = !lastSnap;
  const cloudKey = d.cloud ? `${d.cloud.configured}:${d.cloud.connected}:${d.cloud.bridge}:${d.cloud.error}` : "";
  const prevCloudKey = lastSnap && lastSnap.cloud
    ? `${lastSnap.cloud.configured}:${lastSnap.cloud.connected}:${lastSnap.cloud.bridge}:${lastSnap.cloud.error}` : "";
  const was = [factory && factory.id, factory && factory.name, running, local, cloudKey].join("|");

  if (cloudMode) {
    factory = d.factory && d.factory.name ? d.factory : { id: "cloud", name: "Live Cloud View" };
    running = d.running === true;
    local = false;
  } else {
    factory = d.setup ? d.factory : { id: "", name: "" };
    running = d.running !== false;
    local = d.local !== false;
  }

  const nextLayout = d.layout || DEFAULT_LAYOUT;
  const sig = JSON.stringify(nextLayout);
  if (!layout || d.layout_version !== layoutVersion || sig !== layoutSig || parts.car !== simCar || parts.stations !== simStations) {
    layout = nextLayout;
    layoutVersion = d.layout_version;
    layoutSig = sig;
    simCar = parts.car;
    simStations = parts.stations;
    nodes = {};
    obstacles.clear();
    stationDomKey = "";
    buildMap();
    placeMap();
    if (typeof TrackEditor !== "undefined" && TrackEditor.refresh) TrackEditor.refresh();
  }

  setMode(d);
  lastSnap = d;
  if (d.state) lastTs = d.state.ts;
  if (window.EvalSuite) window.EvalSuite.onSnapshot(d);
  const nowKey = [factory && factory.id, factory && factory.name, running, local, cloudKey].join("|");
  if (first || was !== nowKey) route();
  else {
    if (cloudKey !== prevCloudKey) showIdle();
    render(d);
  }
  renderRoo(d);
  finishBoot();
}

let pollTimer = 0;
async function poll() {
  if (cloudMode) return;
  clearTimeout(pollTimer);
  if (document.hidden) { pollTimer = setTimeout(poll, 800); return; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch("/api/snapshot", { cache: "no-store", signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    applySnapshot(d);
  } catch (e) {
    rooLogo.set("thinking");
    rooPet.set("thinking", "Reconnecting…");
    finishBoot();
  } finally {
    clearTimeout(timer);
  }
  pollTimer = setTimeout(poll, 500);
}

let mqttClient = null;
let cloudRaf = 0;

function scheduleCloudRender() {
  if (cloudRaf) return;
  cloudRaf = requestAnimationFrame(() => {
    cloudRaf = 0;
    const bridgeOnline = cloudState.bridgeState !== null ? cloudState.bridgeState : cloudState.livePulseSeen;
    const edgeActive = Boolean(cloudState.mqttConnected && bridgeOnline && cloudState.running);
    applySnapshot({
      state: edgeActive ? cloudState.state : null,
      decision: edgeActive ? cloudState.decision : null,
      layout: cloudState.layout || DEFAULT_LAYOUT,
      layout_version: cloudState.layoutVersion,
      sim: false,
      sim_parts: { car: false, stations: false },
      mode: cloudState.mode || { id: "real", name: "Real factory" },
      setup: false,
      running: edgeActive,
      factory: cloudState.factory,
      local: false,
      cloud: {
        configured: cloudState.configured,
        connected: cloudState.mqttConnected,
        bridge: bridgeOnline,
        edge_running: cloudState.running,
        error: cloudState.error,
      },
    });
  });
}

let supabaseClient = null;
let lastSupabaseRow = null;
let lastSupabaseUpdatedAt = "";
let lastSupabaseFreshLocalMs = 0;
let supabaseRealtimeSubbed = false;

function applySupabaseRow(row) {
  if (!row || typeof row !== "object") return;
  lastSupabaseRow = row;
  const nowMs = Date.now();
  const updatedStr = row.updated_at ? String(row.updated_at) : "";
  if (updatedStr && updatedStr !== lastSupabaseUpdatedAt) {
    if (lastSupabaseUpdatedAt) lastSupabaseFreshLocalMs = nowMs;
    lastSupabaseUpdatedAt = updatedStr;
  }
  const ageMs = updatedStr ? nowMs - Date.parse(updatedStr) : Infinity;
  const freshByClock = Number.isFinite(ageMs) && ageMs > -60000 && ageMs < 15000;
  const freshByChange = lastSupabaseFreshLocalMs > 0 && (nowMs - lastSupabaseFreshLocalMs) < 12000;
  cloudState.bridgeState = Boolean(row.bridge_online && (freshByChange || freshByClock));
  if (row.layout && Array.isArray(row.layout.nodes) && Array.isArray(row.layout.edges)) {
    cloudState.layout = row.layout;
    cloudState.layoutVersion = Number.isFinite(row.layout_version) ? row.layout_version : (cloudState.layoutVersion + 1);
  }
  cloudState.running = Boolean(row.running && cloudState.bridgeState);
  cloudState.factory = row.factory || null;
  if (row.mode) cloudState.mode = row.mode;
  if (cloudState.running) {
    cloudState.state = row.state || null;
    cloudState.decision = row.decision || null;
  } else {
    cloudState.state = null;
    cloudState.decision = null;
  }
  scheduleCloudRender();
}

async function fetchSupabaseInitial(sb) {
  try {
    const { data, error } = await sb
      .from("carkaroo_live")
      .select("*")
      .eq("id", "default")
      .maybeSingle();
    if (!error) {
      cloudState.mqttConnected = true;
      cloudState.error = "";
      if (data) applySupabaseRow(data);
      else scheduleCloudRender();
      return true;
    }
    if (!cloudState.mqttConnected) {
      cloudState.error = error.message || "Could not reach live cloud stream.";
      scheduleCloudRender();
    }
  } catch (e) {
    if (!cloudState.mqttConnected) {
      cloudState.error = "Could not reach live cloud stream.";
      scheduleCloudRender();
    }
  }
  return false;
}

function startSupabaseViewer(cfg) {
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    cloudState.configured = true;
    cloudState.error = "Supabase Realtime client failed to load.";
    scheduleCloudRender();
    return;
  }
  cloudState.configured = true;
  scheduleCloudRender();

  supabaseClient = window.supabase.createClient(cfg.supabase_url, cfg.supabase_key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  fetchSupabaseInitial(supabaseClient);

  supabaseClient
    .channel("carkaroo-live-feed")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "carkaroo_live", filter: "id=eq.default" },
      (payload) => {
        if (payload && payload.new) {
          cloudState.mqttConnected = true;
          cloudState.error = "";
          applySupabaseRow(payload.new);
        }
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        supabaseRealtimeSubbed = true;
        cloudState.mqttConnected = true;
        cloudState.error = "";
        fetchSupabaseInitial(supabaseClient);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        supabaseRealtimeSubbed = false;
        // Fall back seamlessly to HTTPS polling instead of blocking the viewer
        fetchSupabaseInitial(supabaseClient);
      }
      scheduleCloudRender();
    });

  // Watch heartbeat freshness & poll over HTTPS if WebSockets are blocked on this network
  setInterval(() => {
    if (!supabaseRealtimeSubbed && supabaseClient) {
      fetchSupabaseInitial(supabaseClient);
    } else if (lastSupabaseRow) {
      applySupabaseRow(lastSupabaseRow);
    }
  }, 2500);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && supabaseClient) fetchSupabaseInitial(supabaseClient);
  });
}

function startCloudViewer(cfg) {
  cloudMode = true;
  local = false;
  document.body.classList.add("cloud-viewer");
  // Always open on the Overview landing page first whenever the Vercel edition loads
  if (location.hash && location.hash !== "#overview" && !location.hash.startsWith("#lp-")) {
    history.replaceState(null, "", location.pathname + location.search);
  }

  if (cfg && cfg.configured && cfg.provider === "supabase" && cfg.supabase_url && cfg.supabase_key) {
    startSupabaseViewer(cfg);
    return;
  }

  if (!cfg || !cfg.configured || !cfg.host || !cfg.username || !cfg.password) {
    cloudState.configured = false;
    scheduleCloudRender();
    return;
  }
  if (!window.mqtt || typeof window.mqtt.connect !== "function") {
    cloudState.configured = true;
    cloudState.error = "MQTT browser client failed to load.";
    scheduleCloudRender();
    return;
  }

  cloudState.configured = true;
  scheduleCloudRender();

  const wsPort = Number(cfg.ws_port) || 8884;
  const wsUrl = `wss://${cfg.host}:${wsPort}/mqtt`;
  const clientId = `carkaroo-viewer-${Math.random().toString(16).slice(2, 10)}`;

  mqttClient = window.mqtt.connect(wsUrl, {
    clientId,
    username: cfg.username,
    password: cfg.password,
    protocolVersion: 4,
    clean: true,
    keepalive: 30,
    reconnectPeriod: 2500,
    connectTimeout: 10000,
  });

  mqttClient.on("connect", () => {
    cloudState.mqttConnected = true;
    cloudState.error = "";
    mqttClient.subscribe(
      ["factory/ai/layout", "factory/ai/state", "factory/ai/decision", "factory/ai/bridge"],
      { qos: 1 },
      (err) => {
        if (err) cloudState.error = "Broker ACL refused subscription.";
        scheduleCloudRender();
      }
    );
    scheduleCloudRender();
  });

  mqttClient.on("reconnect", () => {
    cloudState.mqttConnected = false;
    scheduleCloudRender();
  });
  mqttClient.on("close", () => {
    cloudState.mqttConnected = false;
    scheduleCloudRender();
  });
  mqttClient.on("offline", () => {
    cloudState.mqttConnected = false;
    scheduleCloudRender();
  });
  mqttClient.on("error", (err) => {
    cloudState.error = err && err.message ? String(err.message) : "Could not connect to HiveMQ Cloud.";
    scheduleCloudRender();
  });

  mqttClient.on("message", (topic, payload, packet) => {
    let raw = "";
    try {
      raw = typeof payload === "string" ? payload : new TextDecoder("utf-8").decode(payload);
    } catch (e) { return; }
    const clean = raw.replace(/\0/g, "").trim();

    if (topic === "factory/ai/bridge") {
      cloudState.bridgeState = clean === "1" || clean.toLowerCase() === "true";
      if (!cloudState.bridgeState) cloudState.livePulseSeen = false;
      scheduleCloudRender();
      return;
    }

    let msg;
    try { msg = JSON.parse(clean); } catch (e) { return; }
    if (!msg || typeof msg !== "object") return;

    const isLive = Boolean(packet && !packet.retain);
    if (isLive) cloudState.livePulseSeen = true;

    if (topic === "factory/ai/layout") {
      if (msg.layout && Array.isArray(msg.layout.nodes) && Array.isArray(msg.layout.edges)) {
        cloudState.layout = msg.layout;
        cloudState.layoutVersion = Number.isFinite(msg.layout_version) ? msg.layout_version : (cloudState.layoutVersion + 1);
      }
      cloudState.running = Boolean(msg.running);
      if (!cloudState.running) {
        cloudState.state = null;
        cloudState.decision = null;
      }
      cloudState.factory = msg.factory || null;
      if (msg.mode) cloudState.mode = msg.mode;
      if (isLive && msg.running) cloudState.bridgeState = true;
    } else if (topic === "factory/ai/state") {
      cloudState.state = msg;
      if (isLive) cloudState.bridgeState = true;
    } else if (topic === "factory/ai/decision") {
      cloudState.decision = msg;
    }
    scheduleCloudRender();
  });
}

async function boot() {
  const forceCloud = new URLSearchParams(location.search).get("cloud") === "1";
  const hn = location.hostname.toLowerCase();
  const isLocalHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hn)
    || hn.endsWith(".localhost")
    || hn.endsWith(".local")
    || hn.endsWith(".lan")
    || /^\d+\.\d+\.\d+\.\d+$/.test(hn);

  let cfg = null;
  if (forceCloud || !isLocalHost) {
    try {
      const r = await fetch("/api/cloud-config", { cache: "no-store" });
      if (r.ok) cfg = await r.json();
    } catch (e) {}
  }

  if (forceCloud || (cfg && cfg.cloud_only)) {
    startCloudViewer(cfg);
    return;
  }
  if (!isLocalHost && !cfg) {
    try {
      const snap = await fetch("/api/snapshot", { cache: "no-store" });
      if (!snap.ok) {
        startCloudViewer(null);
        return;
      }
    } catch (e) {
      startCloudViewer(null);
      return;
    }
  }

  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
  poll();
}
boot();
