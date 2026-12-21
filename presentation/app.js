/* ==========================================================================
   CARKAROO INTERACTIVE PRESENTATION ENGINE — FULLSCREEN NIGHT RACE EDITION
   - Zero emojis anywhere
   - Big Roo path transition with comic props & FIFO snail overtake
   - Interactive Slide 5 Live AI Decision Simulator
   - Interactive Slide 9 Enhanced Roo v2.0 Garage
   - Animated Fullscreen Chase Canvas FX on Slide 11
   ========================================================================== */

(() => {
  "use strict";

  const SLIDES = [
    { id: 0,  code: "00", short: "START",    title: "Start Grid",   t: 0.00 },
    { id: 1,  code: "01", short: "AGENDA",   title: "Agenda Path",  t: 0.085 },
    { id: 2,  code: "02", short: "ABSTRACT", title: "Abstract",     t: 0.175 },
    { id: 3,  code: "03", short: "INTRO",    title: "Introduction", t: 0.275 },
    { id: 4,  code: "04", short: "BUILD",    title: "Materials",    t: 0.38 },
    { id: 5,  code: "05", short: "METHODS",  title: "How It Works", t: 0.485 },
    { id: 6,  code: "06", short: "RESULTS",  title: "Results",      t: 0.59 },
    { id: 7,  code: "07", short: "ANALYSIS", title: "Analysis",     t: 0.695 },
    { id: 8,  code: "08", short: "CONCL.",   title: "Conclusions",  t: 0.795 },
    { id: 9,  code: "09", short: "ROO v2",   title: "Recommend.",   t: 0.885 },
    { id: 10, code: "10", short: "CREDITS",  title: "Credits",      t: 0.945 },
    { id: 11, code: "11", short: "THE END",  title: "The End",      t: 1.00 },
  ];

  // Zero-emoji funny gags + vector props on Roo
  const GAGS = {
    0:  { text: "Back to pole position! Let's race again!", prop: "flag" },
    1:  { text: "Buckle up! Checking the factory track map!", prop: null },
    2:  { text: "Hold my box — Lap 1 starts NOW!", prop: "box" },
    3:  { text: "Wait... who forgot to restock Station 2?!", prop: null },
    4:  { text: "1,130 EGP total? Pure budget king!", prop: "shades" },
    5:  { text: "Big brain mode: deciding in 23.76 ms!", prop: "bulb" },
    6:  { text: "Overtaking FIFO by 87.5%! Eat my dust!", prop: "turbo", snail: true },
    7:  { text: "14 / 15 trips... we don't talk about Trip #7.", prop: null },
    8:  { text: "Checkered flag in sight!", prop: "flag" },
    9:  { text: "Wait — you're upgrading me with a camera?!", prop: "bulb" },
    10: { text: "Shoutout to the humans who built me!", prop: "box" },
    11: { text: "TURBO ESCAPE! Catch me if you can!!", prop: "turbo" },
  };

  const HERO_LINES = [
    "Beep beep! Press Start to race!",
    "1,130 EGP of pure AI horsepower!",
    "I beat FIFO by 87.5% — not bragging!",
    "Hey! That tickles!",
    "23.76 ms reflexes. Blink and you miss it!",
    "Warning: I might run away at the end..."
  ];

  const HW_INFO = {
    bw20:   { badge: "AI THINKER BW20 · 450 EGP",  desc: "<strong>BW20-12F Brain:</strong> Wi-Fi controller + Realtek Ameba SDK + Web Pause." },
    ir:     { badge: "3x IR SENSORS · 75 EGP",     desc: "<strong>3x IR Line Sensors:</strong> Calibrated underside tracking on curves &amp; sharp turns." },
    motors: { badge: "4WD + 4 MOTORS · 440 EGP",   desc: "<strong>4WD Chassis &amp; 4 DC Motors:</strong> Differential drive with yellow motor hubs." },
    l298n:  { badge: "L298N DRIVER · 75 EGP",      desc: "<strong>L298N Motor Driver:</strong> Dual H-Bridge precision speed &amp; instant braking." },
    reg:    { badge: "LM2596S 5V REG · 45 EGP",    desc: "<strong>LM2596S Buck Converter:</strong> Clean 5V power regulation for BW20 stability." },
  };

  const THRESHOLDS = {
    "050": { acc: 90.9, rec: 90.4, prec: 89.3, note: "0.50 Default: balanced accuracy with low false alarms." },
    "029": { acc: 86.7, rec: 96.3, prec: 79.8, note: "0.29 High Recall: catches 96.3% of real shortages!" },
  };

  let currentSlide = 0;
  let isTransitioning = false;
  let fastMode = false;
  let wheelAngle = 0;
  let heroLineIdx = 0;

  const slideEls = [...document.querySelectorAll(".slide")];
  const hudPill = document.getElementById("hud-section-pill");
  const hudCounter = document.getElementById("hud-counter");
  const trackRail = document.getElementById("track-rail");
  const btnPrev = document.getElementById("btn-prev");
  const btnNext = document.getElementById("btn-next");
  const btnMap = document.getElementById("btn-map");
  const btnHome = document.getElementById("btn-home");
  const btnSpeed = document.getElementById("btn-speed");
  const speedLabel = document.getElementById("speed-label");
  const btnFullscreen = document.getElementById("btn-fullscreen");

  // Transition DOM
  const transStage = document.getElementById("transition-stage");
  const transFromTo = document.getElementById("trans-from-to");
  const transPath = document.getElementById("trans-path");
  const transProgress = document.getElementById("trans-progress");
  const transNodesG = document.getElementById("trans-nodes");
  const bigRoo = document.getElementById("big-roo-driver");
  const bigRooFlip = document.getElementById("big-roo-flip");
  const transBubble = document.getElementById("trans-bubble");
  const puffsG = document.getElementById("roo-puffs");
  const gagSnail = document.getElementById("gag-snail");
  const transWheels = [...document.querySelectorAll(".trans-wheel")];

  const SVG_NS = "http://www.w3.org/2000/svg";
  const transLen = transPath.getTotalLength();
  transProgress.style.strokeDasharray = transLen;
  transProgress.style.strokeDashoffset = transLen;

  // ---------- Build Bottom Track Rail ----------
  SLIDES.forEach((s) => {
    const btn = document.createElement("button");
    btn.className = "rail-dot";
    btn.textContent = s.code;
    btn.title = `${s.code} · ${s.title}`;
    btn.addEventListener("click", () => goToSlide(s.id));
    trackRail.appendChild(btn);
  });
  const railDots = [...trackRail.querySelectorAll(".rail-dot")];

  // ---------- Build Agenda Map Nodes (Slide 1) ----------
  function buildAgendaMap() {
    const path = document.getElementById("agenda-track-base");
    const nodesG = document.getElementById("agenda-nodes");
    if (!path || !nodesG) return;
    const len = path.getTotalLength();
    const agendaSlides = SLIDES.slice(2);
    agendaSlides.forEach((s, idx) => {
      const frac = 0.055 + (idx / (agendaSlides.length - 1)) * 0.895;
      const pt = path.getPointAtLength(frac * len);
      const g = document.createElementNS(SVG_NS, "g");
      g.classList.add("ag-node");
      g.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`);
      const labelY = idx % 2 === 0 ? -38 : 42;
      g.innerHTML = `
        <rect class="ag-label-bg" x="-52" y="${labelY - 16}" width="104" height="26" />
        <text class="ag-label" x="0" y="${labelY + 2}" text-anchor="middle">${s.short}</text>
        <circle class="ag-dot" r="17" />
        <text class="ag-num" x="0" y="5" text-anchor="middle">${String(idx + 1).padStart(2, "0")}</text>
      `;
      g.addEventListener("click", () => goToSlide(s.id));
      nodesG.appendChild(g);
    });
  }

  // ---------- Build Transition Overlay Nodes ----------
  const transNodeEls = [];
  function buildTransitionNodes() {
    SLIDES.forEach((s, idx) => {
      const pt = transPath.getPointAtLength(s.t * transLen);
      const g = document.createElementNS(SVG_NS, "g");
      g.classList.add("tr-node");
      g.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`);
      const dy = idx % 2 === 0 ? -26 : 32;
      g.innerHTML = `
        <circle class="tr-node-dot" r="10.5" />
        <text class="tr-node-lbl" x="0" y="${dy}" text-anchor="middle">${s.short}</text>
      `;
      transNodesG.appendChild(g);
      transNodeEls.push(g);
    });
  }

  const PROPS = ["shades", "box", "bulb", "flag", "turbo"];
  function setRooProp(activeProp) {
    PROPS.forEach((p) => {
      const el = document.getElementById(`prop-${p}`);
      if (el) el.setAttribute("opacity", p === activeProp ? "1" : "0");
    });
  }

  function spawnPuff(x, y) {
    const c = document.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", x);
    c.setAttribute("cy", y);
    c.setAttribute("r", (5 + Math.random() * 6).toFixed(1));
    c.setAttribute("fill", Math.random() > 0.4 ? "#f6c21c" : "#9aa3b2");
    c.setAttribute("opacity", "0.75");
    puffsG.appendChild(c);
    const start = performance.now();
    const anim = (now) => {
      const p = (now - start) / 420;
      if (p >= 1) { c.remove(); return; }
      c.setAttribute("opacity", (0.75 * (1 - p)).toFixed(2));
      c.setAttribute("r", (6 + p * 12).toFixed(1));
      c.setAttribute("cy", (y - p * 14).toFixed(1));
      requestAnimationFrame(anim);
    };
    requestAnimationFrame(anim);
  }

  function applySlideState(idx) {
    currentSlide = idx;
    slideEls.forEach((el, i) => el.classList.toggle("active", i === idx));
    const s = SLIDES[idx];
    const activeEl = slideEls[idx];
    hudPill.textContent = activeEl.dataset.label || s.title;
    hudCounter.textContent = `${String(idx + 1).padStart(2, "0")} / ${SLIDES.length}`;
    btnPrev.disabled = idx === 0;
    btnNext.disabled = idx === SLIDES.length - 1;

    railDots.forEach((d, i) => {
      d.classList.toggle("current", i === idx);
      d.classList.toggle("done", i < idx);
    });

    runCountUps(activeEl);
  }

  // ---------- BIG ROO TRACK-DRIVE TRANSITION ----------
  function goToSlide(targetIdx, skipAnimation = false) {
    if (targetIdx < 0 || targetIdx >= SLIDES.length) return;
    if (targetIdx === currentSlide || isTransitioning) return;
    if (skipAnimation) { applySlideState(targetIdx); return; }

    isTransitioning = true;
    const fromSlide = SLIDES[currentSlide];
    const toSlide = SLIDES[targetIdx];
    const goingBack = targetIdx < currentSlide;

    transFromTo.textContent = `${fromSlide.short}  ${goingBack ? "<-" : "->"}  ${toSlide.short}`;
    const gag = goingBack
      ? { text: "Wait, forgot something! Backing up!", prop: null }
      : (GAGS[targetIdx] || { text: "Vroom vroom!", prop: null });

    setRooProp(gag.prop);
    transBubble.textContent = gag.text;

    transNodeEls.forEach((g, i) => {
      g.classList.toggle("done", i < targetIdx);
      g.classList.toggle("target", i === targetIdx);
    });

    const showSnail = Boolean(gag.snail && !goingBack);
    gagSnail.setAttribute("opacity", showSnail ? "1" : "0");
    let snailPt = null;
    if (showSnail) {
      const midT = (fromSlide.t + toSlide.t) * 0.52;
      snailPt = transPath.getPointAtLength(midT * transLen);
      gagSnail.setAttribute("transform", `translate(${snailPt.x.toFixed(1)}, ${snailPt.y.toFixed(1)})`);
    }

    transStage.classList.add("active");
    transStage.setAttribute("aria-hidden", "false");

    const startDist = fromSlide.t * transLen;
    const endDist = toSlide.t * transLen;
    const hops = Math.abs(targetIdx - currentSlide);
    const baseDur = fastMode ? 500 : Math.min(1800, 1040 + (hops - 1) * 165);
    const startTime = performance.now() + 160;
    let lastPuff = 0;

    function positionRooAt(dist) {
      const clamped = Math.max(0, Math.min(transLen, dist));
      const pt = transPath.getPointAtLength(clamped);
      const ahead = transPath.getPointAtLength(Math.min(transLen, clamped + (goingBack ? -3 : 3)));
      let deg = (Math.atan2(ahead.y - pt.y, ahead.x - pt.x) * 180) / Math.PI;
      let flipX = 1;
      if (deg > 95 || deg < -95) {
        flipX = -1;
        deg = deg > 0 ? deg - 180 : deg + 180;
      }
      bigRoo.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${deg.toFixed(1)})`);
      bigRooFlip.setAttribute("transform", `scale(${flipX}, 1)`);

      wheelAngle += goingBack ? -18 : 18;
      transWheels.forEach((w, idx) => {
        w.setAttribute("transform", `translate(${idx === 0 ? 13 : 35}, 26) rotate(${wheelAngle})`);
      });

      transProgress.style.strokeDashoffset = Math.max(0, transLen - clamped);
      const pxPct = (pt.x / 1200) * 100;
      const pyPct = (pt.y / 500) * 100;
      transBubble.style.left = `${Math.max(16, Math.min(84, pxPct))}%`;
      transBubble.style.top = `${Math.max(12, pyPct - 12)}%`;
      return pt;
    }

    positionRooAt(startDist);

    function step(now) {
      if (now < startTime) { requestAnimationFrame(step); return; }
      const raw = Math.min(1, (now - startTime) / baseDur);
      const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      const dist = startDist + (endDist - startDist) * eased;
      const pt = positionRooAt(dist);

      if (now - lastPuff > 60 && raw < 0.92) {
        spawnPuff(pt.x, pt.y + 8);
        lastPuff = now;
      }

      if (showSnail && raw > 0.52 && snailPt) {
        const blow = (raw - 0.52) / 0.48;
        gagSnail.setAttribute(
          "transform",
          `translate(${(snailPt.x - blow * 95).toFixed(1)}, ${(snailPt.y - Math.sin(blow * Math.PI) * 34).toFixed(1)}) rotate(${(-blow * 360).toFixed(0)})`
        );
        gagSnail.setAttribute("opacity", Math.max(0, 1 - blow * 1.1).toFixed(2));
      }

      if (raw < 1) {
        requestAnimationFrame(step);
      } else {
        applySlideState(targetIdx);
        setTimeout(() => {
          transStage.classList.remove("active");
          transStage.setAttribute("aria-hidden", "true");
          isTransitioning = false;
        }, fastMode ? 120 : 280);
      }
    }

    requestAnimationFrame(step);
  }

  // ---------- Animated Count-Ups ----------
  function runCountUps(slideEl) {
    slideEl.querySelectorAll("[data-count]").forEach((el) => {
      const target = parseFloat(el.dataset.count);
      const prefix = el.dataset.prefix || "";
      const suffix = el.dataset.suffix || "";
      const dec = parseInt(el.dataset.decimals || "0", 10);
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - start) / 900);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = `${prefix}${(target * eased).toFixed(dec)}${suffix}`;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // ---------- Live Eye Tracking & Blinking ----------
  const pupils = [...document.querySelectorAll(".eye-pupil")];
  window.addEventListener("pointermove", (e) => {
    const nx = (e.clientX / window.innerWidth - 0.5) * 4.4;
    const ny = (e.clientY / window.innerHeight - 0.5) * 3.5;
    pupils.forEach((p) => { p.style.transform = `translate(${nx.toFixed(2)}px, ${ny.toFixed(2)}px)`; });
  });
  function blinkLoop() {
    document.body.classList.add("blink");
    setTimeout(() => document.body.classList.remove("blink"), 140);
    setTimeout(blinkLoop, 2800 + Math.random() * 3200);
  }
  setTimeout(blinkLoop, 1800);

  // ---------- Slide 0: Hero Roo Boop ----------
  const heroRoo = document.getElementById("hero-roo");
  const heroBubble = document.getElementById("hero-bubble");
  function boopHeroRoo() {
    heroRoo.classList.remove("booped");
    void heroRoo.offsetWidth;
    heroRoo.classList.add("booped");
    heroLineIdx = (heroLineIdx + 1) % HERO_LINES.length;
    heroBubble.textContent = HERO_LINES[heroLineIdx];
  }
  heroRoo?.addEventListener("click", boopHeroRoo);
  document.getElementById("btn-boop-hero")?.addEventListener("click", boopHeroRoo);
  document.getElementById("btn-start-race")?.addEventListener("click", () => goToSlide(1));

  // ---------- Slide 4: Hardware Blueprint ----------
  const hwSpots = [...document.querySelectorAll(".hw-spot")];
  const bomRows = [...document.querySelectorAll(".bom-row")];
  const hwActiveName = document.getElementById("hw-active-name");
  const hwDetailBar = document.getElementById("hw-detail-bar");
  function selectHw(key) {
    const info = HW_INFO[key];
    if (!info) return;
    hwSpots.forEach((s) => s.classList.toggle("active", s.dataset.hw === key));
    bomRows.forEach((r) => r.classList.toggle("active", r.dataset.hw === key));
    hwActiveName.textContent = info.badge;
    hwDetailBar.innerHTML = info.desc;
  }
  hwSpots.forEach((s) => s.addEventListener("click", () => selectHw(s.dataset.hw)));
  bomRows.forEach((r) => r.addEventListener("click", () => selectHw(r.dataset.hw)));

  // ---------- Slide 5: Interactive Live Methods Simulator ----------
  const SIM_PRESETS = [
    {
      winner: 0,
      label: "STATION 1 (MAT A)",
      cmd: "WI-FI CMD: LEFT -> S1 (36 s WINDOW)",
      route: "M 65 140 L 170 140 L 170 50 L 315 50",
      rooPos: "translate(235, 50)",
      stations: [
        { stock: 14, risk: 94, tte: 36, cost: "CRITICAL", lvl: "high", bar: "crit" },
        { stock: 68, risk: 19, tte: 162, cost: "LOW",     lvl: "low",  bar: "" },
        { stock: 46, risk: 44, tte: 104, cost: "MEDIUM",  lvl: "med",  bar: "warn" },
      ],
    },
    {
      winner: 1,
      label: "STATION 2 (MAT B)",
      cmd: "WI-FI CMD: STRAIGHT -> S2 (42 s WINDOW)",
      route: "M 65 140 L 315 140",
      rooPos: "translate(235, 140)",
      stations: [
        { stock: 74, risk: 12, tte: 185, cost: "LOW",      lvl: "low",  bar: "" },
        { stock: 18, risk: 91, tte: 42,  cost: "CRITICAL", lvl: "high", bar: "crit" },
        { stock: 45, risk: 48, tte: 98,  cost: "MEDIUM",   lvl: "med",  bar: "warn" },
      ],
    },
    {
      winner: 2,
      label: "STATION 3 (MAT C)",
      cmd: "WI-FI CMD: RIGHT -> S3 (31 s WINDOW)",
      route: "M 65 140 L 170 140 L 170 230 L 315 230",
      rooPos: "translate(235, 230)",
      stations: [
        { stock: 58, risk: 28, tte: 130, cost: "MEDIUM",   lvl: "med",  bar: "warn" },
        { stock: 79, risk: 9,  tte: 210, cost: "LOW",      lvl: "low",  bar: "" },
        { stock: 12, risk: 96, tte: 31,  cost: "CRITICAL", lvl: "high", bar: "crit" },
      ],
    },
  ];
  let simIdx = 1;
  const stCards = [...document.querySelectorAll("#sim-stations .st-card")];
  const simWinnerLbl = document.getElementById("sim-winner-lbl");
  const simCmdReadout = document.getElementById("sim-cmd-readout");
  const simActiveRoute = document.getElementById("sim-active-route");
  const simDispatchRoo = document.getElementById("sim-dispatch-roo");
  const padColors = ["#3566a8", "#1d7a6c", "#b35a1f"];

  function setSimStation(idx) {
    simIdx = idx;
    const p = SIM_PRESETS[idx];
    stCards.forEach((card, i) => {
      const s = p.stations[i];
      card.classList.toggle("winner", i === p.winner);
      const riskEl = document.getElementById(`st-risk-${i}`);
      const fillEl = document.getElementById(`st-fill-${i}`);
      riskEl.textContent = `${s.risk}% RISK`;
      riskEl.className = `st-risk ${s.lvl}`;
      fillEl.style.width = `${s.stock}%`;
      fillEl.className = `st-fill ${s.bar}`;
      document.getElementById(`st-tte-${i}`).textContent = `TTE: ${s.tte} s`;
      document.getElementById(`st-cost-${i}`).textContent = `LOSS: ${s.cost}`;

      const pad = document.getElementById(`pad-${i}`);
      const rect = pad?.querySelector("rect");
      const txt = pad?.querySelector("text");
      if (rect && txt) {
        const win = i === p.winner;
        rect.setAttribute("fill", win ? "#f6c21c" : "#1a202c");
        rect.setAttribute("stroke", win ? "#ffffff" : padColors[i]);
        txt.setAttribute("fill", win ? "#0b0d11" : "#ffffff");
      }
    });
    simWinnerLbl.textContent = p.label;
    simCmdReadout.textContent = p.cmd;
    simActiveRoute.setAttribute("d", p.route);
    simDispatchRoo.setAttribute("transform", p.rooPos);
  }
  stCards.forEach((c) => c.addEventListener("click", () => setSimStation(parseInt(c.dataset.st, 10))));
  document.getElementById("btn-sim-surge")?.addEventListener("click", () => setSimStation((simIdx + 1) % 3));

  // ---------- Slide 7: Threshold Switcher & STEM ----------
  const threshBtns = [...document.querySelectorAll("#thresh-toggle .t-btn")];
  threshBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      threshBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const m = THRESHOLDS[btn.dataset.mode];
      document.getElementById("bar-acc").style.width = `${m.acc}%`;
      document.getElementById("val-acc").textContent = `${m.acc}%`;
      document.getElementById("bar-rec").style.width = `${m.rec}%`;
      document.getElementById("val-rec").textContent = `${m.rec}%`;
      document.getElementById("bar-prec").style.width = `${m.prec}%`;
      document.getElementById("val-prec").textContent = `${m.prec}%`;
      document.getElementById("thresh-note").textContent = m.note;
    });
  });

  const ltChips = [...document.querySelectorAll(".lt-chip")];
  ltChips.forEach((c) => c.addEventListener("click", () => {
    ltChips.forEach((x) => x.classList.remove("active"));
    c.classList.add("active");
  }));

  // ---------- Slide 9: Enhanced Roo v2.0 Garage ----------
  const upgChips = [...document.querySelectorAll(".upg-chip")];
  const v2Status = document.getElementById("v2-status");
  const v2MeterFill = document.getElementById("v2-meter-fill");
  const installedSet = new Set();

  function refreshV2() {
    upgChips.forEach((c) => {
      const on = installedSet.has(c.dataset.upg);
      c.classList.toggle("installed", on);
      const st = c.querySelector(".upg-state");
      if (st) st.textContent = on ? "ACTIVE" : "ADD";
      document.getElementById(`mod-${c.dataset.upg}`)?.classList.toggle("on", on);
    });
    v2MeterFill.style.width = `${(installedSet.size / 6) * 100}%`;
    v2Status.textContent =
      installedSet.size === 6
        ? "6 / 6 MAXED OUT — ROO v2.0 READY FOR FULL FACTORY SCALE"
        : `${installedSet.size} / 6 UPGRADES INSTALLED — CLICK CHIPS TO BUILD ROO v2.0`;
  }
  upgChips.forEach((c) => {
    c.addEventListener("click", () => {
      const k = c.dataset.upg;
      if (installedSet.has(k)) installedSet.delete(k);
      else installedSet.add(k);
      refreshV2();
    });
  });
  document.getElementById("btn-upgrade-all")?.addEventListener("click", () => {
    if (installedSet.size === 6) installedSet.clear();
    else upgChips.forEach((c) => installedSet.add(c.dataset.upg));
    refreshV2();
  });

  // ---------- Fullscreen Clean HUD Sync + Keyboard Shortcuts ----------
  let manualPresentMode = false;
  function syncFullscreenState() {
    const nativeFs = Boolean(document.fullscreenElement) || window.matchMedia("(display-mode: fullscreen)").matches;
    document.body.classList.toggle("is-fullscreen", nativeFs || manualPresentMode);
  }
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) manualPresentMode = false;
    syncFullscreenState();
  });
  window.addEventListener("resize", syncFullscreenState);
  syncFullscreenState();

  function toggleFullscreenPresentation() {
    if (document.fullscreenElement) {
      manualPresentMode = false;
      document.exitFullscreen?.().catch(() => {});
      syncFullscreenState();
      return;
    }
    if (manualPresentMode) {
      manualPresentMode = false;
      syncFullscreenState();
      return;
    }
    manualPresentMode = true;
    syncFullscreenState();
    try {
      const p = document.documentElement.requestFullscreen?.();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (_) {}
  }

  // ---------- Controls & Keyboard ----------
  btnPrev.addEventListener("click", () => goToSlide(currentSlide - 1));
  btnNext.addEventListener("click", () => goToSlide(currentSlide + 1));
  btnHome.addEventListener("click", () => goToSlide(0));
  btnMap.addEventListener("click", () => goToSlide(1));

  btnSpeed.addEventListener("click", () => {
    fastMode = !fastMode;
    speedLabel.textContent = fastMode ? "TURBO" : "NORMAL";
  });

  btnFullscreen.addEventListener("click", toggleFullscreenPresentation);

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (e.key === "Escape" && manualPresentMode && !document.fullscreenElement) {
      manualPresentMode = false;
      syncFullscreenState();
    } else if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter" || e.key === "PageDown") {
      e.preventDefault(); goToSlide(currentSlide + 1);
    } else if (e.key === "ArrowLeft" || e.key === "Backspace" || e.key === "PageUp") {
      e.preventDefault(); goToSlide(currentSlide - 1);
    } else if (e.key === "Home") {
      goToSlide(0);
    } else if (e.key === "End") {
      goToSlide(SLIDES.length - 1);
    } else if (k === "m") {
      goToSlide(1);
    } else if (k === "f") {
      toggleFullscreenPresentation();
    } else if (k === "r") {
      // Replay race from Start Grid (keyboard shortcut replacing Replay Race button)
      goToSlide(0);
    } else if (k === "b") {
      // Boost Roo: toggle Turbo drive speed or boop Roo on Start Grid (keyboard shortcut replacing Boost Roo button)
      if (currentSlide === 0) {
        boopHeroRoo();
      } else {
        fastMode = !fastMode;
        speedLabel.textContent = fastMode ? "TURBO" : "NORMAL";
      }
    } else if (/^[1-9]$/.test(e.key)) {
      goToSlide(parseInt(e.key, 10));
    } else if (e.key === "0") {
      goToSlide(0);
    }
  });

  // Init
  buildAgendaMap();
  buildTransitionNodes();
  setSimStation(1);
  applySlideState(0);
})();
