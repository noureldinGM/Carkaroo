/* ==========================================================================
   CARKAROO — 3D MODELED MANAGER'S OFFICE MEETING ENGINE (ACT 2: SLIDES 6–9)
   100% Offline Three.js WebGL Architectural Diorama — Zero External Assets.
   Models:
   - Glass-walled factory executive office overlooking the dimmed factory floor
   - Wood-slat accent wall, linear brass pendant lamp, polished walnut conference
     table, executive leather chairs, Manager's yellow hard hat resting on table,
     laptop, coffee mug, and stacked briefing papers
   - Two articulated 3D characters:
       1. Factory Manager (exact continuity from Act 1) seated at table
       2. Carkaroo Engineer / Officer presenting & sliding 3D briefing papers
          across the conference table to the Manager
   - Dynamic live 3D Office Presentation Wall Board + Animated Tabletop Paper
     updating per slide: TTE Quantiles (Slide 6), Shortage Risk (Slide 7),
     Optimization Planner (Slide 8), Dataset & IR Calibration (Slide 9)
   ========================================================================== */
(() => {
  "use strict";

  function col(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function makeWalnutTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 512, 512);
    g.addColorStop(0, "#3d2618");
    g.addColorStop(0.5, "#4c3120");
    g.addColorStop(1, "#331f14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Organic fine walnut wood grain streaks
    for (let y = 0; y < 512; y += 3) {
      const alpha = 0.04 + ((y * 37) % 10) * 0.008;
      ctx.fillStyle = y % 6 === 0 ? `rgba(18, 10, 6, ${alpha})` : `rgba(130, 88, 56, ${alpha * 0.65})`;
      ctx.fillRect(0, y, 512, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function makeOfficeFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#111622";
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    return tex;
  }

  function makePaperTexture(title, lines, accent = "#f6c21c") {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 340;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, 256, 340);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 256, 52);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 48, 256, 6);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px monospace";
    ctx.fillText(title, 14, 32);

    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 17px monospace";
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, 16, 92 + idx * 32);
    });

    // Mini chart accent at bottom of paper
    ctx.fillStyle = accent;
    [52, 84, 118, 66].forEach((h, i) => {
      ctx.fillRect(24 + i * 54, 312 - h * 0.7, 34, h * 0.7);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Dynamic Wall Presentation Board Canvas (renders live diagrams for Slides 6, 7, 8, 9!)
  function makePresentationBoardCanvas() {
    const c = document.createElement("canvas");
    c.width = 768; c.height = 420;
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;

    function draw(topic, beat = 0, extra = {}) {
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#0b111e";
      ctx.fillRect(0, 0, 768, 420);

      // Subtle blueprint grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = 1.5;
      for (let x = 0; x <= 768; x += 48) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 420); ctx.stroke();
      }
      for (let y = 0; y <= 420; y += 48) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(768, y); ctx.stroke();
      }

      ctx.strokeStyle = "rgba(246, 194, 28, 0.55)";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 752, 404);

      if (topic === "tte") {
        ctx.fillStyle = "#f6c21c";
        ctx.font = "bold 20px monospace";
        ctx.fillText("MODEL 01 · TTE QUANTILE REGRESSION", 32, 46);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 36px sans-serif";
        ctx.fillText(beat ? "P20 / P50 / P80 Uncertainty Fan" : "TTE = Stock / Consumption Rate", 32, 94);

        if (!beat) {
          // Flat formula line failing under demand spike
          ctx.strokeStyle = "#94a3b8";
          ctx.lineWidth = 5;
          ctx.setLineDash([10, 8]);
          ctx.beginPath(); ctx.moveTo(46, 170); ctx.lineTo(700, 340); ctx.stroke();
          ctx.setLineDash([]);

          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(46, 170); ctx.lineTo(240, 210); ctx.lineTo(390, 290); ctx.lineTo(500, 360);
          ctx.stroke();

          ctx.fillStyle = "#fca5a5";
          ctx.font = "bold 22px monospace";
          ctx.fillText("DEMAND SPIKE -> FORMULA MISSES!", 360, 210);
        } else {
          // Glowing Quantile Fan (P20: 8m, P50: 12m, P80: 17m)
          const bars = [
            { lbl: "P20 (LOWER)", val: "8 min", w: 230, col: "#ef4444" },
            { lbl: "P50 (MEDIAN)", val: "12 min", w: 360, col: "#f6c21c" },
            { lbl: "P80 (UPPER)", val: "17 min", w: 510, col: "#10b981" },
          ];
          bars.forEach((b, i) => {
            const y = 148 + i * 82;
            ctx.fillStyle = "#cbd5e1";
            ctx.font = "bold 18px monospace";
            ctx.fillText(b.lbl, 36, y);
            ctx.fillStyle = "rgba(255,255,255,0.08)";
            ctx.fillRect(36, y + 12, 680, 32);
            ctx.fillStyle = b.col;
            ctx.fillRect(36, y + 12, b.w, 32);
            ctx.fillStyle = "#ffffff";
            ctx.font = "bold 24px monospace";
            ctx.fillText(b.val, 52 + b.w, y + 36);
          });
        }
      } else if (topic === "risk") {
        ctx.fillStyle = "#f6c21c";
        ctx.font = "bold 20px monospace";
        ctx.fillText("MODEL 02 · SHORTAGE-RISK CLASSIFIER", 32, 46);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 36px sans-serif";
        ctx.fillText("TTE < ETA  =>  Shortage Before Arrival", 32, 94);

        // Timeline comparison: TTE 10m vs ETA 15m
        ctx.fillStyle = "#94a3b8";
        ctx.font = "bold 18px monospace";
        ctx.fillText("STOCK RUNS OUT (TTE = 10 min)", 36, 152);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(36, 166, 360, 34);

        ctx.fillStyle = "#94a3b8";
        ctx.fillText("ROBOT TRAVEL TIME (ETA = 15 min)", 36, 240);
        ctx.fillStyle = "#f6c21c";
        ctx.fillRect(36, 254, 540, 34);

        // Risk probability badges
        if (beat) {
          ctx.fillStyle = "rgba(239,68,68,0.22)";
          ctx.fillRect(36, 322, 330, 62);
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 3;
          ctx.strokeRect(36, 322, 330, 62);
          ctx.fillStyle = "#fca5a5";
          ctx.font = "bold 26px monospace";
          ctx.fillText("P = 0.85 · HIGH RISK", 54, 362);

          ctx.fillStyle = "rgba(16,185,129,0.20)";
          ctx.fillRect(398, 322, 330, 62);
          ctx.strokeStyle = "#10b981";
          ctx.strokeRect(398, 322, 330, 62);
          ctx.fillStyle = "#6ee7b7";
          ctx.fillText("P = 0.20 · LOW RISK", 422, 362);
        }
      } else if (topic === "planner") {
        ctx.fillStyle = "#f6c21c";
        ctx.font = "bold 20px monospace";
        ctx.fillText("DECISION LAYER · OPTIMIZATION PLANNER", 32, 46);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 34px sans-serif";
        ctx.fillText("0.3·P20 + 0.4·P50 + 0.3·P80  ->  Min Loss", 32, 92);

        const stations = [
          { name: "STATION 1", loss: "420/min", w: 210, idx: 0 },
          { name: "STATION 2 (3x BOTTLENECK)", loss: "1,260/min", w: 540, idx: 1 },
          { name: "STATION 3", loss: "210/min", w: 120, idx: 2 },
        ];
        stations.forEach((st, i) => {
          const y = 148 + i * 82;
          const isWin = beat && st.idx === 1;
          const isPick = extra.judgeIdx === st.idx && !beat;
          ctx.fillStyle = isWin ? "#f6c21c" : isPick ? "#38bdf8" : "#cbd5e1";
          ctx.font = "bold 18px monospace";
          ctx.fillText(st.name + (isWin ? "  [DISPATCH FIRST]" : ""), 36, y);
          ctx.fillStyle = "rgba(255,255,255,0.08)";
          ctx.fillRect(36, y + 12, 680, 32);
          ctx.fillStyle = isWin ? "#f6c21c" : st.idx === 1 ? "#ef4444" : "#64748b";
          ctx.fillRect(36, y + 12, st.w, 32);
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 22px monospace";
          ctx.fillText(st.loss, 50 + st.w, y + 36);
        });
      } else {
        ctx.fillStyle = "#f6c21c";
        ctx.font = "bold 20px monospace";
        ctx.fillText("TRAINING & HARDWARE CALIBRATION", 32, 46);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 34px sans-serif";
        ctx.fillText("9,256 Records · 1,157 Simulated Histories", 32, 94);

        // 70 / 15 / 15 History Split Bar
        ctx.fillStyle = "#94a3b8";
        ctx.font = "bold 18px monospace";
        ctx.fillText("SPLIT BY COMPLETE SIMULATION HISTORIES (ZERO LEAKAGE)", 36, 152);

        ctx.fillStyle = "#10b981";
        ctx.fillRect(36, 168, 480, 48);
        ctx.fillStyle = "#f6c21c";
        ctx.fillRect(520, 168, 104, 48);
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(628, 168, 104, 48);

        ctx.fillStyle = "#080a0f";
        ctx.font = "bold 22px monospace";
        ctx.fillText("70% TRAIN", 190, 200);
        ctx.fillText("15% VAL", 530, 200);
        ctx.fillText("15% TEST", 634, 200);

        // IR Calibration Indicator
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "bold 20px monospace";
        ctx.fillText("3x IR OPTICAL CALIBRATION: BLACK LINE vs FLOOR", 36, 286);
        [0, 1, 2].forEach((s) => {
          const cx = 170 + s * 210;
          ctx.fillStyle = s === 1 ? "#080a0f" : "#e2e8f0";
          ctx.fillRect(cx - 56, 308, 112, 68);
          ctx.strokeStyle = s === 1 ? "#f6c21c" : "#64748b";
          ctx.lineWidth = 4;
          ctx.strokeRect(cx - 56, 308, 112, 68);
          ctx.fillStyle = s === 1 ? "#f6c21c" : "#0f172a";
          ctx.font = "bold 20px monospace";
          ctx.fillText(s === 1 ? "LINE: 1" : "FLOOR: 0", cx - 46, 348);
        });
      }

      tex.needsUpdate = true;
    }

    draw("tte", 0);
    return { tex, draw };
  }

  // ---------- Seated Executive Chair ----------
  function buildChair(colorHex = 0x161c28) {
    const g = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: col(colorHex), roughness: 0.48, metalness: 0.12 });
    const chrome = new THREE.MeshStandardMaterial({ color: col(0x94a3b8), roughness: 0.22, metalness: 0.85 });

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.10, 0.58), leather);
    seat.position.y = 0.50;
    seat.castShadow = true;
    g.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.84, 0.10), leather);
    back.position.set(0, 0.94, -0.25);
    back.castShadow = true;
    g.add(back);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.44, 12), chrome);
    stem.position.y = 0.25;
    g.add(stem);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.05, 16), chrome);
    base.position.y = 0.03;
    g.add(base);

    return g;
  }

  // ---------- Articulated Seated/Standing Office Character ----------
  function buildOfficePerson({ jacketHex, tieHex, accentStripeHex = null, hairHex = 0x1e293b, seated = true }) {
    const root = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: col(0xeab892), roughness: 0.62 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: col(jacketHex), roughness: 0.62, metalness: 0.08 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: col(0xf1f5f9), roughness: 0.55 });
    const tieMat = new THREE.MeshStandardMaterial({ color: col(tieHex), roughness: 0.45 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: col(0x111827), roughness: 0.72 });
    const hairMat = new THREE.MeshStandardMaterial({ color: col(hairHex), roughness: 0.7 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: col(0x0f172a), roughness: 0.2 });

    // Lower body
    if (seated) {
      [-0.14, 0.14].forEach((x) => {
        const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.46), pantsMat);
        thigh.position.set(x, 0.58, 0.18);
        root.add(thigh);
        const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.54, 10), pantsMat);
        shin.position.set(x, 0.28, 0.36);
        root.add(shin);
      });
    } else {
      [-0.14, 0.14].forEach((x) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.070, 0.80, 10), pantsMat);
        leg.position.set(x, 0.42, 0);
        leg.castShadow = true;
        root.add(leg);
      });
    }

    const upperBody = new THREE.Group();
    upperBody.position.set(0, seated ? 0.64 : 0.82, 0);
    root.add(upperBody);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.28), jacketMat);
    torso.position.y = 0.32;
    torso.castShadow = true;
    upperBody.add(torso);

    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.38, 0.295), shirtMat);
    shirt.position.set(0, 0.42, 0.005);
    upperBody.add(shirt);

    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.31), tieMat);
    tie.position.set(0, 0.39, 0.008);
    upperBody.add(tie);

    if (accentStripeHex) {
      const stripeMat = new THREE.MeshStandardMaterial({
        color: col(accentStripeHex),
        emissive: col(accentStripeHex),
        emissiveIntensity: 0.22,
        roughness: 0.3,
      });
      [-0.17, 0.17].forEach((x) => {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.48, 0.295), stripeMat);
        s.position.set(x, 0.32, 0.003);
        upperBody.add(s);
      });
    }

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.68, 0);
    upperBody.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 0.12, 10), skinMat);
    neck.position.y = 0.05;
    headPivot.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 16), skinMat);
    head.scale.set(0.94, 1.06, 0.96);
    head.position.y = 0.24;
    head.castShadow = true;
    headPivot.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.194, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hair.position.set(0, 0.28, -0.015);
    headPivot.add(hair);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.023, 10, 10), eyeMat);
    eyeL.position.set(-0.064, 0.255, 0.16);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.064;
    headPivot.add(eyeL, eyeR);

    function makeArm(side) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.29, 0.54, 0);
      upperBody.add(arm);
      const u = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.34, 10), jacketMat);
      u.position.y = -0.15;
      u.castShadow = true;
      arm.add(u);
      const fore = new THREE.Group();
      fore.position.set(0, -0.32, 0);
      arm.add(fore);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.30, 10), jacketMat);
      l.position.y = -0.14;
      fore.add(l);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), skinMat);
      hand.position.y = -0.30;
      fore.add(hand);
      return { arm, fore };
    }

    const left = makeArm(-1);
    const right = makeArm(1);

    return { root, upperBody, headPivot, armL: left.arm, forearmL: left.fore, armR: right.arm, forearmR: right.fore };
  }

  // ==========================================================================
  // PUBLIC 3D OFFICE STAGE: window.OfficeMeeting3D(containerEl)
  // ==========================================================================
  function createOfficeMeeting3D(containerEl) {
    if (!containerEl || typeof window.THREE === "undefined") {
      return { setScene() {}, setActiveSlide() {}, resize() {} };
    }

    const scene = new THREE.Scene();
    scene.background = col(0x090d16);
    scene.fog = new THREE.FogExp2(0x090d16, 0.042);

    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 45);
    camera.position.set(0.4, 2.75, 6.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.className = "office-3d-canvas";
    containerEl.innerHTML = "";
    containerEl.appendChild(renderer.domElement);

    if (typeof window.buildRooStudioEnvMap === "function") {
      scene.environment = window.buildRooStudioEnvMap(renderer);
    }

    // ---------- Warm Architectural Office Lighting ----------
    scene.add(new THREE.HemisphereLight(col(0xfef3c7), col(0x0b1020), 0.72));

    const pendantLight = new THREE.PointLight(col(0xffe7b3), 2.1, 12);
    pendantLight.position.set(0.1, 3.25, 0.35);
    pendantLight.castShadow = true;
    pendantLight.shadow.mapSize.width = 1024;
    pendantLight.shadow.mapSize.height = 1024;
    pendantLight.shadow.bias = -0.0005;
    scene.add(pendantLight);

    const windowFill = new THREE.DirectionalLight(col(0x60a5fa), 0.78);
    windowFill.position.set(-5.5, 4.2, -2.5);
    scene.add(windowFill);

    const boardGlow = new THREE.PointLight(col(0xf6c21c), 0.7, 7);
    boardGlow.position.set(0.0, 2.35, -2.1);
    scene.add(boardGlow);

    // ---------- Office Room Architecture ----------
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 18),
      new THREE.MeshStandardMaterial({ map: makeOfficeFloorTexture(), roughness: 0.42, metalness: 0.18 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: col(0x111726), roughness: 0.8 });
    const slateMat = new THREE.MeshStandardMaterial({ color: col(0x1c2538), roughness: 0.45, metalness: 0.55 });
    const slatMat = new THREE.MeshStandardMaterial({ color: col(0x4d3221), roughness: 0.58 });

    // Back wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 0.3), wallMat);
    backWall.position.set(0, 3.1, -3.2);
    backWall.receiveShadow = true;
    scene.add(backWall);

    // Architectural wood slat accent strips on left & right of presentation board
    for (let sx = -5.6; sx <= 5.6; sx += 0.28) {
      if (Math.abs(sx) < 2.25) continue;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.11, 4.8, 0.08), slatMat);
      slat.position.set(sx, 2.4, -3.02);
      scene.add(slat);
    }

    // Left Glass Window Wall Overlooking the Factory Floor Outside!
    const glassFrame = new THREE.Group();
    glassFrame.position.set(-5.2, 0, -0.2);
    glassFrame.rotation.y = Math.PI / 2;
    const glassPane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 4.4),
      new THREE.MeshPhysicalMaterial({
        color: col(0x1e3a5f),
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.28,
      })
    );
    glassPane.position.y = 2.4;
    glassFrame.add(glassPane);
    [-3.4, -1.1, 1.1, 3.4].forEach((mx) => {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.10, 4.8, 0.12), slateMat);
      mullion.position.set(mx, 2.4, 0);
      glassFrame.add(mullion);
    });
    scene.add(glassFrame);

    // Subtle distant factory silhouettes beyond the office glass (amber lights + beams)
    const factoryLampMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c) });
    [-2.5, -0.2, 2.1].forEach((fz) => {
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.6), factoryLampMat);
      glow.position.set(-7.6, 3.4, fz);
      scene.add(glow);
    });

    // Hanging Brass/Amber Linear Conference Pendant Lamp
    const pendantBar = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.10, 0.18),
      new THREE.MeshStandardMaterial({ color: col(0x1e293b), roughness: 0.35, metalness: 0.7 })
    );
    pendantBar.position.set(0.1, 3.62, 0.3);
    scene.add(pendantBar);
    const pendantGlow = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.05, 0.12),
      new THREE.MeshBasicMaterial({ color: col(0xfef3c7) })
    );
    pendantGlow.position.set(0.1, 3.55, 0.3);
    scene.add(pendantGlow);
    [-1.2, 1.2].forEach((cx) => {
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.4, 6), slateMat);
      wire.position.set(0.1 + cx, 4.3, 0.3);
      scene.add(wire);
    });

    // ---------- Large Glowing 3D Wall Presentation Board ----------
    const boardCanvas = makePresentationBoardCanvas();
    const boardBezel = new THREE.Mesh(
      new THREE.BoxGeometry(4.15, 2.34, 0.10),
      slateMat
    );
    boardBezel.position.set(0.0, 2.28, -2.98);
    scene.add(boardBezel);

    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.96, 2.16),
      new THREE.MeshBasicMaterial({ map: boardCanvas.tex })
    );
    boardFace.position.z = 0.06;
    boardBezel.add(boardFace);

    // ---------- Executive Walnut Conference Table + Tabletop Props ----------
    const tableGroup = new THREE.Group();
    tableGroup.position.set(0.1, 0, 0.35);
    scene.add(tableGroup);

    const walnutMat = new THREE.MeshPhysicalMaterial({
      map: makeWalnutTexture(),
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.11, 1.85), walnutMat);
    tableTop.position.y = 0.86;
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    tableGroup.add(tableTop);

    [-1.45, 1.45].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.84, 1.25), slateMat);
      leg.position.set(lx, 0.42, 0);
      leg.castShadow = true;
      tableGroup.add(leg);
    });

    // Continuity Prop: Manager's Yellow Hard Hat resting on the right corner of the conference table!
    const hatMat = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.28, metalness: 0.12 });
    const tableHat = new THREE.Group();
    tableHat.position.set(1.55, 0.92, 0.52);
    tableHat.rotation.y = -0.6;
    const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hatMat);
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.022, 18), hatMat);
    hatBrim.scale.set(0.95, 1, 1.15);
    tableHat.add(hatDome, hatBrim);
    tableGroup.add(tableHat);

    // Officer's Open Laptop on Left Side of Table
    const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.38), slateMat);
    laptopBase.position.set(-1.35, 0.93, -0.35);
    laptopBase.rotation.y = 0.35;
    tableGroup.add(laptopBase);
    const laptopLid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.02), slateMat);
    laptopLid.position.set(0, 0.18, -0.19);
    laptopLid.rotation.x = -0.25;
    laptopBase.add(laptopLid);
    const laptopGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.50, 0.30),
      new THREE.MeshBasicMaterial({ color: col(0x1e293b) })
    );
    laptopGlow.position.z = 0.012;
    laptopLid.add(laptopGlow);

    // Coffee Mug on Table
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.05, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.3 })
    );
    mug.position.set(1.05, 0.98, 0.45);
    tableGroup.add(mug);

    // Stacked Background Briefing Papers on Table
    const staticStackMat = new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.7 });
    for (let i = 0; i < 4; i++) {
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.008, 0.54), staticStackMat);
      sheet.position.set(-0.68 + i * 0.012, 0.922 + i * 0.009, 0.14 - i * 0.01);
      sheet.rotation.y = 0.18 + i * 0.06;
      tableGroup.add(sheet);
    }

    // HERO ANIMATED BRIEFING PAPER (slides across the table from Officer -> Manager!)
    const paperTextures = {
      tte: makePaperTexture("MODEL 01 · TTE", ["HistGradientBoost", "P20:  8 min", "P50: 12 min", "P80: 17 min"], "#f6c21c"),
      risk: makePaperTexture("MODEL 02 · RISK", ["TTE < ETA Check", "P = 0.85 High", "P = 0.20 Low", "Thresh: 0.29"], "#ef4444"),
      planner: makePaperTexture("COST PLANNER", ["0.3·P20 + 0.4·P50", "+ 0.3·P80", "Min Loss First", "Pick: Station 2"], "#10b981"),
      training: makePaperTexture("DATA & IR CAL", ["9,256 Records", "1,157 Histories", "70 / 15 / 15", "3x IR Tuned"], "#38bdf8"),
    };
    const heroPaperMat = new THREE.MeshStandardMaterial({ map: paperTextures.tte, roughness: 0.45 });
    const heroPaper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.60), heroPaperMat);
    heroPaper.position.set(-0.45, 0.93, 0.05);
    heroPaper.rotation.y = 0.25;
    heroPaper.castShadow = true;
    tableGroup.add(heroPaper);

    // Subtle glowing yellow highlight frame beneath the handed briefing paper
    const paperGlowMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.25 });
    const paperGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.68), paperGlowMat);
    paperGlow.rotation.x = -Math.PI / 2;
    paperGlow.position.y = -0.008;
    heroPaper.add(paperGlow);

    // ---------- 3D Characters in the Meeting ----------
    // 1. Factory Manager seated on the RIGHT side of the table (exact continuity from Act 1!)
    const mgrChair = buildChair(0x161f30);
    mgrChair.position.set(1.62, 0, -0.05);
    mgrChair.rotation.y = -Math.PI * 0.62;
    tableGroup.add(mgrChair);

    const manager = buildOfficePerson({
      jacketHex: 0x1b2842,
      tieHex: 0xef4444,
      accentStripeHex: 0xf6c21c,
      hairHex: 0x262f3f,
      seated: true,
    });
    manager.root.position.set(1.52, 0, -0.05);
    manager.root.rotation.y = -Math.PI * 0.62;
    tableGroup.add(manager.root);

    // 2. Carkaroo Engineer / Officer presenting on the LEFT side of the table (clear of Wall Board!)
    const officerChair = buildChair(0x1a2233);
    officerChair.position.set(-1.95, 0, -0.45);
    officerChair.rotation.y = Math.PI * 0.38;
    tableGroup.add(officerChair);

    const officer = buildOfficePerson({
      jacketHex: 0x162230,
      tieHex: 0xf6c21c,
      accentStripeHex: 0x10b981,
      hairHex: 0x111827,
      seated: false,
    });
    officer.root.position.set(-1.68, 0, -0.78);
    officer.root.rotation.y = 0.68;
    tableGroup.add(officer.root);

    // ---------- Camera Presets per Meeting Scene (Slides 6, 7, 8, 9) ----------
    // Pulled back cleanly so Wall Board sits BELOW top headline & Table sits ABOVE lower-third HUD!
    const CAM_PRESETS = {
      tte: {
        pos: new THREE.Vector3(0.45, 2.55, 6.85),
        look: new THREE.Vector3(0.05, 1.38, -0.65),
      },
      risk: {
        pos: new THREE.Vector3(-0.65, 2.50, 6.65),
        look: new THREE.Vector3(0.12, 1.38, -0.65),
      },
      planner: {
        pos: new THREE.Vector3(0.05, 2.65, 6.95),
        look: new THREE.Vector3(0.0, 1.36, -0.70),
      },
      training: {
        pos: new THREE.Vector3(0.85, 2.52, 6.75),
        look: new THREE.Vector3(-0.05, 1.40, -0.75),
      },
    };

    let topic = "tte";
    let beat = 0;
    let extraState = {};
    let isSlideVisible = false;
    let rafId = null;
    let lastTime = performance.now();
    let elapsed = 0;
    let handoffProgress = 0; // 0 = near Officer, 1 = slid across table to Manager!

    let mouseNX = 0, mouseNY = 0, smoothMX = 0, smoothMY = 0;
    window.addEventListener("mousemove", (e) => {
      if (!isSlideVisible) return;
      mouseNX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      mouseNY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    }, { passive: true });

    const curCamPos = CAM_PRESETS.tte.pos.clone();
    const curCamLook = CAM_PRESETS.tte.look.clone();

    function setScene(nextTopic, nextBeat = 0, extra = {}) {
      const topicChanged = nextTopic !== topic;
      topic = nextTopic;
      beat = nextBeat;
      extraState = extra || {};

      boardCanvas.draw(topic, beat, extraState);
      if (paperTextures[topic]) {
        heroPaperMat.map = paperTextures[topic];
        heroPaperMat.needsUpdate = true;
      }
      if (topicChanged && beat === 0) {
        handoffProgress = 0;
      }
    }

    function resize() {
      const w = containerEl.clientWidth || window.innerWidth || 1280;
      const h = containerEl.clientHeight || window.innerHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    function animate(now) {
      if (!isSlideVisible) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const damp = 1 - Math.exp(-3.6 * dt);
      const fastDamp = 1 - Math.exp(-6.5 * dt);

      // 1. Camera glide + subtle mouse parallax
      smoothMX += (mouseNX - smoothMX) * damp;
      smoothMY += (mouseNY - smoothMY) * damp;
      const preset = CAM_PRESETS[topic] || CAM_PRESETS.tte;
      const tPos = preset.pos.clone();
      tPos.x += smoothMX * 0.42 + Math.sin(elapsed * 0.35) * 0.10;
      tPos.y += -smoothMY * 0.18 + Math.cos(elapsed * 0.32) * 0.04;
      curCamPos.lerp(tPos, damp);
      curCamLook.lerp(preset.look, damp);
      camera.position.copy(curCamPos);
      camera.lookAt(curCamLook);

      // 2. Smooth 3D Paper Handoff Across the Conference Table (Officer -> Manager!)
      const targetHandoff = beat ? 1.0 : 0.15;
      handoffProgress += (targetHandoff - handoffProgress) * (dt * 2.8);
      heroPaper.position.x = -0.58 + handoffProgress * 1.18;
      heroPaper.position.z = -0.18 + handoffProgress * 0.30;
      heroPaper.rotation.y = 0.25 - handoffProgress * 0.48;
      paperGlowMat.opacity = beat ? 0.32 + Math.sin(elapsed * 4.5) * 0.10 : 0.12;

      // 3. Officer Presenting & Handing Paper Animation
      const gesture = Math.sin(elapsed * 2.8) * 0.08;
      officer.upperBody.rotation.x += ((beat ? 0.12 : 0.04) - officer.upperBody.rotation.x) * damp;
      officer.headPivot.rotation.y += ((beat ? 0.24 : -0.14) + Math.sin(elapsed * 1.1) * 0.06 - officer.headPivot.rotation.y) * damp;
      // Left arm points gracefully toward the wall presentation board!
      officer.armL.rotation.x += (-1.28 + gesture - officer.armL.rotation.x) * damp;
      officer.armL.rotation.z += (-0.36 - officer.armL.rotation.z) * damp;
      officer.forearmL.rotation.x += (-0.32 - officer.forearmL.rotation.x) * damp;
      // Right arm slides the briefing paper toward the Manager!
      officer.armR.rotation.x += ((beat ? -1.02 : -0.58) - officer.armR.rotation.x) * fastDamp;
      officer.forearmR.rotation.x += ((beat ? -0.35 : -0.52) - officer.forearmR.rotation.x) * fastDamp;

      // 4. Manager Listening, Leaning Forward & Nodding at the Paper!
      const nod = beat ? Math.sin(elapsed * 4.2) * 0.08 : Math.sin(elapsed * 1.6) * 0.03;
      manager.upperBody.rotation.x += ((beat ? 0.18 : 0.06) - manager.upperBody.rotation.x) * damp;
      manager.headPivot.rotation.x += ((beat ? 0.26 : 0.08) + nod - manager.headPivot.rotation.x) * damp;
      manager.headPivot.rotation.y += ((beat ? -0.10 : 0.16) - manager.headPivot.rotation.y) * damp;
      manager.armL.rotation.x += ((beat ? -0.88 : -0.62) - manager.armL.rotation.x) * damp;
      manager.forearmL.rotation.x += (-0.58 - manager.forearmL.rotation.x) * damp;
      manager.armR.rotation.x += ((beat ? -0.82 : -0.52) - manager.armR.rotation.x) * damp;
      manager.forearmR.rotation.x += (-0.65 - manager.forearmR.rotation.x) * damp;

      renderer.render(scene, camera);
    }

    function setActiveSlide(active) {
      isSlideVisible = Boolean(active);
      if (isSlideVisible) {
        resize();
        if (!rafId) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(animate);
        }
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    window.addEventListener("resize", () => { if (isSlideVisible) resize(); });
    resize();

    return { setScene, setActiveSlide, resize };
  }

  window.OfficeMeeting3D = createOfficeMeeting3D;
})();
