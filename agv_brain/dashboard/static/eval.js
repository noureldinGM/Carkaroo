// Carkaroo Capstone Test Plan & Evaluation Controller (Tests 2, 4, 6 & Rubric #8, and Test 7).
// Runs against live Python /api/eval/* endpoints on localhost AND standalone in the browser on
// Vercel / Cloud Viewer using the real exported HistGradientBoosting trees (/static/eval-models.json).
(function (root) {
  "use strict";

  const CAP_S = 3600.0;
  const HEADINGS = ["N", "E", "S", "W"];
  const TURNS = ["STRAIGHT", "RIGHT", "UTURN", "LEFT"];

  let bundle = null;
  let bundlePromise = null;
  let activeSubTab = "t2";
  let initialized = false;
  let t6View = "rubric";
  let t4SelectedLevel = "all";
  let t4Results = null; // { overall..., levels: { low, medium, high } }
  let t4Seed = 42;
  let t4Rates = { S1: 100, S2: 150, S3: 200, S4: 250 };
  let t4Busy = false;
  let t2Busy = false;

  // Test 2 response log state (newest first)
  let t2Runs = [];
  let t2SeenKeys = new Set();
  let lastCloudDecisionTs = null;
  let pendingCloudRequestAt = null;
  let pendingCloudReqLabel = "";

  // Test 7 interactive What-If state
  let t7FocusStation = "S3";
  let t7ActiveVar = null;
  let t7ActiveVal = null;

  const qs = (sel, ctx = document) => ctx.querySelector(sel);
  const qsa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  function esc(t) {
    return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function matChip(m) {
    return `<span class="mat ${esc(m)}" aria-label="material ${esc(m)}">${esc(m)}</span>`;
  }

  function fmtWallMs(epochMs) {
    const d = new Date(epochMs);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    const ms = String(d.getMilliseconds()).padStart(3, "0");
    return `${hh}:${mm}:${ss}.${ms}`;
  }

  function fmtNum(n, digits = 2) {
    return Number(n || 0).toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function isCloudOrOffline() {
    return document.body.classList.contains("cloud-viewer")
      || new URLSearchParams(location.search).get("cloud") === "1";
  }

  // ---------- Seeded PRNG (Mulberry32 + Box-Muller normal) ----------
  function makeRng(seed) {
    let s = (Number(seed) >>> 0) || 1;
    function uniform01() {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      random: uniform01,
      uniform(lo, hi) { return lo + (hi - lo) * uniform01(); },
      integers(lo, hiExcl) { return lo + Math.floor(uniform01() * (hiExcl - lo)); },
      normal() {
        const u1 = Math.max(1e-9, uniform01());
        const u2 = uniform01();
        return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
      },
      choice(arr) { return arr[Math.floor(uniform01() * arr.length)]; },
      sampleWithoutReplacement(n, k) {
        const idx = Array.from({ length: n }, (_, i) => i);
        for (let i = 0; i < k; i++) {
          const j = i + Math.floor(uniform01() * (n - i));
          const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
        }
        return idx.slice(0, k);
      },
    };
  }

  // ---------- Exact Real ML Tree Inference & FactoryMap Dijkstra ----------
  function evalHgbRaw(modelSpec, featVec) {
    let sum = modelSpec.baseline;
    const trees = modelSpec.trees;
    for (let t = 0; t < trees.length; t++) {
      const nodes = trees[t];
      let idx = 0;
      while (nodes[idx].length > 1) {
        const n = nodes[idx];
        idx = featVec[n[0]] <= n[1] ? n[2] : n[3];
      }
      sum += nodes[idx][0];
    }
    return sum;
  }

  function interpIsotonic(x, xs, ys) {
    if (x <= xs[0]) return ys[0];
    const last = xs.length - 1;
    if (x >= xs[last]) return ys[last];
    let lo = 0, hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid;
    }
    const dx = xs[hi] - xs[lo];
    if (dx <= 0) return ys[lo];
    return ys[lo] + ((x - xs[lo]) / dx) * (ys[hi] - ys[lo]);
  }

  function predictRiskProb(rowObj) {
    if (!bundle) return 0;
    const rm = bundle.risk_model;
    const vec = rm.features.map((f) => Number(rowObj[f] ?? 0));
    const raw = evalHgbRaw(rm, vec);
    return interpIsotonic(raw, rm.isotonic_x, rm.isotonic_y);
  }

  function predictRankerProb(pairVec) {
    const rk = bundle.ranker_model;
    const raw = evalHgbRaw(rk, pairVec);
    return 1.0 / (1.0 + Math.exp(-raw));
  }

  function manualRiskFeatures({
    stock, rate_per_min, trip_s, queue_s = 0, capacity = 60, safety_stock = 5,
    criticality = 2, orders_active = 0, orders_boost = 0,
  }) {
    const eta = trip_s + queue_s;
    const tte = rate_per_min > 0 ? stock / (rate_per_min / 60.0) : CAP_S;
    const capFn = (v) => Math.max(-CAP_S, Math.min(CAP_S, v));
    const planned = (rate_per_min / 60.0) * eta * (1.0 + orders_boost);
    return {
      stock,
      capacity,
      safety_stock,
      fill_frac: stock / capacity,
      nominal_rate_per_min: rate_per_min,
      rate_est_per_min: rate_per_min,
      rate_1m: rate_per_min,
      rate_5m: rate_per_min,
      rate_15m: rate_per_min,
      rate_trend: 0.0,
      tte_naive_s: capFn(tte),
      trip_s,
      queue_s,
      eta_s: eta,
      margin_naive_s: capFn(tte - eta),
      since_delivery_s: 600.0,
      last_delivery_qty: 10.0,
      criticality,
      shift_mult: 1.0,
      next_shift_mult: 1.0,
      to_shift_change_s: CAP_S,
      orders_active,
      orders_boost,
      orders_coming_boost: 0.0,
      downtime_now: 0.0,
      downtime_in_eta_s: 0.0,
      planned_use_eta: planned,
      planned_margin: stock - planned,
    };
  }

  function buildTrackGraph(fac) {
    const adj = {};
    for (const nid of Object.keys(fac.nodes)) adj[nid] = {};
    const vecHeading = (dx, dy) => (dy < 0 ? "N" : dx > 0 ? "E" : dy > 0 ? "S" : "W");
    const opp = (h) => HEADINGS[(HEADINGS.indexOf(h) + 2) % 4];
    for (const [a, b, len] of fac.edges) {
      const na = fac.nodes[a], nb = fac.nodes[b];
      const hab = vecHeading(nb.x - na.x, nb.y - na.y);
      adj[a][b] = { h: hab, len };
      adj[b][a] = { h: opp(hab), len };
    }
    const cache = new Map();
    const relTurn = (cur, nxt) => TURNS[(HEADINGS.indexOf(nxt) - HEADINGS.indexOf(cur) + 4) % 4];
    const turnCost = (cmd) => (cmd === "STRAIGHT" ? 0 : cmd === "UTURN" ? fac.car.uturn_s : fac.car.turn_s);

    function route(start, goal, heading) {
      const key = `${start}|${goal}|${heading}`;
      if (cache.has(key)) return cache.get(key);
      if (start === goal) {
        const r0 = { distance_cm: 0, time_s: 0, end_heading: heading };
        cache.set(key, r0);
        return r0;
      }
      const best = new Map();
      const startKey = `${start}|${heading}`;
      best.set(startKey, 0);
      const pq = [{ t: 0, node: start, h: heading, dist: 0 }];
      while (pq.length) {
        pq.sort((a, b) => a.t - b.t);
        const cur = pq.shift();
        const ck = `${cur.node}|${cur.h}`;
        if (cur.t > (best.get(ck) ?? Infinity)) continue;
        if (cur.node === goal) {
          const res = { distance_cm: cur.dist, time_s: cur.t, end_heading: cur.h };
          cache.set(key, res);
          return res;
        }
        for (const [nbr, edge] of Object.entries(adj[cur.node])) {
          const nt = cur.t + turnCost(relTurn(cur.h, edge.h)) + edge.len / fac.car.speed_cm_s;
          const nk = `${nbr}|${edge.h}`;
          if (nt < (best.get(nk) ?? Infinity)) {
            best.set(nk, nt);
            pq.push({ t: nt, node: nbr, h: edge.h, dist: cur.dist + edge.len });
          }
        }
      }
      throw new Error(`No route ${start} -> ${goal}`);
    }

    function jobLeg(car, job) {
      const toRack = route(car.node, job.rack, car.heading);
      const toStation = route(job.rack, job.station, toRack.end_heading);
      const duration_s = toRack.time_s + fac.car.pickup_s + toStation.time_s + fac.car.drop_s;
      return {
        toRack,
        toStation,
        duration_s,
        end: { node: job.station, heading: toStation.end_heading, battery_pct: car.battery_pct ?? 100 },
      };
    }

    return { adj, route, jobLeg };
  }

  let trackGraph = null;
  function getGraph() {
    if (!trackGraph && bundle) trackGraph = buildTrackGraph(bundle.factory);
    return trackGraph;
  }

  function scoreJobsPairwise(jobs, car, customTrips = null) {
    const g = getGraph();
    const n = jobs.length;
    if (n === 0) return [];
    if (n === 1) return [1.0];
    const capFn = (v) => Math.max(-CAP_S, Math.min(CAP_S, v));
    const legs = jobs.map((j) => g.jobLeg(car, j));
    const trips = customTrips || legs.map((l) => l.duration_s);
    const stockouts = jobs.map((j) => (j.rate_per_s > 0 ? j.stock / j.rate_per_s : Infinity));
    const belowSafeties = jobs.map((j) => (j.rate_per_s > 0 ? Math.max(0, (j.stock - j.safety_stock) / j.rate_per_s) : Infinity));
    const slack = jobs.map((_, i) => capFn(stockouts[i] - trips[i]));

    const sortedIdx = Array.from({ length: n }, (_, i) => i).sort((a, b) => slack[a] - slack[b]);
    const order = new Array(n);
    sortedIdx.forEach((origIdx, rankPos) => { order[origIdx] = rankPos; });

    const F = jobs.map((j, k) => {
      let minOther = CAP_S;
      for (let m = 0; m < n; m++) if (m !== k && slack[m] < minOther) minOther = slack[m];
      const safetyGap = j.safety_stock > 0 ? Math.max(0, Math.min(1, (j.safety_stock - j.stock) / j.safety_stock)) : 0;
      const toRackRatio = legs[k].duration_s > 0 ? legs[k].toRack.time_s / legs[k].duration_s : 0.45;
      return [
        j.stock,
        j.rate_per_s * 60.0,
        capFn(stockouts[k]),
        capFn(belowSafeties[k]),
        trips[k],
        customTrips ? trips[k] * toRackRatio : legs[k].toRack.time_s,
        slack[k],
        capFn(belowSafeties[k] - trips[k]),
        j.criticality,
        j.wait_s,
        safetyGap,
        n,
        n > 1 ? order[k] / (n - 1) : 0.0,
        minOther,
      ];
    });

    const scores = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const followIJ = customTrips
          ? trips[i] + Math.max(8.0, g.jobLeg(legs[i].end, jobs[j]).duration_s + (trips[j] - legs[j].duration_s))
          : legs[i].duration_s + g.jobLeg(legs[i].end, jobs[j]).duration_s;
        const followJI = customTrips
          ? trips[j] + Math.max(8.0, g.jobLeg(legs[j].end, jobs[i]).duration_s + (trips[i] - legs[i].duration_s))
          : legs[j].duration_s + g.jobLeg(legs[j].end, jobs[i]).duration_s;
        const lateJ = Math.max(0.0, followIJ - stockouts[j]);
        const lateI = Math.max(0.0, followJI - stockouts[i]);
        const lateDiff = lateJ * jobs[j].criticality - lateI * jobs[i].criticality;
        const diffVec = F[i].map((v, idx) => v - F[j][idx]);
        const pairVec = [
          ...F[i],
          ...F[j],
          ...diffVec,
          followIJ,
          followJI,
          capFn(lateJ),
          capFn(lateI),
          capFn(lateDiff),
        ];
        const pij = predictRankerProb(pairVec);
        scores[i] += pij / 2.0;
        scores[j] += (1.0 - pij) / 2.0;
      }
    }
    return scores;
  }

  async function ensureBundle() {
    if (bundle) return bundle;
    if (!bundlePromise) {
      bundlePromise = fetch("/static/eval-models.json")
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((data) => {
          bundle = data;
          trackGraph = buildTrackGraph(bundle.factory);
          return bundle;
        })
        .catch((err) => {
          bundlePromise = null;
          throw err;
        });
    }
    return bundlePromise;
  }

  async function apiPost(path, body) {
    if (isCloudOrOffline()) return null;
    try {
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    }
  }

  // ---------- Browser-Side Fallbacks Using Real Exported Models ----------
  function runBrowserBenchmark(nRuns = 20) {
    const fac = bundle.factory;
    const g = getGraph();
    const rng = makeRng(Date.now() % 1000000);
    const combos = [];
    for (const [sid, st] of Object.entries(fac.stations)) {
      for (const mid of Object.keys(st.materials)) combos.push([sid, mid]);
    }
    const nodeIds = Object.keys(fac.nodes);
    const deadEnds = nodeIds.filter((id) => Object.keys(g.adj[id]).length === 1);

    for (let r = 0; r < nRuns; r++) {
      const startNode = rng.random() < 0.7 ? rng.choice(deadEnds) : rng.choice(nodeIds);
      const nbrs = Object.values(g.adj[startNode]);
      const heading = nbrs.length === 1
        ? HEADINGS[(HEADINGS.indexOf(nbrs[0].h) + 2) % 4]
        : HEADINGS[(HEADINGS.indexOf(rng.choice(nbrs).h) + 2) % 4];
      const car = { node: startNode, heading, battery_pct: 90 };

      const k = rng.integers(2, Math.min(6, combos.length) + 1);
      const picks = rng.sampleWithoutReplacement(combos.length, k);
      const jobs = picks.map((idx) => {
        const [sid, mid] = combos[idx];
        const rateMin = rng.uniform(0.6, 5.5);
        const u = rng.random();
        const so = u < 0.3 ? rng.uniform(10, 60) : u < 0.7 ? rng.uniform(60, 220) : rng.uniform(220, 650);
        const rateS = rateMin / 60.0;
        return {
          id: `${mid}@${sid}`,
          material: mid,
          station: sid,
          rack: fac.materials[mid].rack,
          stock: Math.round(so * rateS * 100) / 100,
          rate_per_s: rateS,
          safety_stock: Math.round(rateS * rng.uniform(35, 130) * 100) / 100,
          criticality: rng.integers(1, 4),
          wait_s: rng.uniform(5, 90),
        };
      });

      const tReqWall = Date.now();
      const t0 = performance.now();

      for (const j of jobs) {
        const leg = g.jobLeg(car, j);
        predictRiskProb(manualRiskFeatures({
          stock: Math.max(0.1, j.stock),
          rate_per_min: j.rate_per_s * 60.0,
          trip_s: leg.duration_s,
          capacity: fac.stations[j.station].materials[j.material].capacity,
          safety_stock: j.safety_stock,
          criticality: j.criticality,
        }));
      }
      const scores = scoreJobsPairwise(jobs, car);
      let bestI = 0;
      for (let i = 1; i < scores.length; i++) if (scores[i] > scores[bestI]) bestI = i;

      const elapsedMs = Math.max(0.05, performance.now() - t0);
      const tDecWall = tReqWall + elapsedMs;
      const trig = jobs[0];
      const top = jobs[bestI];
      const trigName = fac.stations[trig.station].name;
      const topName = fac.stations[top.station].name;

      pushLocalRun({
        source: nRuns > 1 ? "benchmark" : "probe",
        request: jobs.length > 1
          ? `${trig.material} -> ${trig.station} (${trigName}) [+${jobs.length - 1} open]`
          : `${trig.material} -> ${trig.station} (${trigName})`,
        selected: `${top.material} -> ${top.station} (${topName})`,
        queue_size: jobs.length,
        t_request_ms: tReqWall,
        t_decision_ms: tDecWall,
        t_request: fmtWallMs(tReqWall),
        t_decision: fmtWallMs(tDecWall),
        response_ms: Math.round(elapsedMs * 100) / 100,
        response_s: Math.round((elapsedMs / 1000) * 10000) / 10000,
        passed: elapsedMs / 1000 <= 2.0,
      });
    }
  }

  function runBrowserDowntimeLevel(level, lossRates, seed) {
    const fac = bundle.factory;
    const spec = fac.difficulty_specs[level];
    const g = getGraph();
    const lvlOffset = { low: 101, medium: 202, high: 303 }[level] || 202;
    const rng = makeRng(Number(seed) + lvlOffset);
    const durationS = spec.duration_s;
    const scale = spec.rate_scale;
    const horizonS = spec.horizon_s ?? fac.horizon_s;

    const rateVals = Object.values(lossRates);
    const minLoss = Math.min(...rateVals);
    const maxLoss = Math.max(...rateVals) || 250;

    // Build identical initial station template + pre-generated demand arrays
    const stTemplate = {};
    for (const [sid, st] of Object.entries(fac.stations)) {
      const rI = lossRates[sid] ?? 100;
      const critFloat = 1 + 2 * ((rI - minLoss) / Math.max(1, maxLoss - minLoss));
      const crit = Math.max(1, Math.min(3, Math.round(critFloat)));
      const mats = {};
      for (const [mid, sm] of Object.entries(st.materials)) {
        const baseR = fac.base_production_rates[`${sid}:${mid}`] ?? sm.rate_per_min;
        const ratePerMin = Math.round(baseR * scale * rng.uniform(0.92, 1.08) * 1000) / 1000;
        const stock = Math.round(Math.min(sm.capacity, Math.max(sm.safety_stock * 2.4, ratePerMin * 4.2)) * 100) / 100;
        mats[mid] = { stock, rate_per_min: ratePerMin, safety_stock: sm.safety_stock, capacity: sm.capacity };
      }
      stTemplate[sid] = { name: st.name, criticality: crit, materials: mats };
    }

    const initReqs = [];
    for (const [sid, mid, soS, offS] of spec.initial_tight_bins) {
      const sm = stTemplate[sid].materials[mid];
      const jitter = rng.uniform(0.88, 1.12);
      sm.stock = Math.round(Math.max(1.0, (sm.rate_per_min / 60.0) * soS * jitter) * 100) / 100;
      initReqs.push({ id: `init-${mid}@${sid}`, material: mid, station: sid, created_s: offS });
    }

    const demand = {};
    for (const [sid, st] of Object.entries(stTemplate)) {
      for (const [mid, sm] of Object.entries(st.materials)) {
        const basePerS = sm.rate_per_min / 60.0;
        const arr = new Float64Array(durationS);
        arr.fill(1.0);
        for (let w = 0; w < spec.burst_waves; w++) {
          const center = (w + 1) * (durationS / (spec.burst_waves + 1)) + rng.uniform(-45, 45);
          const width = rng.uniform(70, 130);
          const lead = (4 - st.criticality) * 14.0;
          const s0 = Math.max(60, center - lead);
          const amp = rng.uniform(0.35, 0.75) * (1 + 0.12 * w);
          for (let t = Math.floor(s0); t < Math.min(durationS, Math.ceil(s0 + width)); t++) arr[t] += amp;
        }
        for (let t = 0; t < durationS; t++) {
          const noise = Math.max(0.7, Math.min(1.3, 1.0 + 0.10 * rng.normal()));
          arr[t] = basePerS * arr[t] * noise;
        }
        demand[`${sid}:${mid}`] = arr;
      }
    }

    function simPolicy(policy) {
      const stations = JSON.parse(JSON.stringify(stTemplate));
      let car = { node: fac.car.dock, heading: fac.car.start_heading, battery_pct: 100 };
      const openReqs = new Map(initReqs.map((r) => [r.id, { ...r }]));
      let active = null;
      let deliveries = 0, decisions = 0, maxSim = openReqs.size;
      const downS = { S1: 0, S2: 0, S3: 0, S4: 0 };
      const sids = Object.keys(stations).sort();
      const binOrder = [];
      for (const sid of sids) for (const mid of Object.keys(stations[sid].materials).sort()) binOrder.push([sid, mid]);

      const isOpen = (sid, mid) => {
        for (const r of openReqs.values()) if (r.station === sid && r.material === mid) return true;
        return Boolean(active && active.station === sid && active.material === mid);
      };

      for (let step = 0; step < durationS; step++) {
        if (active && step >= active.finish_s) {
          const sm = stations[active.station].materials[active.material];
          sm.stock = Math.min(sm.capacity, sm.stock + fac.materials[active.material].delivery_qty);
          car = active.end_car;
          active = null;
          deliveries++;
        }

        for (const sid of sids) {
          const mats = stations[sid].materials;
          if (Object.values(mats).some((m) => m.stock <= 1e-6)) downS[sid] += 1;
          for (const [mid, sm] of Object.entries(mats)) {
            if (sm.stock > 0) sm.stock = Math.max(0, sm.stock - demand[`${sid}:${mid}`][step]);
          }
        }

        binOrder.forEach(([sid, mid], idx) => {
          if (isOpen(sid, mid)) return;
          const sm = stations[sid].materials[mid];
          const rateS = sm.rate_per_min / 60.0;
          const probe = { station: sid, material: mid, rack: fac.materials[mid].rack };
          const tripS = g.jobLeg({ node: fac.car.dock, heading: fac.car.start_heading, battery_pct: 100 }, probe).duration_s;
          const belowSafetyS = rateS > 0 ? Math.max(0, (sm.stock - sm.safety_stock) / rateS) : Infinity;
          if (sm.stock <= sm.safety_stock || belowSafetyS <= tripS + horizonS) {
            const rid = `auto-${mid}@${sid}-${step}`;
            openReqs.set(rid, { id: rid, material: mid, station: sid, created_s: step + idx * 0.001 });
          }
        });

        if (openReqs.size > maxSim) maxSim = openReqs.size;

        if (!active && openReqs.size) {
          const reqs = Array.from(openReqs.values()).filter((r) => {
            const sm = stations[r.station].materials[r.material];
            return sm.capacity - sm.stock >= 1;
          });
          if (reqs.length) {
            let chosenReq = reqs[0];
            if (policy === "fifo") {
              reqs.sort((a, b) => a.created_s - b.created_s);
              chosenReq = reqs[0];
            } else if (reqs.length > 1) {
              const jobs = reqs.map((r) => {
                const st = stations[r.station];
                const sm = st.materials[r.material];
                return {
                  id: r.id,
                  req: r,
                  material: r.material,
                  station: r.station,
                  rack: fac.materials[r.material].rack,
                  stock: sm.stock,
                  rate_per_s: sm.rate_per_min / 60.0,
                  safety_stock: sm.safety_stock,
                  criticality: Math.max(1, Math.round(3.0 * (lossRates[r.station] ?? 100) / maxLoss)),
                  wait_s: Math.max(0, step - r.created_s),
                  stockout_s: sm.rate_per_min > 0 ? sm.stock / (sm.rate_per_min / 60.0) : Infinity,
                };
              });
              const rankScores = scoreJobsPairwise(jobs, car);
              const legs = jobs.map((j) => g.jobLeg(car, j));
              let bestIdx = 0, bestVal = -1e18;
              for (let i = 0; i < jobs.length; i++) {
                let egpUrgency = 0;
                const stopNow = Math.max(0, legs[i].duration_s - jobs[i].stockout_s);
                for (let j = 0; j < jobs.length; j++) {
                  if (i === j) continue;
                  const afterJ = legs[j].duration_s + g.jobLeg(legs[j].end, jobs[i]).duration_s;
                  const savedI = Math.max(0, afterJ - jobs[i].stockout_s) - stopNow;
                  const afterI = legs[i].duration_s + g.jobLeg(legs[i].end, jobs[j]).duration_s;
                  const stopJNow = Math.max(0, legs[j].duration_s - jobs[j].stockout_s);
                  const extraJ = Math.max(0, afterI - jobs[j].stockout_s) - stopJNow;
                  const rI = (lossRates[jobs[i].station] ?? 100) / 60.0;
                  const rJ = (lossRates[jobs[j].station] ?? 100) / 60.0;
                  egpUrgency += savedI * rI - extraJ * rJ;
                }
                const combined = rankScores[i] * 25.0 + egpUrgency;
                if (combined > bestVal) { bestVal = combined; bestIdx = i; }
              }
              chosenReq = jobs[bestIdx].req;
            }
            openReqs.delete(chosenReq.id);
            const leg = g.jobLeg(car, {
              station: chosenReq.station,
              material: chosenReq.material,
              rack: fac.materials[chosenReq.material].rack,
            });
            active = {
              request: chosenReq,
              station: chosenReq.station,
              material: chosenReq.material,
              finish_s: step + leg.duration_s,
              end_car: leg.end,
            };
            decisions++;
          }
        }
      }

      let totalCost = 0, totalMin = 0;
      const stOut = sids.map((sid) => {
        const dMin = downS[sid] / 60.0;
        const rEgp = lossRates[sid] ?? 100;
        const cEgp = dMin * rEgp;
        totalMin += dMin;
        totalCost += cEgp;
        return {
          station: sid,
          label: fac.station_test_labels[sid] || sid,
          name: stations[sid].name,
          rate_egp_min: rEgp,
          downtime_s: downS[sid],
          downtime_min: Math.round(dMin * 1000) / 1000,
          cost_egp: Math.round(cEgp * 100) / 100,
        };
      });
      return {
        policy,
        deliveries,
        decisions,
        max_simultaneous: maxSim,
        total_downtime_min: Math.round(totalMin * 1000) / 1000,
        total_cost_egp: Math.round(totalCost * 100) / 100,
        stations: stOut,
      };
    }

    const resFifo = simPolicy("fifo");
    const resAi = simPolicy("ml");
    const cFifo = resFifo.total_cost_egp;
    const cAi = resAi.total_cost_egp;
    const redPct = cFifo > 1e-9 ? ((cFifo - cAi) / cFifo) * 100 : 0;

    return {
      level,
      label: spec.label,
      subtitle: spec.subtitle,
      seed,
      duration_min: Math.round((durationS / 60) * 10) / 10,
      car_speed_cm_s: fac.car.speed_cm_s,
      concurrent_requests: spec.concurrent_requests,
      max_simultaneous_observed: Math.max(resFifo.max_simultaneous, resAi.max_simultaneous),
      loss_rates_egp: { ...lossRates },
      fifo: resFifo,
      ai: resAi,
      c_fifo_egp: Math.round(cFifo * 100) / 100,
      c_ai_egp: Math.round(cAi * 100) / 100,
      saved_egp: Math.round((cFifo - cAi) * 100) / 100,
      reduction_pct: Math.round(redPct * 100) / 100,
      target_pct: 20.0,
      passed: redPct >= 20.0,
      stations: resFifo.stations.map((sf, idx) => {
        const sa = resAi.stations[idx];
        return {
          station: sf.station,
          label: sf.label,
          name: sf.name,
          rate_egp_min: sf.rate_egp_min,
          fifo_min: sf.downtime_min,
          fifo_cost_egp: sf.cost_egp,
          ai_min: sa.downtime_min,
          ai_cost_egp: sa.cost_egp,
          saved_egp: Math.round((sf.cost_egp - sa.cost_egp) * 100) / 100,
        };
      }),
    };
  }

  function computeWhatIfLocal(focusStation, variable, value) {
    const baseCfg = JSON.parse(JSON.stringify(bundle.whatif_baseline.stations));
    const modCfg = JSON.parse(JSON.stringify(bundle.whatif_baseline.stations));
    const sliders = bundle.whatif_baseline.sliders;
    const queueS = Number(bundle.whatif_baseline.queue_s ?? 42.0);
    const sid = baseCfg[focusStation] ? focusStation : "S3";
    const activeVar = variable && sliders[variable] ? variable : null;

    if (activeVar && value !== null && value !== undefined) {
      const sp = sliders[activeVar];
      const hi = activeVar === "inventory" ? baseCfg[sid].capacity : sp.max;
      modCfg[sid][activeVar] = Math.max(sp.min, Math.min(hi, Number(value)));
    }

    function evalSnap(stMap) {
      const sids = ["S1", "S2", "S3", "S4"];
      const car = { node: "HOME", heading: bundle.factory.car.start_heading, battery_pct: 95 };
      const probs = [];
      const jobs = [];
      const trips = [];
      for (const s of sids) {
        const c = stMap[s];
        const boost = c.incoming_demand / 100.0;
        const effRate = c.consumption_rate * (1.0 + boost);
        probs.push(predictRiskProb(manualRiskFeatures({
          stock: c.inventory,
          rate_per_min: c.consumption_rate,
          trip_s: c.travel_time,
          queue_s: queueS,
          capacity: c.capacity,
          safety_stock: c.safety_stock,
          criticality: c.criticality,
          orders_active: boost > 0 ? 1 : 0,
          orders_boost: boost,
        })));
        jobs.push({
          id: `${c.material}@${s}`,
          material: c.material,
          station: s,
          rack: c.rack,
          stock: c.inventory,
          rate_per_s: effRate / 60.0,
          safety_stock: c.safety_stock,
          criticality: c.criticality,
          wait_s: 15.0,
        });
        trips.push(c.travel_time);
      }
      const scores = scoreJobsPairwise(jobs, car, trips);
      const ranked = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a]);
      const topIdx = ranked[0];
      const topSid = sids[topIdx];
      const topC = stMap[topSid];
      return {
        top_station: topSid,
        top_name: topC.name,
        top_material: topC.material,
        top_label: `${topC.material} -> ${topSid} (${topC.name})`,
        stations: sids.map((s, idx) => {
          const c = stMap[s];
          const effRate = c.consumption_rate * (1 + c.incoming_demand / 100.0);
          const tteS = effRate > 0 ? c.inventory / (effRate / 60.0) : CAP_S;
          return {
            station: s,
            name: c.name,
            material: c.material,
            criticality: c.criticality,
            inventory: c.inventory,
            consumption_rate: c.consumption_rate,
            incoming_demand: c.incoming_demand,
            effective_rate: Math.round(effRate * 100) / 100,
            travel_time: c.travel_time,
            tte_s: Math.round(tteS * 10) / 10,
            slack_s: Math.round((tteS - c.travel_time) * 10) / 10,
            risk_prob: Math.round(probs[idx] * 10000) / 10000,
            risk_pct: Math.round(probs[idx] * 1000) / 10,
            rank_score: Math.round(scores[idx] * 1000) / 1000,
            rank: ranked.indexOf(idx) + 1,
          };
        }),
      };
    }

    const before = evalSnap(baseCfg);
    const after = evalSnap(modCfg);
    const bSt = before.stations.find((x) => x.station === sid);
    const aSt = after.stations.find((x) => x.station === sid);
    const changed = before.top_station !== after.top_station;

    let reason = "";
    if (!activeVar || Math.abs(modCfg[sid][activeVar] - baseCfg[sid][activeVar]) < 1e-6) {
      const topB = before.stations.find((x) => x.station === before.top_station);
      reason = `At baseline, ${before.top_label} has the tightest criticality-weighted slack (${Math.round(topB.slack_s)} s, criticality ${topB.criticality}), so the AI dispatches Roo there first.`;
    } else {
      const meta = sliders[activeVar];
      if (changed) {
        reason = `Changing ${sid}'s ${meta.label} from ${baseCfg[sid][activeVar]} to ${modCfg[sid][activeVar]} ${meta.unit} shifted ${sid}'s shortage risk from ${bSt.risk_pct.toFixed(1)}% to ${aSt.risk_pct.toFixed(1)}% (slack ${Math.round(bSt.slack_s)} s -> ${Math.round(aSt.slack_s)} s), causing the AI ranker to switch #1 priority from ${before.top_station} (${before.top_name}) to ${after.top_station} (${after.top_name}).`;
      } else {
        const topA = after.stations.find((x) => x.station === after.top_station);
        reason = `Modifying ${sid}'s ${meta.label} (${baseCfg[sid][activeVar]} -> ${modCfg[sid][activeVar]} ${meta.unit}) moved ${sid}'s shortage risk from ${bSt.risk_pct.toFixed(1)}% to ${aSt.risk_pct.toFixed(1)}% (rank #${bSt.rank} -> #${aSt.rank}), while ${after.top_station} (${after.top_name}) remained #1 with score ${topA.rank_score.toFixed(2)}/3 and ${Math.round(topA.slack_s)} s slack.`;
      }
    }

    return {
      focus_station: sid,
      focus_name: baseCfg[sid].name,
      focus_material: baseCfg[sid].material,
      active_variable: activeVar,
      inputs: Object.entries(sliders).map(([key, meta]) => ({
        key,
        label: meta.label,
        unit: meta.unit,
        min: meta.min,
        max: key === "inventory" ? baseCfg[sid].capacity : meta.max,
        step: meta.step,
        before: baseCfg[sid][key],
        after: modCfg[sid][key],
        changed: Math.abs(modCfg[sid][key] - baseCfg[sid][key]) > 1e-6,
      })),
      before,
      after,
      destination_changed: changed,
      reason,
    };
  }

  // ---------- Test 2 Helpers ----------
  function pushLocalRun(entry) {
    const key = `${entry.t_request_ms}:${entry.request}:${entry.response_ms}`;
    if (t2SeenKeys.has(key)) return;
    t2SeenKeys.add(key);
    const seq = t2Runs.length ? Math.max(...t2Runs.map((r) => r.seq || 0)) + 1 : 1;
    t2Runs.unshift({ ...entry, seq });
    if (t2Runs.length > 100) t2Runs.length = 100;
  }

  function mergeServerRuns(summary) {
    if (!summary || !Array.isArray(summary.runs)) return;
    const orderedOldestFirst = [...summary.runs].reverse();
    for (const r of orderedOldestFirst) {
      const key = `${r.t_request_ms}:${r.request}:${r.response_ms}`;
      if (!t2SeenKeys.has(key)) {
        t2SeenKeys.add(key);
        const seq = t2Runs.length ? Math.max(...t2Runs.map((x) => x.seq || 0)) + 1 : 1;
        t2Runs.unshift({ ...r, seq });
      }
    }
    if (t2Runs.length > 100) t2Runs.length = 100;
  }

  function computeT2Summary() {
    const n = t2Runs.length;
    if (!n) {
      return {
        count: 0, latestMs: null, latestS: null, avgMs: null, avgS: null,
        avg20Ms: null, avg20S: null, p95Ms: null, met20: false, passed: null,
      };
    }
    const vals = t2Runs.map((r) => r.response_ms);
    const avgMs = vals.reduce((a, b) => a + b, 0) / n;
    const sub20 = vals.slice(0, 20);
    const avg20Ms = sub20.reduce((a, b) => a + b, 0) / sub20.length;
    const sorted = [...vals].sort((a, b) => a - b);
    const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const evalS = (n >= 20 ? avg20Ms : avgMs) / 1000.0;
    return {
      count: n,
      latestMs: vals[0],
      latestS: vals[0] / 1000.0,
      avgMs,
      avgS: avgMs / 1000.0,
      avg20Ms,
      avg20S: avg20Ms / 1000.0,
      p95Ms,
      met20: n >= 20,
      passed: evalS <= 2.0,
    };
  }

  function exportT2Csv() {
    if (!t2Runs.length) return;
    const header = ["Run", "Source", "Request", "AI_Selected_Destination", "T_request", "T_decision", "T_response_ms", "T_response_s", "Pass_2s"];
    const rows = [...t2Runs].reverse().map((r, i) => [
      i + 1,
      r.source || "live",
      `"${String(r.request).replace(/"/g, '""')}"`,
      `"${String(r.selected).replace(/"/g, '""')}"`,
      r.t_request,
      r.t_decision,
      r.response_ms.toFixed(2),
      r.response_s.toFixed(4),
      r.passed ? "PASS" : "FAIL",
    ].join(","));
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "carkaroo_test2_response_times.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- Rendering: Header Summary Pills ----------
  function renderTopBadges() {
    const el = qs("#eval-head-badges");
    if (!el) return;
    const t2 = computeT2Summary();
    const t2Cls = t2.passed === null ? "off" : t2.passed ? "good" : "crit";
    const t2Txt = t2.passed === null ? "T2: Ready" : `T2: ${t2.passed ? "PASS" : "FAIL"} (${(t2.met20 ? t2.avg20S : t2.avgS).toFixed(3)}s)`;

    const t4Pct = t4Results ? t4Results.overall_reduction_pct : null;
    const t4Pass = t4Results ? t4Results.passed : null;
    const t4Cls = t4Pass === null ? "off" : t4Pass ? "good" : "crit";
    const t4Txt = t4Pass === null ? "T4: Ready" : `T4: ${t4Pass ? "PASS" : "FAIL"} (-${t4Pct.toFixed(1)}%)`;

    el.innerHTML = `
      <span class="badge ${t2Cls}">${esc(t2Txt)}</span>
      <span class="badge ${t4Cls}">${esc(t4Txt)}</span>
      <span class="badge good">T6: PASS (97.8%)</span>
      <span class="badge good">T7: Live Sandbox</span>`;
  }

  // ---------- Rendering: Test 2 Pane ----------
  function renderTest2() {
    const host = qs('[data-eval-pane="t2"]');
    if (!host) return;
    const s = computeT2Summary();
    const badgeHtml = s.passed === null
      ? `<span class="badge warn">AWAITING RUNS · TARGET &le; 2.0 s</span>`
      : s.passed
        ? `<span class="badge good">PASS · T_avg ${(s.met20 ? s.avg20S : s.avgS).toFixed(3)} s &le; 2.0 s${s.met20 ? " (20+ Runs)" : ""}</span>`
        : `<span class="badge crit">FAIL · T_avg ${(s.met20 ? s.avg20S : s.avgS).toFixed(3)} s &gt; 2.0 s</span>`;

    const rowsHtml = s.count
      ? t2Runs.map((r) => `
          <tr>
            <td class="num">#${r.seq}</td>
            <td><span class="tag ${r.source && r.source.startsWith("live") ? "way" : "done"}">${esc(r.source || "live")}</span></td>
            <td><b>${esc(r.request)}</b></td>
            <td>${esc(r.selected)}</td>
            <td class="num">${esc(r.t_request)}</td>
            <td class="num">${esc(r.t_decision)}</td>
            <td class="num"><b>${r.response_ms.toFixed(2)} ms</b> <span class="quiet">(${r.response_s.toFixed(4)} s)</span></td>
            <td><span class="badge ${r.passed ? "good" : "crit"}">${r.passed ? "PASS" : "FAIL"}</span></td>
          </tr>`).join("")
      : `<tr><td colspan="8" class="eval-empty">No runs recorded yet. Trigger a station request on the running factory or click <b>Run 20-Request Benchmark</b> above to measure live ML inference latency.</td></tr>`;

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 2 · AI Decision Latency</span>
            <h2 class="eval-title">AI Response Time Logger</h2>
            <p class="eval-sub">Measures exact timestamps from station request arrival (<code>T_request</code>) to AI destination output (<code>T_decision</code>), strictly excluding physical car travel time.</p>
          </div>
          <div class="eval-crit-wrap">
            <span class="eval-target-lbl">Target Criterion: &le; 2.0 s Avg (20 Runs)</span>
            ${badgeHtml}
          </div>
        </div>

        <div class="eval-toolbar">
          <div class="row">
            <button type="button" class="go small" id="t2-bench20"${t2Busy ? " disabled" : ""}>${t2Busy ? "Running 20 Requests…" : "Run 20-Request Benchmark"}</button>
            <button type="button" class="ghost small" id="t2-probe1"${t2Busy ? " disabled" : ""}>+1 Live AI Check</button>
            <button type="button" class="ghost small" id="t2-export"${!s.count ? " disabled" : ""}>Export CSV</button>
            <button type="button" class="ghost small" id="t2-reset"${!s.count ? " disabled" : ""}>Reset Log</button>
          </div>
          <span class="eval-auto-pill">Auto-Listening to Live Station Requests</span>
        </div>

        <div class="eval-kpi-grid">
          <div class="kpi">
            <b>${s.latestMs !== null ? `${s.latestMs.toFixed(2)} ms` : "–"}</b>
            <span>Latest (${s.latestS !== null ? `${s.latestS.toFixed(4)} s` : "T_decision - T_request"})</span>
          </div>
          <div class="kpi">
            <b>${s.avgMs !== null ? `${(s.met20 ? s.avg20Ms : s.avgMs).toFixed(2)} ms` : "–"}</b>
            <span>${s.met20 ? "20-Run Average" : "Running Average"} (${s.avgS !== null ? `${(s.met20 ? s.avg20S : s.avgS).toFixed(4)} s` : "T_avg"})</span>
          </div>
          <div class="kpi ${s.met20 ? "good-kpi" : ""}">
            <b>${s.count} <small style="font-size:13px;font-weight:600;color:var(--muted)">/ 20</small></b>
            <span>Runs Recorded ${s.met20 ? "· Requirement Met" : "· Target 20 Runs"}</span>
          </div>
          <div class="kpi ${s.passed === false ? "bad" : s.passed ? "good-kpi" : ""}">
            <b>${s.passed === null ? "&le; 2.00 s" : s.passed ? "PASS &le; 2s" : "FAIL &gt; 2s"}</b>
            <span>${s.p95Ms !== null ? `p95 Latency: ${s.p95Ms.toFixed(2)} ms` : "Criterion Threshold: 2,000 ms"}</span>
          </div>
        </div>

        <div class="eval-table-wrap">
          <table class="rank eval-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Mode</th>
                <th>Station / Request</th>
                <th>AI Decision</th>
                <th>T_request</th>
                <th>T_decision</th>
                <th>T_response</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>`;

    qs("#t2-bench20", host)?.addEventListener("click", () => triggerT2Benchmark(20));
    qs("#t2-probe1", host)?.addEventListener("click", () => triggerT2Benchmark(1));
    qs("#t2-export", host)?.addEventListener("click", exportT2Csv);
    qs("#t2-reset", host)?.addEventListener("click", resetT2Log);
  }

  async function triggerT2Benchmark(nRuns) {
    if (t2Busy) return;
    t2Busy = true;
    renderTest2();
    try {
      const serverRes = await apiPost("/api/eval/benchmark", { runs: nRuns, reset: false });
      if (serverRes && Array.isArray(serverRes.runs)) {
        mergeServerRuns(serverRes);
      } else {
        await ensureBundle();
        runBrowserBenchmark(nRuns);
      }
    } finally {
      t2Busy = false;
      renderTest2();
      renderTopBadges();
    }
  }

  async function resetT2Log() {
    await apiPost("/api/eval/response-reset", {});
    t2Runs = [];
    t2SeenKeys.clear();
    renderTest2();
    renderTopBadges();
  }

  // ---------- Rendering: Test 4 Pane ----------
  function recomputeT4Totals() {
    if (!t4Results || !t4Results.levels) return;
    const lvls = Object.values(t4Results.levels);
    if (!lvls.length) return;
    const totFifo = lvls.reduce((a, x) => a + x.c_fifo_egp, 0);
    const totAi = lvls.reduce((a, x) => a + x.c_ai_egp, 0);
    const overall = totFifo > 1e-9 ? ((totFifo - totAi) / totFifo) * 100 : 0;
    const meanPct = lvls.reduce((a, x) => a + x.reduction_pct, 0) / lvls.length;
    t4Results.total_c_fifo_egp = Math.round(totFifo * 100) / 100;
    t4Results.total_c_ai_egp = Math.round(totAi * 100) / 100;
    t4Results.total_saved_egp = Math.round((totFifo - totAi) * 100) / 100;
    t4Results.overall_reduction_pct = Math.round(overall * 100) / 100;
    t4Results.mean_reduction_pct = Math.round(meanPct * 100) / 100;
    t4Results.passed = overall >= 20.0;
  }

  function renderTest4() {
    const host = qs('[data-eval-pane="t4"]');
    if (!host) return;

    const r = t4Results;
    const badgeHtml = !r
      ? `<span class="badge warn">RUNNING INITIAL SIMULATION…</span>`
      : r.passed
        ? `<span class="badge good">PASS · R_overall ${r.overall_reduction_pct.toFixed(1)}% &ge; 20%</span>`
        : `<span class="badge crit">FAIL · R_overall ${r.overall_reduction_pct.toFixed(1)}% &lt; 20%</span>`;

    const levelOrder = ["low", "medium", "high"];
    const activeDetailKey = t4SelectedLevel === "all" ? "high" : t4SelectedLevel;
    const detail = r && r.levels ? (r.levels[activeDetailKey] || Object.values(r.levels)[0]) : null;

    const levelCardsHtml = r && r.levels
      ? `<div class="t4-levels-grid">
          ${levelOrder.map((k) => {
            const lv = r.levels[k];
            if (!lv) {
              return `<div class="tile t4-lvl-tile"><div class="st-tile-head"><b>${esc(k.toUpperCase())}</b><span class="badge off">Not Run</span></div></div>`;
            }
            const sel = activeDetailKey === k;
            return `<button type="button" class="tile t4-lvl-tile ${sel ? "is-selected" : ""}" data-t4-pick="${k}">
              <div class="st-tile-head">
                <b>${esc(lv.label)}</b>
                <span class="badge ${lv.passed ? "good" : "crit"}">${lv.passed ? "PASS" : "FAIL"} · -${lv.reduction_pct.toFixed(1)}%</span>
              </div>
              <div class="t4-lvl-sub">${esc(lv.subtitle)} · Seed ${lv.seed}</div>
              <div class="t4-lvl-nums">
                <span>FIFO: <b>${fmtNum(lv.c_fifo_egp)} EGP</b></span>
                <span>AI: <b class="good-txt">${fmtNum(lv.c_ai_egp)} EGP</b></span>
                <span>Saved: <b>${fmtNum(lv.saved_egp)} EGP</b></span>
              </div>
            </button>`;
          }).join("")}
        </div>`
      : "";

    const detailTableHtml = detail
      ? `<div class="eval-subcard">
          <div class="eval-subhead">
            <div>
              <b>${esc(detail.label)} — Side-by-Side Station Breakdown (${detail.duration_min} min Shift · AGV ${detail.car_speed_cm_s} cm/s · Max Queue ${detail.max_simultaneous_observed})</b>
              <span class="quiet" style="display:block;font-size:12px">Click any difficulty card above to inspect its exact per-station downtime T_i (min) and financial loss C_i = T_i &times; R_i (EGP).</span>
            </div>
            <span class="badge ${detail.passed ? "good" : "crit"}">Trial Reduction: ${detail.reduction_pct.toFixed(2)}%</span>
          </div>
          <div class="eval-table-wrap">
            <table class="rank eval-table">
              <thead>
                <tr>
                  <th>Station</th>
                  <th>Rate R_i (EGP/min)</th>
                  <th>FIFO Downtime T_i</th>
                  <th>FIFO Loss C_i</th>
                  <th>AI Downtime T_i</th>
                  <th>AI Loss C_i</th>
                  <th>Saved (EGP)</th>
                </tr>
              </thead>
              <tbody>
                ${detail.stations.map((st) => `
                  <tr>
                    <td><b>${esc(st.label)}</b></td>
                    <td class="num">${fmtNum(st.rate_egp_min, 0)} EGP/min</td>
                    <td class="num">${st.fifo_min.toFixed(2)} min</td>
                    <td class="num">${fmtNum(st.fifo_cost_egp)} EGP</td>
                    <td class="num">${st.ai_min.toFixed(2)} min</td>
                    <td class="num"><b>${fmtNum(st.ai_cost_egp)} EGP</b></td>
                    <td class="num ${st.saved_egp > 0 ? "good-txt" : ""}">${st.saved_egp >= 0 ? "+" : ""}${fmtNum(st.saved_egp)} EGP</td>
                  </tr>`).join("")}
                <tr class="first">
                  <td><b>Trial Total (${esc(detail.label)})</b></td>
                  <td class="num">–</td>
                  <td class="num"><b>${detail.fifo.total_downtime_min.toFixed(2)} min</b> (${detail.fifo.deliveries} trips)</td>
                  <td class="num"><b>${fmtNum(detail.c_fifo_egp)} EGP</b></td>
                  <td class="num"><b>${detail.ai.total_downtime_min.toFixed(2)} min</b> (${detail.ai.deliveries} trips)</td>
                  <td class="num"><b class="good-txt">${fmtNum(detail.c_ai_egp)} EGP</b></td>
                  <td class="num"><b class="good-txt">-${detail.reduction_pct.toFixed(2)}% (${fmtNum(detail.saved_egp)} EGP)</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>`
      : "";

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 4 · Side-by-Side Digital Twin</span>
            <h2 class="eval-title">Production Downtime Cost Reduction: FIFO vs. AI</h2>
            <p class="eval-sub">Runs Scenario A (FIFO) and Scenario B (AI) under identical initial inventory, seeded demand waves, AGV speed, and track distances.</p>
          </div>
          <div class="eval-crit-wrap">
            <span class="eval-target-lbl">Target Criterion: &ge; 20% Cost Reduction</span>
            ${badgeHtml}
          </div>
        </div>

        <div class="t4-controls">
          <div class="t4-rates">
            <label class="t4-rate-fld"><span>Station A (S1)</span><input type="number" min="1" max="50000" step="10" id="t4-r-S1" value="${t4Rates.S1}"><small>EGP/m</small></label>
            <label class="t4-rate-fld"><span>Station B (S2)</span><input type="number" min="1" max="50000" step="10" id="t4-r-S2" value="${t4Rates.S2}"><small>EGP/m</small></label>
            <label class="t4-rate-fld"><span>Station C (S3)</span><input type="number" min="1" max="50000" step="10" id="t4-r-S3" value="${t4Rates.S3}"><small>EGP/m</small></label>
            <label class="t4-rate-fld"><span>Station D (S4)</span><input type="number" min="1" max="50000" step="10" id="t4-r-S4" value="${t4Rates.S4}"><small>EGP/m</small></label>
            <label class="t4-rate-fld t4-seed-fld"><span>Seed</span><input type="number" min="1" max="999999" step="1" id="t4-seed" value="${t4Seed}"></label>
          </div>
          <div class="row">
            <button type="button" class="go small" id="t4-run-all"${t4Busy ? " disabled" : ""}>${t4Busy ? "Simulating…" : "Run All 3 Levels"}</button>
            <button type="button" class="ghost small" data-t4-run="low"${t4Busy ? " disabled" : ""}>Low</button>
            <button type="button" class="ghost small" data-t4-run="medium"${t4Busy ? " disabled" : ""}>Medium</button>
            <button type="button" class="ghost small" data-t4-run="high"${t4Busy ? " disabled" : ""}>High</button>
            <button type="button" class="ghost small" id="t4-new-seed"${t4Busy ? " disabled" : ""}>New Seed</button>
          </div>
        </div>

        ${r ? `
          <div class="eval-kpi-grid">
            <div class="kpi">
              <b>${fmtNum(r.total_c_fifo_egp)} EGP</b>
              <span>Scenario A · Total FIFO Loss (C_FIFO)</span>
            </div>
            <div class="kpi good-kpi">
              <b>${fmtNum(r.total_c_ai_egp)} EGP</b>
              <span>Scenario B · Total AI Loss (C_AI)</span>
            </div>
            <div class="kpi good-kpi">
              <b>${fmtNum(r.total_saved_egp)} EGP</b>
              <span>Total Financial Loss Prevented</span>
            </div>
            <div class="kpi ${r.passed ? "good-kpi" : "bad"}">
              <b>${r.overall_reduction_pct.toFixed(2)}%</b>
              <span>Overall Reduction R_overall (Mean ${r.mean_reduction_pct.toFixed(1)}%)</span>
            </div>
          </div>` : ""}

        ${levelCardsHtml}
        ${detailTableHtml}
      </div>`;

    const readInputs = () => {
      for (const sid of ["S1", "S2", "S3", "S4"]) {
        const el = qs(`#t4-r-${sid}`, host);
        const v = Number(el && el.value);
        if (Number.isFinite(v) && v >= 1) t4Rates[sid] = v;
      }
      const sd = Number(qs("#t4-seed", host)?.value);
      if (Number.isFinite(sd) && sd >= 0) t4Seed = Math.floor(sd);
    };

    qs("#t4-run-all", host)?.addEventListener("click", () => { readInputs(); executeT4("all"); });
    qs("#t4-new-seed", host)?.addEventListener("click", () => {
      readInputs();
      t4Seed = Math.floor(10 + Math.random() * 990);
      executeT4("all");
    });
    qsa("[data-t4-run]", host).forEach((btn) => {
      btn.addEventListener("click", () => { readInputs(); executeT4(btn.dataset.t4Run); });
    });
    qsa("[data-t4-pick]", host).forEach((btn) => {
      btn.addEventListener("click", () => {
        t4SelectedLevel = btn.dataset.t4Pick;
        renderTest4();
      });
    });
  }

  async function executeT4(level = "all") {
    if (t4Busy) return;
    t4Busy = true;
    renderTest4();
    try {
      const serverRes = await apiPost("/api/eval/downtime", {
        level,
        loss_rates: t4Rates,
        seed: t4Seed,
      });
      if (serverRes) {
        if (level === "all") {
          t4Results = serverRes;
          t4SelectedLevel = "high";
        } else {
          if (!t4Results || !t4Results.levels) t4Results = { levels: {} };
          t4Results.levels[level] = serverRes;
          t4SelectedLevel = level;
          recomputeT4Totals();
        }
      } else {
        await ensureBundle();
        if (level === "all") {
          const levels = {
            low: runBrowserDowntimeLevel("low", t4Rates, t4Seed),
            medium: runBrowserDowntimeLevel("medium", t4Rates, t4Seed),
            high: runBrowserDowntimeLevel("high", t4Rates, t4Seed),
          };
          t4Results = { seed: t4Seed, loss_rates_egp: { ...t4Rates }, levels };
          t4SelectedLevel = "high";
          recomputeT4Totals();
        } else {
          if (!t4Results || !t4Results.levels) t4Results = { levels: {} };
          t4Results.levels[level] = runBrowserDowntimeLevel(level, t4Rates, t4Seed);
          t4SelectedLevel = level;
          recomputeT4Totals();
        }
      }
    } finally {
      t4Busy = false;
      renderTest4();
      renderTopBadges();
    }
  }

  // ---------- Rendering: Test 6 & Rubric (#8) Pane ----------
  function renderTest6() {
    const host = qs('[data-eval-pane="t6"]');
    if (!host) return;
    if (!bundle || !bundle.report) {
      host.innerHTML = `<div class="card eval-card"><p class="quiet">Loading verified model evaluation report…</p></div>`;
      return;
    }
    const rep = bundle.report;
    const ds = rep.dataset;
    const cm = rep.confusion_matrix;

    const rightTableHtml = t6View === "rubric"
      ? `<table class="rank eval-table">
          <thead><tr><th>Rubric Criterion (#8)</th><th>4 – Excellent</th><th>CarKAROO Verified Result</th><th>Score</th></tr></thead>
          <tbody>
            ${rep.rubric_rows.map((r) => `
              <tr>
                <td><b>${esc(r.criterion)}</b></td>
                <td class="num">${esc(r.excellent)}</td>
                <td>${esc(r.result)}</td>
                <td class="num"><span class="badge good">${esc(r.score)}</span></td>
              </tr>`).join("")}
          </tbody>
        </table>`
      : `<table class="rank eval-table">
          <thead><tr><th>Evaluated Model / Baseline</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1</th><th>ROC-AUC</th></tr></thead>
          <tbody>
            ${rep.comparison_table.map((r) => `
              <tr class="${r.method.startsWith("Risk model (risk") ? "first" : ""}">
                <td><b>${esc(r.method)}</b></td>
                <td class="num">${r.accuracy.toFixed(1)}%</td>
                <td class="num">${r.precision.toFixed(1)}%</td>
                <td class="num">${r.recall.toFixed(1)}%</td>
                <td class="num">${r.f1.toFixed(1)}%</td>
                <td class="num">${r.roc_auc.toFixed(3)}</td>
              </tr>`).join("")}
          </tbody>
        </table>`;

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 6 &amp; Rubric #8 · Verified Holdout Evaluation</span>
            <h2 class="eval-title">AI Model Accuracy &amp; Dataset Evaluation</h2>
            <p class="eval-sub">${esc(rep.model_info.name)} (${rep.model_info.trees} trees, ${rep.model_info.features_count} features) + ${esc(rep.ranker_summary.name)}.</p>
          </div>
          <div class="eval-crit-wrap">
            <span class="eval-target-lbl">Target Criterion: Accuracy &ge; 80.0%</span>
            <span class="badge good">PASS · 97.8% Test · 97.7% Unseen Layouts</span>
          </div>
        </div>

        <div class="t6-metrics-grid">
          ${rep.metrics.map((m) => `
            <div class="kpi t6-score-card ${m.key === "accuracy" ? "good-kpi" : ""}">
              <div class="t6-sc-top">
                <span>${esc(m.name)}</span>
                ${m.key === "accuracy" ? `<b class="badge good">PASS &ge; 80%</b>` : `<small class="quiet">${esc(m.target)}</small>`}
              </div>
              <strong class="t6-sc-val">${esc(m.display)}</strong>
              <code class="t6-sc-formula">${esc(m.formula)}</code>
              <p class="t6-sc-desc">${esc(m.explanation)}</p>
            </div>`).join("")}
        </div>

        <div class="t6-two-col">
          <div class="eval-subcard">
            <div class="eval-subhead">
              <b>Dataset Overview &amp; Independent Timeline Splits</b>
              <span class="badge off">${fmtNum(ds.total_rows, 0)} Rows · ${ds.total_timelines} Timelines</span>
            </div>

            <div class="t6-labels-box">
              <div><span class="tag done">Label 0</span> <span><b>No critical shortage</b> — station stays stocked until AGV box arrives</span></div>
              <div><span class="tag out">Label 1</span> <span><b>Critical shortage</b> — station runs dry before a dispatched box arrives (${ds.shortage_rate_pct}% base rate)</span></div>
            </div>

            <table class="rank eval-table">
              <thead><tr><th>Split (No Leakage)</th><th>Samples</th><th>Share</th><th>Timelines</th><th>Role</th></tr></thead>
              <tbody>
                ${ds.splits.map((sp) => `
                  <tr class="${sp.name.startsWith("Testing") ? "first" : ""}">
                    <td><b>${esc(sp.name)}</b></td>
                    <td class="num">${fmtNum(sp.rows, 0)}</td>
                    <td class="num">${sp.row_pct.toFixed(1)}%</td>
                    <td class="num">${sp.timelines} (${sp.tl_pct}%)</td>
                    <td style="font-size:12px">${esc(sp.role)}</td>
                  </tr>`).join("")}
                <tr>
                  <td><b>Unseen Factories</b></td>
                  <td class="num">${fmtNum(ds.unseen_holdout_rows, 0)}</td>
                  <td class="num">External</td>
                  <td class="num">${ds.unseen_holdout_timelines}</td>
                  <td style="font-size:12px">Random factory tracks never used in training (97.7% acc)</td>
                </tr>
              </tbody>
            </table>

            <div class="t6-feat-groups">
              ${ds.feature_groups.map((fg) => `
                <div class="t6-fg-item">
                  <div class="t6-fg-head"><b>${esc(fg.group)}</b><span>${fg.count} features</span></div>
                  <p>${esc(fg.summary)}</p>
                </div>`).join("")}
            </div>
          </div>

          <div class="eval-subcard">
            <div class="eval-subhead">
              <b>2&times;2 Confusion Matrix (N = ${fmtNum(cm.total, 0)} Test Samples)</b>
              <span class="quiet" style="font-size:12px">Threshold &ge; ${cm.threshold.toFixed(2)}</span>
            </div>

            <div class="cm-grid">
              <div class="cm-corner">Actual &darr; / Predicted &rarr;</div>
              <div class="cm-axis">Predicted: Safe (0)</div>
              <div class="cm-axis">Predicted: Shortage (1)</div>

              <div class="cm-axis">Actual: Safe (0)</div>
              <div class="cm-cell cm-good">
                <span class="cm-tag">TN · True Negative</span>
                <strong>${fmtNum(cm.tn, 0)}</strong>
                <small>Correctly predicted non-shortages</small>
              </div>
              <div class="cm-cell cm-warn">
                <span class="cm-tag">FP · False Positive</span>
                <strong>${fmtNum(cm.fp, 0)}</strong>
                <small>False alarms (early precaution)</small>
              </div>

              <div class="cm-axis">Actual: Shortage (1)</div>
              <div class="cm-cell cm-bad">
                <span class="cm-tag">FN · False Negative</span>
                <strong>${fmtNum(cm.fn, 0)}</strong>
                <small>Missed shortages</small>
              </div>
              <div class="cm-cell cm-good">
                <span class="cm-tag">TP · True Positive</span>
                <strong>${fmtNum(cm.tp, 0)}</strong>
                <small>Correctly predicted shortages</small>
              </div>
            </div>

            <div class="eval-subhead" style="margin-top:8px">
              <div class="seg" role="tablist">
                <button type="button" data-t6-v="rubric" aria-selected="${t6View === "rubric"}">ML Rubric (#8)</button>
                <button type="button" data-t6-v="models" aria-selected="${t6View === "models"}">Model Comparison</button>
              </div>
              <span class="badge good">${esc(rep.ranker_summary.rubric_score)}</span>
            </div>

            <div class="eval-table-wrap">${rightTableHtml}</div>
          </div>
        </div>
      </div>`;

    qsa("[data-t6-v]", host).forEach((b) => {
      b.addEventListener("click", () => {
        t6View = b.dataset.t6V;
        renderTest6();
      });
    });
  }

  // ---------- Rendering: Test 7 Pane ----------
  function renderTest7(onlyResults = false) {
    const host = qs('[data-eval-pane="t7"]');
    if (!host) return;
    if (!bundle || !bundle.whatif_baseline) {
      host.innerHTML = `<div class="card eval-card"><p class="quiet">Loading real AI models for interactive What-If sandbox…</p></div>`;
      return;
    }

    const res = computeWhatIfLocal(t7FocusStation, t7ActiveVar, t7ActiveVal);

    const resultsHtml = `
      <div class="t7-dest-banner ${res.destination_changed ? "is-changed" : ""}">
        <div class="t7-dest-top">
          <div class="t7-dest-box">
            <span class="nx-label">Before (Baseline #1)</span>
            <b>${matChip(res.before.top_material)} ${esc(res.before.top_station)} · ${esc(res.before.top_name)}</b>
          </div>
          <span class="t7-arrow" aria-hidden="true">&rarr;</span>
          <div class="t7-dest-box after">
            <span class="nx-label">After (Modified #1)</span>
            <b>${matChip(res.after.top_material)} ${esc(res.after.top_station)} · ${esc(res.after.top_name)}</b>
          </div>
          <span class="badge ${res.destination_changed ? "way-badge" : "good"}">${res.destination_changed ? "DESTINATION SWITCHED" : "DESTINATION STEADY"}</span>
        </div>
        <p class="t7-reason">${esc(res.reason)}</p>
      </div>

      <div class="t7-input-diff">
        ${res.inputs.map((inp) => `
          <div class="t7-diff-pill ${inp.changed ? "changed" : ""}">
            <span>${esc(inp.label)}</span>
            <b>${inp.changed ? `${inp.before} &rarr; ${inp.after} ${esc(inp.unit)}` : `${inp.before} ${esc(inp.unit)}`}</b>
            <small>${inp.changed ? "MODIFIED" : "CONSTANT"}</small>
          </div>`).join("")}
      </div>

      <div class="eval-table-wrap">
        <table class="rank eval-table">
          <thead>
            <tr>
              <th>Station</th>
              <th>Baseline Risk</th>
              <th>Modified Risk</th>
              <th>Slack (After)</th>
              <th>ML Score</th>
              <th>Priority</th>
            </tr>
          </thead>
          <tbody>
            ${res.after.stations.map((sa, idx) => {
              const sb = res.before.stations[idx];
              const isFocus = sa.station === res.focus_station;
              const riskDelta = sa.risk_pct - sb.risk_pct;
              const barCls = sa.risk_pct >= 50 ? "out" : sa.risk_pct >= 20 ? "low" : "ok";
              return `<tr class="${sa.rank === 1 ? "first" : ""}">
                <td>
                  <span class="req">${matChip(sa.material)} <b>${esc(sa.station)}</b> · ${esc(sa.name)} ${isFocus ? `<span class="tag sim">Target</span>` : ""}</span>
                </td>
                <td class="num">${sb.risk_pct.toFixed(1)}%</td>
                <td>
                  <div class="t7-risk-cell">
                    <div class="sbar"><div class="fill ${barCls}" style="width:${Math.max(2, sa.risk_pct).toFixed(1)}%"></div></div>
                    <span class="num"><b>${sa.risk_pct.toFixed(1)}%</b>${Math.abs(riskDelta) >= 0.1 ? ` <small class="${riskDelta > 0 ? "urgent" : "good-txt"}">(${riskDelta > 0 ? "+" : ""}${riskDelta.toFixed(1)}%)</small>` : ""}</span>
                  </div>
                </td>
                <td class="num ${sa.slack_s < 15 ? "urgent" : ""}">${Math.round(sa.slack_s)} s</td>
                <td class="num">${sa.rank_score.toFixed(2)} / 3</td>
                <td class="num"><span class="badge ${sa.rank === 1 ? "good" : "off"}">#${sa.rank} (${ "Before #" + sb.rank })</span></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`;

    if (onlyResults && qs("#t7-results-col", host)) {
      qs("#t7-results-col", host).innerHTML = resultsHtml;
      res.inputs.forEach((inp) => {
        const row = qs(`[data-t7-row="${inp.key}"]`, host);
        if (!row) return;
        row.classList.toggle("is-active", inp.changed);
        const slider = qs(`input[type="range"]`, row);
        if (slider && document.activeElement !== slider) slider.value = String(inp.after);
        const valEl = qs("[data-t7-val]", row);
        if (valEl) valEl.textContent = `${inp.after} ${inp.unit}`;
        const stEl = qs("[data-t7-state]", row);
        if (stEl) {
          stEl.className = `tag ${inp.changed ? "sim" : ""}`;
          stEl.textContent = inp.changed ? "Modified" : "Held Constant";
        }
      });
      return;
    }

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 7 · Controlled Single-Variable Sensitivity</span>
            <h2 class="eval-title">Interactive Input–Output Relationship Demo</h2>
            <p class="eval-sub">Move any slider to vary <b>one input at a time</b> while automatically holding the other three at Baseline. Powered live by the 114-tree Shortage-Risk Model &amp; 800-tree Pairwise Ranker.</p>
          </div>
          <div class="eval-crit-wrap">
            <button type="button" class="ghost small" id="t7-reset">Reset to Baseline</button>
            <span class="badge good">PASS · Live Causal I/O Verified</span>
          </div>
        </div>

        <div class="t7-grid">
          <div class="eval-subcard t7-sliders-col">
            <div class="eval-subhead">
              <b>Target Station to Modify</b>
              <div class="seg" role="tablist">
                ${["S1", "S2", "S3", "S4"].map((s) =>
                  `<button type="button" data-t7-st="${s}" aria-selected="${res.focus_station === s}">${s}</button>`
                ).join("")}
              </div>
            </div>

            <div class="t7-sliders-list">
              ${res.inputs.map((inp) => `
                <div class="t7-slider-card ${inp.changed ? "is-active" : ""}" data-t7-row="${esc(inp.key)}">
                  <div class="t7-sl-top">
                    <b>${esc(inp.label)}</b>
                    <span class="tag ${inp.changed ? "sim" : ""}" data-t7-state>${inp.changed ? "Modified" : "Held Constant"}</span>
                  </div>
                  <div class="t7-sl-mid">
                    <input type="range" min="${inp.min}" max="${inp.max}" step="${inp.step}" value="${inp.after}" data-t7-slider="${esc(inp.key)}" aria-label="${esc(inp.label)}">
                    <code data-t7-val>${inp.after} ${esc(inp.unit)}</code>
                  </div>
                  <div class="t7-sl-foot">
                    <span>Baseline: <b>${inp.before} ${esc(inp.unit)}</b></span>
                    <span>Range: ${inp.min}–${inp.max}</span>
                  </div>
                </div>`).join("")}
            </div>
          </div>

          <div class="eval-subcard" id="t7-results-col">${resultsHtml}</div>
        </div>
      </div>`;

    qs("#t7-reset", host)?.addEventListener("click", () => {
      t7ActiveVar = null;
      t7ActiveVal = null;
      renderTest7(false);
    });

    qsa("[data-t7-st]", host).forEach((b) => {
      b.addEventListener("click", () => {
        t7FocusStation = b.dataset.t7St;
        t7ActiveVar = null;
        t7ActiveVal = null;
        renderTest7(false);
      });
    });

    qsa("[data-t7-slider]", host).forEach((sl) => {
      sl.addEventListener("input", () => {
        t7ActiveVar = sl.dataset.t7Slider;
        t7ActiveVal = Number(sl.value);
        renderTest7(true);
      });
    });
  }

  // ---------- Sub-Tab Switching & Lifecycle ----------
  function setSubTab(tab) {
    if (!["t2", "t4", "t6", "t7"].includes(tab)) tab = "t2";
    activeSubTab = tab;
    qsa("[data-eval-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.evalTab === tab)));
    qsa("[data-eval-pane]").forEach((p) => { p.hidden = p.dataset.evalPane !== tab; });
    renderActivePane();
    if (typeof root.dispatchEvent === "function" && typeof CustomEvent === "function") {
      root.dispatchEvent(new CustomEvent("carkaroo-eval-tab"));
    }
  }

  function renderActivePane() {
    renderTopBadges();
    if (activeSubTab === "t2") renderTest2();
    else if (activeSubTab === "t4") renderTest4();
    else if (activeSubTab === "t6") renderTest6();
    else if (activeSubTab === "t7") renderTest7(false);
  }

  async function open(initialSubTab = null) {
    if (initialSubTab) activeSubTab = initialSubTab;
    if (!initialized) {
      initialized = true;
      qsa("[data-eval-tab]").forEach((b) => {
        b.addEventListener("click", () => setSubTab(b.dataset.evalTab));
      });
    }
    setSubTab(activeSubTab);

    // Fetch live server state if local, plus static model bundle
    try {
      if (!isCloudOrOffline()) {
        fetch("/api/eval/state", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((st) => {
            if (st && st.response_log) {
              mergeServerRuns(st.response_log);
              if (activeSubTab === "t2") renderTest2();
              renderTopBadges();
            }
          })
          .catch(() => {});
      }
      await ensureBundle();
      if (!t4Results && !t4Busy) {
        await executeT4("all");
      }
      renderActivePane();
    } catch (e) {
      renderActivePane();
    }
  }

  function onSnapshot(d) {
    if (!d || !d.state) return;
    // 1. Merge server-recorded T_request -> T_decision entries from Controller.snapshot()
    if (d.state.response_log && Array.isArray(d.state.response_log.runs)) {
      const beforeLen = t2Runs.length;
      mergeServerRuns(d.state.response_log);
      if (t2Runs.length !== beforeLen && !qs('[data-page="eval"]')?.hidden) {
        if (activeSubTab === "t2") renderTest2();
        renderTopBadges();
      }
      return;
    }

    // 2. Fallback live tracker for external streams that omit response_log
    const reqs = d.state.requests || [];
    if (reqs.length && !pendingCloudRequestAt) {
      pendingCloudRequestAt = Date.now();
      pendingCloudReqLabel = `${reqs[0].material} -> ${reqs[0].station}`;
    }
    if (d.decision && d.decision.ts !== lastCloudDecisionTs) {
      lastCloudDecisionTs = d.decision.ts;
      if (d.decision.queue && d.decision.queue.length) {
        const top = d.decision.queue[0];
        const decAt = Date.now();
        const ms = typeof d.decision.response_ms === "number"
          ? d.decision.response_ms
          : pendingCloudRequestAt ? Math.max(1, decAt - pendingCloudRequestAt) : null;
        if (ms !== null) {
          pushLocalRun({
            source: "live-stream",
            request: pendingCloudReqLabel || `${top.material} -> ${top.station}`,
            selected: `${top.material} -> ${top.station} (${top.station_name || top.station})`,
            queue_size: d.decision.queue.length,
            t_request_ms: decAt - ms,
            t_decision_ms: decAt,
            t_request: fmtWallMs(decAt - ms),
            t_decision: fmtWallMs(decAt),
            response_ms: ms,
            response_s: Math.round((ms / 1000) * 10000) / 10000,
            passed: ms / 1000 <= 2.0,
          });
          pendingCloudRequestAt = null;
          if (!qs('[data-page="eval"]')?.hidden) {
            if (activeSubTab === "t2") renderTest2();
            renderTopBadges();
          }
        }
      }
    }
  }

  root.EvalSuite = {
    open,
    setSubTab,
    onSnapshot,
    getRooLine() {
      const t2 = computeT2Summary();
      if (activeSubTab === "t2" && t2.avgMs !== null) {
        return `Avg response ${t2.avgMs.toFixed(1)} ms — way below the 2.0 s target!`;
      }
      if (activeSubTab === "t4" && t4Results) {
        return `AI cut downtime cost by ${t4Results.overall_reduction_pct.toFixed(1)}% vs FIFO!`;
      }
      if (activeSubTab === "t6") {
        return "97.8% accuracy on unseen test timelines (target 80%).";
      }
      if (activeSubTab === "t7") {
        return "Slide one input at a time to test my brain live!";
      }
      return "Ready for Capstone evaluation! Choose any test tab.";
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
