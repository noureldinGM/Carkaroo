/* ==========================================================================
   CARKAROO — OPTIMIZED UNIFIED 3D FACTORY WORLD (ALL 20 SLIDES — 1 WEBGL!)
   100% Offline Three.js Engine — Zero Blank Pages, Zero Duplicate Contexts.
   Performance Optimizations (Zero Visual Quality Loss):
   - Single WebGL context for the entire 20-slide deck (no Roo3D/RooV2 dupes)
   - Smart DPR cap (<= 1.35) + antialias: crisp edges, ~55% lower GPU fill
   - On-demand / throttled shadow map updates (autoUpdate = false)
   - Lazy canvas texture rendering (papers & whiteboard draw only when entered)
   - Strict zone visibility culling (inactive rooms & fleets skipped by GPU)

   Scenes:
   - Slide 1: Exterior Yard — Real 3D Carkaroo watching factory from outside
   - Slides 2–4: Factory Floor — Manager shock, numbers, Carkaroo saves line
   - Slide 5: Real 3D Carkaroo explodes (6 parts) right on the factory floor
   - Slides 6–9: Top-down Manager's Walnut Desk — 4 crisp matte 3D papers
   - Slides 10–13: 3D Screening Room — 4 Main Test Videos + Poster Results
   - Slides 14–16: 3D Analysis Board Room — Loss Graph, Forecast Graph &
     LIVE Trip #15 Car Failure Replay right on the matte whiteboard!
   - Slide 17: Full-Circle Conclusion — Manager celebrating in his saved factory
   - Slide 18: Recommendation 1 — Multi-AGV Fleet cruising across the factory
   - Slide 19: Recommendation 2 — Main Roo v2.0 live 3D hardware upgrades on floor
   - Slide 20: 3D Grand Finale — Back outside, Roo escapes, 3D Team drops from
     above with dust shockwave + camera impact shake and chases Roo!
   ========================================================================== */
(() => {
  "use strict";

  function col(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  const CLEAN_FONT = '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------- Lightweight Procedural Textures ----------
  function makeFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#121722"; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.055)"; ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(20, 14);
    return tex;
  }

  function makeWalnutTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#3a2316"); g.addColorStop(0.5, "#4d301e"); g.addColorStop(1, "#2f1c11");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      const a = 0.04 + ((y * 31) % 10) * 0.008;
      ctx.fillStyle = y % 6 === 0 ? `rgba(14,8,4,${a})` : `rgba(148,100,62,${a * 0.65})`;
      ctx.fillRect(0, y, 256, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeHazardStripeTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#161b24"; ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = "#f6c21c";
    for (let x = -64; x < 320; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 64); ctx.lineTo(x + 18, 64); ctx.lineTo(x + 42, 0); ctx.lineTo(x + 24, 0);
      ctx.closePath(); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 1);
    return tex;
  }

  function makeStationSignTexture(label, sub) {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 96;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#101622"; ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = "rgba(246, 194, 28, 0.72)"; ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = "#ffffff"; ctx.font = `800 30px ${CLEAN_FONT}`; ctx.textAlign = "center";
    ctx.fillText(label, 128, 48);
    ctx.fillStyle = "#f6c21c"; ctx.font = `700 16px ${MONO_FONT}`;
    ctx.fillText(sub, 128, 76);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeOledTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#040812"; ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = "#10b981"; ctx.lineWidth = 4; ctx.strokeRect(4, 4, 248, 120);
    ctx.fillStyle = "#34d399"; ctx.font = `700 16px ${MONO_FONT}`; ctx.fillText("BATTERY TELEMETRY", 16, 28);
    ctx.fillStyle = "#ffffff"; ctx.font = `800 42px ${MONO_FONT}`; ctx.fillText("8.2V", 16, 76);
    ctx.fillStyle = "#f6c21c"; ctx.font = `800 34px ${MONO_FONT}`; ctx.fillText("96%", 156, 76);
    ctx.fillStyle = "#1e293b"; ctx.fillRect(16, 94, 224, 18);
    ctx.fillStyle = "#10b981"; ctx.fillRect(16, 94, 212, 18);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeWallScreenCanvas() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 288;
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    let lastDrawn = "";

    function draw(mode) {
      if (mode === lastDrawn) return;
      lastDrawn = mode;
      const ctx = c.getContext("2d");
      ctx.fillStyle = mode === "shock" ? "#19090d" : mode === "carkaroo" ? "#071812" : "#0b1220";
      ctx.fillRect(0, 0, 512, 288);
      const accent = mode === "shock" ? "#ef4444" : mode === "carkaroo" ? "#10b981" : "#38bdf8";
      ctx.strokeStyle = accent; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 496, 272);

      ctx.fillStyle = accent; ctx.font = `700 18px ${MONO_FONT}`; ctx.textAlign = "left";
      ctx.fillText(
        mode === "shock" ? "MONTHLY LOSS · ALERT" : mode === "carkaroo" ? "CARKAROO LIVE · SAVED" : "MONTHLY REPORT",
        28, 42
      );
      ctx.fillStyle = "#ffffff"; ctx.font = `800 58px ${CLEAN_FONT}`;
      ctx.fillText(mode === "shock" ? "-162,674" : mode === "carkaroo" ? "-87.5% LOSS" : "MONTH END", 28, 114);

      ctx.beginPath(); ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = mode === "shock" ? "#ef4444" : mode === "carkaroo" ? "#f6c21c" : "#38bdf8";
      if (mode === "shock") {
        ctx.moveTo(34, 152); ctx.lineTo(180, 174); ctx.lineTo(320, 226); ctx.lineTo(476, 256);
      } else if (mode === "carkaroo") {
        ctx.moveTo(34, 244); ctx.lineTo(180, 212); ctx.lineTo(320, 166); ctx.lineTo(476, 140);
      } else {
        ctx.moveTo(34, 186); ctx.lineTo(250, 182); ctx.lineTo(476, 178);
      }
      ctx.stroke();
      tex.needsUpdate = true;
    }
    draw("entry");
    return { tex, draw };
  }

  function makeTabletCanvas() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 320;
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    let lastDrawn = "";
    function draw(mode) {
      if (mode === lastDrawn) return;
      lastDrawn = mode;
      const ctx = c.getContext("2d");
      ctx.fillStyle = mode === "shock" ? "#240a10" : mode === "carkaroo" ? "#082018" : "#0e1726";
      ctx.fillRect(0, 0, 256, 320);
      const accent = mode === "shock" ? "#ef4444" : mode === "carkaroo" ? "#10b981" : "#f6c21c";
      ctx.fillStyle = accent; ctx.fillRect(0, 0, 256, 42);
      ctx.fillStyle = "#ffffff"; ctx.font = `800 34px ${CLEAN_FONT}`;
      ctx.fillText(mode === "shock" ? "-162K" : mode === "carkaroo" ? "+87.5%" : "REPORT", 16, 102);
      const bars = mode === "shock" ? [110, 95, 70, 35, 18] : mode === "carkaroo" ? [40, 62, 85, 108, 126] : [80, 78, 82, 76, 80];
      bars.forEach((h, i) => {
        ctx.fillStyle = i >= 3 ? accent : "rgba(255,255,255,0.28)";
        ctx.fillRect(22 + i * 44, 270 - h, 28, h);
      });
      tex.needsUpdate = true;
    }
    draw("entry");
    return { tex, draw };
  }

  // ---------- LAZY-RENDERED MATTE 3D DESK PAPERS (768x960 — Fast Startup, Crisp Quality!) ----------
  function createDeskPaperSheet(type) {
    const c = document.createElement("canvas");
    c.width = 768; c.height = 960;
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    let renderedOnce = false;

    function drawBase(ctx, numTag, heading) {
      ctx.fillStyle = "#e8e2d5"; ctx.fillRect(0, 0, 1024, 1280);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.14)"; ctx.lineWidth = 3; ctx.strokeRect(42, 42, 940, 1196);
      ctx.fillStyle = "#d97706"; ctx.fillRect(76, 86, 84, 10);
      ctx.fillStyle = "#334155"; ctx.font = `700 28px ${MONO_FONT}`; ctx.textAlign = "left";
      ctx.fillText(numTag, 180, 101);
      ctx.fillStyle = "#090d16"; ctx.font = `800 66px ${CLEAN_FONT}`;
      ctx.fillText(heading, 76, 206);
      ctx.fillStyle = "rgba(15, 23, 42, 0.18)"; ctx.fillRect(76, 246, 872, 3);
    }

    function draw(state = {}) {
      renderedOnce = true;
      const ctx = c.getContext("2d");
      ctx.save();
      ctx.setTransform(0.75, 0, 0, 0.75, 0, 0); // Draw in exact 1024x1280 layout onto fast 768x960 canvas!
      ctx.clearRect(0, 0, 1024, 1280);

      if (type === "p1") {
        drawBase(ctx, "01 · TIME TO EMPTY", "How long will it last?");
        roundedRect(ctx, 76, 304, 412, 196, 24); ctx.fillStyle = "#ded7c8"; ctx.fill();
        ctx.fillStyle = "#475569"; ctx.font = `700 28px ${CLEAN_FONT}`; ctx.fillText("Station A", 116, 362);
        ctx.fillStyle = "#0f172a"; ctx.font = `800 76px ${CLEAN_FONT}`; ctx.fillText("20 units", 116, 456);

        roundedRect(ctx, 536, 304, 412, 196, 24); ctx.fillStyle = "#ded7c8"; ctx.fill();
        ctx.fillStyle = "#475569"; ctx.font = `700 28px ${CLEAN_FONT}`; ctx.fillText("Station B", 576, 362);
        ctx.fillStyle = "#0f172a"; ctx.font = `800 76px ${CLEAN_FONT}`; ctx.fillText("40 units", 576, 456);

        ctx.fillStyle = "#475569"; ctx.font = `700 38px ${MONO_FONT}`; ctx.textAlign = "center";
        ctx.fillText("TTE  =  Stock / Rate", 512, 594);
        ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(270, 584); ctx.lineTo(754, 584); ctx.stroke();
        ctx.fillStyle = "#dc2626"; ctx.font = `700 28px ${CLEAN_FONT}`; ctx.fillText("Rate changes.", 512, 646);
        ctx.fillStyle = "#0f172a"; ctx.font = `800 54px ${CLEAN_FONT}`; ctx.fillText("↓", 512, 728);
        ctx.fillStyle = "#0f172a"; ctx.font = `800 34px ${CLEAN_FONT}`; ctx.fillText("ML Quantile Forecast", 512, 796);

        roundedRect(ctx, 130, 886, 764, 24, 12); ctx.fillStyle = "#d1c9b8"; ctx.fill();
        const grad = ctx.createLinearGradient(170, 0, 850, 0);
        grad.addColorStop(0, "#dc2626"); grad.addColorStop(0.5, "#d97706"); grad.addColorStop(1, "#059669");
        roundedRect(ctx, 170, 886, 684, 24, 12); ctx.fillStyle = grad; ctx.fill();

        [
          { x: 190, tag: "P20", val: "8 min", col: "#b91c1c" },
          { x: 512, tag: "P50", val: "12 min", col: "#b45309" },
          { x: 834, tag: "P80", val: "17 min", col: "#047857" },
        ].forEach((p, idx) => {
          ctx.beginPath(); ctx.arc(p.x, 898, idx === 1 ? 30 : 22, 0, Math.PI * 2);
          ctx.fillStyle = p.col; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = "#e8e2d5"; ctx.stroke();
          ctx.fillStyle = p.col; ctx.font = `800 32px ${MONO_FONT}`; ctx.fillText(p.tag, p.x, 982);
          ctx.fillStyle = "#0f172a"; ctx.font = `800 ${idx === 1 ? 66 : 52}px ${CLEAN_FONT}`; ctx.fillText(p.val, p.x, 1058);
        });
        ctx.fillStyle = "#475569"; ctx.font = `700 26px ${CLEAN_FONT}`;
        ctx.fillText("Uncertainty range  ·  Illustrative", 512, 1170);
      } else if (type === "p2") {
        drawBase(ctx, "02 · SHORTAGE RISK", "Before Roo arrives?");
        ctx.fillStyle = "#334155"; ctx.font = `700 32px ${CLEAN_FONT}`; ctx.fillText("Time to Empty (TTE)", 76, 340);
        roundedRect(ctx, 76, 366, 520, 64, 16); ctx.fillStyle = "#dc2626"; ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.font = `800 36px ${CLEAN_FONT}`; ctx.fillText("10 min", 106, 411);

        ctx.fillStyle = "#334155"; ctx.font = `700 32px ${CLEAN_FONT}`; ctx.fillText("Robot Travel (ETA)", 76, 504);
        roundedRect(ctx, 76, 530, 780, 64, 16); ctx.fillStyle = "#d97706"; ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.font = `800 36px ${CLEAN_FONT}`; ctx.fillText("15 min", 106, 575);

        roundedRect(ctx, 186, 666, 652, 92, 46); ctx.fillStyle = "#f9dede"; ctx.fill();
        ctx.strokeStyle = "#b91c1c"; ctx.lineWidth = 5; ctx.stroke();
        ctx.fillStyle = "#991b1b"; ctx.font = `800 42px ${MONO_FONT}`; ctx.textAlign = "center";
        ctx.fillText("TTE < ETA  →  SHORTAGE", 512, 726);
        ctx.fillStyle = "#0f172a"; ctx.font = `800 54px ${CLEAN_FONT}`; ctx.fillText("↓", 512, 830);

        [
          { x: 286, val: "0.85", lbl: "High Risk", col: "#b91c1c", bg: "#f7e0e0" },
          { x: 738, val: "0.20", lbl: "Low Risk", col: "#047857", bg: "#daf2e7" },
        ].forEach((d) => {
          roundedRect(ctx, d.x - 186, 876, 372, 244, 28); ctx.fillStyle = d.bg; ctx.fill();
          ctx.strokeStyle = d.col; ctx.lineWidth = 5; ctx.stroke();
          ctx.fillStyle = d.col; ctx.font = `800 94px ${CLEAN_FONT}`; ctx.fillText(d.val, d.x, 1004);
          ctx.fillStyle = "#0f172a"; ctx.font = `700 34px ${CLEAN_FONT}`; ctx.fillText(d.lbl, d.x, 1072);
        });
      } else if (type === "p3") {
        drawBase(ctx, "03 · OPTIMIZATION PLANNER", "Which station first?");
        roundedRect(ctx, 76, 296, 872, 96, 22); ctx.fillStyle = "#0f172a"; ctx.fill();
        ctx.fillStyle = "#f6c21c"; ctx.font = `800 38px ${MONO_FONT}`; ctx.textAlign = "center";
        ctx.fillText("0.3·P20  +  0.4·P50  +  0.3·P80", 512, 358);
        ctx.fillStyle = "#334155"; ctx.font = `700 30px ${CLEAN_FONT}`;
        ctx.fillText("+ Travel Time + Interruption Cost  →  Expected Loss", 512, 456);

        const planned = Boolean(state.planned);
        const judgeIdx = state.judgeIdx;
        [
          { name: "S1", loss: "420", sub: "Closest", idx: 0, x: 76 },
          { name: "S2", loss: "1,260", sub: "3× Bottleneck", idx: 1, x: 376 },
          { name: "S3", loss: "210", sub: "Low Cost", idx: 2, x: 676 },
        ].forEach((st) => {
          const isWin = planned && st.idx === 1;
          const isJudge = !planned && judgeIdx === st.idx;
          roundedRect(ctx, st.x, 514, 272, 330, 26);
          ctx.fillStyle = isWin ? "#f8e4a8" : isJudge ? "#d2ecfa" : "#ded7c8"; ctx.fill();
          ctx.strokeStyle = isWin ? "#b45309" : isJudge ? "#0284c7" : "#94a3b8"; ctx.lineWidth = isWin || isJudge ? 8 : 3; ctx.stroke();
          ctx.fillStyle = "#0f172a"; ctx.font = `800 58px ${CLEAN_FONT}`; ctx.fillText(st.name, st.x + 136, 608);
          ctx.fillStyle = st.idx === 1 ? "#b91c1c" : "#1e293b"; ctx.font = `800 56px ${CLEAN_FONT}`; ctx.fillText(st.loss, st.x + 136, 696);
          ctx.fillStyle = "#334155"; ctx.font = `700 26px ${CLEAN_FONT}`; ctx.fillText(st.sub, st.x + 136, 754);
          if (isWin) {
            roundedRect(ctx, st.x + 42, 774, 188, 52, 12); ctx.fillStyle = "#b45309"; ctx.fill();
            ctx.fillStyle = "#ffffff"; ctx.font = `800 28px ${MONO_FONT}`; ctx.fillText("FIRST", st.x + 136, 810);
          }
        });
        ctx.fillStyle = "#0f172a"; ctx.font = `800 32px ${CLEAN_FONT}`;
        ctx.fillText("When?   +   Risk?   →   Min Loss   →   Dispatch", 512, 974);
        roundedRect(ctx, 180, 1044, 664, 90, 20);
        ctx.fillStyle = planned ? "#daf2e7" : "#ded7c8"; ctx.fill();
        ctx.strokeStyle = planned ? "#047857" : "#94a3b8"; ctx.lineWidth = 4; ctx.stroke();
        ctx.fillStyle = planned ? "#065f46" : "#334155"; ctx.font = `800 32px ${CLEAN_FONT}`;
        ctx.fillText(planned ? "Selected: Station 2 (Lowest Total Loss)" : "Pick 1, 2, or 3  —  then run Planner", 512, 1100);
      } else {
        drawBase(ctx, "04 · TRAINING DATA", "How did we train it?");
        ctx.textAlign = "center";
        roundedRect(ctx, 76, 314, 412, 260, 28); ctx.fillStyle = "#ded7c8"; ctx.fill();
        ctx.fillStyle = "#0f172a"; ctx.font = `800 112px ${CLEAN_FONT}`; ctx.fillText("9,256", 282, 464);
        ctx.fillStyle = "#334155"; ctx.font = `700 32px ${CLEAN_FONT}`; ctx.fillText("Data Records", 282, 530);

        roundedRect(ctx, 536, 314, 412, 260, 28); ctx.fillStyle = "#ded7c8"; ctx.fill();
        ctx.fillStyle = "#0f172a"; ctx.font = `800 112px ${CLEAN_FONT}`; ctx.fillText("1,157", 742, 464);
        ctx.fillStyle = "#334155"; ctx.font = `700 32px ${CLEAN_FONT}`; ctx.fillText("Simulated Histories", 742, 530);

        ctx.fillStyle = "#475569"; ctx.font = `700 30px ${CLEAN_FONT}`;
        ctx.fillText("Demand spikes · Shifts · Noise · Delays", 512, 668);

        ctx.textAlign = "left"; ctx.fillStyle = "#334155"; ctx.font = `800 28px ${MONO_FONT}`;
        ctx.fillText("SPLIT BY COMPLETE SIMULATION HISTORY", 76, 792);

        roundedRect(ctx, 76, 826, 594, 116, 18); ctx.fillStyle = "#059669"; ctx.fill();
        roundedRect(ctx, 682, 826, 128, 116, 18); ctx.fillStyle = "#d97706"; ctx.fill();
        roundedRect(ctx, 822, 826, 126, 116, 18); ctx.fillStyle = "#0284c7"; ctx.fill();

        ctx.textAlign = "center"; ctx.fillStyle = "#ffffff"; ctx.font = `800 40px ${CLEAN_FONT}`;
        ctx.fillText("70% Train", 373, 898); ctx.fillText("15%", 746, 898); ctx.fillText("15%", 885, 898);
        ctx.fillStyle = "#334155"; ctx.font = `700 28px ${CLEAN_FONT}`;
        ctx.fillText("Validation", 746, 988); ctx.fillText("Test", 885, 988);
        ctx.fillStyle = "#0f172a"; ctx.font = `800 34px ${CLEAN_FONT}`;
        ctx.fillText("Zero data leakage across histories.", 512, 1138);
      }

      ctx.restore();
      tex.needsUpdate = true;
    }

    return { tex, draw, ensure: () => { if (!renderedOnce) draw({}); } };
  }

  // ---------- LIVE ANIMATED ANALYSIS WHITEBOARD CANVAS (SLIDES 14, 15, AND 16 TRIP #15 REPLAY!) ----------
  function createAnalysisBoardCanvas() {
    const c = document.createElement("canvas");
    c.width = 1280; c.height = 750;
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;

    const RISK_MODELS = [
      { name: "Stock/Rate", acc: 85.5, rec: 76.9 },
      { name: "Planned-Use", acc: 89.0, rec: 80.2 },
      { name: "LogReg", acc: 90.6, rec: 90.4 },
      { name: "Carkaroo 0.50", acc: 90.9, rec: 90.4, key: "050" },
      { name: "Carkaroo 0.29", acc: 86.7, rec: 96.3, key: "029" },
    ];

    // Smooth curve evaluator for Trip #15 failure replay right on the whiteboard!
    function tripPoint(u) {
      // 0..0.55 follows green curved track; 0.55..1.0 veers off into red deviation!
      if (u <= 0.55) {
        const t = u / 0.55;
        const x = 130 + t * 420;
        const y = 468 - Math.pow(t, 1.55) * 140;
        const ang = Math.atan2(-140 * 1.55 * Math.pow(Math.max(0.01, t), 0.55), 420);
        return { x, y, ang };
      }
      const t = (u - 0.55) / 0.45;
      const x = 550 + t * 255;
      const y = 328 + Math.pow(t, 1.35) * 186;
      const ang = Math.atan2(186 * 1.35 * Math.pow(Math.max(0.01, t), 0.35), 255);
      return { x, y, ang };
    }

    function draw(topic, drawProgress = 1, explainProgress = 0, threshMode = "050", limitProg = 0) {
      const ctx = c.getContext("2d");
      ctx.save();
      ctx.setTransform(1280 / 1536, 0, 0, 750 / 900, 0, 0);

      ctx.fillStyle = "#e7e4dc"; ctx.fillRect(0, 0, 1536, 900);
      ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
      for (let gx = 48; gx < 1500; gx += 48) {
        for (let gy = 48; gy < 860; gy += 48) ctx.fillRect(gx, gy, 3, 3);
      }

      const p = Math.max(0, Math.min(1, drawProgress));
      const ep = Math.max(0, Math.min(1, explainProgress));

      if (topic === "loss") {
        ctx.fillStyle = "#0f172a"; ctx.font = `800 54px ${CLEAN_FONT}`; ctx.textAlign = "left";
        ctx.fillText("Factory Production Loss  (24 Simulated Runs)", 64, 96);
        ctx.fillStyle = "#475569"; ctx.font = `700 24px ${MONO_FONT}`;
        ctx.fillText("LOSS AVOIDED VS. CLASSIC REORDER + FIFO  ·  POSTER TABLE 3", 64, 138);

        [
          { lbl: "Classic (FIFO)", pct: 0.0, loss: "162,674 loss", col: "#64748b" },
          { lbl: "Nearest Station", pct: 51.8, loss: "78,377 loss", col: "#475569" },
          { lbl: "Least TTE First", pct: 69.6, loss: "49,524 loss", col: "#334155" },
          { lbl: "Planner + Naive", pct: 77.7, loss: "36,196 loss", col: "#0284c7" },
          { lbl: "Carkaroo (ML + Planner)", pct: 87.5, loss: "20,347 loss", col: "#d97706", hero: true },
        ].forEach((r, i) => {
          const y = 200 + i * 84;
          const rowP = Math.max(0, Math.min(1, (p * 5) - i * 0.65));
          const barW = Math.max(12, (r.pct / 100) * 820 * rowP);

          ctx.fillStyle = r.hero ? "#0f172a" : "#334155";
          ctx.font = `${r.hero ? 800 : 700} 28px ${CLEAN_FONT}`; ctx.textAlign = "left";
          ctx.fillText(r.lbl, 64, y + 36);
          roundedRect(ctx, 410, y, 820, 52, 12); ctx.fillStyle = "#d5d0c3"; ctx.fill();
          roundedRect(ctx, 410, y, barW, 52, 12); ctx.fillStyle = r.col; ctx.fill();

          if (rowP > 0.25) {
            ctx.fillStyle = r.hero ? "#b45309" : "#0f172a"; ctx.font = `800 32px ${MONO_FONT}`;
            ctx.fillText(`-${r.pct.toFixed(1)}%`, 1254, y + 34);
            ctx.fillStyle = "#475569"; ctx.font = `700 20px ${MONO_FONT}`;
            ctx.fillText(r.loss, 1254, y + 58);
          }
        });

        ctx.strokeStyle = "rgba(15, 23, 42, 0.22)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(64, 658); ctx.lineTo(1472, 658); ctx.stroke();

        const fullLine1 = "Carkaroo cuts simulated factory loss by 87.5% vs. Classic (162,674 → 20,347)";
        const fullLine2 = "and reduces loss by an extra 58.9% compared to Least-TTE by weighing interruption cost.";
        const vis1 = fullLine1.slice(0, Math.round(fullLine1.length * Math.min(1, ep * 1.8)));
        const vis2 = ep > 0.45 ? fullLine2.slice(0, Math.round(fullLine2.length * Math.min(1, (ep - 0.45) / 0.55))) : "";

        ctx.fillStyle = "#b45309"; ctx.font = `800 22px ${MONO_FONT}`; ctx.fillText("ANALYSIS NOTE:", 64, 704);
        ctx.fillStyle = "#0f172a"; ctx.font = `700 32px ${CLEAN_FONT}`;
        ctx.fillText(vis1, 64, 758); ctx.fillText(vis2, 64, 808);
      } else if (topic === "forecast") {
        ctx.fillStyle = "#0f172a"; ctx.font = `800 52px ${CLEAN_FONT}`; ctx.textAlign = "left";
        ctx.fillText("Model Forecast & Risk Analysis", 64, 92);

        ctx.fillStyle = "#334155"; ctx.font = `800 24px ${MONO_FONT}`;
        ctx.fillText("TTE ERROR (MdAPE · LOWER = BETTER)", 64, 152);
        ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(64, 560); ctx.lineTo(540, 560); ctx.stroke();

        const h1 = 310 * Math.min(1, p * 1.5);
        const h2 = 176 * Math.max(0, Math.min(1, (p - 0.2) * 1.5));
        roundedRect(ctx, 118, 560 - h1, 140, h1, 14); ctx.fillStyle = "#475569"; ctx.fill();
        roundedRect(ctx, 336, 560 - h2, 140, h2, 14); ctx.fillStyle = "#d97706"; ctx.fill();

        ctx.textAlign = "center";
        if (p > 0.3) {
          ctx.fillStyle = "#334155"; ctx.font = `800 54px ${CLEAN_FONT}`; ctx.fillText("44%", 188, 540 - h1);
          ctx.fillStyle = "#b45309"; ctx.font = `800 58px ${CLEAN_FONT}`; ctx.fillText("25%", 406, 540 - h2);
        }
        ctx.fillStyle = "#334155"; ctx.font = `800 24px ${MONO_FONT}`; ctx.fillText("FORMULA", 188, 602);
        ctx.fillStyle = "#b45309"; ctx.fillText("CARKAROO", 406, 602);

        ctx.textAlign = "left"; ctx.fillStyle = "#334155"; ctx.font = `800 24px ${MONO_FONT}`;
        ctx.fillText(`SHORTAGE-RISK CLASSIFIER  ·  THRESHOLD ${threshMode === "029" ? "0.29 (ALARM)" : "0.50 (DEFAULT)"}`, 610, 152);
        ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(610, 560); ctx.lineTo(1472, 560); ctx.stroke();

        RISK_MODELS.forEach((m, idx) => {
          const cx = 685 + idx * 168;
          const isActive = m.key === threshMode;
          const mp = Math.max(0, Math.min(1, p * 2.2 - idx * 0.2));
          const accH = ((m.acc - 65) / 35) * 340 * mp;
          const recH = ((m.rec - 65) / 35) * 340 * mp;

          roundedRect(ctx, cx - 44, 560 - accH, 38, accH, 8); ctx.fillStyle = isActive ? "#0284c7" : "#64748b"; ctx.fill();
          roundedRect(ctx, cx + 4, 560 - recH, 38, recH, 8); ctx.fillStyle = isActive ? "#d97706" : "#94a3b8"; ctx.fill();

          ctx.textAlign = "center";
          if (mp > 0.5) {
            ctx.fillStyle = isActive ? "#0f172a" : "#475569"; ctx.font = `800 20px ${MONO_FONT}`;
            ctx.fillText(`${m.rec.toFixed(1)}%`, cx + 23, 548 - recH);
          }
          ctx.fillStyle = isActive ? "#b45309" : "#334155"; ctx.font = `${isActive ? 800 : 700} 20px ${CLEAN_FONT}`;
          ctx.fillText(m.name, cx, 602);
        });

        ctx.textAlign = "left";
        ctx.fillStyle = "#0284c7"; ctx.fillRect(1140, 192, 22, 22);
        ctx.fillStyle = "#334155"; ctx.font = `700 22px ${CLEAN_FONT}`; ctx.fillText("Accuracy", 1172, 211);
        ctx.fillStyle = "#d97706"; ctx.fillRect(1306, 192, 22, 22);
        ctx.fillStyle = "#334155"; ctx.fillText("Recall", 1338, 211);

        ctx.strokeStyle = "rgba(15, 23, 42, 0.22)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(64, 658); ctx.lineTo(1472, 658); ctx.stroke();

        const fullLine1 = "ML cuts TTE error nearly in half (44% → 25% MdAPE) compared to Stock / Rate.";
        const fullLine2 = threshMode === "029"
          ? "At 0.29 alarm: Recall jumps to 96.3% (Precision 78.5%, Accuracy 86.7%)."
          : "At 0.50 default: 90.9% Accuracy, 90.4% Recall, 89.3% Precision.";
        const vis1 = fullLine1.slice(0, Math.round(fullLine1.length * Math.min(1, ep * 1.8)));
        const vis2 = ep > 0.45 ? fullLine2.slice(0, Math.round(fullLine2.length * Math.min(1, (ep - 0.45) / 0.55))) : "";

        ctx.fillStyle = "#b45309"; ctx.font = `800 22px ${MONO_FONT}`; ctx.fillText("ANALYSIS NOTE:", 64, 704);
        ctx.fillStyle = "#0f172a"; ctx.font = `700 31px ${CLEAN_FONT}`;
        ctx.fillText(vis1, 64, 758); ctx.fillText(vis2, 64, 808);
      } else {
        // GRAPH 3 (SLIDE 16 ON THE BOARD): TRIP #15 PHYSICAL LIMIT + LIVE CAR FALLING OFF TRACK!
        ctx.fillStyle = "#0f172a"; ctx.font = `800 52px ${CLEAN_FONT}`; ctx.textAlign = "left";
        ctx.fillText("Physical Limit Analysis  ·  Trip #15 Failure", 64, 92);
        ctx.fillStyle = "#b91c1c"; ctx.font = `800 24px ${MONO_FONT}`;
        ctx.fillText("14 / 15 REAL TRIPS SUCCEEDED (93.3%)  ·  1 IR MISREAD ON CURVE", 64, 134);

        // Left: Live Track Replay Diagram right on the Whiteboard!
        roundedRect(ctx, 64, 168, 920, 456, 22);
        ctx.fillStyle = "#d9d4c7"; ctx.fill();
        ctx.strokeStyle = "rgba(15,23,42,0.18)"; ctx.lineWidth = 3; ctx.stroke();

        // Intended green curved track
        ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 44; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(130, 468); ctx.quadraticCurveTo(460, 460, 560, 322); ctx.quadraticCurveTo(640, 224, 845, 224); ctx.stroke();
        ctx.strokeStyle = "#10b981"; ctx.lineWidth = 8; ctx.setLineDash([16, 12]);
        ctx.beginPath(); ctx.moveTo(130, 468); ctx.quadraticCurveTo(460, 460, 560, 322); ctx.quadraticCurveTo(640, 224, 845, 224); ctx.stroke();
        ctx.setLineDash([]);

        // Target Station box
        roundedRect(ctx, 820, 184, 132, 78, 12); ctx.fillStyle = "#0f172a"; ctx.fill();
        ctx.strokeStyle = "#10b981"; ctx.lineWidth = 4; ctx.stroke();
        ctx.fillStyle = "#10b981"; ctx.font = `800 24px ${MONO_FONT}`; ctx.textAlign = "center";
        ctx.fillText("TARGET", 886, 232);

        // Red IR Glare Zone
        ctx.beginPath(); ctx.arc(550, 328, 52, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(220, 38, 38, 0.18)"; ctx.fill();
        ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 4; ctx.setLineDash([10, 8]); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = "#b91c1c"; ctx.font = `800 20px ${MONO_FONT}`;
        ctx.fillText("WRONG IR READING", 550, 260);

        const hasFailed = limitProg >= 0.55;
        if (hasFailed) {
          // Red dashed deviation path where Roo falls off the tape!
          ctx.strokeStyle = "#dc2626"; ctx.lineWidth = 7; ctx.setLineDash([12, 10]);
          ctx.beginPath(); ctx.moveTo(550, 328); ctx.quadraticCurveTo(690, 410, 805, 514); ctx.stroke();
          ctx.setLineDash([]);
        }

        // Alert badge inside diagram
        roundedRect(ctx, 92, 192, 340, 46, 10);
        ctx.fillStyle = hasFailed ? "#b91c1c" : "#047857"; ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.font = `800 20px ${MONO_FONT}`; ctx.textAlign = "center";
        ctx.fillText(hasFailed ? "ALERT · RESTART REQUIRED" : "TRIP #15 · REPLAYING", 262, 222);

        // Live Animated Mini Roo Car driving on the Whiteboard & falling off the curve!
        const carPt = tripPoint(limitProg);
        ctx.save();
        ctx.translate(carPt.x, carPt.y);
        ctx.rotate(carPt.ang);
        // Emerald green 4WD car icon drawn crisp top-down
        roundedRect(ctx, -38, -24, 76, 48, 10); ctx.fillStyle = "#00a642"; ctx.fill();
        ctx.strokeStyle = "#090b10"; ctx.lineWidth = 4; ctx.stroke();
        // 4 Yellow wheels
        ctx.fillStyle = "#f59e0b";
        [[-26, -31], [10, -31], [-26, 21], [10, 21]].forEach(([wx, wy]) => {
          roundedRect(ctx, wx, wy, 20, 10, 3); ctx.fill();
        });
        // Front headlights
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(34, -15, 6, 10); ctx.fillRect(34, 5, 6, 10);
        ctx.restore();

        // Right: 14 / 15 Ratio + 15 Trip Dots Grid
        ctx.textAlign = "left";
        ctx.fillStyle = "#0f172a"; ctx.font = `800 84px ${CLEAN_FONT}`;
        ctx.fillText("14 / 15", 1024, 256);
        ctx.fillStyle = "#047857"; ctx.font = `800 34px ${MONO_FONT}`;
        ctx.fillText("93.3% ACCURACY", 1024, 304);

        for (let i = 0; i < 15; i++) {
          const colIdx = i % 5, rowIdx = Math.floor(i / 5);
          const bx = 1024 + colIdx * 86, by = 342 + rowIdx * 78;
          const isFail = i === 14;
          roundedRect(ctx, bx, by, 70, 62, 12);
          ctx.fillStyle = isFail ? "#dc2626" : "#059669"; ctx.fill();
          ctx.fillStyle = "#ffffff"; ctx.font = `800 28px ${MONO_FONT}`; ctx.textAlign = "center";
          ctx.fillText(isFail ? "X" : String(i + 1), bx + 35, by + 41);
        }

        // Written explanation underneath on the whiteboard!
        ctx.textAlign = "left";
        ctx.strokeStyle = "rgba(15, 23, 42, 0.22)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(64, 658); ctx.lineTo(1472, 658); ctx.stroke();

        const fullLine1 = "Wrong IR reading on a curve mislocalized Roo, sending it off the tape (Trip #15).";
        const fullLine2 = "This physical IR limit directly drives our Camera Vision upgrade in Roo v2.0.";
        const vis1 = fullLine1.slice(0, Math.round(fullLine1.length * Math.min(1, ep * 1.8)));
        const vis2 = ep > 0.45 ? fullLine2.slice(0, Math.round(fullLine2.length * Math.min(1, (ep - 0.45) / 0.55))) : "";

        ctx.fillStyle = "#b91c1c"; ctx.font = `800 22px ${MONO_FONT}`; ctx.fillText("LIMITATION NOTE:", 64, 704);
        ctx.fillStyle = "#0f172a"; ctx.font = `700 31px ${CLEAN_FONT}`;
        ctx.fillText(vis1, 64, 758); ctx.fillText(vis2, 64, 808);
      }

      ctx.restore();
      tex.needsUpdate = true;
    }

    return { tex, draw };
  }

  // ---------- Enhanced Sculpted 3D Character Builder ----------
  function buildSculptedPerson({ jacketHex, tieHex, vestStripes = false, hardHat = false, hairHex = 0x1e293b, seated = false }) {
    const root = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: col(0xebb894), roughness: 0.56 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: col(jacketHex), roughness: 0.58, metalness: 0.08 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: col(0x111827), roughness: 0.72 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: col(0xf8fafc), roughness: 0.50 });
    const tieMat = new THREE.MeshStandardMaterial({ color: col(tieHex), roughness: 0.42 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: col(0x090b10), roughness: 0.40 });
    const hairMat = new THREE.MeshStandardMaterial({ color: col(hairHex), roughness: 0.65 });
    const hatMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.25, metalness: 0.14 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: col(0x0f172a), roughness: 0.18 });
    const browMat = new THREE.MeshStandardMaterial({ color: col(0x1e293b), roughness: 0.5 });

    const legs = [];
    if (seated) {
      [-0.14, 0.14].forEach((x) => {
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.46, 10), pantsMat);
        thigh.rotation.x = Math.PI / 2; thigh.position.set(x, 0.56, 0.18); root.add(thigh);
        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.065, 0.52, 10), pantsMat);
        shin.position.set(x, 0.28, 0.36); root.add(shin);
      });
    } else {
      [-0.14, 0.14].forEach((x) => {
        const legPivot = new THREE.Group();
        legPivot.position.set(x, 0.80, 0);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.074, 0.78, 12), pantsMat);
        leg.position.y = -0.38; leg.castShadow = true; legPivot.add(leg);
        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.085, 0.27), shoeMat);
        shoe.position.set(0, -0.758, 0.055); legPivot.add(shoe);
        root.add(legPivot);
        legs.push(legPivot);
      });
    }

    const upperBody = new THREE.Group();
    upperBody.position.set(0, seated ? 0.62 : 0.80, 0);
    root.add(upperBody);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.21, 0.64, 16), jacketMat);
    torso.scale.set(1.02, 1, 0.62); torso.position.y = 0.33; torso.castShadow = true; upperBody.add(torso);
    [-0.25, 0.25].forEach((sx) => {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), jacketMat);
      sh.position.set(sx, 0.57, 0); upperBody.add(sh);
    });
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.04, 0.34, 10), shirtMat);
    shirt.scale.set(1.0, 1, 0.4); shirt.position.set(0, 0.46, 0.13); upperBody.add(shirt);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.32, 0.035), tieMat);
    tie.position.set(0, 0.42, 0.16); upperBody.add(tie);

    if (vestStripes) {
      const stripeMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), emissive: col(0xf6c21c), emissiveIntensity: 0.18, roughness: 0.3 });
      [-0.17, 0.17].forEach((x) => {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.48, 0.03), stripeMat);
        s.position.set(x, 0.32, 0.152); upperBody.add(s);
      });
    }

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.68, 0); upperBody.add(headPivot);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.084, 0.12, 10), skinMat);
    neck.position.y = 0.05; headPivot.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), skinMat);
    head.scale.set(0.93, 1.08, 0.96); head.position.y = 0.24; head.castShadow = true; headPivot.add(head);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeMat);
    eyeL.position.set(-0.064, 0.26, 0.16);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.064; headPivot.add(eyeL, eyeR);

    const browL = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.017, 0.02), browMat);
    browL.position.set(-0.066, 0.308, 0.168);
    const browR = browL.clone(); browR.position.x = 0.066; headPivot.add(browL, browR);

    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10), eyeMat);
    mouth.rotation.x = Math.PI / 2; mouth.position.set(0, 0.165, 0.17); mouth.scale.set(1.2, 1, 0.32); headPivot.add(mouth);

    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.194, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hairTop.position.set(0, 0.275, -0.015); headPivot.add(hairTop);

    const hatGroup = new THREE.Group();
    const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.212, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hatMat);
    hatDome.position.set(0, 0.31, 0);
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.026, 16), hatMat);
    hatBrim.position.set(0, 0.31, 0.035); hatBrim.scale.set(0.96, 1, 1.15);
    const hatRidge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 0.34), hatMat);
    hatRidge.position.set(0, 0.49, 0);
    hatGroup.add(hatDome, hatBrim, hatRidge); hatGroup.visible = hardHat; headPivot.add(hatGroup);

    const bubbleAnchor = new THREE.Object3D();
    bubbleAnchor.position.set(0, 0.88, 0); headPivot.add(bubbleAnchor);

    function makeArm(side) {
      const arm = new THREE.Group(); arm.position.set(side * 0.29, 0.56, 0); upperBody.add(arm);
      const u = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.34, 10), jacketMat);
      u.position.y = -0.15; arm.add(u);
      const fore = new THREE.Group(); fore.position.set(0, -0.32, 0); arm.add(fore);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.29, 10), jacketMat);
      l.position.y = -0.14; fore.add(l);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.04, 10), shirtMat);
      cuff.position.y = -0.28; fore.add(cuff);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 10), skinMat);
      hand.scale.set(0.9, 1.15, 0.72); hand.position.y = -0.33; fore.add(hand);
      return { arm, fore };
    }
    const left = makeArm(-1); const right = makeArm(1);

    return {
      root, upperBody, headPivot, hatGroup, legs,
      armL: left.arm, forearmL: left.fore, armR: right.arm, forearmR: right.fore,
      browL, browR, mouth, bubbleAnchor,
    };
  }

  function buildChair(colorHex = 0x161c28) {
    const g = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: col(colorHex), roughness: 0.48, metalness: 0.12 });
    const chrome = new THREE.MeshStandardMaterial({ color: col(0x94a3b8), roughness: 0.22, metalness: 0.85 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.10, 0.58), leather);
    seat.position.y = 0.50; g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.86, 0.10), leather);
    back.position.set(0, 0.94, -0.25); g.add(back);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.44, 10), chrome);
    stem.position.y = 0.25; g.add(stem);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.05, 14), chrome);
    base.position.y = 0.03; g.add(base);
    return g;
  }

  function buildEngineerBriefcase() {
    const bag = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: col(0x3a2417), roughness: 0.48, metalness: 0.1 });
    const leatherDark = new THREE.MeshStandardMaterial({ color: col(0x23150d), roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: col(0xeab308), roughness: 0.24, metalness: 0.88 });
    const paperMat = new THREE.MeshStandardMaterial({ color: col(0xe8e2d5), roughness: 0.85 });
    const pcbMat = new THREE.MeshStandardMaterial({ color: col(0x00a642), roughness: 0.35, metalness: 0.2 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.22), leather);
    body.position.y = 0.18; bag.add(body);
    [-0.18, 0.18].forEach((sx) => {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.37, 0.235), leatherDark);
      strap.position.set(sx, 0.18, 0); bag.add(strap);
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 0.03), brass);
      clasp.position.set(sx, 0.28, 0.115); bag.add(clasp);
    });
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.035, 0.24), leatherDark);
    flap.position.set(0, 0.39, -0.06); flap.rotation.x = -0.58; bag.add(flap);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.44, 12), paperMat);
    roll.rotation.z = Math.PI / 2 - 0.18; roll.position.set(-0.04, 0.38, 0.02); bag.add(roll);
    const folder = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.02), new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.5 }));
    folder.position.set(0.10, 0.37, -0.04); folder.rotation.z = -0.14; bag.add(folder);
    const miniPcb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.015), pcbMat);
    miniPcb.position.set(0.16, 0.37, 0.04); miniPcb.rotation.set(0.2, 0.3, -0.1); bag.add(miniPcb);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 8, 14, Math.PI), leatherDark);
    handle.position.set(0, 0.36, 0.10); handle.rotation.x = 0.4; bag.add(handle);
    return bag;
  }

  // ---------- Build Real 3D Carkaroo Car + Live v2.0 Hardware Upgrades (Slide 19!) ----------
  function buildFactoryRoo(scale = 0.46, withUpgrades = false) {
    const g = new THREE.Group();
    let wheels = [], frontPivots = [], topDeckGroup = null, partSpecs = [], carInner = null;
    if (typeof window.buildRealRooCar === "function") {
      const realCar = window.buildRealRooCar();
      carInner = realCar.root;
      carInner.scale.setScalar(scale);
      g.add(carInner);
      wheels = realCar.wheels || [];
      frontPivots = realCar.frontPivots || [];
      topDeckGroup = realCar.topDeckGroup || null;
      partSpecs = realCar.partSpecs || [];
    }
    const beamMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.9, 16, 1, true), beamMat);
    beam.rotation.z = Math.PI / 2; beam.position.set(1.62, 0.24, 0); g.add(beam);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.34), new THREE.MeshStandardMaterial({ color: col(0x10b981), emissive: col(0x10b981), emissiveIntensity: 0.42, roughness: 0.28 }));
    cargo.position.set(-0.28, 0.72, 0); g.add(cargo);
    const tetherMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0 });
    const tetherBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), tetherMat);
    tetherBeam.visible = false; g.add(tetherBeam);
    const carSpot = new THREE.PointLight(col(0xfff7d6), 1.4, 5.5);
    carSpot.position.set(0.2, 2.0, 0.6); g.add(carSpot);

    // 5 Toggleable v2.0 3D Hardware Upgrades mounted directly on the main car for Slide 19!
    const v2Parts = {};
    if (withUpgrades && carInner) {
      const darkMetal = new THREE.MeshStandardMaterial({ color: col(0x1e293b), roughness: 0.35, metalness: 0.78 });
      const chrome = new THREE.MeshStandardMaterial({ color: col(0xdce5f0), roughness: 0.2, metalness: 0.92 });
      const copper = new THREE.MeshStandardMaterial({ color: col(0xd97706), roughness: 0.28, metalness: 0.8 });

      // 1. Camera Vision Mast + Green FOV Scan Cone (Fixes Trip #15!)
      const camGrp = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.48, 12), darkMetal);
      mast.position.set(1.02, 1.04, 0); camGrp.add(mast);
      const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 0.28), darkMetal);
      camBody.position.set(1.08, 1.32, 0); camGrp.add(camBody);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 14), chrome);
      lens.rotation.z = Math.PI / 2; lens.position.set(1.22, 1.32, 0); camGrp.add(lens);
      const fovCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.85, 2.3, 4, 1, true),
        new THREE.MeshBasicMaterial({ color: col(0x10b981), transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false })
      );
      fovCone.rotation.z = Math.PI * 0.56; fovCone.position.set(2.35, 1.05, 0); camGrp.add(fovCone);
      camGrp.visible = false; carInner.add(camGrp); v2Parts.cam = camGrp;

      // 2. Front-Wheel Steering Tie-Rod Rack
      const steerGrp = new THREE.Group();
      const tieRod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.48, 10), chrome);
      tieRod.rotation.x = Math.PI / 2; tieRod.position.set(0.95, 0.45, 0); steerGrp.add(tieRod);
      const servo = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.18), new THREE.MeshStandardMaterial({ color: col(0x2563eb), roughness: 0.4 }));
      servo.position.set(0.95, 0.54, 0); steerGrp.add(servo);
      steerGrp.visible = false; carInner.add(steerGrp); v2Parts.steer = steerGrp;

      // 3. Battery Telemetry OLED Display
      const battGrp = new THREE.Group();
      const oledBezel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.68), darkMetal);
      oledBezel.position.set(-0.48, 1.18, 0); oledBezel.rotation.z = -0.35;
      const oledFace = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.30), new THREE.MeshBasicMaterial({ map: makeOledTexture() }));
      oledFace.rotation.y = Math.PI / 2; oledFace.position.set(0.08, 0, 0); oledBezel.add(oledFace);
      battGrp.add(oledBezel);
      battGrp.visible = false; carInner.add(battGrp); v2Parts.batt = battGrp;

      // 4. Optical Wheel Encoders (Slotted discs on rear axles)
      const encGrp = new THREE.Group();
      [-0.64, 0.64].forEach((z) => {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 18), chrome);
        disc.rotation.x = Math.PI / 2; disc.position.set(-0.78, 0.45, z); encGrp.add(disc);
      });
      encGrp.visible = false; carInner.add(encGrp); v2Parts.radar = encGrp;

      // 5. Metal Gears & 4 Coil Suspension Springs
      const metalGrp = new THREE.Group();
      [[0.72, 0.68], [0.72, -0.68], [-0.78, 0.68], [-0.78, -0.68]].forEach(([sx, sz]) => {
        for (let r = 0; r < 4; r++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 6, 12), copper);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(sx, 0.48 + r * 0.075, sz);
          metalGrp.add(ring);
        }
      });
      metalGrp.visible = false; carInner.add(metalGrp); v2Parts.metal = metalGrp;
    }

    return { root: g, wheels, frontPivots, topDeckGroup, partSpecs, v2Parts, cargo, beam, carSpot, tetherBeam, tetherMat };
  }

  // ==========================================================================
  // PUBLIC UNIFIED 3D FACTORY ENGINE: window.Factory3DStage(containerEl, opts)
  // ==========================================================================
  function createFactory3DStage(containerEl, opts = {}) {
    if (!containerEl || typeof window.THREE === "undefined") {
      return { setMode() {}, setCarBuildState() {}, setPaperState() {}, setBoardState() {}, setV2Upgrades() {}, setActiveSlide() {}, resize() {}, triggerWave() {}, replayBoardLimit() {} };
    }

    const bubbleEl = opts.bubbleEl || null;
    const cinemaOverlayEl = opts.cinemaOverlayEl || null;
    const initialMode = opts.initialMode || "outside";

    const scene = new THREE.Scene();
    scene.background = col(0x070a12);
    scene.fog = new THREE.FogExp2(0x070a12, 0.022);

    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 110);
    camera.position.set(-2.65, 2.35, 22.9);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    // Smart DPR cap keeps crisp anti-aliased edges while cutting GPU fill cost dramatically on laptops!
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.className = "factory-3d-canvas";
    containerEl.innerHTML = "";
    containerEl.appendChild(renderer.domElement);

    if (typeof window.buildRooStudioEnvMap === "function") {
      scene.environment = window.buildRooStudioEnvMap(renderer);
    }

    // ---------- Lighting Rig ----------
    scene.add(new THREE.HemisphereLight(col(0xe2e8f0), col(0x111827), 0.74));

    const dirKey = new THREE.DirectionalLight(0xffffff, 1.22);
    dirKey.position.set(6, 12, 10);
    dirKey.castShadow = true;
    dirKey.shadow.mapSize.width = 512;
    dirKey.shadow.mapSize.height = 512;
    dirKey.shadow.bias = -0.0008;
    scene.add(dirKey);

    const exteriorLight = new THREE.PointLight(col(0xfef3c7), 1.8, 18);
    exteriorLight.position.set(-1.5, 4.8, 17.6);
    scene.add(exteriorLight);

    const fleetLight = new THREE.PointLight(col(0xfef9c3), 0.0, 28);
    fleetLight.position.set(-26.0, 8.5, 1.5);
    scene.add(fleetLight);

    const managerSpot = new THREE.PointLight(col(0xffecc2), 1.55, 10);
    managerSpot.position.set(3.4, 4.4, 1.4);
    scene.add(managerSpot);

    const deskLampLight = new THREE.PointLight(col(0xfff3d6), 0.35, 6);
    deskLampLight.position.set(3.6, 3.2, 0.35);
    scene.add(deskLampLight);

    const alarmLight = new THREE.PointLight(col(0xef4444), 0.0, 14);
    alarmLight.position.set(-1.6, 3.6, 0.2);
    scene.add(alarmLight);

    const carkarooLight = new THREE.PointLight(col(0x10b981), 0.0, 15);
    carkarooLight.position.set(-1.2, 3.4, 1.8);
    scene.add(carkarooLight);

    const cinemaSpot = new THREE.PointLight(col(0x93c5fd), 1.2, 12);
    cinemaSpot.position.set(16.0, 3.6, -1.0);
    scene.add(cinemaSpot);

    const boardSpot = new THREE.PointLight(col(0xfff7e6), 1.35, 13);
    boardSpot.position.set(32.0, 4.2, 0.2);
    scene.add(boardSpot);

    const floorTex = makeFloorTexture();
    floorTex.repeat.set(28, 15);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(118, 56),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.54, metalness: 0.16 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(2, 0, 8);
    floor.receiveShadow = true;
    scene.add(floor);

    const steelMat = new THREE.MeshStandardMaterial({ color: col(0x1f2937), roughness: 0.48, metalness: 0.65 });
    const wallMat = new THREE.MeshStandardMaterial({ color: col(0x0f1522), roughness: 0.85, metalness: 0.1 });

    // ========================================================================
    // ZONE A: EXTERIOR FACTORY FACADE, COURTYARD & 3D FINALE TEAM CHASE!
    // ========================================================================
    const facadeGroup = new THREE.Group();
    facadeGroup.position.set(0, 0, 12.2);
    scene.add(facadeGroup);

    const facadeLeft = new THREE.Mesh(new THREE.BoxGeometry(6.8, 7.6, 0.55), wallMat);
    facadeLeft.position.set(-6.6, 3.8, 0); facadeGroup.add(facadeLeft);
    const facadeRight = new THREE.Mesh(new THREE.BoxGeometry(6.8, 7.6, 0.55), wallMat);
    facadeRight.position.set(6.6, 3.8, 0); facadeGroup.add(facadeRight);
    const facadeHeader = new THREE.Mesh(new THREE.BoxGeometry(20.0, 2.4, 0.65), steelMat);
    facadeHeader.position.set(0, 6.6, 0); facadeGroup.add(facadeHeader);

    const extSign = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.15), new THREE.MeshBasicMaterial({ map: makeStationSignTexture("FACTORY HALL", "SECTOR 04 · LIVE") }));
    extSign.position.set(0, 6.45, 0.36); facadeGroup.add(extSign);

    [-3.1, 3.1].forEach((bx) => {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.95, 10), new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.35 }));
      bollard.position.set(bx, 0.48, 0.8); facadeGroup.add(bollard);
    });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 5.2, 8), steelMat);
    pole.position.set(-3.4, 2.6, 5.2); facadeGroup.add(pole);
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.10, 0.12), steelMat);
    lampArm.position.set(-2.75, 5.15, 5.2); facadeGroup.add(lampArm);
    const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.24), new THREE.MeshBasicMaterial({ color: col(0xfef3c7) }));
    lampHead.position.set(-2.15, 5.08, 5.2); facadeGroup.add(lampHead);

    // Real 3D Carkaroo outside (used on Slide 1 watching factory AND Slide 20 drifting out!)
    const outsideRoo = buildFactoryRoo(0.54, false);
    outsideRoo.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    outsideRoo.root.position.set(-0.95, 0, 17.6);
    outsideRoo.root.rotation.y = Math.PI * 0.44;
    outsideRoo.cargo.visible = false;
    outsideRoo.beam.visible = true;
    const outsideRooBubbleAnchor = new THREE.Object3D();
    outsideRooBubbleAnchor.position.set(0, 1.35, 0);
    outsideRoo.root.add(outsideRooBubbleAnchor);
    scene.add(outsideRoo.root);

    // Drift smoke puffs for Slide 20 Roo escape!
    const driftSmokeGroup = new THREE.Group();
    driftSmokeGroup.visible = false;
    scene.add(driftSmokeGroup);
    const smokeGeo = new THREE.SphereGeometry(0.24, 8, 6);
    const driftPuffs = [];
    for (let i = 0; i < 8; i++) {
      const sm = new THREE.MeshBasicMaterial({ color: col(i % 2 === 0 ? 0xf6c21c : 0xe2e8f0), transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(smokeGeo, sm);
      driftSmokeGroup.add(mesh);
      driftPuffs.push({ mesh, mat: sm, life: i / 8, ox: 0, oz: 0 });
    }

    // SLIDE 20: 3D TEAM 12328 SPRINTING OUT OF FACTORY CHASING ROO (Realistic Forward Run!)
    const finaleTeamGroup = new THREE.Group();
    finaleTeamGroup.visible = false;
    scene.add(finaleTeamGroup);

    const teamConfigs = [
      { jacketHex: 0x0f766e, tieHex: 0xf6c21c, hairHex: 0x111827, laneZ: 17.2, lag: 0.0 },
      { jacketHex: 0x1d4ed8, tieHex: 0xef4444, hairHex: 0x1e293b, laneZ: 18.2, lag: 1.15 },
      { jacketHex: 0x7c2d12, tieHex: 0xf6c21c, hairHex: 0x090b10, laneZ: 16.4, lag: 2.05 },
    ];
    const teamMembers = teamConfigs.map((cfg) => {
      const p = buildSculptedPerson({ jacketHex: cfg.jacketHex, tieHex: cfg.tieHex, vestStripes: true, hairHex: cfg.hairHex, seated: false });
      p.root.position.set(-4.5, 0, cfg.laneZ);
      p.root.rotation.y = Math.PI * 0.5;
      finaleTeamGroup.add(p.root);
      return { person: p, laneZ: cfg.laneZ, lag: cfg.lag };
    });

    // ========================================================================
    // ZONE B: MAIN FACTORY FLOOR, FLEET & MANAGER'S WALNUT DESK
    // ========================================================================
    const mainHallGroup = new THREE.Group();
    scene.add(mainHallGroup);

    const hazardFront = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.22), new THREE.MeshBasicMaterial({ map: makeHazardStripeTexture() }));
    hazardFront.rotation.x = -Math.PI / 2; hazardFront.position.set(-1.6, 0.006, 1.35); mainHallGroup.add(hazardFront);

    const tapeMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
    const tapeGlowMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.18 });
    const tapeMain = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 0.18), tapeMat);
    tapeMain.rotation.x = -Math.PI / 2; tapeMain.position.set(-4.2, 0.008, 2.65); mainHallGroup.add(tapeMain);
    const tapeTurn = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 1.7), tapeMat);
    tapeTurn.rotation.x = -Math.PI / 2; tapeTurn.position.set(-1.6, 0.008, 1.86); mainHallGroup.add(tapeTurn);
    const tapeGlow = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 0.34), tapeGlowMat);
    tapeGlow.rotation.x = -Math.PI / 2; tapeGlow.position.set(-4.2, 0.005, 2.65); mainHallGroup.add(tapeGlow);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(58, 8.5, 0.4), wallMat);
    backWall.position.set(14, 4.25, -5.6); backWall.receiveShadow = true; scene.add(backWall);

    const winGlowMat = new THREE.MeshBasicMaterial({ color: col(0x1e3a5f) });
    for (let wx = -9; wx <= 9; wx += 4.5) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.4), winGlowMat);
      win.position.set(wx, 6.2, -5.38); mainHallGroup.add(win);
    }

    const lampMats = [];
    [-8.5, -2.8, 2.8, 8.5].forEach((x) => {
      const backCol = new THREE.Mesh(new THREE.BoxGeometry(0.36, 7.6, 0.36), steelMat);
      backCol.position.set(x, 3.8, -5.1); mainHallGroup.add(backCol);
      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 12.6), steelMat);
      truss.position.set(x, 7.2, 1.0); mainHallGroup.add(truss);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), steelMat);
      cord.position.set(x, 6.6, -0.4); mainHallGroup.add(cord);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.36, 10), steelMat);
      shade.position.set(x, 5.95, -0.4); mainHallGroup.add(shade);
      const bulbMat = new THREE.MeshBasicMaterial({ color: col(0xe2e8f0) });
      lampMats.push(bulbMat);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10), bulbMat);
      bulb.position.set(x, 5.76, -0.4); mainHallGroup.add(bulb);
    });

    const crateMat1 = new THREE.MeshStandardMaterial({ color: col(0x8c6239), roughness: 0.8 });
    const crateMat2 = new THREE.MeshStandardMaterial({ color: col(0x334155), roughness: 0.65, metalness: 0.25 });
    [-6.6, -3.4].forEach((rx) => {
      const rack = new THREE.Group(); rack.position.set(rx, 0, -4.1);
      [-1.1, 1.1].forEach((px) => [-0.45, 0.45].forEach((pz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.8, 0.10), steelMat);
        post.position.set(px, 1.9, pz); rack.add(post);
      }));
      [0.9, 2.1, 3.3].forEach((sy, lvl) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 1.05), steelMat);
        shelf.position.y = sy; rack.add(shelf);
        for (let bx = -0.7; bx <= 0.72; bx += 0.7) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.66), (lvl + Math.round(bx)) % 2 === 0 ? crateMat1 : crateMat2);
          box.position.set(bx, sy + 0.30, 0); rack.add(box);
        }
      });
      mainHallGroup.add(rack);
    });

    const lineGroup = new THREE.Group(); lineGroup.position.set(-1.6, 0, -0.4); mainHallGroup.add(lineGroup);
    const beltFrame = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.22, 1.12), steelMat);
    beltFrame.position.y = 0.88; beltFrame.receiveShadow = true; lineGroup.add(beltFrame);
    const beltTop = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.06, 0.92), new THREE.MeshStandardMaterial({ color: col(0x0b0f17), roughness: 0.85 }));
    beltTop.position.y = 1.00; lineGroup.add(beltTop);
    [-3.8, -1.6, 1.6, 3.8].forEach((lx) => [-0.45, 0.45].forEach((lz) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.12), steelMat);
      leg.position.set(lx, 0.44, lz); lineGroup.add(leg);
    }));

    const partMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.35, metalness: 0.18 });
    const conveyorParts = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.56), partMat);
      p.position.set(-3.8 + i * 1.42, 1.20, 0); lineGroup.add(p); conveyorParts.push(p);
    }

    const st1 = new THREE.Group(); st1.position.set(-0.2, 0, 0); lineGroup.add(st1);
    const st1Body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.25, 1.58), new THREE.MeshStandardMaterial({ color: col(0x161e2e), roughness: 0.5, metalness: 0.45 }));
    st1Body.position.set(0, 1.65, -0.42); st1.add(st1Body);
    const st1Sign = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.62), new THREE.MeshBasicMaterial({ map: makeStationSignTexture("STATION 1", "MATERIAL BIN") }));
    st1Sign.position.set(0, 2.38, 0.38); st1.add(st1Sign);
    const binFrame = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.92, 0.62), new THREE.MeshStandardMaterial({ color: col(0x0f172a), roughness: 0.25, metalness: 0.5, transparent: true, opacity: 0.45 }));
    binFrame.position.set(0, 1.48, 0.68); st1.add(binFrame);
    const binFillMat = new THREE.MeshStandardMaterial({ color: col(0x10b981), emissive: col(0x10b981), emissiveIntensity: 0.55, roughness: 0.3 });
    const binFill = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.78, 0.48), binFillMat);
    binFill.position.set(0, 1.46, 0.68); st1.add(binFill);
    const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 12), steelMat);
    beaconBase.position.set(0, 2.84, -0.15); st1.add(beaconBase);
    const beaconMat = new THREE.MeshStandardMaterial({ color: col(0x10b981), emissive: col(0x10b981), emissiveIntensity: 1.4, roughness: 0.2 });
    const beaconDome = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.26, 14), beaconMat);
    beaconDome.position.set(0, 3.04, -0.15); st1.add(beaconDome);
    const beaconRotor = new THREE.Group(); beaconRotor.position.set(0, 3.04, -0.15);
    const strobeConeMat = new THREE.MeshBasicMaterial({ color: col(0xef4444), transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    const strobe1 = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 12, 1, true), strobeConeMat);
    strobe1.rotation.z = Math.PI / 2; strobe1.position.x = 1.25;
    const strobe2 = strobe1.clone(); strobe2.rotation.z = -Math.PI / 2; strobe2.position.x = -1.25;
    beaconRotor.add(strobe1, strobe2); st1.add(beaconRotor);

    const st2 = new THREE.Group(); st2.position.set(2.9, 0, 0); lineGroup.add(st2);
    const st2Body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.9, 1.4), new THREE.MeshStandardMaterial({ color: col(0x141b29), roughness: 0.55, metalness: 0.4 }));
    st2Body.position.set(0, 1.45, -0.32); st2.add(st2Body);
    const st2LedMat = new THREE.MeshBasicMaterial({ color: col(0x10b981) });
    const st2Led = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.10, 0.08), st2LedMat);
    st2Led.position.set(0, 2.15, 0.40); st2.add(st2Led);

    // Manager's Platform & Clean Walnut Desk
    const platform = new THREE.Group(); platform.position.set(3.45, 0, 0.85); mainHallGroup.add(platform);
    const platDeck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.56, 4.2), new THREE.MeshStandardMaterial({ color: col(0x171f30), roughness: 0.55, metalness: 0.45 }));
    platDeck.position.y = 0.28; platDeck.receiveShadow = true; platform.add(platDeck);

    const railMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.35, metalness: 0.2 });
    const railLeftTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 4.0), railMat);
    railLeftTop.position.set(-2.24, 1.44, 0); platform.add(railLeftTop);
    const railLeftMid = railLeftTop.clone(); railLeftMid.position.y = 1.02; platform.add(railLeftMid);
    [-1.95, 0, 1.95].forEach((rz) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.92, 0.07), railMat);
      post.position.set(-2.24, 1.02, rz); platform.add(post);
    });

    const wallScreenCanvas = makeWallScreenCanvas();
    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(3.05, 1.78, 0.14), new THREE.MeshStandardMaterial({ color: col(0x0c111b), roughness: 0.35, metalness: 0.65 }));
    screenFrame.position.set(0.15, 2.65, -2.02); platform.add(screenFrame);
    const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(2.88, 1.62), new THREE.MeshBasicMaterial({ map: wallScreenCanvas.tex }));
    screenFace.position.z = 0.08; screenFrame.add(screenFace);

    const deskGroup = new THREE.Group(); deskGroup.position.set(0.25, 0.56, -0.35); platform.add(deskGroup);
    const walnutMat = new THREE.MeshPhysicalMaterial({ map: makeWalnutTexture(), roughness: 0.36, metalness: 0.04, clearcoat: 0.35, clearcoatRoughness: 0.30 });
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.10, 1.98), walnutMat);
    deskTop.position.y = 0.80; deskTop.receiveShadow = true; deskGroup.add(deskTop);
    [-1.02, 1.02].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 1.38), steelMat);
      leg.position.set(lx, 0.39, 0); deskGroup.add(leg);
    });

    const mug = new THREE.Group(); mug.position.set(0.96, 0.85, -0.68);
    const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.14, 12), new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.28 }));
    mugBody.position.y = 0.07;
    const mugCoffee = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.01, 10), new THREE.MeshStandardMaterial({ color: col(0x2a180c), roughness: 0.2 }));
    mugCoffee.position.y = 0.132;
    const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 6, 12), new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.28 }));
    mugHandle.position.set(0.07, 0.075, 0);
    mug.add(mugBody, mugCoffee, mugHandle); deskGroup.add(mug);

    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 6), new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.25, metalness: 0.8 }));
    pen.rotation.z = Math.PI / 2; pen.rotation.y = 0.42; pen.position.set(0.86, 0.862, 0.54); deskGroup.add(pen);

    const deskHatMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.25, metalness: 0.14 });
    const deskHat = new THREE.Group(); deskHat.position.set(0.96, 0.86, 0.72); deskHat.rotation.y = -0.7;
    deskHat.add(new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), deskHatMat));
    const dhBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.21, 0.024, 16), deskHatMat);
    dhBrim.scale.set(0.95, 1, 1.15); deskHat.add(dhBrim);
    deskHat.visible = false; deskGroup.add(deskHat);

    const briefcase = buildEngineerBriefcase();
    briefcase.position.set(-0.92, 0.85, 0.68); briefcase.rotation.y = 0.46; briefcase.visible = false; deskGroup.add(briefcase);

    // 4 Lazy Matte 3D Papers (not drawn until entered -> super fast page reload!)
    const paperSheets = {
      p1: createDeskPaperSheet("p1"),
      p2: createDeskPaperSheet("p2"),
      p3: createDeskPaperSheet("p3"),
      p4: createDeskPaperSheet("p4"),
    };
    const paperMeshes = {};
    ["p1", "p2", "p3", "p4"].forEach((key, idx) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.008, 1.45),
        new THREE.MeshStandardMaterial({ map: paperSheets[key].tex, color: col(0x8c877f), roughness: 1.0, metalness: 0.0, envMapIntensity: 0.0 })
      );
      m.position.set(-0.95, 0.862 + idx * 0.011, 0.08);
      m.receiveShadow = true; m.visible = false;
      deskGroup.add(m); paperMeshes[key] = m;
    });

    const manager = buildSculptedPerson({ jacketHex: 0x1b2842, tieHex: 0xef4444, vestStripes: true, hardHat: true, seated: false });
    manager.root.position.set(-0.65, 0.56, 0.85); manager.root.rotation.y = -0.42; platform.add(manager.root);

    const tabletCanvas = makeTabletCanvas();
    const tabletFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.40, 0.028), new THREE.MeshStandardMaterial({ color: col(0x0f172a), roughness: 0.35, metalness: 0.6 }));
    const tabletScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.35), new THREE.MeshBasicMaterial({ map: tabletCanvas.tex }));
    tabletScreen.position.z = 0.016; tabletFrame.add(tabletScreen);
    tabletFrame.position.set(0.16, -0.32, 0.14); tabletFrame.rotation.set(-0.55, 0.25, 0.08);
    manager.forearmL.add(tabletFrame);

    const officer = buildSculptedPerson({ jacketHex: 0x162432, tieHex: 0xf6c21c, vestStripes: false, hardHat: false, hairHex: 0x0f172a, seated: false });
    officer.root.position.set(-1.42, 0.56, -0.45); officer.root.rotation.y = Math.PI * 0.48; officer.root.visible = false;
    platform.add(officer.root);

    // Main Real 3D Carkaroo Car INSIDE the Factory (supports 6-part explode Slide 5 + v2.0 upgrades Slide 19!)
    const roo = buildFactoryRoo(0.46, true);
    roo.root.position.set(-7.4, 0, 2.65);
    mainHallGroup.add(roo.root);

    // ========================================================================
    // ZONE E: DEDICATED WIDE MULTI-STATION AGV FACTORY HALL (x = -26, Slide 18!)
    // 5 Labeled Production Stations across 2 Aisles + Central AGV Depot +
    // 5 Ultra-Light Shared-Geometry Carkaroo AGVs (zero GPU freeze, 60fps!)
    // ========================================================================
    const fleetHallGroup = new THREE.Group();
    fleetHallGroup.position.set(-26.0, 0, 0);
    fleetHallGroup.visible = false;
    scene.add(fleetHallGroup);

    // Shared geometries & materials for ultra-fast multi-AGV rendering!
    const flDeckGeo = new THREE.BoxGeometry(1.06, 0.05, 0.62);
    const flTireGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.11, 12);
    const flRimGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.125, 10);
    const flMcuGeo = new THREE.BoxGeometry(0.32, 0.10, 0.24);
    const flDrvGeo = new THREE.BoxGeometry(0.22, 0.12, 0.22);
    const flBbGeo = new THREE.BoxGeometry(0.16, 0.06, 0.34);
    const flCargoGeo = new THREE.BoxGeometry(0.32, 0.24, 0.32);
    const flBeamGeo = new THREE.ConeGeometry(0.38, 1.25, 8, 1, true);
    const flGreenMat = new THREE.MeshStandardMaterial({ color: col(0x16a34a), roughness: 0.35, metalness: 0.12 });
    const flTireMat = new THREE.MeshStandardMaterial({ color: col(0x14171f), roughness: 0.85 });
    const flRimMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.35, metalness: 0.2 });
    const flMcuMat = new THREE.MeshStandardMaterial({ color: col(0x111827), roughness: 0.45 });
    const flDrvMat = new THREE.MeshStandardMaterial({ color: col(0xdc2626), roughness: 0.45 });
    const flBbMat = new THREE.MeshStandardMaterial({ color: col(0xf1f5f9), roughness: 0.5 });
    const flBeamMat = new THREE.MeshBasicMaterial({ color: col(0xfef3c7), transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });

    function buildFleetRoo(cargoHex) {
      const g = new THREE.Group();
      const lower = new THREE.Mesh(flDeckGeo, flGreenMat); lower.position.y = 0.20; g.add(lower);
      const upper = new THREE.Mesh(flDeckGeo, flGreenMat); upper.position.y = 0.36; g.add(upper);
      const mcu = new THREE.Mesh(flMcuGeo, flMcuMat); mcu.position.set(-0.04, 0.43, 0); g.add(mcu);
      const drv = new THREE.Mesh(flDrvGeo, flDrvMat); drv.position.set(0.25, 0.44, 0); g.add(drv);
      const bb = new THREE.Mesh(flBbGeo, flBbMat); bb.position.set(-0.34, 0.41, 0); g.add(bb);
      const cargo = new THREE.Mesh(flCargoGeo, new THREE.MeshStandardMaterial({ color: col(cargoHex), roughness: 0.35 }));
      cargo.position.set(0.04, 0.56, 0); g.add(cargo);
      const beam = new THREE.Mesh(flBeamGeo, flBeamMat);
      beam.rotation.z = Math.PI / 2; beam.position.set(1.12, 0.24, 0); g.add(beam);
      const wheels = [];
      [[0.32, 0.34], [0.32, -0.34], [-0.34, 0.34], [-0.34, -0.34]].forEach(([wx, wz]) => {
        const wg = new THREE.Group(); wg.position.set(wx, 0.19, wz);
        const t = new THREE.Mesh(flTireGeo, flTireMat); t.rotation.x = Math.PI / 2;
        const r = new THREE.Mesh(flRimGeo, flRimMat); r.rotation.x = Math.PI / 2;
        wg.add(t, r); g.add(wg); wheels.push(wg);
      });
      return { root: g, wheels, cargo };
    }

    // Main Highway + Dispatch Depot Pad
    const flHighway = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 0.22), tapeMat);
    flHighway.rotation.x = -Math.PI / 2; flHighway.position.set(-0.4, 0.008, 0.2); fleetHallGroup.add(flHighway);
    const flHighGlow = new THREE.Mesh(new THREE.PlaneGeometry(16.8, 0.42), new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.22 }));
    flHighGlow.rotation.x = -Math.PI / 2; flHighGlow.position.set(-0.4, 0.005, 0.2); fleetHallGroup.add(flHighGlow);

    const depotPad = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 4.4), new THREE.MeshStandardMaterial({ color: col(0x161f30), roughness: 0.5 }));
    depotPad.position.set(-8.6, 0.04, 0.2); fleetHallGroup.add(depotPad);
    const depotSign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.72), new THREE.MeshBasicMaterial({ map: makeStationSignTexture("AGV DEPOT", "5-UNIT FLEET") }));
    depotSign.position.set(-8.6, 1.55, -2.0); fleetHallGroup.add(depotSign);

    const flStationDefs = [
      { name: "STATION 1", sub: "CUTTING",  x: -4.2, z: -4.3, side: -1, cargoHex: 0x38bdf8, phase: 0.02, speed: 0.17 },
      { name: "STATION 2", sub: "ASSEMBLY", x:  0.8, z: -4.3, side: -1, cargoHex: 0xf6c21c, phase: 0.24, speed: 0.15 },
      { name: "STATION 3", sub: "PACKING",  x:  5.8, z: -4.3, side: -1, cargoHex: 0x10b981, phase: 0.48, speed: 0.14 },
      { name: "STATION 4", sub: "WELDING",  x: -1.8, z:  4.6, side:  1, cargoHex: 0xa78bfa, phase: 0.66, speed: 0.16 },
      { name: "STATION 5", sub: "QC CHECK", x:  3.8, z:  4.6, side:  1, cargoHex: 0xf472b6, phase: 0.84, speed: 0.15 },
    ];

    const flBodyGeo = new THREE.BoxGeometry(2.2, 1.95, 1.45);
    const flBodyMat = new THREE.MeshStandardMaterial({ color: col(0x151d2d), roughness: 0.52, metalness: 0.42 });
    const flBinGeo = new THREE.BoxGeometry(1.05, 0.72, 0.46);
    const flBeaconGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10);

    const fleetUnits = flStationDefs.map((def) => {
      // Spur black-tape lane from main highway (z=0.2) to station!
      const spurLen = Math.abs(def.z - 0.2) - 1.0;
      const spur = new THREE.Mesh(new THREE.PlaneGeometry(0.20, spurLen), tapeMat);
      spur.rotation.x = -Math.PI / 2;
      spur.position.set(def.x, 0.008, 0.2 + def.side * (spurLen * 0.5));
      fleetHallGroup.add(spur);

      // Production Station Box + Sign + Dynamic Bin Level + Beacon LED
      const st = new THREE.Group();
      st.position.set(def.x, 0, def.z);
      const body = new THREE.Mesh(flBodyGeo, flBodyMat);
      body.position.set(0, 1.0, 0); st.add(body);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.64), new THREE.MeshBasicMaterial({ map: makeStationSignTexture(def.name, def.sub) }));
      sign.position.set(0, 1.56, def.side === -1 ? 0.75 : -0.75);
      if (def.side === 1) sign.rotation.y = Math.PI;
      st.add(sign);
      // Floating overhead sign readable from front camera for front-row stations too!
      if (def.side === 1) {
        const signFront = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.64), new THREE.MeshBasicMaterial({ map: makeStationSignTexture(def.name, def.sub) }));
        signFront.position.set(0, 1.56, 0.75); st.add(signFront);
      }
      const binMat = new THREE.MeshStandardMaterial({ color: col(0x10b981), emissive: col(0x10b981), emissiveIntensity: 0.45, roughness: 0.3 });
      const bin = new THREE.Mesh(flBinGeo, binMat);
      bin.position.set(0, 0.55, def.side === -1 ? 0.82 : -0.82); st.add(bin);
      const ledMat = new THREE.MeshStandardMaterial({ color: col(0x10b981), emissive: col(0x10b981), emissiveIntensity: 1.2 });
      const led = new THREE.Mesh(flBeaconGeo, ledMat);
      led.position.set(0, 2.08, 0); st.add(led);
      fleetHallGroup.add(st);

      const agv = buildFleetRoo(def.cargoHex);
      fleetHallGroup.add(agv.root);
      return { def, agv, bin, binMat, ledMat };
    });

    const waveMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const waveRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.15, 36), waveMat);
    waveRing.rotation.x = -Math.PI / 2; waveRing.position.set(-1.2, 0.06, 1.0);
    mainHallGroup.add(waveRing);

    // ========================================================================
    // ZONE C: 3D SCREENING ROOM (x = +16.0 — culled when not active!)
    // ========================================================================
    const cinemaRoom = new THREE.Group();
    cinemaRoom.position.set(16.0, 0, 0);
    cinemaRoom.visible = false;
    scene.add(cinemaRoom);

    const darkRoomWallMat = new THREE.MeshStandardMaterial({ color: col(0x0b0f18), roughness: 0.9 });
    const divider1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 7.6, 11.2), darkRoomWallMat);
    divider1.position.set(-5.6, 3.8, 0); cinemaRoom.add(divider1);
    const divider2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 7.6, 11.2), darkRoomWallMat);
    divider2.position.set(5.6, 3.8, 0); cinemaRoom.add(divider2);

    [-2.8, 2.8].forEach((ax) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 7.2), new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.35 }));
      strip.rotation.x = -Math.PI / 2; strip.position.set(ax, 0.01, -0.2); cinemaRoom.add(strip);
    });

    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(5.54, 3.18, 0.16), steelMat);
    screenBezel.position.set(0, 2.52, -3.4); cinemaRoom.add(screenBezel);
    const cinemaScreenFace = new THREE.Mesh(new THREE.PlaneGeometry(5.28, 2.97), new THREE.MeshBasicMaterial({ color: col(0x090d16) }));
    cinemaScreenFace.position.set(0, 2.52, -3.30); cinemaRoom.add(cinemaScreenFace);

    const screenTL = new THREE.Object3D(); screenTL.position.set(-2.64, 2.52 + 1.485, -3.28); cinemaRoom.add(screenTL);
    const screenBR = new THREE.Object3D(); screenBR.position.set(2.64, 2.52 - 1.485, -3.28); cinemaRoom.add(screenBR);

    const projBox = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.24, 0.7), steelMat);
    projBox.position.set(0, 4.9, 1.8); cinemaRoom.add(projBox);
    const projBeam = new THREE.Mesh(new THREE.ConeGeometry(2.8, 5.4, 14, 1, true), new THREE.MeshBasicMaterial({ color: col(0xe2e8f0), transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide }));
    projBeam.rotation.x = -Math.PI * 0.42; projBeam.position.set(0, 3.7, -0.6); cinemaRoom.add(projBeam);

    const cChair1 = buildChair(0x161f30); cChair1.position.set(-0.92, 0, 1.05); cChair1.rotation.y = Math.PI; cinemaRoom.add(cChair1);
    const cChair2 = buildChair(0x161f30); cChair2.position.set(0.92, 0, 1.05); cChair2.rotation.y = Math.PI; cinemaRoom.add(cChair2);
    const cinemaOfficer = buildSculptedPerson({ jacketHex: 0x162432, tieHex: 0xf6c21c, hairHex: 0x0f172a, seated: true });
    cinemaOfficer.root.position.set(-0.92, 0, 0.96); cinemaOfficer.root.rotation.y = Math.PI;
    cinemaOfficer.armL.rotation.set(-0.50, 0, -0.08); cinemaOfficer.forearmL.rotation.x = -0.68;
    cinemaOfficer.armR.rotation.set(-0.50, 0, 0.08); cinemaOfficer.forearmR.rotation.x = -0.68;
    cinemaRoom.add(cinemaOfficer.root);
    const cinemaManager = buildSculptedPerson({ jacketHex: 0x1b2842, tieHex: 0xef4444, vestStripes: true, hairHex: 0x262f3f, seated: true });
    cinemaManager.root.position.set(0.92, 0, 0.96); cinemaManager.root.rotation.y = Math.PI;
    cinemaManager.armL.rotation.set(-0.50, 0, -0.08); cinemaManager.forearmL.rotation.x = -0.68;
    cinemaManager.armR.rotation.set(-0.50, 0, 0.08); cinemaManager.forearmR.rotation.x = -0.68;
    cinemaRoom.add(cinemaManager.root);

    // ========================================================================
    // ZONE D: 3D ANALYSIS BOARD ROOM (x = +32.0 — culled when not active!)
    // ========================================================================
    const boardRoom = new THREE.Group();
    boardRoom.position.set(32.0, 0, 0);
    boardRoom.visible = false;
    scene.add(boardRoom);

    const boardCanvas = createAnalysisBoardCanvas();
    const wbFrame = new THREE.Mesh(new THREE.BoxGeometry(5.68, 3.36, 0.14), steelMat);
    wbFrame.position.set(-0.15, 2.48, -3.05); boardRoom.add(wbFrame);

    const wbFace = new THREE.Mesh(
      new THREE.PlaneGeometry(5.44, 3.18),
      new THREE.MeshStandardMaterial({ map: boardCanvas.tex, color: col(0x8e8a82), roughness: 1.0, metalness: 0.0, envMapIntensity: 0.0 })
    );
    wbFace.position.set(-0.15, 2.48, -2.96); boardRoom.add(wbFace);

    const tray = new THREE.Mesh(new THREE.BoxGeometry(5.44, 0.08, 0.22), steelMat);
    tray.position.set(-0.15, 0.82, -2.86); boardRoom.add(tray);

    // Positioned cleanly OUTSIDE the whiteboard frame (right edge x=+2.69, front face z=-2.96) so arm/marker NEVER clips the bezel!
    const analyst = buildSculptedPerson({ jacketHex: 0x1e293b, tieHex: 0x10b981, hairHex: 0x111827, seated: false });
    analyst.root.position.set(3.10, 0, -2.02); analyst.root.rotation.y = -Math.PI * 0.58;
    analyst.armR.rotation.set(-0.10, 0, 0.10); analyst.forearmR.rotation.x = -0.18;
    boardRoom.add(analyst.root);
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.24, 8), new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.3 }));
    marker.rotation.x = Math.PI / 2; marker.position.set(0, -0.34, 0.10); analyst.forearmL.add(marker);

    const boardManager = buildSculptedPerson({ jacketHex: 0x1b2842, tieHex: 0xef4444, vestStripes: true, hairHex: 0x262f3f, seated: false });
    boardManager.root.position.set(-2.65, 0, -0.15); boardManager.root.rotation.y = Math.PI * 0.72;
    boardManager.armL.rotation.set(-0.14, 0, -0.08); boardManager.forearmL.rotation.x = -0.22;
    boardManager.armR.rotation.set(-0.14, 0, 0.08); boardManager.forearmR.rotation.x = -0.22;
    boardRoom.add(boardManager.root);
    const boardOfficer = buildSculptedPerson({ jacketHex: 0x162432, tieHex: 0xf6c21c, hairHex: 0x0f172a, seated: false });
    boardOfficer.root.position.set(-1.95, 0, 0.35); boardOfficer.root.rotation.y = Math.PI * 0.80;
    boardOfficer.armL.rotation.set(-0.14, 0, -0.08); boardOfficer.forearmL.rotation.x = -0.22;
    boardOfficer.armR.rotation.set(-0.14, 0, 0.08); boardOfficer.forearmR.rotation.x = -0.22;
    boardRoom.add(boardOfficer.root);

    // ---------- STATE & CONTINUOUS 60FPS CAMERA CHOREOGRAPHY (ALL 20 SLIDES!) ----------
    let mode = initialMode;
    let isSlideVisible = false;
    let rafId = null;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastShadowUpdate = 0;

    let binLevel = 0.92, beltSpeed = 1.0, waveProgress = 1.0, rooProgress = 0.0;
    let carOpened = false, carActivePart = -1, carInspectYaw = 0, dragging = false, dragLastX = 0;
    let activePaperKey = null;
    let v2ActiveSet = new Set();

    // Analysis Whiteboard state
    let boardTopic = "loss", boardDrawProg = 0, boardExplainProg = 0, boardExplainTarget = 0, boardThresh = "050", boardLimitProg = 0, boardLimitRunning = false, lastBoardDrawTime = 0;

    // Slide 20 3D Finale Drift -> Forward Running Chase -> Arrested Photo Drop state
    let finaleDriftT = 0;
    let finaleChaseT = 0;
    let finaleShake = 0;
    let driftStartedInside = false;

    containerEl.addEventListener("pointerdown", (e) => {
      if (mode !== "inspectCar" && mode !== "upgradeCar") return;
      dragging = true; dragLastX = e.clientX;
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging || (mode !== "inspectCar" && mode !== "upgradeCar")) return;
      carInspectYaw += (e.clientX - dragLastX) * 0.008;
      dragLastX = e.clientX;
    }, { passive: true });
    window.addEventListener("pointerup", () => { dragging = false; }, { passive: true });

    let mouseNX = 0, mouseNY = 0, smoothMX = 0, smoothMY = 0;
    window.addEventListener("mousemove", (e) => {
      if (!isSlideVisible) return;
      mouseNX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      mouseNY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    }, { passive: true });

    function setPointer(nx, ny) {
      mouseNX = (nx - 0.5) * 2;
      mouseNY = (ny - 0.5) * 2;
    }

    const CAM_PRESETS = {
      outside:        { pos: new THREE.Vector3(-2.65, 2.35, 22.9),  look: new THREE.Vector3(-0.45, 1.35, 13.0) },
      entry:          { pos: new THREE.Vector3(3.6, 4.4, 10.6),     look: new THREE.Vector3(0.45, 1.75, 0.0) },
      shock:          { pos: new THREE.Vector3(2.2, 3.55, 8.6),     look: new THREE.Vector3(0.85, 1.85, -0.05) },
      analytics:      { pos: new THREE.Vector3(-2.4, 5.2, 11.4),    look: new THREE.Vector3(0.3, 1.9, -1.2) },
      question:       { pos: new THREE.Vector3(2.6, 4.1, 10.2),     look: new THREE.Vector3(0.1, 1.6, 0.3) },
      carkaroo:       { pos: new THREE.Vector3(1.65, 3.85, 9.8),    look: new THREE.Vector3(0.15, 1.45, 0.65) },
      inspectCar:     { pos: new THREE.Vector3(-0.35, 1.72, 3.55),  look: new THREE.Vector3(-1.18, 0.66, 1.62) },
      officeIntro:    { pos: new THREE.Vector3(3.75, 3.65, 3.35),   look: new THREE.Vector3(3.68, 1.55, 0.35) },
      officeTop:      { pos: new THREE.Vector3(3.70, 4.24, 1.02),   look: new THREE.Vector3(3.70, 1.41, 0.50) },
      cinemaZoomOut:  { pos: new THREE.Vector3(9.6, 6.4, 9.2),      look: new THREE.Vector3(10.8, 2.0, -1.0) },
      cinema:         { pos: new THREE.Vector3(16.0, 2.38, 4.65),   look: new THREE.Vector3(16.0, 2.05, -3.30) },
      boardZoomOut:   { pos: new THREE.Vector3(24.0, 6.2, 8.8),     look: new THREE.Vector3(24.8, 2.1, -1.2) },
      board:          { pos: new THREE.Vector3(31.85, 2.28, 5.25),  look: new THREE.Vector3(31.85, 2.18, -2.96) },
      conclusion:     { pos: new THREE.Vector3(2.3, 3.55, 8.6),     look: new THREE.Vector3(0.95, 1.85, -0.05) },
      // Slide 18: Dedicated Wide 5-Station Multi-AGV Factory Floor!
      fleet:          { pos: new THREE.Vector3(-25.8, 9.5, 14.2),   look: new THREE.Vector3(-25.8, 0.85, 0.25) },
      // Slide 19: Close-up on main Roo framed cleanly on left so right upgrade rail never overlaps!
      upgradeCar:     { pos: new THREE.Vector3(0.15, 1.76, 3.92),   look: new THREE.Vector3(-0.68, 0.64, 1.62) },
      // Slide 20: Drift from Manager's Factory -> Outside ("FREEDOM!!") -> Realistic Forward Sprint -> Arrested Photo Drop!
      finaleDrift:    { pos: new THREE.Vector3(-3.8, 2.75, 24.4),   look: new THREE.Vector3(-0.4, 1.25, 16.5) },
      finaleChase:    { pos: new THREE.Vector3(-3.4, 2.85, 25.4),   look: new THREE.Vector3(0.8, 1.25, 17.4) },
      finaleArrested: { pos: new THREE.Vector3(-3.4, 2.85, 25.4),   look: new THREE.Vector3(0.8, 1.25, 17.4) },
    };

    const curCamPos = CAM_PRESETS[initialMode].pos.clone();
    const curCamLook = CAM_PRESETS[initialMode].look.clone();
    const _vTargetPos = new THREE.Vector3();
    const _vTargetLook = new THREE.Vector3();
    const _vMgrPos = new THREE.Vector3();
    const _vOffPos = new THREE.Vector3();
    const _vPartA = new THREE.Vector3();
    const _vPartB = new THREE.Vector3();
    const projVec = new THREE.Vector3();
    const projTL = new THREE.Vector3();
    const projBR = new THREE.Vector3();
    const flColGreen = col(0x10b981);
    const flColAmber = col(0xf59e0b);

    function isOfficeMode(m) { return m === "officeIntro" || m === "office_p1" || m === "office_p2" || m === "office_p3" || m === "office_p4"; }
    function isCinemaMode(m) { return m === "cinema" || m === "cinemaOff"; }
    function isBoardMode(m) { return m === "board_loss" || m === "board_forecast" || m === "board_limit"; }
    function isFinaleMode(m) { return m === "finaleDrift" || m === "finaleChase" || m === "finaleArrested"; }

    function getCameraPresetForMode(m) {
      if (m === "office_p1" || m === "office_p2" || m === "office_p3" || m === "office_p4") return CAM_PRESETS.officeTop;
      if (isCinemaMode(m)) return CAM_PRESETS.cinema;
      if (isBoardMode(m)) return CAM_PRESETS.board;
      return CAM_PRESETS[m] || CAM_PRESETS.outside;
    }

    function applyVisualsForMode(m) {
      const isAlertState = m === "shock" || m === "analytics" || m === "question";
      const isOffice = isOfficeMode(m);
      const isSaved = m === "carkaroo" || m === "inspectCar" || m === "conclusion" || m === "fleet" || m === "upgradeCar" || isOffice || isFinaleMode(m);
      const screenMode = isSaved ? "carkaroo" : isAlertState ? "shock" : "entry";
      wallScreenCanvas.draw(screenMode);
      tabletCanvas.draw(screenMode);

      if (isAlertState) {
        beaconMat.color.copy(col(0xef4444)); beaconMat.emissive.copy(col(0xef4444));
        st2LedMat.color.copy(col(0xef4444));
        binFillMat.color.copy(col(0xef4444)); binFillMat.emissive.copy(col(0xef4444));
        lampMats.forEach((lm) => lm.color.copy(col(0xfca5a5)));
        scene.fog.color.copy(col(0x14080c)); scene.background.copy(col(0x0c070a));
      } else if (isSaved) {
        beaconMat.color.copy(col(0x10b981)); beaconMat.emissive.copy(col(0x10b981));
        st2LedMat.color.copy(col(0x10b981));
        binFillMat.color.copy(col(0x10b981)); binFillMat.emissive.copy(col(0x10b981));
        lampMats.forEach((lm) => lm.color.copy(col(0xfef9c3)));
        scene.fog.color.copy(col(0x071014)); scene.background.copy(col(0x060b10));
      } else {
        beaconMat.color.copy(col(0x10b981)); beaconMat.emissive.copy(col(0x10b981));
        st2LedMat.color.copy(col(0x10b981));
        binFillMat.color.copy(col(0x10b981)); binFillMat.emissive.copy(col(0x10b981));
        lampMats.forEach((lm) => lm.color.copy(col(0xe2e8f0)));
        scene.fog.color.copy(col(0x070a12)); scene.background.copy(col(0x070a12));
      }

      // Strict Zone Visibility Culling (only active zone renders -> buttery 60fps!)
      cinemaRoom.visible = isCinemaMode(m) || m === "cinemaZoomOut" || m === "boardZoomOut";
      boardRoom.visible = isBoardMode(m) || m === "boardZoomOut";
      fleetHallGroup.visible = m === "fleet";
      mainHallGroup.visible = !isCinemaMode(m) && !isBoardMode(m) && m !== "fleet";
      finaleTeamGroup.visible = m === "finaleChase" || m === "finaleArrested";
      driftSmokeGroup.visible = m === "finaleDrift" || m === "finaleChase";

      officer.root.visible = isOffice || m === "cinemaZoomOut";
      briefcase.visible = isOffice;
      deskHat.visible = isOffice;
      manager.hatGroup.visible = !isOffice;
      tabletFrame.visible = !isOffice;
      deskLampLight.intensity = isOffice ? 0.25 : 0.35;
      managerSpot.intensity = isOffice ? 0.72 : (m === "fleet" ? 0.0 : 1.55);
      fleetLight.intensity = m === "fleet" ? 2.4 : 0.0;
      projBeam.visible = m === "cinema";
      cinemaSpot.intensity = m === "cinema" ? 1.2 : 0.0;
      boardSpot.intensity = isBoardMode(m) ? 1.35 : 0.0;
      exteriorLight.intensity = (m === "outside" || isFinaleMode(m)) ? 1.95 : 0.0;

      renderer.shadowMap.needsUpdate = true;
    }

    function setMode(nextMode, { instant = false } = {}) {
      const prevMode = mode;
      mode = nextMode;
      applyVisualsForMode(mode);

      if (mode === "carkaroo" && prevMode !== "carkaroo" && prevMode !== "inspectCar" && prevMode !== "conclusion" && prevMode !== "fleet" && prevMode !== "upgradeCar") {
        waveProgress = instant ? 1.0 : 0.0;
        rooProgress = instant ? 1.0 : 0.0;
      } else if (mode === "inspectCar" || mode === "conclusion" || mode === "fleet" || mode === "upgradeCar" || isOfficeMode(mode) || isCinemaMode(mode) || isBoardMode(mode)) {
        rooProgress = 1.0;
        waveProgress = 1.0;
      } else if (mode !== "carkaroo") {
        rooProgress = 0.0;
        waveProgress = 1.0;
      }

      if (mode !== "inspectCar" && mode !== "upgradeCar") { carOpened = false; carActivePart = -1; carInspectYaw = 0; }

      if (mode === "office_p1") { activePaperKey = "p1"; paperSheets.p1.ensure(); }
      else if (mode === "office_p2") { activePaperKey = "p2"; paperSheets.p2.ensure(); }
      else if (mode === "office_p3") { activePaperKey = "p3"; paperSheets.p3.ensure(); }
      else if (mode === "office_p4") { activePaperKey = "p4"; paperSheets.p4.ensure(); }
      else activePaperKey = null;

      if (mode === "board_loss") {
        boardTopic = "loss"; boardDrawProg = instant ? 1 : 0; boardExplainProg = instant ? 1 : 0; boardExplainTarget = instant ? 1 : 0;
        boardCanvas.draw(boardTopic, boardDrawProg, boardExplainProg, boardThresh, 0);
      } else if (mode === "board_forecast") {
        boardTopic = "forecast"; boardDrawProg = instant ? 1 : 0; boardExplainProg = instant ? 1 : 0; boardExplainTarget = instant ? 1 : 0;
        boardCanvas.draw(boardTopic, boardDrawProg, boardExplainProg, boardThresh, 0);
      } else if (mode === "board_limit") {
        boardTopic = "limit"; boardDrawProg = 1; boardLimitProg = instant ? 1 : 0; boardLimitRunning = false;
        boardExplainProg = instant ? 1 : 0; boardExplainTarget = instant ? 1 : 0;
        boardCanvas.draw("limit", 1, boardExplainProg, boardThresh, boardLimitProg);
      }

      if (mode === "finaleDrift") {
        finaleDriftT = instant ? 1 : 0;
        finaleChaseT = 0;
        finaleShake = 0;
        driftStartedInside = !instant;
        if (!instant) {
          // Start camera inside the Manager's factory hall watching Roo drift out through the bay doors!
          curCamPos.set(1.8, 3.2, 8.8);
          curCamLook.set(-1.2, 1.0, 2.2);
        }
      } else if (mode === "finaleChase") {
        finaleDriftT = 1;
        finaleChaseT = instant ? 1 : 0;
        finaleShake = 0;
        driftStartedInside = false;
      } else if (mode === "finaleArrested") {
        finaleDriftT = 1;
        finaleChaseT = 1;
        finaleShake = instant ? 0 : 0.75;
        driftStartedInside = false;
      }

      if (instant || mode === "fleet" || prevMode === "fleet") {
        const preset = getCameraPresetForMode(mode);
        curCamPos.copy(preset.pos);
        curCamLook.copy(preset.look);
        const isAlertState = mode === "shock" || mode === "analytics" || mode === "question";
        binLevel = isAlertState ? 0.04 : 0.94;
        beltSpeed = isAlertState ? 0 : 1;
      }
    }

    function setCarBuildState({ opened, activePart } = {}) {
      if (typeof opened === "boolean") carOpened = opened;
      if (typeof activePart === "number") carActivePart = activePart;
    }

    function setV2Upgrades(setOrArray) {
      v2ActiveSet = new Set(setOrArray || []);
      if (roo.v2Parts) {
        Object.entries(roo.v2Parts).forEach(([k, grp]) => {
          grp.visible = v2ActiveSet.has(k);
        });
      }
      renderer.shadowMap.needsUpdate = true;
    }

    function setPaperState(paperKey, stateObj) {
      if (paperSheets[paperKey]) paperSheets[paperKey].draw(stateObj || {});
    }

    function setBoardState({ topic, explain = false, thresh = "050", instant = false } = {}) {
      if (topic) boardTopic = topic;
      if (thresh) boardThresh = thresh;
      boardExplainTarget = explain ? 1 : 0;
      if (instant) { boardDrawProg = 1; boardExplainProg = boardExplainTarget; }
      boardCanvas.draw(boardTopic, boardDrawProg, boardExplainProg, boardThresh, boardLimitProg);
    }

    function replayBoardLimit() {
      boardTopic = "limit";
      boardLimitProg = 0;
      boardLimitRunning = true;
      boardExplainTarget = 1;
      boardExplainProg = 0;
      boardCanvas.draw("limit", 1, 0, boardThresh, 0);
    }

    function triggerWave() { waveProgress = 0.0; }

    function resize() {
      const w = containerEl.clientWidth || window.innerWidth || 1280;
      const h = containerEl.clientHeight || window.innerHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    function updateOverlays() {
      const w = containerEl.clientWidth || window.innerWidth;
      const h = containerEl.clientHeight || window.innerHeight;

      if (bubbleEl) {
        const anchor = mode === "officeIntro"
          ? officer.bubbleAnchor
          : mode === "finaleDrift"
            ? outsideRooBubbleAnchor
            : mode === "finaleChase"
              ? teamMembers[0].person.bubbleAnchor
              : manager.bubbleAnchor;
        anchor.getWorldPosition(projVec);
        projVec.project(camera);
        const rawX = (projVec.x * 0.5 + 0.5) * w;
        const rawY = (-projVec.y * 0.5 + 0.5) * h;
        const padX = Math.min(220, w * 0.21);
        bubbleEl.style.left = `${Math.max(padX, Math.min(w - padX, rawX)).toFixed(1)}px`;
        bubbleEl.style.top = `${Math.max(145, Math.min(h - 145, rawY)).toFixed(1)}px`;
      }

      if (cinemaOverlayEl) {
        if (isCinemaMode(mode)) {
          if (!cinemaOverlayEl.classList.contains("media-fullscreen")) {
            screenTL.getWorldPosition(projTL); projTL.project(camera);
            screenBR.getWorldPosition(projBR); projBR.project(camera);
            const x1 = (projTL.x * 0.5 + 0.5) * w;
            const y1 = (-projTL.y * 0.5 + 0.5) * h;
            const x2 = (projBR.x * 0.5 + 0.5) * w;
            const y2 = (-projBR.y * 0.5 + 0.5) * h;
            cinemaOverlayEl.style.left = `${x1.toFixed(1)}px`;
            cinemaOverlayEl.style.top = `${y1.toFixed(1)}px`;
            cinemaOverlayEl.style.width = `${Math.max(200, x2 - x1).toFixed(1)}px`;
            cinemaOverlayEl.style.height = `${Math.max(120, y2 - y1).toFixed(1)}px`;
          }
          cinemaOverlayEl.classList.add("visible");
          cinemaOverlayEl.classList.toggle("power-off", mode === "cinemaOff");
        } else {
          cinemaOverlayEl.classList.remove("visible", "power-off", "media-fullscreen");
        }
      }
    }

    function animate(now) {
      if (!isSlideVisible) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const damp = 1 - Math.exp(-3.5 * dt);
      const fastDamp = 1 - Math.exp(-7.0 * dt);

      // Lightweight shadow refresh (~3Hz) only when needed -> zero frame spikes!
      if (now - lastShadowUpdate > 320) {
        lastShadowUpdate = now;
        renderer.shadowMap.needsUpdate = true;
      }

      // 1. Camera Choreography + Subtle Parallax (Zero per-frame Vector3 allocations!)
      smoothMX += (mouseNX - smoothMX) * damp;
      smoothMY += (mouseNY - smoothMY) * damp;
      const preset = getCameraPresetForMode(mode);
      _vTargetPos.copy(preset.pos);
      _vTargetLook.copy(preset.look);

      if (mode === "inspectCar" || mode === "upgradeCar") {
        const r = mode === "upgradeCar" ? 2.65 : 2.45;
        const baseYaw = 0.58 + carInspectYaw + smoothMX * 0.18;
        const xBias = mode === "upgradeCar" ? 0.72 : 0.45;
        _vTargetPos.set(-1.65 + Math.sin(baseYaw) * r + xBias, 1.72 - smoothMY * 0.16, 1.63 + Math.cos(baseYaw) * r);
      } else if (activePaperKey) {
        _vTargetPos.x += smoothMX * 0.12; _vTargetPos.z += smoothMY * 0.08;
      } else if (isCinemaMode(mode) || isBoardMode(mode)) {
        _vTargetPos.x += smoothMX * 0.14; _vTargetPos.y += -smoothMY * 0.08;
      } else if (mode === "finaleDrift" && finaleDriftT < 0.78) {
        // Dynamic tracking camera sweeps smoothly out of the Manager's factory hall following Roo's drift!
        const camU = Math.min(1, finaleDriftT / 0.78);
        const ce = 1 - Math.pow(1 - camU, 2.2);
        _vTargetPos.set(1.8 + (-3.8 - 1.8) * ce, 3.2 + (2.75 - 3.2) * ce, 8.8 + (24.4 - 8.8) * ce);
        _vTargetLook.set(outsideRoo.root.position.x * 0.65, 1.15, outsideRoo.root.position.z);
      } else {
        _vTargetPos.x += smoothMX * 0.38 + Math.sin(elapsed * 0.40) * 0.08;
        _vTargetPos.y += -smoothMY * 0.16 + Math.cos(elapsed * 0.34) * 0.04;
      }

      curCamPos.lerp(_vTargetPos, damp);
      curCamLook.lerp(_vTargetLook, damp);
      camera.position.copy(curCamPos);
      if (finaleShake > 0.01) {
        camera.position.y += Math.sin(elapsed * 55) * finaleShake * 0.20;
        camera.position.x += Math.cos(elapsed * 48) * finaleShake * 0.12;
        finaleShake *= Math.exp(-5.5 * dt);
      }
      camera.lookAt(curCamLook);

      // Exterior Facade Visibility (cleanly hides once camera passes inside!)
      const showExt = curCamPos.z > 12.1 || mode === "outside" || isFinaleMode(mode);
      facadeGroup.visible = showExt;
      outsideRoo.root.visible = showExt;

      // Outside Roo Animation: Slide 1 Idle vs Slide 20 Drifting Out -> Bolting Away!
      if (mode === "outside") {
        outsideRoo.root.position.set(-0.95, Math.sin(elapsed * 2.2) * 0.012, 17.6);
        outsideRoo.root.rotation.set(0, Math.PI * 0.44, 0);
      } else if (mode === "finaleDrift") {
        finaleDriftT = Math.min(1, finaleDriftT + dt * 0.44);
        const u = finaleDriftT;
        // S-curve drift path from Manager's Factory Floor (x=-1.6, z=3.2) through open bay doors (z=12.2) -> Courtyard (x=-1.1, z=17.4)
        const e = 1 - Math.pow(1 - u, 2.6);
        const rx = -1.6 + Math.sin(u * Math.PI * 1.15) * 1.35 + e * 0.55;
        const rz = 3.2 + e * 14.3;
        // Dramatic sideways drift yaw + slight body roll during the slide!
        const driftSlide = Math.sin(Math.min(1, u * 1.25) * Math.PI);
        const yaw = -Math.PI * 0.5 + driftSlide * 0.85 + (u > 0.75 ? ((u - 0.75) / 0.25) * 0.52 : 0);
        outsideRoo.root.position.set(rx, u < 0.96 ? Math.abs(Math.sin(elapsed * 22)) * 0.02 : 0, rz);
        outsideRoo.root.rotation.set(0, yaw, driftSlide * 0.09);
        if (u < 0.96) outsideRoo.wheels.forEach((w) => { w.rotation.z -= dt * 18; });

        // Drift smoke puffs trailing behind Roo's rear tires!
        driftPuffs.forEach((pf) => {
          pf.life += dt * 1.8;
          if (pf.life >= 1) {
            pf.life -= 1;
            pf.ox = rx - Math.cos(yaw) * 0.6 + (Math.random() - 0.5) * 0.35;
            pf.oz = rz + Math.sin(yaw) * 0.6 + (Math.random() - 0.5) * 0.35;
          }
          const activeSmoke = u < 0.92;
          pf.mesh.visible = activeSmoke;
          if (activeSmoke) {
            pf.mesh.position.set(pf.ox, 0.18 + pf.life * 0.55, pf.oz);
            const sc = 0.5 + pf.life * 1.8;
            pf.mesh.scale.setScalar(sc);
            pf.mat.opacity = (1 - pf.life) * 0.52;
          }
        });
      } else if (mode === "finaleChase" || mode === "finaleArrested") {
        // Continuous forward sprint chase — NEVER oscillates backward!
        if (mode === "finaleChase") {
          finaleChaseT = Math.min(1, finaleChaseT + dt * 0.24);
        }
        const chaseDist = finaleChaseT * 8.4; // Steady smooth forward progress!
        const rx = -1.0 + chaseDist * 1.05;
        const rz = 17.4 + Math.sin(finaleChaseT * Math.PI * 1.2) * 0.45;
        outsideRoo.root.position.set(rx, mode === "finaleChase" ? Math.abs(Math.sin(elapsed * 26)) * 0.025 : 0, rz);
        outsideRoo.root.rotation.set(0, -0.06, 0);
        if (mode === "finaleChase") {
          outsideRoo.wheels.forEach((w) => { w.rotation.z -= dt * 22; });
        }

        // Tire dust trail during sprint
        driftPuffs.forEach((pf) => {
          pf.life += dt * 2.2;
          if (pf.life >= 1) {
            pf.life -= 1;
            pf.ox = rx - 0.85;
            pf.oz = rz + (Math.random() - 0.5) * 0.4;
          }
          pf.mesh.visible = mode === "finaleChase";
          if (pf.mesh.visible) {
            pf.mesh.position.set(pf.ox, 0.16 + pf.life * 0.42, pf.oz);
            pf.mesh.scale.setScalar(0.45 + pf.life * 1.4);
            pf.mat.opacity = (1 - pf.life) * 0.42;
          }
        });

        // 3 Sculpted Team Members Bursting Forward Out of Factory Chasing Roo (Realistic Running Gait!)
        teamMembers.forEach((tm, i) => {
          const p = tm.person;
          const myDist = Math.max(0, chaseDist - tm.lag * 0.65);
          // First 1.6m: exit straight out of the factory doorway; then sprint continuously forward right toward Roo!
          let px, pz, heading;
          if (myDist < 1.6) {
            const outU = myDist / 1.6;
            px = -2.2 - i * 0.65 + outU * 0.8;
            pz = 12.0 + outU * (tm.laneZ - 12.0);
            heading = 0.28;
          } else {
            const runForward = myDist - 1.6;
            px = -1.4 - i * 0.65 + runForward * 1.02;
            pz = tm.laneZ;
            heading = Math.PI * 0.5;
          }
          const isRunning = mode === "finaleChase" && finaleChaseT < 0.99;
          const phase = elapsed * 13.5 + i * 2.1;
          const stride = isRunning ? Math.sin(phase) : 0;
          const hop = isRunning ? Math.abs(Math.sin(phase)) * 0.14 : 0;

          p.root.position.set(px, hop, pz);
          p.root.rotation.y = heading;
          p.upperBody.rotation.x = isRunning ? 0.26 : 0.08;
          p.upperBody.rotation.y = stride * 0.15;
          p.headPivot.rotation.x = isRunning ? -0.14 : 0;
          p.armL.rotation.x = -stride * 0.98;
          p.armL.rotation.z = -0.10;
          p.armR.rotation.x = stride * 0.98;
          p.armR.rotation.z = 0.10;
          p.forearmL.rotation.x = isRunning ? -1.18 : -0.25;
          p.forearmR.rotation.x = isRunning ? -1.18 : -0.25;
          if (p.legs.length === 2) {
            p.legs[0].rotation.x = stride * 0.92;
            p.legs[1].rotation.x = -stride * 0.92;
          }
        });
      }

      // 2. Main Factory Hall Updates (only when mainHallGroup is visible!)
      if (mainHallGroup.visible) {
        const isAlert = mode === "shock" || mode === "analytics" || mode === "question";
        const isSaved = mode === "carkaroo" || mode === "inspectCar" || mode === "conclusion" || mode === "fleet" || mode === "upgradeCar" || isOfficeMode(mode) || isFinaleMode(mode);
        const targetBin = isAlert ? 0.04 : isSaved ? (rooProgress > 0.62 ? 0.96 : 0.18) : 0.88;
        binLevel += (targetBin - binLevel) * (isAlert ? fastDamp * 0.6 : damp);
        binFill.scale.y = Math.max(0.03, binLevel);
        binFill.position.y = 1.07 + 0.39 * binFill.scale.y;

        const targetSpeed = isAlert ? 0 : isSaved ? (rooProgress > 0.55 ? 1.25 : 0.15) : 1.0;
        beltSpeed += (targetSpeed - beltSpeed) * damp;
        conveyorParts.forEach((p) => {
          p.position.x += beltSpeed * 1.45 * dt;
          if (p.position.x > 4.0) p.position.x -= 8.52;
        });

        if (isAlert) {
          beaconRotor.rotation.y += dt * 7.5;
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8.0);
          strobeConeMat.opacity = 0.16 + pulse * 0.14;
          alarmLight.intensity = 1.4 + pulse * 1.8;
          carkarooLight.intensity += (0 - carkarooLight.intensity) * damp;
        } else if (isSaved) {
          strobeConeMat.opacity = 0;
          alarmLight.intensity += (0 - alarmLight.intensity) * damp;
          carkarooLight.intensity += (1.65 - carkarooLight.intensity) * damp;
        } else {
          strobeConeMat.opacity = 0;
          alarmLight.intensity += (0 - alarmLight.intensity) * damp;
          carkarooLight.intensity += (0.45 - carkarooLight.intensity) * damp;
        }

        // Manager & Officer Pose
        const inOffice = isOfficeMode(mode);
        if (inOffice || mode === "cinemaZoomOut") {
          const standOffset = mode === "cinemaZoomOut" ? 0.25 : 0;
          _vMgrPos.set(1.88 + standOffset, 0.56, -0.35);
          manager.root.position.lerp(_vMgrPos, fastDamp);
          manager.root.rotation.y += ((mode === "cinemaZoomOut" ? Math.PI * 0.45 : -Math.PI * 0.50) - manager.root.rotation.y) * fastDamp;
          manager.upperBody.rotation.x += ((mode === "cinemaZoomOut" ? 0.0 : 0.14) - manager.upperBody.rotation.x) * damp;
          manager.headPivot.rotation.x += ((mode === "cinemaZoomOut" ? 0.0 : 0.34) + Math.sin(elapsed * 2.2) * 0.04 - manager.headPivot.rotation.x) * damp;
          manager.armL.rotation.x += (-0.98 - manager.armL.rotation.x) * damp;
          manager.forearmL.rotation.x += (-0.34 - manager.forearmL.rotation.x) * damp;
          manager.armR.rotation.x += (-0.92 - manager.armR.rotation.x) * damp;
          manager.armR.rotation.z += (0.08 - manager.armR.rotation.z) * damp;
          manager.forearmR.rotation.x += (-0.36 - manager.forearmR.rotation.x) * damp;

          _vOffPos.set(-1.42, 0.56, -0.45);
          officer.root.position.lerp(_vOffPos, fastDamp);
          officer.root.rotation.y += (Math.PI * 0.48 - officer.root.rotation.y) * fastDamp;
          officer.upperBody.rotation.x += (0.12 - officer.upperBody.rotation.x) * damp;
          officer.headPivot.rotation.x += (0.28 - officer.headPivot.rotation.x) * damp;
          officer.armR.rotation.x += ((activePaperKey ? -1.04 : -0.82) + Math.sin(elapsed * 2.6) * 0.04 - officer.armR.rotation.x) * damp;
          officer.forearmR.rotation.x += (-0.28 - officer.forearmR.rotation.x) * damp;
          officer.armL.rotation.x += (-0.72 - officer.armL.rotation.x) * damp;
          officer.forearmL.rotation.x += (-0.32 - officer.forearmL.rotation.x) * damp;
        } else {
          _vMgrPos.set(-0.65, 0.56, 0.85);
          manager.root.position.lerp(_vMgrPos, fastDamp);
          manager.root.rotation.y += (-0.42 - manager.root.rotation.y) * fastDamp;
          const breathe = Math.sin(elapsed * 2.4) * 0.015;
          if (mode === "shock") {
            manager.upperBody.rotation.x += (-0.18 - manager.upperBody.rotation.x) * fastDamp;
            manager.upperBody.rotation.y += (Math.sin(elapsed * 10) * 0.035 - manager.upperBody.rotation.y) * fastDamp;
            manager.headPivot.rotation.x += (0.24 - manager.headPivot.rotation.x) * fastDamp;
            manager.armL.rotation.x += (-0.95 - manager.armL.rotation.x) * fastDamp;
            manager.armL.rotation.z += (-0.08 - manager.armL.rotation.z) * fastDamp;
            manager.forearmL.rotation.x += (-0.65 - manager.forearmL.rotation.x) * fastDamp;
            manager.armR.rotation.x += (-2.05 + Math.sin(elapsed * 6.5) * 0.08 - manager.armR.rotation.x) * fastDamp;
            manager.armR.rotation.z += (-0.52 - manager.armR.rotation.z) * fastDamp;
            manager.forearmR.rotation.x += (-0.30 - manager.forearmR.rotation.x) * fastDamp;
            manager.mouth.scale.set(1.3, 1, 1.35);
          } else if (mode === "carkaroo" || mode === "conclusion" || mode === "inspectCar" || mode === "upgradeCar" || isFinaleMode(mode)) {
            const cheer = Math.sin(elapsed * 5.2) * 0.14;
            manager.upperBody.rotation.x += (breathe - manager.upperBody.rotation.x) * damp;
            manager.upperBody.rotation.y += (-0.12 - manager.upperBody.rotation.y) * damp;
            manager.headPivot.rotation.x += (0.04 - manager.headPivot.rotation.x) * damp;
            // Left arm holds saved green tablet cleanly at chest level while empty right arm cheers cleanly OUTWARD away from hard hat!
            manager.armL.rotation.x += (-0.78 - manager.armL.rotation.x) * fastDamp;
            manager.armL.rotation.z += (-0.10 - manager.armL.rotation.z) * fastDamp;
            manager.forearmL.rotation.x += (-0.62 - manager.forearmL.rotation.x) * fastDamp;
            manager.armR.rotation.x += (-2.38 + cheer - manager.armR.rotation.x) * fastDamp;
            manager.armR.rotation.z += (-0.55 - manager.armR.rotation.z) * fastDamp;
            manager.forearmR.rotation.x += (-0.18 - manager.forearmR.rotation.x) * fastDamp;
            manager.mouth.scale.set(1.5, 1, 0.65);
          } else {
            manager.upperBody.rotation.x += (0.08 + breathe - manager.upperBody.rotation.x) * damp;
            manager.upperBody.rotation.y += (0 - manager.upperBody.rotation.y) * damp;
            manager.headPivot.rotation.x += (0.34 - manager.headPivot.rotation.x) * damp;
            manager.armL.rotation.x += (-0.82 - manager.armL.rotation.x) * damp;
            manager.armL.rotation.z += (-0.08 - manager.armL.rotation.z) * damp;
            manager.forearmL.rotation.x += (-0.75 - manager.forearmL.rotation.x) * damp;
            manager.armR.rotation.x += (-0.25 - manager.armR.rotation.x) * damp;
            manager.armR.rotation.z += (0.08 - manager.armR.rotation.z) * damp;
            manager.forearmR.rotation.x += (-0.20 - manager.forearmR.rotation.x) * damp;
            manager.mouth.scale.set(1.1, 1, 0.32);
          }
        }

        // Desk Papers Sliding
        const order = ["p1", "p2", "p3", "p4"];
        const activeIdx = activePaperKey ? order.indexOf(activePaperKey) : -1;
        order.forEach((key, idx) => {
          const mesh = paperMeshes[key];
          if (!mesh) return;
          const shouldShow = inOffice && idx <= activeIdx;
          mesh.visible = shouldShow;
          if (!shouldShow) { mesh.position.set(-0.95, 0.862 + idx * 0.011, 0.14); mesh.rotation.y = 0.25; return; }
          const isTop = idx === activeIdx;
          mesh.position.x += ((isTop ? 0.0 : -0.16 + idx * 0.05) - mesh.position.x) * fastDamp;
          mesh.position.y += ((0.864 + idx * 0.012) - mesh.position.y) * fastDamp;
          mesh.position.z += ((isTop ? 0.02 : -0.04 + idx * 0.03) - mesh.position.z) * fastDamp;
          mesh.rotation.y += ((isTop ? 0.0 : (idx % 2 === 0 ? -0.09 : 0.07)) - mesh.rotation.y) * fastDamp;
        });

        // Main Real 3D Carkaroo Car + Explode (Slide 5) + Live v2.0 Upgrades (Slide 19)
        roo.root.visible = !isFinaleMode(mode); // Hidden inside during Finale since outsideRoo IS Roo drifting out!
        if (isSaved && roo.root.visible) {
          rooProgress = Math.min(1, rooProgress + dt * 0.50);
          const p1 = Math.min(1, rooProgress / 0.65);
          const e1 = 1 - Math.pow(1 - p1, 3);
          const p2 = Math.max(0, (rooProgress - 0.58) / 0.42);
          const e2 = 1 - Math.pow(1 - p2, 3);

          roo.root.position.x = -6.6 + e1 * 4.95;
          roo.root.position.z = 2.65 - e2 * 1.02;
          roo.root.rotation.y = e2 * (Math.PI * 0.36);
          roo.root.position.y = rooProgress < 0.98 ? Math.abs(Math.sin(elapsed * 18)) * 0.015 : 0;
          roo.beam.visible = mode !== "inspectCar" && mode !== "upgradeCar";
          roo.cargo.visible = mode !== "inspectCar" && mode !== "upgradeCar" && rooProgress < 0.85;
          if (roo.carSpot) roo.carSpot.intensity = (mode === "inspectCar" || mode === "upgradeCar") ? 2.2 : 1.4;
          tapeGlowMat.opacity = 0.42 + Math.sin(elapsed * 5) * 0.14;

          if (roo.frontPivots) {
            const steer = (mode === "upgradeCar" && v2ActiveSet.has("steer"))
              ? Math.sin(elapsed * 2.8) * 0.42
              : (rooProgress > 0.56 && rooProgress < 0.94) ? 0.34 : 0;
            roo.frontPivots.forEach((fp) => { fp.rotation.y += (steer - fp.rotation.y) * fastDamp; });
          }
          if (rooProgress < 0.98 || (mode === "upgradeCar" && v2ActiveSet.has("radar"))) {
            roo.wheels.forEach((w) => { w.rotation.z -= dt * (mode === "upgradeCar" ? 4.5 : 11); });
          }

          if (roo.topDeckGroup) {
            roo.topDeckGroup.position.y += ((carOpened ? 1.18 : 0.76) - roo.topDeckGroup.position.y) * fastDamp;
          }
          if (roo.partSpecs && roo.partSpecs.length) {
            let activePartObj = null;
            roo.partSpecs.forEach((ps, idx) => {
              const isAct = carOpened && idx === carActivePart;
              if (isAct) activePartObj = ps;
              const deckLift = (carOpened && ps.onTopDeck) ? 0.42 : 0;
              ps.mesh.position.x += ((isAct ? ps.extractPos.x : ps.homePos.x) - ps.mesh.position.x) * fastDamp;
              ps.mesh.position.y += ((isAct ? ps.extractPos.y + Math.sin(elapsed * 2.8) * 0.04 : ps.homePos.y + deckLift) - ps.mesh.position.y) * fastDamp;
              ps.mesh.position.z += ((isAct ? ps.extractPos.z : ps.homePos.z) - ps.mesh.position.z) * fastDamp;
              ps.curScale += ((isAct ? ps.extractScale : (ps.hiddenWhenDocked ? 0.01 : 1.0)) - ps.curScale) * fastDamp;
              ps.mesh.scale.setScalar(ps.curScale);
              ps.mesh.visible = !ps.hiddenWhenDocked || ps.curScale > 0.06;
              if (isAct) ps.mesh.rotation.y += dt * 1.1;
              else ps.mesh.rotation.y += (0 - ps.mesh.rotation.y) * fastDamp;
            });
            if (activePartObj && roo.tetherBeam) {
              _vPartA.copy(activePartObj.homePos).multiplyScalar(0.46);
              _vPartB.copy(activePartObj.mesh.position).multiplyScalar(0.46);
              roo.tetherBeam.position.copy(_vPartA).lerp(_vPartB, 0.5);
              roo.tetherBeam.scale.set(1, Math.max(0.05, _vPartA.distanceTo(_vPartB)), 1);
              roo.tetherBeam.visible = true; roo.tetherMat.opacity = 0.65;
            } else if (roo.tetherBeam) {
              roo.tetherBeam.visible = false;
            }
          }
        } else if (roo.root.visible) {
          roo.root.position.set(-7.4, 0, 2.65); roo.root.rotation.y = 0;
          roo.beam.visible = false; roo.cargo.visible = true;
          if (roo.carSpot) roo.carSpot.intensity = 0.2;
          if (roo.tetherBeam) roo.tetherBeam.visible = false;
          tapeGlowMat.opacity = 0.08;
        }

        if (waveProgress < 1.0) {
          waveProgress = Math.min(1.0, waveProgress + dt * 1.15);
          const s = 0.6 + waveProgress * 14.5;
          waveRing.scale.set(s, s, 1); waveMat.opacity = (1 - waveProgress) * 0.82; waveRing.visible = true;
        } else {
          waveRing.visible = false;
        }
      }

      // 2B. Slide 18: Wide 5-Station Multi-AGV Factory Hall (Each Roo Drives to Its Own Station!)
      if (fleetHallGroup.visible) {
        fleetUnits.forEach(({ def, agv, bin, binMat, ledMat }) => {
          const u = (elapsed * def.speed + def.phase) % 1;
          const startX = -8.2;
          const stopZ = def.z - def.side * 1.48;
          let x = startX, z = 0.2, yaw = 0, carrying = true, binLv = 0.4;

          if (u < 0.30) {
            // Segment 1: Cruise down central highway from AGV Depot -> Station branch
            const t = u / 0.30;
            x = startX + (def.x - startX) * t;
            z = 0.2;
            yaw = 0;
            carrying = true;
            binLv = Math.max(0.18, 0.55 - t * 0.35);
          } else if (u < 0.48) {
            // Segment 2: Turn onto station spur lane & pull up to station bin
            const t = (u - 0.30) / 0.18;
            x = def.x;
            z = 0.2 + (stopZ - 0.2) * t;
            yaw = def.side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5;
            carrying = true;
            binLv = 0.18;
          } else if (u < 0.60) {
            // Segment 3: Delivering! Bin refills bright green
            const t = (u - 0.48) / 0.12;
            x = def.x;
            z = stopZ;
            yaw = def.side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5;
            carrying = t < 0.45;
            binLv = 0.2 + t * 0.80;
          } else if (u < 0.76) {
            // Segment 4: Exit station spur back to highway
            const t = (u - 0.60) / 0.16;
            x = def.x;
            z = stopZ + (0.2 - stopZ) * t;
            yaw = def.side === -1 ? -Math.PI * 0.5 : Math.PI * 0.5;
            carrying = false;
            binLv = 0.95 - t * 0.15;
          } else {
            // Segment 5: Return to AGV Depot for next load
            const t = (u - 0.76) / 0.24;
            x = def.x + (startX - def.x) * t;
            z = 0.2;
            yaw = Math.PI;
            carrying = false;
            binLv = 0.80 - t * 0.25;
          }

          agv.root.position.set(x, 0, z);
          agv.root.rotation.y = yaw;
          agv.cargo.visible = carrying;
          if (u < 0.48 || u >= 0.60) {
            agv.wheels.forEach((w) => { w.rotation.z -= dt * 10; });
          }

          bin.scale.y = Math.max(0.15, binLv);
          bin.position.y = 0.20 + 0.36 * bin.scale.y;
          const isLow = binLv < 0.36;
          binMat.color.copy(isLow ? flColAmber : flColGreen);
          binMat.emissive.copy(isLow ? flColAmber : flColGreen);
          ledMat.color.copy(isLow ? flColAmber : flColGreen);
          ledMat.emissive.copy(isLow ? flColAmber : flColGreen);
        });
      }

      // 3. Screening Room Characters
      if (cinemaRoom.visible) {
        const standCinema = mode === "cinemaOff" || mode === "boardZoomOut";
        cinemaManager.root.position.y += ((standCinema ? 0.22 : 0.0) - cinemaManager.root.position.y) * damp;
        cinemaOfficer.root.position.y += ((standCinema ? 0.22 : 0.0) - cinemaOfficer.root.position.y) * damp;
        cinemaManager.headPivot.rotation.x = -0.10 + Math.sin(elapsed * 1.4) * 0.03;
        cinemaOfficer.headPivot.rotation.x = -0.10 + Math.cos(elapsed * 1.6) * 0.03;
      }

      // 4. Analysis Board Room (Loss Graph, Forecast Graph & Live Trip #15 Car Replay!)
      if (boardRoom.visible && isBoardMode(mode)) {
        let dirty = false;
        if (boardTopic === "limit") {
          if (boardLimitRunning && boardLimitProg < 1) {
            boardLimitProg = Math.min(1, boardLimitProg + dt * 0.58);
            dirty = true;
          }
          if (boardExplainTarget > boardExplainProg) {
            boardExplainProg = Math.min(1, boardExplainProg + dt * 0.68);
            dirty = true;
          }
        } else {
          if (boardDrawProg < 1) { boardDrawProg = Math.min(1, boardDrawProg + dt * 0.65); dirty = true; }
          if (boardExplainTarget > boardExplainProg) { boardExplainProg = Math.min(1, boardExplainProg + dt * 0.72); dirty = true; }
        }
        if (dirty && now - lastBoardDrawTime > 36) {
          lastBoardDrawTime = now;
          boardCanvas.draw(boardTopic, boardDrawProg, boardExplainProg, boardThresh, boardLimitProg);
        }

        const isActivelyDrawing = dirty;
        const writeSweep = isActivelyDrawing ? Math.sin(elapsed * 9.5) * 0.18 : Math.sin(elapsed * 1.8) * 0.04;
        const writeHeight = boardExplainTarget > 0 ? -1.06 : -1.32;
        analyst.armL.rotation.x += (writeHeight + writeSweep * 0.45 - analyst.armL.rotation.x) * fastDamp;
        analyst.armL.rotation.z += (0.08 + writeSweep * 0.35 - analyst.armL.rotation.z) * fastDamp;
        analyst.forearmL.rotation.x += (-0.34 - analyst.forearmL.rotation.x) * fastDamp;
        analyst.headPivot.rotation.y = -0.14 + writeSweep * 0.25;
        boardManager.headPivot.rotation.x = -0.08 + Math.sin(elapsed * 1.7) * 0.04;
        boardOfficer.headPivot.rotation.x = -0.06 + Math.cos(elapsed * 1.5) * 0.04;
      }

      renderer.render(scene, camera);
      updateOverlays();
    }

    function setActiveSlide(active) {
      isSlideVisible = Boolean(active);
      if (isSlideVisible) {
        resize();
        if (!rafId) { lastTime = performance.now(); rafId = requestAnimationFrame(animate); }
      } else if (rafId) {
        cancelAnimationFrame(rafId); rafId = null;
      }
    }

    window.addEventListener("resize", () => { if (isSlideVisible) resize(); });
    applyVisualsForMode(initialMode);
    resize();

    return { setMode, setCarBuildState, setV2Upgrades, setPaperState, setBoardState, replayBoardLimit, setActiveSlide, setPointer, resize, triggerWave };
  }

  window.Factory3DStage = createFactory3DStage;
})();
