/* ==========================================================================
   CARKAROO — EXHIBITION DECK ENGINE (ACT 1 + ACT 2 COMPLETE)
   ========================================================================== */

(() => {
  "use strict";

  const TOTAL_PLANNED_SLIDES = 13;
  const BUILT_SLIDES = 13; // Complete Act 1 (1-4) + Act 2 (5-7) + Act 3 (8-13) + Backup (B)

  const SLIDE_TITLES = {
    1: "Carkaroo: fewer line stops.",
    2: "One empty bin stops the line.",
    3: "Productivity fell from 90% to 66%.",
    4: "Existing tools react, they don't weigh cost.",
    5: "Meet Roo.",
    6: "Roo goes where the loss would be biggest.",
    7: "We tested four things.",
    8: "What the tests showed.",
    9: "87.5% less factory loss than Classic.",
    10: "It forecasts better than the formula.",
    11: "One failed trip showed our limit.",
    12: "Next: Roo v2.0.",
    13: "The End.",
  };

  const SPEAKER_NOTES = {
    1: "Welcome judges. We are Team 12328 from Alexandria STEM School. Carkaroo pairs predictive machine learning with Roo, a low-cost autonomous guided vehicle, to reduce factory line stops.",
    2: "In discrete manufacturing, a single empty material bin freezes the entire downstream line. Today, workers or carts only react after the bin is already empty — while Roo sits idle waiting for a late request.",
    3: "According to the OECD (2026) Productivity Review of Egypt, manufacturing labour productivity fell from 90% of the OECD average in 2010 to 66% in 2023. Downtime alone did not cause that entire drop, but unplanned material-shortage stops are one concrete, addressable source of lost factory output.",
    4: "Kanban triggers on fixed levels; FIFO serves whoever called first; industrial suites like Siemens Opcenter carry enterprise price tags; and academic papers rarely connect forecasting to a low-cost physical AGV. None weigh expected production loss in an affordable robot. That gap is where Carkaroo fits.",
    5: "Meet Roo. Lifting the shell reveals the exact on-car electronics: Ai-Thinker BW20-12F Wi-Fi microcontroller, 4WD chassis with four DC motors, three IR sensors, L298N motor driver, LM2596S 5V buck converter, and breadboard with jumpers. On-car confirmed parts total 1,130 EGP (batteries TBD).",
    6: "Here is how System A decides. Note that stock readings are simulated because the prototype has no physical load cells. Ask a judge to pick Station 1, 2, or 3 first. Station 1 is closer, but Station 2 is a 3x bottleneck with triple the production loss per minute. Our TTE + Shortage-Risk models feed the Cost-Aware Planner, which dispatches Roo over Wi-Fi to minimize total expected factory loss.",
    7: "We tested four things: 15 physical delivery trips for system accuracy, 20 logged requests for decision time (request to AI decision), four track difficulties for line following (straight, slight turn, sharp turn, long curved path), and 24 factory-scale simulation runs comparing losses against Classic reorder-point + FIFO.",
    8: "Flip each card to reveal the four verified results from our poster: 93.3% trip accuracy (14/15), 23.76 ms mean decision time, 4/4 line-following levels passed, and 87.5% less simulated factory loss than Classic (reorder point + FIFO).",
    9: "Across 24 factory-scale simulated runs (Poster Table 3), Classic reorder-point + FIFO averaged 162,674 loss. Nearest cut 51.8%, Least-TTE cut 69.6%, Planner + naive forecast cut 77.7%, and Carkaroo's ML forecast + cost planner cut 87.5% down to 20,347 — beating Least-TTE by an additional 58.9%.",
    10: "Why did Carkaroo beat naive formulas? First, our quantile TTE regressor cuts median error from 44% down to 25% MdAPE. Second, our calibrated shortage-risk classifier reaches 90.9% accuracy at the 0.50 threshold — or at the 0.29 alarm threshold catches 96.3% of real shortages while trading precision from 89.3% to 78.5%.",
    11: "Honesty about limits: 14 of 15 physical trips succeeded, and the single failure taught us the most. A wrong IR sensor reading mislocalized Roo on a curve, caused it to leave the tape, and triggered a restart alert.",
    12: "That exact IR limit drives Roo v2.0: replacing floor tape with Camera Vision fixes Slide 11 directly. Alongside it: multi-AGV lane reservation, mechanical front-wheel steering, a live battery OLED, optical wheel encoders, and metal gears with suspension springs.",
    13: "The End! Team 12328 is ready for your questions — press B anytime to open Backup slides (20-run decision time chart, STEM Learning Transfer, and full references)."
  };

  // Verified System A / Poster Table 2 & Table 4 data
  const DECISION_MS_20 = [36.02, 30.92, 22.88, 43.13, 38.19, 34.91, 34.19, 24.91, 21.42, 18.47, 0.07, 28.81, 30.72, 36.66, 23.73, 18.15, 0.07, 13.12, 18.74, 0.08];
  const RISK_TABLE_4 = [
    { name: "Stock/Rate",  acc: 85.5, prec: 88.8, rec: 76.9, f1: 82.4 },
    { name: "Planned-Use", acc: 89.0, prec: 94.1, rec: 80.2, f1: 86.6 },
    { name: "LogReg",      acc: 90.6, prec: 88.6, rec: 90.4, f1: 89.5 },
    { name: "Carkaroo 0.50", key: "050", acc: 90.9, prec: 89.3, rec: 90.4, f1: 89.8 },
    { name: "Carkaroo 0.29", key: "029", acc: 86.7, prec: 78.5, rec: 96.3, f1: 86.5 },
  ];

  const CUTAWAY_PARTS = [
    { name: "Ai-Thinker BW20-12F", role: "Dual-band Wi-Fi microcontroller running Roo's firmware.", price: 450, imgs: ["assets/parts/bw20.jpg"], where: "CENTER DECK · CONTROLLER", ox: 0.42, oy: 0.56 },
    { name: "4WD Chassis + 4 DC Motors", role: "Two-layer green acrylic 4WD kit with four geared motors (280 + 160 EGP).", price: 440, imgs: ["assets/parts/chassis_4wd.jpg"], where: "DRIVETRAIN · WHEELS", ox: 0.44, oy: 0.80 },
    { name: "3x IR Line Sensors", role: "Downward optical array for black-tape line following (MH-B / TBD confirm).", price: 75, imgs: ["assets/parts/ir.jpg"], where: "FRONT NOSE · SENSORS", ox: 0.77, oy: 0.73 },
    { name: "L298N Motor Driver", role: "Dual H-bridge driving left and right motor banks with PWM.", price: 75, imgs: ["assets/parts/l298n.jpg"], where: "FRONT-CENTER · POWER STAGE", ox: 0.51, oy: 0.59 },
    { name: "LM2596S 5V Buck", role: "Steps down battery voltage cleanly to 5V for the controller.", price: 45, imgs: ["assets/parts/lm2596s.jpg"], where: "POWER REGULATION", ox: 0.46, oy: 0.64 },
    { name: "Breadboard + 20 Jumpers", role: "Solderless distribution and signal harness (25 + 20 EGP).", price: 45, imgs: ["assets/parts/breadboard.jpg", "assets/parts/jumpers.jpg"], where: "REAR DECK · WIRING", ox: 0.29, oy: 0.53 },
  ];

  // Mount Official Main-Website Mouse-Tracking Logos (Hero + Top-Left HUD)
  const hudLogoFace = Roo.logo(document.getElementById("hud-logo"), { mood: "happy" });
  const heroLogoFace = Roo.logo(document.getElementById("hero-logo"), { mood: "happy" });

  // Mount Living Interactive 3D Roo Characters & Real-Car WebGL Stages (Slides 5 & 12)
  const s1Actor = Roo.actor3D(document.getElementById("s1-roo-actor"), { mood: "driving" });
  const s2Actor = Roo.actor3D(document.getElementById("s2-roo-actor"), { mood: "happy" });
  const s4Actor = Roo.actor3D(document.getElementById("s4-roo-actor"), { mood: "driving" });
  const s5Stage3D = window.Roo3DStage(document.getElementById("s5-3d-wrap"));
  const s12Stage3D = window.RooV2Stage(document.getElementById("s12-3d-wrap"));
  const actDriveActor = Roo.actor3D(document.getElementById("act-drive-actor"), { mood: "driving", interactive: false });

  const slideActors = {
    1: s1Actor,
    2: s2Actor,
    4: s4Actor,
    5: { boop: () => s5Stage3D.boop() },
    12: { boop: () => s12Stage3D.boop() },
  };

  const slideEls = [...document.querySelectorAll(".slide")];
  const trackDotsEl = document.getElementById("track-dots");
  const slideNumEl = document.getElementById("slide-num");
  const actPillEl = document.getElementById("act-pill");
  const notesDrawer = document.getElementById("notes-drawer");
  const notesSlideLbl = document.getElementById("notes-slide-lbl");
  const notesText = document.getElementById("notes-text");
  const actDriveEl = document.getElementById("act-drive");
  const actDriveKicker = document.getElementById("act-drive-kicker");
  const actDriveTitle = document.getElementById("act-drive-title");
  const actDriveTrack = document.getElementById("act-drive-track");
  const actDriveProgress = document.getElementById("act-drive-progress");
  const actDriveRoo = document.getElementById("act-drive-roo");
  let timeoutIds = [];

  let current = 1;
  let interacted = false;
  let busy = false;
  let skipFn = null;
  let rafIds = [];

  function clearTimers() {
    rafIds.forEach((id) => cancelAnimationFrame(id));
    rafIds = [];
    timeoutIds.forEach((id) => clearTimeout(id));
    timeoutIds = [];
  }

  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInCubic = (t) => t * t * t;
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

  for (let i = 1; i <= TOTAL_PLANNED_SLIDES; i++) {
    const btn = document.createElement("button");
    btn.className = "t-dot" + (i === 5 || i === 8 ? " act-gap" : "") + (i > BUILT_SLIDES ? " locked" : "");
    btn.textContent = String(i);
    btn.type = "button";
    btn.title = i <= BUILT_SLIDES ? `Slide ${i}` : `Slide ${i} (Act 3 next)`;
    btn.addEventListener("click", () => {
      btn.blur();
      if (i <= BUILT_SLIDES && i !== current) navigateTo(i);
    });
    trackDotsEl.appendChild(btn);
  }
  const dotEls = [...trackDotsEl.querySelectorAll(".t-dot")];

  function updateChrome() {
    document.body.classList.toggle("on-slide-1", current === 1);
    document.body.classList.toggle("on-slide-13", current === 13);
    slideNumEl.textContent = String(current);
    const activeSlide = slideEls[current - 1];
    const act = activeSlide.dataset.act || "1";
    const actName = activeSlide.dataset.actName || "PROBLEM";
    actPillEl.innerHTML = `<b>ACT ${act}</b> &middot; ${actName}`;

    dotEls.forEach((d, idx) => {
      const n = idx + 1;
      d.classList.toggle("active", n === current);
      d.classList.toggle("done", n < current);
    });

    notesSlideLbl.textContent = `SPEAKER NOTES · SLIDE ${current} OF ${TOTAL_PLANNED_SLIDES}`;
    notesText.textContent = SPEAKER_NOTES[current] || "";
  }

  // ---------- Slide 1: Start Lights + Living 3D Roo Drive-In ----------
  const s1El = document.getElementById("slide-1");
  const s1RooDrive = document.getElementById("s1-roo-drive");
  const s1LogoReveal = document.getElementById("s1-logo-reveal");
  const lights = [document.getElementById("l1"), document.getElementById("l2"), document.getElementById("l3")];

  function finishSlide1Intro() {
    clearTimers();
    skipFn = null;
    lights.forEach((l) => { l.className = "s1-light go"; });
    s1LogoReveal.style.setProperty("--reveal", "0%");
    s1RooDrive.style.opacity = "1";
    s1RooDrive.style.transform = "translateX(0px) rotate(0deg)";
    s1El.classList.add("ready", "parked");
    s1El.classList.remove("launching");
    s1Actor.set("happy", "");
    heroLogoFace.set("happy");
    busy = false;
  }

  function playSlide1Intro() {
    clearTimers();
    busy = true;
    interacted = false;
    s1El.classList.remove("ready", "parked", "launching");
    lights.forEach((l) => { l.className = "s1-light"; });
    s1LogoReveal.style.setProperty("--reveal", "100%");
    s1RooDrive.style.transform = "translateX(-640px) rotate(0deg)";
    s1RooDrive.style.opacity = "0";
    s1Actor.set("driving", "");
    skipFn = finishSlide1Intro;

    const start = performance.now();
    const totalMs = 2500;
    let lastPuffAt = 0;

    function tick(now) {
      if (!skipFn) return;
      const el = now - start;
      if (el >= 120) lights[0].classList.add("red");
      if (el >= 420) lights[1].classList.add("red");
      if (el >= 700) lights.forEach((l) => { l.className = "s1-light go"; });
      if (el >= 640) {
        const u = Math.min(1, (el - 640) / 1650);
        const e = easeOutCubic(u);
        const x = -640 * (1 - e);
        s1RooDrive.style.opacity = String(Math.min(1, u * 5.5));
        s1Actor.setWheelAngle((640 + x) * 1.25);
        const dip = u > 0.74 && u < 0.98 ? Math.sin(((u - 0.74) / 0.24) * Math.PI) * 1.1 : 0;
        s1RooDrive.style.transform = `translateX(${x.toFixed(1)}px) rotate(${dip.toFixed(2)}deg)`;
        if (u > 0.12 && u < 0.82 && now - lastPuffAt > 240) {
          lastPuffAt = now;
          s1Actor.puff(1, "dust");
        }
        const revealPct = Math.max(0, 100 - Math.min(1, u * 1.25) * 100);
        s1LogoReveal.style.setProperty("--reveal", `${revealPct.toFixed(1)}%`);
      }
      if (el >= 1680) s1El.classList.add("ready");
      if (el >= totalMs) { finishSlide1Intro(); return; }
      rafIds.push(requestAnimationFrame(tick));
    }
    rafIds.push(requestAnimationFrame(tick));
  }

  function triggerSlide1Launch() {
    if (busy) return;
    busy = true;
    interacted = true;
    s1El.classList.remove("parked");
    s1El.classList.add("launching");
    s1Actor.set("driving", "");
    s1Actor.puff(2, "smoke");
    lights.forEach((l) => { l.className = "s1-light launch"; });
    const start = performance.now();
    const baseAngle = s1Actor.wheelAngle;
    function launchTick(now) {
      const u = Math.min(1, (now - start) / 560);
      const x = easeInCubic(u) * 620;
      s1Actor.setWheelAngle(baseAngle + x * 1.35);
      s1RooDrive.style.transform = `translateX(${x.toFixed(1)}px) rotate(${(-1.2 * Math.sin(u * Math.PI)).toFixed(2)}deg)`;
      s1RooDrive.style.opacity = String(Math.max(0, 1 - Math.max(0, (u - 0.65) / 0.35)));
      if (u < 1) rafIds.push(requestAnimationFrame(launchTick));
      else { busy = false; navigateTo(2, { force: true }); }
    }
    rafIds.push(requestAnimationFrame(launchTick));
  }

  // ---------- Slide 2: Empty Bin Freezes Line ----------
  const s2El = document.getElementById("slide-2");
  const s2StatusTxt = document.getElementById("s2-status-txt");
  const s2DockTag = document.getElementById("s2-dock-tag");
  const s2BinLbl = document.getElementById("s2-bin-lbl");

  function resetSlide2() {
    s2El.classList.remove("stopped");
    s2StatusTxt.textContent = "LINE RUNNING";
    s2DockTag.textContent = "ROO WAITING";
    s2BinLbl.textContent = "BIN FULL";
    s2BinLbl.setAttribute("fill", "#090b10");
    s2Actor.set("happy", "");
    hudLogoFace.set("happy");
  }
  function triggerSlide2Stop() {
    interacted = true;
    s2El.classList.add("stopped");
    s2StatusTxt.textContent = "LINE STOPPED";
    s2DockTag.textContent = "CALLED TOO LATE";
    s2BinLbl.textContent = "EMPTY · 0%";
    s2BinLbl.setAttribute("fill", "#fca5a5");
    s2Actor.set("sad", "");
    hudLogoFace.set("sad");
  }

  // ---------- Slide 3: Smooth Countdown 90% -> 66% ----------
  const s3El = document.getElementById("slide-3");
  const s3Counter = document.getElementById("s3-counter");
  const s3ArrowHead = document.getElementById("s3-arrow-head");

  function resetSlide3() {
    s3El.classList.remove("dropped");
    s3Counter.textContent = "90%";
    s3ArrowHead.setAttribute("fill", "#7c8699");
    hudLogoFace.set("happy");
  }
  function triggerSlide3Drop() {
    interacted = true;
    s3El.classList.add("dropped");
    s3ArrowHead.setAttribute("fill", "#ef4444");
    hudLogoFace.set("worried");
    const start = performance.now();
    const dur = 1050;
    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      s3Counter.textContent = `${Math.round(90 - 24 * easeOutExpo(u))}%`;
      if (u < 1) rafIds.push(requestAnimationFrame(tick));
    }
    rafIds.push(requestAnimationFrame(tick));
  }

  // ---------- Slide 4: Living Roo Drives Into Gap ----------
  const s4El = document.getElementById("slide-4");
  const s4Wrap = s4El.querySelector(".gap-roo-wrap");
  function resetSlide4() {
    s4El.classList.remove("filled");
    s4Wrap.style.opacity = "0";
    s4Wrap.style.transform = "translateX(-520px) rotate(0deg)";
    s4Actor.set("driving", "");
    hudLogoFace.set("happy");
  }
  function triggerSlide4Drive() {
    interacted = true;
    s4El.classList.add("filled");
    s4Actor.set("driving", "");
    const start = performance.now();
    const dur = 1050;
    const startX = -520;
    let lastPuffAt = 0;
    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      const e = easeOutCubic(u);
      const x = startX * (1 - e);
      s4Wrap.style.opacity = String(Math.min(1, u * 4.5));
      s4Actor.setWheelAngle((520 + x) * 1.35);
      const dip = u > 0.72 && u < 0.98 ? Math.sin(((u - 0.72) / 0.26) * Math.PI) * 1.1 : 0;
      s4Wrap.style.transform = `translateX(${x.toFixed(1)}px) rotate(${dip.toFixed(2)}deg)`;
      if (u > 0.15 && u < 0.82 && now - lastPuffAt > 240) {
        lastPuffAt = now;
        s4Actor.puff(1, "dust");
      }
      if (u < 1) rafIds.push(requestAnimationFrame(tick));
      else {
        s4Wrap.style.transform = "translateX(0px) rotate(0deg)";
        s4Actor.puff(2, "smoke");
        s4Actor.set("proud", "");
        hudLogoFace.set("proud");
        setTimeout(() => {
          if (current === 4) { s4Actor.set("happy", ""); hudLogoFace.set("happy"); }
        }, 1600);
      }
    }
    rafIds.push(requestAnimationFrame(tick));
  }

  // ---------- Slide 5: Meet Roo — Real 3D Car -> Shell Lifts -> 3D Component Lifts Out! ----------
  const s5El = document.getElementById("slide-5");
  const s5Stage = document.getElementById("s5-stage");
  const s5Rig = document.getElementById("s5-3d-wrap");
  const s5CostNum = document.getElementById("s5-cost-num");
  const s5ExtractBay = document.getElementById("s5-extract-bay");
  const s5IdleTitle = document.getElementById("s5-idle-title");
  const s5IdleSub = document.getElementById("s5-idle-sub");
  const extractPedestal = document.getElementById("extract-img-pedestal");
  const extractKicker = document.getElementById("extract-kicker");
  const extractName = document.getElementById("extract-name");
  const extractRole = document.getElementById("extract-role");
  const extractPrice = document.getElementById("extract-price");
  const s5Tabs = [...document.querySelectorAll("#part-rail .p-tab")];
  const s5TraceLine = document.getElementById("s5-trace-line");
  const s5TraceOrigin = document.getElementById("s5-trace-origin");
  const s5TracePulse = document.getElementById("s5-trace-pulse");

  let s5Opened = false;
  let s5Counted = new Set();
  let s5ActiveIdx = -1;
  let s5ShownCost = 0;
  let s5TraceAnim = null;
  let s5PartAnim = null;

  function clearS5Trace() {
    s5TraceAnim?.cancel(); s5TraceAnim = null;
    s5PartAnim?.cancel(); s5PartAnim = null;
    s5TraceLine.setAttribute("d", "");
    s5TraceOrigin.classList.remove("show");
    s5TracePulse.classList.remove("show");
  }

  function animateCostTo(target) {
    const from = s5ShownCost;
    const start = performance.now();
    const dur = 450;
    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      const val = Math.round(from + (target - from) * easeOutCubic(u));
      s5ShownCost = val;
      s5CostNum.textContent = `${val.toLocaleString("en-US")} EGP`;
      if (u < 1) rafIds.push(requestAnimationFrame(tick));
    }
    rafIds.push(requestAnimationFrame(tick));
  }

  function openRooShell() {
    if (s5Opened) return;
    s5Opened = true;
    interacted = true;
    s5El.classList.add("opened");
    s5Stage3D.setOpened(true);
    s5IdleTitle.textContent = "Two-layer deck expanded. Six 3D modules inside.";
    s5IdleSub.textContent = "Press Next (or 1–6) to lift each 3D component out of the car.";
  }

  function drawTraceAndExtract(idx, animateExtraction = true) {
    const p = CUTAWAY_PARTS[idx];
    if (!p) return;
    const stBox = s5Stage.getBoundingClientRect();
    const rigBox = s5Rig.getBoundingClientRect();
    const bayBox = s5ExtractBay.getBoundingClientRect();
    if (!stBox.width || !rigBox.width || !bayBox.width) return;

    // Anchor cleanly from the floating 3D component's hero spotlight zone to the right explanation bay
    const ox = (rigBox.left - stBox.left) + rigBox.width * 0.54;
    const oy = (rigBox.top - stBox.top) + rigBox.height * 0.34;
    const tx = bayBox.left - stBox.left;
    const ty = (bayBox.top - stBox.top) + bayBox.height * 0.5;
    const midX = (rigBox.right - stBox.left) + 12;

    const d = `M ${ox.toFixed(1)} ${oy.toFixed(1)} L ${midX.toFixed(1)} ${oy.toFixed(1)} L ${(midX + 20).toFixed(1)} ${ty.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`;
    s5TraceLine.setAttribute("d", d);
    s5TraceOrigin.setAttribute("cx", ox.toFixed(1));
    s5TraceOrigin.setAttribute("cy", oy.toFixed(1));
    s5TracePulse.setAttribute("cx", ox.toFixed(1));
    s5TracePulse.setAttribute("cy", oy.toFixed(1));
    s5TraceOrigin.classList.add("show");
    s5TracePulse.classList.add("show");

    const len = s5TraceLine.getTotalLength?.() || 400;
    s5TraceAnim?.cancel();
    s5PartAnim?.cancel();
    s5TraceLine.style.transition = "none";
    s5TraceLine.style.strokeDasharray = `${len}`;

    if (animateExtraction && s5TraceLine.animate) {
      s5TraceLine.style.strokeDashoffset = `${len}`;
      s5TraceAnim = s5TraceLine.animate(
        [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
        { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      );
      s5PartAnim = extractPedestal.animate?.(
        [{ transform: "scale(0.82)", opacity: 0.25 }, { transform: "scale(1)", opacity: 1 }],
        { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    } else {
      s5TraceLine.style.strokeDashoffset = "0";
    }
  }

  function extractPartFromRoo(idx, { animate = true } = {}) {
    const p = CUTAWAY_PARTS[idx];
    if (!p) return;
    if (!s5Opened) openRooShell();
    s5ActiveIdx = idx;
    s5Counted.add(idx);
    s5El.classList.add("has-part");
    s5Stage3D.setActivePart(idx);

    extractPedestal.classList.toggle("dual", p.imgs.length > 1);
    extractPedestal.innerHTML = p.imgs.map((src) => `<img src="${src}" alt="${p.name}" />`).join("");
    extractKicker.textContent = `EXTRACTED ${idx + 1} OF ${CUTAWAY_PARTS.length} · ${p.where}`;
    extractName.textContent = p.name;
    extractRole.textContent = p.role;
    extractPrice.textContent = `+ ${p.price} EGP`;

    s5Tabs.forEach((el, i) => {
      el.classList.toggle("active", i === idx);
      el.classList.toggle("counted", s5Counted.has(i));
    });

    const total = [...s5Counted].reduce((sum, i) => sum + CUTAWAY_PARTS[i].price, 0);
    animateCostTo(total);
    requestAnimationFrame(() => drawTraceAndExtract(idx, animate));
  }

  function resetSlide5(preCompleted = false) {
    s5Opened = false;
    s5Counted = new Set();
    s5ActiveIdx = -1;
    s5ShownCost = 0;
    s5El.classList.remove("opened", "has-part");
    s5Stage3D.setOpened(false);
    s5Stage3D.setActivePart(-1);
    s5CostNum.textContent = "0 EGP";
    s5IdleTitle.textContent = "Built for a real factory floor.";
    s5IdleSub.textContent = "Press Next to expand the 2-layer green 3D chassis and inspect each part.";
    s5Tabs.forEach((el) => el.classList.remove("active", "counted"));
    clearS5Trace();
    hudLogoFace.set("happy");

    if (preCompleted) {
      openRooShell();
      CUTAWAY_PARTS.forEach((_, i) => s5Counted.add(i));
      extractPartFromRoo(5, { animate: false });
    }
  }

  s5Tabs.forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); b.blur();
    extractPartFromRoo(parseInt(b.dataset.partIdx, 10));
  }));
  window.addEventListener("resize", () => {
    if (current === 5 && s5ActiveIdx >= 0) drawTraceAndExtract(s5ActiveIdx, false);
  });

  // ---------- Slide 6: Interactive Methods Simulator (C2 Smooth S-Curves + Differential Rolling Treads!) ----------
  const s6El = document.getElementById("slide-6");
  const s6Cards = [...document.querySelectorAll("#s6-stations .st-choice")];
  const s6Verdict = document.getElementById("s6-verdict");
  const s6Route = document.getElementById("s6-active-route");
  const s6TopRoo = document.getElementById("s6-top-roo");
  const s6Puffs = document.getElementById("s6-puffs");
  const s6TreadsL = [...document.querySelectorAll(".s6-tread.left")];
  const s6TreadsR = [...document.querySelectorAll(".s6-tread.right")];

  const S6_DATA = [
    { name: "Station 1", loss: 420,  route: "M 128 160 L 182 160 C 254 160, 260 56, 338 56 L 386 56" },
    { name: "Station 2", loss: 1260, route: "M 128 160 L 386 160" },
    { name: "Station 3", loss: 210,  route: "M 128 160 L 182 160 C 254 160, 260 264, 338 264 L 386 264" },
  ];

  let s6JudgeIdx = null;
  let s6Planned = false;
  let s6DriveRaf = null;
  let s6TreadOffL = 0;
  let s6TreadOffR = 0;
  let s6CurAng = 0;

  function lerpAngleDeg(a, b, t) {
    let diff = ((b - a + 540) % 360) - 180;
    return a + diff * t;
  }

  function spawnS6Puff(x, y, angDeg) {
    if (!s6Puffs) return;
    const rad = angDeg * Math.PI / 180;
    // Behind rear bumper along heading vector
    const px = x - Math.cos(rad) * 42 + (Math.random() - 0.5) * 8;
    const py = y - Math.sin(rad) * 42 + (Math.random() - 0.5) * 8;
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("cx", px.toFixed(1));
    c.setAttribute("cy", py.toFixed(1));
    c.setAttribute("r", "4");
    c.setAttribute("fill", "rgba(246,194,28,0.45)");
    s6Puffs.appendChild(c);
    c.animate?.(
      [{ r: "4px", opacity: 0.65, transform: "scale(0.8)" }, { r: "11px", opacity: 0, transform: "scale(2.1)" }],
      { duration: 480, easing: "ease-out", fill: "forwards" }
    );
    setTimeout(() => c.remove(), 500);
  }

  function driveS6RooAlongRoute(dur = 1280, onDone) {
    if (s6DriveRaf) { cancelAnimationFrame(s6DriveRaf); s6DriveRaf = null; }
    const len = s6Route.getTotalLength?.() || 1;
    const start = performance.now();
    let prevD = 0;
    let lastPuffAt = 0;
    s6CurAng = 0;

    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      // Ultra-smooth sinusoidal S-curve ease (zero sudden jerk at start or stop!)
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const d = e * len;
      const deltaD = Math.max(0, d - prevD);
      prevD = d;

      const pt = s6Route.getPointAtLength(d);
      const ahead = s6Route.getPointAtLength(Math.min(len, d + 14));
      const behind = s6Route.getPointAtLength(Math.max(0, d - 10));
      const targetAng = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * (180 / Math.PI);
      const prevAng = s6CurAng;
      s6CurAng = lerpAngleDeg(s6CurAng, targetAng, 0.22);
      const turnRate = s6CurAng - prevAng;

      // Differential drive rolling rubber treads (outer wheels roll slightly faster in curves!)
      s6TreadOffL += deltaD * 0.95 + turnRate * 0.45;
      s6TreadOffR += deltaD * 0.95 - turnRate * 0.45;
      s6TreadsL.forEach((el) => el.setAttribute("stroke-dashoffset", s6TreadOffL.toFixed(2)));
      s6TreadsR.forEach((el) => el.setAttribute("stroke-dashoffset", s6TreadOffR.toFixed(2)));

      s6TopRoo.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${s6CurAng.toFixed(1)})`);

      if (u > 0.06 && u < 0.88 && now - lastPuffAt > 110) {
        lastPuffAt = now;
        spawnS6Puff(pt.x, pt.y, s6CurAng);
      }

      if (u < 1) {
        s6DriveRaf = requestAnimationFrame(tick);
      } else {
        // Settle cleanly straight into the station bay
        const endPt = s6Route.getPointAtLength(len);
        s6TopRoo.setAttribute("transform", `translate(${endPt.x.toFixed(1)}, ${endPt.y.toFixed(1)}) rotate(0)`);
        s6DriveRaf = null;
        onDone?.();
      }
    }
    s6DriveRaf = requestAnimationFrame(tick);
  }

  function setS6PadHighlight(winIdx) {
    [0, 1, 2].forEach((i) => {
      const g = document.getElementById(`s6-pad-${i}`);
      const r = g?.querySelector("rect");
      const t = g?.querySelector("text");
      if (!r || !t) return;
      const win = i === winIdx;
      r.setAttribute("fill", win ? "#f6c21c" : "#141925");
      r.setAttribute("stroke", win ? "#ffffff" : (i === 1 ? "#ef4444" : i === 2 ? "#10b981" : "#7c8699"));
      t.setAttribute("fill", win ? "#090b10" : "#ffffff");
    });
  }

  function resetSlide6(preCompleted = false) {
    if (s6DriveRaf) { cancelAnimationFrame(s6DriveRaf); s6DriveRaf = null; }
    if (s6Puffs) s6Puffs.innerHTML = "";
    s6JudgeIdx = null;
    s6Planned = false;
    s6El.classList.remove("planned");
    s6Cards.forEach((c) => c.classList.remove("judge-pick", "planner-win"));
    s6Route.setAttribute("d", S6_DATA[1].route);
    s6Route.setAttribute("stroke", "transparent");
    s6TopRoo.setAttribute("transform", "translate(128, 160) rotate(0)");
    setS6PadHighlight(-1);
    s6Verdict.innerHTML = `Pick a station (<b>1–3</b>), then let the <b>Planner</b> decide.`;
    hudLogoFace.set("happy");
    if (preCompleted) { judgePickStation(0); runSystemAPlanner(); }
  }

  function judgePickStation(idx) {
    s6JudgeIdx = idx;
    s6Planned = false;
    s6El.classList.remove("planned");
    s6Cards.forEach((c, i) => {
      c.classList.toggle("judge-pick", i === idx);
      c.classList.remove("planner-win");
    });
    const d = S6_DATA[idx];
    s6Route.setAttribute("d", d.route);
    s6Route.setAttribute("stroke", "#7c8699");
    setS6PadHighlight(-1);
    // Drive top-down Roo smoothly along the judge's chosen lane so they see the path!
    driveS6RooAlongRoute(820);
    s6Verdict.innerHTML = idx === 1
      ? `Judge picked <b>Station 2</b> — now press to check the Planner!`
      : `Judge picked <b>${d.name}</b> — delaying Station 2 risks <b>1,260/min</b> loss.`;
  }

  function runSystemAPlanner() {
    s6Planned = true;
    interacted = true;
    s6El.classList.add("planned");
    const winIdx = 1; // Station 2 (3x bottleneck = biggest expected loss)
    s6Cards.forEach((c, i) => c.classList.toggle("planner-win", i === winIdx));
    s6Route.setAttribute("d", S6_DATA[winIdx].route);
    s6Route.setAttribute("stroke", "#f6c21c");
    setS6PadHighlight(winIdx);
    s6Verdict.innerHTML = `<b>Planner picks Station 2 first</b> — avoids 3x bottleneck loss (1,260/min).`;
    driveS6RooAlongRoute(920, () => {
      if (current === 6 && s6Planned) hudLogoFace.set("proud");
    });
  }

  s6Cards.forEach((c) => c.addEventListener("click", (e) => { e.stopPropagation(); c.blur(); judgePickStation(parseInt(c.dataset.stIdx, 10)); }));
  document.getElementById("btn-run-planner")?.addEventListener("click", (e) => { e.stopPropagation(); e.currentTarget.blur(); runSystemAPlanner(); });

  // ---------- Slide 7: We Tested Four Things (Video + 4 Lighting Icons) ----------
  const s7Rows = [...document.querySelectorAll("#s7-tests-list .test-icon-row")];
  const s7Video = document.getElementById("s7-video");
  const s7Empty = document.getElementById("s7-video-empty");
  const s7SrcLbl = document.getElementById("s7-video-src");
  const s7Input = document.getElementById("s7-video-input");
  const s7Reset = document.getElementById("s7-video-reset");
  let s7LitIdx = 0;
  let s7ObjUrl = null;

  function setS7Lit(idx) {
    s7LitIdx = Math.max(0, Math.min(3, idx));
    s7Rows.forEach((r, i) => r.classList.toggle("lit", i === s7LitIdx));
  }
  s7Rows.forEach((r) => r.addEventListener("click", (e) => { e.stopPropagation(); r.blur(); setS7Lit(parseInt(r.dataset.testIdx, 10)); }));

  // Auto-light icon 1 -> 4 as the test video plays!
  s7Video.addEventListener("timeupdate", () => {
    if (!s7Video.duration || isNaN(s7Video.duration)) return;
    const q = Math.min(3, Math.floor((s7Video.currentTime / s7Video.duration) * 4));
    if (q !== s7LitIdx) setS7Lit(q);
  });

  // Offline IndexedDB persistent video storage
  const DB_NAME = "carkaroo_presentation_db", STORE = "media", VKEY = "test_plan_video";
  const openDB = () => new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  async function saveVid(blob, name) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ blob, name }, VKEY);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }
  async function loadVid() {
    const db = await openDB();
    return new Promise((res, rej) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(VKEY);
      req.onsuccess = () => res(req.result || null); req.onerror = () => rej(req.error);
    });
  }
  async function clearVid() {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(VKEY);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }
  function setVidSrc(src, label, custom) {
    if (s7ObjUrl && src !== s7ObjUrl) { URL.revokeObjectURL(s7ObjUrl); s7ObjUrl = null; }
    s7Empty.classList.remove("show");
    s7Video.src = src;
    s7Video.load();
    s7SrcLbl.textContent = `SOURCE: ${label}`;
    s7Reset.hidden = !custom;
  }
  s7Video.addEventListener("error", () => s7Empty.classList.add("show"));
  s7Video.addEventListener("loadeddata", () => s7Empty.classList.remove("show"));
  s7Input.addEventListener("change", async () => {
    const f = s7Input.files?.[0];
    if (!f) return;
    try { await saveVid(f, f.name); } catch (_) {}
    s7ObjUrl = URL.createObjectURL(f);
    setVidSrc(s7ObjUrl, `${f.name} (SAVED)`, true);
    s7Input.value = "";
  });
  s7Reset.addEventListener("click", async () => {
    s7Reset.blur();
    try { await clearVid(); } catch (_) {}
    setVidSrc("assets/test-video.mp4", "assets/test-video.mp4", false);
  });
  (async () => {
    try {
      const saved = await loadVid();
      if (saved && saved.blob) { s7ObjUrl = URL.createObjectURL(saved.blob); setVidSrc(s7ObjUrl, `${saved.name} (SAVED)`, true); return; }
    } catch (_) {}
    setVidSrc("assets/test-video.mp4", "assets/test-video.mp4", false);
  })();

  // ---------- Slide 8: 4 Flipping Question -> Result Cards ----------
  const s8Cards = [...document.querySelectorAll("#s8-cards .flip-card")];
  function resetSlide8(preCompleted = false) {
    s8Cards.forEach((c) => c.classList.toggle("flipped", preCompleted));
    hudLogoFace.set("happy");
  }
  s8Cards.forEach((c) => c.addEventListener("click", (e) => { e.stopPropagation(); c.blur(); c.classList.toggle("flipped"); }));

  // ---------- Slide 9: 5-Cart Factory Loss Race ----------
  const s9Lanes = [...document.querySelectorAll("#s9-race-stage .race-lane")];
  let s9Raced = false;
  function resetSlide9(preCompleted = false) {
    s9Raced = false;
    s9Lanes.forEach((ln) => {
      ln.querySelector(".race-trail").style.width = "0%";
      ln.querySelector(".race-racer").style.left = "0%";
    });
    hudLogoFace.set("happy");
    if (preCompleted) runSlide9Race();
  }
  function runSlide9Race() {
    s9Raced = true;
    interacted = true;
    s9Lanes.forEach((ln) => {
      const pct = parseFloat(ln.dataset.pct || "0");
      const maxPos = Math.min(89, pct); // keeps Roo cleanly inside track right edge
      ln.querySelector(".race-trail").style.width = `${Math.max(4, maxPos)}%`;
      ln.querySelector(".race-racer").style.left = `${maxPos}%`;
    });
    hudLogoFace.set("proud");
  }

  // ---------- Slide 10: Native Dark SVG Shortage-Risk Chart + 0.50 / 0.29 Slider ----------
  const s10Svg = document.getElementById("s10-risk-svg");
  const s10Btns = [...document.querySelectorAll("#s10-thresh-switch .th-opt")];
  const s10Callout = document.getElementById("s10-callout");
  let s10Mode = "050";

  function renderSlide10Risk(mode = "050") {
    s10Mode = mode;
    s10Btns.forEach((b) => b.classList.toggle("active", b.dataset.th === mode));
    const padL = 50, padR = 14, padT = 40, padB = 46, W = 660, H = 286;
    const plotW = W - padL - padR, plotH = H - padT - padB, minY = 70, maxY = 100;
    const yOf = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

    let out = "";
    const series = [
      { k: "acc",  lbl: "Accuracy",  col: "#f8fafc" },
      { k: "prec", lbl: "Precision", col: "#94a3b8" },
      { k: "rec",  lbl: "Recall",    col: "#f6c21c" },
      { k: "f1",   lbl: "F1-Score",  col: "#10b981" },
    ];
    series.forEach((s, idx) => {
      const lx = padL + idx * 148;
      out += `<rect x="${lx}" y="6" width="13" height="13" rx="3" fill="${s.col}" />`;
      out += `<text x="${lx + 20}" y="17" fill="#cbd5e1" font-family="JetBrains Mono" font-size="13.5" font-weight="700">${s.lbl}</text>`;
    });
    for (let v = 70; v <= 100; v += 10) {
      const y = yOf(v);
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" />`;
      out += `<text x="${padL - 8}" y="${y + 5}" text-anchor="end" fill="#7c8699" font-family="JetBrains Mono" font-size="13" font-weight="700">${v}%</text>`;
    }

    const groupW = plotW / RISK_TABLE_4.length, barW = 16, barGap = 7;
    RISK_TABLE_4.forEach((m, gi) => {
      const gx = padL + gi * groupW, isHi = m.key === mode;
      if (isHi) {
        out += `<rect x="${(gx + 2).toFixed(1)}" y="${padT - 8}" width="${(groupW - 4).toFixed(1)}" height="${plotH + 41}" rx="10" fill="rgba(246,194,28,0.12)" stroke="#f6c21c" stroke-width="2.2" />`;
      }
      const totalBarsW = barW * 4 + barGap * 3;
      const sx = gx + (groupW - totalBarsW) / 2;
      series.forEach((s, si) => {
        const val = m[s.k], bx = sx + si * (barW + barGap), by = yOf(val);
        out += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW}" height="${Math.max(2, padT + plotH - by).toFixed(1)}" rx="3" fill="${s.col}" opacity="${isHi || !m.key ? 1 : 0.42}" />`;
        if (isHi) {
          out += `<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 6).toFixed(1)}" text-anchor="middle" fill="${s.col}" stroke="#0b0e16" stroke-width="4" paint-order="stroke" font-family="JetBrains Mono" font-size="10.5" font-weight="800">${val.toFixed(1)}</text>`;
        }
      });
      out += `<text x="${(gx + groupW / 2).toFixed(1)}" y="${padT + plotH + 22}" text-anchor="middle" fill="${isHi ? "#f6c21c" : "#cbd5e1"}" font-family="Barlow Condensed" font-style="italic" font-weight="800" font-size="17">${m.name}</text>`;
    });
    s10Svg.innerHTML = out;

    s10Callout.innerHTML = mode === "050"
      ? `<span>Recall<b>90.4%</b> <small>shortages caught</small></span><span>Precision<b>89.3%</b></span><span>Accuracy<b>90.9%</b></span>`
      : `<span>Recall<b>96.3%</b> <small>shortages caught</small></span><span>Precision<b class="warn">78.5%</b> <small>more false alarms</small></span><span>Accuracy<b>86.7%</b></span>`;
  }
  s10Btns.forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); b.blur(); renderSlide10Risk(b.dataset.th); interacted = true; }));

  // ---------- Slide 11: 14/15 IR Failure Track Replay ----------
  const s11El = document.getElementById("slide-11");
  const s11Path = document.getElementById("s11-fail-path");
  const s11DevMark = document.getElementById("s11-deviation-mark");
  const s11Roo = document.getElementById("s11-top-roo");
  const s11Alert = document.getElementById("s11-alert-pill");
  const s11Dots = document.getElementById("s11-trip-dots");
  const s11Treads = [...document.querySelectorAll(".s11-tread")];
  let s11Raf = null;

  for (let i = 1; i <= 15; i++) {
    const d = document.createElement("div");
    d.className = "trip-dot" + (i === 15 ? " fail" : "");
    d.textContent = i === 15 ? "X" : String(i);
    s11Dots.appendChild(d);
  }

  function resetSlide11(preCompleted = false) {
    if (s11Raf) { cancelAnimationFrame(s11Raf); s11Raf = null; }
    interacted = false;
    s11El.classList.remove("failed");
    s11DevMark.setAttribute("opacity", "0");
    s11Alert.textContent = "TRIP #15 · RUNNING";
    s11Roo.setAttribute("transform", "translate(86, 246) rotate(0)");
    hudLogoFace.set("happy");
    if (preCompleted) playSlide11Failure();
  }

  function playSlide11Failure() {
    if (s11Raf) cancelAnimationFrame(s11Raf);
    interacted = true;
    s11El.classList.remove("failed");
    s11DevMark.setAttribute("opacity", "0");
    s11Alert.textContent = "TRIP #15 · RUNNING";
    const len = s11Path.getTotalLength?.() || 1;
    const start = performance.now();
    const dur = 1650;
    let curAng = 0, prevD = 0, off = 0;

    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      const e = easeOutCubic(u);
      const d = e * len;
      off += Math.max(0, d - prevD) * 1.1;
      prevD = d;
      s11Treads.forEach((el) => el.setAttribute("stroke-dashoffset", off.toFixed(1)));

      const pt = s11Path.getPointAtLength(d);
      const ahead = s11Path.getPointAtLength(Math.min(len, d + 12));
      const behind = s11Path.getPointAtLength(Math.max(0, d - 10));
      const targetAng = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * (180 / Math.PI);
      curAng = lerpAngleDeg(curAng, targetAng, 0.22);
      s11Roo.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${curAng.toFixed(1)})`);

      if (u >= 0.56 && !s11El.classList.contains("failed")) {
        s11El.classList.add("failed");
        s11DevMark.setAttribute("opacity", "1");
        s11Alert.textContent = "ALERT · RESTART REQUIRED";
        hudLogoFace.set("shocked");
      }
      if (u < 1) s11Raf = requestAnimationFrame(tick);
      else s11Raf = null;
    }
    s11Raf = requestAnimationFrame(tick);
  }
  document.getElementById("btn-s11-replay")?.addEventListener("click", (e) => { e.stopPropagation(); e.currentTarget.blur(); playSlide11Failure(); });

  // ---------- Slide 12: Upgraded Roo v2.0 Configurator ----------
  const UPG_KEYS = ["fleet", "cam", "steer", "batt", "radar", "metal"];
  const s12Btns = [...document.querySelectorAll("#s12-rail .upg-item")];
  const v2CountLbl = document.getElementById("v2-count-lbl");
  const v2BarFill = document.getElementById("v2-bar-fill");
  const v2Set = new Set();

  function refreshSlide12() {
    s12Btns.forEach((b) => {
      const on = v2Set.has(b.dataset.upg);
      b.classList.toggle("on", on);
      b.querySelector(".upg-s").textContent = on ? "ACTIVE" : "OFF";
    });
    v2CountLbl.textContent = `${v2Set.size} / 6 UPGRADES`;
    v2BarFill.style.width = `${(v2Set.size / 6) * 100}%`;
    s12Stage3D.setUpgrades(v2Set);
    if (v2Set.size === 6) hudLogoFace.set("proud");
    else hudLogoFace.set("happy");
  }
  function toggleV2(key) {
    if (v2Set.has(key)) v2Set.delete(key); else v2Set.add(key);
    refreshSlide12();
  }
  s12Btns.forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); b.blur(); toggleV2(b.dataset.upg); }));

  // ---------- Backup Modal (Press B Anytime) + Native 20-Run Decision Time Chart ----------
  const backupModal = document.getElementById("backup-modal");
  const bkTabs = [...document.querySelectorAll("#backup-tabs .bk-tab")];
  const bkPanels = [...document.querySelectorAll(".bk-panel")];

  function setBackupTab(idx) {
    bkTabs.forEach((t, i) => t.classList.toggle("active", i === idx));
    bkPanels.forEach((p, i) => p.classList.toggle("active", i === idx));
  }
  function toggleBackup(forceState) {
    const open = forceState !== undefined ? forceState : !backupModal.classList.contains("open");
    backupModal.classList.toggle("open", open);
    backupModal.setAttribute("aria-hidden", String(!open));
  }
  bkTabs.forEach((t) => t.addEventListener("click", () => setBackupTab(parseInt(t.dataset.bk, 10))));
  document.getElementById("bk-close")?.addEventListener("click", () => toggleBackup(false));
  backupModal?.addEventListener("click", (e) => { if (e.target === backupModal) toggleBackup(false); });

  function renderBackupLatencyChart() {
    const svg = document.getElementById("bk-latency-svg");
    if (!svg) return;
    const padL = 62, padR = 26, padT = 26, padB = 46, W = 920, H = 300;
    const plotW = W - padL - padR, plotH = H - padT - padB, maxY = 50;
    const xOf = (i) => padL + (i / (DECISION_MS_20.length - 1)) * plotW;
    const yOf = (v) => padT + plotH - (v / maxY) * plotH;
    let out = "";
    for (let v = 0; v <= 50; v += 10) {
      const y = yOf(v);
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" />`;
      out += `<text x="${padL - 10}" y="${y + 5}" text-anchor="end" fill="#7c8699" font-family="JetBrains Mono" font-size="13" font-weight="700">${v} ms</text>`;
    }
    [1, 4, 7, 11, 14, 17, 20].forEach((r) => {
      out += `<text x="${xOf(r - 1)}" y="${padT + plotH + 28}" text-anchor="middle" fill="#7c8699" font-family="JetBrains Mono" font-size="13" font-weight="700">Run ${r}</text>`;
    });
    const my = yOf(23.76);
    out += `<line x1="${padL}" y1="${my.toFixed(1)}" x2="${W - padR}" y2="${my.toFixed(1)}" stroke="#f6c21c" stroke-width="2.5" stroke-dasharray="9 6" />`;
    out += `<rect x="${W - padR - 148}" y="${(my - 28).toFixed(1)}" width="146" height="24" rx="6" fill="#f6c21c" />`;
    out += `<text x="${W - padR - 75}" y="${(my - 11).toFixed(1)}" text-anchor="middle" fill="#090b10" font-family="JetBrains Mono" font-size="13" font-weight="800">MEAN 23.76 ms</text>`;
    const pts = DECISION_MS_20.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    out += `<polyline fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />`;
    DECISION_MS_20.forEach((v, i) => {
      const isMax = i === 3, isMin = i === 10 || i === 16;
      const col = isMax ? "#ef4444" : isMin ? "#10b981" : "#f6c21c";
      out += `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="${isMax || isMin ? 6.5 : 4.5}" fill="${col}" stroke="#090b10" stroke-width="1.5" />`;
    });
    out += `<text x="${(xOf(3) + 12).toFixed(1)}" y="${(yOf(43.13) - 6).toFixed(1)}" fill="#fca5a5" font-family="JetBrains Mono" font-size="13" font-weight="800">MAX 43.13 ms (Run 4)</text>`;
    out += `<text x="${(xOf(10) + 12).toFixed(1)}" y="${(yOf(0.07) - 10).toFixed(1)}" fill="#34d399" font-family="JetBrains Mono" font-size="13" font-weight="800">MIN 0.07 ms</text>`;
    svg.innerHTML = out;
  }

  // ---------- Big Roo Track Drive (Brakes right at each Act stop + Unique Finale Finish Cutscene!) ----------
  function getActStopCenterX(stopNum) {
    const dot = actDriveEl.querySelector(`.act-stop-dot[data-act-dot="${stopNum}"]`);
    if (!dot || !actDriveTrack) return 140;
    const tRect = actDriveTrack.getBoundingClientRect();
    const dRect = dot.getBoundingClientRect();
    return (dRect.left - tRect.left) + dRect.width / 2;
  }

  function playActTrackDrive(targetSlide, fromStop, toStop, titleHtml, { isFinale = false } = {}) {
    busy = true;
    clearTimers();
    actDriveEl.classList.remove("parked", "crossed", "finale-mode");
    if (isFinale) actDriveEl.classList.add("finale-mode");

    actDriveKicker.textContent = isFinale ? "FINAL LAP · CHECKERED FLAG" : `MOVING TO ACT ${toStop}`;
    actDriveTitle.innerHTML = titleHtml;

    const stopDots = [...actDriveEl.querySelectorAll(".act-stop-dot")];
    stopDots.forEach((el) => {
      const n = parseInt(el.dataset.actDot, 10);
      el.classList.toggle("active", n <= fromStop);
      el.classList.toggle("current", n === fromStop);
    });

    actDriveEl.classList.add("active");
    actDriveEl.setAttribute("aria-hidden", "false");

    const rooW = actDriveRoo.offsetWidth || 220;
    const startCenter = getActStopCenterX(fromStop);
    const endCenter = getActStopCenterX(toStop);
    const finishCenter = getActStopCenterX(4);
    const finishGate = document.getElementById("act-finish-gate");
    if (finishGate) finishGate.style.left = `${finishCenter.toFixed(1)}px`;
    const startX = startCenter - rooW / 2;
    const endX = endCenter - rooW / 2;

    actDriveRoo.style.transform = `translateX(${startX.toFixed(1)}px) rotate(0deg)`;
    if (actDriveProgress) actDriveProgress.style.width = `${startCenter.toFixed(1)}px`;
    actDriveActor.setWheelAngle(0);

    const finish = () => {
      clearTimers();
      skipFn = null;
      commitSlide(targetSlide, false);
      actDriveEl.classList.remove("active", "parked", "crossed", "finale-mode");
      actDriveEl.setAttribute("aria-hidden", "true");
      busy = false;
    };
    skipFn = finish;

    const driveDur = isFinale ? 1180 : 1020;
    const holdDur = isFinale ? 820 : 460;
    const revDelay = isFinale ? 280 : 80;
    let lastPuffAt = 0;
    let wheelDeg = 0;
    let prevX = startX;

    actDriveActor.set("driving", isFinale ? "rev" : "");

    const startDrive = () => {
      if (!skipFn) return;
      actDriveActor.set("driving", "");
      const start = performance.now();

      function tick(now) {
        if (!skipFn) return;
        const u = Math.min(1, (now - start) / driveDur);
        // Smooth launch + crisp braking deceleration right onto the target Act stop!
        const e = easeInOutQuart(u);
        const x = startX + (endX - startX) * e;
        const dx = x - prevX;
        prevX = x;
        wheelDeg += Math.abs(dx) * 1.48;
        actDriveActor.setWheelAngle(wheelDeg);

        // Subtle braking nose-dip during final 22% before stopping cleanly at the stop
        const brakePitch = u > 0.78 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) * 2.8 : 0;
        actDriveRoo.style.transform = `translateX(${x.toFixed(1)}px) rotate(${brakePitch.toFixed(2)}deg)`;
        if (actDriveProgress) actDriveProgress.style.width = `${(x + rooW / 2).toFixed(1)}px`;

        if (u > 0.06 && u < 0.86 && now - lastPuffAt > (isFinale ? 95 : 135)) {
          lastPuffAt = now;
          actDriveActor.puff(isFinale ? 2 : 1, "dust");
        }

        if (u >= 1) {
          // Roo stops DEAD-CENTER on the target Act / Finish stop — NEVER continues past it!
          actDriveRoo.style.transform = `translateX(${endX.toFixed(1)}px) rotate(0deg)`;
          if (actDriveProgress) actDriveProgress.style.width = `${endCenter.toFixed(1)}px`;
          actDriveEl.classList.add("parked");
          if (isFinale) {
            actDriveEl.classList.add("crossed");
            actDriveTitle.innerHTML = `CHECKERED FLAG &middot; <span>THE END</span>`;
          }
          stopDots.forEach((el) => {
            const n = parseInt(el.dataset.actDot, 10);
            el.classList.toggle("active", n <= toStop);
            el.classList.toggle("current", n === toStop);
          });
          actDriveActor.set("proud", "");
          timeoutIds.push(setTimeout(finish, holdDur));
          return;
        }
        rafIds.push(requestAnimationFrame(tick));
      }
      rafIds.push(requestAnimationFrame(tick));
    };

    timeoutIds.push(setTimeout(startDrive, revDelay));
  }

  function resetSlideState(num, preCompleted = false) {
    interacted = preCompleted;
    if (num === 2) { resetSlide2(); if (preCompleted) triggerSlide2Stop(); }
    if (num === 3) { resetSlide3(); if (preCompleted) triggerSlide3Drop(); }
    if (num === 4) { resetSlide4(); if (preCompleted) triggerSlide4Drive(); }
    if (num === 5) { resetSlide5(preCompleted); }
    if (num === 6) { resetSlide6(preCompleted); }
    if (num === 7) { setS7Lit(preCompleted ? 3 : 0); hudLogoFace.set("happy"); }
    if (num === 8) { resetSlide8(preCompleted); }
    if (num === 9) { resetSlide9(preCompleted); }
    if (num === 10) { renderSlide10Risk(preCompleted ? "029" : "050"); hudLogoFace.set("happy"); }
    if (num === 11) { resetSlide11(preCompleted); }
    if (num === 12) { refreshSlide12(); hudLogoFace.set("happy"); }
    if (num === 13) { hudLogoFace.set("proud"); }
  }

  function commitSlide(target, preCompleted = false) {
    clearTimers();
    if (current === 7 && target !== 7) s7Video.pause?.();
    slideEls.forEach((s, i) => s.classList.toggle("active", i === target - 1));
    current = target;
    s5Stage3D.setActiveSlide(target === 5);
    s12Stage3D.setActiveSlide(target === 12);
    updateChrome();
    if (target === 1) playSlide1Intro();
    else resetSlideState(target, preCompleted);
  }

  function navigateTo(target, { preCompleted = false, force = false } = {}) {
    if (busy && !force) return;
    if (target < 1 || target > BUILT_SLIDES || target === current) return;

    const curAct = parseInt(slideEls[current - 1].dataset.act, 10);
    const nextAct = parseInt(slideEls[target - 1].dataset.act, 10);
    const nextActName = slideEls[target - 1].dataset.actName || "";

    // Unique Finale Finish-Line Cutscene when entering Slide 13 (The End.)
    if (target === 13 && current < 13) {
      playActTrackDrive(target, 3, 4, `FINAL LAP &middot; <span>MISSION COMPLETE</span>`, { isFinale: true });
      return;
    }

    if (nextAct > curAct) {
      playActTrackDrive(target, curAct, nextAct, `ACT ${nextAct} &middot; <span>${nextActName}</span>`);
      return;
    }

    if (typeof document.startViewTransition === "function") {
      try {
        const vt = document.startViewTransition(() => commitSlide(target, preCompleted));
        vt.ready?.catch(() => {});
        vt.finished?.catch(() => {});
        vt.updateCallbackDone?.catch(() => {});
      } catch (_) {
        commitSlide(target, preCompleted);
      }
    } else {
      commitSlide(target, preCompleted);
    }
  }

  function advance() {
    if (skipFn) { skipFn(); return; }
    if (busy) return;
    if (current === 1) { triggerSlide1Launch(); return; }
    if (current === 2 && !interacted) { triggerSlide2Stop(); return; }
    if (current === 3 && !interacted) { triggerSlide3Drop(); return; }
    if (current === 4 && !interacted) { triggerSlide4Drive(); return; }
    if (current === 5) {
      if (!s5Opened) { openRooShell(); return; }
      const next = CUTAWAY_PARTS.findIndex((_, i) => !s5Counted.has(i));
      if (next !== -1) { extractPartFromRoo(next); return; }
    }
    if (current === 6 && !s6Planned) {
      if (s6JudgeIdx === null) { judgePickStation(0); return; }
      runSystemAPlanner();
      return;
    }
    if (current === 7 && s7LitIdx < 3) { setS7Lit(s7LitIdx + 1); return; }
    if (current === 8) {
      const nextCard = s8Cards.find((c) => !c.classList.contains("flipped"));
      if (nextCard) { nextCard.classList.add("flipped"); return; }
    }
    if (current === 9 && !s9Raced) { runSlide9Race(); return; }
    if (current === 10 && s10Mode === "050") { renderSlide10Risk("029"); return; }
    if (current === 11 && !interacted) { playSlide11Failure(); return; }
    if (current === 12) {
      const nextUpg = UPG_KEYS.find((k) => !v2Set.has(k));
      if (nextUpg) { toggleV2(nextUpg); return; }
    }

    if (current < BUILT_SLIDES) navigateTo(current + 1);
  }

  function goBack() {
    if (skipFn) { skipFn(); return; }
    if (busy) return;
    if (current === 2 && interacted) { resetSlide2(); interacted = false; return; }
    if (current === 3 && interacted) { resetSlide3(); interacted = false; return; }
    if (current === 4 && interacted) { resetSlide4(); interacted = false; return; }
    if (current === 5 && s5Opened) {
      if (s5ActiveIdx > 0) { extractPartFromRoo(s5ActiveIdx - 1); return; }
      if (s5ActiveIdx === 0) {
        s5ActiveIdx = -1; s5El.classList.remove("has-part"); s5Stage3D.setActivePart(-1); clearS5Trace(); return;
      }
      resetSlide5(false);
      return;
    }
    if (current === 6 && s6Planned) { resetSlide6(false); return; }
    if (current === 7 && s7LitIdx > 0) { setS7Lit(s7LitIdx - 1); return; }
    if (current === 8) {
      const flipped = s8Cards.filter((c) => c.classList.contains("flipped"));
      if (flipped.length) { flipped[flipped.length - 1].classList.remove("flipped"); return; }
    }
    if (current === 9 && s9Raced) { resetSlide9(false); return; }
    if (current === 10 && s10Mode === "029") { renderSlide10Risk("050"); return; }
    if (current === 11 && interacted) { resetSlide11(false); return; }
    if (current > 1) navigateTo(current - 1, { preCompleted: true });
  }

  // ---------- Presenting View & Fullscreen ----------
  let presenting = false;
  function syncPresenting() {
    const fs = Boolean(document.fullscreenElement);
    document.body.classList.toggle("presenting", presenting || fs);
  }
  function togglePresenting() {
    if (document.fullscreenElement) {
      presenting = false;
      document.exitFullscreen?.().catch(() => {});
      syncPresenting();
      return;
    }
    presenting = !presenting;
    syncPresenting();
    if (presenting) {
      try { document.documentElement.requestFullscreen?.()?.catch(() => {}); } catch (_) {}
    }
  }
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) presenting = false;
    syncPresenting();
  });

  // ---------- Controls & Clicker Keys ----------
  document.getElementById("btn-launch")?.addEventListener("click", (e) => { e.currentTarget.blur(); advance(); });
  document.getElementById("btn-home")?.addEventListener("click", (e) => { e.currentTarget.blur(); navigateTo(1); });

  document.getElementById("deck")?.addEventListener("click", (e) => {
    if (e.target.closest("button, label, input, video, .roo3d-body, .roo-logo")) return;
    if (skipFn) { skipFn(); return; }
    if (current >= 2 && current <= 4 && !interacted) advance();
  });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();

    if (e.key === "Escape") {
      if (notesDrawer.classList.contains("open")) {
        notesDrawer.classList.remove("open");
        notesDrawer.setAttribute("aria-hidden", "true");
      } else if (presenting && !document.fullscreenElement) {
        presenting = false;
        syncPresenting();
      }
      return;
    }

    if (skipFn) { e.preventDefault(); skipFn(); return; }

    // Pairing QR Modal [Q] & Close [X] (never depends on Escape!)
    if (k === "q") { e.preventDefault(); togglePairModal(); return; }
    if (pairModal?.classList.contains("open")) {
      if (k === "x") { e.preventDefault(); togglePairModal(false); return; }
      return;
    }

    // Backup Deck toggle [B] & Close [X] (never depends on Escape!)
    if (k === "b") { e.preventDefault(); toggleBackup(); return; }
    if (backupModal.classList.contains("open")) {
      if (k === "x") { e.preventDefault(); toggleBackup(false); return; }
      if (/^[1-3]$/.test(e.key)) { e.preventDefault(); setBackupTab(parseInt(e.key, 10) - 1); return; }
      return;
    }

    const active = document.activeElement;
    if ((e.key === " " || e.key === "Enter") && active && active.matches("video, input, button, label")) return;

    // Slide-specific interactive hotkeys
    if (current === 5) {
      if (/^[1-6]$/.test(e.key)) { e.preventDefault(); extractPartFromRoo(parseInt(e.key, 10) - 1); return; }
      if (k === "a") { e.preventDefault(); openRooShell(); CUTAWAY_PARTS.forEach((_, i) => s5Counted.add(i)); extractPartFromRoo(5); return; }
    }
    if (current === 6) {
      if (/^[1-3]$/.test(e.key)) { e.preventDefault(); judgePickStation(parseInt(e.key, 10) - 1); return; }
      if (k === "p") { e.preventDefault(); runSystemAPlanner(); return; }
    }
    if (current === 7) {
      if (/^[1-4]$/.test(e.key)) { e.preventDefault(); setS7Lit(parseInt(e.key, 10) - 1); return; }
      if (k === "v") { e.preventDefault(); if (s7Video.paused) s7Video.play?.().catch(() => {}); else s7Video.pause?.(); return; }
      if (k === "u") { e.preventDefault(); s7Input.click(); return; }
    }
    if (current === 8 && /^[1-4]$/.test(e.key)) {
      e.preventDefault(); s8Cards[parseInt(e.key, 10) - 1]?.classList.toggle("flipped"); return;
    }
    if (current === 10 && k === "t") {
      e.preventDefault(); renderSlide10Risk(s10Mode === "050" ? "029" : "050"); return;
    }
    if (current === 11 && k === "r") {
      e.preventDefault(); playSlide11Failure(); return;
    }
    if (current === 12) {
      if (/^[1-6]$/.test(e.key)) { e.preventDefault(); toggleV2(UPG_KEYS[parseInt(e.key, 10) - 1]); return; }
      if (k === "a") {
        e.preventDefault();
        if (v2Set.size === 6) v2Set.clear(); else UPG_KEYS.forEach((u) => v2Set.add(u));
        refreshSlide12();
        return;
      }
      if (k === "c") {
        e.preventDefault();
        const nextUpg = UPG_KEYS.find((u) => !v2Set.has(u));
        if (nextUpg) toggleV2(nextUpg); else { v2Set.clear(); refreshSlide12(); }
        return;
      }
    }

    if (k === "k") { e.preventDefault(); slideActors[current]?.boop(); return; }
    if (k === "s") {
      e.preventDefault();
      const open = notesDrawer.classList.toggle("open");
      notesDrawer.setAttribute("aria-hidden", String(!open));
      return;
    }
    if (k === "f") { e.preventDefault(); togglePresenting(); return; }
    if (k === "r" || e.key === "Home") { e.preventDefault(); navigateTo(1); return; }
    if (e.key === "End") { e.preventDefault(); navigateTo(BUILT_SLIDES); return; }
    if (k === "n") { e.preventDefault(); if (current < BUILT_SLIDES) navigateTo(current + 1); return; }

    if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter" || e.key === "PageDown") {
      e.preventDefault();
      advance();
    } else if (e.key === "ArrowLeft" || e.key === "Backspace" || e.key === "PageUp") {
      e.preventDefault();
      goBack();
    } else if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      navigateTo(parseInt(e.key, 10));
    }
  });

  renderSlide10Risk("050");
  renderBackupLatencyChart();
  updateChrome();
  playSlide1Intro();

  // ==========================================================================
  // MULTI-PHONE REMOTE CONTROL BRIDGE, VIRTUAL CURSORS & PAIRING QR MODAL [Q]
  // ==========================================================================
  const pairModal = document.getElementById("pair-modal");
  const pairQrImg = document.getElementById("pair-qr-img");
  const pairUrlEl = document.getElementById("pair-url");
  const pairAltEl = document.getElementById("pair-alt-urls");
  const pairCountEl = document.getElementById("pair-count");
  const pairConnList = document.getElementById("pair-conn-list");
  const cursorsLayer = document.getElementById("remote-cursors");
  let activeBackupTab = 0;

  // Keep activeBackupTab accurate when tabs are clicked directly
  bkTabs.forEach((t) => t.addEventListener("click", () => {
    activeBackupTab = parseInt(t.dataset.bk, 10) || 0;
    scheduleRemoteSync();
  }));

  function renderConnectedPhones(remotes = []) {
    if (!pairCountEl || !pairConnList) return;
    pairCountEl.textContent = String(remotes.length);
    if (!remotes.length) {
      pairConnList.innerHTML = `<span class="pair-empty">Waiting for phones to join...</span>`;
      return;
    }
    pairConnList.innerHTML = remotes.map((r) => {
      const safeName = String(r.name || "Phone").replace(/[<>&"]/g, "");
      const safeCol = /^#[0-9a-f]{3,8}$/i.test(r.color || "") ? r.color : "#f6c21c";
      return `<span class="pair-chip"><i style="background:${safeCol}"></i>${safeName}</span>`;
    }).join("");
  }

  async function refreshPairInfo() {
    if (!pairUrlEl) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") {
      pairUrlEl.textContent = "Run: node scripts/presentation_server.mjs";
      if (pairAltEl) pairAltEl.textContent = "Phone remote requires the local Node server on port 8077.";
      return;
    }
    try {
      const res = await fetch("/api/info", { cache: "no-store" });
      if (!res.ok) throw new Error("No remote server");
      const info = await res.json();
      pairUrlEl.textContent = info.primaryUrl || `${location.origin}/remote`;
      if (pairQrImg) pairQrImg.src = `/api/qr.svg?text=${encodeURIComponent(info.primaryUrl || `${location.origin}/remote`)}&t=${Date.now()}`;
      const alts = (info.urls || []).slice(1);
      if (pairAltEl) pairAltEl.textContent = alts.length ? `Other network URLs: ${alts.join("  |  ")}` : "Same Wi-Fi or phone hotspot required (100% offline).";
      renderConnectedPhones(info.remotes || []);
    } catch (_) {
      pairUrlEl.textContent = "Start server: node scripts/presentation_server.mjs";
      if (pairAltEl) pairAltEl.textContent = "Currently running on a static server without WebSocket remote sync.";
    }
  }

  function togglePairModal(forceState) {
    if (!pairModal) return;
    const open = forceState !== undefined ? forceState : !pairModal.classList.contains("open");
    pairModal.classList.toggle("open", open);
    pairModal.setAttribute("aria-hidden", String(!open));
    if (open) refreshPairInfo();
  }
  document.getElementById("pair-close")?.addEventListener("click", () => togglePairModal(false));
  pairModal?.addEventListener("click", (e) => { if (e.target === pairModal) togglePairModal(false); });

  function getNextBeatLabel() {
    if (skipFn) return "SKIP ANIMATION";
    if (current === 1) return "LAUNCH RACE";
    if (current === 2 && !interacted) return "STOP LINE";
    if (current === 3 && !interacted) return "DROP 90% -> 66%";
    if (current === 4 && !interacted) return "DRIVE ROO IN";
    if (current === 5) {
      if (!s5Opened) return "EXPAND DECK";
      const next = CUTAWAY_PARTS.findIndex((_, i) => !s5Counted.has(i));
      if (next !== -1) return `EXTRACT PART ${next + 1}`;
    }
    if (current === 6 && !s6Planned) {
      return s6JudgeIdx === null ? "JUDGE PICK S1" : "RUN PLANNER";
    }
    if (current === 7 && s7LitIdx < 3) return `HIGHLIGHT TEST ${s7LitIdx + 2}`;
    if (current === 8) {
      const idx = s8Cards.findIndex((c) => !c.classList.contains("flipped"));
      if (idx !== -1) return `FLIP CARD ${idx + 1}`;
    }
    if (current === 9 && !s9Raced) return "START 5-CART RACE";
    if (current === 10 && s10Mode === "050") return "SWITCH TO 0.29";
    if (current === 11 && !interacted) return "REPLAY FAILURE";
    if (current === 12) {
      const idx = UPG_KEYS.findIndex((k) => !v2Set.has(k));
      if (idx !== -1) return `UPGRADE ${idx + 1} / 6`;
      return "FINISH CUTSCENE";
    }
    return current < BUILT_SLIDES ? `SLIDE ${current + 1}` : "THE END";
  }

  function getDeckStateSnapshot() {
    const el = slideEls[current - 1];
    return {
      slide: current,
      total: BUILT_SLIDES,
      act: parseInt(el?.dataset.act || "1", 10),
      actName: el?.dataset.actName || "",
      headline: SLIDE_TITLES[current] || `Slide ${current}`,
      notes: SPEAKER_NOTES[current] || "",
      presenting: document.body.classList.contains("presenting"),
      notesOpen: notesDrawer.classList.contains("open"),
      backupOpen: backupModal.classList.contains("open"),
      backupTab: activeBackupTab,
      pairOpen: Boolean(pairModal?.classList.contains("open")),
      busy,
      skipActive: Boolean(skipFn),
      nextLabel: getNextBeatLabel(),
      slideState: {
        interacted,
        s5Opened,
        s5ActiveIdx,
        s5Counted: [...s5Counted],
        s6JudgeIdx,
        s6Planned,
        s7LitIdx,
        s7Playing: Boolean(s7Video && !s7Video.paused),
        s8Flipped: s8Cards.map((c) => c.classList.contains("flipped")),
        s9Raced,
        s10Mode,
        s11Failed: s11El.classList.contains("failed"),
        s12Upgrades: [...v2Set],
      },
    };
  }

  // Per-phone virtual cursors (supports multiple simultaneous phone touchpads!)
  const phoneCursors = new Map();
  function ensureCursor(fromId, fromName, color) {
    let rec = phoneCursors.get(fromId);
    if (!rec) {
      const el = document.createElement("div");
      el.className = "remote-cursor";
      el.style.setProperty("--rc-col", color || "#f6c21c");
      const safeName = String(fromName || "Phone").replace(/[<>&"]/g, "");
      el.innerHTML = `<div class="remote-cursor-dot"></div><span class="remote-cursor-tag">${safeName}</span>`;
      cursorsLayer?.appendChild(el);
      rec = { nx: 0.5, ny: 0.5, laser: false, el, hideTimer: null, color: color || "#f6c21c" };
      phoneCursors.set(fromId, rec);
    } else {
      const tag = rec.el.querySelector(".remote-cursor-tag");
      if (tag && fromName) tag.textContent = fromName;
      if (color) { rec.color = color; rec.el.style.setProperty("--rc-col", color); }
    }
    return rec;
  }

  function positionCursor(rec) {
    const x = Math.max(4, Math.min(window.innerWidth - 4, rec.nx * window.innerWidth));
    const y = Math.max(4, Math.min(window.innerHeight - 4, rec.ny * window.innerHeight));
    rec.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    rec.el.classList.add("visible");
    rec.el.classList.remove("idle");
    clearTimeout(rec.hideTimer);
    if (!rec.laser) {
      rec.hideTimer = setTimeout(() => rec.el.classList.add("idle"), 3800);
    }
    // Dispatch real mousemove so Living 3D Roo & Carkaroo logo eyes track the phone finger!
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: true }));
    return { x, y };
  }

  function clickAtCursor(rec) {
    const { x, y } = positionCursor(rec);
    const ripple = document.createElement("div");
    ripple.className = "remote-click-ripple";
    ripple.style.setProperty("--rc-col", rec.color || "#f6c21c");
    ripple.style.left = `${x.toFixed(1)}px`;
    ripple.style.top = `${y.toFixed(1)}px`;
    cursorsLayer?.appendChild(ripple);
    setTimeout(() => ripple.remove(), 460);

    const hit = document.elementFromPoint(x, y);
    if (!hit) return;
    const clickable = hit.closest("button, a, label, input, video, .roo3d-body, .roo-logo, .flip-card, .st-choice, .p-tab, .upg-item, .test-icon-row") || hit;
    try {
      clickable.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, bubbles: true, cancelable: true }));
      clickable.dispatchEvent(new MouseEvent("mousedown", { clientX: x, clientY: y, bubbles: true, cancelable: true }));
      clickable.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y, bubbles: true, cancelable: true }));
      clickable.dispatchEvent(new MouseEvent("mouseup", { clientX: x, clientY: y, bubbles: true, cancelable: true }));
      clickable.click?.();
    } catch (_) {}
    scheduleRemoteSync();
  }

  function handleRemoteCommand(msg) {
    const a = msg.action;
    if (!a) return;
    if (a === "advance") advance();
    else if (a === "back") goBack();
    else if (a === "skip") { if (skipFn) skipFn(); }
    else if (a === "nextSlide") { if (skipFn) skipFn(); else if (current < BUILT_SLIDES) navigateTo(current + 1); }
    else if (a === "prevSlide") { if (skipFn) skipFn(); else if (current > 1) navigateTo(current - 1); }
    else if (a === "jump") { const n = parseInt(msg.value, 10); if (n >= 1 && n <= BUILT_SLIDES) { if (skipFn) skipFn(); navigateTo(n); } }
    else if (a === "home") { if (skipFn) skipFn(); navigateTo(1); }
    else if (a === "end") { if (skipFn) skipFn(); navigateTo(BUILT_SLIDES); }
    else if (a === "presenting") togglePresenting();
    else if (a === "notes") {
      const open = notesDrawer.classList.toggle("open");
      notesDrawer.setAttribute("aria-hidden", String(!open));
    } else if (a === "backup") {
      toggleBackup(msg.value !== undefined ? Boolean(msg.value) : undefined);
    } else if (a === "backupTab") {
      activeBackupTab = Math.max(0, Math.min(2, parseInt(msg.value, 10) || 0));
      setBackupTab(activeBackupTab);
      if (!backupModal.classList.contains("open")) toggleBackup(true);
    } else if (a === "pair") {
      togglePairModal();
    } else if (a === "boop") {
      slideActors[current]?.boop();
      hudLogoFace.set("proud");
      setTimeout(() => hudLogoFace.set("happy"), 900);
    } else if (a === "s2_trigger") {
      if (current === 2) { if (interacted) { resetSlide2(); interacted = false; } else triggerSlide2Stop(); }
    } else if (a === "s3_trigger") {
      if (current === 3) { if (interacted) { resetSlide3(); interacted = false; } else triggerSlide3Drop(); }
    } else if (a === "s4_trigger") {
      if (current === 4) { if (interacted) { resetSlide4(); interacted = false; } else triggerSlide4Drive(); }
    } else if (a === "s5_shell") {
      if (current === 5) { if (s5Opened) resetSlide5(false); else openRooShell(); }
    } else if (a === "s5_part") {
      if (current === 5) extractPartFromRoo(parseInt(msg.value, 10) || 0);
    } else if (a === "s5_all") {
      if (current === 5) { openRooShell(); CUTAWAY_PARTS.forEach((_, i) => s5Counted.add(i)); extractPartFromRoo(5); }
    } else if (a === "s6_pick") {
      if (current === 6) judgePickStation(parseInt(msg.value, 10) || 0);
    } else if (a === "s6_plan") {
      if (current === 6) runSystemAPlanner();
    } else if (a === "s6_reset") {
      if (current === 6) resetSlide6(false);
    } else if (a === "s7_lit") {
      if (current === 7) setS7Lit(parseInt(msg.value, 10) || 0);
    } else if (a === "s7_video") {
      if (current === 7) { if (s7Video.paused) s7Video.play?.().catch(() => {}); else s7Video.pause?.(); }
    } else if (a === "s8_flip") {
      if (current === 8) s8Cards[parseInt(msg.value, 10) || 0]?.classList.toggle("flipped");
    } else if (a === "s8_all") {
      if (current === 8) {
        const allFlipped = s8Cards.every((c) => c.classList.contains("flipped"));
        s8Cards.forEach((c) => c.classList.toggle("flipped", !allFlipped));
      }
    } else if (a === "s9_race") {
      if (current === 9) { if (s9Raced) resetSlide9(false); else runSlide9Race(); }
    } else if (a === "s10_thresh") {
      if (current === 10) renderSlide10Risk(msg.value === "029" ? "029" : msg.value === "050" ? "050" : (s10Mode === "050" ? "029" : "050"));
    } else if (a === "s11_replay") {
      if (current === 11) playSlide11Failure();
    } else if (a === "s12_toggle") {
      if (current === 12 && msg.value) toggleV2(String(msg.value));
    } else if (a === "s12_next") {
      if (current === 12) {
        const nextUpg = UPG_KEYS.find((u) => !v2Set.has(u));
        if (nextUpg) toggleV2(nextUpg); else { v2Set.clear(); refreshSlide12(); }
      }
    } else if (a === "s12_all") {
      if (current === 12) {
        if (v2Set.size === 6) v2Set.clear(); else UPG_KEYS.forEach((u) => v2Set.add(u));
        refreshSlide12();
      }
    }
    scheduleRemoteSync();
  }

  let remoteWs = null;
  let syncTimer = null;
  function sendDeckStateNow() {
    if (!remoteWs || remoteWs.readyState !== WebSocket.OPEN) return;
    try {
      remoteWs.send(JSON.stringify({ type: "deck_state", state: getDeckStateSnapshot() }));
    } catch (_) {}
  }
  function scheduleRemoteSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sendDeckStateNow, 30);
  }

  // Sync automatically on any keyboard/click/video/fullscreen interaction on the laptop!
  window.addEventListener("keydown", () => { setTimeout(sendDeckStateNow, 40); setTimeout(sendDeckStateNow, 260); });
  window.addEventListener("click", () => { setTimeout(sendDeckStateNow, 40); });
  document.addEventListener("fullscreenchange", () => scheduleRemoteSync());
  s7Video?.addEventListener("play", scheduleRemoteSync);
  s7Video?.addEventListener("pause", scheduleRemoteSync);
  // Keep phones updated when an Act Drive finishes or starts
  const mo = new MutationObserver(() => scheduleRemoteSync());
  mo.observe(actDriveEl, { attributes: true, attributeFilter: ["class"] });
  mo.observe(backupModal, { attributes: true, attributeFilter: ["class"] });
  mo.observe(notesDrawer, { attributes: true, attributeFilter: ["class"] });
  slideEls.forEach((s) => mo.observe(s, { attributes: true, attributeFilter: ["class"] }));

  function connectDeckWs() {
    if (location.protocol !== "http:" && location.protocol !== "https:") return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${location.host}/ws?role=deck`;
    try {
      const ws = new WebSocket(wsUrl);
      remoteWs = ws;
      ws.addEventListener("open", () => sendDeckStateNow());
      ws.addEventListener("message", (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg.type === "presence") {
          renderConnectedPhones(msg.remotes || []);
          sendDeckStateNow();
        } else if (msg.type === "cmd") {
          handleRemoteCommand(msg);
        } else if (msg.type === "cursor_move") {
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          if (typeof msg.dx === "number" && typeof msg.dy === "number") {
            rec.nx = Math.max(0.01, Math.min(0.99, rec.nx + msg.dx));
            rec.ny = Math.max(0.01, Math.min(0.99, rec.ny + msg.dy));
          } else if (typeof msg.nx === "number" && typeof msg.ny === "number") {
            rec.nx = Math.max(0.01, Math.min(0.99, msg.nx));
            rec.ny = Math.max(0.01, Math.min(0.99, msg.ny));
          }
          if (typeof msg.laser === "boolean") {
            rec.laser = msg.laser;
            rec.el.classList.toggle("laser", rec.laser);
          }
          positionCursor(rec);
        } else if (msg.type === "cursor_click") {
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          clickAtCursor(rec);
        } else if (msg.type === "cursor_laser") {
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          rec.laser = Boolean(msg.active);
          rec.el.classList.toggle("laser", rec.laser);
          if (rec.laser) positionCursor(rec);
          else rec.el.classList.add("idle");
        } else if (msg.type === "cursor_center") {
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          rec.nx = 0.5; rec.ny = 0.5;
          positionCursor(rec);
        } else if (msg.type === "cursor_hide") {
          const rec = phoneCursors.get(msg.fromId);
          if (rec) { rec.laser = false; rec.el.classList.remove("laser"); rec.el.classList.add("idle"); }
        } else if (msg.type === "cursor_remove") {
          const rec = phoneCursors.get(msg.fromId);
          if (rec) { clearTimeout(rec.hideTimer); rec.el.remove(); phoneCursors.delete(msg.fromId); }
        }
      });
      ws.addEventListener("close", () => {
        if (remoteWs === ws) remoteWs = null;
        setTimeout(connectDeckWs, 2200);
      });
      ws.addEventListener("error", () => { try { ws.close(); } catch (_) {} });
    } catch (_) {}
  }
  connectDeckWs();
})();
