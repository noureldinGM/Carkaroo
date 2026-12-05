// Carkaroo Capstone Test Plan & Evaluation UI Controller (100% Live Execution).
// Zero static JSON model databases, zero pre-filled results, zero auto-runs on page open.
// Connects directly to the live running Controller over MQTT (/api/snapshot) and executes
// live evaluations on the open factory via /api/eval/* when triggered by the presenter.
(function (root) {
  "use strict";

  let activeSubTab = "t2";
  let initialized = false;

  // Live server metadata (loaded from /api/eval/state — contains factory stations & model structure, NO fake scores)
  let serverRunning = false;
  let activeFactory = null;
  let stationRateMeta = {};
  let datasetMeta = null;
  let liveSessionAcc = { running: false, decisions: 0, optimizer_agrees: 0, top1_accuracy_pct: null, regret_pct: null, deliveries: 0 };

  // Test 2 state (starts empty; populated by live MQTT station/manual requests or live stress burst while running)
  let t2Summary = {
    count: 0, latest_ms: null, latest_s: null, avg_ms: null, avg_s: null,
    avg20_ms: null, avg20_s: null, p95_ms: null, met_20_runs: false, passed: null, runs: [],
  };
  let t2Busy = false;

  // Test 4 state (starts empty; runs ONLY when user clicks Run Low / Medium / High / Run All 3 Levels)
  let t4Rates = {};
  let t4LockSeed = false;
  let t4SeedInput = 42;
  let t4SelectedLevel = "high";
  let t4Results = null;
  let t4Busy = false;

  // Test 6 state (starts awaiting live run; shows real-time running session System Accuracy + fresh live test on click)
  let t6ModelKind = "ranker"; // "ranker" (Main System Dispatch Brain) or "risk" (Shortage-Risk Classifier)
  let t6Samples = 120;
  let t6LiveResult = null;
  let t6Busy = false;

  // Test 7 state (live What-If against open factory stations & real Dijkstra travel times)
  let t7Data = null;
  let t7FocusStation = null;
  let t7UseLiveSensors = true;
  let t7DebounceTimer = 0;

  const qs = (sel, ctx = document) => ctx.querySelector(sel);
  const qsa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  function esc(t) {
    return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function matChip(m) {
    return `<span class="mat ${esc(m)}" aria-label="material ${esc(m)}">${esc(m)}</span>`;
  }

  function fmtNum(n, digits = 2) {
    return Number(n || 0).toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function isCloudViewer() {
    return document.body.classList.contains("cloud-viewer")
      || new URLSearchParams(location.search).get("cloud") === "1";
  }

  function notifyToast(msg) {
    const t = qs("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(() => t.classList.remove("show"), 3200);
  }

  async function apiGetState() {
    if (isCloudViewer()) return null;
    try {
      const r = await fetch("/api/eval/state", { cache: "no-store" });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    }
  }

  async function apiPost(path, body) {
    if (isCloudViewer()) {
      notifyToast("Cloud viewer is read-only. Run live tests on the Edge Control Room laptop (:8050).");
      return { ok: false, data: { error: "Read-only cloud viewer mode." } };
    }
    try {
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) notifyToast(data.error || "Could not complete test request.");
      return { ok: r.ok, status: r.status, data };
    } catch (e) {
      notifyToast("Cannot reach the local Carkaroo server.");
      return { ok: false, status: 0, data: { error: "Server unreachable." } };
    }
  }

  function applyStatePayload(st) {
    if (!st) return;
    serverRunning = Boolean(st.running);
    activeFactory = st.factory || null;
    if (st.response_log) t2Summary = st.response_log;
    if (st.station_rates) {
      stationRateMeta = st.station_rates;
      for (const [sid, info] of Object.entries(stationRateMeta)) {
        if (t4Rates[sid] === undefined) t4Rates[sid] = info.rate_egp_min;
      }
    }
    if (st.dataset_meta) datasetMeta = st.dataset_meta;
    if (st.live_session_accuracy) liveSessionAcc = st.live_session_accuracy;
    if (st.whatif) {
      t7Data = st.whatif;
      if (!t7FocusStation) t7FocusStation = st.whatif.focus_station;
    }
  }

  // ---------- Header Status Badges ----------
  function renderTopBadges() {
    const el = qs("#eval-head-badges");
    if (!el) return;

    const t2Pass = t2Summary.passed;
    const t2Avg = t2Summary.met_20_runs ? t2Summary.avg20_s : t2Summary.avg_s;
    const b2 = t2Pass === null
      ? `<span class="badge off">T2: 0/20 Runs</span>`
      : `<span class="badge ${t2Pass ? "good" : "crit"}">T2: ${t2Pass ? "PASS" : "FAIL"} (${Number(t2Avg).toFixed(3)}s · ${t2Summary.count}/20)</span>`;

    const b4 = !t4Results
      ? `<span class="badge off">T4: Awaiting Run</span>`
      : `<span class="badge ${t4Results.passed ? "good" : "crit"}">T4: ${t4Results.passed ? "PASS" : "FAIL"} (-${t4Results.overall_reduction_pct.toFixed(1)}%)</span>`;

    let b6 = `<span class="badge off">T6: Awaiting Run</span>`;
    if (t6LiveResult) {
      b6 = `<span class="badge ${t6LiveResult.passed ? "good" : "crit"}">T6: ${t6LiveResult.passed ? "PASS" : "FAIL"} (${t6LiveResult.primary_accuracy_pct.toFixed(1)}%)</span>`;
    } else if (liveSessionAcc.top1_accuracy_pct !== null) {
      b6 = `<span class="badge ${liveSessionAcc.passed ? "good" : "crit"}">T6 Live: ${liveSessionAcc.top1_accuracy_pct.toFixed(1)}%</span>`;
    }

    const b7 = t7Data && t7Data.destination_changed
      ? `<span class="badge way-badge">T7: Switched &rarr; ${esc(t7Data.after.top_station)}</span>`
      : `<span class="badge off">T7: Live What-If</span>`;

    el.innerHTML = `${b2}${b4}${b6}${b7}`;
  }

  // ---------- Test 2 – AI Response Time Logger ----------
  function renderTest2() {
    const host = qs('[data-eval-pane="t2"]');
    if (!host) return;
    const s = t2Summary;
    const evalS = s.met_20_runs ? s.avg20_s : s.avg_s;
    const canTrigger = serverRunning && !isCloudViewer() && !t2Busy;

    const badgeHtml = s.passed === null
      ? `<span class="badge off">AWAITING LIVE REQUESTS · TARGET &le; 2.0 s</span>`
      : s.passed
        ? `<span class="badge good">PASS · T_avg ${Number(evalS).toFixed(4)} s &le; 2.0 s${s.met_20_runs ? " (20+ Runs Met)" : ` (${s.count}/20 Runs)`}</span>`
        : `<span class="badge crit">FAIL · T_avg ${Number(evalS).toFixed(4)} s &gt; 2.0 s</span>`;

    const connBanner = isCloudViewer()
      ? `<span class="eval-state-note warn-note">Cloud Viewer Mode — mirrors live <code>T_request &rarr; T_decision</code> events streamed from localhost:8050</span>`
      : serverRunning
        ? `<span class="eval-auto-pill">Controller Running (${esc(activeFactory ? activeFactory.name : "Active")}) — Recording Live MQTT Requests</span>`
        : `<span class="eval-state-note">Factory Stopped — Press <b>Start</b> in the top bar (and connect Simulator <code>:8060</code> or real boards) to record live AI decisions</span>`;

    const runs = Array.isArray(s.runs) ? s.runs : [];
    const rowsHtml = runs.length
      ? runs.map((r) => {
          const srcLabel = r.source === "live-sensor" ? "LIVE SENSOR"
            : r.source === "live-manual" ? "LIVE MQTT"
            : r.source === "live-stress" ? "LIVE 20x" : String(r.source || "LIVE").toUpperCase();
          const srcCls = r.source === "live-sensor" ? "done" : r.source === "live-manual" ? "way" : "sim";
          return `<tr>
            <td class="num">#${r.seq}</td>
            <td><span class="tag ${srcCls}">${esc(srcLabel)}</span></td>
            <td><b>${esc(r.request)}</b></td>
            <td>${esc(r.selected)}</td>
            <td class="num">${esc(r.t_request)}</td>
            <td class="num">${esc(r.t_decision)}</td>
            <td class="num"><b>${Number(r.response_ms).toFixed(2)} ms</b> <span class="quiet">(${Number(r.response_s).toFixed(4)} s)</span></td>
            <td><span class="badge ${r.passed ? "good" : "crit"}">${r.passed ? "PASS" : "FAIL"}</span></td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="8" class="eval-empty">${
          serverRunning
            ? "0 runs recorded so far. Lower a station bin in Simulator (:8060), order a box from Stock, or click '+1 Live MQTT Request' / 'Run 20 Live AI Decisions' above."
            : "Factory is currently Stopped (0 runs). Press Start in the top bar first — no fake or old runs are shown while idle."
        }</td></tr>`;

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 2 · Live AI Decision Latency</span>
            <h2 class="eval-title">AI Response Time Logger</h2>
            <p class="eval-sub">Automatically timestamps every real request arriving at the AI (<code>T_request</code>) and the instant the ML ranker outputs its chosen destination (<code>T_decision</code>), excluding physical AGV travel time.</p>
          </div>
          <div class="eval-crit-wrap">
            <span class="eval-target-lbl">Target Criterion: T_avg &le; 2.0 s (20 Runs)</span>
            ${badgeHtml}
          </div>
        </div>

        <div class="eval-toolbar">
          <div class="row">
            <button type="button" class="go small" id="t2-send1"${!canTrigger ? " disabled" : ""} title="Publishes a real manual request over the MQTT broker">+1 Live MQTT Request</button>
            <button type="button" class="ghost small" id="t2-burst20"${!canTrigger ? " disabled" : ""} title="Evaluates 20 live multi-station queues on the active Controller">${t2Busy ? "Evaluating 20 Live Queues…" : "Run 20 Live AI Decisions"}</button>
            <button type="button" class="ghost small" id="t2-export"${!runs.length ? " disabled" : ""}>Export CSV</button>
            <button type="button" class="ghost small" id="t2-reset"${!runs.length || isCloudViewer() ? " disabled" : ""}>Reset Log</button>
          </div>
          ${connBanner}
        </div>

        <div class="eval-kpi-grid">
          <div class="kpi">
            <b>${s.latest_ms !== null ? `${Number(s.latest_ms).toFixed(2)} ms` : "–"}</b>
            <span>Latest (${s.latest_s !== null ? `${Number(s.latest_s).toFixed(4)} s` : "No runs yet"})</span>
          </div>
          <div class="kpi">
            <b>${s.avg_ms !== null ? `${Number(s.met_20_runs ? s.avg20_ms : s.avg_ms).toFixed(2)} ms` : "–"}</b>
            <span>${s.met_20_runs ? "20-Run Average" : "Running Average"} (${evalS !== null ? `${Number(evalS).toFixed(4)} s` : "T_avg"})</span>
          </div>
          <div class="kpi ${s.met_20_runs ? "good-kpi" : ""}">
            <b>${s.count} <small style="font-size:13px;font-weight:600;color:var(--muted)">/ 20</small></b>
            <span>Live Runs Recorded ${s.met_20_runs ? "· 20-Run Target Met" : ""}</span>
          </div>
          <div class="kpi ${s.passed === false ? "bad" : s.passed ? "good-kpi" : ""}">
            <b>${s.passed === null ? "Waiting" : s.passed ? "PASS &le; 2s" : "FAIL &gt; 2s"}</b>
            <span>${s.p95_ms !== null ? `p95: ${Number(s.p95_ms).toFixed(2)} ms` : "Threshold: 2,000 ms (2.0 s)"}</span>
          </div>
        </div>

        <div class="eval-table-wrap">
          <table class="rank eval-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Source</th>
                <th>Station / Request</th>
                <th>AI Destination</th>
                <th>T_request</th>
                <th>T_decision</th>
                <th>T_response</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>`;

    qs("#t2-send1", host)?.addEventListener("click", async () => {
      if (t2Busy) return;
      t2Busy = true;
      renderTest2();
      const r = await apiPost("/api/eval/live-request", {});
      t2Busy = false;
      if (r.ok && r.data.response_log) {
        t2Summary = r.data.response_log;
        notifyToast(`Sent live MQTT request: ${r.data.sent.material} -> ${r.data.sent.station}`);
      }
      renderTest2();
      renderTopBadges();
    });

    qs("#t2-burst20", host)?.addEventListener("click", async () => {
      if (t2Busy) return;
      t2Busy = true;
      renderTest2();
      const r = await apiPost("/api/eval/response-burst", { runs: 20 });
      t2Busy = false;
      if (r.ok) t2Summary = r.data;
      renderTest2();
      renderTopBadges();
    });

    qs("#t2-export", host)?.addEventListener("click", () => {
      if (!runs.length) return;
      const header = ["Run", "Source", "Request", "AI_Selected_Destination", "T_request", "T_decision", "T_response_ms", "T_response_s", "Pass_2s"];
      const csvRows = [...runs].reverse().map((r, i) => [
        i + 1,
        r.source,
        `"${String(r.request).replace(/"/g, '""')}"`,
        `"${String(r.selected).replace(/"/g, '""')}"`,
        r.t_request,
        r.t_decision,
        Number(r.response_ms).toFixed(2),
        Number(r.response_s).toFixed(4),
        r.passed ? "PASS" : "FAIL",
      ].join(","));
      const blob = new Blob([[header.join(","), ...csvRows].join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "carkaroo_test2_live_response_times.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    qs("#t2-reset", host)?.addEventListener("click", async () => {
      const r = await apiPost("/api/eval/response-reset", {});
      if (r.ok) t2Summary = r.data;
      renderTest2();
      renderTopBadges();
    });
  }

  // ---------- Test 4 – Production Downtime Cost Reduction ----------
  function recomputeT4Summary() {
    if (!t4Results || !t4Results.levels) return;
    const lvls = Object.values(t4Results.levels);
    if (!lvls.length) return;
    const totF = lvls.reduce((a, x) => a + x.c_fifo_egp, 0);
    const totA = lvls.reduce((a, x) => a + x.c_ai_egp, 0);
    const overall = totF > 1e-9 ? ((totF - totA) / totF) * 100 : 0;
    const meanPct = lvls.reduce((a, x) => a + x.reduction_pct, 0) / lvls.length;
    t4Results.total_c_fifo_egp = Math.round(totF * 100) / 100;
    t4Results.total_c_ai_egp = Math.round(totA * 100) / 100;
    t4Results.total_saved_egp = Math.round((totF - totA) * 100) / 100;
    t4Results.overall_reduction_pct = Math.round(overall * 100) / 100;
    t4Results.mean_reduction_pct = Math.round(meanPct * 100) / 100;
    t4Results.passed = overall >= 20.0;
  }

  function renderTest4() {
    const host = qs('[data-eval-pane="t4"]');
    if (!host) return;
    const r = t4Results;
    const sids = Object.keys(stationRateMeta).length ? Object.keys(stationRateMeta).sort() : ["S1", "S2", "S3", "S4"];

    const badgeHtml = !r
      ? `<span class="badge off">CLICK RUN TO EXECUTE LIVE SIMULATION · TARGET &ge; 20%</span>`
      : r.passed
        ? `<span class="badge good">PASS · R_overall ${r.overall_reduction_pct.toFixed(1)}% &ge; 20%</span>`
        : `<span class="badge crit">FAIL · R_overall ${r.overall_reduction_pct.toFixed(1)}% &lt; 20%</span>`;

    const rateInputsHtml = sids.map((sid, i) => {
      const meta = stationRateMeta[sid] || { short_label: `Station ${sid}`, rate_egp_min: [100, 150, 200, 250][i] || 200 };
      const val = t4Rates[sid] ?? meta.rate_egp_min;
      return `<label class="t4-rate-fld">
        <span>${esc(meta.short_label)}</span>
        <input type="number" min="1" max="50000" step="10" data-t4-rate="${esc(sid)}" value="${val}">
        <small>EGP/m</small>
      </label>`;
    }).join("");

    let bodyHtml = `
      <div class="eval-subcard eval-empty-box">
        <b>Ready for Live Side-by-Side Trial (${esc(activeFactory ? activeFactory.name : "Open Factory")})</b>
        <p class="quiet" style="margin:0;max-width:68ch">No pre-recorded numbers are loaded. Click <b>Run All 3 Levels</b> (or an individual difficulty level) above to simulate <b>Scenario A: Pure FIFO</b> vs. <b>Scenario B: Pure Trained PairwiseRanker (<code>models/ranker.joblib</code>)</b> live under identical initial inventory, seeded demand waves, AGV speed, and track distances.</p>
      </div>`;

    if (r && r.levels) {
      const levelOrder = ["low", "medium", "high"];
      const activeKey = r.levels[t4SelectedLevel] ? t4SelectedLevel : Object.keys(r.levels)[0];
      const detail = r.levels[activeKey];

      bodyHtml = `
        <div class="eval-run-meta">
          <span>Executed live at <code>${esc(r.executed_at || detail.executed_at)}</code></span>
          <span>Live Seed: <code>#${r.seed ?? detail.seed}</code></span>
          <span>Computed in <code>${r.computed_in_ms ?? detail.computed_in_ms} ms</code> on active track</span>
        </div>

        <div class="eval-kpi-grid">
          <div class="kpi">
            <b>${fmtNum(r.total_c_fifo_egp)} EGP</b>
            <span>Scenario A · Total FIFO Loss (C_FIFO)</span>
          </div>
          <div class="kpi good-kpi">
            <b>${fmtNum(r.total_c_ai_egp)} EGP</b>
            <span>Scenario B · Pure ML Ranker Loss (C_AI)</span>
          </div>
          <div class="kpi good-kpi">
            <b>${fmtNum(r.total_saved_egp)} EGP</b>
            <span>Financial Downtime Prevented</span>
          </div>
          <div class="kpi ${r.passed ? "good-kpi" : "bad"}">
            <b>${r.overall_reduction_pct.toFixed(2)}%</b>
            <span>Overall Reduction R_overall (Mean ${r.mean_reduction_pct.toFixed(1)}%)</span>
          </div>
        </div>

        <div class="t4-levels-grid">
          ${levelOrder.map((k) => {
            const lv = r.levels[k];
            if (!lv) {
              return `<div class="tile t4-lvl-tile" style="opacity:.65;cursor:default">
                <div class="st-tile-head"><b>${esc(k.toUpperCase())} LEVEL</b><span class="badge off">Not Run Yet</span></div>
                <div class="t4-lvl-sub">Click "Run ${esc(k[0].toUpperCase() + k.slice(1))}" above to run this trial.</div>
              </div>`;
            }
            return `<button type="button" class="tile t4-lvl-tile ${activeKey === k ? "is-selected" : ""}" data-t4-pick="${k}">
              <div class="st-tile-head">
                <b>${esc(lv.label)}</b>
                <span class="badge ${lv.passed ? "good" : "crit"}">${lv.passed ? "PASS" : "FAIL"} · -${lv.reduction_pct.toFixed(1)}%</span>
              </div>
              <div class="t4-lvl-sub">${esc(lv.subtitle)} · Max Queue ${lv.max_simultaneous_observed}</div>
              <div class="t4-lvl-nums">
                <span>FIFO: <b>${fmtNum(lv.c_fifo_egp)} EGP</b></span>
                <span>AI: <b class="good-txt">${fmtNum(lv.c_ai_egp)} EGP</b></span>
              </div>
            </button>`;
          }).join("")}
        </div>

        ${detail ? `
          <div class="eval-subcard">
            <div class="eval-subhead">
              <b>${esc(detail.label)} — Per-Station Breakdown (${detail.duration_min} min Shift · AGV ${detail.car_speed_cm_s} cm/s · Seed #${detail.seed})</b>
              <span class="badge ${detail.passed ? "good" : "crit"}">Reduction: ${detail.reduction_pct.toFixed(2)}%</span>
            </div>
            <div class="eval-table-wrap">
              <table class="rank eval-table">
                <thead>
                  <tr>
                    <th>Station</th>
                    <th>Loss Rate R_i</th>
                    <th>FIFO Downtime T_i</th>
                    <th>FIFO Cost C_i</th>
                    <th>AI Downtime T_i</th>
                    <th>AI Cost C_i</th>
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
          </div>` : ""}`;
    }

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 4 · Live Side-by-Side Factory Simulation</span>
            <h2 class="eval-title">Production Downtime Cost Reduction: FIFO vs. AI</h2>
            <p class="eval-sub">Compares pure <code>Dispatcher("fifo")</code> vs. pure trained <code>Dispatcher("ml")</code> (<code>models/ranker.joblib</code>) on your open factory track under identical initial stock and seeded demand waves.</p>
          </div>
          <div class="eval-crit-wrap">
            <span class="eval-target-lbl">Target Criterion: &ge; 20% Cost Reduction</span>
            ${badgeHtml}
          </div>
        </div>

        <div class="t4-controls">
          <div class="t4-rates">
            ${rateInputsHtml}
            <label class="t4-rate-fld" title="Keep unlocked so every click runs a brand-new random seed, or lock to replay a specific seed">
              <input type="checkbox" id="t4-lock-seed"${t4LockSeed ? " checked" : ""} style="width:auto;margin:0">
              <span>Lock Seed</span>
              <input type="number" min="1" max="9999999" id="t4-seed-val" value="${t4SeedInput}"${!t4LockSeed ? " disabled" : ""} style="width:72px">
            </label>
          </div>
          <div class="row">
            <button type="button" class="go small" id="t4-run-all"${t4Busy || isCloudViewer() ? " disabled" : ""}>${t4Busy ? "Simulating Live…" : "Run All 3 Levels"}</button>
            <button type="button" class="ghost small" data-t4-lvl="low"${t4Busy || isCloudViewer() ? " disabled" : ""}>Run Low</button>
            <button type="button" class="ghost small" data-t4-lvl="medium"${t4Busy || isCloudViewer() ? " disabled" : ""}>Run Medium</button>
            <button type="button" class="ghost small" data-t4-lvl="high"${t4Busy || isCloudViewer() ? " disabled" : ""}>Run High</button>
          </div>
        </div>

        ${bodyHtml}
      </div>`;

    const syncControls = () => {
      qsa("[data-t4-rate]", host).forEach((inp) => {
        const v = Number(inp.value);
        if (Number.isFinite(v) && v >= 1) t4Rates[inp.dataset.t4Rate] = v;
      });
      t4LockSeed = Boolean(qs("#t4-lock-seed", host)?.checked);
      const sv = Number(qs("#t4-seed-val", host)?.value);
      if (Number.isFinite(sv) && sv >= 1) t4SeedInput = Math.floor(sv);
    };

    qs("#t4-lock-seed", host)?.addEventListener("change", () => {
      syncControls();
      renderTest4();
    });

    qs("#t4-run-all", host)?.addEventListener("click", () => { syncControls(); runLiveT4("all"); });
    qsa("[data-t4-lvl]", host).forEach((btn) => {
      btn.addEventListener("click", () => { syncControls(); runLiveT4(btn.dataset.t4Lvl); });
    });
    qsa("[data-t4-pick]", host).forEach((btn) => {
      btn.addEventListener("click", () => {
        t4SelectedLevel = btn.dataset.t4Pick;
        renderTest4();
      });
    });
  }

  async function runLiveT4(level) {
    if (t4Busy) return;
    t4Busy = true;
    renderTest4();
    const payload = { level, loss_rates: t4Rates };
    if (t4LockSeed) payload.seed = t4SeedInput;
    const r = await apiPost("/api/eval/downtime", payload);
    t4Busy = false;
    if (r.ok) {
      if (level === "all") {
        t4Results = r.data;
        t4SeedInput = r.data.seed;
        t4SelectedLevel = "high";
      } else {
        if (!t4Results || !t4Results.levels) t4Results = { levels: {} };
        t4Results.levels[level] = r.data;
        t4Results.executed_at = r.data.executed_at;
        t4Results.seed = r.data.seed;
        t4Results.computed_in_ms = r.data.computed_in_ms;
        t4SeedInput = r.data.seed;
        t4SelectedLevel = level;
        recomputeT4Summary();
      }
    }
    renderTest4();
    renderTopBadges();
  }

  // ---------- Test 6 & Rubric (#8) – System Accuracy & Live Evaluation ----------
  function renderTest6() {
    const host = qs('[data-eval-pane="t6"]');
    if (!host) return;

    const live = liveSessionAcc;
    const res = t6LiveResult;
    const dsMeta = datasetMeta ? (t6ModelKind === "risk" ? datasetMeta.risk_classifier : datasetMeta.system_ranker) : null;

    const topBadge = res
      ? `<span class="badge ${res.passed ? "good" : "crit"}">${res.passed ? "PASS" : "FAIL"} · ${res.primary_accuracy_pct.toFixed(1)}% &ge; 80.0%</span>`
      : live.top1_accuracy_pct !== null
        ? `<span class="badge ${live.passed ? "good" : "crit"}">LIVE SESSION: ${live.top1_accuracy_pct.toFixed(1)}% (${live.optimizer_agrees}/${live.decisions})</span>`
        : `<span class="badge off">CLICK RUN LIVE EVALUATION · TARGET &ge; 80.0%</span>`;

    // Live running session strip (always reflects actual connected car / simulator decisions!)
    const liveStripHtml = `
      <div class="eval-subcard t6-live-strip">
        <div class="eval-subhead">
          <b>1. Live Connected Factory System Accuracy (Real-Time vs. Exact Mathematical Optimizer)</b>
          <span class="badge ${live.running ? (live.decisions > 0 ? "good" : "warn") : "off"}">${
            live.running
              ? (live.decisions > 0 ? `Live · ${live.optimizer_agrees}/${live.decisions} Optimal Choices` : "Running · Waiting for First Dispatch")
              : "Factory Stopped"
          }</span>
        </div>
        <div class="eval-kpi-grid">
          <div class="kpi ${live.passed ? "good-kpi" : ""}">
            <b>${live.top1_accuracy_pct !== null ? `${live.top1_accuracy_pct.toFixed(1)}%` : "–"}</b>
            <span>Live System Accuracy (Target &ge; 80%)</span>
          </div>
          <div class="kpi">
            <b>${live.decisions}</b>
            <span>Live AI Dispatch Decisions Checked</span>
          </div>
          <div class="kpi">
            <b>${live.regret_pct !== null ? `+${live.regret_pct.toFixed(2)}%` : "–"}</b>
            <span>Extra Cost vs. Exact Optimal Plan</span>
          </div>
          <div class="kpi">
            <b>${live.deliveries}</b>
            <span>Physical / Sim Box Deliveries Completed</span>
          </div>
        </div>
      </div>`;

    const dsCardHtml = dsMeta ? `
      <div class="eval-subcard">
        <div class="eval-subhead">
          <b>Dataset &amp; Architecture Overview</b>
          <span class="badge off">${esc(t6ModelKind === "risk" ? `${dsMeta.trees} Trees · ${dsMeta.features_count} Features` : `${dsMeta.trees} Trees · ${dsMeta.pair_features_count} Pair Features`)}</span>
        </div>
        <div class="t6-labels-box">
          <div><span class="tag done">Label 0</span> <span>${esc(dsMeta.label_definition.label_0)}</span></div>
          <div><span class="tag out">Label 1</span> <span>${esc(dsMeta.label_definition.label_1)}</span></div>
        </div>
        <table class="rank eval-table">
          <thead><tr><th>Independent Split</th><th>Samples</th><th>Share</th><th>Purpose</th></tr></thead>
          <tbody>
            ${dsMeta.splits.map((sp, idx) => `
              <tr class="${idx === 2 ? "first" : ""}">
                <td><b>${esc(sp.name)}</b></td>
                <td class="num">${esc(sp.samples)}</td>
                <td class="num">${esc(sp.share)}</td>
                <td style="font-size:12px">${esc(sp.role)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
        <div class="t6-feat-groups">
          ${dsMeta.feature_groups.map((fg) => `
            <div class="t6-fg-item">
              <div class="t6-fg-head"><b>${esc(fg.group)}</b><span>${fg.count} inputs</span></div>
              <p>${esc(fg.summary)}</p>
            </div>`).join("")}
        </div>
      </div>` : "";

    let evalResultHtml = `
      <div class="eval-subcard eval-empty-box">
        <b>Ready for Live On-Demand Unseen Test Evaluation</b>
        <p class="quiet" style="margin:0;max-width:60ch">Click <b>Run Live Accuracy Test</b> above to generate brand-new unseen ${
          t6ModelKind === "ranker"
            ? "multi-request dispatch scenarios on your open factory track and check every AI choice against the Exact Mathematical Optimizer"
            : "1-hour factory demand timelines (shifts, orders, surges, noise) and test the Shortage-Risk Classifier"
        } live right now — zero pre-saved confusion matrices.</p>
      </div>`;

    if (res) {
      const cm = res.confusion_matrix;
      evalResultHtml = `
        <div class="eval-subcard">
          <div class="eval-run-meta">
            <span>Executed at <code>${esc(res.executed_at)}</code></span>
            <span>Live Seed: <code>#${res.seed}</code></span>
            <span>Computed in <code>${res.computed_in_ms} ms</code></span>
            <span>${esc(res.sample_summary)}</span>
          </div>

          <div class="t6-metrics-grid">
            ${res.metrics.map((m) => `
              <div class="kpi t6-score-card ${m.key === "accuracy" && m.passed ? "good-kpi" : m.key === "accuracy" ? "bad" : ""}">
                <div class="t6-sc-top">
                  <span>${esc(m.name)}</span>
                  ${m.key === "accuracy" ? `<b class="badge ${m.passed ? "good" : "crit"}">${m.passed ? "PASS &ge; 80%" : "FAIL &lt; 80%"}</b>` : ""}
                </div>
                <strong class="t6-sc-val">${esc(m.display)}</strong>
                <code class="t6-sc-formula">${esc(m.formula)}</code>
                <p class="t6-sc-desc">${esc(m.explanation)}</p>
              </div>`).join("")}
          </div>

          <div class="eval-subhead">
            <b>Live 2&times;2 Confusion Matrix (N = ${fmtNum(cm.total, 0)} Evaluated Samples)</b>
          </div>
          <div class="cm-grid">
            <div class="cm-corner">Actual &darr; / Predicted &rarr;</div>
            <div class="cm-axis">Predicted: ${esc(cm.axis_0)}</div>
            <div class="cm-axis">Predicted: ${esc(cm.axis_1)}</div>

            <div class="cm-axis">Actual: ${esc(cm.axis_0)}</div>
            <div class="cm-cell cm-good">
              <span class="cm-tag">TN · True Negative</span>
              <strong>${fmtNum(cm.tn, 0)}</strong>
              <small>${esc(cm.tn_desc)}</small>
            </div>
            <div class="cm-cell cm-warn">
              <span class="cm-tag">FP · False Positive</span>
              <strong>${fmtNum(cm.fp, 0)}</strong>
              <small>${esc(cm.fp_desc)}</small>
            </div>

            <div class="cm-axis">Actual: ${esc(cm.axis_1)}</div>
            <div class="cm-cell cm-bad">
              <span class="cm-tag">FN · False Negative</span>
              <strong>${fmtNum(cm.fn, 0)}</strong>
              <small>${esc(cm.fn_desc)}</small>
            </div>
            <div class="cm-cell cm-good">
              <span class="cm-tag">TP · True Positive</span>
              <strong>${fmtNum(cm.tp, 0)}</strong>
              <small>${esc(cm.tp_desc)}</small>
            </div>
          </div>

          <div class="eval-subhead" style="margin-top:6px">
            <b>Live Policy / Baseline Comparison (Same Unseen Test Seed #${res.seed})</b>
          </div>
          <div class="eval-table-wrap">
            <table class="rank eval-table">
              <thead>
                <tr>
                  <th>Model / Dispatch Policy</th>
                  <th>${res.model_kind === "ranker" ? "System Top-1 Accuracy" : "Accuracy"}</th>
                  <th>${res.model_kind === "ranker" ? "Performance vs. Exact Optimal" : "Precision / Recall / F1"}</th>
                </tr>
              </thead>
              <tbody>
                ${res.comparison.map((c, idx) => `
                  <tr class="${idx === 0 ? "first" : ""}">
                    <td><b>${esc(c.policy)}</b></td>
                    <td class="num"><b>${c.primary_pct.toFixed(1)}%</b></td>
                    <td class="num">${
                      res.model_kind === "ranker"
                        ? esc(c.extra)
                        : `P: ${c.precision_pct.toFixed(1)}% · R: ${c.recall_pct.toFixed(1)}% · F1: ${c.f1_pct.toFixed(1)}% (${esc(c.extra)})`
                    }</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 6 &amp; Rubric #8 · Live System &amp; Model Accuracy</span>
            <h2 class="eval-title">System Dispatch Accuracy &amp; Live Unseen Model Evaluation</h2>
            <p class="eval-sub">Tracks real-time System Accuracy on your connected factory AND runs fresh unseen holdout evaluations on <code>models/ranker.joblib</code> (System Brain) and <code>models/risk_model.joblib</code> (Shortage Risk).</p>
          </div>
          <div class="eval-crit-wrap">
            <span class="eval-target-lbl">Target Criterion: Accuracy &ge; 80.0%</span>
            ${topBadge}
          </div>
        </div>

        ${liveStripHtml}

        <div class="eval-toolbar">
          <div class="row">
            <div class="seg" role="tablist">
              <button type="button" data-t6-kind="ranker" aria-selected="${t6ModelKind === "ranker"}">System Dispatch Brain (Ranker)</button>
              <button type="button" data-t6-kind="risk" aria-selected="${t6ModelKind === "risk"}">Shortage-Risk Classifier</button>
            </div>
            <label class="t4-rate-fld">
              <span>${t6ModelKind === "ranker" ? "Unseen Scenarios" : "Unseen 1-hr Timelines"}</span>
              <input type="number" id="t6-samples" min="${t6ModelKind === "ranker" ? 20 : 6}" max="${t6ModelKind === "ranker" ? 300 : 25}" value="${t6Samples}" style="width:62px">
            </label>
          </div>
          <button type="button" class="go small" id="t6-run"${t6Busy || isCloudViewer() ? " disabled" : ""}>${t6Busy ? "Evaluating Unseen Data Live…" : "Run Live Accuracy Test"}</button>
        </div>

        <div class="t6-two-col">
          ${dsCardHtml}
          ${evalResultHtml}
        </div>
      </div>`;

    qsa("[data-t6-kind]", host).forEach((b) => {
      b.addEventListener("click", () => {
        const nextKind = b.dataset.t6Kind;
        if (nextKind === t6ModelKind) return;
        t6ModelKind = nextKind;
        t6Samples = nextKind === "ranker" ? 120 : 12;
        if (t6LiveResult && t6LiveResult.model_kind !== nextKind) t6LiveResult = null;
        renderTest6();
      });
    });

    qs("#t6-run", host)?.addEventListener("click", async () => {
      if (t6Busy) return;
      const nVal = Number(qs("#t6-samples", host)?.value);
      if (Number.isFinite(nVal) && nVal >= 5) t6Samples = Math.floor(nVal);
      t6Busy = true;
      renderTest6();
      const r = await apiPost("/api/eval/accuracy", { model: t6ModelKind, samples: t6Samples });
      t6Busy = false;
      if (r.ok) {
        t6LiveResult = r.data;
        if (r.data.live_session_accuracy) liveSessionAcc = r.data.live_session_accuracy;
      }
      renderTest6();
      renderTopBadges();
    });
  }

  // ---------- Test 7 – Interactive Input–Output Relationship Demo ----------
  function renderTest7(onlyRightPane = false) {
    const host = qs('[data-eval-pane="t7"]');
    if (!host) return;
    if (!t7Data) {
      host.innerHTML = `<div class="card eval-card"><p class="quiet">${
        isCloudViewer()
          ? "Interactive server-side What-If sandbox runs on the local Control Room server (localhost:8050)."
          : "Loading open factory track & station baselines…"
      }</p></div>`;
      return;
    }

    const res = t7Data;
    const sids = res.station_ids || res.after.stations.map((s) => s.station);

    const resultsHtml = `
      <div class="t7-dest-banner ${res.destination_changed ? "is-changed" : ""}">
        <div class="t7-dest-top">
          <div class="t7-dest-box">
            <span class="nx-label">Before (Open Factory Baseline #1)</span>
            <b>${matChip(res.before.top_material)} ${esc(res.before.top_station)} · ${esc(res.before.top_name)}</b>
          </div>
          <span class="t7-arrow" aria-hidden="true">&rarr;</span>
          <div class="t7-dest-box after">
            <span class="nx-label">After (Modified #1)</span>
            <b>${matChip(res.after.top_material)} ${esc(res.after.top_station)} · ${esc(res.after.top_name)}</b>
          </div>
          <span class="badge ${res.destination_changed ? "way-badge" : "good"}">${res.destination_changed ? "DESTINATION SWITCHED" : "DESTINATION UNCHANGED"}</span>
        </div>
        <p class="t7-reason">${esc(res.reason)}</p>
      </div>

      <div class="t7-input-diff">
        ${res.inputs.map((inp) => `
          <div class="t7-diff-pill ${inp.changed ? "changed" : ""}">
            <span>${esc(inp.label)}</span>
            <b>${inp.changed ? `${inp.before} &rarr; ${inp.after} ${esc(inp.unit)}` : `${inp.before} ${esc(inp.unit)}`}</b>
            <small>${inp.changed ? "MODIFIED" : "HELD CONSTANT"}</small>
          </div>`).join("")}
      </div>

      <div class="eval-table-wrap">
        <table class="rank eval-table">
          <thead>
            <tr>
              <th>Station (Open Factory)</th>
              <th>Baseline Risk</th>
              <th>Modified Risk</th>
              <th>Slack (After)</th>
              <th>ML Ranker Score</th>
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
                <td><span class="req">${matChip(sa.material)} <b>${esc(sa.station)}</b> · ${esc(sa.name)} ${isFocus ? `<span class="tag sim">Target</span>` : ""}</span></td>
                <td class="num">${sb.risk_pct.toFixed(1)}%</td>
                <td>
                  <div class="t7-risk-cell">
                    <div class="sbar"><div class="fill ${barCls}" style="width:${Math.max(2, sa.risk_pct).toFixed(1)}%"></div></div>
                    <span class="num"><b>${sa.risk_pct.toFixed(1)}%</b>${Math.abs(riskDelta) >= 0.1 ? ` <small class="${riskDelta > 0 ? "urgent" : "good-txt"}">(${riskDelta > 0 ? "+" : ""}${riskDelta.toFixed(1)}%)</small>` : ""}</span>
                  </div>
                </td>
                <td class="num ${sa.slack_s < 15 ? "urgent" : ""}">${Math.round(sa.slack_s)} s</td>
                <td class="num">${sa.rank_score.toFixed(2)} / ${sa.max_score}</td>
                <td class="num"><span class="badge ${sa.rank === 1 ? "good" : "off"}">#${sa.rank} (Before #${sb.rank})</span></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`;

    if (onlyRightPane && qs("#t7-results-col", host)) {
      qs("#t7-results-col", host).innerHTML = resultsHtml;
      res.inputs.forEach((inp) => {
        const card = qs(`[data-t7-row="${inp.key}"]`, host);
        if (!card) return;
        card.classList.toggle("is-active", inp.changed);
        const sl = qs(`input[type="range"]`, card);
        if (sl && document.activeElement !== sl) sl.value = String(inp.after);
        const code = qs("[data-t7-val]", card);
        if (code) code.textContent = `${inp.after} ${inp.unit}`;
        const tag = qs("[data-t7-state]", card);
        if (tag) {
          tag.className = `tag ${inp.changed ? "sim" : ""}`;
          tag.textContent = inp.changed ? "Modified" : "Held Constant";
        }
      });
      return;
    }

    host.innerHTML = `
      <div class="card eval-card">
        <div class="eval-card-head">
          <div>
            <span class="eyebrow">Test 7 · Live Single-Variable Sensitivity</span>
            <h2 class="eval-title">Interactive Input–Output Relationship Demo</h2>
            <p class="eval-sub">Reads stations and real Dijkstra travel times from <b>${esc(activeFactory ? activeFactory.name : "your open factory")}</b>${res.using_live_sensors ? " (synced with live sensor readings)" : ""}. Moving one slider automatically holds the other three at Baseline and queries Python's trained models live.</p>
          </div>
          <div class="eval-crit-wrap">
            <div class="row">
              <button type="button" class="ghost small" id="t7-sync-live"${!serverRunning ? " disabled" : ""} title="Pull current live bin weights from running stations">Sync Live Stock</button>
              <button type="button" class="ghost small" id="t7-reset">Reset to Baseline</button>
            </div>
            <span class="badge good">Live Python Inference (${res.computed_in_ms} ms)</span>
          </div>
        </div>

        <div class="t7-grid">
          <div class="eval-subcard t7-sliders-col">
            <div class="eval-subhead">
              <b>Station to Modify</b>
              <div class="seg" role="tablist">
                ${sids.map((s) => `<button type="button" data-t7-st="${esc(s)}" aria-selected="${res.focus_station === s}">${esc(s)}</button>`).join("")}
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

    qs("#t7-reset", host)?.addEventListener("click", () => requestWhatIf(t7FocusStation, null, null, false));
    qs("#t7-sync-live", host)?.addEventListener("click", () => {
      t7UseLiveSensors = true;
      requestWhatIf(t7FocusStation, null, null, false);
    });

    qsa("[data-t7-st]", host).forEach((b) => {
      b.addEventListener("click", () => {
        t7FocusStation = b.dataset.t7St;
        requestWhatIf(t7FocusStation, null, null, false);
      });
    });

    qsa("[data-t7-slider]", host).forEach((sl) => {
      sl.addEventListener("input", () => {
        const key = sl.dataset.t7Slider;
        const val = Number(sl.value);
        const card = sl.closest("[data-t7-row]");
        const inpMeta = res.inputs.find((x) => x.key === key);
        if (card && inpMeta) {
          const code = qs("[data-t7-val]", card);
          if (code) code.textContent = `${val} ${inpMeta.unit}`;
        }
        clearTimeout(t7DebounceTimer);
        t7DebounceTimer = setTimeout(() => requestWhatIf(t7FocusStation, key, val, true), 35);
      });
    });
  }

  async function requestWhatIf(station, variable, value, onlyRightPane) {
    const r = await apiPost("/api/eval/whatif", {
      station,
      variable,
      value,
      use_live: t7UseLiveSensors,
    });
    if (r.ok) {
      t7Data = r.data;
      t7FocusStation = r.data.focus_station;
      renderTest7(onlyRightPane);
      renderTopBadges();
    }
  }

  // ---------- Sub-Tab Navigation & Snapshot Sync ----------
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
    const st = await apiGetState();
    if (st) {
      applyStatePayload(st);
      renderActivePane();
    }
  }

  function onSnapshot(d) {
    if (!d) return;
    const wasRunning = serverRunning;
    serverRunning = Boolean(d.running);
    activeFactory = d.factory || activeFactory;

    // Update live Test 2 response log & live Test 6 session accuracy directly from /api/snapshot!
    if (d.state) {
      if (d.state.response_log) {
        t2Summary = d.state.response_log;
      }
      if (d.state.stats) {
        const s = d.state.stats;
        const decN = Number(s.decisions || 0);
        const ag = Number(s.optimizer_agrees || 0);
        const acc = decN > 0 ? Math.round((10000 * ag) / decN) / 100 : null;
        const reg = decN > 0 ? Math.round((10000 * Number(s.regret || 0)) / Math.max(Number(s.best_cost || 0), 1e-9)) / 100 : null;
        liveSessionAcc = {
          running: true,
          decisions: decN,
          optimizer_agrees: ag,
          top1_accuracy_pct: acc,
          passed: acc !== null ? acc >= 80.0 : null,
          regret_pct: reg,
          deliveries: Number(s.deliveries || 0),
        };
      }
    } else if (!serverRunning) {
      t2Summary = {
        count: 0, latest_ms: null, latest_s: null, avg_ms: null, avg_s: null,
        avg20_ms: null, avg20_s: null, p95_ms: null, met_20_runs: false, passed: null, runs: [],
      };
      liveSessionAcc = { running: false, decisions: 0, optimizer_agrees: 0, top1_accuracy_pct: null, regret_pct: null, deliveries: 0 };
    }

    const evalPageOpen = !qs('[data-page="eval"]')?.hidden;
    if (evalPageOpen && (wasRunning !== serverRunning || activeSubTab === "t2" || activeSubTab === "t6")) {
      if (activeSubTab === "t2") renderTest2();
      else if (activeSubTab === "t6" && !t6Busy) renderTest6();
      renderTopBadges();
    }
  }

  root.EvalSuite = {
    open,
    setSubTab,
    onSnapshot,
    getRooLine() {
      if (activeSubTab === "t2") {
        if (!serverRunning) return "Press Start in the top bar to test my live response time!";
        if (t2Summary.avg_ms !== null) return `Live AI response avg: ${Number(t2Summary.avg_ms).toFixed(1)} ms (<= 2,000 ms)!`;
        return "Listening for live station & manual requests!";
      }
      if (activeSubTab === "t4") {
        if (t4Results) return `Pure ML ranker cut downtime cost by ${t4Results.overall_reduction_pct.toFixed(1)}% vs FIFO!`;
        return "Press Run to pit FIFO vs my ML ranker live!";
      }
      if (activeSubTab === "t6") {
        if (t6LiveResult) return `Scored ${t6LiveResult.primary_accuracy_pct.toFixed(1)}% live on unseen seed #${t6LiveResult.seed}!`;
        return "Click Run Live Accuracy Test to score unseen scenarios live!";
      }
      if (activeSubTab === "t7") {
        return "Move one slider at a time to test my live factory decisions!";
      }
      return "Ready for live Capstone evaluation!";
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
