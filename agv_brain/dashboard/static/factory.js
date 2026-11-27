// Step 1 "Factory" editor — Compact 2x2 Telemetry Cards + Modal Sheet (Zero Icons Beside Buttons).
"use strict";

const FactoryEditor = (() => {
  const PRIO = [[1, "Low", "p-low"], [2, "Medium", "p-med"], [3, "High", "p-high"]];
  const PRIO_LABEL = { 1: "Low", 2: "Med", 3: "High" };

  let draft = null;
  let saved = "";
  let forId = null;
  let readOnly = false;
  let subView = "stations";
  let pageIdx = 0;
  let activeMatTab = "A";
  const box = () => $("#setup-factory");
  const dirty = () => draft && JSON.stringify([draft.materials, draft.stations]) !== saved;

  async function load(factoryId, ro) {
    if (factoryId === forId && draft && ro === readOnly) return;
    readOnly = ro;
    if (factoryId === forId && draft) { render(); return; }
    let r;
    try { r = await fetch("/api/factory/settings", { cache: "no-store" }); } catch (e) { return; }
    if (!r.ok) return;
    draft = await r.json();
    forId = factoryId;
    saved = JSON.stringify([draft.materials, draft.stations]);
    pageIdx = 0;
    render();
  }

  function pagerHtml(total) {
    const pages = Math.max(1, Math.ceil(total / 4));
    if (pageIdx >= pages) pageIdx = pages - 1;
    if (pages <= 1) return "";
    return `<div class="pager">
      <button type="button" data-fe-pg="-1"${pageIdx <= 0 ? " disabled" : ""}>Prev</button>
      <span>${pageIdx + 1}/${pages}</span>
      <button type="button" data-fe-pg="1"${pageIdx >= pages - 1 ? " disabled" : ""}>Next</button>
    </div>`;
  }

  function render() {
    if (!draft) return;
    const dis = readOnly ? " disabled" : "";
    const L = draft.limits;
    const isDirty = !!dirty();
    const list = subView === "stations" ? draft.stations : draft.materials;
    const pager = pagerHtml(list.length);
    const slice = list.slice(pageIdx * 4, pageIdx * 4 + 4);

    const tiles = subView === "stations"
      ? slice.map((s) => {
          const realIdx = draft.stations.indexOf(s);
          const mats = Object.keys(s.materials);
          return `<button type="button" class="tile st-tile" data-edit-st="${realIdx}">
            <div class="st-tile-head">
              <span class="st-tile-title"><span class="st-tile-sid">${esc(s.id)}</span><b>${esc(s.name)}</b></span>
              <span class="prio-pill p${s.priority}">${PRIO_LABEL[s.priority] || "Med"}</span>
            </div>
            <div class="row" style="gap:6px">${mats.map((m) => chip(m)).join("") || `<span class="quiet">No materials</span>`}</div>
            <div class="st-tile-foot"><span>${mats.length} material${mats.length === 1 ? "" : "s"}</span><strong>Edit</strong></div>
          </button>`;
        }).join("")
      : slice.map((m) => {
          const realIdx = draft.materials.indexOf(m);
          return `<button type="button" class="tile st-tile" data-edit-mat="${realIdx}">
            <div class="st-tile-head">
              <span class="st-tile-title">${chip(m.id)}<b>${esc(m.name)}</b></span>
              <span class="st-tile-sid">W-${esc(m.id)}</span>
            </div>
            <div class="rack-big">${m.box} <span class="quiet" style="font-size:13px">units / box</span></div>
            <div class="st-tile-foot"><span>Warehouse: ${m.warehouse}</span><strong>Edit</strong></div>
          </button>`;
        }).join("");

    const canAdd = subView === "stations" ? draft.stations.length < L.stations : draft.materials.length < L.materials;
    box().innerHTML = `
      <div class="fac-subbar">
        <div class="seg" role="tablist">
          <button type="button" data-fe-sub="stations" aria-selected="${subView === "stations"}">Stations (${draft.stations.length})</button>
          <button type="button" data-fe-sub="materials" aria-selected="${subView === "materials"}">Materials (${draft.materials.length})</button>
        </div>
        <div class="row" style="gap:8px">
          ${pager}
          <button type="button" class="ghost small" id="fe-add"${!canAdd || readOnly ? " disabled" : ""}>Add</button>
          ${isDirty ? `<button type="button" class="ghost small" id="fe-reset"${dis}>Reset</button>` : ""}
          <button type="button" class="${isDirty ? "go" : "ghost"} small" id="fe-save"${dis}>${isDirty ? "Save Changes" : "Saved"}</button>
        </div>
      </div>
      <span class="err-text" id="fe-err" role="alert"></span>
      <div class="tile-grid">${tiles}</div>`;

    if (typeof markSteps === "function") markSteps();
  }

  function openStationSheet(idx) {
    const s = draft.stations[idx];
    if (!s) return;
    if (!draft.materials.some((m) => m.id === activeMatTab)) activeMatTab = draft.materials[0].id;
    const dis = readOnly ? " disabled" : "";
    const L = draft.limits;

    function drawSheet() {
      const m = draft.materials.find((x) => x.id === activeMatTab) || draft.materials[0];
      const v = s.materials[m.id];
      openSheet(`Edit ${esc(s.id)}`, `
        <div class="row" style="justify-content:space-between">
          <input data-st-name value="${esc(s.name)}" maxlength="${L.name}" style="flex:1;min-width:140px;font-weight:600" aria-label="Station name"${dis}>
          <button class="btn-danger small" type="button" data-del-st${draft.stations.length < 2 || readOnly ? " disabled" : ""}>Delete</button>
        </div>
        <div class="seg" role="group" aria-label="Priority">
          ${PRIO.map(([val, lbl, cls]) => `<button type="button" class="${cls}" data-st-prio="${val}" aria-pressed="${s.priority === val}"${dis}>${lbl}</button>`).join("")}
        </div>
        <div class="seg" role="tablist" aria-label="Material settings">
          ${draft.materials.map((mat) => `<button type="button" data-mat-tab="${esc(mat.id)}" aria-selected="${mat.id === m.id}">
            ${esc(mat.id)} · ${s.materials[mat.id] ? "On" : "Off"}</button>`).join("")}
        </div>
        <div class="sh-mrow">
          <label class="sh-mrow-top" style="cursor:pointer">
            ${chip(m.id)}
            <b>Use ${esc(m.name)}</b>
            <span class="switch">
              <input type="checkbox" data-mat-use="${esc(m.id)}"${v ? " checked" : ""}${dis}>
              <span class="switch-track"></span>
            </span>
          </label>
          ${v ? `<div class="ed-nums-2x2">
            <label class="ed-field"><span>Bin Capacity</span><input type="number" data-f="capacity" value="${esc(v.capacity)}" min="1" max="10000"${dis}></label>
            <label class="ed-field"><span>Alert Level</span><input type="number" data-f="safety" value="${esc(v.safety)}" min="0" max="10000"${dis}></label>
            <label class="ed-field"><span>Start Stock</span><input type="number" data-f="stock" value="${esc(v.stock)}" min="0" max="10000"${dis}></label>
            <label class="ed-field"><span>Used / min</span><input type="number" data-f="use_per_min" value="${esc(v.use_per_min)}" min="0" max="1000" step="0.1"${dis}></label>
          </div>` : ""}
        </div>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="go" data-sheet-done>Done</button>
        </div>`, (host) => {
        host.addEventListener("input", (ev) => {
          const t = ev.target;
          if (t.hasAttribute("data-st-name")) s.name = t.value;
          else if (t.dataset.f && s.materials[m.id]) s.materials[m.id][t.dataset.f] = t.value === "" ? NaN : Number(t.value);
          render();
        });
        host.addEventListener("change", (ev) => {
          const t = ev.target;
          if (t.dataset.matUse) {
            if (t.checked) s.materials[m.id] = { capacity: 30, safety: 6, stock: 20, use_per_min: 1 };
            else delete s.materials[m.id];
            render(); drawSheet();
          }
        });
        host.addEventListener("click", (ev) => {
          const b = ev.target.closest("button");
          if (!b) return;
          if (b.dataset.stPrio) { s.priority = +b.dataset.stPrio; render(); drawSheet(); }
          else if (b.dataset.matTab) { activeMatTab = b.dataset.matTab; drawSheet(); }
          else if (b.hasAttribute("data-del-st")) {
            if (!confirm(`Delete ${s.name} (${s.id})?`)) return;
            draft.stations.splice(idx, 1);
            closeSheet(); render();
          } else if (b.hasAttribute("data-sheet-done")) closeSheet();
        });
      });
    }
    drawSheet();
  }

  function openMaterialSheet(idx) {
    const m = draft.materials[idx];
    if (!m) return;
    const dis = readOnly ? " disabled" : "";
    const L = draft.limits;
    openSheet(`Material ${esc(m.id)} (Rack W-${esc(m.id)})`, `
      <div class="row">
        ${chip(m.id, "big")}
        <input data-m-name value="${esc(m.name)}" maxlength="${L.name}" style="flex:1;font-weight:600" aria-label="Material name"${dis}>
        <button class="btn-danger small" type="button" data-del-mat${draft.materials.length < 2 || readOnly ? " disabled" : ""}>Delete</button>
      </div>
      <div class="ed-nums-2x2">
        <label class="ed-field"><span>Units per box</span><input type="number" data-mf="box" value="${esc(m.box)}" min="1" max="1000"${dis}></label>
        <label class="ed-field"><span>Full warehouse</span><input type="number" data-mf="warehouse" value="${esc(m.warehouse)}" min="0" max="100000"${dis}></label>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button type="button" class="go" data-sheet-done>Done</button>
      </div>`, (host) => {
      host.addEventListener("input", (ev) => {
        const t = ev.target;
        if (t.hasAttribute("data-m-name")) m.name = t.value;
        else if (t.dataset.mf) m[t.dataset.mf] = t.value === "" ? NaN : Number(t.value);
        render();
      });
      host.addEventListener("click", (ev) => {
        const b = ev.target.closest("button");
        if (!b) return;
        if (b.hasAttribute("data-del-mat")) {
          if (!confirm(`Delete ${m.name} (${m.id})?`)) return;
          draft.materials.splice(idx, 1);
          for (const st of draft.stations) delete st.materials[m.id];
          closeSheet(); render();
        } else if (b.hasAttribute("data-sheet-done")) closeSheet();
      });
    });
  }

  function freeId(all, used) { return all.find((x) => !used.includes(x)); }

  box().addEventListener("click", async (ev) => {
    const b = ev.target.closest("button");
    if (!b || !draft) return;
    if (b.dataset.feSub) { subView = b.dataset.feSub; pageIdx = 0; render(); }
    else if (b.dataset.fePg) { pageIdx += +b.dataset.fePg; render(); }
    else if (b.dataset.editSt !== undefined) openStationSheet(+b.dataset.editSt);
    else if (b.dataset.editMat !== undefined) openMaterialSheet(+b.dataset.editMat);
    else if (b.id === "fe-add") {
      if (subView === "stations") {
        const id = freeId(Array.from({ length: 8 }, (_, k) => `S${k + 1}`), draft.stations.map((s) => s.id));
        if (!id) return;
        const m = draft.materials[0].id;
        draft.stations.push({ id, name: `Station ${id.slice(1)}`, priority: 2, materials: { [m]: { capacity: 30, safety: 6, stock: 20, use_per_min: 1 } } });
        pageIdx = Math.floor((draft.stations.length - 1) / 4);
        render(); openStationSheet(draft.stations.length - 1);
      } else {
        const id = freeId(["A", "B", "C", "D", "E"], draft.materials.map((m) => m.id));
        if (!id) return;
        draft.materials.push({ id, name: `Material ${id}`, box: 10, warehouse: 200 });
        draft.stations[0].materials[id] = { capacity: 30, safety: 6, stock: 20, use_per_min: 1 };
        pageIdx = Math.floor((draft.materials.length - 1) / 4);
        render(); openMaterialSheet(draft.materials.length - 1);
      }
    } else if (b.id === "fe-reset") {
      [draft.materials, draft.stations] = JSON.parse(saved);
      render();
    } else if (b.id === "fe-save") {
      b.disabled = true; b.textContent = "Saving…";
      const r = await postJson("/api/factory/settings", { materials: draft.materials, stations: draft.stations });
      b.disabled = false;
      if (!r.ok) { const err = $("#fe-err"); if (err) err.textContent = r.data.error || "Could not save."; render(); return; }
      saved = JSON.stringify([draft.materials, draft.stations]);
      render();
      const probs = r.data.track_problems || [];
      toast(probs.length ? "Saved. Check floor tape in 2. Track." : "Factory settings saved.");
      setupShape = "";
      loadSetup();
    }
  });

  return {
    load,
    dirty: () => !!dirty(),
    forget() { draft = null; forId = null; },
  };
})();
