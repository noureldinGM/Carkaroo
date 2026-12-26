/* ==========================================================================
   CARKAROO — REAL-CAR 3D DIGITAL TWIN & v2.0 UPGRADE GARAGE (SLIDES 5 & 12)
   100% Offline Three.js WebGL Engine — Zero External Assets / Zero Emojis.
   Built strictly from the real physical 2-layer emerald-green 4WD prototype:
   - Exact notched 2-layer emerald-green acrylic plates with front circular cutout,
     4 steel threaded corner rods + hex nuts, 4 yellow TT geared motors, and
     4 detailed chevron-tread yellow-hub wheels
   - High-detail 3D electronic boards (BW20-12F, 4WD+Motors, 3x IR, L298N with
     multiwatt IC + finned heatsink + 3 blue terminals + caps/diodes, LM2596S
     with copper inductor + 3296W brass trimpot, Breadboard + tall rainbow arcs)
   - Slide 5 (Roo3DStage): Explodes upper deck & lifts each 3D component out
   - Slide 12 (RooV2Stage): Installs all 6 animated 3D hardware upgrades live!
   ========================================================================== */
(() => {
  "use strict";

  function col(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  // Offline Procedural Studio Softbox Environment Map for real metallic & acrylic reflections
  function buildStudioEnvMap(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = col(0x0b0f19);

    const topBox = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 9),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    );
    topBox.position.set(0, 7.2, 1.2);
    topBox.rotation.x = Math.PI / 2;
    envScene.add(topBox);

    const yellowStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 4.2),
      new THREE.MeshBasicMaterial({ color: col(0xf6c21c), side: THREE.DoubleSide })
    );
    yellowStrip.position.set(-7, 3.2, -3);
    yellowStrip.lookAt(0, 1, 0);
    envScene.add(yellowStrip);

    const coolStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 4.2),
      new THREE.MeshBasicMaterial({ color: col(0x93c5fd), side: THREE.DoubleSide })
    );
    coolStrip.position.set(7.5, 2.8, 3.5);
    coolStrip.lookAt(0, 1, 0);
    envScene.add(coolStrip);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function makePcbTexture(bgHex, traceHex, labelText, subText, padsCount = 8) {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 256);

    // Detailed PCB copper traces under solder mask
    ctx.strokeStyle = traceHex;
    ctx.lineWidth = 4;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(20, 28 + i * 32);
      ctx.lineTo(94 + i * 12, 28 + i * 32);
      ctx.lineTo(124 + i * 12, 52 + i * 28);
      ctx.lineTo(236, 52 + i * 28);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 236, 236);

    // 4 gold-plated mounting holes
    [[24, 24], [232, 24], [24, 232], [232, 232]].forEach(([x, y]) => {
      ctx.fillStyle = "#f5b800";
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#090b10";
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    });

    // Edge solder pads
    ctx.fillStyle = "#eab308";
    for (let i = 0; i < padsCount; i++) {
      const px = 46 + (i / Math.max(1, padsCount - 1)) * 164;
      ctx.beginPath(); ctx.arc(px, 24, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px, 232, 5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.fillText(labelText, 128, 204);
    if (subText) {
      ctx.font = "bold 14px monospace";
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.fillText(subText, 128, 224);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function makeRfShieldTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#d7e0ea");
    g.addColorStop(0.5, "#f1f6fb");
    g.addColorStop(1, "#aebbc9");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(30,41,59,0.32)";
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 28px monospace";
    ctx.textAlign = "center";
    ctx.fillText("Ai-Thinker", 128, 102);
    ctx.font = "bold 36px monospace";
    ctx.fillText("BW20-12F", 128, 148);
    ctx.font = "bold 18px monospace";
    ctx.fillStyle = "#475569";
    ctx.fillText("2.4G / 5G Wi-Fi", 128, 186);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeInductorTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#161922";
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(64, 64, 48, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 40px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("330", 64, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeOledTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#040812";
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 120);
    ctx.fillStyle = "#34d399";
    ctx.font = "bold 18px monospace";
    ctx.fillText("BATTERY TELEMETRY", 16, 28);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 44px monospace";
    ctx.fillText("8.2V", 16, 76);
    ctx.fillStyle = "#f6c21c";
    ctx.font = "bold 36px monospace";
    ctx.fillText("96%", 156, 76);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(16, 94, 224, 18);
    ctx.fillStyle = "#10b981";
    ctx.fillRect(16, 94, 212, 18);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeBreadboardTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 160;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(10, 10, 236, 5);
    ctx.fillRect(10, 145, 236, 5);
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(10, 27, 236, 5);
    ctx.fillRect(10, 128, 236, 5);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 74, 256, 12);
    ctx.fillStyle = "#1e293b";
    for (let x = 16; x <= 240; x += 10) {
      [19, 136].forEach((y) => ctx.fillRect(x, y, 4, 4));
      for (let r = 0; r < 4; r++) {
        ctx.fillRect(x, 38 + r * 9, 4, 4);
        ctx.fillRect(x, 90 + r * 9, 4, 4);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeTurntableTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 512, 512);
    const g = ctx.createRadialGradient(256, 256, 16, 256, 256, 248);
    g.addColorStop(0, "rgba(0, 177, 64, 0.16)");
    g.addColorStop(0.42, "rgba(246, 194, 28, 0.14)");
    g.addColorStop(0.75, "rgba(18, 24, 38, 0.82)");
    g.addColorStop(1, "rgba(10, 13, 20, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = "rgba(246, 194, 28, 0.65)";
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(256, 256, 214, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(256, 256, 174, 0, Math.PI * 2); ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ---------- High-Detail 65mm Real Smart-Car Wheel (Black Chevron Tread + Yellow Hub) ----------
  function makeWheelMesh(radius = 0.45, width = 0.30) {
    const g = new THREE.Group();
    const tireMat = new THREE.MeshStandardMaterial({ color: col(0x14171e), roughness: 0.80, metalness: 0.06 });
    const rimMat = new THREE.MeshStandardMaterial({ color: col(0xf5c000), roughness: 0.26, metalness: 0.14 });
    const rimDark = new THREE.MeshStandardMaterial({ color: col(0x1b202b), roughness: 0.42, metalness: 0.45 });
    const whiteShaft = new THREE.MeshStandardMaterial({ color: col(0xf8fafc), roughness: 0.35 });

    // Main rubber barrel
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 36), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    g.add(tire);

    // Beveled tire shoulders
    for (const sz of [-width * 0.46, width * 0.46]) {
      const shoulder = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, 0.052, 10, 32), tireMat);
      shoulder.position.z = sz;
      g.add(shoulder);
    }

    // Real angled chevron tread blocks (matching real car tire photo!)
    const lugGeo = new THREE.BoxGeometry(0.072, 0.036, width * 0.42);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const cx = Math.cos(a) * (radius + 0.002);
      const cy = Math.sin(a) * (radius + 0.002);
      const lugL = new THREE.Mesh(lugGeo, tireMat);
      lugL.position.set(cx, cy, width * 0.22);
      lugL.rotation.z = a + Math.PI / 2;
      lugL.rotation.y = 0.28;
      g.add(lugL);
      const lugR = new THREE.Mesh(lugGeo, tireMat);
      lugR.position.set(cx, cy, -width * 0.22);
      lugR.rotation.z = a + Math.PI / 2;
      lugR.rotation.y = -0.28;
      g.add(lugR);
    }

    // Recessed glossy yellow rim + 6 sculpted spokes (proud of tire barrel so yellow hubs pop!)
    const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.016, 28), rimMat);
    outerRim.rotation.x = Math.PI / 2;
    g.add(outerRim);

    const recess = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.024, 24), rimDark);
    recess.rotation.x = Math.PI / 2;
    g.add(recess);

    const spokeGeo = new THREE.BoxGeometry(radius * 1.12, 0.074, width + 0.034);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.z = (i / 3) * Math.PI;
      g.add(sp);
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.25, radius * 0.25, width + 0.044, 18), rimMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);

    const shaftHole = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.085, radius * 0.085, width + 0.052, 12), whiteShaft);
    shaftHole.rotation.x = Math.PI / 2;
    g.add(shaftHole);

    return g;
  }

  function makeTTMotorMesh(metalUpgrade = false) {
    const g = new THREE.Group();
    const bodyMat = metalUpgrade
      ? new THREE.MeshStandardMaterial({ color: col(0xcfd8e3), roughness: 0.22, metalness: 0.92 })
      : new THREE.MeshStandardMaterial({ color: col(0xf5b800), roughness: 0.28, metalness: 0.08 });
    const metalMat = new THREE.MeshStandardMaterial({ color: col(0xdce5f0), roughness: 0.2, metalness: 0.92 });
    const strapMat = new THREE.MeshStandardMaterial({ color: col(0x334155), roughness: 0.4, metalness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: col(0xf8fafc), roughness: 0.35 });
    const copperMat = new THREE.MeshStandardMaterial({ color: col(0xe87b1e), roughness: 0.25, metalness: 0.9 });

    // Stepped TT gearbox housing
    const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.23, 0.24), bodyMat);
    gearbox.castShadow = true;
    g.add(gearbox);

    // Cylindrical DC motor can + retaining strap + rear brass/copper terminals
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.28, 18), metalMat);
    can.rotation.z = Math.PI / 2;
    can.position.set(-0.32, 0, 0);
    g.add(can);

    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.055, 18), strapMat);
    strap.rotation.z = Math.PI / 2;
    strap.position.set(-0.28, 0, 0);
    g.add(strap);

    for (const ty of [-0.04, 0.04]) {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.028), copperMat);
      tab.position.set(-0.47, ty, 0);
      g.add(tab);
    }

    // Dual-sided white D-shaft output axle
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.48, 12), whiteMat);
    axle.rotation.x = Math.PI / 2;
    axle.position.set(0.10, 0, 0);
    g.add(axle);

    g.userData.gearbox = gearbox;
    return g;
  }

  // ---------- 6 HIGH-DETAIL ENHANCED 3D HARDWARE MODULES ----------

  // 0: Ai-Thinker BW20-12F Dev Board (detailed RF can, USB-C, tactile buttons, SMD regulator, gold antenna)
  function buildBW20Module() {
    const g = new THREE.Group();
    const pcbTop = new THREE.MeshStandardMaterial({
      map: makePcbTexture("#111722", "#1e293b", "BW20-12F", "AI-THINKER", 10),
      roughness: 0.30, metalness: 0.18,
    });
    const pcbSide = new THREE.MeshStandardMaterial({ color: col(0x0d131d), roughness: 0.4, metalness: 0.2 });
    const shieldTop = new THREE.MeshStandardMaterial({ map: makeRfShieldTexture(), roughness: 0.20, metalness: 0.90 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: col(0xdce5f0), roughness: 0.18, metalness: 0.94 });
    const goldMat = new THREE.MeshStandardMaterial({ color: col(0xf59e0b), roughness: 0.2, metalness: 0.92 });
    const blackMat = new THREE.MeshStandardMaterial({ color: col(0x0d1017), roughness: 0.55 });
    const btnCap = new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.35 });
    const cyanLed = new THREE.MeshStandardMaterial({ color: col(0x00e5ff), emissive: col(0x00e5ff), emissiveIntensity: 2.2 });
    const greenLed = new THREE.MeshStandardMaterial({ color: col(0x22c55e), emissive: col(0x22c55e), emissiveIntensity: 1.9 });

    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.056, 0.50),
      [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide]
    );
    pcb.castShadow = true;
    g.add(pcb);

    // Beveled Metallic RF Shield Can + stamped lid
    const shield = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.092, 0.33),
      [chromeMat, chromeMat, shieldTop, chromeMat, chromeMat, chromeMat]
    );
    shield.position.set(0.02, 0.072, 0);
    shield.castShadow = true;
    g.add(shield);

    // Detailed Gold Meander PCB Wi-Fi Antenna (+X end)
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.28), goldMat);
      bar.position.set(0.24 + i * 0.044, 0.034, 0);
      g.add(bar);
      if (i < 3) {
        const join = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.012, 0.024), goldMat);
        join.position.set(0.262 + i * 0.044, 0.034, (i % 2 === 0 ? 1 : -1) * 0.128);
        g.add(join);
      }
    }

    // Metallic USB-C Port + 2 Tactile RST/BOOT Pushbuttons + AMS1117 Regulator (-X end)
    const usb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.068, 0.16), chromeMat);
    usb.position.set(-0.37, 0.06, 0);
    g.add(usb);
    const usbHole = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.11), blackMat);
    usbHole.position.set(-0.435, 0.06, 0);
    g.add(usbHole);

    [-0.14, 0.14].forEach((bz) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.032, 0.055), chromeMat);
      base.position.set(-0.27, 0.044, bz);
      g.add(base);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 12), btnCap);
      cap.position.set(-0.27, 0.068, bz);
      g.add(cap);
    });

    const reg = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.038, 0.075), blackMat);
    reg.position.set(-0.21, 0.045, 0);
    g.add(reg);

    // Glowing Wi-Fi & Power SMD LEDs
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.026, 0.032), cyanLed);
    l1.position.set(-0.19, 0.042, 0.12);
    g.add(l1);
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.026, 0.032), greenLed);
    l2.position.set(-0.19, 0.042, -0.12);
    g.add(l2);

    // Dual 14-pin Male/Female Header Rows with Gold Pins
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.095, 0.054), blackMat);
      strip.position.set(-0.02, 0.072, side * 0.21);
      g.add(strip);
      for (let i = -6; i <= 6; i++) {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.014), goldMat);
        pin.position.set(-0.02 + i * 0.052, 0.04, side * 0.21);
        g.add(pin);
      }
    }

    return g;
  }

  // 1: 4WD Chassis + 4 DC Motors Hero Assembly (Emerald Acrylic Deck Corner + TT Motor + Chevron Wheel)
  function buildDrivetrainHeroModule() {
    const g = new THREE.Group();
    const acrylicMat = new THREE.MeshPhysicalMaterial({
      color: col(0x00a642),
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.92,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.18, metalness: 0.94 });

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.055, 0.46), acrylicMat);
    plate.position.set(0, 0.19, 0);
    g.add(plate);

    // 2 Mini Threaded Steel Standoffs on the bracket
    [-0.32, 0.32].forEach((sx) => {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 10), chromeMat);
      rod.position.set(sx, 0.12, -0.15);
      g.add(rod);
    });

    const motor = makeTTMotorMesh(false);
    motor.position.set(-0.06, 0, -0.08);
    g.add(motor);

    const wheel = makeWheelMesh(0.38, 0.24);
    wheel.position.set(0.04, 0, 0.22);
    g.add(wheel);
    g.userData.spinWheel = wheel;

    return g;
  }

  // 2: 3x IR Line-Tracking Sensors (LM393 IC, blue trimpot, domed clear+black IR LEDs with leads, red scan cones)
  function buildIRArrayModule() {
    const g = new THREE.Group();
    const pcbTop = new THREE.MeshStandardMaterial({
      map: makePcbTexture("#0b4db8", "#1d6ce0", "IR-TRACK", "LM393", 4),
      roughness: 0.28, metalness: 0.15,
    });
    const pcbSide = new THREE.MeshStandardMaterial({ color: col(0x093c91), roughness: 0.34, metalness: 0.2 });
    const potMat = new THREE.MeshStandardMaterial({ color: col(0x0ea5e9), roughness: 0.26 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.18, metalness: 0.94 });
    const icMat = new THREE.MeshStandardMaterial({ color: col(0x11151d), roughness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: col(0xf59e0b), roughness: 0.22, metalness: 0.9 });
    const darkDiode = new THREE.MeshPhysicalMaterial({ color: col(0x0a0d14), roughness: 0.1, metalness: 0.15, clearcoat: 1.0 });
    const clearDiode = new THREE.MeshPhysicalMaterial({ color: col(0xc7e6ff), roughness: 0.06, clearcoat: 1.0, transparent: true, opacity: 0.88 });
    const redGlow = new THREE.MeshStandardMaterial({ color: col(0xff2a2a), emissive: col(0xff2a2a), emissiveIntensity: 2.2 });
    const greenGlow = new THREE.MeshStandardMaterial({ color: col(0x22c55e), emissive: col(0x22c55e), emissiveIntensity: 1.9 });
    const coneMat = new THREE.MeshBasicMaterial({ color: col(0xff2a2a), transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    const bracketMat = new THREE.MeshStandardMaterial({ color: col(0x1e2533), roughness: 0.4, metalness: 0.55 });

    // Slim dark-metal mounting bar across front bumper
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 1.08), bracketMat);
    bar.position.set(-0.08, 0.045, 0);
    g.add(bar);

    [-0.42, 0, 0.42].forEach((zOff) => {
      const unit = new THREE.Group();
      unit.position.set(0, 0, zOff);

      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(0.40, 0.042, 0.20),
        [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide]
      );
      pcb.castShadow = true;
      unit.add(pcb);

      // LM393 8-pin Comparator IC + Blue Trimpot + Cross Screw
      const ic = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, 0.075), icMat);
      ic.position.set(0.04, 0.036, 0);
      unit.add(ic);

      const pot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.078, 0.095), potMat);
      pot.position.set(-0.07, 0.058, 0);
      unit.add(pot);
      const scr = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.016, 14), chromeMat);
      scr.position.set(-0.07, 0.102, 0);
      unit.add(scr);

      // Power + Signal SMD LEDs
      const lRed = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.024, 0.028), redGlow);
      lRed.position.set(-0.14, 0.034, 0.05);
      unit.add(lRed);
      const lGrn = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.024, 0.028), greenGlow);
      lGrn.position.set(-0.14, 0.034, -0.05);
      unit.add(lGrn);

      // 3 Rear Gold Header Pins
      [-0.04, 0, 0.04].forEach((pz) => {
        const pin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.014), goldMat);
        pin.position.set(-0.24, 0.024, pz);
        unit.add(pin);
      });

      // Paired Domed IR Photodiode (Black) + IR Emitter LED (Clear Blue) with Chrome Leads
      [
        { z: -0.046, mat: darkDiode },
        { z: 0.046, mat: clearDiode },
      ].forEach(({ z, mat }) => {
        const lead = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.026), chromeMat);
        lead.position.set(0.20, 0.0, z);
        unit.add(lead);

        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 16), mat);
        body.position.set(0.23, -0.05, z);
        unit.add(body);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), mat);
        dome.position.set(0.23, -0.09, z);
        unit.add(dome);
      });

      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 18, 1, true), coneMat);
      cone.position.set(0.23, -0.24, 0);
      unit.add(cone);

      g.add(unit);
    });
    return g;
  }

  // 3: L298N Dual H-Bridge (Crimson PCB, Multiwatt-15 IC + 15 bent legs, 7-fin heatsink, 3 cobalt terminals, caps, diodes)
  function buildL298NModule() {
    const g = new THREE.Group();
    const pcbTop = new THREE.MeshStandardMaterial({
      map: makePcbTexture("#c81010", "#960a0a", "L298N", "DUAL H-BRIDGE", 6),
      roughness: 0.26, metalness: 0.14,
    });
    const redSide = new THREE.MeshStandardMaterial({ color: col(0xb40d0d), roughness: 0.30, metalness: 0.16 });
    const sinkMat = new THREE.MeshStandardMaterial({ color: col(0x161a22), roughness: 0.26, metalness: 0.88 });
    const icMat = new THREE.MeshStandardMaterial({ color: col(0x0d1016), roughness: 0.42, metalness: 0.2 });
    const blueTerm = new THREE.MeshStandardMaterial({ color: col(0x0057e7), roughness: 0.28, metalness: 0.10 });
    const capMat = new THREE.MeshStandardMaterial({ color: col(0x11151d), roughness: 0.22, metalness: 0.35 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: col(0xeef3f8), roughness: 0.14, metalness: 0.96 });
    const goldMat = new THREE.MeshStandardMaterial({ color: col(0xf5b800), roughness: 0.2, metalness: 0.9 });
    const ledMat = new THREE.MeshStandardMaterial({ color: col(0xff2424), emissive: col(0xff2424), emissiveIntensity: 2.3 });

    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.054, 0.62),
      [redSide, redSide, pcbTop, redSide, redSide, redSide]
    );
    pcb.castShadow = true;
    g.add(pcb);

    // Tall Anodized Black 7-Fin Aluminum Heatsink + Mounting Screw
    const baseSink = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.36), sinkMat);
    baseSink.position.set(-0.12, 0.195, 0);
    baseSink.castShadow = true;
    g.add(baseSink);
    for (let i = -3; i <= 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.022), sinkMat);
      fin.position.set(-0.14, 0.195, i * 0.050);
      g.add(fin);
    }

    // Actual Multiwatt-15 L298N IC Package bolted onto front of heatsink + silver legs!
    const icBody = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.20, 0.28), icMat);
    icBody.position.set(-0.02, 0.18, 0);
    g.add(icBody);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 12), chromeMat);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(0.022, 0.24, 0);
    g.add(bolt);
    for (let i = -4; i <= 4; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.09, 0.012), chromeMat);
      leg.position.set(-0.01, 0.065, i * 0.028);
      g.add(leg);
    }

    // 3 Vivid Cobalt-Blue Screw Terminal Blocks with Recessed Wire Ports & Chrome Screws
    for (const side of [-1, 1]) {
      const term = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.19), blueTerm);
      term.position.set(0.04, 0.095, side * 0.23);
      g.add(term);
      for (const sx of [-0.036, 0.036]) {
        const scr = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.026, 12), chromeMat);
        scr.position.set(0.04 + sx, 0.17, side * 0.23);
        g.add(scr);
      }
    }
    const pwrTerm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.28), blueTerm);
    pwrTerm.position.set(0.24, 0.095, 0.04);
    g.add(pwrTerm);
    for (const sz of [-0.08, 0, 0.08]) {
      const scr = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.026, 12), chromeMat);
      scr.position.set(0.24, 0.17, 0.04 + sz);
      g.add(scr);
    }

    // 2 Glossy Electrolytic Capacitors (220uF) with Scored Chrome Tops
    for (const cz of [-0.085, 0.085]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.185, 18), capMat);
      cap.position.set(0.11, 0.118, cz);
      g.add(cap);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.016, 18), chromeMat);
      top.position.set(0.11, 0.212, cz);
      g.add(top);
    }

    // 4 SMD M7 Flyback Diodes + Gold Control Header Pins + Red Power LED
    for (let i = 0; i < 4; i++) {
      const dio = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.026, 0.036), icMat);
      dio.position.set(0.15, 0.04, -0.22 + i * 0.048);
      g.add(dio);
    }
    for (let i = 0; i < 6; i++) {
      const pin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.018), goldMat);
      pin.position.set(0.25, 0.072, -0.25 + i * 0.032);
      g.add(pin);
    }
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.028, 0.042), ledMat);
    led.position.set(0.21, 0.042, 0.23);
    g.add(led);

    return g;
  }

  // 4: LM2596S 5V Buck Converter (Royal Blue PCB, "330" Inductor with copper core, SMD alu caps, 3296W brass trimpot, TO-263 IC)
  function buildLM2596Module() {
    const g = new THREE.Group();
    const pcbTop = new THREE.MeshStandardMaterial({
      map: makePcbTexture("#0b46b8", "#1859d6", "LM2596S", "DC-DC 5V", 4),
      roughness: 0.26, metalness: 0.16,
    });
    const blueSide = new THREE.MeshStandardMaterial({ color: col(0x093aa0), roughness: 0.34, metalness: 0.18 });
    const indTop = new THREE.MeshStandardMaterial({ map: makeInductorTexture(), roughness: 0.34, metalness: 0.35 });
    const coilSide = new THREE.MeshStandardMaterial({ color: col(0x161a24), roughness: 0.38, metalness: 0.42 });
    const copperMat = new THREE.MeshStandardMaterial({ color: col(0xe87b1e), roughness: 0.22, metalness: 0.92 });
    const aluMat = new THREE.MeshStandardMaterial({ color: col(0xe6edf5), roughness: 0.16, metalness: 0.95 });
    const potMat = new THREE.MeshStandardMaterial({ color: col(0x0088ff), roughness: 0.26 });
    const brassMat = new THREE.MeshStandardMaterial({ color: col(0xffc700), roughness: 0.18, metalness: 0.94 });
    const icMat = new THREE.MeshStandardMaterial({ color: col(0x11151d), roughness: 0.38, metalness: 0.45 });
    const blackBase = new THREE.MeshStandardMaterial({ color: col(0x0d1016), roughness: 0.6 });

    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.048, 0.32),
      [blueSide, blueSide, pcbTop, blueSide, blueSide, blueSide]
    );
    pcb.castShadow = true;
    g.add(pcb);

    // Shielded "330" Power Inductor with Copper Winding Band
    const coil = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.135, 0.18),
      [coilSide, coilSide, indTop, coilSide, coilSide, coilSide]
    );
    coil.position.set(0.07, 0.09, 0.03);
    g.add(coil);
    const copperRing = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.045, 20), copperMat);
    copperRing.position.set(0.07, 0.068, 0.03);
    g.add(copperRing);

    // Two SMD Aluminum Electrolytic Capacitors on Black Square Bases
    for (const cx of [-0.22, 0.22]) {
      const sq = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.13), blackBase);
      sq.position.set(cx, 0.036, 0);
      g.add(sq);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.145, 20), aluMat);
      cap.position.set(cx, 0.11, 0);
      g.add(cap);
    }

    // Blue 3296W Multi-Turn Trimpot + Slotted Shining Brass Screw
    const pot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.145, 0.072), potMat);
    pot.position.set(-0.08, 0.095, -0.08);
    g.add(pot);
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.032, 16), brassMat);
    screw.position.set(-0.12, 0.175, -0.08);
    g.add(screw);

    // TO-263 LM2596S IC + Metallic Tab + SS34 Schottky Diode
    const ic = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.062, 0.11), icMat);
    ic.position.set(-0.08, 0.055, 0.065);
    g.add(ic);
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.04), aluMat);
    tab.position.set(-0.08, 0.038, 0.13);
    g.add(tab);

    return g;
  }

  // 5: Solderless Mini Breadboard + Tall Sweeping Rainbow Dupont Jumper Harness (matching real car photos!)
  function buildBreadboardModule() {
    const g = new THREE.Group();
    const tex = makeBreadboardTexture();
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38, metalness: 0.02 });
    const sideMat = new THREE.MeshStandardMaterial({ color: col(0xf8fafc), roughness: 0.38, metalness: 0.02 });
    const pinMat = new THREE.MeshStandardMaterial({ color: col(0x11151d), roughness: 0.48 });

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.12, 0.94),
      [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
    );
    board.castShadow = true;
    g.add(board);

    // Tall sweeping rainbow Dupont wire loops matching the user's real car photos!
    const wires = [
      { hex: 0x00d957, p0: [-0.14, 0.06, -0.28], pm: [0.02, 0.72, -0.08], p1: [0.16, 0.06, 0.12] },
      { hex: 0xffd000, p0: [-0.10, 0.06, -0.20], pm: [0.08, 0.78, 0.04],  p1: [0.16, 0.06, 0.24] },
      { hex: 0x0080ff, p0: [-0.16, 0.06, -0.06], pm: [-0.04, 0.62, 0.10], p1: [0.12, 0.06, 0.32] },
      { hex: 0x9b26ff, p0: [-0.12, 0.06, 0.10],  pm: [0.06, 0.74, -0.02], p1: [0.18, 0.06, -0.18] },
      { hex: 0xff6b00, p0: [-0.08, 0.06, 0.24],  pm: [0.14, 0.56, 0.06],  p1: [0.14, 0.06, -0.30] },
      { hex: 0xff1e27, p0: [-0.18, 0.06, -0.34], pm: [0.0, 0.52, -0.28],  p1: [0.18, 0.06, -0.10] },
      { hex: 0x00e5ff, p0: [-0.04, 0.06, -0.24], pm: [-0.14, 0.66, 0.08], p1: [0.06, 0.06, 0.36] },
      { hex: 0xf8fafc, p0: [-0.16, 0.06, 0.30],  pm: [-0.06, 0.68, -0.12], p1: [0.10, 0.06, -0.36] },
    ];
    wires.forEach((w) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(...w.p0),
        new THREE.Vector3(...w.pm),
        new THREE.Vector3(...w.p1),
      ]);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.017, 10, false),
        new THREE.MeshStandardMaterial({ color: col(w.hex), roughness: 0.32, metalness: 0.05 })
      );
      g.add(tube);

      [w.p0, w.p1].forEach((pt) => {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.095, 0.038), pinMat);
        cap.position.set(pt[0], pt[1] + 0.036, pt[2]);
        g.add(cap);
      });
    });

    return g;
  }

  // ---------- Exact Real-Car 2-Layer Emerald-Green Acrylic 4WD Chassis ----------
  // Matches the user's real car photos: curved front/rear bumpers, circular front cutout,
  // side wing tabs, 4 tall steel threaded M3 corner rods + hex nuts, 4 TT motors, 4 chevron wheels!
  function buildRealGreenChassis() {
    const chassis = new THREE.Group();

    const greenAcrylic = new THREE.MeshPhysicalMaterial({
      color: col(0x00a642),
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.92,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: col(0xdce5f0), roughness: 0.18, metalness: 0.95 });

    // Real 4WD smart-car contoured plate outline (with side wing tabs & rounded bumpers!)
    const plateShape = new THREE.Shape();
    plateShape.moveTo(-1.38, -0.62);
    plateShape.lineTo(-1.12, -0.62);
    plateShape.lineTo(-1.12, -0.52); // rear wheel notch
    plateShape.lineTo(-0.46, -0.52);
    plateShape.lineTo(-0.46, -0.70); // mid wing tab
    plateShape.lineTo(0.32, -0.70);
    plateShape.lineTo(0.32, -0.52);  // front wheel notch
    plateShape.lineTo(1.06, -0.52);
    plateShape.lineTo(1.06, -0.66);  // front bumper wing
    plateShape.quadraticCurveTo(1.56, -0.56, 1.56, 0);
    plateShape.quadraticCurveTo(1.56, 0.56, 1.06, 0.66);
    plateShape.lineTo(1.06, 0.52);
    plateShape.lineTo(0.32, 0.52);
    plateShape.lineTo(0.32, 0.70);
    plateShape.lineTo(-0.46, 0.70);
    plateShape.lineTo(-0.46, 0.52);
    plateShape.lineTo(-1.12, 0.52);
    plateShape.lineTo(-1.12, 0.62);
    plateShape.lineTo(-1.38, 0.62);
    plateShape.quadraticCurveTo(-1.54, 0.45, -1.54, 0);
    plateShape.quadraticCurveTo(-1.54, -0.45, -1.38, -0.62);

    // Circular cutout hole near the front bumper (exact detail from real car photos!)
    const frontHole = new THREE.Path();
    frontHole.absarc(1.22, 0, 0.22, 0, Math.PI * 2, true);
    plateShape.holes.push(frontHole);

    const plateGeo = new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.052,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    plateGeo.rotateX(Math.PI / 2);

    const bottomPlate = new THREE.Mesh(plateGeo, greenAcrylic);
    bottomPlate.position.y = 0.40;
    bottomPlate.castShadow = true;
    bottomPlate.receiveShadow = true;
    chassis.add(bottomPlate);

    // Separate topDeckGroup so Slide 5 can smoothly lift the upper green plate (exploded view!)
    const topDeckGroup = new THREE.Group();
    topDeckGroup.position.y = 0.76;
    const topPlate = new THREE.Mesh(plateGeo, greenAcrylic);
    topPlate.castShadow = true;
    topPlate.receiveShadow = true;
    topDeckGroup.add(topPlate);
    chassis.add(topDeckGroup);

    // 4 Tall Silver Threaded M3 Steel Corner Rods + Hex Nuts (just like the real car photos!)
    const rodCoords = [
      [1.24, -0.52], [1.24, 0.52],
      [-1.30, -0.50], [-1.30, 0.50],
    ];
    rodCoords.forEach(([rx, rz]) => {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.52, 12), steelMat);
      rod.position.set(rx, 0.58, rz);
      chassis.add(rod);
      // Hex nuts at top & bottom
      [0.43, 0.80].forEach((ny) => {
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.036, 6), steelMat);
        nut.position.set(rx, ny, rz);
        chassis.add(nut);
      });
    });

    // Front Bumper Red & Black Power Lead Wires (exact visual cue from real car photo!)
    [
      { hex: 0xef4444, z0: 0.14, zm: 0.36, z1: 0.22 },
      { hex: 0x11151d, z0: -0.10, zm: 0.20, z1: 0.38 },
    ].forEach((w) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.55, 0.82, w.z0),
        new THREE.Vector3(1.12, 0.94, w.zm),
        new THREE.Vector3(1.38, 0.62, w.z1),
      ]);
      chassis.add(new THREE.Mesh(
        new THREE.TubeGeometry(curve, 18, 0.014, 8, false),
        new THREE.MeshStandardMaterial({ color: col(w.hex), roughness: 0.4 })
      ));
    });

    // 4 Yellow TT Geared Motors + 4 Chevron-Tread Yellow-Hub Wheels (with independent front wheel pivots for v2.0 steering!)
    const wheels = [];
    const frontPivots = [];
    const motors = [];
    [
      { x: 0.72, z: 0.86, side: 1, front: true },
      { x: 0.72, z: -0.86, side: -1, front: true },
      { x: -0.78, z: 0.86, side: 1, front: false },
      { x: -0.78, z: -0.86, side: -1, front: false },
    ].forEach((wc) => {
      const motor = makeTTMotorMesh(false);
      motor.position.set(wc.x - 0.08, 0.45, wc.side * 0.54);
      chassis.add(motor);
      motors.push(motor);

      const pivot = new THREE.Group();
      pivot.position.set(wc.x, 0.45, wc.z);
      const w = makeWheelMesh(0.45, 0.30);
      pivot.add(w);
      chassis.add(pivot);
      wheels.push(w);
      if (wc.front) frontPivots.push(pivot);
    });

    chassis.userData = { wheels, frontPivots, motors, plates: [bottomPlate, topPlate], topDeckGroup };
    return chassis;
  }

  // Shared Studio Renderer + Lighting Setup
  function createStudioRig(containerEl, fov = 34) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 45);
    camera.position.set(3.9, 2.4, 4.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = "s5-3d-canvas";
    containerEl.innerHTML = "";
    containerEl.appendChild(renderer.domElement);

    scene.environment = buildStudioEnvMap(renderer);
    scene.add(new THREE.HemisphereLight(col(0xe2e8f0), col(0x0b0f1a), 0.56));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.38);
    keyLight.position.set(4.5, 7.6, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(col(0xf6c21c), 1.12);
    rimLight.position.set(-4.8, 3.8, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(col(0x60a5fa), 0.45);
    fillLight.position.set(-3.5, 2.2, 4.0);
    scene.add(fillLight);

    const turntable = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 5.8),
      new THREE.MeshBasicMaterial({ map: makeTurntableTexture(), transparent: true, depthWrite: false })
    );
    turntable.rotation.x = -Math.PI / 2;
    turntable.position.y = 0.002;
    scene.add(turntable);

    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 6.8),
      new THREE.ShadowMaterial({ opacity: 0.52 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    return { scene, camera, renderer };
  }

  // ==========================================================================
  // SLIDE 5 ENGINE: window.Roo3DStage(containerEl)
  // Real Physical Car -> Exploded 2-Layer Deck -> Real 3D Component Lifts Out!
  // ==========================================================================
  function createRoo3DStage(containerEl) {
    if (!containerEl || typeof window.THREE === "undefined") {
      return { setOpened() {}, setActivePart() {}, setActiveSlide() {}, resize() {}, boop() {} };
    }

    const { scene, camera, renderer } = createStudioRig(containerEl, 34);
    const heroLight = new THREE.PointLight(col(0xfff4c2), 0, 6.5);
    heroLight.position.set(0.3, 3.1, 1.5);
    scene.add(heroLight);

    const carRoot = new THREE.Group();
    scene.add(carRoot);

    const chassis = buildRealGreenChassis();
    carRoot.add(chassis);

    // Mount all 6 real 3D components at their exact physical spots on the real green car!
    const partSpecs = [
      // 0: BW20-12F (Center-Rear Upper Deck)
      {
        mesh: buildBW20Module(),
        homePos: new THREE.Vector3(-0.18, 0.81, 0.0),
        homeRot: new THREE.Euler(0, 0, 0),
        extractPos: new THREE.Vector3(0.04, 2.18, 0.22),
        extractScale: 1.72,
        onTopDeck: true,
        camYaw: 0.62, camPitch: 0.42,
      },
      // 1: 4WD Chassis + 4 DC Motors (Drivetrain)
      {
        mesh: buildDrivetrainHeroModule(),
        homePos: new THREE.Vector3(0.72, 0.45, 0.72),
        homeRot: new THREE.Euler(0, 0, 0),
        extractPos: new THREE.Vector3(0.12, 2.16, 0.26),
        extractScale: 1.48,
        hiddenWhenDocked: true,
        camYaw: 0.78, camPitch: 0.36,
      },
      // 2: 3x IR Line Sensors (Front Bumper Nose)
      {
        mesh: buildIRArrayModule(),
        homePos: new THREE.Vector3(1.36, 0.46, 0.0),
        homeRot: new THREE.Euler(0, 0, 0),
        extractPos: new THREE.Vector3(0.24, 2.14, 0.22),
        extractScale: 1.42,
        camYaw: 0.48, camPitch: 0.35,
      },
      // 3: L298N Motor Driver (Front-Center Upper Deck)
      {
        mesh: buildL298NModule(),
        homePos: new THREE.Vector3(0.56, 0.81, 0.0),
        homeRot: new THREE.Euler(0, 0, 0),
        extractPos: new THREE.Vector3(0.10, 2.16, 0.20),
        extractScale: 1.68,
        onTopDeck: true,
        camYaw: 0.58, camPitch: 0.44,
      },
      // 4: LM2596S 5V Buck (Lower Deck Mid-Side)
      {
        mesh: buildLM2596Module(),
        homePos: new THREE.Vector3(-0.04, 0.45, 0.28),
        homeRot: new THREE.Euler(0, 0, 0),
        extractPos: new THREE.Vector3(0.06, 2.16, 0.20),
        extractScale: 1.88,
        camYaw: 0.86, camPitch: 0.44,
      },
      // 5: Breadboard + 20 Jumpers (Rear Upper Deck)
      {
        mesh: buildBreadboardModule(),
        homePos: new THREE.Vector3(-0.96, 0.84, 0.0),
        homeRot: new THREE.Euler(0, 0, 0),
        extractPos: new THREE.Vector3(-0.04, 2.12, 0.20),
        extractScale: 1.45,
        onTopDeck: true,
        camYaw: 1.08, camPitch: 0.46,
      },
    ];

    partSpecs.forEach((ps) => {
      ps.mesh.position.copy(ps.homePos);
      ps.mesh.rotation.copy(ps.homeRot);
      ps.curScale = ps.hiddenWhenDocked ? 0.01 : 1;
      ps.mesh.scale.setScalar(ps.curScale);
      ps.mesh.visible = !ps.hiddenWhenDocked;
      carRoot.add(ps.mesh);
    });

    // Vertical Glowing Signal-Yellow Laser Tether + Pulsing Mount Ring
    const tetherMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0 });
    const tetherBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 10), tetherMat);
    tetherBeam.visible = false;
    carRoot.add(tetherBeam);

    const padRingMat = new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0, side: THREE.DoubleSide });
    const padRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 28), padRingMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.visible = false;
    carRoot.add(padRing);

    let opened = false;
    let activePart = -1;
    let isSlideVisible = false;
    let rafId = null;

    let camYaw = 0.68, targetYaw = 0.68;
    let camPitch = 0.40, targetPitch = 0.40;
    let camDist = 5.35, targetDist = 5.35;
    let camLookY = 0.78, targetLookY = 0.78;
    let deckLift = 0, targetDeckLift = 0;
    let boopBounce = 0;
    let userDragging = false, dragX = 0, dragY = 0;

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      userDragging = true; dragX = e.clientX; dragY = e.clientY;
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener("pointermove", (e) => {
      if (!userDragging) return;
      const dx = e.clientX - dragX, dy = e.clientY - dragY;
      dragX = e.clientX; dragY = e.clientY;
      targetYaw -= dx * 0.0085;
      targetPitch = Math.max(0.16, Math.min(1.08, targetPitch + dy * 0.006));
    });
    const endDrag = () => { userDragging = false; };
    dom.addEventListener("pointerup", endDrag);
    dom.addEventListener("pointercancel", endDrag);

    function resize() {
      const w = containerEl.clientWidth || 560;
      const h = containerEl.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    function updateTargets() {
      if (!opened) {
        targetDeckLift = 0;
        targetYaw = 0.68; targetPitch = 0.40; targetDist = 5.25; targetLookY = 0.78;
      } else if (activePart < 0) {
        // Explode top green deck gently upward to showcase both decks & lower motors/LM2596S!
        targetDeckLift = 0.34;
        targetYaw = 0.72; targetPitch = 0.44; targetDist = 5.65; targetLookY = 0.96;
      } else {
        const ps = partSpecs[activePart];
        targetDeckLift = (activePart === 1 || activePart === 4) ? 0.36 : 0.14;
        targetYaw = ps.camYaw; targetPitch = ps.camPitch; targetDist = 6.25; targetLookY = 1.24;
      }
    }

    function setOpened(flag) { opened = Boolean(flag); if (!opened) activePart = -1; updateTargets(); }
    function setActivePart(idx) {
      if (idx >= 0 && idx < partSpecs.length) { opened = true; activePart = idx; }
      else activePart = -1;
      updateTargets();
    }
    function boop() { boopBounce = 1.0; }

    let lastTime = performance.now();
    let elapsed = 0;

    function animate(now) {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const damp = 1 - Math.exp(-7.5 * dt);
      const swayYaw = userDragging ? 0 : Math.sin(elapsed * 0.55) * 0.08;
      camYaw += (targetYaw + swayYaw - camYaw) * damp;
      camPitch += (targetPitch - camPitch) * damp;
      camDist += (targetDist - camDist) * damp;
      camLookY += (targetLookY - camLookY) * damp;

      camera.position.set(
        Math.cos(camPitch) * Math.sin(camYaw) * camDist,
        camLookY + Math.sin(camPitch) * camDist,
        Math.cos(camPitch) * Math.cos(camYaw) * camDist
      );
      camera.lookAt(0, camLookY, 0);

      if (boopBounce > 0.001) {
        boopBounce *= Math.exp(-7 * dt);
        carRoot.position.y = Math.sin(boopBounce * Math.PI * 2) * 0.14 * boopBounce;
      } else carRoot.position.y = 0;

      // Exploded top green plate separation
      deckLift += (targetDeckLift - deckLift) * damp;
      chassis.userData.topDeckGroup.position.y = 0.76 + deckLift;

      // Spin 4 wheels smoothly
      const wheelSpeed = activePart === 1 ? 3.2 : 0.35;
      chassis.userData.wheels.forEach((w) => { w.rotation.z -= wheelSpeed * dt; });

      const plateEmissive = activePart === 1 ? 0.26 + Math.sin(elapsed * 5) * 0.1 : 0;
      chassis.userData.plates.forEach((p) => {
        p.material.emissive.copy(col(0x00a642));
        p.material.emissiveIntensity = plateEmissive;
      });

      heroLight.intensity += ((activePart >= 0 ? 0.85 : 0) - heroLight.intensity) * damp;

      partSpecs.forEach((ps, i) => {
        const isExtracted = i === activePart;
        const deckOffset = ps.onTopDeck ? deckLift : 0;
        const hx = ps.homePos.x, hy = ps.homePos.y + deckOffset, hz = ps.homePos.z;
        const tx = isExtracted ? ps.extractPos.x : hx;
        const ty = isExtracted ? ps.extractPos.y + Math.sin(elapsed * 2.6) * 0.06 : hy;
        const tz = isExtracted ? ps.extractPos.z : hz;

        ps.mesh.position.x += (tx - ps.mesh.position.x) * damp;
        ps.mesh.position.y += (ty - ps.mesh.position.y) * damp;
        ps.mesh.position.z += (tz - ps.mesh.position.z) * damp;

        const tScale = isExtracted ? ps.extractScale : (ps.hiddenWhenDocked ? 0.01 : 1.0);
        ps.curScale += (tScale - ps.curScale) * damp;
        ps.mesh.scale.setScalar(ps.curScale);
        ps.mesh.visible = ps.curScale > 0.06;

        if (isExtracted) {
          ps.mesh.rotation.y += 0.85 * dt;
          ps.mesh.rotation.x += (0.24 - ps.mesh.rotation.x) * damp;
          if (ps.mesh.userData.spinWheel) ps.mesh.userData.spinWheel.rotation.z -= 4.2 * dt;
        } else {
          ps.mesh.rotation.x += (ps.homeRot.x - ps.mesh.rotation.x) * damp;
          ps.mesh.rotation.y += (ps.homeRot.y - ps.mesh.rotation.y) * damp;
          ps.mesh.rotation.z += (ps.homeRot.z - ps.mesh.rotation.z) * damp;
        }
      });

      if (activePart >= 0) {
        const ps = partSpecs[activePart];
        const deckOffset = ps.onTopDeck ? deckLift : 0;
        const p0 = new THREE.Vector3(ps.homePos.x, ps.homePos.y + deckOffset, ps.homePos.z);
        const p1 = ps.mesh.position;
        const diff = new THREE.Vector3().subVectors(p1, p0);
        const dist = diff.length();
        if (dist > 0.12) {
          tetherBeam.visible = true;
          tetherBeam.position.copy(p0).addScaledVector(diff, 0.5);
          tetherBeam.scale.set(1, dist, 1);
          tetherBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.clone().normalize());
          tetherMat.opacity = 0.85;
        }
        padRing.visible = true;
        padRing.position.set(p0.x, Math.max(0.45, p0.y), p0.z);
        padRing.scale.setScalar(1 + Math.sin(elapsed * 5.2) * 0.18);
        padRingMat.opacity = 0.92;
      } else {
        tetherBeam.visible = false;
        padRing.visible = false;
      }

      renderer.render(scene, camera);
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
    resize();
    return { setOpened, setActivePart, setActiveSlide, resize, boop };
  }

  // ==========================================================================
  // SLIDE 12 ENGINE: window.RooV2Stage(containerEl)
  // Exact Same Real Green 3D Car + 6 Live Animated 3D Hardware Upgrades!
  //   fleet -> Second complete miniature 3D green car + yellow Wi-Fi sync arc
  //   cam   -> Front 3D AI Camera Module + glowing emerald pyramidal FOV cone
  //   steer -> 3D Ackermann steering tie-rod + micro-servo + live steering front wheels
  //   batt  -> 3D Angled OLED Display ("8.2V · 96%") + voltage sensor board
  //   radar -> 360° sweeping SG90 servo + dual-cylinder chrome HC-SR04 + radar sweep
  //   metal -> 4 gleaming 3D helical chrome coil-over springs + brushed-steel gearboxes
  // ==========================================================================
  function buildHelixSpringMesh() {
    const pts = [];
    const turns = 5.5, r = 0.085, h = 0.36;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const a = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, t * h, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.Group();
    const chrome = new THREE.MeshStandardMaterial({ color: col(0xeef3f8), roughness: 0.14, metalness: 0.96 });
    const collar = new THREE.MeshStandardMaterial({ color: col(0xf6c21c), roughness: 0.25, metalness: 0.45 });
    const shaft = new THREE.MeshStandardMaterial({ color: col(0x334155), roughness: 0.25, metalness: 0.85 });

    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.016, 8, false), chrome));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, h + 0.06, 12), shaft);
    core.position.y = h / 2;
    g.add(core);
    [0.02, h - 0.02].forEach((cy) => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.045, 16), collar);
      cap.position.y = cy;
      g.add(cap);
    });
    return g;
  }

  function createRooV2Stage(containerEl) {
    if (!containerEl || typeof window.THREE === "undefined") {
      return { setUpgrades() {}, setActiveSlide() {}, resize() {}, boop() {} };
    }

    const { scene, camera, renderer } = createStudioRig(containerEl, 35);
    const carRoot = new THREE.Group();
    scene.add(carRoot);

    // Base Real Green 3D Car with all baseline electronics mounted!
    const chassis = buildRealGreenChassis();
    carRoot.add(chassis);

    const bw20 = buildBW20Module(); bw20.position.set(-0.18, 0.81, 0); carRoot.add(bw20);
    const l298 = buildL298NModule(); l298.position.set(0.56, 0.81, 0); carRoot.add(l298);
    const lm25 = buildLM2596Module(); lm25.position.set(-0.04, 0.45, 0.28); carRoot.add(lm25);
    const bread = buildBreadboardModule(); bread.position.set(-0.96, 0.84, 0); carRoot.add(bread);
    const irBase = buildIRArrayModule(); irBase.position.set(1.36, 0.46, 0); carRoot.add(irBase);

    // --- UPGRADE 1: Multi-AGV Fleet (Second Complete 3D Green Car + Yellow Wi-Fi Sync Arc) ---
    const fleetGroup = new THREE.Group();
    const car2 = buildRealGreenChassis();
    const car2Bw = buildBW20Module(); car2Bw.position.set(-0.18, 0.81, 0); car2.add(car2Bw);
    const car2L2 = buildL298NModule(); car2L2.position.set(0.56, 0.81, 0); car2.add(car2L2);
    car2.scale.setScalar(0.56);
    car2.position.set(-1.75, 0, -1.78);
    car2.rotation.y = 0.28;
    fleetGroup.add(car2);

    const syncCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.18, 0.92, 0),
      new THREE.Vector3(-0.98, 1.98, -0.92),
      new THREE.Vector3(-1.75, 0.58, -1.78),
    ]);
    const syncArc = new THREE.Mesh(
      new THREE.TubeGeometry(syncCurve, 32, 0.024, 8, false),
      new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.88 })
    );
    fleetGroup.add(syncArc);
    fleetGroup.visible = false;
    carRoot.add(fleetGroup);

    // --- UPGRADE 2: Camera Vision (Front AI Camera + Emerald Multi-Element Lens + Glowing FOV Cone) ---
    const camGroup = new THREE.Group();
    camGroup.position.set(1.26, 0.96, 0);
    const camMat = new THREE.MeshStandardMaterial({ color: col(0x161b26), roughness: 0.28, metalness: 0.65 });
    const camGreen = new THREE.MeshStandardMaterial({ color: col(0x10b981), emissive: col(0x10b981), emissiveIntensity: 0.85, roughness: 0.25 });
    const lensGlass = new THREE.MeshPhysicalMaterial({ color: col(0x064e3b), roughness: 0.05, metalness: 0.2, clearcoat: 1.0 });

    const mountPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.14), camMat);
    mountPost.position.set(-0.04, -0.09, 0);
    camGroup.add(mountPost);

    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), camMat);
    camBody.castShadow = true;
    camGroup.add(camBody);

    const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.14, 24), camMat);
    lensBarrel.rotation.z = Math.PI / 2;
    lensBarrel.position.set(0.17, 0, 0);
    camGroup.add(lensBarrel);

    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.016, 12, 24), camGreen);
    lensRing.rotation.y = Math.PI / 2;
    lensRing.position.set(0.23, 0, 0);
    camGroup.add(lensRing);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 12), lensGlass);
    lens.scale.set(0.4, 1, 1);
    lens.position.set(0.23, 0, 0);
    camGroup.add(lens);

    // Translucent Emerald 3D Vision Cone scanning forward (framed cleanly inside viewport!)
    const fovCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.60, 1.38, 4, 1, true),
      new THREE.MeshBasicMaterial({ color: col(0x10b981), transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
    );
    fovCone.rotation.z = Math.PI / 2 + 0.16;
    fovCone.rotation.x = Math.PI / 4;
    fovCone.position.set(0.90, -0.14, 0);
    camGroup.add(fovCone);
    camGroup.visible = false;
    carRoot.add(camGroup);

    // --- UPGRADE 3: Front-Wheel Mechanical Steering (Ackermann Tie-Rod + Micro-Servo + Floor Arc) ---
    const steerGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: col(0xe2e8f0), roughness: 0.18, metalness: 0.94 });
    const servoBlue = new THREE.MeshStandardMaterial({ color: col(0x0284c7), roughness: 0.3 });

    const tieRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.56, 12), steelMat);
    tieRod.rotation.x = Math.PI / 2;
    tieRod.position.set(0.92, 0.45, 0);
    steerGroup.add(tieRod);

    const steerServo = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.16), servoBlue);
    steerServo.position.set(0.96, 0.56, 0);
    steerGroup.add(steerServo);

    // Glowing yellow curved steering indicator on the turntable under the front axle
    const steerArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.024, 10, 32, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: col(0xf6c21c), transparent: true, opacity: 0.85 })
    );
    steerArc.rotation.x = Math.PI / 2;
    steerArc.rotation.z = -Math.PI * 0.275;
    steerArc.position.set(0.72, 0.03, 0);
    steerGroup.add(steerArc);
    steerGroup.visible = false;
    carRoot.add(steerGroup);

    // --- UPGRADE 4: Voltage Sensor & Live 3D OLED Battery Display ("8.2V · 96%") ---
    const battGroup = new THREE.Group();
    battGroup.position.set(-0.62, 1.24, 0.36);
    const oledBezel = new THREE.MeshStandardMaterial({ color: col(0x11151d), roughness: 0.3, metalness: 0.4 });
    const oledScreen = new THREE.MeshBasicMaterial({ map: makeOledTexture() });

    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.44, 12), steelMat);
    stand.position.set(0, -0.24, 0);
    battGroup.add(stand);

    const displayBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.38, 0.06),
      [oledBezel, oledBezel, oledBezel, oledBezel, oledScreen, oledBezel]
    );
    displayBox.rotation.y = 0.55;
    displayBox.rotation.x = -0.14;
    displayBox.castShadow = true;
    battGroup.add(displayBox);
    battGroup.visible = false;
    carRoot.add(battGroup);

    // --- UPGRADE 5: Optical Wheel Encoders (Encoder Discs on Rear Axle) ---
    const radarGroup = new THREE.Group();
    [-0.52, 0.52].forEach((ez) => {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16),
        new THREE.MeshStandardMaterial({ color: col(0x38bdf8), roughness: 0.3, metalness: 0.7 })
      );
      disc.rotation.x = Math.PI / 2;
      disc.position.set(-0.78, 0.42, ez);
      radarGroup.add(disc);
    });
    const turret = new THREE.Group();
    radarGroup.add(turret);
    radarGroup.visible = false;
    carRoot.add(radarGroup);

    // --- UPGRADE 6: Metal Gears & Helical Chrome Coil-Over Suspension Springs ---
    const metalGroup = new THREE.Group();
    [
      [0.72, 0.56], [0.72, -0.56],
      [-0.78, 0.56], [-0.78, -0.56],
    ].forEach(([sx, sz]) => {
      const sp = buildHelixSpringMesh();
      sp.position.set(sx, 0.48, sz);
      metalGroup.add(sp);
    });
    metalGroup.visible = false;
    carRoot.add(metalGroup);

    const activeSet = new Set();
    let isSlideVisible = false;
    let rafId = null;

    let camYaw = 0.70, targetYaw = 0.70;
    let camPitch = 0.42, targetPitch = 0.42;
    let camDist = 5.65, targetDist = 5.65;
    let camLookY = 0.88, targetLookY = 0.88;
    let boopBounce = 0;
    let userDragging = false, dragX = 0, dragY = 0;

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      userDragging = true; dragX = e.clientX; dragY = e.clientY;
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener("pointermove", (e) => {
      if (!userDragging) return;
      const dx = e.clientX - dragX, dy = e.clientY - dragY;
      dragX = e.clientX; dragY = e.clientY;
      targetYaw -= dx * 0.0085;
      targetPitch = Math.max(0.16, Math.min(1.08, targetPitch + dy * 0.006));
    });
    const endDrag = () => { userDragging = false; };
    dom.addEventListener("pointerup", endDrag);
    dom.addEventListener("pointercancel", endDrag);

    function resize() {
      const w = containerEl.clientWidth || 560;
      const h = containerEl.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    function setUpgrades(keysIterable) {
      activeSet.clear();
      for (const k of keysIterable) activeSet.add(k);

      fleetGroup.visible = activeSet.has("fleet");
      camGroup.visible = activeSet.has("cam");
      irBase.visible = !activeSet.has("cam"); // Vision AI replaces the old IR tape sensors!
      steerGroup.visible = activeSet.has("steer");
      battGroup.visible = activeSet.has("batt");
      radarGroup.visible = activeSet.has("radar");
      metalGroup.visible = activeSet.has("metal");

      // Upgrade the 4 plastic TT gearboxes to gleaming brushed steel when Metal Gears is active!
      const isMetal = activeSet.has("metal");
      chassis.userData.motors.forEach((m) => {
        if (m.userData.gearbox) {
          m.userData.gearbox.material.color.copy(col(isMetal ? 0xcfd8e3 : 0xf5b800));
          m.userData.gearbox.material.metalness = isMetal ? 0.92 : 0.08;
          m.userData.gearbox.material.roughness = isMetal ? 0.22 : 0.28;
        }
      });

      // Pull camera out gracefully when Fleet #02 or 360 Radar is active so everything fits unclipped!
      targetDist = activeSet.has("fleet") ? 7.25 : (activeSet.has("radar") || activeSet.has("cam") ? 6.35 : 5.55);
      targetLookY = activeSet.has("radar") || activeSet.has("batt") ? 0.96 : 0.84;
    }

    function boop() { boopBounce = 1.0; }

    let lastTime = performance.now();
    let elapsed = 0;

    function animate(now) {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const damp = 1 - Math.exp(-7.5 * dt);
      const swayYaw = userDragging ? 0 : Math.sin(elapsed * 0.5) * 0.10;
      camYaw += (targetYaw + swayYaw - camYaw) * damp;
      camPitch += (targetPitch - camPitch) * damp;
      camDist += (targetDist - camDist) * damp;
      camLookY += (targetLookY - camLookY) * damp;

      camera.position.set(
        Math.cos(camPitch) * Math.sin(camYaw) * camDist,
        camLookY + Math.sin(camPitch) * camDist,
        Math.cos(camPitch) * Math.cos(camYaw) * camDist
      );
      camera.lookAt(activeSet.has("fleet") ? -0.35 : 0, camLookY, activeSet.has("fleet") ? -0.45 : 0);

      // Gentle suspension ride bounce when Metal Gears & Springs is active + boop
      let yLift = activeSet.has("metal") ? 0.06 + Math.sin(elapsed * 3.2) * 0.035 : 0;
      if (boopBounce > 0.001) {
        boopBounce *= Math.exp(-7 * dt);
        yLift += Math.sin(boopBounce * Math.PI * 2) * 0.14 * boopBounce;
      }
      carRoot.position.y = yLift;

      // Spin wheels smoothly
      chassis.userData.wheels.forEach((w) => { w.rotation.z -= 1.1 * dt; });
      if (fleetGroup.visible) {
        car2.userData.wheels.forEach((w) => { w.rotation.z -= 1.1 * dt; });
      }

      // Live mechanical front-wheel steering angle!
      const targetSteer = activeSet.has("steer") ? Math.sin(elapsed * 2.1) * 0.36 : 0;
      chassis.userData.frontPivots.forEach((p) => {
        p.rotation.y += (targetSteer - p.rotation.y) * damp;
      });
      if (steerGroup.visible) {
        tieRod.position.z = Math.sin(elapsed * 2.1) * 0.10;
      }

      // Optical Wheel Encoders rotation
      if (radarGroup.visible) {
        radarGroup.children.forEach((c) => { if (c.isMesh) c.rotation.y = elapsed * 4.0; });
      }

      renderer.render(scene, camera);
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
    resize();
    return { setUpgrades, setActiveSlide, resize, boop };
  }

  // ==========================================================================
  // MARVEL-POSTER HERO STAGE: window.RooPosterStage(containerEl)
  // Full-bleed transparent WebGL cutout of the exact real emerald-green 4WD Roo
  // sweeping dramatically across the /roo Wireless Studio poster!
  // ==========================================================================
  function createRooPosterStage(containerEl) {
    if (!containerEl || typeof window.THREE === "undefined") {
      return { celebrate() {}, resize() {} };
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.className = "roo-poster-canvas";
    containerEl.innerHTML = "";
    containerEl.appendChild(renderer.domElement);

    scene.environment = buildStudioEnvMap(renderer);
    scene.add(new THREE.HemisphereLight(col(0xeafce8), col(0x03150e), 0.72));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(5.2, 8.2, 5.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    // Rare chartreuse-gold rim tracing the green acrylic plates & yellow hubs
    const rimYellow = new THREE.DirectionalLight(col(0xdcf52a), 1.65);
    rimYellow.position.set(-5.8, 3.6, -3.4);
    scene.add(rimYellow);

    // Luminous emerald bounce from beneath the chassis
    const underEmerald = new THREE.DirectionalLight(col(0x16e07b), 0.95);
    underEmerald.position.set(2.4, -2.5, 4.2);
    scene.add(underEmerald);

    // Grounded subtle contact shadow only (no turntable circle — pure poster cutout!)
    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.42 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -0.01;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const carRoot = new THREE.Group();
    const chassis = buildRealGreenChassis();
    carRoot.add(chassis);

    const bw20  = buildBW20Module();     bw20.position.set(-0.18, 0.81, 0);    carRoot.add(bw20);
    const l298  = buildL298NModule();    l298.position.set(0.56, 0.81, 0);     carRoot.add(l298);
    const lm25  = buildLM2596Module();   lm25.position.set(-0.04, 0.45, 0.28); carRoot.add(lm25);
    const bread = buildBreadboardModule(); bread.position.set(-0.96, 0.84, 0); carRoot.add(bread);
    const ir    = buildIRArrayModule();  ir.position.set(1.36, 0.46, 0);       carRoot.add(ir);

    // Heroic diagonal poster pitch: charging across the page!
    carRoot.rotation.y = -0.22;
    carRoot.rotation.z = 0.045;
    scene.add(carRoot);

    let pointerX = 0, pointerY = 0;
    let dragging = false, dragX = 0, dragY = 0;
    let userYaw = 0, userPitch = 0;
    let boost = 0;

    window.addEventListener("pointermove", (e) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerX = nx;
      pointerY = ny;
      if (dragging) {
        userYaw -= (e.clientX - dragX) * 0.0065;
        userPitch = Math.max(-0.22, Math.min(0.45, userPitch + (e.clientY - dragY) * 0.0045));
        dragX = e.clientX;
        dragY = e.clientY;
      }
    });
    renderer.domElement.addEventListener("pointerdown", (e) => {
      dragging = true;
      dragX = e.clientX;
      dragY = e.clientY;
    });
    window.addEventListener("pointerup", () => { dragging = false; });

    function resize() {
      const w = containerEl.clientWidth || window.innerWidth;
      const h = containerEl.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      // On wide screens shift the hero left-of-center so Roo sweeps dramatically across the left/center
      // while leaving a clean pocket on the right for the simple config card!
      const isWide = w >= 920;
      camera.fov = isWide ? 29 : 34;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      carRoot.scale.setScalar(isWide ? 1.04 : 0.86);
    }

    function celebrate() {
      boost = 1.0;
    }

    let lastTime = performance.now();
    let elapsed = 0;
    let curYaw = 0.62, curPitch = 0.27;

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const damp = 1 - Math.exp(-5.5 * dt);
      const isWide = (containerEl.clientWidth || window.innerWidth) >= 920;
      const baseYaw = (isWide ? 0.56 : 0.72) + userYaw + pointerX * 0.12 + Math.sin(elapsed * 0.42) * 0.05;
      const basePitch = (isWide ? 0.27 : 0.34) + userPitch + pointerY * 0.05;

      curYaw += (baseYaw - curYaw) * damp;
      curPitch += (basePitch - curPitch) * damp;

      const dist = isWide ? 6.15 : 6.45;
      const lookX = isWide ? 0.88 : 0.0;
      const lookY = isWide ? 0.68 : 0.50;

      camera.position.set(
        lookX + Math.cos(curPitch) * Math.sin(curYaw) * dist,
        lookY + Math.sin(curPitch) * dist,
        Math.cos(curPitch) * Math.cos(curYaw) * dist
      );
      camera.lookAt(lookX, lookY, 0);

      if (boost > 0.001) {
        boost *= Math.exp(-2.8 * dt);
      } else {
        boost = 0;
      }

      // Smooth alive hover + wheel spin (revs up on Sync!)
      carRoot.position.y = Math.sin(elapsed * 1.9) * 0.028 + Math.sin(boost * Math.PI * 3) * 0.11 * boost;
      const wheelSpeed = 1.15 + boost * 9.5;
      chassis.userData.wheels.forEach((w) => { w.rotation.z -= wheelSpeed * dt; });
      rimYellow.intensity = 1.65 + boost * 1.4;

      renderer.render(scene, camera);
    }

    window.addEventListener("resize", resize);
    resize();
    requestAnimationFrame(animate);
    return { celebrate, resize };
  }

  window.Roo3DStage = createRoo3DStage;
  window.RooV2Stage = createRooV2Stage;
  window.RooPosterStage = createRooPosterStage;
})();
