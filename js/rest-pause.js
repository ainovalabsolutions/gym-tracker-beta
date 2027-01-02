// ===== js/rest-pause.js =====
// Rest-pause: dopo la prima parte della serie, pause brevi e mini-serie con lo stesso peso.
// Scheda:        ex.restPause = { minis: 2, pause: 15, on: "last" | "all" } oppure null
// Registrazione: set.reps = prima parte, set.mini = ["3", "2"]

const REST_PAUSE_DEFAULT = { minis: 2, pause: 15, on: "last" };

function normalizeRestPause(raw) {
  if (!raw || typeof raw !== "object") return null;
  const clamp = (value, min, max, fallback) => {
    const n = parseInt(value, 10);
    return Number.isNaN(n) ? fallback : Math.max(min, Math.min(max, n));
  };
  return {
    minis: clamp(raw.minis, 1, 6, REST_PAUSE_DEFAULT.minis),
    pause: clamp(raw.pause, 5, 120, REST_PAUSE_DEFAULT.pause),
    on: raw.on === "all" ? "all" : "last"
  };
}

// Le schede create quando "Rest-Pause" era solo un'etichetta partono dai valori predefiniti
function getRestPause(ex) {
  if (ex.restPause === undefined && ex.method === "Rest-Pause") return { ...REST_PAUSE_DEFAULT };
  return normalizeRestPause(ex.restPause);
}

function getRestPauseLabel(ex) {
  const rp = getRestPause(ex);
  if (!rp) return "";
  return `Rest-pause ${rp.minis}x${rp.pause}s ${rp.on === "all" ? "su tutte" : "sull'ultima"}`;
}

/* ---- Moduli di inserimento ---- */

function renderRestPauseBox(box, value) {
  const rp = normalizeRestPause(value);
  box.classList.toggle("open", Boolean(rp));
  box.innerHTML = `<button type="button" class="btn-sm${rp ? " active" : ""}" aria-pressed="${Boolean(rp)}">${rp ? "Rest-pause attivo ✕" : "Rest-pause"}</button>` + (!rp ? "" : `
    <div class="form-row-2">
      <label class="pyramid-step"><span>Mini-serie</span><input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="number" inputmode="numeric" min="1" max="6" class="input-dark" data-rp="minis" value="${rp.minis}" /></label>
      <label class="pyramid-step"><span>Pausa (s)</span><input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="number" inputmode="numeric" min="5" max="120" step="5" class="input-dark" data-rp="pause" value="${rp.pause}" /></label>
      <label class="pyramid-step"><span>Su quali serie</span><select class="select-dark" data-rp="on">
        <option value="last"${rp.on === "last" ? " selected" : ""}>Ultima</option>
        <option value="all"${rp.on === "all" ? " selected" : ""}>Tutte</option>
      </select></label>
    </div>
    <div class="card-sub">Mini-serie da fare dopo la prima parte, con lo stesso peso e una pausa breve.</div>`);
  box.querySelector("button").addEventListener("click", () => {
    renderRestPauseBox(box, rp ? null : REST_PAUSE_DEFAULT);
    storeBuilderRestPause(box);
  });
  box.querySelectorAll("[data-rp]").forEach(el => {
    el.addEventListener("input", () => storeBuilderRestPause(box));
    // uscendo dal campo mostra il valore realmente usato
    el.addEventListener("change", () => { el.value = readRestPauseBox(box)[el.dataset.rp]; });
  });
}

function readRestPauseBox(box) {
  if (!box || !box.querySelector("[data-rp]")) return null;
  const raw = {};
  box.querySelectorAll("[data-rp]").forEach(el => { raw[el.dataset.rp] = el.value; });
  return normalizeRestPause(raw);
}

// Nel modulo "nuova scheda" i valori vanno subito nella bozza
function storeBuilderRestPause(box) {
  if (box.dataset.day === undefined) return;
  updateBuilderExerciseField(Number(box.dataset.day), Number(box.dataset.ex), "restPause", readRestPauseBox(box));
}

/* ---- Allenamento ---- */

function getFilledMinis(setObj) {
  return Array.isArray(setObj?.mini) ? setObj.mini.filter(v => parseFloat(v) > 0) : [];
}

function getSetTotalReps(setObj) {
  return [setObj?.reps, ...getFilledMinis(setObj)].reduce((sum, v) => {
    const n = parseFloat(String(v || "").replace(",", "."));
    return sum + (n > 0 ? n : 0);
  }, 0);
}

function isRestPauseSet(ex, setIdx) {
  const rp = getRestPause(ex);
  return Boolean(rp) && (rp.on === "all" || setIdx === ex.sets - 1);
}

function getRestPauseTotalText(setObj) {
  return getFilledMinis(setObj).length ? `= ${getSetTotalReps(setObj)} rep` : "";
}

// Riga sotto la serie: mini-serie, pausa breve e totale
function buildRestPauseRow(ex, setIdx, setObj, prevSet, readOnly) {
  const active = isRestPauseSet(ex, setIdx);
  const logged = Array.isArray(setObj.mini) ? setObj.mini : [];
  // i dati già inseriti restano visibili anche se poi si cambia la scheda
  if (!active && !getFilledMinis(setObj).length) return "";
  const rp = getRestPause(ex) || REST_PAUSE_DEFAULT;
  const lastFilled = logged.reduce((last, v, i) => (parseFloat(v) > 0 ? i + 1 : last), 0);
  const count = Math.max(active ? rp.minis : 0, lastFilled);
  const inputs = Array.from({ length: count }, (_, m) => `
    <span class="rp-plus">+</span>
    <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" inputmode="text" autocapitalize="characters" class="input-dark" aria-label="Serie ${setIdx + 1}, mini-serie ${m + 1}" ${readOnly ? "disabled" : ""} placeholder="${escapeHtml(prevSet?.mini?.[m] || "rep")}" value="${escapeHtml(logged[m] || "")}" oninput="updateRestPauseMini('${ex.id}', ${setIdx}, ${m}, this.value)" />`).join("");
  return `
    <div class="rp-row${setObj.done ? " done" : ""}">
      ${readOnly ? "" : `<button type="button" class="btn-sm" onclick="startRestPauseTimer(${rp.pause})">Pausa ${rp.pause}s</button>`}
      <div class="rp-minis">${inputs}</div>
      <span class="rp-total" id="rp-total-${ex.id}-${setIdx}">${getRestPauseTotalText(setObj)}</span>
    </div>`;
}

function startRestPauseTimer(sec) {
  startTimerWithSeconds(sec, "Pausa finita: riparti!");
}

function updateRestPauseTotal(exId, setIdx, setObj) {
  const el = document.getElementById(`rp-total-${exId}-${setIdx}`);
  if (el) el.textContent = getRestPauseTotalText(setObj);
}

function updateRestPauseMini(exId, setIdx, miniIdx, value) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const ex = day?.exercises.find(e => e.id === exId);
  if (!ex) return;
  const setObj = getExerciseLog(prog, prog.currentWeek, day.id, ex.id, ex.sets)[setIdx];
  if (!setObj) return;
  if (!Array.isArray(setObj.mini)) setObj.mini = [];
  while (setObj.mini.length <= miniIdx) setObj.mini.push("");
  setObj.mini[miniIdx] = value;
  saveState();
  updateRestPauseTotal(exId, setIdx, setObj);
}
