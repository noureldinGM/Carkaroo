// Carkaroo Simulator: Night-Race Zero-Scroll Cockpit + Auto Connect (Pure Typography, Zero Icons Beside Buttons).
"use strict";

requestAnimationFrame(() => {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap";
  document.head.appendChild(link);
});

const $ = (s) => document.querySelector(s);
const SVGNS = "http://www.w3.org/2000/svg";
let st = null;
let shape = "";
let devDomKey = "";
let floor = {};
let bootDone = false;
let devPage = 0;
let activeSheetDev = null;
let autoChoosing = false;

Roo.logo($("#logo"));

function setHtml(el, html) {
  if (el && el._lastHtml !== html) {
    el.innerHTML = html;
    el._lastHtml = html;
  }
}

function esc(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function sv(tag, attrs = {}, parent = null) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

// ---------- Light / Dark Theme (Pure Typographic Button) ----------
function darkNow() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function themeLabel() {
  const dark = darkNow();
  $("#theme").textContent = dark ? "Light" : "Dark";
}
$("#theme").addEventListener("click", () => {
  const next = darkNow() ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("carkaroo-theme", next); } catch (e) {}
  themeLabel();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeLabel);
themeLabel();

// ---------- Desktop Side Tabs & Mobile 3-Tab Dock (.mob-ink) ----------
let curTab = "play";
let mobView = "floor";

function syncMobInk() {
  const nav = document.querySelector(".mobile-nav");
  const ink = nav && nav.querySelector(".mob-ink");
  const active = nav && nav.querySelector(`button[data-mob-tab="${mobView}"]`);
  if (!ink || !active || active.offsetWidth === 0) return;
  ink.style.width = `${active.offsetWidth}px`;
  ink.style.transform = `translateX(${active.offsetLeft}px)`;
  ink.style.opacity = "1";
}

function setSimTab(tab) {
  curTab = tab;
  document.querySelectorAll("[data-sim-tab]").forEach((b) =>
    b.setAttribute("aria-selected", String(b.dataset.simTab === tab)));
  document.querySelectorAll("[data-sim-pane]").forEach((p) => { p.hidden = p.dataset.simPane !== tab; });
  $("#dev-pager").hidden = tab !== "devices" || !st || Math.ceil((st.devices || []).length / 4) <= 1;
}

function setMobView(view) {
  mobView = view;
  $("#sim-stage").dataset.mobView = view;
  document.querySelectorAll("[data-mob-tab]").forEach((b) => {
    if (b.dataset.mobTab === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  if (view === "play" || view === "devices") setSimTab(view);
  requestAnimationFrame(syncMobInk);
}

document.querySelectorAll("[data-sim-tab]").forEach((b) =>
  b.addEventListener("click", () => setSimTab(b.dataset.simTab)));
document.querySelectorAll("[data-mob-tab]").forEach((b) =>
  b.addEventListener("click", () => setMobView(b.dataset.mobTab)));
window.addEventListener("resize", () => requestAnimationFrame(syncMobInk));
requestAnimationFrame(syncMobInk);

// ---------- Modal Sheet Helper ----------
function closeSheet() {
  activeSheetDev = null;
  $("#sheet-host").innerHTML = "";
}
function openSheet(titleHtml, bodyHtml, onMount) {
  const host = $("#sheet-host");
  host.innerHTML = `
    <div class="sheet-backdrop" id="sh-bg">
      <div class="sheet-box" role="dialog" aria-modal="true">
        <div class="sheet-head">
          <h3>${titleHtml}</h3>
          <button type="button" class="ghost small" id="sh-close">Close</button>
        </div>
        <div id="sh-body">${bodyHtml}</div>
      </div>
    </div>`;
  $("#sh-close").addEventListener("click", closeSheet);
  $("#sh-bg").addEventListener("click", (ev) => { if (ev.target.id === "sh-bg") closeSheet(); });
  if (onMount) onMount($("#sh-body"));
}
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeSheet(); });

// ---------- Single-Trigger Video & Spotlight Tour (Zero Duplicate Buttons!) ----------
$("#video-btn").addEventListener("click", () => {
  if (window.ConnectVideo) window.ConnectVideo.open("sim");
});

const LiveTour = (() => {
  const STEPS = [
    {
      sel: "#auto-connect",
      mob: "floor",
      title: "1. Instant Auto Connect",
      desc: "Pair all simulated hardware with Carkaroo (:8050) in one click, or practice manual key pairing.",
      bullets: [
        "Press <b>Auto Connect</b> to load the active factory and local MQTT keys.",
        "Or select <b>Paste Keys</b> to paste the block from <b>Setup -> 3. Connect</b>.",
      ],
    },
    {
      sel: "#floor-card",
      mob: "floor",
      title: "2. Interactive Track Floor",
      desc: "Watch Roo execute junction turn lists (STRAIGHT, LEFT, RIGHT, STOP) over MQTT.",
      bullets: [
        "<b>Click any black track segment</b> to place a 60-second roadblock.",
        "Roo halts briefly on a blocked segment and receives an AI detour route.",
      ],
    },
    {
      sel: "#sim-controls-card",
      simTab: "play",
      mob: "play",
      title: "3. Test Floor Conditions",
      desc: "Simulate low battery or low station bins and watch Carkaroo (:8050) react live.",
      bullets: [
        "<b>Drain to 15%</b>: Triggers the safety rule to send Roo to HOME dock.",
        "<b>Set Stock</b>: Simulates an HX711 load cell dropping below safety stock.",
      ],
    },
    {
      sel: "#sim-controls-card",
      simTab: "devices",
      mob: "devices",
      title: "4. Simulated Device Cards",
      desc: "Each virtual board authenticates with its own MQTT secret key.",
      bullets: [
        "Select any card to inspect live telemetry or press <b>Disconnect</b> to simulate unplugging it.",
      ],
    },
  ];
  let idx = -1;
  const layer = () => $("#tour-layer"), spot = () => $("#tour-spot"), card = () => $("#tour-card");

  function place() {
    if (idx < 0) return;
    const step = STEPS[idx];
    const el = document.querySelector(step.sel);
    const pad = 6, vw = innerWidth, vh = innerHeight;
    const r = el && el.getBoundingClientRect().width > 0
      ? el.getBoundingClientRect()
      : { left: vw / 2 - 40, top: vh / 2 - 20, width: 80, height: 40 };
    const sx = Math.max(6, r.left - pad), sy = Math.max(6, r.top - pad);
    const sw = Math.min(vw - sx - 6, r.width + pad * 2), sh = Math.min(vh - sy - 6, r.height + pad * 2);
    Object.assign(spot().style, { left: `${sx}px`, top: `${sy}px`, width: `${sw}px`, height: `${sh}px` });

    const c = card();
    const cw = c.offsetWidth || Math.min(365, vw - 20), ch = c.offsetHeight || 200;
    let cx = sx;
    if (cx + cw > vw - 10) cx = vw - cw - 10;
    if (cx < 10) cx = 10;
    let cy = sy + sh + 12;
    if (cy + ch > vh - 12) cy = sy - ch - 12;
    if (cy < 10) cy = Math.max(10, vh - ch - 14);
    Object.assign(c.style, { left: `${cx}px`, top: `${cy}px` });
  }

  function show(i) {
    closeSheet();
    idx = i;
    const step = STEPS[idx];
    if (innerWidth <= 768 && step.mob) setMobView(step.mob);
    else if (step.simTab) setSimTab(step.simTab);
    layer().hidden = false;
    layer().classList.add("active");
    $("#tour-step").textContent = `Step ${idx + 1} / ${STEPS.length}`;
    $("#tour-dots").innerHTML = STEPS.map((_, k) => `<i class="${k === idx ? "on" : ""}"></i>`).join("");
    $("#tour-title").textContent = step.title;
    $("#tour-desc").textContent = step.desc;
    $("#tour-bullets").innerHTML = (step.bullets || []).map((b) => `<li>${b}</li>`).join("");
    $("#tour-prev").hidden = idx === 0;
    $("#tour-next").textContent = idx === STEPS.length - 1 ? "Finish" : "Next";
    requestAnimationFrame(() => requestAnimationFrame(place));
  }

  function close() {
    idx = -1;
    layer().hidden = true;
    layer().classList.remove("active");
    try { localStorage.setItem("carkaroo-sim-tour-v4", "1"); } catch (e) {}
  }

  $("#guide-btn").addEventListener("click", () => { if (idx >= 0) close(); else show(0); });
  $("#tour-skip").addEventListener("click", close);
  $("#tour-prev").addEventListener("click", () => { if (idx > 0) show(idx - 1); });
  $("#tour-next").addEventListener("click", () => {
    if (idx < STEPS.length - 1) show(idx + 1); else close();
  });
  document.addEventListener("keydown", (ev) => {
    if (idx < 0) return;
    if (ev.key === "Escape") close();
    else if (ev.key === "ArrowRight" || ev.key === "Enter") { ev.preventDefault(); $("#tour-next").click(); }
    else if (ev.key === "ArrowLeft" && idx > 0) show(idx - 1);
  });
  window.addEventListener("resize", place);

  return {
    maybeAutoStart() {
      let done = false;
      try { done = localStorage.getItem("carkaroo-sim-tour-v4") === "1"; } catch (e) {}
      if (!done && idx < 0) setTimeout(() => { if (idx < 0) show(0); }, 480);
    },
  };
})();

// ---------- Roo Pet ----------
const pet = Roo.pet($("#roo-pet"), {
  secret: ".top .finish",
  cargo: () => {
    const mats = st && st.layout ? Object.keys(st.layout.materials) : ["A", "B", "C"];
    const m = mats[Math.floor(Math.random() * mats.length)];
    return { letter: m, name: st && st.layout ? st.layout.materials[m].name : m };
  },
});
pet.show();
let curiousUntil = 0;
function petLine() {
  if (!st || !st.factory) return ["happy", "Press Auto Connect above to begin."];
  const n = st.devices.length, on = st.devices.filter((d) => d.state === "on").length;
  const car = st.devices.find((d) => d.kind === "car");
  if (!on) return ["happy", "Press Auto Connect or Paste Keys."];
  if (car && car.state !== "on") return ["asleep", "Car unplugged. Reconnect via Devices."];
  if (car && (car.obstacles || []).length) return ["shocked", "Roadblock active. Watch reroute on :8050."];
  if (car && car.battery < 20) return ["sleepy", `Battery ${car.battery}% — heading to dock.`];
  if (Date.now() < curiousUntil) return ["curious", "Watch Control Room (:8050) respond."];
  if (on < n) return ["happy", `${on} of ${n} devices online.`];
  if (car && car.mode !== "IDLE") return ["driving", "Driving live on :8050."];
  return ["happy", "All online. Click any track line to test detours."];
}

let toastTimer = 0;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

async function post(url, body = {}) {
  let r;
  try {
    r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) { toast("Cannot reach simulator server."); return null; }
  let data = {};
  try { data = await r.json(); } catch (e) {}
  if (!r.ok) { toast(data.error || "Action refused."); return null; }
  if (data.devices) { st = { ...st, ...data }; render(); }
  return data;
}

// ---------- Paste Keys Sheet ----------
function openPasteSheet() {
  const hostVal = st ? st.host : "localhost";
  const portVal = st ? st.port : 1883;
  openSheet(
    "Paste Device Keys",
    `<p class="quiet" style="margin:0;font-size:13px">In Carkaroo (<b>:8050</b>), open <b>Setup -> 3. Connect -> Copy All Keys</b>, then paste below:</p>
     <div class="broker-row">
       <label>MQTT Server <input id="sh-host" value="${esc(hostVal)}" maxlength="100"></label>
       <label>Port <input id="sh-port" type="number" value="${esc(portVal)}" min="1" max="65535"></label>
     </div>
     <textarea id="sh-paste" class="paste-area" rows="4" placeholder="broker: localhost&#10;port: 1883&#10;AGV-1: ..."></textarea>
     <div class="row" style="justify-content:flex-end">
       <button type="button" class="ghost small" id="sh-cancel">Cancel</button>
       <button type="button" class="go" id="sh-conn-all">Connect All</button>
     </div>`,
    (box) => {
      box.querySelector("#sh-cancel").addEventListener("click", closeSheet);
      box.querySelector("#sh-conn-all").addEventListener("click", async () => {
        const text = box.querySelector("#sh-paste").value;
        const d = await post("/api/connect-all", { text });
        if (!d) return;
        const on = d.devices.filter((x) => x.state === "on").length;
        closeSheet();
        toast(on === d.devices.length ? `All ${on} devices connected.` : `${on} of ${d.devices.length} connected.`);
      });
    }
  );
}

// ---------- Individual Device Sheet ----------
function openDeviceSheet(devId) {
  if (!st) return;
  const d = st.devices.find((x) => x.id === devId);
  if (!d) return;
  activeSheetDev = devId;
  const liveTxt = d.state !== "on"
    ? "Offline"
    : d.kind === "car"
      ? `Node: ${d.node} · Heading: ${d.heading} · Mode: ${d.mode} · Battery: ${d.battery}%`
      : `Stock: ${Object.entries(d.stock || {}).map(([m, v]) => `${m}: ${v}`).join(" · ") || "—"}`;
  openSheet(
    `<span>${esc(d.kind === "car" ? `Car ${d.id}` : `${d.id} · ${d.name}`)}</span>`,
    `<div class="ctl-row">
       <b>Status: ${d.state === "on" ? '<span style="color:var(--good)">Connected</span>' : '<span style="color:var(--muted)">Offline</span>'}</b>
       <span style="font:500 12.5px var(--mono);color:var(--ink-2)" id="sh-dev-live">${esc(liveTxt)}</span>
       ${d.error ? `<span style="color:var(--crit);font-size:12.5px">${esc(d.error)}</span>` : ""}
     </div>
     ${d.state === "on" ? `
       <p class="quiet" style="margin:0;font-size:12.5px">Disconnect simulates unplugging this board on the factory floor (triggers MQTT Last-Will for AGV-1).</p>
       <div class="row" style="justify-content:flex-end">
         <button type="button" class="btn-danger" id="sh-disc">Disconnect ${esc(d.id)}</button>
       </div>
     ` : `
       <label style="display:grid;gap:6px;font-size:12.5px;font-weight:600">Secret Key for ${esc(d.id)}
         <input type="password" id="sh-key" autocomplete="off" placeholder="Paste key from Setup -> 3. Connect">
       </label>
       <div class="row" style="justify-content:flex-end">
         <button type="button" class="go" id="sh-conn">Connect ${esc(d.id)}</button>
       </div>
     `}`,
    (box) => {
      const disc = box.querySelector("#sh-disc");
      if (disc) {
        disc.addEventListener("click", async () => {
          if (await post("/api/disconnect", { device: d.id })) { closeSheet(); toast(`${d.id} disconnected.`); }
        });
      }
      const conn = box.querySelector("#sh-conn");
      if (conn) {
        conn.addEventListener("click", async () => {
          const key = box.querySelector("#sh-key").value;
          conn.disabled = true; conn.textContent = "Connecting…";
          const r = await post("/api/connect", { device: d.id, key, host: st.host || "localhost", port: Number(st.port || 1883) });
          conn.disabled = false;
          if (r) {
            const now = r.devices.find((x) => x.id === d.id);
            if (now && now.state === "on") { closeSheet(); toast(`${d.id} connected.`); }
            else openDeviceSheet(d.id);
          }
        });
      }
    }
  );
}

// ---------- Compact 2x2 Device Cards (Staggered Entrance + Smooth In-Place Telemetry) ----------
function renderDevices() {
  const box = $("#devices");
  const pager = $("#dev-pager");
  if (!st || !st.factory) {
    devDomKey = "";
    setHtml(box, `<div class="tile"><b>No Factory Selected</b><span class="quiet">Press Auto Connect above.</span></div>`);
    pager.hidden = true;
    return;
  }
  const all = st.devices || [];
  const pages = Math.max(1, Math.ceil(all.length / 4));
  if (devPage >= pages) devPage = pages - 1;
  const slice = all.slice(devPage * 4, devPage * 4 + 4);
  const key = `${st.factory.id}:${devPage}:${slice.map((d) => d.id).join(",")}`;

  if (key !== devDomKey) {
    devDomKey = key;
    box.innerHTML = slice.map((d) => `
      <button type="button" class="tile dev-tile ${esc(d.state)}" data-dev-tile="${esc(d.id)}">
        <div class="dt-head">
          <b>${esc(d.kind === "car" ? "AGV Car" : d.name)}</b>
          <span class="dt-id">${esc(d.id)}</span>
        </div>
        <div class="dt-live" data-dt-live></div>
        <div class="dt-foot">
          <span class="dt-state" data-dt-state></span>
          <strong data-dt-act></strong>
        </div>
      </button>`).join("");
  }

  for (const d of slice) {
    const card = box.querySelector(`[data-dev-tile="${CSS.escape(d.id)}"]`);
    if (!card) continue;
    card.className = `tile dev-tile ${d.state}`;
    const live = d.state !== "on"
      ? (d.error ? d.error : "Select to enter key")
      : d.kind === "car"
        ? `${d.node} · ${d.mode.toLowerCase()} · ${d.battery}%`
        : Object.entries(d.stock || {}).map(([m, v]) => `${m}:${v}`).join(" · ");
    card.querySelector("[data-dt-live]").textContent = live;
    card.querySelector("[data-dt-state]").textContent = d.state === "on" ? "Online" : d.error ? "Auth Error" : "Offline";
    card.querySelector("[data-dt-act]").textContent = d.state === "on" ? "Manage" : "Connect";
  }

  if (pages > 1 && curTab === "devices") {
    pager.hidden = false;
    setHtml(pager, `<button type="button" data-dp="-1"${devPage <= 0 ? " disabled" : ""}>Prev</button><span>${devPage + 1}/${pages}</span><button type="button" data-dp="1"${devPage >= pages - 1 ? " disabled" : ""}>Next</button>`);
  } else {
    pager.hidden = true;
  }
}

function render() {
  if (!st) return;
  const s = st;
  $("#note").hidden = !!s.local;
  $("#auto-connect").disabled = !s.local;
  $("#open-paste").disabled = !s.local;
  $("#factory").disabled = !s.local;
  $("#sim-factory").textContent = s.factory ? s.factory.name : "";

  if (s.local && !s.factory && s.factories.length && !autoChoosing) {
    autoChoosing = true;
    post("/api/choose", { factory: s.factories[0].id }).finally(() => { autoChoosing = false; });
  }

  const want = JSON.stringify([s.factory && s.factory.id, s.factories.map((f) => f.id), s.devices.map((d) => d.id), s.layout]);
  if (want !== shape) { shape = want; devPage = 0; devDomKey = ""; build(); }

  renderDevices();
  drawCar();

  if (activeSheetDev) {
    const liveEl = $("#sh-dev-live");
    const d = s.devices.find((x) => x.id === activeSheetDev);
    if (liveEl && d && d.state === "on") {
      liveEl.textContent = d.kind === "car"
        ? `Node: ${d.node} · Heading: ${d.heading} · Mode: ${d.mode} · Battery: ${d.battery}%`
        : `Stock: ${Object.entries(d.stock || {}).map(([m, v]) => `${m}: ${v}`).join(" · ") || "—"}`;
    }
  }

  const n = s.devices.length, on = s.devices.filter((d) => d.state === "on").length;
  const sum = $("#conn-sum");
  sum.textContent = !s.factory ? "No Factory" : `${on}/${n} Online`;
  sum.classList.toggle("ok", !!n && on === n);
  $("#dev-cnt").textContent = n ? `(${on}/${n})` : "";

  const all = !!n && on === n;
  $("#auto-connect").textContent = all ? "All Connected" : "Auto Connect";

  const [mood, line] = petLine();
  pet.set(mood, line);
}

function build() {
  const s = st;
  const placeholder = !s.factory && s.factories.length ? `<option value="" selected disabled>Choose factory…</option>` : "";
  $("#factory").innerHTML = s.factories.length
    ? placeholder + s.factories.map((f) => `<option value="${esc(f.id)}"${s.factory && s.factory.id === f.id ? " selected" : ""}>${esc(f.name)}</option>`).join("")
    : `<option value="">Open Carkaroo (:8050) first</option>`;
  buildPlay();
  buildFloor();
}

function buildPlay() {
  const s = st;
  if (!s.factory) {
    setHtml($("#play"), `<div class="ctl-row"><b>No Factory Active</b><span class="quiet">Press Auto Connect above to unlock test controls.</span></div>`);
    return;
  }
  const L = s.layout;
  const stOpts = Object.entries(L.stations).map(([id, x]) => `<option value="${esc(id)}">${esc(id)} · ${esc(x.name)}</option>`).join("");
  $("#play").innerHTML = `
    <div class="ctl-row">
      <b>Car Battery Level</b>
      <div class="row">
        <button class="ghost small" type="button" data-bat="15">Drain to 15% (Force Dock)</button>
        <button class="ghost small" type="button" data-bat="100">Charge to 100%</button>
      </div>
    </div>
    <div class="ctl-row">
      <b>Track Obstacles</b>
      <div class="row">
        <button class="ghost small" type="button" id="clear">Clear All Roadblocks</button>
      </div>
    </div>
    <div class="ctl-row">
      <b>Station Load-Cell Stock</b>
      <div class="row">
        <select id="sk-st" aria-label="Station">${stOpts}</select>
        <select id="sk-m" aria-label="Material"></select>
        <input id="sk-v" type="number" min="0" value="2" aria-label="Units">
        <button class="go small" type="button" id="sk-go">Set Stock</button>
      </div>
    </div>`;
  const fill = () => {
    const stObj = L.stations[$("#sk-st").value];
    if (!stObj) return;
    $("#sk-m").innerHTML = stObj.materials
      .map((m) => `<option value="${esc(m)}">${esc(m)} · ${esc(L.materials[m].name)}</option>`).join("");
  };
  $("#sk-st").addEventListener("change", fill);
  fill();
}

function buildFloor() {
  const svg = $("#floor");
  svg.innerHTML = "";
  floor = {};
  if (!st || !st.factory || !st.layout || !Array.isArray(st.layout.nodes) || !st.layout.nodes.length) return;
  const L = st.layout, pos = {};
  const lengths = (L.edges || []).map(([a, b]) => {
    const A = L.nodes.find((n) => n.id === a), B = L.nodes.find((n) => n.id === b);
    return A && B ? Math.abs(A.x - B.x) + Math.abs(A.y - B.y) : 80;
  }).sort((p, q) => p - q);
  const med = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 80;
  const K = Math.min(4, Math.max(0.5, 80 / Math.max(1, med)));
  for (const n of L.nodes) pos[n.id] = { ...n, x: n.x * K, y: n.y * K };
  const xs = Object.values(pos).map((n) => n.x), ys = Object.values(pos).map((n) => n.y);
  const pad = 54;
  svg.setAttribute("viewBox", `${Math.min(...xs) - pad} ${Math.min(...ys) - pad} ${Math.max(...xs) - Math.min(...xs) + 2 * pad} ${Math.max(...ys) - Math.min(...ys) + 2 * pad}`);
  floor.marks = sv("g", {}, svg);
  for (const [a, b] of L.edges) {
    const A = pos[a], B = pos[b];
    if (!A || !B) continue;
    const g = sv("g", {}, svg);
    const hit = sv("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "hit" }, g);
    sv("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "track" }, g);
    hit.addEventListener("click", () => obstacle(a, b));
    sv("title", {}, hit).textContent = `Block ${a}–${b} for 60 s`;
  }
  for (const raw of L.nodes) {
    const n = pos[raw.id];
    sv("circle", { cx: n.x, cy: n.y, r: n.type === "junction" ? 5 : 8, class: "node" }, svg);
    if (n.type !== "junction") {
      let lx = n.x, ly = n.y - 14, anchor = "middle";
      if (n.out === "S") { ly = n.y + 24; }
      else if (n.out === "W") { lx = n.x - 14; ly = n.y + 5; anchor = "end"; }
      else if (n.out === "E") { lx = n.x + 14; ly = n.y + 5; anchor = "start"; }
      sv("text", { x: lx, y: ly, "text-anchor": anchor, class: "label" }, svg).textContent = n.id;
    }
  }
  floor.pos = pos;
  floor.car = sv("g", { class: "roo-top" }, svg);
  floor.body = sv("g", {}, floor.car);
  for (const y of [-19, 12]) sv("rect", { x: -13, y, width: 15, height: 7, rx: 2, class: "rt-tire" }, floor.body);
  sv("rect", { x: -17, y: -12, width: 34, height: 24, rx: 5, class: "rt-body" }, floor.body);
  sv("rect", { x: -17, y: -2, width: 28, height: 4, class: "rt-stripe" }, floor.body);
  for (const y of [-13, 9]) sv("rect", { x: -11, y, width: 11, height: 4, rx: 1, class: "rt-motor" }, floor.body);
  for (const y of [-5, 5]) {
    sv("circle", { cx: 13, cy: y, r: 4, class: "rt-eye" }, floor.body);
    sv("circle", { cx: 14.5, cy: y, r: 1.7, class: "rt-pupil" }, floor.body);
  }
  sv("title", {}, floor.car).textContent = "Simulated AGV-1";
  floor.car.style.display = "none";
}

function drawCar() {
  if (!floor.car || !st || !st.factory) return;
  const car = st.devices.find((d) => d.kind === "car");
  const on = car && car.state === "on" && floor.pos[car.node];
  floor.car.style.display = on ? "" : "none";
  if (on) {
    const p = floor.pos[car.node];
    floor.car.style.transform = `translate(${p.x}px, ${p.y}px)`;
    floor.body.setAttribute("transform", `rotate(${{ N: -90, E: 0, S: 90, W: 180 }[car.heading] ?? 0})`);
    floor.car.classList.toggle("low", car.battery < 20);
  }
  floor.marks.innerHTML = "";
  for (const [a, b] of (car && car.obstacles) || []) {
    const A = floor.pos[a], B = floor.pos[b];
    if (A && B) sv("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "blocked" }, floor.marks);
  }
}

// ---------- Actions (Factory Auto-Switch on Change) ----------
$("#factory").addEventListener("change", async () => {
  const id = $("#factory").value;
  if (!id) return;
  if (await post("/api/choose", { factory: id })) toast("Factory switched.");
});

$("#auto-connect").addEventListener("click", async () => {
  const btn = $("#auto-connect");
  btn.disabled = true;
  btn.textContent = "Connecting…";
  const d = await post("/api/auto-connect", {});
  btn.disabled = false;
  if (!d) { render(); return; }
  const on = d.devices.filter((x) => x.state === "on").length;
  toast(on === d.devices.length ? `All ${on} devices auto-connected.` : `${on} of ${d.devices.length} connected.`);
});

$("#open-paste").addEventListener("click", openPasteSheet);

$("#devices").addEventListener("click", (ev) => {
  const tile = ev.target.closest("[data-dev-tile]");
  if (tile) openDeviceSheet(tile.dataset.devTile);
});

$("#dev-pager").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-dp]");
  if (!b || !st) return;
  devPage = Math.max(0, devPage + Number(b.dataset.dp));
  devDomKey = "";
  renderDevices();
});

$("#play").addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  curiousUntil = Date.now() + 3500;
  if (b.dataset.bat) {
    if (await post("/api/control", { cmd: "set_battery", value: Number(b.dataset.bat) })) toast(`Car battery set to ${b.dataset.bat}%.`);
  } else if (b.id === "clear") {
    if (await post("/api/control", { cmd: "clear_obstacles" })) toast("All roadblocks cleared.");
  } else if (b.id === "sk-go") {
    const v = Number($("#sk-v").value), s = $("#sk-st").value, m = $("#sk-m").value;
    if (await post("/api/control", { cmd: "set_stock", station: s, material: m, stock: v })) toast(`${s} stock set to ${v} x ${m}.`);
  }
});

async function obstacle(a, b) {
  if (await post("/api/control", { cmd: "obstacle", edge: [a, b], duration_s: 60 })) {
    toast(`Roadblock placed on ${a}–${b} for 60 s.`);
  }
}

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
  requestAnimationFrame(syncMobInk);
  LiveTour.maybeAutoStart();
}

let pollCtrl = null;
async function poll() {
  if (pollCtrl) pollCtrl.abort();
  pollCtrl = new AbortController();
  try {
    const r = await fetch("/api/state", { cache: "no-store", signal: pollCtrl.signal });
    st = await r.json();
    render();
    finishBoot();
  } catch (e) {
    if (e.name !== "AbortError") finishBoot();
  }
  setTimeout(poll, 750);
}
poll();
