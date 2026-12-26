/* ==========================================================================
   CARKAROO — LIVING ROO ENGINE (Website Logo + Physically Grounded 3D Roo)
   - Roo.logo(el)    -> Official main-website Carkaroo logo (mouse-tracking eyes, blink, wink)
   - Roo.actor3D(el) -> Living 3D Roo character with:
       * Exact-socket live SVG eyes, eyelids & mood reactions (design/roo.js)
       * True 3D perspective-foreshortened spinning wheels (5-spoke alloy rims + tire tread)
         driven 1-to-1 by road displacement, drag dx, revving, and drive velocity
       * Dynamic floor headlight beam + environment-matched underglow + tire contact shadows
       * Ground-level tire smoke / braking dust puffs
       * Full boop / giggle / dizzy / rev / dash / tickle / drag physics
   ========================================================================== */

(function (root) {
  "use strict";

  let uid = 0;
  const faces = [];
  let pointer = null;
  let lastInput = Date.now();

  const LOOKS = {
    happy:    { blink: true },
    proud:    { blink: false },
    driving:  { blink: true },
    worried:  { blink: true },
    sad:      { blink: true },
    shocked:  { blink: false },
    sleepy:   { blink: false },
    charging: { blink: false },
    asleep:   { blink: false },
    thinking: { blink: true },
    curious:  { blink: true },
  };

  const LINES = {
    boop:   ["Beep beep!", "Ready for Lap 1!", "Boop!", "That's me, Roo!", "All systems go!"],
    tickle: ["Hehe, that tickles!", "Stop it! Hehe."],
    dizzy:  ["Whoa... too many boops!", "The track is spinning..."],
    rev:    ["Vroom... vroom...", "Revving up..."],
    dash:   ["Zoom!", "Fastest AGV on the line!"],
    ride:   ["Wheee!", "Rolling along!"],
    back:   ["Backing up!", "Beep... beep..."],
    drop:   ["Again!", "Smooth landing!"],
    serious: {
      sad:     "Station 1 is empty. I'll hurry next time.",
      shocked: "Obstacle ahead! Rerouting.",
      asleep:  "Offline. Wake me up!",
    },
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---------- Website Logo Eye SVG ----------
  function logoEye(cx, cy, r, white, side) {
    const id = `roo-logo-eye-${++uid}`;
    const pr = r * 0.42;
    return `
      <g class="eye eye-${side}" style="--u:${(r / 10).toFixed(3)}">
        <clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${white}"/></clipPath>
        <circle class="eye-ring" cx="${cx}" cy="${cy}" r="${r}"/>
        <circle class="eye-white" cx="${cx}" cy="${cy}" r="${white}"/>
        <g clip-path="url(#${id})">
          <g class="pupil">
            <circle cx="${cx + r * 0.14}" cy="${cy + r * 0.04}" r="${pr}"/>
            <circle class="shine" cx="${cx + r * 0.28}" cy="${cy - r * 0.16}" r="${pr * 0.34}"/>
          </g>
          <g class="lid-w">
            <rect class="lid" x="${cx - white * 1.35}" y="${cy - white * 1.08}" width="${white * 2.7}" height="${white * 2.2}"/>
          </g>
        </g>
        <path class="mark happy" d="M ${cx - white * 0.62} ${cy + white * 0.22} Q ${cx} ${cy - white * 0.78} ${cx + white * 0.62} ${cy + white * 0.22}"/>
        <path class="mark shut" d="M ${cx - white * 0.6} ${cy + white * 0.1} Q ${cx} ${cy + white * 0.42} ${cx + white * 0.6} ${cy + white * 0.1}"/>
      </g>`;
  }

  // ---------- 3D Roo Exact-Socket Eye SVG (viewBox 0 0 887 644) ----------
  function eye3D(cx, cy, rx, ry, side) {
    const id = `roo-3d-eye-${++uid}`;
    const prx = rx * 0.46;
    const pry = ry * 0.45;
    return `
      <g class="eye eye-${side}" style="--u:${(rx / 10).toFixed(3)}">
        <clipPath id="${id}"><ellipse cx="${cx}" cy="${cy}" rx="${rx - 1.5}" ry="${ry - 1.5}"/></clipPath>
        <g clip-path="url(#${id})">
          <g class="pupil">
            <ellipse cx="${cx + rx * 0.12}" cy="${cy + ry * 0.04}" rx="${prx}" ry="${pry}" fill="#121418"/>
            <ellipse cx="${cx + rx * 0.26}" cy="${cy - ry * 0.18}" rx="${prx * 0.32}" ry="${pry * 0.32}" fill="#ffffff"/>
            <circle cx="${cx - rx * 0.06}" cy="${cy + ry * 0.22}" r="${prx * 0.14}" fill="rgba(255,255,255,0.45)"/>
          </g>
          <g class="lid-w">
            <rect class="lid lid-3d" x="${cx - rx * 1.4}" y="${cy - ry * 1.15}" width="${rx * 2.8}" height="${ry * 2.3}"/>
          </g>
        </g>
        <path class="mark happy mark-3d" d="M ${cx - rx * 0.58} ${cy + ry * 0.16} Q ${cx} ${cy - ry * 0.62} ${cx + rx * 0.58} ${cy + ry * 0.16}"/>
        <path class="mark shut mark-3d" d="M ${cx - rx * 0.55} ${cy + ry * 0.06} Q ${cx} ${cy + ry * 0.36} ${cx + rx * 0.55} ${cy + ry * 0.06}"/>
      </g>`;
  }

  // ---------- True 3D Perspective-Foreshortened Spinning Wheel Overlay ----------
  // Wrapping a circular rotor inside translate(cx,cy) rotate(tilt) scale(aspect,1)
  // makes every spoke, lug bolt, and tread rib orbit along the exact 3D wheel ellipse!
  function wheel3D(cx, cy, hubR, tireR, aspect, tiltDeg) {
    const spokes = [];
    for (let i = 0; i < 5; i++) {
      const a = (i * 72) * Math.PI / 180;
      const x1 = (Math.cos(a) * hubR * 0.34).toFixed(1);
      const y1 = (Math.sin(a) * hubR * 0.34).toFixed(1);
      const x2 = (Math.cos(a) * hubR * 0.86).toFixed(1);
      const y2 = (Math.sin(a) * hubR * 0.86).toFixed(1);
      const bx = (Math.cos(a + 0.62) * hubR * 0.56).toFixed(1);
      const by = (Math.sin(a + 0.62) * hubR * 0.56).toFixed(1);
      // Machined dark spoke slot + lug bolt on yellow alloy hub
      spokes.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(18,20,24,0.58)" stroke-width="${(hubR * 0.15).toFixed(1)}" stroke-linecap="round"/>`);
      spokes.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,244,180,0.34)" stroke-width="${(hubR * 0.045).toFixed(1)}" stroke-linecap="round"/>`);
      spokes.push(`<circle cx="${bx}" cy="${by}" r="${(hubR * 0.075).toFixed(1)}" fill="rgba(18,20,24,0.72)"/>`);
    }
    // Outer rubber sidewall subtle rolling lugs
    const treads = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * 45) * Math.PI / 180;
      const tx1 = (Math.cos(a) * tireR * 0.78).toFixed(1);
      const ty1 = (Math.sin(a) * tireR * 0.78).toFixed(1);
      const tx2 = (Math.cos(a) * tireR * 0.94).toFixed(1);
      const ty2 = (Math.sin(a) * tireR * 0.94).toFixed(1);
      treads.push(`<line x1="${tx1}" y1="${ty1}" x2="${tx2}" y2="${ty2}" stroke="rgba(255,255,255,0.13)" stroke-width="${(tireR * 0.055).toFixed(1)}" stroke-linecap="round"/>`);
    }
    return `
      <g transform="translate(${cx}, ${cy}) rotate(${tiltDeg}) scale(${aspect}, 1)">
        <g class="wheel-rotor">
          ${treads.join("")}
          ${spokes.join("")}
          <circle cx="0" cy="0" r="${(hubR * 0.24).toFixed(1)}" fill="none" stroke="rgba(18,20,24,0.45)" stroke-width="3"/>
        </g>
      </g>`;
  }

  function replay(node, cls) {
    node.classList.remove(cls);
    void node.getBoundingClientRect();
    node.classList.add(cls);
  }

  function createFace(el, trackTarget, animNode, opts = {}) {
    const say = el.querySelector(".roo3d-say");
    const f = {
      el,
      trackTarget,
      animNode,
      mood: null,
      line: "",
      act: null,
      timer: null,
      wheelAngle: 0,
      set(mood, line) {
        if (mood !== f.mood) {
          f.mood = mood;
          el.dataset.mood = mood;
          replay(animNode, "enter");
        }
        if (line !== undefined) f.line = line;
        if (say && !f.act) {
          say.textContent = f.line || "";
          say.classList.toggle("visible", Boolean(f.line));
        }
        return f;
      },
      play(act, ms = 1400, line) {
        clearTimeout(f.timer);
        f.act = act;
        el.dataset.act = act;
        replay(animNode, "acting");
        if (say && line !== undefined) {
          say.textContent = line;
          say.classList.toggle("visible", Boolean(line));
        }
        if (ms !== Infinity) f.timer = setTimeout(f.stop, ms);
        return f;
      },
      stop() {
        clearTimeout(f.timer);
        f.act = null;
        delete el.dataset.act;
        if (say) {
          say.textContent = f.line || "";
          say.classList.toggle("visible", Boolean(f.line));
        }
      },
      boop() {
        lastInput = Date.now();
        if (f.serious()) { f.play("blinkonce", 650, LINES.serious[f.mood]); return; }
        f.play("boop", 1250, pick(LINES.boop));
      },
      setWheelAngle(deg) {
        f.wheelAngle = deg;
        el.style.setProperty("--wheel-deg", `${deg.toFixed(1)}deg`);
      },
      puff(count = 1, kind = "dust") {
        const host = el.querySelector(".roo-puffs");
        if (!host) return;
        for (let i = 0; i < count; i++) {
          const dot = document.createElement("span");
          dot.className = `roo-puff ${kind}`;
          const offsetX = (i * 14) + Math.random() * 14;
          const size = 12 + Math.random() * 14;
          dot.style.left = `${8 + offsetX}%`;
          dot.style.width = `${size}px`;
          dot.style.height = `${size}px`;
          host.appendChild(dot);
          setTimeout(() => dot.remove(), 680);
        }
      },
      serious: () => ["asleep", "shocked", "sad"].includes(f.mood),
    };
    f.set(opts.mood || "happy", opts.say || "");
    faces.push(f);
    return f;
  }

  // ---------- Official Main-Website Carkaroo Logo ----------
  function logo(el, opts = {}) {
    el.classList.add("roo-logo");
    el.innerHTML = `<span class="word">Carkar</span><svg class="roo-face eyes" viewBox="0 0 62 46" aria-hidden="true">
      <path class="antenna" d="M 6 15 Q 31 -4 56 15"/>
      ${logoEye(15, 32, 13, 9, "l")}${logoEye(46, 32, 13, 9, "r")}
    </svg>`;
    el.setAttribute("aria-label", "Carkaroo");
    const svg = el.querySelector("svg");
    const f = createFace(el, svg, svg, opts);
    el.addEventListener("pointerenter", () => { if (!f.serious() && !f.act) f.play("wide", 850); });
    el.addEventListener("click", () => { if (!f.serious()) f.play("wink", 680); });
    return f;
  }

  // ---------- Physically Grounded Living 3D Roo Character ----------
  function actor3D(el, opts = {}) {
    el.classList.add("roo3d-actor");
    el.innerHTML = `
      <div class="roo3d-say" aria-live="polite"></div>
      <div class="roo3d-body" tabindex="0" role="button" aria-label="Roo, the Carkaroo AGV. Click, hold, rub or drag me.">
        <!-- Environmental Floor Headlight Bloom, Wet-Asphalt Reflection & Tire AO Shadows -->
        <div class="roo-headlight" aria-hidden="true"></div>
        <div class="roo-underglow" aria-hidden="true"></div>
        <div class="roo-floor-reflection" aria-hidden="true">
          <img src="assets/roo-3q-shell.png" alt="" draggable="false" />
        </div>
        <div class="roo-puffs" aria-hidden="true"></div>

        <div class="roo3d-visual">
          <img class="roo3d-shell" src="assets/roo-3q-shell.png" alt="Roo, the Carkaroo AGV" draggable="false" />
          <svg class="roo-face roo3d-fx" viewBox="0 0 887 644" aria-hidden="true">
            <!-- True 3D perspective-foreshortened spinning wheels! -->
            ${wheel3D(71.0, 448.0, 58, 108, 0.587, -5)}
            ${wheel3D(371.0, 505.5, 68, 128, 0.662, -6)}
            ${wheel3D(758.0, 448.0, 40, 114, 0.72, 4)}

            <!-- Exact-aligned live eyes inside 3D visor sockets -->
            ${eye3D(670.5, 190.5, 44.5, 57.5, "l")}
            ${eye3D(779.0, 185.0, 41.0, 56.0, "r")}

            <!-- Speed streaks behind Roo -->
            <g class="fx-speed">
              <path d="M -70 250 H 30 M -95 305 H 18 M -60 360 H 34" stroke="#f6c21c" stroke-width="11" stroke-linecap="round" />
            </g>

            <!-- Sad glistening tear drop -->
            <path class="fx-tear" d="M 664 252 q -14 26 0 38 q 14 -12 0 -38 z" />

            <!-- Worried sweat drop -->
            <path class="fx-drop" d="M 852 92 q -18 32 0 46 q 18 -14 0 -46 z" />

            <!-- Shocked exclamation -->
            <text class="fx-bang" x="855" y="102">!</text>

            <!-- Thinking dots -->
            <g class="fx-dots">
              <circle cx="812" cy="74" r="11" />
              <circle cx="844" cy="52" r="14" />
              <circle cx="880" cy="28" r="18" />
            </g>

            <!-- Proud confetti burst -->
            <g class="fx-confetti">
              <rect x="440" y="18" width="20" height="20" rx="3" />
              <rect x="520" y="-12" width="18" height="18" rx="3" />
              <rect x="615" y="-22" width="22" height="22" rx="3" />
              <rect x="705" y="4" width="18" height="18" rx="3" />
              <rect x="360" y="46" width="16" height="16" rx="3" />
              <rect x="780" y="-16" width="20" height="20" rx="3" />
            </g>

            <!-- Giggle / dizzy / tickle stars -->
            <g class="fx-stars">
              <path d="M 555 24 l 10 22 24 4 -18 16 5 24 -21 -12 -21 12 5 -24 -18 -16 24 -4 z" />
              <path d="M 840 42 l 8 18 19 3 -14 13 4 19 -17 -9 -17 9 4 -19 -14 -13 19 -3 z" />
            </g>

            <!-- Love hearts -->
            <g class="fx-hearts">
              <path d="M 835 58 c -18 -26 -48 -6 -28 18 l 28 28 l 28 -28 c 20 -24 -10 -44 -28 -18 z" />
            </g>

            <!-- Sleepy / nap Zzz -->
            <g class="fx-zzz">
              <text x="820" y="92">z</text>
              <text x="852" y="56">z</text>
              <text x="888" y="16">Z</text>
            </g>
          </svg>
        </div>

        <!-- Multi-Tire Ambient Occlusion Contact Shadows (Rear-Left, Front-Left, Front-Right) -->
        <div class="roo-ao-shadows" aria-hidden="true">
          <span class="ao-tire ao-rl"></span>
          <span class="ao-tire ao-fl"></span>
          <span class="ao-tire ao-fr"></span>
          <span class="ao-chassis"></span>
        </div>
      </div>`;

    const body = el.querySelector(".roo3d-body");
    const visual = el.querySelector(".roo3d-visual");
    const fxSvg = el.querySelector(".roo3d-fx");
    const f = createFace(el, fxSvg, visual, opts);

    // Interactive gestures with REAL proportional wheel rolling + rev burnout smoke!
    if (opts.interactive !== false) {
      let down = null, taps = [], rub = 0, rubSince = 0, revInterval = null, startWheel = 0;
      body.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        lastInput = Date.now();
        startWheel = f.wheelAngle;
        down = { x: ev.clientX, y: ev.clientY, moved: false, held: false };
        body.setPointerCapture(ev.pointerId);
        down.hold = setTimeout(() => {
          if (!down || down.moved) return;
          down.held = true;
          if (!f.serious()) {
            f.play("rev", Infinity, pick(LINES.rev));
            revInterval = setInterval(() => {
              f.setWheelAngle(f.wheelAngle + 42);
              f.puff(1, "smoke");
            }, 60);
          }
        }, 420);
      });
      body.addEventListener("pointermove", (ev) => {
        if (!down) {
          if (f.serious() || ev.pointerType !== "mouse") return;
          const now = Date.now();
          if (now - rubSince > 1200) { rub = 0; rubSince = now; }
          rub += Math.abs(ev.movementX) + Math.abs(ev.movementY);
          if (rub > 900 && f.act !== "tickle") { f.play("tickle", 1600, pick(LINES.tickle)); rub = 0; }
          return;
        }
        const dx = ev.clientX - down.x;
        if (!down.moved && Math.abs(dx) + Math.abs(ev.clientY - down.y) > 8) {
          down.moved = true;
          clearTimeout(down.hold);
          clearInterval(revInterval);
          body.classList.add("dragging");
        }
        if (down.moved) {
          const clamped = Math.max(-135, Math.min(145, dx));
          body.style.setProperty("--dx", `${clamped}px`);
          // Wheels physically roll forward/backward 1-to-1 with drag distance!
          f.setWheelAngle(startWheel + clamped * 2.1);
          const act = dx < 0 ? "back" : "ride";
          if (f.act !== act && !f.serious()) f.play(act, Infinity, pick(LINES[act]));
        }
      });
      const up = (ev) => {
        if (!down) return;
        ev?.stopPropagation?.();
        clearTimeout(down.hold);
        clearInterval(revInterval);
        const d = down;
        down = null;
        body.classList.remove("dragging");
        if (d.moved) {
          body.style.setProperty("--dx", "0px");
          // Smoothly unwind wheels as Roo rolls back to park
          f.setWheelAngle(startWheel);
          f.puff(2, "dust");
          if (!f.serious()) f.play("drop", 1200, pick(LINES.drop));
          else f.stop();
        } else if (d.held) {
          f.puff(4, "smoke");
          f.play("dash", 1050, pick(LINES.dash));
        } else {
          if (f.serious()) { f.play("blinkonce", 650, LINES.serious[f.mood]); return; }
          const now = Date.now();
          taps = taps.filter((t) => now - t < 2400);
          taps.push(now);
          if (taps.length >= 5) { taps = []; f.play("dizzy", 2100, pick(LINES.dizzy)); }
          else if (taps.length >= 3) { f.play("giggle", 1300, pick(LINES.tickle)); }
          else { f.play("boop", 1250, pick(LINES.boop)); }
        }
      };
      body.addEventListener("pointerup", up);
      body.addEventListener("pointercancel", up);
      body.addEventListener("click", (ev) => ev.stopPropagation());
    }

    return f;
  }

  // ---------- Global Life Loop: Zero-Reflow Cached Mouse Tracking + Blinking ----------
  let lookRaf = 0;
  function refreshRects() {
    for (const f of faces) {
      f._rect = f.trackTarget.getBoundingClientRect();
      f._is3D = f.el.classList.contains("roo3d-actor");
    }
  }
  function lookAll() {
    lookRaf = 0;
    for (const f of faces) {
      const b = f._rect || (f._rect = f.trackTarget.getBoundingClientRect());
      if (!pointer || !b.width || f.mood === "asleep" || f.act === "nap") {
        f.el.style.removeProperty("--fx");
        f.el.style.removeProperty("--fy");
        f.el.style.removeProperty("--lean");
        continue;
      }
      const is3D = f._is3D;
      const cx = b.left + b.width * (is3D ? 0.80 : 0.65);
      const cy = b.top + b.height * (is3D ? 0.30 : 0.55);
      const dx = pointer.x - cx;
      const dy = pointer.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 260);
      f.el.style.setProperty("--fx", (3.2 * k * dx / d).toFixed(2));
      f.el.style.setProperty("--fy", (2.8 * k * dy / d).toFixed(2));
      if (is3D) {
        const near = Math.max(0, 1 - d / 560);
        f.el.style.setProperty("--lean", `${(near * 3.0 * (dy < 0 ? -1 : 1) * Math.sign(dx)).toFixed(2)}deg`);
      }
    }
  }

  function blinkLoop() {
    for (const f of faces) {
      const cfg = LOOKS[f.mood];
      if (!cfg || !cfg.blink || f.act) continue;
      f.el.classList.add("blink");
      setTimeout(() => f.el.classList.remove("blink"), 145);
    }
    setTimeout(blinkLoop, 2600 + Math.random() * 3400);
  }

  if (typeof document !== "undefined") {
    const onMove = (ev) => {
      lastInput = Date.now();
      if (ev && ev.clientX !== undefined) pointer = { x: ev.clientX, y: ev.clientY };
      if (!lookRaf) lookRaf = requestAnimationFrame(lookAll);
    };
    window.addEventListener("resize", refreshRects, { passive: true });
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerdown", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { pointer = null; if (!lookRaf) lookRaf = requestAnimationFrame(lookAll); });
    setTimeout(() => { refreshRects(); blinkLoop(); }, 1800);
  }

  root.Roo = { logo, actor3D, lookAll };
})(typeof window !== "undefined" ? window : globalThis);
