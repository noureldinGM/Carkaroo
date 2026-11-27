// Carkaroo Animated Video Player (True 60fps continuous canvas playback, crash-proof rAF clock).
// Two chapters:
//   1. "sim"  — Connecting & testing Carkaroo Simulator (:8060)
//   2. "real" — Complete Real-Life Factory Hardware & Edge AI Architecture (7 scenes)
(function (root) {
  "use strict";

  const MODES = {
    sim: {
      label: "Simulation",
      sceneLen: 4.5,
      scenes: [
        {
          title: "01 · Start Edge AI & Generate Keys (:8050)",
          sub: "Press Start on localhost:8050. Mosquitto :1883 issues isolated keys for AGV-1 and stations S1–S4.",
        },
        {
          title: "02 · Auto Connect on Simulator (:8060)",
          sub: "Open localhost:8060 and press Auto Connect (or Paste Keys) to log all pretend devices into the broker.",
        },
        {
          title: "03 · Live MQTT Telemetry Loop (:1883)",
          sub: "Simulated stations stream bin counts while the AI brain dispatches junction turn lists back to AGV-1.",
        },
        {
          title: "04 · Dynamic Roadblock & AI Detour",
          sub: "Tap any black track segment in Simulator to drop a 60s block — Roo halts 10s and reroutes live.",
        },
      ],
    },
    real: {
      label: "Real Hardware",
      sceneLen: 5.0,
      scenes: [
        {
          title: "01 · Edge Server & Authenticated Broker",
          sub: "Run python scripts\\run_app.py --host 0.0.0.0 on Factory Wi-Fi. Starts Mosquitto :1883 with ACLs + Web :8050.",
        },
        {
          title: "02 · 10 cm Matte-Black Tape Digital Twin",
          sub: "Lay 19 mm matte-black floor tape (1 grid unit = 10 cm) with 90° junctions, HOME dock, racks & station spurs.",
        },
        {
          title: "03 · Station Load-Cell Nodes (HX711 + BW20-12F)",
          sub: "Bins rest on strain-gauge load cells wired to HX711 24-bit ADCs and BW20-12F Wi-Fi boards streaming stock.",
        },
        {
          title: "04 · Real Roo Chassis & Sensors (BW20-12F)",
          sub: "5-channel IR array (PID line tracking + junction count), HC-SR04 sonar brake, PWM fork servo & Last-Will.",
        },
        {
          title: "05 · Closed-Loop 20 ms AI Dispatcher",
          sub: "Burn-rate forecaster -> Safety rules -> Pairwise ML ranker (~20 ms) -> Dijkstra junction commands.",
        },
        {
          title: "06 · Sonar Obstacle Detour & <20% Auto-Dock",
          sub: "HC-SR04 halts >=5 cm from obstacles and triggers AI rerouting; battery <20% routes straight to HOME dock.",
        },
        {
          title: "07 · Standalone Phone PWA Monitor",
          sub: "Open http://<laptop-IP>:8050 on phone Wi-Fi and install Carkaroo as a full-screen floor monitor.",
        },
      ],
    },
  };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function clamp01(v) { return clamp(v, 0, 1); }
  function ease(t) { t = clamp01(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function drawFrame(ctx, mode, rawSec) {
    const W = 640, H = 320;
    const m = MODES[mode] || MODES.sim;
    const dur = m.scenes.length * m.sceneLen;
    const sec = ((rawSec % dur) + dur) % dur;
    const scene = clamp(Math.floor(sec / m.sceneLen), 0, m.scenes.length - 1);
    const p = clamp01((sec - scene * m.sceneLen) / m.sceneLen);
    const enter = ease(p / 0.14);

    const dark = document.documentElement.dataset.theme === "dark"
      || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    const bg = dark ? "#0c0e12" : "#eff1f5";
    const card = dark ? "#151922" : "#ffffff";
    const panel = dark ? "#10131a" : "#e6eaf0";
    const line = dark ? "#283040" : "#c8d0dc";
    const ink = dark ? "#f4f6f9" : "#101216";
    const muted = dark ? "#8892a4" : "#5a6270";
    const yellow = "#f6c21c";
    const green = "#209c66";
    const red = "#d9483b";
    const blue = "#3b82f6";
    const cyan = "#06b6d4";

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle moving telemetry grid
    const drift = (sec * 18) % 24;
    ctx.fillStyle = dark ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.055)";
    for (let x = -8; x < W + 24; x += 24) {
      for (let y = 12; y < H; y += 24) ctx.fillRect(x - drift * 0.25, y, 2, 2);
    }

    const rrect = (x, y, w, h, r, fill, stroke, lw = 1.6) => {
      const rr = Array.isArray(r) ? r : [r, r, r, r];
      const [tl, tr, br, bl] = rr.map((v) => Math.min(v, w / 2, h / 2));
      ctx.beginPath();
      ctx.moveTo(x + tl, y);
      ctx.lineTo(x + w - tr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
      ctx.lineTo(x + w, y + h - br); ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
      ctx.lineTo(x + bl, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
      ctx.lineTo(x, y + tl); ctx.quadraticCurveTo(x, y, x + tl, y);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    };
    const text = (str, x, y, size = 13.5, weight = "700", color = ink, align = "left", mono = false) => {
      ctx.fillStyle = color;
      const fam = mono ? '"JetBrains Mono", monospace' : '"Space Grotesk", "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.font = `${weight} ${size}px ${fam}`;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      ctx.fillText(str, x, y);
    };
    const badge = (str, x, y, fill, fg = "#fff", w = null, h = 22, sz = 11) => {
      ctx.font = `700 ${sz}px "JetBrains Mono", monospace`;
      const pw = w || Math.max(46, ctx.measureText(str).width + 18);
      rrect(x - pw / 2, y - h / 2, pw, h, 5, fill, null);
      text(str, x, y + 0.5, sz, "700", fg, "center", true);
    };
    const wire = (pts, col = line, lw = 2.2, dash = []) => {
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.stroke();
      ctx.restore();
    };
    const drawRoo = (x, y, scale = 1, angle = 0) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);
      rrect(-14, -18, 13, 5, 2, "#111", null);
      rrect(-14, 13, 13, 5, 2, "#111", null);
      rrect(-18, -12, 36, 24, 5, "#2a2d31", "#000", 1.5);
      ctx.fillStyle = yellow;
      ctx.fillRect(-17, -2.5, 28, 5);
      ctx.fillStyle = "#f4f5f5";
      ctx.beginPath(); ctx.arc(12, -5, 4, 0, Math.PI * 2); ctx.arc(12, 5, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#111";
      ctx.beginPath(); ctx.arc(13.5, -5, 1.7, 0, Math.PI * 2); ctx.arc(13.5, 5, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    const drawCursor = (x, y, click = 0) => {
      ctx.save();
      ctx.translate(x, y);
      if (click > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, 7 + click * 18, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(246,194,28,${1 - click})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(0, 17); ctx.lineTo(5, 13); ctx.lineTo(9, 21); ctx.lineTo(12, 19); ctx.lineTo(8, 11); ctx.lineTo(14, 11); ctx.closePath();
      ctx.fillStyle = "#fff"; ctx.fill();
      ctx.strokeStyle = "#111"; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    };
    const streamPackets = (x1, y1, x2, y2, count, speed, col, label = "") => {
      for (let i = 0; i < count; i++) {
        const t = ((sec * speed) + i / count) % 1;
        const x = lerp(x1, x2, t), y = lerp(y1, y2, t);
        ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.fill();
        if (i === 0 && label) text(label, x, y - 12, 10, "700", col, "center", true);
      }
    };

    ctx.save();
    ctx.globalAlpha = clamp01(0.25 + enter * 0.75);
    ctx.translate(0, (1 - enter) * 10);

    if (mode === "sim") {
      if (scene === 0) {
        rrect(42, 22, 556, 266, 12, card, line, 1.6);
        rrect(42, 22, 556, 38, [12, 12, 0, 0], panel, null);
        text("Carkaroo Control Room  ·  localhost:8050", 62, 41, 13, "700", ink);
        badge(p > 0.28 ? "RUNNING" : "STOPPED", 534, 41, p > 0.28 ? green : muted, "#fff", 88, 22);

        text("Setup  /  3. Connect", 66, 86, 14.5, "700", ink);
        rrect(66, 104, 228, 36, 7, yellow, null);
        text("Copy All Keys", 180, 122, 13, "700", "#111", "center");

        ["AGV-1", "S1", "S2", "S3"].forEach((d, i) => {
          const cx = 66 + (i % 2) * 118, cy = 154 + Math.floor(i / 2) * 52;
          rrect(cx, cy, 110, 42, 8, panel, p > 0.3 + i * 0.1 ? yellow : line, 1.4);
          text(d, cx + 14, cy + 16, 12, "700", ink, "left", true);
          text(p > 0.3 + i * 0.1 ? "KEY READY" : "IDLE", cx + 14, cy + 31, 10, "600", p > 0.3 + i * 0.1 ? green : muted, "left", true);
        });

        rrect(322, 84, 252, 184, 10, "#10131a", line, 1.5);
        text("MQTT ACL KEYS (:1883)", 340, 108, 11, "700", yellow, "left", true);
        const lines = ["broker: localhost", "port:   1883", "AGV-1:  9f3a...e21c", "S1..S4: 4c81...b90a"];
        lines.forEach((ln, i) => {
          const show = clamp01((p - 0.15 - i * 0.12) / 0.15);
          ctx.save(); ctx.globalAlpha *= show;
          text(ln, 340, 136 + i * 22, 11.5, "600", i === 2 ? yellow : "#e2e8f0", "left", true);
          ctx.restore();
        });
        if (p > 0.62) badge("KEYS ACTIVE", 448, 242, green, "#fff", 140, 22);

        const curX = p < 0.3 ? lerp(420, 534, ease(p / 0.3)) : lerp(534, 180, ease((p - 0.3) / 0.35));
        const curY = p < 0.3 ? lerp(190, 41, ease(p / 0.3)) : lerp(41, 122, ease((p - 0.3) / 0.35));
        drawCursor(curX, curY, (p > 0.25 && p < 0.38) ? (p - 0.25) / 0.13 : (p > 0.62 ? clamp01((p - 0.62) / 0.2) : 0));
      } else if (scene === 1) {
        rrect(42, 22, 556, 266, 12, card, yellow, 1.8);
        rrect(42, 22, 556, 38, [12, 12, 0, 0], panel, null);
        text("Carkaroo Simulator  ·  localhost:8060", 62, 41, 13, "700", ink);
        badge("PRACTICE", 538, 41, yellow, "#111", 84, 22);

        rrect(62, 76, 516, 48, 9, panel, line, 1.2);
        rrect(74, 86, 146, 28, 6, card, line, 1);
        text("Exhibit Factory", 147, 100, 11.5, "600", ink, "center");
        const onAll = p > 0.48;
        badge(onAll ? "5/5 ONLINE" : "0/5 ONLINE", 276, 100, onAll ? green : line, onAll ? "#fff" : ink, 92, 22);
        rrect(338, 84, 134, 32, 6, yellow, null);
        text(onAll ? "Connected" : "Auto Connect", 405, 100, 12, "700", "#111", "center");
        rrect(480, 84, 86, 32, 6, card, line, 1);
        text("Paste Keys", 523, 100, 11.5, "600", ink, "center");

        ["Car AGV-1", "S1 · Assembly", "S2 · Sub-Assy", "S3 · Pack"].forEach((t, i) => {
          const tx = 62 + (i % 2) * 264, ty = 140 + Math.floor(i / 2) * 66;
          const on = p > 0.45 + i * 0.09;
          rrect(tx, ty, 252, 54, 8, panel, on ? green : line, 1.5);
          ctx.fillStyle = on ? green : muted;
          ctx.fillRect(tx, ty, 4, 54);
          text(t, tx + 16, ty + 20, 13, "700", ink);
          text(on ? "CONNECTED · :1883" : "WAITING FOR KEY", tx + 16, ty + 38, 11, "600", on ? green : muted, "left", true);
        });

        const cx = lerp(210, 405, ease(p / 0.42)), cy = lerp(220, 100, ease(p / 0.42));
        drawCursor(cx, cy, p > 0.4 && p < 0.62 ? (p - 0.4) / 0.22 : 0);
      } else if (scene === 2) {
        rrect(34, 46, 212, 220, 12, card, yellow, 1.8);
        text("Simulator (:8060)", 140, 74, 14, "700", ink, "center");
        rrect(394, 46, 212, 220, 12, card, green, 1.8);
        text("Control Room (:8050)", 500, 74, 14, "700", ink, "center");

        wire([[246, 130], [394, 130]], line, 2.2, [6, 6]);
        wire([[246, 194], [394, 194]], line, 2.2, [6, 6]);
        badge("MOSQUITTO :1883", 320, 98, "#12151b", yellow, 132, 22);

        ["AGV-1Pos", "S1 Stock", "S2 Stock", "S3 Stock"].forEach((it, i) => {
          const y = 100 + i * 38;
          rrect(50, y, 180, 28, 6, panel, green, 1.2);
          text(it, 64, y + 14, 11.5, "600", ink, "left", true);
          rrect(410, y, 180, 28, 6, panel, green, 1.2);
          text(`${it}  OK`, 424, y + 14, 11.5, "700", green, "left", true);
        });

        streamPackets(250, 130, 390, 130, 2, 0.75, blue, "STOCK");
        streamPackets(390, 194, 250, 194, 2, 0.75, yellow, "ROUTE");
      } else {
        rrect(40, 24, 560, 264, 12, "#eef1f5", line, 1.8);
        wire([[104, 156], [536, 156]], "#14171d", 6);
        wire([[216, 156], [216, 82], [436, 82], [436, 156]], "#14171d", 6);
        wire([[216, 156], [216, 228], [436, 228], [436, 156]], "#14171d", 6);

        if (p > 0.2) {
          wire([[246, 156], [406, 156]], red, 8, [8, 6]);
          ctx.beginPath(); ctx.arc(326, 156, 12, 0, Math.PI * 2); ctx.fillStyle = red; ctx.fill();
          text("!", 326, 157, 13, "700", "#fff", "center");
        }
        ctx.save(); ctx.globalAlpha *= 0.75;
        if (p > 0.3) wire([[104, 156], [216, 156], [216, 82], [436, 82], [436, 156], [536, 156]], yellow, 10);
        else wire([[104, 156], [536, 156]], yellow, 10);
        ctx.restore();

        rrect(58, 134, 54, 44, 7, "#fff", "#14171d", 2); text("W-B", 85, 156, 12.5, "700", "#111", "center", true);
        rrect(526, 134, 56, 44, 7, "#fff", yellow, 3); text("S3", 554, 156, 13.5, "700", "#111", "center", true);

        let rx = 120, ry = 156, ang = 0;
        if (p < 0.24) { rx = lerp(120, 216, p / 0.24); }
        else if (p < 0.44) { rx = 216; ry = lerp(156, 82, (p - 0.24) / 0.2); ang = -Math.PI / 2; }
        else if (p < 0.74) { rx = lerp(216, 436, (p - 0.44) / 0.3); ry = 82; ang = 0; }
        else if (p < 0.88) { rx = 436; ry = lerp(82, 156, (p - 0.74) / 0.14); ang = Math.PI / 2; }
        else { rx = lerp(436, 514, (p - 0.88) / 0.12); ry = 156; ang = 0; }
        drawRoo(rx, ry, 1.0, ang);

        badge(p > 0.3 ? "DETOUR ROUTE DISPATCHED" : "TAP ANY TRACK LINE TO BLOCK", 320, 264, "#12151b", yellow, 268, 24);
      }
    } else {
      // REAL HARDWARE (7 CONTINUOUS ANIMATED SCENES)
      if (scene === 0) {
        rrect(30, 30, 382, 252, 12, "#10131a", yellow, 1.8);
        rrect(30, 30, 382, 34, [12, 12, 0, 0], "#181d28", null);
        text("EDGE AI SERVER  ·  POWERSHELL", 48, 47, 11.5, "700", "#94a3b8", "left", true);

        const cmd = "python scripts\\run_app.py --host 0.0.0.0";
        const typed = cmd.slice(0, Math.floor(clamp01(p / 0.34) * cmd.length));
        text("> " + typed + (Math.floor(sec * 3) % 2 ? "_" : ""), 48, 86, 11.5, "600", yellow, "left", true);

        const logs = [
          ["MOSQUITTO :1883  (allow_anonymous false)", green],
          ["ACL ISOLATION    (AGV-1, S1..S4 keys)", "#93c5fd"],
          ["WEB SERVER       http://192.168.1.60:8050", "#f4f6f9"],
          ["ML DISPATCHER    ~20 ms pairwise ranker", yellow],
        ];
        logs.forEach(([txt, col], i) => {
          const a = clamp01((p - 0.34 - i * 0.11) / 0.12);
          ctx.save(); ctx.globalAlpha *= a;
          text(txt, 48, 122 + i * 24, 11, "600", col, "left", true);
          ctx.restore();
        });
        badge("100% LOCAL LAN · ZERO CLOUD LATENCY", 221, 248, "#1b2230", yellow, 294, 24);

        rrect(442, 64, 168, 188, 12, card, line, 1.6);
        text("Factory Wi-Fi", 526, 92, 14, "700", ink, "center");
        text("2.4 GHz Subnet", 526, 112, 11, "600", muted, "center", true);
        rrect(490, 186, 72, 22, 5, "#1b2230", yellow, 1.5);
        wire([[508, 186], [502, 160]], ink, 2.2);
        wire([[544, 186], [550, 160]], ink, 2.2);
        for (let r = 1; r <= 3; r++) {
          const rad = r * 13 + ((sec * 26) % 14);
          ctx.beginPath();
          ctx.arc(526, 166, rad, Math.PI * 1.18, Math.PI * 1.82);
          ctx.strokeStyle = yellow; ctx.lineWidth = 2.6;
          ctx.globalAlpha = clamp01(1 - rad / 58);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        streamPackets(412, 158, 442, 158, 1, 1.1, green);
      } else if (scene === 1) {
        rrect(28, 30, 278, 252, 12, "#eef1f5", line, 1.8);
        text("Real Floor (19 mm Black Tape)", 167, 52, 13, "700", "#12151b", "center");
        ctx.strokeStyle = "rgba(0,0,0,0.08)"; ctx.lineWidth = 1;
        for (let x = 48; x <= 284; x += 26) { ctx.beginPath(); ctx.moveTo(x, 70); ctx.lineTo(x, 240); ctx.stroke(); }
        for (let y = 70; y <= 240; y += 26) { ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(284, y); ctx.stroke(); }
        wire([[74, 150], [256, 150]], "#12151b", 6);
        wire([[126, 150], [126, 98]], "#12151b", 6);
        wire([[204, 150], [204, 98]], "#12151b", 6);
        wire([[204, 150], [204, 202]], "#12151b", 6);
        rrect(52, 134, 42, 32, 5, "#12151b", null); text("HOME", 73, 150, 9.5, "700", "#fff", "center", true);
        rrect(106, 78, 40, 24, 5, "#b35a1f", null); text("W-A", 126, 90, 9.5, "700", "#fff", "center", true);
        rrect(184, 78, 40, 24, 5, "#fff", "#12151b", 1.6); text("S1", 204, 90, 10, "700", "#111", "center", true);
        drawRoo(lerp(88, 204, (sec * 0.45) % 1), 150, 0.72, 0);
        text("1 grid square = 10 cm", 167, 260, 11, "700", "#12151b", "center", true);

        rrect(334, 30, 278, 252, 12, card, yellow, 1.8);
        text("Setup / 2. Track Digital Twin", 473, 52, 13, "700", ink, "center");
        rrect(354, 72, 238, 156, 9, "#f4f6f9", line, 1.2);
        wire([[380, 150], [562, 150]], "#12151b", 5);
        wire([[432, 150], [432, 100]], "#12151b", 5);
        wire([[510, 150], [510, 100]], "#12151b", 5);
        wire([[510, 150], [510, 200]], "#12151b", 5);
        wire([[380, 150], [510, 150], [510, 100]], yellow, 8);
        drawRoo(lerp(394, 510, (sec * 0.45) % 1), 150, 0.72, 0);
        badge("90° JUNCTIONS & SPURS VERIFIED", 473, 254, green, "#fff", 236, 22);
        streamPackets(306, 150, 334, 150, 1, 0.9, yellow, "1:1");
      } else if (scene === 2) {
        const grams = Math.round(lerp(720, 220, ease(p)));
        const units = Math.max(1, Math.round(grams / 120));
        const low = units <= 2;

        rrect(26, 42, 178, 232, 12, card, line, 1.6);
        text("01 · Station S1 Bin", 115, 66, 13, "700", ink, "center");
        rrect(60, 88, 110, 56, 6, panel, low ? red : blue, 1.8);
        for (let i = 0; i < units; i++) {
          rrect(68 + (i % 3) * 32, 120 - Math.floor(i / 3) * 22, 26, 18, 3, yellow, "#111", 1);
        }
        rrect(52, 154, 126, 16, 3, "#94a3b8", "#475569", 1.4);
        text("Strain-Gauge Load Cell", 115, 186, 10.5, "700", muted, "center");
        text(`${grams} g  (${units} pcs)`, 115, 212, 12.5, "700", low ? red : green, "center", true);
        badge("AUTO-TARED", 115, 246, panel, ink, 126, 20);

        rrect(236, 80, 138, 156, 12, "#14532d", green, 1.8);
        text("02 · HX711 ADC", 305, 106, 12.5, "700", "#fff", "center");
        text("24-bit Wheatstone", 305, 126, 10.5, "600", "#bbf7d0", "center");
        text("E+ E- A+ A-", 305, 158, 11, "700", yellow, "center", true);
        text("DOUT / SCK", 305, 182, 11, "700", "#fff", "center", true);
        badge("FILTERED", 305, 212, "#166534", "#fff", 100, 20);

        rrect(408, 42, 206, 232, 12, "#10131a", yellow, 1.8);
        text("03 · BW20-12F Wi-Fi", 511, 68, 13, "700", "#fff", "center");
        text("ID: S1  ·  ACL Key", 511, 92, 11, "600", yellow, "center", true);
        rrect(424, 112, 174, 100, 8, "#181e2b", line, 1);
        text("factory/station/S1/stock", 434, 140, 10.5, "700", cyan, "left", true);
        text(`{"A": ${units}}`, 434, 172, 14, "700", low ? red : green, "left", true);
        badge(low ? "LOW STOCK TRIGGERED" : "LIVE STREAM :1883", 511, 242, low ? red : green, "#fff", 172, 22);

        wire([[204, 162], [236, 162]], red, 2.4);
        wire([[374, 162], [408, 162]], yellow, 2.4);
        streamPackets(204, 162, 236, 162, 1, 1.4, red);
        streamPackets(374, 162, 408, 162, 1, 1.4, yellow);
      } else if (scene === 3) {
        rrect(26, 26, 588, 262, 12, card, line, 1.6);
        text("Real Roo AGV Hardware & Firmware (Ai-Thinker BW20-12F)", 320, 48, 13.5, "700", ink, "center");

        const bob = Math.sin(sec * 5) * 2.5;
        rrect(226, 90 + bob, 188, 132, 16, "#23272f", yellow, 2.2);
        rrect(244, 76 + bob, 52, 14, 3, "#111", null); rrect(344, 76 + bob, 52, 14, 3, "#111", null);
        rrect(244, 222 + bob, 52, 14, 3, "#111", null); rrect(344, 222 + bob, 52, 14, 3, "#111", null);
        rrect(264, 118 + bob, 104, 76, 8, "#10131a", cyan, 1.6);
        text("BW20-12F", 316, 144 + bob, 12.5, "700", "#fff", "center", true);
        text("USER: AGV-1", 316, 164 + bob, 10.5, "600", yellow, "center", true);
        text("LWT: OFFLINE", 316, 180 + bob, 9.5, "600", green, "center", true);

        rrect(404, 130 + bob, 18, 52, 4, cyan, "#111", 1.4);
        for (let w = 1; w <= 3; w++) {
          const rad = w * 13 + ((sec * 28) % 14);
          ctx.beginPath(); ctx.arc(422, 156 + bob, rad, -0.45, 0.45);
          ctx.strokeStyle = cyan; ctx.lineWidth = 2; ctx.stroke();
        }
        const forkShift = Math.sin(sec * 3.2) * 7;
        rrect(196, 128 + bob + forkShift, 30, 56, 5, yellow, "#111", 1.4);

        rrect(42, 78, 140, 68, 8, panel, yellow, 1.4);
        text("PWM Servo Fork", 112, 98, 12, "700", ink, "center");
        text("LIFT / LOWER", 112, 116, 10.5, "700", yellow, "center", true);
        text("Picks rack boxes", 112, 132, 10.5, "600", muted, "center");

        rrect(42, 166, 140, 74, 8, panel, line, 1.4);
        text("H-Bridge + ADC", 112, 186, 12, "700", ink, "center");
        text("Dual DC Motors", 112, 204, 10.5, "600", muted, "center");
        text("Live Battery %", 112, 222, 10.5, "700", green, "center", true);

        rrect(458, 78, 140, 68, 8, panel, cyan, 1.4);
        text("HC-SR04 Sonar", 528, 98, 12, "700", ink, "center");
        text("Brakes >= 5 cm", 528, 116, 10.5, "700", red, "center", true);
        text("Obstacle guard", 528, 132, 10.5, "600", muted, "center");

        rrect(458, 166, 140, 74, 8, panel, green, 1.4);
        text("5x IR Sensor Bar", 528, 186, 12, "700", ink, "center");
        text("PID Tape Follow", 528, 204, 10.5, "600", muted, "center");
        text("+ Junction Count", 528, 222, 10.5, "700", green, "center", true);

        badge("SUB: factory/agv/AGV-1/cmd   ·   PUB: pos, status, battery", 320, 266, "#10131a", yellow, 444, 22);
      } else if (scene === 4) {
        text("Closed-Loop Edge AI Pipeline (~20 ms Decision Time)", 320, 40, 14, "700", ink, "center");
        const stages = [
          { x: 30, title: "FORECASTER", sub: "Usage slope", detail: "-1.8 u/min", col: blue },
          { x: 184, title: "SAFETY", sub: "Bat & Rack", detail: "88% · PASS", col: green },
          { x: 338, title: "ML RANKER", sub: "Pairwise", detail: "S3 #1 (94%)", col: yellow },
          { x: 492, title: "DIJKSTRA", sub: "Tape graph", detail: "7 TURNS", col: cyan },
        ];
        stages.forEach((s, i) => {
          const active = p >= i * 0.2;
          rrect(s.x, 72, 118, 112, 10, card, active ? s.col : line, 1.8);
          badge(s.title, s.x + 59, 94, active ? s.col : panel, s.col === yellow && active ? "#111" : (active ? "#fff" : ink), 100, 20, 10);
          text(s.sub, s.x + 59, 126, 11.5, "600", muted, "center");
          text(s.detail, s.x + 59, 156, 12, "700", active ? ink : muted, "center", true);
          if (i < 3) wire([[s.x + 118, 128], [stages[i + 1].x, 128]], active ? s.col : line, 2.4);
        });
        streamPackets(88, 128, 550, 128, 2, 0.55, yellow);

        rrect(46, 206, 548, 78, 10, "#10131a", yellow, 1.6);
        text("DISPATCH PAYLOAD  ->  factory/agv/AGV-1/cmd", 66, 230, 11, "600", "#94a3b8", "left", true);
        text('["STRAIGHT", "RIGHT", "STOP", "LIFT", "LEFT", "STOP", "LOWER"]', 66, 258, 12, "700", yellow, "left", true);
      } else if (scene === 5) {
        rrect(26, 28, 284, 256, 12, card, red, 1.6);
        text("A · Sonar Obstacle Reroute", 168, 52, 13, "700", ink, "center");
        rrect(44, 72, 248, 134, 8, "#eef1f5", line, 1);
        wire([[66, 152], [272, 152]], "#14171d", 5);
        wire([[114, 152], [114, 98], [224, 98], [224, 152]], "#14171d", 5);
        wire([[140, 152], [198, 152]], red, 7, [6, 5]);
        if (p > 0.3) wire([[66, 152], [114, 152], [114, 98], [224, 98], [224, 152], [272, 152]], yellow, 7);
        const rx = p < 0.3 ? lerp(74, 108, p / 0.3) : lerp(114, 224, clamp01((p - 0.3) / 0.6));
        const ry = p < 0.3 ? 152 : 98;
        drawRoo(rx, ry, 0.76, 0);
        text("Brakes >=5 cm · Waits 10 s", 168, 228, 11.5, "700", red, "center", true);
        text("Blocks edge & dispatches detour", 168, 250, 11.5, "700", green, "center");

        rrect(330, 28, 284, 256, 12, card, yellow, 1.6);
        text("B · <20% Battery Safety Rule", 472, 52, 13, "700", ink, "center");
        rrect(348, 72, 248, 134, 8, "#eef1f5", line, 1);
        wire([[382, 142], [562, 142]], "#14171d", 5);
        wire([[550, 142], [396, 142]], yellow, 8);
        rrect(364, 122, 52, 40, 6, "#12151b", yellow, 2);
        text("HOME", 390, 142, 10.5, "700", yellow, "center", true);
        drawRoo(lerp(544, 428, ease(clamp01(p / 0.65))), 142, 0.8, Math.PI);
        const batPct = p < 0.62 ? 17 : Math.round(lerp(17, 74, (p - 0.62) / 0.38));
        badge(`BATTERY ${batPct}% ${p >= 0.62 ? "CHARGING" : "LOW"}`, 472, 230, batPct < 20 ? red : green, "#fff", 204, 22);
        text("Overrides queue until recharged", 472, 256, 11.5, "600", muted, "center");
      } else {
        rrect(40, 56, 252, 200, 12, card, line, 1.6);
        text("Factory Wi-Fi Floor Link", 166, 86, 14, "700", ink, "center");
        text("http://<laptop-IP>:8050", 166, 112, 12, "700", yellow, "center", true);
        wire([[78, 196], [254, 196]], yellow, 5);
        drawRoo(lerp(92, 240, (sec * 0.45) % 1), 170, 1.0, 0);
        badge("STANDALONE FULL-SCREEN PWA", 166, 230, panel, ink, 218, 22);

        rrect(386, 16, 182, 282, 22, "#101216", yellow, 2.2);
        rrect(398, 34, 158, 246, 14, card, null);
        text("Carkaroo", 438, 50, 11.5, "700", ink, "center");
        badge("LIVE", 524, 50, green, "#fff", 46, 18, 9.5);
        rrect(408, 66, 138, 48, 8, panel, line, 1);
        text("Delivering B -> S3", 418, 82, 10.5, "700", ink);
        text("ETA 18s · #1 Urgent", 418, 99, 9.5, "600", muted, "left", true);

        rrect(408, 120, 138, 114, 8, "#eef1f5", line, 1);
        wire([[422, 178], [532, 178]], yellow, 5);
        drawRoo(lerp(434, 518, (sec * 0.45) % 1), 178, 0.66, 0);

        rrect(408, 242, 138, 26, 6, panel, yellow, 1.2);
        text("Live  ·  Stock  ·  Setup", 477, 255, 10, "700", ink, "center");

        wire([[292, 156], [386, 156]], line, 2.2, [6, 6]);
        streamPackets(292, 156, 386, 156, 2, 0.85, green, "500ms");
      }
    }
    ctx.restore();

    // Continuous bottom scene progress bar inside video frame
    ctx.fillStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
    ctx.fillRect(0, H - 4, W, 4);
    ctx.fillStyle = yellow;
    ctx.fillRect(0, H - 4, W * (sec / dur), 4);
  }

  function fmtT(s) {
    const ss = Math.max(0, Math.floor(s));
    return `0:${String(ss).padStart(2, "0")}`;
  }

  function buildPlayer(host, initialMode = "sim") {
    let mode = MODES[initialMode] ? initialMode : "sim";
    let playing = true;
    let time = 0;
    let last = null; // initialized on first rAF tick so dt is NEVER negative!
    let raf = 0;
    let lastSceneIdx = -1;

    const totalDur = () => MODES[mode].scenes.length * MODES[mode].sceneLen;

    host.innerHTML = `
      <div class="cv-wrap">
        <div class="cv-top">
          <div class="seg cv-mode" role="tablist" aria-label="Video guide mode">
            <button type="button" role="tab" data-cv-mode="sim" aria-selected="${mode === "sim"}">Simulation</button>
            <button type="button" role="tab" data-cv-mode="real" aria-selected="${mode === "real"}">Real Hardware</button>
          </div>
          <div class="cv-chapters" data-cv-chaps aria-label="Jump to scene"></div>
          <span class="cv-time" data-cv-time></span>
        </div>
        <div class="cv-stage">
          <canvas class="cv-canvas" width="640" height="320"></canvas>
        </div>
        <div class="cv-caption">
          <b data-cv-title></b>
          <span data-cv-sub></span>
        </div>
        <div class="cv-controls">
          <button type="button" class="go small" data-cv-play>Pause</button>
          <input type="range" class="cv-scrub" min="0" max="${totalDur()}" step="0.02" value="0" aria-label="Video timeline">
          <button type="button" class="ghost small" data-cv-replay>Replay</button>
        </div>
      </div>`;

    const canvas = host.querySelector(".cv-canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = 640 * dpr;
    canvas.height = 320 * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const playBtn = host.querySelector("[data-cv-play]");
    const scrub = host.querySelector(".cv-scrub");
    const chapsEl = host.querySelector("[data-cv-chaps]");
    const timeEl = host.querySelector("[data-cv-time]");
    const titleEl = host.querySelector("[data-cv-title]");
    const subEl = host.querySelector("[data-cv-sub]");

    function renderChapterButtons() {
      const m = MODES[mode];
      scrub.max = String(totalDur());
      chapsEl.innerHTML = m.scenes.map((_, i) =>
        `<button type="button" data-cv-chap="${i}">0${i + 1}</button>`
      ).join("");
    }

    function updateCaption() {
      const m = MODES[mode];
      const dur = totalDur();
      const safeTime = clamp(time, 0, dur - 0.001);
      const idx = clamp(Math.floor(safeTime / m.sceneLen), 0, m.scenes.length - 1);
      if (idx !== lastSceneIdx) {
        lastSceneIdx = idx;
        const sc = m.scenes[idx];
        titleEl.textContent = sc.title;
        subEl.textContent = sc.sub;
        chapsEl.querySelectorAll("button").forEach((b, k) => b.classList.toggle("active", k === idx));
      }
      timeEl.textContent = `${fmtT(safeTime)} / ${fmtT(dur)}`;
      scrub.value = safeTime.toFixed(2);
    }

    function tick(now) {
      if (last === null) last = now;
      const dt = clamp((now - last) / 1000, 0, 0.06);
      last = now;
      const dur = totalDur();
      if (playing) {
        time += dt;
        if (time >= dur) time = time % dur;
      }
      try {
        drawFrame(ctx, mode, time);
        updateCaption();
      } catch (e) {}
      raf = requestAnimationFrame(tick);
    }

    host.querySelectorAll("[data-cv-mode]").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.cvMode;
      time = 0; last = null; lastSceneIdx = -1; playing = true;
      playBtn.textContent = "Pause";
      host.querySelectorAll("[data-cv-mode]").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.cvMode === mode)));
      renderChapterButtons();
      drawFrame(ctx, mode, 0);
      updateCaption();
    }));

    chapsEl.addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-cv-chap]");
      if (!b) return;
      time = Number(b.dataset.cvChap) * MODES[mode].sceneLen + 0.01;
      last = null; lastSceneIdx = -1;
      drawFrame(ctx, mode, time);
      updateCaption();
    });

    playBtn.addEventListener("click", () => {
      playing = !playing;
      last = null;
      playBtn.textContent = playing ? "Pause" : "Play";
    });
    host.querySelector("[data-cv-replay]").addEventListener("click", () => {
      time = 0; last = null; lastSceneIdx = -1; playing = true;
      playBtn.textContent = "Pause";
    });
    scrub.addEventListener("input", () => {
      time = Number(scrub.value); last = null; lastSceneIdx = -1;
      drawFrame(ctx, mode, time);
      updateCaption();
    });

    renderChapterButtons();
    drawFrame(ctx, mode, 0);
    updateCaption();
    raf = requestAnimationFrame(tick);
    return { destroy() { cancelAnimationFrame(raf); } };
  }

  let modal = null, player = null;
  function close() {
    if (player) { player.destroy(); player = null; }
    if (modal) { modal.remove(); modal = null; }
  }
  function open(mode = "sim") {
    close();
    modal = document.createElement("div");
    modal.className = "cv-modal";
    modal.innerHTML = `
      <div class="cv-dialog" role="dialog" aria-label="Carkaroo video guide">
        <div class="cv-head">
          <h3>Carkaroo System Walkthrough</h3>
          <button type="button" class="ghost small" data-cv-close>Close</button>
        </div>
        <div class="cv-body"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector("[data-cv-close]").addEventListener("click", close);
    modal.addEventListener("click", (ev) => { if (ev.target === modal) close(); });
    player = buildPlayer(modal.querySelector(".cv-body"), mode);
  }
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && modal) close(); });

  root.ConnectVideo = { open, close, mount: buildPlayer };
})(typeof window !== "undefined" ? window : globalThis);
