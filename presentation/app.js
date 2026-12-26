/* ==========================================================================
   CARKAROO — EXHIBITION DECK ENGINE (ACT 1 + ACT 2 COMPLETE)
   ========================================================================== */

(() => {
  "use strict";

  const TOTAL_PLANNED_SLIDES = 20;
  const BUILT_SLIDES = 20; // Single Unified Continuous 3D Factory World across ALL 20 Slides!

  const SLIDE_TITLES = {
    1: "Outside the factory — Carkaroo.",
    2: "Inside the factory — \"What is that?!\"",
    3: "Productivity dropped 90% -> 66%. Old tools only react.",
    4: "What if we start using Carkaroo?",
    5: "Meet Roo.",
    6: "Paper 1: How long will it last? (TTE)",
    7: "Paper 2: Before Roo arrives? (Shortage Risk)",
    8: "Paper 3: Which station first? (Optimization Planner)",
    9: "Paper 4: Simulated training dataset.",
    10: "Screening Room · Test 1: System Accuracy (93.3%)",
    11: "Screening Room · Test 2: Decision Time (23.76 ms)",
    12: "Screening Room · Test 3: Line Following (4 / 4)",
    13: "Screening Room · Test 4: Factory Loss (-87.5%)",
    14: "Analysis Board · Factory Loss Comparison (-87.5%)",
    15: "Analysis Board · Forecast Error & Shortage Risk",
    16: "Analysis Board · Trip #15 Physical Limit (14 / 15)",
    17: "Conclusion — Same factory. New month.",
    18: "Recommendation 1 — Scale to a Multi-AGV Fleet.",
    19: "Recommendation 2 — Upgrade Roo v2.0.",
    20: "The End.",
  };

  const SPEAKER_NOTES = {
    1: "Welcome judges. We are Team 12328 from Alexandria STEM School. Right outside the factory stands Carkaroo — let's step inside and see the problem it solves.",
    2: "End of the month inside the factory. The manager checks his report and freezes: 'What is that?!' One empty bin stopped the line, causing huge monthly losses.",
    3: "Egypt manufacturing productivity dropped from 90% to 66% of the OECD average (OECD 2026). Existing systems — Kanban, FIFO, Siemens, and research — either only react or cost too much. What happens to this manager if Carkaroo is in our factory?",
    4: "What if we start using Carkaroo? The real 3D Carkaroo car drives in and restocks Station 1 before the line ever stops.",
    5: "Construction of Carkaroo right on the factory floor: 2-layer green 4WD chassis, 4 DC motors, Ai-Thinker BW20-12F Wi-Fi controller (Realtek Ameba SDK C firmware), L298N driver, 5V LM2596S regulator, and 3 IR sensors (1,130 EGP confirmed on-car total).",
    6: "Officer arrives at the Manager's desk: 'I have the solution.' Paper 1 (TTE): Stock / Rate fails when consumption changes. Our HistGradientBoostingRegressor predicts P20, P50, and P80 quantiles to capture uncertainty.",
    7: "Paper 2 (Shortage Risk): Even knowing TTE isn't enough when TTE < ETA. Our HistGradientBoostingClassifier outputs shortage probability (0 to 1, e.g. 0.85 high vs 0.20 low) before Roo arrives.",
    8: "Paper 3 (Optimization Planner): Combines weighted TTE (0.3·P20 + 0.4·P50 + 0.3·P80), travel time, and interruption cost to serve Station 2 (3x bottleneck, 1,260/min) first and minimize total loss.",
    9: "Paper 4 (Training Data): 9,256 records from 1,157 simulated factory histories, split 70% Train / 15% Val / 15% Test by complete simulation histories for zero data leakage.",
    10: "Screening Room — Test 1 (System Accuracy): 15 physical delivery trips on the real track. Result: 93.3% (14 of 15 completed; 1 failure traced to an IR misread).",
    11: "Screening Room — Test 2 (Decision / Response Time): 20 logged laptop requests from request to dispatch decision. Result: 23.76 ms average (0.07 ms to 43.13 ms).",
    12: "Screening Room — Test 3 (Line Following): 4 track difficulty levels — straight, slight turn, sharp turn, long curve. Result: 4 / 4 passed.",
    13: "Screening Room — Test 4 (Factory Loss): 24 paired factory-scale simulation runs vs Classic (reorder + FIFO). Result: -87.5% less factory loss (and -58.9% vs Least-TTE).",
    14: "Analysis Board Room — Graph 1 (Poster Table 3): Worker draws the 5-strategy factory loss chart: Classic (162,674), Nearest (-51.8%), Least-TTE (-69.6%), Planner+Naive (-77.7%), and Carkaroo (-87.5% down to 20,347).",
    15: "Analysis Board Room — Graph 2 (Poster Table 4): Worker draws TTE error (Formula 44% vs Carkaroo 25% MdAPE) and the Shortage-Risk Classifier at 0.50 (90.9% Acc, 90.4% Rec) vs 0.29 alarm (96.3% Rec, 78.5% Prec).",
    16: "Analysis Board Room — Graph 3 (Physical Limit): 14 of 15 physical trips succeeded (93.3%). On Trip #15, a wrong IR reading sent Roo off the curve and triggered a restart alert.",
    17: "Full circle back to our manager in the saved factory: same factory, new month — 87.5% less simulated loss, 93.3% real trips, and a 1,130 EGP low-cost prototype.",
    18: "Recommendation 1: Scale Carkaroo to a coordinated multi-AGV fleet inside the factory — dividing deliveries across lanes with zero single-robot bottlenecks.",
    19: "Recommendation 2: Upgrade the main Roo v2.0 with Camera Vision (directly fixing Trip #15's IR limit), front-wheel steering, battery telemetry, optical wheel encoders, and metal gears + springs.",
    20: "Zooming back outside the factory — Roo escapes and exhausted Team 12328 drops from above chasing after it! The End — press B anytime for Backup slides."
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

  // Mount Unified Continuous 3D Factory World (ALL 20 Slides — Single WebGL Context!)
  const act1FactoryStageEl = document.getElementById("act1-factory-stage");
  const act1MgrBubble = document.getElementById("act1-mgr-bubble");
  const cinemaOverlayEl = document.getElementById("cinema-screen-overlay");
  const act1Factory3D = window.Factory3DStage(document.getElementById("act1-factory-3d"), {
    bubbleEl: act1MgrBubble,
    cinemaOverlayEl,
    initialMode: "outside",
  });
  const actDriveActor = Roo.actor3D(document.getElementById("act-drive-actor"), { mood: "driving", interactive: false });

  function setAct1FactoryMode(mode, { instant = false, bubbleText = null } = {}) {
    if (act1FactoryStageEl) {
      act1FactoryStageEl.classList.remove(
        "mode-outside", "mode-entry", "mode-shock", "mode-analytics", "mode-question", "mode-carkaroo",
        "mode-inspectCar", "mode-officeIntro", "mode-office_p1", "mode-office_p2", "mode-office_p3", "mode-office_p4",
        "mode-cinemaZoomOut", "mode-cinema", "mode-cinemaOff", "mode-boardZoomOut", "mode-board_loss", "mode-board_forecast",
        "mode-board_limit", "mode-conclusion", "mode-fleet", "mode-upgradeCar",
        "mode-finaleDrift", "mode-finaleChase", "mode-finaleArrested"
      );
      act1FactoryStageEl.classList.add(`mode-${mode}`);
    }
    if (act1MgrBubble && bubbleText !== null) act1MgrBubble.textContent = bubbleText;
    act1Factory3D.setMode(mode, { instant });
  }

  const slideActors = {
    1: { boop: () => act1Factory3D.triggerWave() },
    2: { boop: () => act1Factory3D.triggerWave() },
    3: { boop: () => act1Factory3D.triggerWave() },
    4: { boop: () => act1Factory3D.triggerWave() },
    5: { boop: () => act1Factory3D.triggerWave() },
    17: { boop: () => act1Factory3D.triggerWave() },
    18: { boop: () => act1Factory3D.triggerWave() },
    19: { boop: () => act1Factory3D.triggerWave() },
    20: { boop: () => act1Factory3D.triggerWave() },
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
  let isApplyingRemote = false;
  let connectedDecksCount = 1;

  for (let i = 1; i <= TOTAL_PLANNED_SLIDES; i++) {
    const btn = document.createElement("button");
    btn.className = "t-dot" + (i === 5 || i === 10 || i === 14 || i === 17 ? " act-gap" : "") + (i > BUILT_SLIDES ? " locked" : "");
    btn.textContent = String(i);
    btn.type = "button";
    btn.title = SLIDE_TITLES[i] || `Slide ${i}`;
    btn.addEventListener("click", () => {
      btn.blur();
      if (i <= BUILT_SLIDES && i !== current) {
        emitDeckCmd("jump", i, `Slide ${i}`);
        navigateTo(i);
      }
    });
    trackDotsEl.appendChild(btn);
  }
  const dotEls = [...trackDotsEl.querySelectorAll(".t-dot")];

  function updateChrome() {
    document.body.classList.toggle("on-slide-1", current === 1);
    document.body.classList.toggle("on-slide-13", current === 20);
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

  // ---------- Slide 1: Real 3D Carkaroo Watching Factory from Outside -> Zoom Straight Inside! ----------
  const s1El = document.getElementById("slide-1");
  function playSlide1Intro() {
    clearTimers();
    busy = false;
    interacted = false;
    s1El?.classList.add("ready");
    setAct1FactoryMode("outside");
    heroLogoFace.set("happy");
    hudLogoFace.set("happy");
  }
  function triggerSlide1Launch() {
    if (busy) return;
    interacted = true;
    navigateTo(2, { force: true });
  }

  // ---------- Slide 2: 3D Factory Story — Manager Sees Monthly Loss ("What is that?!") ----------
  const s2El = document.getElementById("slide-2");
  const s2Kicker = document.getElementById("s2-kicker");
  const s2Headline = document.getElementById("s2-headline");
  const s2LossNum = document.getElementById("s2-loss-num");

  function resetSlide2() {
    s2El.classList.remove("stopped");
    if (s2Kicker) s2Kicker.innerHTML = "SCENE 01 &middot; INSIDE THE FACTORY";
    if (s2Headline) s2Headline.innerHTML = `End of the month. <span class="hl-y">Check the report.</span>`;
    if (s2LossNum) s2LossNum.textContent = "-0";
    setAct1FactoryMode("entry", { bubbleText: "Monthly report..." });
    hudLogoFace.set("happy");
  }
  function triggerSlide2Stop() {
    interacted = true;
    s2El.classList.add("stopped");
    if (s2Kicker) s2Kicker.innerHTML = "ALERT &middot; MONTHLY LOSS REPORT";
    if (s2Headline) s2Headline.innerHTML = `One empty bin. <span class="hl-r">Massive monthly loss.</span>`;
    setAct1FactoryMode("shock", { bubbleText: "WHAT IS THAT?!" });
    hudLogoFace.set("shocked");
    const start = performance.now();
    const dur = 1150;
    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      const val = Math.round(162674 * easeOutExpo(u));
      if (s2LossNum) s2LossNum.textContent = `-${val.toLocaleString("en-US")}`;
      if (u < 1) rafIds.push(requestAnimationFrame(tick));
    }
    rafIds.push(requestAnimationFrame(tick));
  }

  // ---------- Slide 3: Inside the 3D Factory — Loss Numbers + Old Systems + Hook Question ----------
  const s3El = document.getElementById("slide-3");
  const s3Counter = document.getElementById("s3-counter");
  const s3ArrowHead = document.getElementById("s3-arrow-head");

  function resetSlide3() {
    s3El.classList.remove("dropped");
    s3Counter.textContent = "90%";
    s3ArrowHead.setAttribute("fill", "#7c8699");
    setAct1FactoryMode("analytics");
    hudLogoFace.set("worried");
  }
  function triggerSlide3Drop() {
    interacted = true;
    s3El.classList.add("dropped");
    s3ArrowHead.setAttribute("fill", "#ef4444");
    setAct1FactoryMode("analytics");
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

  // ---------- Slide 4: Dramatic Transition — Real 3D Carkaroo Enters the Factory! ----------
  const s4El = document.getElementById("slide-4");
  function resetSlide4() {
    s4El.classList.remove("filled");
    setAct1FactoryMode("question", { bubbleText: "Another stop..." });
    hudLogoFace.set("worried");
  }
  function triggerSlide4Drive() {
    interacted = true;
    s4El.classList.add("filled");
    setAct1FactoryMode("carkaroo", { bubbleText: "Saved the line!" });
    act1Factory3D.triggerWave();
    hudLogoFace.set("proud");
    timeoutIds.push(setTimeout(() => {
      if (current === 4) hudLogoFace.set("happy");
    }, 1800));
  }

  // ---------- Slide 5: Meet Roo — Real 3D Car Explodes RIGHT ON THE FACTORY FLOOR! ----------
  const s5El = document.getElementById("slide-5");
  const s5CostNum = document.getElementById("s5-cost-num");
  const extractPedestal = document.getElementById("extract-img-pedestal");
  const extractKicker = document.getElementById("extract-kicker");
  const extractName = document.getElementById("extract-name");
  const extractRole = document.getElementById("extract-role");
  const extractPrice = document.getElementById("extract-price");
  const s5Tabs = [...document.querySelectorAll("#part-rail .p-tab")];

  let s5Opened = false;
  let s5Counted = new Set();
  let s5ActiveIdx = -1;
  let s5ShownCost = 0;

  function clearS5Trace() {}

  function animateCostTo(target) {
    const from = s5ShownCost;
    const start = performance.now();
    const dur = 450;
    function tick(now) {
      const u = Math.min(1, (now - start) / dur);
      const val = Math.round(from + (target - from) * easeOutCubic(u));
      s5ShownCost = val;
      if (s5CostNum) s5CostNum.textContent = `${val.toLocaleString("en-US")} EGP`;
      if (u < 1) rafIds.push(requestAnimationFrame(tick));
    }
    rafIds.push(requestAnimationFrame(tick));
  }

  function openRooShell() {
    if (s5Opened) return;
    s5Opened = true;
    interacted = true;
    s5El.classList.add("opened");
    act1Factory3D.setCarBuildState({ opened: true, activePart: s5ActiveIdx });
  }

  function extractPartFromRoo(idx) {
    const p = CUTAWAY_PARTS[idx];
    if (!p) return;
    if (!s5Opened) openRooShell();
    s5ActiveIdx = idx;
    s5Counted.add(idx);
    s5El.classList.add("has-part");
    act1Factory3D.setCarBuildState({ opened: true, activePart: idx });

    if (extractPedestal) {
      extractPedestal.classList.toggle("dual", p.imgs.length > 1);
      extractPedestal.innerHTML = p.imgs.map((src) => `<img src="${src}" alt="${p.name}" />`).join("");
    }
    if (extractKicker) extractKicker.textContent = p.where;
    if (extractName) extractName.textContent = p.name;
    if (extractRole) extractRole.textContent = p.role;
    if (extractPrice) extractPrice.textContent = `+ ${p.price} EGP`;

    s5Tabs.forEach((el, i) => {
      el.classList.toggle("active", i === idx);
      el.classList.toggle("counted", s5Counted.has(i));
    });

    const total = [...s5Counted].reduce((sum, i) => sum + CUTAWAY_PARTS[i].price, 0);
    animateCostTo(total);
  }

  function resetSlide5(preCompleted = false) {
    s5Opened = false;
    s5Counted = new Set();
    s5ActiveIdx = -1;
    s5ShownCost = 0;
    s5El.classList.remove("opened", "has-part");
    setAct1FactoryMode("inspectCar");
    act1Factory3D.setCarBuildState({ opened: false, activePart: -1 });
    if (s5CostNum) s5CostNum.textContent = "0 EGP";
    s5Tabs.forEach((el) => el.classList.remove("active", "counted"));
    hudLogoFace.set("happy");

    if (preCompleted) {
      openRooShell();
      CUTAWAY_PARTS.forEach((_, i) => s5Counted.add(i));
      extractPartFromRoo(5);
    }
  }

  s5Tabs.forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); b.blur();
    const idx = parseInt(b.dataset.partIdx, 10);
    emitDeckCmd("s5_part", idx, CUTAWAY_PARTS[idx]?.name || `Part ${idx + 1}`);
    extractPartFromRoo(idx);
  }));

  // ---------- Slides 6, 7, 8, 9: Top-Down 3D Desk Papers Inside the Factory! ----------
  const s6Cards = [...document.querySelectorAll("#s6-stations .pp-btn[data-st-idx]")];
  let s6JudgeIdx = null;
  let s6Planned = false;

  function resetSlide6a(preCompleted = false) {
    if (preCompleted) {
      setAct1FactoryMode("office_p1");
    } else {
      // Officer arrives at Manager's desk with his briefcase ("I have the solution.")
      setAct1FactoryMode("officeIntro", { bubbleText: "I have the solution." });
    }
    hudLogoFace.set("happy");
  }
  function triggerSlide6aReveal() {
    interacted = true;
    // Camera glides smoothly into Top-Down Desk View & slides Paper 1 (TTE) onto the walnut desk!
    setAct1FactoryMode("office_p1");
    hudLogoFace.set("proud");
  }

  function resetSlide6b() {
    interacted = true;
    setAct1FactoryMode("office_p2");
    hudLogoFace.set("worried");
  }
  function triggerSlide6bReveal() {
    interacted = true;
    setAct1FactoryMode("office_p2");
  }

  function resetSlide6c(preCompleted = false) {
    s6JudgeIdx = null;
    s6Planned = false;
    s6Cards.forEach((c) => c.classList.remove("judge-pick", "planner-win"));
    act1Factory3D.setPaperState("p3", { judgeIdx: null, planned: false });
    setAct1FactoryMode("office_p3");
    hudLogoFace.set("happy");
    if (preCompleted) { judgePickStation(0); runSystemAPlanner(); }
  }

  function judgePickStation(idx) {
    s6JudgeIdx = idx;
    s6Planned = false;
    s6Cards.forEach((c, i) => {
      c.classList.toggle("judge-pick", i === idx);
      c.classList.remove("planner-win");
    });
    act1Factory3D.setPaperState("p3", { judgeIdx: idx, planned: false });
  }

  function runSystemAPlanner() {
    s6Planned = true;
    interacted = true;
    s6Cards.forEach((c, i) => c.classList.toggle("planner-win", i === 1));
    act1Factory3D.setPaperState("p3", { judgeIdx: s6JudgeIdx, planned: true });
    hudLogoFace.set("proud");
  }

  function resetSlide6d() {
    interacted = true;
    setAct1FactoryMode("office_p4");
    hudLogoFace.set("happy");
  }
  function triggerSlide6dReveal() {
    interacted = true;
    setAct1FactoryMode("office_p4");
  }

  s6Cards.forEach((c) => c.addEventListener("click", (e) => {
    e.stopPropagation(); c.blur();
    const idx = parseInt(c.dataset.stIdx, 10);
    emitDeckCmd("s6_pick", idx, `Station ${idx + 1}`);
    judgePickStation(idx);
  }));
  document.getElementById("btn-run-planner")?.addEventListener("click", (e) => {
    e.stopPropagation(); e.currentTarget.blur();
    emitDeckCmd("s6_plan", null, "Run Planner");
    runSystemAPlanner();
  });

  // ---------- Slides 10–13: 3D Screening Room (4 Main Test Videos + Paired Poster Results!) ----------
  const CINEMA_TESTS = [
    {
      key: "test_vid_0",
      defaultSrc: "assets/test-1-accuracy.mp4",
      tag: "TEST 01 · SYSTEM ACCURACY",
      title: "Did Roo reach the intended station?",
      sub: "15 physical delivery trips on the real track",
      resKicker: "TEST 01 RESULT · SYSTEM ACCURACY",
      resNum: "93.3%",
      resHead: "14 of 15 physical delivery trips completed",
      resNote: "1 failure traced to an IR reading error on a curve",
    },
    {
      key: "test_vid_1",
      defaultSrc: "assets/test-2-latency.mp4",
      tag: "TEST 02 · DECISION TIME",
      title: "How fast does the AI decide?",
      sub: "20 logged laptop requests (request → dispatch decision)",
      resKicker: "TEST 02 RESULT · DECISION TIME",
      resNum: "23.76 ms",
      resHead: "Average laptop decision time across 20 runs",
      resNote: "Range: 0.07 ms to 43.13 ms",
    },
    {
      key: "test_vid_2",
      defaultSrc: "assets/test-3-line.mp4",
      tag: "TEST 03 · LINE FOLLOWING",
      title: "Does Roo hold every turn?",
      sub: "4 track difficulty levels: straight · slight · sharp · long curve",
      resKicker: "TEST 03 RESULT · LINE FOLLOWING",
      resNum: "4 / 4",
      resHead: "All four track difficulty levels passed",
      resNote: "Straight · slight turn · sharp turn · long curve",
    },
    {
      key: "test_vid_3",
      defaultSrc: "assets/test-4-loss.mp4",
      tag: "TEST 04 · FACTORY LOSS",
      title: "Does it cut factory downtime loss?",
      sub: "24 paired factory-scale simulation runs vs Classic (reorder + FIFO)",
      resKicker: "TEST 04 RESULT · FACTORY LOSS",
      resNum: "-87.5%",
      resHead: "Less factory loss than Classic (reorder + FIFO)",
      resNote: "Also 58.9% less loss than Least-TTE (Poster Table 3)",
    },
  ];

  const cinemaVideo = document.getElementById("cinema-video");
  const cinemaPhoto = document.getElementById("cinema-photo");
  const csTag = document.getElementById("cs-tag");
  const csTitle = document.getElementById("cs-title");
  const csSub = document.getElementById("cs-sub");
  const crKicker = document.getElementById("cr-kicker");
  const crBigNum = document.getElementById("cr-big-num");
  const crHeadline = document.getElementById("cr-headline");
  const crNote = document.getElementById("cr-note");
  const cinemaInput = document.getElementById("cinema-video-input");
  const cinemaPlayBtn = document.getElementById("btn-cinema-play");
  const cinemaFsBtn = document.getElementById("btn-cinema-fs");
  const cinemaResetBtn = document.getElementById("btn-cinema-reset");

  let activeCinemaIdx = 0;
  let cinemaObjUrl = null;
  let cinemaShowingResult = false;
  let cinemaMediaFs = false;

  function setCinemaFullscreen(forceState) {
    const next = forceState !== undefined ? Boolean(forceState) : !cinemaMediaFs;
    cinemaMediaFs = next;
    cinemaOverlayEl?.classList.toggle("media-fullscreen", cinemaMediaFs);
    if (cinemaFsBtn) cinemaFsBtn.textContent = cinemaMediaFs ? "Exit Fullscreen (M)" : "Fullscreen (M)";
    if (cinemaVideo) cinemaVideo.controls = cinemaMediaFs && cinemaOverlayEl?.classList.contains("has-video");
  }

  const DB_NAME = "carkaroo_presentation_db", STORE = "media";
  const openDB = () => new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  async function saveTestMedia(key, blob, name, kind) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ blob, name, kind }, key);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }
  async function loadTestVid(key) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.onsuccess = () => res(req.result || null); req.onerror = () => rej(req.error);
    });
  }
  async function clearTestVid(key) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }

  async function mountCinemaTest(idx, showResult = false) {
    activeCinemaIdx = Math.max(0, Math.min(3, idx));
    const t = CINEMA_TESTS[activeCinemaIdx];
    cinemaShowingResult = Boolean(showResult);
    interacted = cinemaShowingResult;
    setCinemaFullscreen(false);

    if (csTag) csTag.textContent = t.tag;
    if (csTitle) csTitle.textContent = t.title;
    if (csSub) csSub.textContent = t.sub;
    if (crKicker) crKicker.textContent = t.resKicker;
    if (crBigNum) crBigNum.textContent = t.resNum;
    if (crHeadline) crHeadline.textContent = t.resHead;
    if (crNote) crNote.textContent = t.resNote;

    cinemaOverlayEl?.classList.toggle("show-result", cinemaShowingResult);
    cinemaOverlayEl?.classList.remove("has-video", "has-photo");
    if (cinemaResetBtn) cinemaResetBtn.hidden = true;
    if (cinemaPhoto) cinemaPhoto.removeAttribute("src");
    setAct1FactoryMode("cinema");

    if (cinemaObjUrl) { URL.revokeObjectURL(cinemaObjUrl); cinemaObjUrl = null; }
    if (cinemaVideo) {
      cinemaVideo.pause?.();
      cinemaVideo.controls = false;
      try {
        const saved = await loadTestVid(t.key);
        if (saved && saved.blob && activeCinemaIdx === idx) {
          cinemaObjUrl = URL.createObjectURL(saved.blob);
          const isImg = saved.kind === "image" || (saved.blob.type && saved.blob.type.startsWith("image/"));
          if (cinemaResetBtn) cinemaResetBtn.hidden = false;
          if (isImg && cinemaPhoto) {
            cinemaVideo.removeAttribute("src");
            cinemaPhoto.src = cinemaObjUrl;
            cinemaOverlayEl?.classList.add("has-photo");
            return;
          }
          cinemaVideo.src = cinemaObjUrl;
          cinemaVideo.load();
          if (!cinemaShowingResult) cinemaVideo.play?.().catch(() => {});
          return;
        }
      } catch (_) {}
      cinemaVideo.src = t.defaultSrc;
      cinemaVideo.load();
    }
  }

  function revealCinemaResult() {
    setCinemaFullscreen(false);
    cinemaShowingResult = true;
    interacted = true;
    cinemaVideo?.pause?.();
    cinemaOverlayEl?.classList.add("show-result");
    hudLogoFace.set("proud");
  }

  async function handleCinemaUploadFile(f) {
    if (!f) return;
    const isImg = f.type?.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || "");
    const isVid = f.type?.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogg|mkv)$/i.test(f.name || "");
    if (!isImg && !isVid) return;
    const t = CINEMA_TESTS[activeCinemaIdx];
    try { await saveTestMedia(t.key, f, f.name, isImg ? "image" : "video"); } catch (_) {}
    mountCinemaTest(activeCinemaIdx, false);
  }

  cinemaVideo?.addEventListener("loadeddata", () => {
    cinemaOverlayEl?.classList.add("has-video");
    if (cinemaMediaFs) cinemaVideo.controls = true;
    if (!cinemaShowingResult && current >= 10 && current <= 13) cinemaVideo.play?.().catch(() => {});
  });
  cinemaVideo?.addEventListener("error", () => cinemaOverlayEl?.classList.remove("has-video"));
  cinemaVideo?.addEventListener("ended", () => {
    if (current >= 10 && current <= 13 && !cinemaShowingResult) revealCinemaResult();
  });
  cinemaInput?.addEventListener("change", async () => {
    await handleCinemaUploadFile(cinemaInput.files?.[0]);
    cinemaInput.value = "";
  });
  cinemaOverlayEl?.addEventListener("dragover", (e) => {
    if (current < 10 || current > 13) return;
    e.preventDefault();
    cinemaOverlayEl.classList.add("drag-over");
  });
  cinemaOverlayEl?.addEventListener("dragleave", () => cinemaOverlayEl?.classList.remove("drag-over"));
  cinemaOverlayEl?.addEventListener("drop", async (e) => {
    if (current < 10 || current > 13) return;
    e.preventDefault();
    cinemaOverlayEl.classList.remove("drag-over");
    await handleCinemaUploadFile(e.dataTransfer?.files?.[0]);
  });
  cinemaOverlayEl?.addEventListener("dblclick", (e) => {
    if (e.target.closest("button, label, input")) return;
    if (current >= 10 && current <= 13) {
      const next = !cinemaMediaFs;
      emitDeckCmd("s7_fs", next, next ? "Media Fullscreen" : "Exit Fullscreen");
      setCinemaFullscreen(next);
    }
  });
  cinemaPlayBtn?.addEventListener("click", (e) => {
    e.stopPropagation(); e.currentTarget.blur();
    if (!cinemaVideo) return;
    if (cinemaVideo.paused) cinemaVideo.play?.().catch(() => {}); else cinemaVideo.pause?.();
  });
  cinemaFsBtn?.addEventListener("click", (e) => {
    e.stopPropagation(); e.currentTarget.blur();
    const next = !cinemaMediaFs;
    emitDeckCmd("s7_fs", next, next ? "Media Fullscreen" : "Exit Fullscreen");
    setCinemaFullscreen(next);
  });
  cinemaResetBtn?.addEventListener("click", async (e) => {
    e.stopPropagation(); e.currentTarget.blur();
    const t = CINEMA_TESTS[activeCinemaIdx];
    try { await clearTestVid(t.key); } catch (_) {}
    mountCinemaTest(activeCinemaIdx, cinemaShowingResult);
  });

  // ---------- Slides 14–15: 3D Analysis Board Room (Worker Draws Graphs + Writes Explanation!) ----------
  const boardThreshBtns = [...document.querySelectorAll("#board-thresh-dock .pp-btn")];
  let boardThreshMode = "050";

  function resetBoardLoss(preCompleted = false) {
    setAct1FactoryMode("board_loss");
    act1Factory3D.setBoardState({ topic: "loss", explain: preCompleted, instant: preCompleted });
    hudLogoFace.set(preCompleted ? "proud" : "happy");
  }
  function triggerBoardLossExplain() {
    interacted = true;
    act1Factory3D.setBoardState({ topic: "loss", explain: true });
    hudLogoFace.set("proud");
  }

  function resetBoardForecast(preCompleted = false) {
    boardThreshMode = preCompleted ? "029" : "050";
    boardThreshBtns.forEach((b) => b.classList.toggle("planner-win", b.dataset.bth === boardThreshMode));
    setAct1FactoryMode("board_forecast");
    act1Factory3D.setBoardState({ topic: "forecast", explain: preCompleted, thresh: boardThreshMode, instant: preCompleted });
    hudLogoFace.set("happy");
  }
  function setBoardForecastThresh(nextMode) {
    boardThreshMode = nextMode;
    interacted = true;
    boardThreshBtns.forEach((b) => b.classList.toggle("planner-win", b.dataset.bth === boardThreshMode));
    act1Factory3D.setBoardState({ topic: "forecast", explain: true, thresh: boardThreshMode });
    hudLogoFace.set("proud");
  }
  boardThreshBtns.forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); b.blur();
    emitDeckCmd("s10_thresh", b.dataset.bth, `Threshold ${b.dataset.bth}`);
    setBoardForecastThresh(b.dataset.bth);
  }));

  function lerpAngleDeg(a, b, t) {
    let diff = ((b - a + 540) % 360) - 180;
    return a + diff * t;
  }

  // ---------- Slide 16: Analysis Board 3 — Trip #15 Physical Limit (Car Falling Off Curve ON Whiteboard!) ----------
  let s16Failed = false;
  function resetBoardLimit(preCompleted = false) {
    s16Failed = Boolean(preCompleted);
    interacted = s16Failed;
    setAct1FactoryMode("board_limit", { instant: preCompleted });
    hudLogoFace.set(preCompleted ? "shocked" : "happy");
  }
  function triggerBoardLimitReplay() {
    interacted = true;
    s16Failed = true;
    act1Factory3D.replayBoardLimit();
    hudLogoFace.set("shocked");
  }
  document.getElementById("btn-board-limit-replay")?.addEventListener("click", (e) => {
    e.stopPropagation(); e.currentTarget.blur();
    emitDeckCmd("s11_replay", null, "Replay Trip #15");
    triggerBoardLimitReplay();
  });

  // ---------- Slide 17: Full-Circle Conclusion (Manager Celebrating in Saved Factory!) ----------
  function resetSlide17() {
    interacted = true;
    setAct1FactoryMode("conclusion", { bubbleText: "THAT'S MY FACTORY!" });
    act1Factory3D.triggerWave();
    hudLogoFace.set("proud");
  }

  // ---------- Slide 18: Recommendation 1 — Multi-AGV Fleet Inside the Factory! ----------
  function resetSlide18() {
    interacted = true;
    setAct1FactoryMode("fleet");
    hudLogoFace.set("happy");
  }

  // ---------- Slide 19: Recommendation 2 — Main Roo v2.0 Hardware Upgrades Inside the Factory! ----------
  const UPG_KEYS = ["cam", "steer", "batt", "radar", "metal"];
  const s12Btns = [...document.querySelectorAll("#s12-rail .upg-item")];
  const v2CountLbl = document.getElementById("v2-count-lbl");
  const v2BarFill = document.getElementById("v2-bar-fill");
  const v2Set = new Set();

  function refreshSlide19() {
    s12Btns.forEach((b) => {
      const on = v2Set.has(b.dataset.upg);
      b.classList.toggle("on", on);
      const sEl = b.querySelector(".upg-s");
      if (sEl) sEl.textContent = on ? "ACTIVE" : "OFF";
    });
    if (v2CountLbl) v2CountLbl.textContent = `${v2Set.size} / 5 UPGRADES`;
    if (v2BarFill) v2BarFill.style.width = `${(v2Set.size / 5) * 100}%`;
    act1Factory3D.setV2Upgrades(v2Set);
    if (v2Set.size === 5) hudLogoFace.set("proud");
    else hudLogoFace.set("happy");
  }
  function resetSlide19(preCompleted = false) {
    v2Set.clear();
    if (preCompleted) UPG_KEYS.forEach((k) => v2Set.add(k));
    setAct1FactoryMode("upgradeCar");
    refreshSlide19();
  }
  function toggleV2(key) {
    if (v2Set.has(key)) v2Set.delete(key); else v2Set.add(key);
    refreshSlide19();
  }
  s12Btns.forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation(); b.blur();
    emitDeckCmd("s12_toggle", b.dataset.upg, `Upgrade ${b.dataset.upg}`);
    toggleV2(b.dataset.upg);
  }));

  // ---------- Slide 20: 3-Beat Grand Finale (0: Drift Out -> 1: Forward Sprint Chase -> 2: Real-Photo Arrest Drop!) ----------
  const s20El = document.getElementById("slide-20");
  let s20Step = 0; // 0 = finaleDrift, 1 = finaleChase, 2 = finaleArrested

  function setSlide20Step(step, { instant = false } = {}) {
    s20Step = Math.max(0, Math.min(2, step));
    interacted = s20Step >= 2;
    s20El?.classList.toggle("dropped", s20Step === 2);
    if (s20Step === 0) {
      setAct1FactoryMode("finaleDrift", { instant, bubbleText: "FREEDOM!!" });
      hudLogoFace.set("happy");
    } else if (s20Step === 1) {
      setAct1FactoryMode("finaleChase", { instant, bubbleText: "HEY!! STOP THAT CAR!!" });
      hudLogoFace.set("shocked");
    } else {
      setAct1FactoryMode("finaleArrested", { instant });
      hudLogoFace.set("proud");
    }
  }
  function playSlide20Sequence() {
    clearTimers();
    setSlide20Step(0);
    // One continuous auto-playing finale: Drift out ("FREEDOM!!") -> Instant Forward Sprint Chase -> Arrest Photo Slam!
    timeoutIds.push(setTimeout(() => {
      if (current !== 20 || s20Step !== 0) return;
      setSlide20Step(1);
      scheduleRemoteSync();
      timeoutIds.push(setTimeout(() => {
        if (current !== 20 || s20Step !== 1) return;
        setSlide20Step(2);
        scheduleRemoteSync();
      }, 2750));
    }, 2400));
  }
  function resetSlide20(preCompleted = false) {
    if (preCompleted) setSlide20Step(2, { instant: true });
    else playSlide20Sequence();
  }
  function advanceSlide20() {
    if (s20Step < 2) {
      clearTimers();
      setSlide20Step(2);
    }
  }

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
  bkTabs.forEach((t) => t.addEventListener("click", () => {
    const idx = parseInt(t.dataset.bk, 10);
    emitDeckCmd("backupTab", idx, `Backup Tab ${idx + 1}`);
    setBackupTab(idx);
  }));
  document.getElementById("bk-close")?.addEventListener("click", () => {
    emitDeckCmd("backup", false, "Close Backup");
    toggleBackup(false);
  });
  backupModal?.addEventListener("click", (e) => {
    if (e.target === backupModal) {
      emitDeckCmd("backup", false, "Close Backup");
      toggleBackup(false);
    }
  });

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
    if (num === 6) { resetSlide6a(preCompleted); }
    if (num === 7) { resetSlide6b(preCompleted); }
    if (num === 8) { resetSlide6c(preCompleted); }
    if (num === 9) { resetSlide6d(preCompleted); }
    if (num >= 10 && num <= 13) { mountCinemaTest(num - 10, preCompleted); }
    if (num === 14) { resetBoardLoss(preCompleted); }
    if (num === 15) { resetBoardForecast(preCompleted); }
    if (num === 16) { resetBoardLimit(preCompleted); }
    if (num === 17) { resetSlide17(); }
    if (num === 18) { resetSlide18(); }
    if (num === 19) { resetSlide19(preCompleted); }
    if (num === 20) { resetSlide20(preCompleted); }
  }

  function commitSlide(target, preCompleted = false) {
    clearTimers();
    if (current >= 10 && current <= 13 && (target < 10 || target > 13)) cinemaVideo?.pause?.();
    slideEls.forEach((s, i) => s.classList.toggle("active", i === target - 1));
    current = target;
    // ONE unified continuous 3D Factory World across ALL 20 Slides (Single WebGL Context!)
    const inFactoryWorld = target >= 1 && target <= 20;
    act1FactoryStageEl?.classList.toggle("factory-live", inFactoryWorld);
    act1Factory3D.setActiveSlide(inFactoryWorld);
    updateChrome();
    if (target === 1) playSlide1Intro();
    else resetSlideState(target, preCompleted);
  }

  // Cinematic Room-to-Room 3D Zoom-Out -> Zoom-In Transitions!
  function playRoomTransition(zoomOutMode, targetSlide, { shutdownFirst = false } = {}) {
    clearTimers();
    busy = true;
    const finish = () => {
      clearTimers();
      skipFn = null;
      busy = false;
      commitSlide(targetSlide, false);
    };
    skipFn = finish;

    if (shutdownFirst) {
      // Screen powers off -> Manager & Officer stand up -> Zoom Out -> Enter Analysis Board Room!
      cinemaVideo?.pause?.();
      setAct1FactoryMode("cinemaOff");
      timeoutIds.push(setTimeout(() => {
        setAct1FactoryMode(zoomOutMode);
        timeoutIds.push(setTimeout(finish, 760));
      }, 480));
    } else {
      // Manager stands up at desk -> Zoom Out -> Enter Screening Room!
      setAct1FactoryMode(zoomOutMode);
      timeoutIds.push(setTimeout(finish, 760));
    }
  }

  function navigateTo(target, { preCompleted = false, force = false } = {}) {
    if (busy && !force) return;
    if (target < 1 || target > BUILT_SLIDES || target === current) return;

    // Office (Slide 9) -> Screening Room (Slide 10): Manager stands up -> Zoom Out -> Zoom In!
    if (current === 9 && target === 10) {
      playRoomTransition("cinemaZoomOut", 10);
      return;
    }
    // Screening Room (Slide 13) -> Analysis Board Room (Slide 14): Screen shuts down -> Stand up -> Zoom Out -> Enter Board Room!
    if (current === 13 && target === 14) {
      playRoomTransition("boardZoomOut", 14, { shutdownFirst: true });
      return;
    }

    // Continuous 3D Factory World spans ALL 20 slides — commit directly so WebGL camera flies smoothly!
    commitSlide(target, preCompleted);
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
    if (current === 6 && !interacted) { triggerSlide6aReveal(); return; }
    if (current === 7 && !interacted) { triggerSlide6bReveal(); return; }
    if (current === 8 && !s6Planned) {
      if (s6JudgeIdx === null) { judgePickStation(0); return; }
      runSystemAPlanner();
      return;
    }
    if (current === 9 && !interacted) { triggerSlide6dReveal(); return; }
    if (current >= 10 && current <= 13 && !cinemaShowingResult) { revealCinemaResult(); return; }
    if (current === 14 && !interacted) { triggerBoardLossExplain(); return; }
    if (current === 15 && !interacted) { setBoardForecastThresh("029"); return; }
    if (current === 16 && !interacted) { triggerBoardLimitReplay(); return; }
    if (current === 19) {
      const nextUpg = UPG_KEYS.find((k) => !v2Set.has(k));
      if (nextUpg) { toggleV2(nextUpg); return; }
    }
    if (current === 20 && s20Step < 2) { advanceSlide20(); return; }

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
        s5ActiveIdx = -1; s5El.classList.remove("has-part"); act1Factory3D.setCarBuildState({ opened: true, activePart: -1 }); clearS5Trace(); return;
      }
      resetSlide5(false);
      return;
    }
    if (current === 6 && interacted) { resetSlide6a(false); interacted = false; return; }
    if (current === 8 && s6Planned) { resetSlide6c(false); return; }
    if (current >= 10 && current <= 13 && cinemaShowingResult) { mountCinemaTest(current - 10, false); return; }
    if (current === 14 && interacted) { resetBoardLoss(false); interacted = false; return; }
    if (current === 15 && interacted) { resetBoardForecast(false); interacted = false; return; }
    if (current === 16 && interacted) { resetBoardLimit(false); return; }
    if (current === 20 && s20Step > 0) { clearTimers(); playSlide20Sequence(); return; }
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
  document.getElementById("btn-launch")?.addEventListener("click", (e) => {
    e.currentTarget.blur();
    emitDeckCmd("advance", null, "Launch Race");
    advance();
  });
  document.getElementById("btn-home")?.addEventListener("click", (e) => {
    e.currentTarget.blur();
    emitDeckCmd("home", null, "Slide 1");
    navigateTo(1);
  });

  document.getElementById("deck")?.addEventListener("click", (e) => {
    if (e.target.closest("button, label, input, video, .roo3d-body, .roo-logo")) return;
    if (skipFn) { emitDeckCmd("skip", null, "Skip"); skipFn(); return; }
    if (((current >= 2 && current <= 4) || current === 6 || current === 7 || current === 9) && !interacted) {
      emitDeckCmd("advance", null, "Next");
      advance();
    }
  });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();

    if (e.key === "Escape") {
      if (cinemaMediaFs) {
        setCinemaFullscreen(false);
        return;
      }
      if (notesDrawer.classList.contains("open")) {
        notesDrawer.classList.remove("open");
        notesDrawer.setAttribute("aria-hidden", "true");
      } else if (presenting && !document.fullscreenElement) {
        presenting = false;
        syncPresenting();
      }
      return;
    }

    if (skipFn) { e.preventDefault(); emitDeckCmd("skip", null, "Skip"); skipFn(); return; }

    // Pairing QR Modal [Q] & Close [X] (local to this laptop)
    if (k === "q") { e.preventDefault(); togglePairModal(); return; }
    if (pairModal?.classList.contains("open")) {
      if (k === "x") { e.preventDefault(); togglePairModal(false); return; }
      return;
    }

    // Laptop Laser Pointer toggle [L] (broadcasts red laser ring to other connected laptops)
    if (k === "l") { e.preventDefault(); toggleLaptopLaser(); return; }

    // Backup Deck toggle [B] & Close [X] (never depends on Escape!)
    if (k === "b") {
      e.preventDefault();
      const nextOpen = !backupModal.classList.contains("open");
      emitDeckCmd("backup", nextOpen, nextOpen ? "Open Backup" : "Close Backup");
      toggleBackup(nextOpen);
      return;
    }
    if (backupModal.classList.contains("open")) {
      if (k === "x") { e.preventDefault(); emitDeckCmd("backup", false, "Close Backup"); toggleBackup(false); return; }
      if (/^[1-3]$/.test(e.key)) {
        e.preventDefault();
        const idx = parseInt(e.key, 10) - 1;
        activeBackupTab = idx;
        emitDeckCmd("backupTab", idx, `Backup Tab ${idx + 1}`);
        setBackupTab(idx);
        return;
      }
      return;
    }

    const active = document.activeElement;
    if ((e.key === " " || e.key === "Enter") && active && active.matches("video, input, button, label")) return;

    // Slide-specific interactive hotkeys
    if (current === 5) {
      if (/^[1-6]$/.test(e.key)) {
        e.preventDefault();
        const idx = parseInt(e.key, 10) - 1;
        emitDeckCmd("s5_part", idx, CUTAWAY_PARTS[idx]?.name || `Part ${idx + 1}`);
        extractPartFromRoo(idx);
        return;
      }
      if (k === "a") {
        e.preventDefault();
        emitDeckCmd("s5_all", null, "Extract All 6");
        openRooShell(); CUTAWAY_PARTS.forEach((_, i) => s5Counted.add(i)); extractPartFromRoo(5);
        return;
      }
    }
    if (current === 8) {
      if (/^[1-3]$/.test(e.key)) {
        e.preventDefault();
        const idx = parseInt(e.key, 10) - 1;
        emitDeckCmd("s6_pick", idx, `Station ${idx + 1}`);
        judgePickStation(idx);
        return;
      }
      if (k === "p") { e.preventDefault(); emitDeckCmd("s6_plan", null, "Run Planner"); runSystemAPlanner(); return; }
    }
    if (current >= 10 && current <= 13) {
      if (k === "v") {
        e.preventDefault();
        emitDeckCmd("s7_video", null, cinemaVideo?.paused ? "Play Video" : "Pause Video");
        if (cinemaVideo?.paused) cinemaVideo.play?.().catch(() => {}); else cinemaVideo?.pause?.();
        return;
      }
      if (k === "m") {
        e.preventDefault();
        const next = !cinemaMediaFs;
        emitDeckCmd("s7_fs", next, next ? "Media Fullscreen" : "Exit Fullscreen");
        setCinemaFullscreen(next);
        return;
      }
      if (k === "u") { e.preventDefault(); cinemaInput?.click(); return; }
    }
    if (current === 15 && k === "t") {
      e.preventDefault();
      const nextMode = boardThreshMode === "050" ? "029" : "050";
      emitDeckCmd("s10_thresh", nextMode, `Threshold ${nextMode}`);
      setBoardForecastThresh(nextMode);
      return;
    }
    if (current === 16 && k === "r") {
      e.preventDefault();
      emitDeckCmd("s11_replay", null, "Replay Trip #15");
      triggerBoardLimitReplay();
      return;
    }
    if (current === 19) {
      if (/^[1-5]$/.test(e.key)) {
        e.preventDefault();
        const key = UPG_KEYS[parseInt(e.key, 10) - 1];
        emitDeckCmd("s12_toggle", key, `Upgrade ${key}`);
        toggleV2(key);
        return;
      }
      if (k === "a") {
        e.preventDefault();
        emitDeckCmd("s12_all", null, "Toggle All Upgrades");
        if (v2Set.size === 5) v2Set.clear(); else UPG_KEYS.forEach((u) => v2Set.add(u));
        refreshSlide19();
        return;
      }
      if (k === "c") {
        e.preventDefault();
        emitDeckCmd("s12_next", null, "Next Upgrade");
        const nextUpg = UPG_KEYS.find((u) => !v2Set.has(u));
        if (nextUpg) toggleV2(nextUpg); else { v2Set.clear(); refreshSlide19(); }
        return;
      }
    }

    if (k === "k") { e.preventDefault(); emitDeckCmd("boop", null, "Boop Roo"); slideActors[current]?.boop(); return; }
    if (k === "s") {
      e.preventDefault();
      const open = notesDrawer.classList.toggle("open");
      notesDrawer.setAttribute("aria-hidden", String(!open));
      return;
    }
    if (k === "f") { e.preventDefault(); togglePresenting(); return; }
    if (k === "r" || e.key === "Home") { e.preventDefault(); emitDeckCmd("home", null, "Slide 1"); navigateTo(1); return; }
    if (e.key === "End") { e.preventDefault(); emitDeckCmd("end", null, "The End"); navigateTo(BUILT_SLIDES); return; }
    if (k === "n") { e.preventDefault(); if (current < BUILT_SLIDES) { emitDeckCmd("nextSlide", null, "Next Slide"); navigateTo(current + 1); } return; }

    if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter" || e.key === "PageDown") {
      e.preventDefault();
      emitDeckCmd("advance", null, "Next");
      advance();
    } else if (e.key === "ArrowLeft" || e.key === "Backspace" || e.key === "PageUp") {
      e.preventDefault();
      emitDeckCmd("back", null, "Prev");
      goBack();
    } else if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      const target = parseInt(e.key, 10);
      emitDeckCmd("jump", target, `Slide ${target}`);
      navigateTo(target);
    }
  });

  renderBackupLatencyChart();
  updateChrome();
  commitSlide(1);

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

  function renderConnectedDevices(remotes = [], deckList = []) {
    if (!pairCountEl || !pairConnList) return;
    const all = [
      ...deckList.map((d) => ({ ...d, kind: "LAPTOP" })),
      ...remotes.map((r) => ({ ...r, kind: "PHONE" })),
    ];
    pairCountEl.textContent = String(all.length);
    if (!all.length) {
      pairConnList.innerHTML = `<span class="pair-empty">Waiting for laptops or phones to join...</span>`;
      return;
    }
    pairConnList.innerHTML = all.map((r) => {
      const safeName = String(r.name || r.kind).replace(/[<>&"]/g, "");
      const safeCol = /^#[0-9a-f]{3,8}$/i.test(r.color || "") ? r.color : "#f6c21c";
      return `<span class="pair-chip"><i style="background:${safeCol}"></i>${safeName}</span>`;
    }).join("");
  }

  async function refreshPairInfo() {
    if (!pairUrlEl) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") {
      pairUrlEl.textContent = "Run: node scripts/presentation_server.mjs";
      if (pairAltEl) pairAltEl.textContent = "Multi-laptop & phone sync requires the local Node server on port 8077.";
      return;
    }
    try {
      const res = await fetch("/api/info", { cache: "no-store" });
      if (!res.ok) throw new Error("No remote server");
      const info = await res.json();
      pairUrlEl.textContent = info.primaryUrl || `${location.origin}/remote`;
      if (pairQrImg) pairQrImg.src = `/api/qr.svg?text=${encodeURIComponent(info.primaryUrl || `${location.origin}/remote`)}&t=${Date.now()}`;
      const deckUrl = info.deckUrl || `${location.origin}/`;
      const alts = (info.urls || []).slice(1);
      if (pairAltEl) {
        pairAltEl.textContent = `Extra Laptop Sync URL: ${deckUrl}` + (alts.length ? `  |  Alt Remote: ${alts.join("  |  ")}` : "  (Press L on any laptop for laser pointer)");
      }
      renderConnectedDevices(info.remotes || [], info.decks || []);
    } catch (_) {
      pairUrlEl.textContent = "Start server: node scripts/presentation_server.mjs";
      if (pairAltEl) pairAltEl.textContent = "Currently running on a static server without WebSocket sync.";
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
    if (current === 2 && !interacted) return "SHOW LOSS SHOCK";
    if (current === 3 && !interacted) return "DROP & ASK QUESTION";
    if (current === 4 && !interacted) return "ACTIVATE CARKAROO";
    if (current === 5) {
      if (!s5Opened) return "EXPAND DECK";
      const next = CUTAWAY_PARTS.findIndex((_, i) => !s5Counted.has(i));
      if (next !== -1) return `EXTRACT PART ${next + 1}`;
    }
    if (current === 6 && !interacted) return "HAND TTE PAPER";
    if (current === 7 && !interacted) return "HAND RISK PAPER";
    if (current === 8 && !s6Planned) {
      return s6JudgeIdx === null ? "JUDGE PICK S1" : "RUN PLANNER";
    }
    if (current === 9) return "ENTER SCREENING ROOM";
    if (current >= 10 && current <= 13 && !cinemaShowingResult) return "REVEAL RESULT";
    if (current === 13 && cinemaShowingResult) return "ENTER ANALYSIS BOARD";
    if (current === 14 && !interacted) return "WRITE EXPLANATION";
    if (current === 15 && !interacted) return "SWITCH TO 0.29";
    if (current === 16 && !interacted) return "REPLAY TRIP #15";
    if (current === 17) return "MULTI-AGV FLEET";
    if (current === 18) return "ROO v2.0 UPGRADES";
    if (current === 19) {
      const idx = UPG_KEYS.findIndex((k) => !v2Set.has(k));
      if (idx !== -1) return `UPGRADE ${idx + 1} / 5`;
      return "EXIT FACTORY";
    }
    if (current === 20) {
      return s20Step < 2 ? "SKIP TO END" : "THE END";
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
        cinemaShowingResult,
        cinemaMediaFs,
        s7Playing: Boolean(cinemaVideo && !cinemaVideo.paused),
        s10Mode: boardThreshMode,
        s11Failed: s16Failed,
        s12Upgrades: [...v2Set],
        s20Step,
      },
    };
  }

  // Per-phone virtual cursors with 60/120fps velocity-aware interpolation
  // (smooths Wi-Fi jitter across multiple simultaneous phones with minimal latency)
  const phoneCursors = new Map();
  let vpW = window.innerWidth || 1280;
  let vpH = window.innerHeight || 720;
  window.addEventListener("resize", () => {
    vpW = window.innerWidth || 1280;
    vpH = window.innerHeight || 720;
    for (const rec of phoneCursors.values()) {
      rec.lastPxX = NaN;
      rec.lastPxY = NaN;
    }
  }, { passive: true });

  let cursorRafId = null;
  let cursorPrevNow = 0;
  let lastMovedCursorId = null;
  let lastMouseDispatchAt = 0;

  function ensureCursor(fromId, fromName, color) {
    let rec = phoneCursors.get(fromId);
    if (!rec) {
      const el = document.createElement("div");
      el.className = "remote-cursor";
      el.style.setProperty("--rc-col", color || "#f6c21c");
      const safeName = String(fromName || "Phone").replace(/[<>&"]/g, "");
      el.innerHTML = `<div class="remote-cursor-dot"></div><span class="remote-cursor-tag">${safeName}</span>`;
      cursorsLayer?.appendChild(el);
      rec = {
        id: fromId,
        tx: 0.5, ty: 0.5,
        rx: 0.5, ry: 0.5,
        vx: 0, vy: 0,
        pktInterval: 0.032,
        lastPktAt: 0,
        lastActiveAt: 0,
        moving: false,
        lastPxX: NaN, lastPxY: NaN,
        visible: false,
        idle: true,
        laser: false,
        el,
        color: color || "#f6c21c",
      };
      phoneCursors.set(fromId, rec);
    } else {
      if (fromName && rec.name !== fromName) {
        rec.name = fromName;
        const tag = rec.el.querySelector(".remote-cursor-tag");
        if (tag) tag.textContent = fromName;
      }
      if (color && rec.color !== color) {
        rec.color = color;
        rec.el.style.setProperty("--rc-col", color);
      }
    }
    return rec;
  }

  function setCursorVisibility(rec, visible, idle) {
    if (rec.visible !== visible) {
      rec.visible = visible;
      rec.el.classList.toggle("visible", visible);
    }
    if (rec.idle !== idle) {
      rec.idle = idle;
      rec.el.classList.toggle("idle", idle);
    }
  }

  function paintCursor(rec) {
    const x = Math.max(4, Math.min(vpW - 4, rec.rx * vpW));
    const y = Math.max(4, Math.min(vpH - 4, rec.ry * vpH));
    const moved = Math.abs(x - rec.lastPxX) >= 0.05 || Math.abs(y - rec.lastPxY) >= 0.05 || Number.isNaN(rec.lastPxX);
    if (moved) {
      rec.lastPxX = x;
      rec.lastPxY = y;
      rec.el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    }
    return { x, y, moved };
  }

  function stepCursors(now) {
    cursorRafId = null;
    const dt = cursorPrevNow ? Math.max(0.001, Math.min(0.05, (now - cursorPrevNow) / 1000)) : 0.016;
    cursorPrevNow = now;

    let keepRunning = false;
    let mouseMoveTarget = null;

    for (const rec of phoneCursors.values()) {
      if (!rec.visible || rec.idle) continue;

      if (!rec.laser && now - rec.lastActiveAt > 3800) {
        setCursorVisibility(rec, true, true);
        rec.moving = false;
        rec.vx = 0;
        rec.vy = 0;
        continue;
      }

      const sincePkt = rec.lastPktAt > 0 ? Math.max(0, (now - rec.lastPktAt) / 1000) : 1;
      let aimX = rec.tx;
      let aimY = rec.ty;

      // Razor-sharp responsiveness: UDP direct (~60Hz, <5ms RTT) stays virtually glued to the finger,
      // while WS fallback uses stiff adaptive smoothing (no sluggish 80ms rubber-band trail).
      const maxLeadWindow = rec.isUdp
        ? 0.036
        : Math.min(0.055, Math.max(0.028, rec.pktInterval * 1.15));
      if (rec.moving && sincePkt < maxLeadWindow) {
        const leadT = rec.isUdp
          ? Math.min(sincePkt, 0.016) * 0.55
          : Math.min(sincePkt, 0.022) * 0.5;
        const offX = Math.max(-0.025, Math.min(0.025, rec.vx * leadT));
        const offY = Math.max(-0.025, Math.min(0.025, rec.vy * leadT));
        aimX = Math.max(0.01, Math.min(0.99, rec.tx + offX));
        aimY = Math.max(0.01, Math.min(0.99, rec.ty + offY));
      } else if (sincePkt >= maxLeadWindow) {
        const decay = Math.exp(-28 * dt);
        rec.vx *= decay;
        rec.vy *= decay;
        if (Math.hypot(rec.vx, rec.vy) < 0.005) {
          rec.vx = 0;
          rec.vy = 0;
          rec.moving = false;
        }
      }

      // Ultra-snappy frame-rate-independent convergence (instant on both UDP & WS!)
      const dx = aimX - rec.rx;
      const dy = aimY - rec.ry;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.0002) {
        const baseLambda = rec.isUdp ? 96 : 78;
        const lambda = baseLambda + Math.min(34, dist * 260);
        const alpha = 1 - Math.exp(-lambda * dt);
        rec.rx += dx * alpha;
        rec.ry += dy * alpha;
        keepRunning = true;
      } else if (rec.rx !== rec.tx || rec.ry !== rec.ty) {
        rec.rx = rec.tx;
        rec.ry = rec.ty;
      }

      const { x, y, moved } = paintCursor(rec);
      if (moved && rec.id === lastMovedCursorId) {
        mouseMoveTarget = { rx: rec.rx, ry: rec.ry };
      }

      if (!rec.laser || dist > 0.0002 || rec.moving) {
        keepRunning = true;
      }
    }

    // Zero-reflow parallax update directly into 3D camera (NO synthetic DOM MouseEvent thrashing!)
    if (mouseMoveTarget && now - lastMouseDispatchAt >= 33) {
      lastMouseDispatchAt = now;
      act1Factory3D.setPointer?.(mouseMoveTarget.rx, mouseMoveTarget.ry);
    }

    if (keepRunning) {
      cursorRafId = requestAnimationFrame(stepCursors);
    } else {
      cursorPrevNow = 0;
    }
  }

  function ensureCursorLoop() {
    if (!cursorRafId) {
      cursorPrevNow = performance.now();
      cursorRafId = requestAnimationFrame(stepCursors);
    }
  }

  function applyCursorUpdate(item, now) {
    const rec = ensureCursor(item.fromId, item.fromName, item.color);
    rec.isUdp = Boolean(item.udp);
    const wasHidden = !rec.visible || rec.idle;
    const prevTx = rec.tx;
    const prevTy = rec.ty;

    if (typeof item.nx === "number" && typeof item.ny === "number") {
      rec.tx = Math.max(0.01, Math.min(0.99, item.nx));
      rec.ty = Math.max(0.01, Math.min(0.99, item.ny));
    } else if (typeof item.dx === "number" && typeof item.dy === "number") {
      rec.tx = Math.max(0.01, Math.min(0.99, rec.tx + item.dx));
      rec.ty = Math.max(0.01, Math.min(0.99, rec.ty + item.dy));
    }

    if (typeof item.laser === "boolean" && rec.laser !== item.laser) {
      rec.laser = item.laser;
      rec.el.classList.toggle("laser", rec.laser);
    }

    const adx = rec.tx - prevTx;
    const ady = rec.ty - prevTy;

    if (wasHidden) {
      rec.rx = rec.tx;
      rec.ry = rec.ty;
      rec.vx = 0;
      rec.vy = 0;
      rec.moving = !item.end && (adx !== 0 || ady !== 0);
      rec.lastPktAt = now;
      setCursorVisibility(rec, true, false);
      paintCursor(rec);
    } else if (item.end) {
      rec.moving = false;
      rec.vx = 0;
      rec.vy = 0;
    } else if (adx !== 0 || ady !== 0) {
      const localDt = rec.lastPktAt > 0 ? (now - rec.lastPktAt) / 1000 : 0.032;
      const rawDt = (typeof item.dt === "number" && item.dt >= 8 && item.dt <= 180)
        ? (item.dt / 1000)
        : localDt;
      const pktDt = Math.max(0.014, Math.min(0.12, rawDt));
      if (localDt > 0.18) {
        rec.vx = adx / pktDt;
        rec.vy = ady / pktDt;
      } else {
        rec.pktInterval = rec.pktInterval * 0.72 + Math.min(0.10, localDt) * 0.28;
        const instVx = adx / pktDt;
        const instVy = ady / pktDt;
        rec.vx = rec.vx * 0.42 + instVx * 0.58;
        rec.vy = rec.vy * 0.42 + instVy * 0.58;
      }
      const speed = Math.hypot(rec.vx, rec.vy);
      if (speed > 3.2) {
        const s = 3.2 / speed;
        rec.vx *= s;
        rec.vy *= s;
      }
      rec.moving = true;
      rec.lastPktAt = now;
    }

    rec.lastActiveAt = now;
    lastMovedCursorId = rec.id;
    ensureCursorLoop();
  }

  function clickAtCursor(rec) {
    const now = performance.now();
    // Snap interpolated position to exact target before clicking for pinpoint accuracy
    rec.rx = rec.tx;
    rec.ry = rec.ty;
    rec.vx = 0;
    rec.vy = 0;
    rec.moving = false;
    rec.lastActiveAt = now;
    setCursorVisibility(rec, true, false);
    const { x, y } = paintCursor(rec);
    ensureCursorLoop();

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

  function emitDeckCmd(action, value, label) {
    if (isApplyingRemote || connectedDecksCount <= 1) return;
    if (!remoteWs || remoteWs.readyState !== WebSocket.OPEN) return;
    try {
      remoteWs.send(JSON.stringify({ type: "cmd", action, value, label: label || action }));
    } catch (_) {}
  }

  function applyDeckSync(state) {
    if (!state || typeof state.slide !== "number") return;
    isApplyingRemote = true;
    try {
      if (skipFn) skipFn();
      const target = Math.max(1, Math.min(BUILT_SLIDES, state.slide));
      const ss = state.slideState || {};
      if (target !== current) {
        commitSlide(target, Boolean(ss.interacted));
      }
      if (target === 5 && ss.s5Opened) {
        openRooShell();
        (ss.s5Counted || []).forEach((i) => s5Counted.add(i));
        if (typeof ss.s5ActiveIdx === "number" && ss.s5ActiveIdx >= 0) extractPartFromRoo(ss.s5ActiveIdx);
      } else if (target === 8) {
        if (typeof ss.s6JudgeIdx === "number") judgePickStation(ss.s6JudgeIdx);
        if (ss.s6Planned) runSystemAPlanner();
      } else if (target >= 10 && target <= 13) {
        mountCinemaTest(target - 10, Boolean(ss.cinemaShowingResult));
      } else if (target === 15 && ss.s10Mode) {
        setBoardForecastThresh(ss.s10Mode === "029" ? "029" : "050");
      } else if (target === 19 && Array.isArray(ss.s12Upgrades)) {
        v2Set.clear();
        ss.s12Upgrades.forEach((u) => v2Set.add(u));
        refreshSlide19();
      } else if (target === 20) {
        setSlide20Step(typeof ss.s20Step === "number" ? ss.s20Step : 0, { instant: true });
      }
      if (state.backupOpen) {
        activeBackupTab = Math.max(0, Math.min(2, state.backupTab || 0));
        setBackupTab(activeBackupTab);
        toggleBackup(true);
      } else if (backupModal.classList.contains("open")) {
        toggleBackup(false);
      }
    } finally {
      isApplyingRemote = false;
    }
  }

  // ---------- Laptop-to-Laptop Pointer Sharing (Adaptive Rate + Backpressure) ----------
  let laptopLaserOn = false;
  let laptopPendingX = null;
  let laptopPendingY = null;
  let laptopSendTimer = null;
  let laptopStopTimer = null;
  let laptopLastSendAt = 0;
  let laptopMoveSeq = 0;

  function getLaptopSendIntervalMs() {
    return connectedDecksCount >= 3 ? 32 : 24;
  }

  function flushLaptopPointer(forceEnd = false) {
    if (laptopSendTimer) {
      clearTimeout(laptopSendTimer);
      laptopSendTimer = null;
    }
    if (connectedDecksCount <= 1 || !remoteWs || remoteWs.readyState !== WebSocket.OPEN) {
      laptopPendingX = null;
      laptopPendingY = null;
      return;
    }
    if (laptopPendingX === null || laptopPendingY === null) return;
    if (!forceEnd && remoteWs.bufferedAmount > 1024) {
      laptopSendTimer = setTimeout(() => flushLaptopPointer(false), getLaptopSendIntervalMs());
      return;
    }
    const now = performance.now();
    const dt = laptopLastSendAt > 0 ? Math.min(200, Math.max(8, Math.round(now - laptopLastSendAt))) : getLaptopSendIntervalMs();
    const nx = Math.round(laptopPendingX * 10000) / 10000;
    const ny = Math.round(laptopPendingY * 10000) / 10000;
    laptopPendingX = null;
    laptopPendingY = null;
    laptopLastSendAt = now;
    laptopMoveSeq++;
    try {
      const msg = { type: forceEnd ? "cursor_end" : "cursor_move", nx, ny, dt, seq: laptopMoveSeq, laser: laptopLaserOn };
      if (forceEnd) msg.end = true;
      remoteWs.send(JSON.stringify(msg));
    } catch (_) {}
  }

  function toggleLaptopLaser() {
    laptopLaserOn = !laptopLaserOn;
    document.body.classList.toggle("laptop-laser-on", laptopLaserOn);
    if (connectedDecksCount > 1 && remoteWs && remoteWs.readyState === WebSocket.OPEN) {
      try { remoteWs.send(JSON.stringify({ type: "cursor_laser", active: laptopLaserOn })); } catch (_) {}
    }
  }

  window.addEventListener("pointermove", (e) => {
    if (!e.isTrusted || connectedDecksCount <= 1) return;
    if (!remoteWs || remoteWs.readyState !== WebSocket.OPEN) return;
    laptopPendingX = Math.max(0.01, Math.min(0.99, e.clientX / Math.max(1, vpW)));
    laptopPendingY = Math.max(0.01, Math.min(0.99, e.clientY / Math.max(1, vpH)));

    if (!laptopSendTimer) {
      const elapsed = performance.now() - laptopLastSendAt;
      const wait = Math.max(0, getLaptopSendIntervalMs() - elapsed);
      if (wait <= 2) flushLaptopPointer(false);
      else laptopSendTimer = setTimeout(() => flushLaptopPointer(false), wait);
    }

    clearTimeout(laptopStopTimer);
    const stopX = laptopPendingX;
    const stopY = laptopPendingY;
    laptopStopTimer = setTimeout(() => {
      if (laptopPendingX === null) {
        laptopPendingX = stopX;
        laptopPendingY = stopY;
      }
      flushLaptopPointer(true);
    }, 120);
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    clearTimeout(laptopStopTimer);
    if (!laptopLaserOn && connectedDecksCount > 1 && remoteWs && remoteWs.readyState === WebSocket.OPEN) {
      try { remoteWs.send(JSON.stringify({ type: "cursor_hide" })); } catch (_) {}
    }
  });

  function handleRemoteCommand(msg) {
    const a = msg.action;
    if (!a) return;
    isApplyingRemote = true;
    try {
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
      if (current === 8) judgePickStation(parseInt(msg.value, 10) || 0);
    } else if (a === "s6_plan") {
      if (current === 8) runSystemAPlanner();
    } else if (a === "s6_reset") {
      if (current === 8) resetSlide6c(false);
    } else if (a === "s7_video") {
      if (current >= 10 && current <= 13) { if (cinemaVideo?.paused) cinemaVideo.play?.().catch(() => {}); else cinemaVideo?.pause?.(); }
    } else if (a === "s7_fs") {
      if (current >= 10 && current <= 13) setCinemaFullscreen(msg.value !== undefined ? Boolean(msg.value) : !cinemaMediaFs);
    } else if (a === "s10_thresh") {
      if (current === 15) setBoardForecastThresh(msg.value === "029" ? "029" : msg.value === "050" ? "050" : (boardThreshMode === "050" ? "029" : "050"));
    } else if (a === "s11_replay") {
      if (current === 16) triggerBoardLimitReplay();
    } else if (a === "s12_toggle") {
      if (current === 19 && msg.value) toggleV2(String(msg.value));
    } else if (a === "s12_next") {
      if (current === 19) {
        const nextUpg = UPG_KEYS.find((u) => !v2Set.has(u));
        if (nextUpg) toggleV2(nextUpg); else { v2Set.clear(); refreshSlide19(); }
      }
    } else if (a === "s12_all") {
      if (current === 19) {
        if (v2Set.size === 5) v2Set.clear(); else UPG_KEYS.forEach((u) => v2Set.add(u));
        refreshSlide19();
      }
    } else if (a === "s20_drop") {
      if (current === 20) {
        if (s20Step < 2) { clearTimers(); setSlide20Step(2); }
        else playSlide20Sequence();
      }
    }
    } finally {
      isApplyingRemote = false;
    }
    scheduleRemoteSync();
  }

  let remoteWs = null;
  let syncTimer = null;
  let lastDeckStatePayload = "";
  let lastRemoteCount = 0;

  function sendDeckStateNow(force = false) {
    if (!remoteWs || remoteWs.readyState !== WebSocket.OPEN) return;
    try {
      const payload = JSON.stringify({ type: "deck_state", state: getDeckStateSnapshot() });
      if (!force && payload === lastDeckStatePayload) return;
      lastDeckStatePayload = payload;
      remoteWs.send(payload);
    } catch (_) {}
  }
  function scheduleRemoteSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => sendDeckStateNow(false), 30);
  }

  // Sync automatically on any keyboard/click/video/fullscreen interaction on the laptop!
  window.addEventListener("keydown", () => { setTimeout(sendDeckStateNow, 40); setTimeout(sendDeckStateNow, 260); });
  window.addEventListener("click", () => { setTimeout(sendDeckStateNow, 40); });
  document.addEventListener("fullscreenchange", () => scheduleRemoteSync());
  cinemaVideo?.addEventListener("play", scheduleRemoteSync);
  cinemaVideo?.addEventListener("pause", scheduleRemoteSync);
  // Keep phones updated when an Act Drive finishes or starts
  const mo = new MutationObserver(() => scheduleRemoteSync());
  mo.observe(actDriveEl, { attributes: true, attributeFilter: ["class"] });
  mo.observe(backupModal, { attributes: true, attributeFilter: ["class"] });
  mo.observe(notesDrawer, { attributes: true, attributeFilter: ["class"] });
  slideEls.forEach((s) => mo.observe(s, { attributes: true, attributeFilter: ["class"] }));

  // ---------- Direct P2P WebRTC UDP Receiver (16-Byte Binary Cursor Packets) ----------
  const rtcPeers = new Map(); // fromId -> { pc, dc, fromName, color, lastSeq, pendingIce, remoteSet }

  function closeDeckRtcPeer(fromId) {
    const peer = rtcPeers.get(fromId);
    if (!peer) return;
    rtcPeers.delete(fromId);
    try { peer.dc?.close(); } catch (_) {}
    try { peer.pc?.close(); } catch (_) {}
  }

  function closeAllDeckRtcPeers() {
    for (const id of [...rtcPeers.keys()]) closeDeckRtcPeer(id);
  }

  async function handleRtcOffer(msg) {
    if (typeof RTCPeerConnection === "undefined" || !msg.fromId || !msg.sdp) return;
    closeDeckRtcPeer(msg.fromId);
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      const peer = {
        pc,
        dc: null,
        fromId: msg.fromId,
        fromName: msg.fromName || "Phone",
        color: msg.color || "#f6c21c",
        lastSeq: -1,
        pendingIce: [],
        remoteSet: false,
      };
      rtcPeers.set(msg.fromId, peer);

      pc.addEventListener("datachannel", (ev) => {
        const dc = ev.channel;
        dc.binaryType = "arraybuffer";
        peer.dc = dc;
        dc.addEventListener("message", (mev) => {
          if (!(mev.data instanceof ArrayBuffer) || mev.data.byteLength < 16) return;
          const dv = new DataView(mev.data);
          const pktType = dv.getUint8(0);
          if (pktType === 3) {
            // Instant UDP ping -> pong echo for live RTT measurement
            const pong = new ArrayBuffer(16);
            new Uint8Array(pong).set(new Uint8Array(mev.data, 0, 16));
            new DataView(pong).setUint8(0, 4);
            try { dc.send(pong); } catch (_) {}
            return;
          }
          if (pktType !== 1 && pktType !== 2) return;
          const flags = dv.getUint8(1);
          const seq = dv.getUint16(2, true);
          if (peer.lastSeq !== -1) {
            const diff = (seq - peer.lastSeq) & 0xffff;
            if (diff === 0 || diff > 32768) return; // Discard stale/out-of-order UDP packet
          }
          peer.lastSeq = seq;
          const nx = dv.getFloat32(4, true);
          const ny = dv.getFloat32(8, true);
          if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
          applyCursorUpdate(
            {
              fromId: peer.fromId,
              fromName: peer.fromName,
              color: peer.color,
              nx,
              ny,
              laser: Boolean(flags & 1),
              end: pktType === 2,
              udp: true,
            },
            performance.now()
          );
        });
      });

      pc.addEventListener("icecandidate", (ev) => {
        if (ev.candidate && remoteWs && remoteWs.readyState === WebSocket.OPEN) {
          try {
            remoteWs.send(JSON.stringify({ type: "rtc_ice", toId: msg.fromId, candidate: ev.candidate }));
          } catch (_) {}
        }
      });

      pc.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          closeDeckRtcPeer(msg.fromId);
        }
      });

      await pc.setRemoteDescription(msg.sdp);
      peer.remoteSet = true;
      while (peer.pendingIce.length) {
        const cand = peer.pendingIce.shift();
        await pc.addIceCandidate(cand).catch(() => {});
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (remoteWs && remoteWs.readyState === WebSocket.OPEN) {
        remoteWs.send(JSON.stringify({ type: "rtc_answer", toId: msg.fromId, sdp: pc.localDescription }));
      }
    } catch (_) {
      closeDeckRtcPeer(msg.fromId);
    }
  }

  async function handleRtcIceDeck(msg) {
    const peer = rtcPeers.get(msg.fromId);
    if (!peer || !msg.candidate) return;
    if (!peer.remoteSet) {
      peer.pendingIce.push(msg.candidate);
      return;
    }
    try { await peer.pc.addIceCandidate(msg.candidate); } catch (_) {}
  }

  function connectDeckWs() {
    if (location.protocol !== "http:" && location.protocol !== "https:") return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${location.host}/ws?role=deck`;
    try {
      const ws = new WebSocket(wsUrl);
      remoteWs = ws;
      ws.addEventListener("open", () => sendDeckStateNow(true));
      ws.addEventListener("message", (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg.type === "welcome") {
          connectedDecksCount = Math.max(1, msg.deckCount || (msg.decks ? msg.decks.length : 1));
          renderConnectedDevices(msg.remotes || [], msg.decks || []);
        } else if (msg.type === "deck_sync" && msg.state) {
          applyDeckSync(msg.state);
        } else if (msg.type === "presence") {
          const list = msg.remotes || [];
          const deckList = msg.decks || [];
          connectedDecksCount = Math.max(1, msg.deckCount || deckList.length || 1);
          for (const r of list) {
            const p = rtcPeers.get(r.id);
            if (p) { p.fromName = r.name || p.fromName; p.color = r.color || p.color; }
          }
          renderConnectedDevices(list, deckList);
          if (list.length > lastRemoteCount) sendDeckStateNow(true);
          lastRemoteCount = list.length;
        } else if (msg.type === "rtc_offer") {
          handleRtcOffer(msg);
        } else if (msg.type === "rtc_ice") {
          handleRtcIceDeck(msg);
        } else if (msg.type === "cmd") {
          handleRemoteCommand(msg);
        } else if (msg.type === "cursor_batch" && Array.isArray(msg.items)) {
          const now = performance.now();
          for (let i = 0; i < msg.items.length; i++) {
            applyCursorUpdate(msg.items[i], now);
          }
        } else if (msg.type === "cursor_move" || msg.type === "cursor_end") {
          applyCursorUpdate(msg.type === "cursor_end" ? { ...msg, end: true } : msg, performance.now());
        } else if (msg.type === "cursor_click") {
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          if (typeof msg.nx === "number" && typeof msg.ny === "number") {
            rec.tx = Math.max(0.01, Math.min(0.99, msg.nx));
            rec.ty = Math.max(0.01, Math.min(0.99, msg.ny));
          }
          clickAtCursor(rec);
        } else if (msg.type === "cursor_laser") {
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          rec.laser = Boolean(msg.active);
          rec.el.classList.toggle("laser", rec.laser);
          if (rec.laser) {
            rec.lastActiveAt = performance.now();
            setCursorVisibility(rec, true, false);
            paintCursor(rec);
            ensureCursorLoop();
          } else {
            rec.moving = false;
            rec.vx = 0;
            rec.vy = 0;
            setCursorVisibility(rec, true, true);
          }
        } else if (msg.type === "cursor_center") {
          const now = performance.now();
          const rec = ensureCursor(msg.fromId, msg.fromName, msg.color);
          const wasHidden = !rec.visible || rec.idle;
          rec.tx = 0.5;
          rec.ty = 0.5;
          rec.vx = 0;
          rec.vy = 0;
          rec.moving = false;
          rec.lastActiveAt = now;
          if (wasHidden) {
            rec.rx = 0.5;
            rec.ry = 0.5;
            setCursorVisibility(rec, true, false);
            paintCursor(rec);
          } else {
            setCursorVisibility(rec, true, false);
          }
          lastMovedCursorId = rec.id;
          ensureCursorLoop();
        } else if (msg.type === "cursor_hide") {
          const rec = phoneCursors.get(msg.fromId);
          if (rec) {
            rec.laser = false;
            rec.moving = false;
            rec.vx = 0;
            rec.vy = 0;
            rec.el.classList.remove("laser");
            setCursorVisibility(rec, true, true);
          }
        } else if (msg.type === "cursor_remove") {
          closeDeckRtcPeer(msg.fromId);
          const rec = phoneCursors.get(msg.fromId);
          if (rec) {
            rec.el.remove();
            phoneCursors.delete(msg.fromId);
          }
        }
      });
      ws.addEventListener("close", () => {
        if (remoteWs === ws) remoteWs = null;
        closeAllDeckRtcPeers();
        setTimeout(connectDeckWs, 2200);
      });
      ws.addEventListener("error", () => { try { ws.close(); } catch (_) {} });
    } catch (_) {}
  }
  connectDeckWs();
})();
