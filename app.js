const APP_VERSION = "v1.3.6-test";
const STORAGE_KEY_V3 = "gym_tracker_dashboard_v3";

const DEFAULT_DAYS = [
  {
    id: "day_a",
    name: "Giorno A",
    subtitle: "Sessione 1",
    exercises: [
      { id: "a_ex1", muscle: "Distretto A1", name: "Esercizio Principale A1", sets: 3, repsTarget: "8-10", restSec: 90, rir: "2", note: "" },
      { id: "a_ex2", muscle: "Distretto A2", name: "Complementare A2", sets: 3, repsTarget: "10-12", restSec: 75, rir: "1-2", note: "" }
    ]
  },
  {
    id: "day_b",
    name: "Giorno B",
    subtitle: "Sessione 2",
    exercises: [
      { id: "b_ex1", muscle: "Distretto B1", name: "Esercizio Principale B1", sets: 3, repsTarget: "8-10", restSec: 90, rir: "2", note: "" },
      { id: "b_ex2", muscle: "Distretto B2", name: "Complementare B2", sets: 3, repsTarget: "10-12", restSec: 75, rir: "1-2", note: "" }
    ]
  }
];

function createCleanInitialState() {
  return {
    updatedAt: new Date().toISOString(),
    lastSyncedAt: null,
    pendingSync: false,
    timerSound: "beep",
    profile: {
      name: "Atleta",
      weight: "",
      focus: "",
      sport: "",
      notes: "",
      customFields: []
    },
    goal: {
      title: "",
      targetDate: "",
      targetValue: "",
      startValue: ""
    },
    weightLogs: [],
    sessionDates: {},
    activeProgramId: null,
    programs: []
  };
}

let state = loadState();
let activeView = "dashboard";
let viewingProgramId = null;
let editMode = false;
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();
let selectedCalIso = null;

let timerSeconds = 90;
let timerInterval = null;
let timerRunning = false;

function todayFormatted() {
  const d = new Date();
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function loadState() {
  try {
    const rawV3 = localStorage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3);
      if (parsed && Array.isArray(parsed.programs)) {
        if (!parsed.profile || typeof parsed.profile !== "object") parsed.profile = { name: "Atleta", weight: "", focus: "", sport: "", notes: "", customFields: [] };
        if (!Array.isArray(parsed.profile.customFields)) parsed.profile.customFields = [];
        if (!parsed.goal || typeof parsed.goal !== "object") parsed.goal = { title: "", targetDate: "", targetValue: "", startValue: "" };
        if (!Array.isArray(parsed.weightLogs)) parsed.weightLogs = [];
        if (!parsed.sessionDates || typeof parsed.sessionDates !== "object") parsed.sessionDates = {};
        if (!parsed.timerSound) parsed.timerSound = "beep";
        if (parsed.lastSyncedAt === undefined) parsed.lastSyncedAt = null;
        if (parsed.pendingSync === undefined) parsed.pendingSync = false;
        return parsed;
      }
    }
  } catch (e) {
    console.error("Errore init:", e);
  }

  const clean = createCleanInitialState();
  localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(clean));
  return clean;
}

function ensureStateExtensions() {
  if (!state.profile || typeof state.profile !== "object") {
    state.profile = { name: "Atleta", weight: "", focus: "", sport: "", notes: "", customFields: [] };
  }
  if (typeof state.profile.avatar !== "string") state.profile.avatar = "";
  if (!state.theme) state.theme = "night";
  if (!state.timerSound) state.timerSound = "beep";
  if (!Array.isArray(state.profile.customFields)) state.profile.customFields = [];
  if (!state.goal || typeof state.goal !== "object") state.goal = { title: "", targetDate: "", targetValue: "", startValue: "" };
  if (!Array.isArray(state.weightLogs)) state.weightLogs = [];
  if (!state.sessionDates || typeof state.sessionDates !== "object") state.sessionDates = {};
  if (!Array.isArray(state.programs)) state.programs = [];
  if (state.lastSyncedAt === undefined) state.lastSyncedAt = null;
  if (state.pendingSync === undefined) state.pendingSync = false;
}

function touchUpdatedAt() {
  state.updatedAt = new Date().toISOString();
  state.pendingSync = true;
}

function saveState() {
  try {
    touchUpdatedAt();
    localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
    if (typeof scheduleGoogleDriveSync === "function") {
      scheduleGoogleDriveSync();
    }
  } catch (e) {
    console.error("Errore salvataggio:", e);
  }
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._hideTimeout);
  t._hideTimeout = setTimeout(() => t.classList.remove("show"), 1900);
}

function getActiveProgram() {
  return state.programs.find(p => p.id === state.activeProgramId) || null;
}

function getViewingProgram() {
  return state.programs.find(p => p.id === viewingProgramId) || getActiveProgram();
}

/* ==================== NAVIGATION & HISTORY ==================== */
function switchToSubView(viewName, pushHistory = true) {
  document.querySelectorAll(".view-section").forEach(el => {
    el.classList.remove("active");
    el.style.display = "none";
  });
  const target = document.getElementById(viewName + "View");
  if (target) {
    target.classList.add("active");
    target.style.display = "block";
  }

  const timerBar = document.getElementById("timerBar");
  const bottomNav = document.getElementById("bottomNavBar");
  if (timerBar) {
    if (viewName === "workout" && !editMode) timerBar.classList.add("visible");
    else timerBar.classList.remove("visible");
  }
  if (bottomNav) {
    bottomNav.style.display = (viewName === "workout") ? "none" : "flex";
  }
  activeView = viewName;
  window.scrollTo(0, 0);

  if (pushHistory && viewName !== "dashboard") {
    try {
      history.pushState({ view: viewName }, "");
    } catch (e) {}
  }
}

window.addEventListener("popstate", () => {
  if (activeView !== "dashboard") {
    editMode = false;
    switchToSubView("dashboard", false);
    renderDashboard();
  }
});

function getSessionDateIso(prog, week, dayId) {
  ensureStateExtensions();
  if (!prog) return todayIso();
  if (!prog.sessionDatesMap || typeof prog.sessionDatesMap !== "object") {
    prog.sessionDatesMap = {};
  }
  const sKey = getSessionKey(week, dayId);
  return prog.sessionDatesMap[sKey] || todayIso();
}

function setSessionDateForCurrent(prog, day, isoDate, showMsg) {
  if (!prog || !day || prog.id !== state.activeProgramId) return;
  ensureStateExtensions();
  const iso = (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) ? isoDate : todayIso();
  const sKey = getSessionKey(prog.currentWeek, day.id);
  if (!prog.sessionDatesMap || typeof prog.sessionDatesMap !== "object") {
    prog.sessionDatesMap = {};
  }
  const prevIso = prog.sessionDatesMap[sKey];
  prog.sessionDatesMap[sKey] = iso;

  const entryKey = `${prog.id}__${sKey}`;
  if (prevIso && prevIso !== iso && Array.isArray(state.sessionDates[prevIso])) {
    state.sessionDates[prevIso] = state.sessionDates[prevIso].filter(item => item.key !== entryKey);
    if (state.sessionDates[prevIso].length === 0) delete state.sessionDates[prevIso];
  }

  if (!Array.isArray(state.sessionDates[iso])) state.sessionDates[iso] = [];
  if (!state.sessionDates[iso].some(item => item.key === entryKey)) {
    state.sessionDates[iso].push({
      key: entryKey,
      programId: prog.id,
      programName: prog.name,
      week: prog.currentWeek,
      dayId: day.id,
      dayName: day.name,
      sessionKey: sKey,
      recordedAt: new Date().toISOString()
    });
  }
  saveState();
  if (showMsg) showToast(`Data seduta: ${formatIsoDateFull(iso)}`);
}

function changeSessionDate(val) {
  const prog = getViewingProgram();
  if (!prog || isReadOnlyMode()) return;
  const day = getCurrentDay(prog);
  if (!day) return;
  setSessionDateForCurrent(prog, day, val, true);
}

function setSessionDateToToday() {
  const prog = getViewingProgram();
  if (!prog || isReadOnlyMode()) return;
  const day = getCurrentDay(prog);
  if (!day) return;
  const iso = todayIso();
  const inp = document.getElementById("sessionDateInput");
  if (inp) inp.value = iso;
  setSessionDateForCurrent(prog, day, iso, true);
}

function saveSessionToCalendar() {
  const prog = getViewingProgram();
  if (!prog || isReadOnlyMode()) return;
  const day = getCurrentDay(prog);
  if (!day) return;
  const inp = document.getElementById("sessionDateInput");
  const iso = (inp && inp.value) ? inp.value : todayIso();
  setSessionDateForCurrent(prog, day, iso, false);
  showToast(`Data seduta salvata (${formatIsoDateFull(iso)})`);
}

function openProgramWorkout(progId) {
  viewingProgramId = progId;
  const prog = getViewingProgram();
  const hasExercises = prog && Array.isArray(prog.days) && prog.days.some(d => Array.isArray(d.exercises) && d.exercises.length > 0);
  editMode = Boolean(prog && prog.status !== "archived" && (prog.status === "draft" || !hasExercises));
  switchToSubView("workout");
  renderWorkoutView();
}

function openProgramWorkoutEdit(progId) {
  viewingProgramId = progId;
  const prog = getViewingProgram();
  if (prog && prog.status === "archived") {
    prog.status = "draft";
  }
  editMode = true;
  clearExForm();
  switchToSubView("workout");
  renderWorkoutView();
}

function openActiveWorkoutFromDash() {
  const act = getActiveProgram();
  if (act) openProgramWorkout(act.id);
  else showToast("Crea o seleziona prima una scheda");
}

function openGoalCalendarView() {
  ensureStateExtensions();
  switchToSubView("goalCalendar");
  renderGoalCalendar();
}

function openChartsView() {
  ensureStateExtensions();
  switchToSubView("charts");
  renderDedicatedCharts();
}

function openWeightHistoryView() {
  ensureStateExtensions();
  switchToSubView("weightHistory");
  const dateInp = document.getElementById("weightLogDate");
  if (dateInp && !dateInp.value) dateInp.value = todayIso();
  renderWeightHistoryPage();
}


const DEFAULT_ICON_ORDER = ["home", "workout", "plans", "new_plan", "weight", "charts", "calendar", "options"];
const ICON_META = {
  home:     { icon: "🏠", label: "Home",      action: "backToDashboard()" },
  workout:  { icon: "🏋️", label: "Allenati",  action: "openActiveWorkoutFromDash()" },
  plans:    { icon: "📋", label: "Schede",    action: "openPlansView(false)" },
  new_plan: { icon: "➕", label: "Nuova",     action: "openPlansView(true)" },
  weight:   { icon: "⚖️", label: "Peso",      action: "openWeightHistoryView()" },
  charts:   { icon: "📈", label: "Grafici",   action: "openChartsView()" },
  calendar: { icon: "📅", label: "Calendario",action: "openGoalCalendarView()" },
  options:  { icon: "⚙️", label: "Opzioni",   action: "openOptionsView()" }
};

function getHiddenIcons() {
  ensureStateExtensions();
  if (!Array.isArray(state.hiddenIcons)) state.hiddenIcons = [];
  return state.hiddenIcons.filter(k => ICON_META[k] && k !== "options");
}

function getIconOrder() {
  ensureStateExtensions();
  const saved = Array.isArray(state.iconOrder) ? state.iconOrder : [];
  const valid = saved.filter(k => ICON_META[k]);
  DEFAULT_ICON_ORDER.forEach(k => { if (!valid.includes(k)) valid.push(k); });
  return valid;
}

function renderIconDock() {
  const row = document.getElementById("iconDockRow");
  if (!row) return;
  const hidden = getHiddenIcons();
  const visible = getIconOrder().filter(k => !hidden.includes(k));
  row.style.gridTemplateColumns = `repeat(${Math.max(1, visible.length)}, 1fr)`;
  row.innerHTML = visible.map(k => {
    const m = ICON_META[k];
    return `<button type="button" class="dock-btn" onclick="${m.action}"><span class="dock-ico">${m.icon}</span><span class="dock-lbl">${m.label}</span></button>`;
  }).join("");
}

function renderIconOrderManager() {
  const list = document.getElementById("iconOrderList");
  if (!list) return;
  const order = getIconOrder();
  const hidden = getHiddenIcons();
  list.innerHTML = order.map((k, idx) => {
    const m = ICON_META[k];
    const isHidden = hidden.includes(k);
    const isOptions = (k === "options");
    return `
      <div class="order-row" style="${isHidden ? 'opacity:0.55;' : ''}">
        <span>${m.icon} <strong>${m.label}</strong>${isHidden ? ' <span style="font-size:11px; color:#94a3b8;">(nascosta)</span>' : ''}</span>
        <div style="display:flex; gap:4px; align-items:center;">
          ${!isOptions ? `<button type="button" class="btn-sm" onclick="toggleIconVisibility('${k}')">${isHidden ? 'Mostra' : 'Nascondi'}</button>` : ''}
          <button type="button" class="btn-sm" ${idx === 0 ? "disabled" : ""} onclick="moveIconOrder(${idx}, -1)">↑</button>
          <button type="button" class="btn-sm" ${idx === order.length - 1 ? "disabled" : ""} onclick="moveIconOrder(${idx}, 1)">↓</button>
        </div>
      </div>
    `;
  }).join("");
}

function toggleIconVisibility(key) {
  if (!ICON_META[key] || key === "options") return;
  const hidden = getHiddenIcons();
  const pos = hidden.indexOf(key);
  if (pos >= 0) {
    hidden.splice(pos, 1);
  } else {
    hidden.push(key);
  }
  state.hiddenIcons = hidden;
  saveState();
  renderIconDock();
  renderIconOrderManager();
}

function moveIconOrder(idx, delta) {
  const order = getIconOrder();
  const target = idx + delta;
  if (target < 0 || target >= order.length) return;
  const tmp = order[idx];
  order[idx] = order[target];
  order[target] = tmp;
  state.iconOrder = order;
  saveState();
  renderIconDock();
  renderIconOrderManager();
}


function openPlansView(openForm) {
  ensureStateExtensions();
  switchToSubView("plans");
  renderDashboard();
  const form = document.getElementById("newPlanForm");
  const btn = document.getElementById("toggleNewPlanBtn");
  const listsSec = document.getElementById("plansListsSection");
  if (openForm) {
    if (listsSec) listsSec.style.display = "none";
    if (form) {
      form.style.display = "flex";
      if (btn) btn.textContent = "Chiudi";
      applyTimerSoundUI();
      renderProgramBuilder();
      form.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } else {
    if (listsSec) listsSec.style.display = "block";
    if (form) form.style.display = "none";
    if (btn) btn.textContent = "+ Nuova Scheda";
  }
}

function openOptionsView() {
  ensureStateExtensions();
  switchToSubView("options");
  applyTheme(getCurrentTheme());
  applyTimerSoundUI();
  renderIconOrderManager();
}

function scrollToPlansSection() {
  const el = document.getElementById("allPlansList");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function openNewPlanFromDock() {
  openPlansView(true);
}

function backToDashboard() {
  editMode = false;
  switchToSubView("dashboard", false);
  renderDashboard();
}

/* ==================== DASHBOARD LOGIC ==================== */
function computeGoalSummary() {
  ensureStateExtensions();
  const g = state.goal || {};
  const title = (g.title || "").trim();
  const targetDate = (g.targetDate || "").trim();
  let daysText = "--";
  let pct = 0;

  if (targetDate) {
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const parts = targetDate.split("-");
    if (parts.length === 3) {
      const goalD = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      const diffDays = Math.ceil((goalD - todayMidnight) / (1000 * 60 * 60 * 24));
      daysText = diffDays >= 0 ? `${diffDays} gg` : "Scaduto";
    }
  }

  const startVal = parseFloat(String(g.startValue || "").replace(",", "."));
  const targetVal = parseFloat(String(g.targetValue || "").replace(",", "."));
  const latestW = getLatestWeightEntry();
  const currVal = latestW ? latestW.weight : parseFloat(String(state.profile.weight || "").replace(",", "."));

  if (!isNaN(startVal) && !isNaN(targetVal) && !isNaN(currVal) && targetVal !== startVal) {
    pct = Math.max(0, Math.min(100, Math.round(((currVal - startVal) / (targetVal - startVal)) * 100)));
  } else if (title && targetDate) {
    pct = 35;
  }

  return {
    hasGoal: Boolean(title || targetDate),
    title: title || "Nessun obiettivo impostato",
    meta: targetDate ? `Data target: ${formatIsoDateFull(targetDate)}` : "Vai su Imposta / Calendario per definire il traguardo",
    daysText,
    pct
  };
}

function formatIsoDateFull(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return "";
  const parts = isoDate.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return isoDate;
}

function renderDashboard() {
  ensureStateExtensions();
  const p = state.profile;
  document.getElementById("profDisplayName").textContent = p.name || "Atleta";
  renderAvatarBox(p.avatar || "", p.name || "Atleta");
  const fEl = document.getElementById("profDisplayFocus"); if (fEl) fEl.textContent = p.focus || "Da impostare";
  const sEl = document.getElementById("profDisplaySport"); if (sEl) sEl.textContent = p.sport || "Da impostare";
  document.getElementById("profDisplayNotes").textContent = p.notes || "";



  const latestW = getLatestWeightEntry();
  const currWeightDisp = latestW ? `${latestW.weight} kg` : (p.weight ? `${p.weight} kg` : "-- kg");
  document.getElementById("dashCurrentWeightVal").textContent = currWeightDisp;
  const todayInp = document.getElementById("todayWeightDateInput");
  if (todayInp) todayInp.value = todayIso();

  renderCustomProfileFieldsDisplay(p.customFields || []);

  const activeProg = getActiveProgram();
  const activeCard = document.getElementById("activeProgramCard");

  if (activeProg) {
    const dur = activeProg.durationWeeks || 6;
    const currW = Math.min(activeProg.currentWeek || 1, dur);
    const daysNames = (activeProg.days || []).map(d => d.name).join(" • ");

    activeCard.innerHTML = `
      <div class="card-header-row">
        <div>
          <div class="section-kicker">Scheda Attuale</div>
          <div class="card-title">${escapeHtml(activeProg.name)}</div>
        </div>
        <span class="badge-progress">Sett. ${currW} / ${dur}</span>
      </div>
      ${daysNames ? `<div class="card-sub">${escapeHtml(daysNames)}</div>` : ""}
      <button class="btn-primary" onclick="openProgramWorkout('${activeProg.id}')">Avvia allenamento</button>
      <div style="display:flex; justify-content:flex-end;">
        <button class="btn-sm" onclick="archiveActiveProgram('${activeProg.id}')">Archivia Scheda</button>
      </div>
    `;
  } else {
    activeCard.innerHTML = `
      <div class="section-kicker">Scheda Attuale</div>
      <div class="card-title">Nessuna scheda attiva</div>
      <div class="card-sub">Crea una nuova scheda, carica un JSON o riattiva una scheda archiviata.</div>
    `;
  }

  const archived = state.programs.filter(pr => pr.id !== state.activeProgramId);
  document.getElementById("historyCountBadge").textContent = String(archived.length);
  const histContainer = document.getElementById("historyList");
  histContainer.innerHTML = "";

  if (archived.length === 0) {
    histContainer.innerHTML = `<div class="card-sub">Nessuna scheda passata in archivio.</div>`;
  } else {
    archived.forEach(prog => {
      const item = document.createElement("div");
      item.className = "history-item";
      item.innerHTML = `
        <div class="card-header-row">
          <div style="min-width:0;">
            <div style="font-weight:700; color:#f8fafc; font-size:15px;">${escapeHtml(prog.name)}</div>
            <div class="card-sub">${prog.durationWeeks || 6} sett. • Dal ${escapeHtml(prog.startDate || "-")} ${prog.endDate ? "al " + escapeHtml(prog.endDate) : ""}</div>
          </div>
        </div>
        <div class="history-actions">
          <button class="btn-sm" onclick="openProgramWorkout('${prog.id}')">Visualizza Dati</button>
          <button class="btn-sm" onclick="reactivateProgram('${prog.id}')">Imposta Attuale</button>
          <button class="btn-danger" onclick="deleteArchivedProgram('${prog.id}')">Elimina</button>
        </div>
      `;
      histContainer.appendChild(item);
    });
  }
  renderIconDock();
  renderAllPlansList();
}

function renderCustomProfileFieldsDisplay(fields) {
  const container = document.getElementById("profCustomFieldsDisplay");
  container.innerHTML = "";
  const valid = (fields || []).filter(f => f && String(f.label || "").trim() && String(f.value || "").trim());
  if (valid.length === 0) {
    container.style.display = "none";
    return;
  }
  container.style.display = "grid";
  valid.forEach(f => {
    const box = document.createElement("div");
    box.className = "custom-field-box";
    box.innerHTML = `
      <div class="custom-field-lbl">${escapeHtml(f.label || "Campo")}</div>
      <div class="custom-field-val">${escapeHtml(f.value || "-")}</div>
    `;
    container.appendChild(box);
  });
}

function renderCustomProfileFieldsEdit(fields) {
  const list = document.getElementById("profCustomFieldsEditList");
  list.innerHTML = "";
  (fields || []).forEach((f, idx) => {
    const row = document.createElement("div");
    row.className = "custom-edit-item";
    row.dataset.index = String(idx);
    row.innerHTML = `
      <input type="text" class="input-dark custom-lbl-input" placeholder="Nome (es. Altezza)" value="${escapeHtml(f.label || "")}" />
      <input type="text" class="input-dark custom-val-input" placeholder="Valore (es. 178 cm)" value="${escapeHtml(f.value || "")}" />
      <button type="button" class="btn-danger" onclick="removeCustomProfileFieldRow(this)">✕</button>
    `;
    list.appendChild(row);
  });
}

function addCustomProfileFieldRow() {
  const list = document.getElementById("profCustomFieldsEditList");
  const row = document.createElement("div");
  row.className = "custom-edit-item";
  row.innerHTML = `
    <input type="text" class="input-dark custom-lbl-input" placeholder="Nome (es. Altra disciplina)" value="" />
    <input type="text" class="input-dark custom-val-input" placeholder="Valore (es. Corsa)" value="" />
    <button type="button" class="btn-danger" onclick="removeCustomProfileFieldRow(this)">✕</button>
  `;
  list.appendChild(row);
}

function removeCustomProfileFieldRow(btnEl) {
  const row = btnEl && btnEl.parentElement;
  if (row) row.remove();
}

function collectCustomProfileFieldsFromForm() {
  const rows = document.querySelectorAll("#profCustomFieldsEditList .custom-edit-item");
  const out = [];
  rows.forEach(r => {
    const lbl = (r.querySelector(".custom-lbl-input")?.value || "").trim();
    const val = (r.querySelector(".custom-val-input")?.value || "").trim();
    if (lbl || val) out.push({ label: lbl || "Campo extra", value: val });
  });
  return out;
}

function toggleProfileEdit() {
  ensureStateExtensions();
  const form = document.getElementById("profileEditForm");
  const summary = document.getElementById("profileSummary");
  const btn = document.getElementById("editProfileBtn");
  const isOpen = form.style.display === "flex";

  if (!isOpen) {
    const latestW = getLatestWeightEntry();
    document.getElementById("profInputName").value = state.profile.name || "";
    document.getElementById("profInputWeight").value = latestW ? String(latestW.weight) : (state.profile.weight || "");
    document.getElementById("profInputFocus").value = state.profile.focus || "";
    document.getElementById("profInputSport").value = state.profile.sport || "";
    document.getElementById("profInputNotes").value = state.profile.notes || "";
    draftAvatar = state.profile.avatar || "";
    updateAvatarPresetButtons();
    renderCustomProfileFieldsEdit(state.profile.customFields || []);
    form.style.display = "flex";
    summary.style.display = "none";
    btn.textContent = "Annulla";
  } else {
    form.style.display = "none";
    summary.style.display = "block";
    btn.textContent = "Modifica Profilo";
  }
}

function saveProfile() {
  ensureStateExtensions();
  const weightStr = document.getElementById("profInputWeight").value.trim().replace(",", ".");
  state.profile.name = document.getElementById("profInputName").value.trim() || "Atleta";
  const fi = document.getElementById("profInputFocus"); if (fi) state.profile.focus = fi.value.trim();
  const si = document.getElementById("profInputSport"); if (si) state.profile.sport = si.value.trim();
  state.profile.notes = document.getElementById("profInputNotes").value.trim();
  state.profile.customFields = collectCustomProfileFieldsFromForm();
  state.profile.avatar = draftAvatar || "";

  if (weightStr === "") {
    const latest = getLatestWeightEntry();
    state.profile.weight = latest ? String(latest.weight) : "";
  } else {
    const parsedW = parseFloat(weightStr);
    if (!isNaN(parsedW) && parsedW > 20 && parsedW < 350) {
      state.profile.weight = String(parsedW);
      upsertWeightForDate(todayIso(), parsedW);
    }
  }

  saveState();
  toggleProfileEdit();
  renderDashboard();
  showToast("Profilo salvato");
}

/* ==================== OBIETTIVO & CALENDARIO ==================== */
function saveMainGoal() {
  ensureStateExtensions();
  const title = document.getElementById("goalTitleInput").value.trim();
  const targetDate = document.getElementById("goalDateInput").value;
  const targetValue = document.getElementById("goalTargetNumInput").value.trim();
  const startValue = document.getElementById("goalStartNumInput").value.trim();

  const hadGoal = Boolean(state.goal?.title || state.goal?.targetDate);
  if (!title && !targetDate && hadGoal && !confirm("Vuoi cancellare l'obiettivo principale attuale?")) {
    return;
  }

  state.goal = { title, targetDate, targetValue, startValue };
  saveState();
  renderGoalCalendar();
  showToast(title || targetDate ? "Obiettivo aggiornato" : "Obiettivo rimosso");
}

function changeCalMonth(delta) {
  calMonth += delta;
  if (calMonth < 0) { calMonth = 11; calYear -= 1; }
  else if (calMonth > 11) { calMonth = 0; calYear += 1; }
  renderGoalCalendar();
}

function hasValidSetMetrics(setObj) {
  if (!setObj) return false;
  const w = parseFloat(String(setObj.weight || "").replace(",", "."));
  const r = parseFloat(String(setObj.reps || "").replace(",", "."));
  return (!isNaN(w) && w > 0) || (!isNaN(r) && r > 0);
}

function collectLoggedDatesMap() {
  const map = {};
  const seenPerDate = {};

  function addEntry(iso, entry) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    if (!map[iso]) map[iso] = [];
    if (!seenPerDate[iso]) seenPerDate[iso] = new Set();
    const key = `${entry.programId || entry.program}__${entry.sessionKey}__${entry.lines.join("|")}`;
    if (seenPerDate[iso].has(key)) return;
    seenPerDate[iso].add(key);
    map[iso].push(entry);
  }

  Object.keys(state.sessionDates || {}).forEach(iso => {
    const list = state.sessionDates[iso] || [];
    list.forEach(rec => {
      const prog = (state.programs || []).find(p => p.id === rec.programId);
      if (!prog) return;
      const sKey = rec.sessionKey || getSessionKey(rec.week || 1, rec.dayId || "day_a");
      const dayLog = (prog.logs && prog.logs[sKey]) || {};
      const lines = [];
      let totalDone = 0;

      Object.keys(dayLog).forEach(exId => {
        const sets = dayLog[exId] || [];
        const doneCount = sets.filter(s => s && s.done && hasValidSetMetrics(s)).length;
        if (doneCount > 0) {
          totalDone += doneCount;
          const exObj = (prog.days || []).flatMap(d => d.exercises || []).find(e => e.id === exId);
          lines.push(`${exObj ? exObj.name : exId}: ${doneCount}/${sets.length} serie`);
        }
      });

      if (totalDone > 0) {
        addEntry(iso, {
          isWorkout: true,
          recordKey: rec.key || `${prog.id}__${sKey}`,
          programId: prog.id,
          program: prog.name,
          sessionKey: sKey,
          week: rec.week || 1,
          dayId: rec.dayId || "day_a",
          dayName: rec.dayName || "Giorno",
          lines: [`Sett. ${rec.week || 1} • ${rec.dayName || "Giorno"}`, ...lines],
          note: (prog.notes && prog.notes[sKey]) || ""
        });
      }
    });
  });

  (state.weightLogs || []).forEach(w => {
    addEntry(w.date, {
      isWorkout: false,
      programId: "weight",
      program: "Peso corporeo",
      sessionKey: "weight",
      lines: [`Rilevazione peso: ${w.weight} kg`],
      note: ""
    });
  });

  return map;
}

function renderGoalCalendar() {
  const monthNames = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
  document.getElementById("calMonthTitle").textContent = `${monthNames[calMonth]} ${calYear}`;

  const grid = document.getElementById("calDaysGrid");
  grid.innerHTML = "";

  const firstDay = new Date(calYear, calMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const loggedMap = collectLoggedDatesMap();

  for (let e = 0; e < startOffset; e++) {
    const emptyCell = document.createElement("div");
    emptyCell.className = "cal-day-btn empty";
    grid.appendChild(emptyCell);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(calMonth + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    const iso = `${calYear}-${mm}-${dd}`;
    const entries = loggedMap[iso] || [];

    const hasWorkout = entries.some(e => e.isWorkout);
    const hasWeight = entries.some(e => e.programId === "weight");
    const hasDayNote = Boolean(getCalendarDayNote(iso).trim());

    let typeClass = "";
    if (hasWorkout && hasWeight) typeClass = " has-both";
    else if (hasWorkout) typeClass = " has-workout";
    else if (hasWeight) typeClass = " has-weight";
    else if (hasDayNote) typeClass = " has-note";

    const icons = [];
    if (hasWorkout) icons.push("🏋️");
    if (hasWeight) icons.push("⚖️");
    if (hasDayNote) icons.push("📝");
    const iconsHtml = icons.length ? `<span class="cal-icons-row">${icons.join("")}</span>` : "";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day-btn" + typeClass + (selectedCalIso === iso ? " selected" : "");
    btn.innerHTML = `<span>${d}</span>${iconsHtml}`;
    btn.onclick = () => {
      selectedCalIso = iso;
      renderGoalCalendar();
      showCalendarDayDetail(iso, entries);
    };
    grid.appendChild(btn);
  }

  if (selectedCalIso && selectedCalIso.startsWith(`${calYear}-${String(calMonth + 1).padStart(2, "0")}`)) {
    showCalendarDayDetail(selectedCalIso, loggedMap[selectedCalIso] || []);
  } else {
    document.getElementById("calDayDetail").classList.add("hidden");
  }
}

function getCalendarDayNote(iso) {
  if (!state.calendarNotes || typeof state.calendarNotes !== "object") state.calendarNotes = {};
  return state.calendarNotes[iso] || "";
}

function saveCalendarDayNote(iso, val) {
  if (!state.calendarNotes || typeof state.calendarNotes !== "object") state.calendarNotes = {};
  const str = String(val || "");
  if (str.trim()) {
    state.calendarNotes[iso] = str;
  } else {
    delete state.calendarNotes[iso];
  }
  saveState();
  // Aggiorna l'icona del giorno senza perdere il focus della textarea
  const grid = document.getElementById("calDaysGrid");
  if (grid && selectedCalIso === iso) {
    const label = document.getElementById("calDayNoteStatus");
    if (label) label.textContent = str.trim() ? "• Salvata" : "";
  }
}
window.saveCalendarDayNote = saveCalendarDayNote;

function showCalendarDayDetail(iso, entries) {
  const box = document.getElementById("calDayDetail");
  box.classList.remove("hidden");
  const curDayNote = getCalendarDayNote(iso);

  const noteBoxHtml = `
    <div style="margin-top:10px; padding-top:8px; border-top:1px dashed #334155;">
      <label class="form-label" for="calDayNoteInput" style="display:flex; justify-content:space-between; align-items:center;">
        <span>Note del giorno (autosalvataggio)</span>
        <span id="calDayNoteStatus" style="font-size:11px; color:#38bdf8;">${curDayNote.trim() ? "• Salvata" : ""}</span>
      </label>
      <textarea id="calDayNoteInput" class="notes-area" style="min-height:68px; margin-top:4px;" placeholder="Scrivi una nota per questo giorno..." oninput="saveCalendarDayNote('${iso}', this.value)" onchange="saveCalendarDayNote('${iso}', this.value)">${escapeHtml(curDayNote)}</textarea>
    </div>
  `;

  if (!entries || entries.length === 0) {
    box.innerHTML = `<strong>${formatIsoDateFull(iso)}</strong><div class="card-sub">Nessuna attività o pesata registrata in questa data.</div>${noteBoxHtml}`;
    return;
  }

  const itemsHtml = entries.map((en, idx) => {
    const icon = en.isWorkout ? "🏋️ " : (en.programId === "weight" ? "⚖️ " : "• ");
    const linesHtml = (en.lines || []).map(l => `<div>• ${escapeHtml(l)}</div>`).join("");
    const noteHtml = en.note ? `<div class="card-sub">Note: ${escapeHtml(en.note)}</div>` : "";
    let controlsHtml = "";

    if (en.isWorkout) {
      const dateInputId = `calMoveDate_${iso}_${idx}`;
      controlsHtml = `
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-top:6px;">
          <input type="date" id="${dateInputId}" class="input-dark" style="max-width:165px; padding:5px 8px; font-size:12px;" value="${escapeHtml(iso)}" />
          <button type="button" class="btn-sm" onclick="moveCalendarWorkoutDate('${iso}', '${escapeHtml(en.programId)}', '${escapeHtml(en.sessionKey)}', '${escapeHtml(en.recordKey)}', '${dateInputId}')">Sposta data</button>
          <button type="button" class="btn-danger" style="padding:5px 9px; font-size:11px;" onclick="deleteCalendarWorkoutEntry('${iso}', '${escapeHtml(en.programId)}', '${escapeHtml(en.sessionKey)}', '${escapeHtml(en.recordKey)}')">Elimina seduta</button>
        </div>
      `;
    }

    return `<div style="margin-top:6px; padding-top:6px; border-top:1px solid #1e293b;"><strong>${icon}${escapeHtml(en.program)}</strong>${linesHtml}${noteHtml}${controlsHtml}</div>`;
  }).join("");

  box.innerHTML = `<strong>Dettaglio ${formatIsoDateFull(iso)}</strong>${itemsHtml}${noteBoxHtml}`;
}

function moveCalendarWorkoutDate(fromIso, programId, sessionKey, recordKey, inputId) {
  const inp = document.getElementById(inputId);
  const newIso = inp ? inp.value : "";
  if (!newIso || !/^\d{4}-\d{2}-\d{2}$/.test(newIso)) {
    showToast("Seleziona una data valida");
    return;
  }
  if (newIso === fromIso) {
    showToast("La data è già quella selezionata");
    return;
  }

  ensureStateExtensions();
  const srcList = state.sessionDates[fromIso] || [];
  const recIndex = srcList.findIndex(r => (r.key || `${r.programId}__${r.sessionKey}`) === recordKey);
  if (recIndex === -1) {
    showToast("Seduta non trovata");
    return;
  }

  const [moved] = srcList.splice(recIndex, 1);
  if (srcList.length === 0) delete state.sessionDates[fromIso];

  moved.recordedAt = new Date().toISOString();
  if (!Array.isArray(state.sessionDates[newIso])) state.sessionDates[newIso] = [];
  if (!state.sessionDates[newIso].some(r => (r.key || `${r.programId}__${r.sessionKey}`) === recordKey)) {
    state.sessionDates[newIso].push(moved);
  }

  const prog = (state.programs || []).find(p => p.id === programId);
  if (prog) {
    if (!prog.sessionDatesMap || typeof prog.sessionDatesMap !== "object") prog.sessionDatesMap = {};
    if (prog.sessionDatesMap[sessionKey] === fromIso || !prog.sessionDatesMap[sessionKey]) {
      prog.sessionDatesMap[sessionKey] = newIso;
    }
  }

  selectedCalIso = newIso;
  const [y, m] = newIso.split("-").map(Number);
  calYear = y;
  calMonth = m - 1;

  saveState();
  renderGoalCalendar();
  showToast(`Seduta spostata al ${formatIsoDateFull(newIso)}`);
}

function deleteCalendarWorkoutEntry(iso, programId, sessionKey, recordKey) {
  if (!confirm("Rimuovere questa seduta dal calendario? (I log delle serie restano nella scheda)")) return;
  ensureStateExtensions();

  if (Array.isArray(state.sessionDates[iso])) {
    state.sessionDates[iso] = state.sessionDates[iso].filter(
      r => (r.key || `${r.programId}__${r.sessionKey}`) !== recordKey
    );
    if (state.sessionDates[iso].length === 0) delete state.sessionDates[iso];
  }

  const prog = (state.programs || []).find(p => p.id === programId);
  if (prog && prog.sessionDatesMap && prog.sessionDatesMap[sessionKey] === iso) {
    delete prog.sessionDatesMap[sessionKey];
  }

  saveState();
  renderGoalCalendar();
  showToast("Seduta rimossa dal calendario");
}

/* ==================== PESO ATTUALE & STORICO PESO ==================== */
function upsertWeightForDate(isoDate, numWeight) {
  ensureStateExtensions();
  const idx = state.weightLogs.findIndex(w => w.date === isoDate);
  if (idx >= 0) state.weightLogs[idx].weight = numWeight;
  else state.weightLogs.push({ id: "wlog_" + Date.now(), date: isoDate, weight: numWeight });
  state.profile.weight = String(numWeight);
}

function saveTodayWeight() {
  const raw = document.getElementById("todayWeightValInput").value.trim();
  const numWeight = parseFloat(raw.replace(",", "."));
  if (isNaN(numWeight) || numWeight <= 20 || numWeight >= 350) {
    showToast("Inserisci un peso valido in kg");
    return;
  }
  upsertWeightForDate(todayIso(), numWeight);
  document.getElementById("todayWeightValInput").value = "";
  saveState();
  renderDashboard();
  showToast("Peso di oggi salvato!");
}

function getSortedWeightLogs() {
  ensureStateExtensions();
  return [...state.weightLogs].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

function getLatestWeightEntry() {
  const sorted = getSortedWeightLogs();
  return sorted.length > 0 ? sorted[sorted.length - 1] : null;
}

function formatIsoDateShort(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return "";
  const parts = isoDate.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return isoDate;
}

function addWeightEntry() {
  const dateVal = document.getElementById("weightLogDate").value;
  const rawWeight = document.getElementById("weightLogValue").value.trim();
  const numWeight = parseFloat(rawWeight.replace(",", "."));
  if (!dateVal) { showToast("Seleziona una data"); return; }
  if (isNaN(numWeight) || numWeight <= 20 || numWeight >= 350) { showToast("Inserisci un peso valido in kg"); return; }
  upsertWeightForDate(dateVal, numWeight);
  document.getElementById("weightLogValue").value = "";
  saveState();
  renderWeightHistoryPage();
  showToast("Pesata salvata!");
}

function deleteWeightEntry(id) {
  ensureStateExtensions();
  state.weightLogs = state.weightLogs.filter(w => w.id !== id);
  const latest = getLatestWeightEntry();
  state.profile.weight = latest ? String(latest.weight) : "";
  saveState();
  renderWeightHistoryPage();
  showToast("Pesata eliminata");
}

function renderWeightHistoryPage() {
  const sorted = getSortedWeightLogs();
  const latest = getLatestWeightEntry();
  document.getElementById("weightLatestBadge").textContent = latest ? `${latest.weight} kg` : "-- kg";
  renderLineChart("weightChartSvg", sorted.map(item => ({ label: formatIsoDateShort(item.date), value: item.weight })), "#38bdf8");

  const listEl = document.getElementById("weightHistoryList");
  listEl.innerHTML = "";
  if (sorted.length === 0) {
    listEl.innerHTML = `<div class="card-sub">Nessuna rilevazione salvata.</div>`;
    return;
  }
  [...sorted].reverse().forEach(entry => {
    const row = document.createElement("div");
    row.className = "weight-log-row";
    row.innerHTML = `
      <span><strong>${escapeHtml(formatIsoDateFull(entry.date))}</strong></span>
      <span style="color:#38bdf8; font-weight:800;">${escapeHtml(String(entry.weight))} kg</span>
      <button type="button" class="btn-danger" style="padding:4px 8px; font-size:11px;" onclick="deleteWeightEntry('${entry.id}')">✕</button>
    `;
    listEl.appendChild(row);
  });
}

/* ==================== GRAFICI DEDICATI ==================== */
function renderLineChart(svgId, points, strokeColor) {
  const svg = document.getElementById(svgId);
  if (!svg) return;
  const W = 360, H = 175, padL = 42, padR = 14, padT = 16, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;

  if (!points || points.length === 0) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" fill="#94a3b8" font-size="12" text-anchor="middle">Nessun dato registrato</text>`;
    return;
  }

  const vals = points.map(p => Number(p.value) || 0);
  let minV = Math.min(...vals), maxV = Math.max(...vals);
  if (minV === maxV) { minV = Math.max(0, minV - 1); maxV = maxV + 1; }
  else { const m = (maxV - minV) * 0.15; minV = Math.max(0, minV - m); maxV = maxV + m; }

  const yFor = v => padT + plotH - ((v - minV) / (maxV - minV)) * plotH;
  const xFor = i => points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;

  let gridHtml = "";
  for (let g = 0; g <= 3; g++) {
    const frac = g / 3;
    const yPos = padT + plotH * (1 - frac);
    const tickVal = minV + (maxV - minV) * frac;
    gridHtml += `<line x1="${padL}" y1="${yPos.toFixed(1)}" x2="${W - padR}" y2="${yPos.toFixed(1)}" stroke="#1e293b" stroke-width="1" />`;
    gridHtml += `<text x="${padL - 5}" y="${(yPos + 3).toFixed(1)}" fill="#94a3b8" font-size="9" text-anchor="end">${tickVal.toFixed(1)}</text>`;
  }

  const coords = points.map((pt, i) => ({ x: xFor(i), y: yFor(Number(pt.value) || 0), label: pt.label }));
  const pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  let dotsHtml = "";
  coords.forEach((c, idx) => {
    dotsHtml += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="${strokeColor}" />`;
    const showLabel = coords.length <= 7 || idx === 0 || idx === coords.length - 1 || idx % Math.ceil(coords.length / 5) === 0;
    if (showLabel) dotsHtml += `<text x="${c.x.toFixed(1)}" y="${H - 8}" fill="#94a3b8" font-size="9" text-anchor="middle">${escapeHtml(c.label)}</text>`;
  });

  svg.innerHTML = `${gridHtml}<path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />${dotsHtml}`;
}

function getProgramMuscleGroups(prog) {
  const set = new Set();
  if (!prog || !Array.isArray(prog.days)) return [];
  prog.days.forEach(d => {
    (d.exercises || []).forEach(ex => {
      const m = (ex.muscle || "").trim();
      if (m) set.add(m);
    });
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}

function computeSessionMetrics(prog, week, day, muscleFilter) {
  if (!prog) return { label: "", volume: 0, maxLoad: 0, intensity: 0, hasData: false };
  const sKey = getSessionKey(week, day.id);
  const dayLogs = (prog.logs && prog.logs[sKey]) ? prog.logs[sKey] : {};
  const filter = (muscleFilter && muscleFilter !== "__all__") ? muscleFilter : null;
  let volume = 0, maxLoad = 0, sumWeight = 0, weightCount = 0;

  (day.exercises || []).forEach(ex => {
    if (filter && (ex.muscle || "").trim() !== filter) return;
    const sets = dayLogs[ex.id] || [];
    sets.forEach(s => {
      const w = parseFloat(String(s.weight || "").replace(",", "."));
      const r = parseFloat(String(s.reps || "").replace(",", "."));
      if (!isNaN(w) && w > 0) {
        if (w > maxLoad) maxLoad = w;
        sumWeight += w;
        weightCount++;
        if (!isNaN(r) && r > 0) volume += w * r;
      }
    });
  });

  return {
    label: `S${week} ${day.name.replace("Giorno ", "G")}`,
    volume: Math.round(volume),
    maxLoad: Number(maxLoad.toFixed(1)),
    intensity: weightCount > 0 ? Number((sumWeight / weightCount).toFixed(1)) : 0,
    hasData: volume > 0 || maxLoad > 0 || weightCount > 0
  };
}

const DAY_PALETTE = ["#38bdf8", "#10b981", "#f59e0b", "#f472b6", "#a78bfa", "#fb7185", "#2dd4bf"];

function renderMultiLineChart(svgId, legendId, daysList, weeksCount, metricKey, muscleFilter) {
  const svg = document.getElementById(svgId);
  const legend = document.getElementById(legendId);
  if (!svg) return;
  const W = 360, H = 175, padL = 42, padR = 14, padT = 16, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;

  if (!daysList || daysList.length === 0 || weeksCount < 1) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" fill="#94a3b8" font-size="12" text-anchor="middle">Nessun dato registrato</text>`;
    if (legend) legend.innerHTML = "";
    return;
  }

  const baseProg = getActiveProgram() || state.programs[0];
  const filter = (muscleFilter && muscleFilter !== "__all__") ? muscleFilter : null;
  const seriesPerDay = daysList.map((day, dIdx) => {
    const color = DAY_PALETTE[dIdx % DAY_PALETTE.length];
    const pts = [];
    for (let w = 1; w <= weeksCount; w++) {
      const m = computeSessionMetrics(baseProg, w, day, filter);
      pts.push({ week: w, label: `S${w}`, value: m[metricKey] || 0, hasData: m.hasData });
    }
    return { dayId: day.id, dayName: day.name, color, pts };
  }).filter(s => !filter || s.pts.some(p => p.hasData));

  const allVals = seriesPerDay.flatMap(s => s.pts.filter(p => p.hasData).map(p => p.value));
  if (allVals.length === 0) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" fill="#94a3b8" font-size="12" text-anchor="middle">Nessun dato registrato</text>`;
    if (legend) legend.innerHTML = "";
    return;
  }

  let minV = Math.min(...allVals), maxV = Math.max(...allVals);
  if (minV === maxV) { minV = Math.max(0, minV - 1); maxV = maxV + 1; }
  else { const m = (maxV - minV) * 0.15; minV = Math.max(0, minV - m); maxV = maxV + m; }

  const yFor = v => padT + plotH - ((v - minV) / (maxV - minV)) * plotH;
  const xFor = i => weeksCount === 1 ? padL + plotW / 2 : padL + (i / (weeksCount - 1)) * plotW;

  let gridHtml = "";
  for (let g = 0; g <= 3; g++) {
    const frac = g / 3;
    const yPos = padT + plotH * (1 - frac);
    const tickVal = minV + (maxV - minV) * frac;
    gridHtml += `<line x1="${padL}" y1="${yPos.toFixed(1)}" x2="${W - padR}" y2="${yPos.toFixed(1)}" stroke="#1e293b" stroke-width="1" />`;
    gridHtml += `<text x="${padL - 5}" y="${(yPos + 3).toFixed(1)}" fill="#94a3b8" font-size="9" text-anchor="end">${tickVal.toFixed(1)}</text>`;
  }
  for (let w = 1; w <= weeksCount; w++) {
    gridHtml += `<text x="${xFor(w - 1).toFixed(1)}" y="${H - 8}" fill="#94a3b8" font-size="9" text-anchor="middle">S${w}</text>`;
  }

  let linesHtml = "";
  seriesPerDay.forEach(s => {
    const activePts = s.pts.filter(p => p.hasData);
    if (activePts.length === 0) return;
    const pathD = activePts.map((p, idx) => `${idx === 0 ? "M" : "L"}${xFor(p.week - 1).toFixed(1)},${yFor(p.value).toFixed(1)}`).join(" ");
    linesHtml += `<path d="${pathD}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
    activePts.forEach(p => { linesHtml += `<circle cx="${xFor(p.week - 1).toFixed(1)}" cy="${yFor(p.value).toFixed(1)}" r="3.5" fill="${s.color}" />`; });
  });

  svg.innerHTML = gridHtml + linesHtml;
  if (legend) {
    legend.innerHTML = seriesPerDay.map(s => `<span><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.dayName)}</span>`).join("");
  }
}

function renderDedicatedCharts() {
  const prog = getActiveProgram() || (state.programs && state.programs[0]);
  const daysList = (prog && Array.isArray(prog.days)) ? prog.days : [];
  const dur = (prog && prog.durationWeeks) ? prog.durationWeeks : 6;

  const filterSel = document.getElementById("chartMuscleFilter");
  let selectedMuscle = "__all__";
  if (filterSel) {
    const prev = filterSel.value || "__all__";
    const muscles = getProgramMuscleGroups(prog);
    filterSel.innerHTML = `<option value="__all__">Totale (tutti i gruppi)</option>` +
      muscles.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
    if (prev !== "__all__" && muscles.includes(prev)) {
      filterSel.value = prev;
    } else {
      filterSel.value = "__all__";
    }
    selectedMuscle = filterSel.value;
  }

  let lastVol = 0, lastLoad = 0, lastInt = 0;
  if (prog && daysList.length > 0) {
    for (let w = dur; w >= 1; w--) {
      for (let d = 0; d < daysList.length; d++) {
        const m = computeSessionMetrics(prog, w, daysList[d], selectedMuscle);
        if (m.hasData) { lastVol = m.volume; lastLoad = m.maxLoad; lastInt = m.intensity; w = 0; break; }
      }
    }
  }

  document.getElementById("chartVolBadge").textContent = `${lastVol} kg·rip`;
  document.getElementById("chartLoadBadge").textContent = `${lastLoad} kg`;
  document.getElementById("chartIntBadge").textContent = `${lastInt} kg`;

  renderMultiLineChart("chartVolumeSvg", "chartVolumeLegend", daysList, dur, "volume", selectedMuscle);
  renderMultiLineChart("chartMaxLoadSvg", "chartMaxLoadLegend", daysList, dur, "maxLoad", selectedMuscle);
  renderMultiLineChart("chartIntensitySvg", "chartIntensityLegend", daysList, dur, "intensity", selectedMuscle);
}

/* ==================== WORKOUT TRACKER LOGIC ==================== */
function isReadOnlyMode() {
  const prog = getViewingProgram();
  if (!prog) return true;
  return String(prog.status || "").toLowerCase() === "archived";
}

function getCurrentDay(prog) {
  let day = prog.days.find(d => d.id === prog.currentDayId);
  if (!day && prog.days.length > 0) { day = prog.days[0]; prog.currentDayId = day.id; }
  return day;
}

function getSessionKey(week, dayId) { return `w${week}_${dayId}`; }

function getExerciseLog(prog, week, dayId, exId, setsCount) {
  const sKey = getSessionKey(week, dayId);
  if (!prog.logs[sKey]) prog.logs[sKey] = {};
  if (!prog.logs[sKey][exId]) prog.logs[sKey][exId] = Array.from({ length: setsCount }, () => ({ weight: "", reps: "", done: false }));
  while (prog.logs[sKey][exId].length < setsCount) prog.logs[sKey][exId].push({ weight: "", reps: "", done: false });
  return prog.logs[sKey][exId];
}

function renderWorkoutView() {
  const prog = getViewingProgram();
  if (!prog) return;
  const readOnly = isReadOnlyMode();

  document.getElementById("readonlyBanner").style.display = readOnly ? "block" : "none";
  document.getElementById("workoutProgramTitle").textContent = prog.name;

  const dur = prog.durationWeeks || 6;
  const weekSel = document.getElementById("weekSelect");
  weekSel.innerHTML = "";
  for (let w = 1; w <= dur; w++) {
    const opt = document.createElement("option");
    opt.value = String(w);
    opt.textContent = `Settimana ${w} di ${dur}`;
    weekSel.appendChild(opt);
  }
  if (prog.currentWeek > dur) prog.currentWeek = dur;
  weekSel.value = String(prog.currentWeek);

  document.getElementById("copyPrevBtn").style.display = (!readOnly && prog.currentWeek > 1) ? "inline-block" : "none";
  document.getElementById("editToggleBtn").style.display = readOnly ? "none" : "inline-block";
  document.getElementById("editToggleBtn").classList.toggle("active", editMode);
  document.getElementById("editToggleBtn").textContent = editMode ? "Fine" : "Modifica";

  const curDay = getCurrentDay(prog);
  const dateInp = document.getElementById("sessionDateInput");
  const todayBtn = document.getElementById("sessionDateTodayBtn");
  const saveCalBtn = document.getElementById("saveSessionCalBtn");
  const dateRow = dateInp ? dateInp.closest(".header-bottom") : null;
  if (dateRow) dateRow.style.display = editMode ? "none" : "flex";
  if (dateInp && curDay) {
    dateInp.value = getSessionDateIso(prog, prog.currentWeek, curDay.id);
    dateInp.disabled = readOnly;
  }
  if (todayBtn) todayBtn.style.display = readOnly ? "none" : "inline-block";
  if (saveCalBtn) saveCalBtn.style.display = readOnly ? "none" : "inline-block";

  const qaWrap = document.getElementById("workoutQuickAddWrap");
  if (qaWrap) qaWrap.style.display = (!editMode && !readOnly) ? "block" : "none";

  renderDayTabs(prog);
  renderEditDayPanel(prog, readOnly);
  renderExercises(prog, readOnly);
  renderSessionNote(prog, readOnly);
  updateProgressBadge(prog);
}

function renderDayTabs(prog) {
  const container = document.getElementById("dayTabs");
  container.innerHTML = "";
  prog.days.forEach(day => {
    const btn = document.createElement("button");
    btn.className = "day-tab" + (day.id === prog.currentDayId ? " active" : "");
    btn.textContent = day.name;
    btn.onclick = () => {
      prog.currentDayId = day.id;
      saveState();
      renderWorkoutView();
    };
    container.appendChild(btn);
  });
}

function renderEditDayPanel(prog, readOnly) {
  const panel = document.getElementById("editDayPanel");
  const addExBox = document.getElementById("addExBox");
  const formCard = document.getElementById("exBuilderFormCard");
  if (!editMode || readOnly) {
    panel.classList.remove("visible");
    if (addExBox) addExBox.style.display = "none";
    if (formCard) formCard.style.display = "none";
    return;
  }
  panel.classList.add("visible");
  if (addExBox) addExBox.style.display = "none";
  if (formCard) formCard.style.display = "flex";
  document.getElementById("editProgramWeeksInput").value = prog.durationWeeks || 6;
  document.getElementById("editProgramNameInput").value = prog.name || "";
  applyTimerSoundUI();

  const list = document.getElementById("dayEditList");
  list.innerHTML = "";
  prog.days.forEach(day => {
    const row = document.createElement("div");
    row.className = "day-edit-row";
    row.innerHTML = `
      <input type="text" class="input-dark" value="${escapeHtml(day.name)}" onchange="renameDay('${day.id}', this.value)" />
      ${prog.days.length > 1 ? `<button class="btn-danger" onclick="deleteDay('${day.id}')">Elimina</button>` : ""}
    `;
    list.appendChild(row);
  });
}

let editingExId = null;

function onExFormMuscleChange(val) {
  const manual = document.getElementById("exFormMuscleManual");
  if (!manual) return;
  if (val === "__manual__") {
    manual.style.display = "block";
    manual.focus();
  } else {
    manual.style.display = "none";
    manual.value = "";
  }
}

function setExFormRestZero() {
  const inp = document.getElementById("exFormRest");
  if (inp) inp.value = "0";
  showToast("Recupero impostato a 0s");
}

function clearExForm() {
  editingExId = null;
  const sel = document.getElementById("exFormMuscleSelect");
  const man = document.getElementById("exFormMuscleManual");
  if (sel) sel.value = "";
  if (man) { man.value = ""; man.style.display = "none"; }
  const n = document.getElementById("exFormName");
  const s = document.getElementById("exFormSets");
  const r = document.getElementById("exFormReps");
  const rest = document.getElementById("exFormRest");
  const note = document.getElementById("exFormNote");
  if (n) n.value = "";
  if (s) s.value = "";
  if (r) r.value = "";
  if (rest) rest.value = "";
  if (note) note.value = "";
  const t = document.getElementById("exBuilderFormTitle");
  const btn = document.getElementById("exBuilderSubmitBtn");
  const cBtn = document.getElementById("exBuilderCancelBtn");
  if (t) t.textContent = "Nuovo Esercizio";
  if (btn) btn.textContent = "Aggiungi esercizio al giorno";
  if (cBtn) cBtn.style.display = "none";
}

function cancelEditExercise() {
  clearExForm();
}

function startEditExercise(exId) {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const ex = day?.exercises?.find(e => e.id === exId);
  if (!ex) return;
  editingExId = ex.id;
  const sel = document.getElementById("exFormMuscleSelect");
  const man = document.getElementById("exFormMuscleManual");
  if (sel && man) {
    const hasOpt = Array.from(sel.options).some(o => o.value === ex.muscle && o.value !== "__manual__");
    if (hasOpt) {
      sel.value = ex.muscle || "";
      man.style.display = "none";
      man.value = "";
    } else if (ex.muscle) {
      sel.value = "__manual__";
      man.style.display = "block";
      man.value = ex.muscle;
    } else {
      sel.value = "";
      man.style.display = "none";
      man.value = "";
    }
  }
  const n = document.getElementById("exFormName");
  const s = document.getElementById("exFormSets");
  const r = document.getElementById("exFormReps");
  const rest = document.getElementById("exFormRest");
  const note = document.getElementById("exFormNote");
  if (n) n.value = ex.name || "";
  if (s) s.value = ex.sets !== undefined && ex.sets !== null ? String(ex.sets) : "";
  if (r) r.value = ex.repsTarget || "";
  if (rest) rest.value = ex.restSec === 0 ? "0" : (ex.restSec ? String(ex.restSec) : "");
  if (note) note.value = ex.note || "";
  const t = document.getElementById("exBuilderFormTitle");
  const btn = document.getElementById("exBuilderSubmitBtn");
  const cBtn = document.getElementById("exBuilderCancelBtn");
  if (t) t.textContent = "Modifica Esercizio";
  if (btn) btn.textContent = "Salva modifiche";
  if (cBtn) cBtn.style.display = "inline-block";
  document.getElementById("exBuilderFormCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function saveExFromForm() {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!prog || !day) return;
  const selVal = document.getElementById("exFormMuscleSelect")?.value || "";
  const manVal = (document.getElementById("exFormMuscleManual")?.value || "").trim();
  const muscle = selVal === "__manual__" ? manVal : selVal;
  const name = (document.getElementById("exFormName")?.value || "").trim();
  if (!name) {
    showToast("Inserisci il nome dell'esercizio");
    return;
  }
  const rawSets = parseInt(document.getElementById("exFormSets")?.value, 10);
  const sets = (!isNaN(rawSets) && rawSets > 0) ? rawSets : 3;
  const repsTarget = (document.getElementById("exFormReps")?.value || "").trim();
  const restStr = (document.getElementById("exFormRest")?.value || "").trim();
  const rawRest = restStr === "" ? 0 : parseInt(restStr, 10);
  const restSec = isNaN(rawRest) ? 0 : Math.max(0, rawRest);
  const note = (document.getElementById("exFormNote")?.value || "").trim();

  if (editingExId) {
    const ex = day.exercises.find(e => e.id === editingExId);
    if (ex) {
      ex.muscle = muscle;
      ex.name = name;
      ex.sets = sets;
      ex.repsTarget = repsTarget;
      ex.restSec = restSec;
      ex.note = note;
    }
    showToast("Esercizio aggiornato");
  } else {
    if (!Array.isArray(day.exercises)) day.exercises = [];
  day.exercises.push({
      id: "ex_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      muscle,
      name,
      sets,
      repsTarget,
      restSec,
      rir: "",
      method: "",
      groupTag: "",
      note
    });
    showToast("Esercizio aggiunto al giorno");
  }

  saveState();
  clearExForm();
  renderExercises(prog, false);
  updateProgressBadge(prog);
}

function moveExercise(exId, delta) {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!day) return;
  const idx = day.exercises.findIndex(e => e.id === exId);
  const next = idx + delta;
  if (idx === -1 || next < 0 || next >= day.exercises.length) return;
  const tmp = day.exercises[idx];
  day.exercises[idx] = day.exercises[next];
  day.exercises[next] = tmp;
  saveState();
  renderExercises(prog, false);
}

function linkSupersetWithNext(exId) {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!day) return;
  const idx = day.exercises.findIndex(e => e.id === exId);
  if (idx === -1 || idx >= day.exercises.length - 1) return;
  const cur = day.exercises[idx];
  const nxt = day.exercises[idx + 1];
  let tag = cur.groupTag || nxt.groupTag;
  if (!tag) {
    const used = new Set(day.exercises.map(e => e.groupTag).filter(Boolean));
    let num = 1;
    while (used.has("SS" + num)) num++;
    tag = "SS" + num;
  }
  cur.groupTag = tag;
  cur.method = "Superserie";
  nxt.groupTag = tag;
  nxt.method = "Superserie";
  saveState();
  renderExercises(prog, false);
  showToast(`Collegati in ${tag}`);
}

function unlinkSuperset(exId) {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!day) return;
  const cur = day.exercises.find(e => e.id === exId);
  if (!cur) return;
  const oldTag = cur.groupTag;
  cur.groupTag = "";
  cur.method = "";
  if (oldTag) {
    const remaining = day.exercises.filter(e => e.groupTag === oldTag);
    if (remaining.length === 1) {
      remaining[0].groupTag = "";
      remaining[0].method = "";
    }
  }
  saveState();
  renderExercises(prog, false);
  showToast("Superserie scollegata");
}

function renderExercises(prog, readOnly) {
  const container = document.getElementById("exercisesList");
  container.innerHTML = "";
  const day = getCurrentDay(prog);
  if (!day) return;

  if (editMode && !readOnly) {
    if (!day.exercises || day.exercises.length === 0) {
      container.innerHTML = `<div class="card-sub" style="text-align:center; padding:8px;">Nessun esercizio in questo giorno. Usa il modulo qui sotto per aggiungerne uno.</div>`;
      return;
    }
    day.exercises.forEach((ex, idx) => {
      const prevEx = idx > 0 ? day.exercises[idx - 1] : null;
      const nextEx = idx < day.exercises.length - 1 ? day.exercises[idx + 1] : null;
      const inSS = Boolean(ex.groupTag);
      if (prevEx && inSS && prevEx.groupTag === ex.groupTag) {
        const conn = document.createElement("div");
        conn.className = "ss-connector";
        conn.textContent = `Superserie ${ex.groupTag}`;
        container.appendChild(conn);
      }

      const card = document.createElement("div");
      card.className = "compact-ex-card" + (inSS ? " ss-group-card" : "");
      const restTxt = ex.restSec === 0 ? "0s (No rec)" : `${ex.restSec}s`;
      card.innerHTML = `
        <div class="compact-ex-top">
          <div style="min-width:0;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              ${ex.muscle ? `<span class="ex-muscle">${escapeHtml(ex.muscle)}</span>` : ""}
              ${inSS ? `<span class="method-pill">${escapeHtml(ex.groupTag)}</span>` : ""}
            </div>
            <div class="ex-name" style="margin-top:2px;">${idx + 1}. ${escapeHtml(ex.name)}</div>
            <div class="card-sub">${ex.sets}x${escapeHtml(ex.repsTarget || "-")} • Rec ${restTxt}${ex.note ? " • " + escapeHtml(ex.note) : ""}</div>
          </div>
          <div style="display:flex; gap:4px; flex-shrink:0;">
            <button type="button" class="btn-sm" ${idx === 0 ? "disabled style='opacity:0.4;'" : ""} onclick="moveExercise('${ex.id}', -1)">↑</button>
            <button type="button" class="btn-sm" ${idx === day.exercises.length - 1 ? "disabled style='opacity:0.4;'" : ""} onclick="moveExercise('${ex.id}', 1)">↓</button>
          </div>
        </div>
        <div class="compact-ex-actions">
          <button type="button" class="btn-sm" onclick="startEditExercise('${ex.id}')">Modifica</button>
          ${nextEx && (!inSS || nextEx.groupTag !== ex.groupTag) ? `<button type="button" class="btn-ss" onclick="linkSupersetWithNext('${ex.id}')">Collega SS con ↓</button>` : ""}
          ${inSS ? `<button type="button" class="btn-ss-unlink" onclick="unlinkSuperset('${ex.id}')">Scollega SS</button>` : ""}
          <button type="button" class="btn-danger" style="padding:5px 9px; font-size:11px; margin-left:auto;" onclick="deleteExercise('${ex.id}')">Elimina</button>
        </div>
      `;
      container.appendChild(card);
    });
    return;
  }

  const prevWeek = prog.currentWeek > 1 ? prog.currentWeek - 1 : null;
  const sKey = getSessionKey(prog.currentWeek, day.id);
  const prevKey = prevWeek ? getSessionKey(prevWeek, day.id) : null;
  if (!prog.variantNames || typeof prog.variantNames !== "object") prog.variantNames = {};
  if (!prog.exerciseNotes || typeof prog.exerciseNotes !== "object") prog.exerciseNotes = {};

  day.exercises.forEach((ex, idx) => {
    const prevEx = idx > 0 ? day.exercises[idx - 1] : null;
    const inSS = Boolean(ex.groupTag);
    if (prevEx && inSS && prevEx.groupTag === ex.groupTag) {
      const conn = document.createElement("div");
      conn.className = "ss-connector";
      conn.textContent = `Superserie ${ex.groupTag}`;
      container.appendChild(conn);
    }

    const setsData = getExerciseLog(prog, prog.currentWeek, day.id, ex.id, ex.sets);
    const prevSetsData = prevWeek ? getExerciseLog(prog, prevWeek, day.id, ex.id, ex.sets) : null;
    const allDone = setsData.slice(0, ex.sets).every(s => s.done);
    const curVariant = (prog.variantNames[sKey] && prog.variantNames[sKey][ex.id]) ? prog.variantNames[sKey][ex.id] : "";
    const prevVariant = (prevKey && prog.variantNames[prevKey] && prog.variantNames[prevKey][ex.id]) ? prog.variantNames[prevKey][ex.id] : "";
    const curExNote = (prog.exerciseNotes[sKey] && prog.exerciseNotes[sKey][ex.id]) ? prog.exerciseNotes[sKey][ex.id] : "";
    const prevExNote = (prevKey && prog.exerciseNotes[prevKey] && prog.exerciseNotes[prevKey][ex.id]) ? prog.exerciseNotes[prevKey][ex.id] : "";
    const effectiveName = curVariant || ex.name;

    const card = document.createElement("div");
    card.className = "ex-card" + (allDone ? " completed" : "") + (inSS ? " ss-group-card" : "");

    let setsHtml = `
      <div class="sets-header-row">
        <span style="width:24px; text-align:center;">Ser</span>
        <span style="flex:1; text-align:center;">Peso (kg)</span>
        <span style="flex:1; text-align:center;">Ripetizioni</span>
        <span style="width:38px; text-align:center;">Ok</span>
      </div>
    `;
    for (let i = 0; i < ex.sets; i++) {
      const s = setsData[i];
      const prevS = prevSetsData && prevSetsData[i] ? prevSetsData[i] : null;
      const wPlaceholder = prevS && prevS.weight ? prevS.weight : "kg";
      const rPlaceholder = prevS && prevS.reps ? prevS.reps : (ex.repsTarget || "rep");
      const disabledAttr = readOnly ? "disabled" : "";
      setsHtml += `
        <div class="set-row ${s.done ? "done" : ""}">
          <div class="set-label">S${i + 1}</div>
          <div class="input-wrap">
            <input type="text" inputmode="decimal" ${disabledAttr} placeholder="${escapeHtml(wPlaceholder)}" value="${escapeHtml(s.weight)}"
              oninput="updateSetField('${ex.id}', ${i}, 'weight', this.value)" />
            <span class="input-unit">kg</span>
          </div>
          <div class="input-wrap">
            <input type="number" inputmode="numeric" ${disabledAttr} placeholder="${escapeHtml(rPlaceholder)}" value="${escapeHtml(s.reps)}"
              oninput="updateSetField('${ex.id}', ${i}, 'reps', this.value)" />
            <span class="input-unit">rep</span>
          </div>
          <button class="check-btn ${s.done ? "checked" : ""}" ${disabledAttr} onclick="toggleSetDone('${ex.id}', ${i}, ${ex.restSec})">✓</button>
        </div>
      `;
    }

    const variantControlHtml = !readOnly ? `
      <div class="ex-variant-row">
        <input type="text" class="ex-inline-name-input" placeholder="Variante seduta (es. manubri, presa inversa)" value="${escapeHtml(curVariant)}" onchange="saveSessionExerciseVariant('${ex.id}', this.value)" />
        ${curVariant ? `<button type="button" class="btn-sm" onclick="clearSessionExerciseVariant('${ex.id}')">Originale</button>` : ""}
      </div>
    ` : "";

    card.innerHTML = `
      <div class="ex-header">
        <div class="ex-tag-row">
          <span class="ex-muscle">${escapeHtml(ex.muscle || "")}</span>
          <span class="ex-meta-pill">${ex.sets}x${escapeHtml(ex.repsTarget || "-")} • Rec ${ex.restSec === 0 ? "0s (No rec)" : (ex.restSec + "s")}</span>
        </div>
        <div class="ex-name">${escapeHtml(effectiveName)}${inSS ? ` <span class="method-pill">SS ${escapeHtml(ex.groupTag)}</span>` : ""}${curVariant ? ` <span class="ex-variant-pill">Variante</span>` : ""}</div>
        <div class="ex-orig-sub">Originale scheda: <strong>${escapeHtml(ex.name)}</strong>${prevVariant ? ` • Ultima volta: <span style="color:#fbbf24;">${escapeHtml(prevVariant)}</span>` : ""}</div>
        ${variantControlHtml}
        ${ex.note ? `<div class="ex-note">${escapeHtml(ex.note)}</div>` : ""}
      </div>
      <div class="sets-container">${setsHtml}</div>
      <div class="ex-session-note-wrap">
        <label class="ex-session-note-label">Nota esercizio (autosalvataggio)${curExNote.trim() ? " • Salvata" : ""}</label>
        ${prevExNote ? `<div class="ex-prev-note-hint">Sett. prec.: ${escapeHtml(prevExNote)}</div>` : ""}
        <textarea class="ex-session-note-input" placeholder="Sensazioni, presa, fermo, fastidi su questo esercizio..." ${readOnly ? "disabled" : ""} oninput="saveSessionExerciseNote('${ex.id}', this.value)" onchange="saveSessionExerciseNote('${ex.id}', this.value)">${escapeHtml(curExNote)}</textarea>
      </div>
    `;
    container.appendChild(card);
  });
}

function updateSetField(exId, setIdx, field, value) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const ex = day?.exercises.find(e => e.id === exId);
  if (!day || !ex) return;
  const sets = getExerciseLog(prog, prog.currentWeek, day.id, ex.id, ex.sets);
  if (!sets[setIdx]) return;
  sets[setIdx][field] = value;
  saveState();
}

function toggleSetDone(exId, setIdx, restSec) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const ex = day?.exercises.find(e => e.id === exId);
  if (!day || !ex) return;
  const sets = getExerciseLog(prog, prog.currentWeek, day.id, ex.id, ex.sets);
  const setObj = sets[setIdx];
  if (!setObj) return;

  if (!setObj.done && !hasValidSetMetrics(setObj)) {
    showToast("Inserisci kg o ripetizioni prima di spuntare");
    return;
  }

  setObj.done = !setObj.done;
  if (setObj.done && prog.id === state.activeProgramId) {
    const iso = getSessionDateIso(prog, prog.currentWeek, day.id);
    setSessionDateForCurrent(prog, day, iso, false);
  }
  saveState();
  renderExercises(prog, false);
  updateProgressBadge(prog);
  if (setObj.done) startTimerWithSeconds(restSec || 90);
}

function updateProgressBadge(prog) {
  const day = getCurrentDay(prog);
  if (!day) return;
  let total = 0, done = 0;
  day.exercises.forEach(ex => {
    const setsData = getExerciseLog(prog, prog.currentWeek, day.id, ex.id, ex.sets);
    for (let i = 0; i < ex.sets; i++) { total++; if (setsData[i] && setsData[i].done) done++; }
  });
  document.getElementById("progressBadge").textContent = `${done} / ${total} serie`;
}

function changeWeek(weekVal) {
  const prog = getViewingProgram();
  prog.currentWeek = parseInt(weekVal, 10) || 1;
  saveState();
  renderWorkoutView();
}

function copyPreviousWeek() {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  if (prog.currentWeek <= 1) return;
  const day = getCurrentDay(prog);
  const prevKey = getSessionKey(prog.currentWeek - 1, day.id);
  const currKey = getSessionKey(prog.currentWeek, day.id);
  if (!prog.logs[prevKey]) { showToast("Nessun dato nella settimana precedente"); return; }
  if (!prog.logs[currKey]) prog.logs[currKey] = {};
  day.exercises.forEach(ex => {
    const prevSets = prog.logs[prevKey][ex.id];
    if (prevSets) prog.logs[currKey][ex.id] = prevSets.map(s => ({ weight: s.weight || "", reps: s.reps || "", done: false }));
  });
  saveState();
  renderWorkoutView();
  showToast("Carichi copiati da Sett. " + (prog.currentWeek - 1));
}

function toggleEditMode() {
  if (isReadOnlyMode()) return;
  editMode = !editMode;
  renderWorkoutView();
}

function updateProgramDuration(val) {
  const prog = getViewingProgram();
  const weeks = Math.max(1, Math.min(52, parseInt(val, 10) || 6));
  prog.durationWeeks = weeks;
  if (prog.currentWeek > weeks) prog.currentWeek = weeks;
  saveState();
  renderWorkoutView();
  showToast(`Durata impostata a ${weeks} settimane`);
}

function updateProgramName(val) {
  const trimmed = val.trim();
  if (!trimmed) return;
  const prog = getViewingProgram();
  prog.name = trimmed;
  saveState();
  document.getElementById("workoutProgramTitle").textContent = trimmed;
}

function renameDay(dayId, newName) {
  const trimmed = newName.trim();
  if (!trimmed) return;
  const prog = getViewingProgram();
  const day = prog.days.find(d => d.id === dayId);
  if (day) { day.name = trimmed; saveState(); renderDayTabs(prog); }
}

function addNewDay() {
  const prog = getViewingProgram();
  const newId = "day_" + Date.now();
  const num = prog.days.length + 1;
  prog.days.push({
    id: newId, name: `Giorno ${num}`, subtitle: "Personalizzato",
    exercises: [{ id: "ex_" + Date.now(), muscle: "Spalle / Braccia", name: "Nuovo Esercizio", sets: 3, repsTarget: "10-12", restSec: 75, rir: "1-2", note: "" }]
  });
  prog.currentDayId = newId;
  saveState();
  renderWorkoutView();
  showToast("Nuovo giorno aggiunto");
}

function deleteDay(dayId) {
  const prog = getViewingProgram();
  if (!prog || prog.days.length <= 1) {
    showToast("Deve restare almeno un giorno");
    return;
  }
  const target = prog.days.find(d => d.id === dayId);
  if (!target || !confirm(`Eliminare "${target.name}" e i relativi log di questa scheda?`)) return;

  prog.days = prog.days.filter(d => d.id !== dayId);
  if (prog.currentDayId === dayId) prog.currentDayId = prog.days[0].id;

  const suffix = `_${dayId}`;
  ["logs", "notes", "sessionDatesMap", "variantNames", "exerciseNotes"].forEach(bucket => {
    if (prog[bucket] && typeof prog[bucket] === "object") {
      Object.keys(prog[bucket]).forEach(k => {
        if (k.endsWith(suffix)) delete prog[bucket][k];
      });
    }
  });
  if (state.sessionDates && typeof state.sessionDates === "object") {
    Object.keys(state.sessionDates).forEach(iso => {
      state.sessionDates[iso] = (state.sessionDates[iso] || []).filter(
        rec => !(rec.programId === prog.id && rec.dayId === dayId)
      );
      if (state.sessionDates[iso].length === 0) delete state.sessionDates[iso];
    });
  }

  saveState();
  renderWorkoutView();
  showToast(`Giorno "${target.name}" eliminato`);
}

function updateExerciseMeta(exId, field, value) {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const ex = day.exercises.find(e => e.id === exId);
  if (ex) { ex[field] = value; saveState(); renderWorkoutView(); }
}

function addExerciseToCurrentDay() {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  day.exercises.push({ id: "ex_" + Date.now(), muscle: "Distretto", name: "Nuovo Esercizio", sets: 3, repsTarget: "10-12", restSec: 75, rir: "1-2", note: "" });
  saveState();
  renderWorkoutView();
  showToast("Esercizio aggiunto");
}

function deleteExercise(exId) {
  if (!confirm("Eliminare questo esercizio dalla scheda?")) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  day.exercises = day.exercises.filter(e => e.id !== exId);
  saveState();
  renderWorkoutView();
  showToast("Esercizio rimosso");
}

function renderSessionNote(prog, readOnly) {
  const day = getCurrentDay(prog);
  const sKey = getSessionKey(prog.currentWeek, day.id);
  const area = document.getElementById("sessionNotes");
  area.value = prog.notes[sKey] || "";
  area.disabled = readOnly;
}

function saveSessionNote(val) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const sKey = getSessionKey(prog.currentWeek, day.id);
  prog.notes[sKey] = val;
  saveState();
}

function saveSessionExerciseVariant(exId, val) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  const sKey = getSessionKey(prog.currentWeek, day.id);
  if (!prog.variantNames || typeof prog.variantNames !== "object") prog.variantNames = {};
  if (!prog.variantNames[sKey] || typeof prog.variantNames[sKey] !== "object") prog.variantNames[sKey] = {};
  const trimmed = String(val || "").trim();
  if (trimmed && trimmed !== day.exercises.find(e => e.id === exId)?.name) {
    prog.variantNames[sKey][exId] = trimmed;
    showToast("Variante salvata per questa seduta");
  } else {
    delete prog.variantNames[sKey][exId];
    if (Object.keys(prog.variantNames[sKey]).length === 0) delete prog.variantNames[sKey];
    showToast("Ripristinato nome originale");
  }
  saveState();
  renderExercises(prog, false);
}

function clearSessionExerciseVariant(exId) { saveSessionExerciseVariant(exId, ""); }

function saveSessionExerciseNote(exId, val) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!prog || !day) return;
  const sKey = getSessionKey(prog.currentWeek, day.id);
  if (!prog.exerciseNotes || typeof prog.exerciseNotes !== "object") prog.exerciseNotes = {};
  if (!prog.exerciseNotes[sKey] || typeof prog.exerciseNotes[sKey] !== "object") prog.exerciseNotes[sKey] = {};
  const str = String(val || "");
  if (str.trim()) {
    prog.exerciseNotes[sKey][exId] = str;
  } else {
    delete prog.exerciseNotes[sKey][exId];
    if (Object.keys(prog.exerciseNotes[sKey]).length === 0) delete prog.exerciseNotes[sKey];
  }
  saveState();
}

function toggleWorkoutQuickAdd() {
  const form = document.getElementById("workoutQuickAddForm");
  const btn = document.getElementById("workoutQuickAddToggleBtn");
  if (!form) return;
  const computedDisplay = window.getComputedStyle ? window.getComputedStyle(form).display : form.style.display;
  const isOpen = form.style.display === "flex" || (!form.style.display && computedDisplay === "flex");
  form.style.display = isOpen ? "none" : "flex";
  if (btn) btn.style.display = isOpen ? "block" : "none";
  if (!isOpen) {
    const nameEl = document.getElementById("qaExName");
    if (nameEl) nameEl.focus();
  }
}
window.toggleWorkoutQuickAdd = toggleWorkoutQuickAdd;

function saveWorkoutQuickAddExercise() {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!prog || !day) return;

  const name = (document.getElementById("qaExName")?.value || "").trim();
  if (!name) {
    showToast("Inserisci il nome dell'esercizio");
    return;
  }
  const muscle = (document.getElementById("qaExMuscle")?.value || "").trim();
  const rawSets = parseInt(document.getElementById("qaExSets")?.value, 10);
  const sets = (!isNaN(rawSets) && rawSets > 0) ? Math.min(15, rawSets) : 3;
  const repsTarget = (document.getElementById("qaExReps")?.value || "").trim();
  const restStr = (document.getElementById("qaExRest")?.value || "").trim();
  const rawRest = restStr === "" ? 90 : parseInt(restStr, 10);
  const restSec = isNaN(rawRest) ? 90 : Math.max(0, rawRest);
  const note = (document.getElementById("qaExNote")?.value || "").trim();

  day.exercises.push({
    id: "ex_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
    muscle,
    name,
    sets,
    repsTarget,
    restSec,
    rir: "",
    method: "",
    groupTag: "",
    note
  });

  saveState();
  // Reset quick add form
  if (document.getElementById("qaExName")) document.getElementById("qaExName").value = "";
  if (document.getElementById("qaExMuscle")) document.getElementById("qaExMuscle").value = "";
  if (document.getElementById("qaExSets")) document.getElementById("qaExSets").value = "3";
  if (document.getElementById("qaExReps")) document.getElementById("qaExReps").value = "";
  if (document.getElementById("qaExRest")) document.getElementById("qaExRest").value = "90";
  if (document.getElementById("qaExNote")) document.getElementById("qaExNote").value = "";
  toggleWorkoutQuickAdd();
  renderWorkoutView();
  showToast("Esercizio aggiunto alla seduta!");
}
window.saveWorkoutQuickAddExercise = saveWorkoutQuickAddExercise;
window.saveSessionExerciseNote = saveSessionExerciseNote;

/* ==================== BACKUP & RESTORE ==================== */
function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup_atleta_schede_${todayFormatted().replace(/\//g, "-")}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normalizeImportedData(raw) {
  if (!raw || typeof raw !== "object") return null;

  if (Array.isArray(raw.programs) && raw.programs.length > 0) {
    const mergedProfile = Object.assign({ name: "Atleta", weight: "", focus: "", sport: "", notes: "", customFields: [] }, raw.profile || {}, {
      customFields: Array.isArray(raw.profile?.customFields) ? raw.profile.customFields : []
    });
    const normalizedPrograms = raw.programs.map((p, idx) => ({
      id: p.id || ("prog_imp_" + idx + "_" + Date.now()),
      name: p.name || ("Scheda " + (idx + 1)),
      goal: p.goal || "",
      durationWeeks: Math.max(1, Math.min(52, parseInt(p.durationWeeks, 10) || 6)),
      startDate: p.startDate || todayFormatted(),
      endDate: p.endDate || null,
      status: p.status || "active",
      currentWeek: parseInt(p.currentWeek, 10) || 1,
      currentDayId: p.currentDayId || (Array.isArray(p.days) && p.days[0] ? p.days[0].id : "day_a"),
      days: Array.isArray(p.days) && p.days.length > 0 ? p.days : JSON.parse(JSON.stringify(DEFAULT_DAYS)),
      logs: (p.logs && typeof p.logs === "object") ? p.logs : {},
      notes: (p.notes && typeof p.notes === "object") ? p.notes : {},
      sessionDatesMap: (p.sessionDatesMap && typeof p.sessionDatesMap === "object") ? p.sessionDatesMap : {},
      variantNames: (p.variantNames && typeof p.variantNames === "object") ? p.variantNames : {},
      exerciseNotes: (p.exerciseNotes && typeof p.exerciseNotes === "object") ? p.exerciseNotes : {}
    }));

    let activeId = raw.activeProgramId;
    if (activeId !== null && !normalizedPrograms.some(p => p.id === activeId)) activeId = normalizedPrograms[0].id;
    if (activeId === undefined) activeId = normalizedPrograms[0].id;

    return {
      updatedAt: raw.updatedAt || new Date().toISOString(),
      lastSyncedAt: raw.lastSyncedAt || null,
      pendingSync: Boolean(raw.pendingSync),
      timerSound: raw.timerSound || "beep",
      profile: mergedProfile,
      goal: Object.assign({ title: "", targetDate: "", targetValue: "", startValue: "" }, raw.goal || {}),
      weightLogs: Array.isArray(raw.weightLogs) ? raw.weightLogs : [],
      sessionDates: (raw.sessionDates && typeof raw.sessionDates === "object") ? raw.sessionDates : {},
      activeProgramId: activeId,
      programs: normalizedPrograms
    };
  }
  return null;
}

function applyImportedText(rawText) {
  let text = String(rawText || "").trim();
  if (!text) { showToast("Nessun testo da importare"); return; }
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const parsed = JSON.parse(text);
  const normalized = normalizeImportedData(parsed);
  if (normalized) {
    state = normalized;
    saveState();
    applyTheme(getCurrentTheme());
    applyTimerSoundUI();
    renderDashboard();
    showToast("Backup ripristinato!");
  } else {
    showToast("Formato backup non riconosciuto");
  }
}

function importBackup(event) {
  const inputEl = event && event.target ? event.target : document.getElementById("importFile");
  const file = inputEl && inputEl.files ? inputEl.files[0] : null;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try { applyImportedText(e.target.result || ""); }
    catch (err) { console.error("Errore importazione backup:", err); showToast("Errore lettura file JSON"); }
    finally { if (inputEl) inputEl.value = ""; }
  };
  reader.readAsText(file, "UTF-8");
}

/* ==================== TIMER & SUONI ==================== */
function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function updateTimerUI() {
  const tb = document.getElementById("timerBar");
  if (tb && (activeView !== "workout" || editMode)) { tb.classList.remove("visible"); }
  const disp = document.getElementById("timerDisplay");
  const btn = document.getElementById("timerToggleBtn");
  disp.textContent = formatTime(timerSeconds);
  disp.classList.toggle("running", timerRunning && timerSeconds > 0);
  disp.classList.toggle("finished", timerSeconds === 0);
  btn.textContent = timerRunning ? "Pausa" : "Avvia";
}

function setTimerSound(soundName) {
  ensureStateExtensions();
  const valid = ["beep", "double", "bell", "silent"];
  state.timerSound = valid.includes(soundName) ? soundName : "beep";
  saveState();
  applyTimerSoundUI();
  playBeep();
  showToast("Suono timer aggiornato");
}

function applyTimerSoundUI() {
  ensureStateExtensions();
  const val = state.timerSound || "beep";
  const selCreate = document.getElementById("newPlanTimerSound");
  if (selCreate) selCreate.value = val;
  const selEdit = document.getElementById("editProgramTimerSound");
  if (selEdit) selEdit.value = val;
  const selOpt = document.getElementById("optionsTimerSound");
  if (selOpt) selOpt.value = val;
  const vt = document.getElementById("appVersionFooterText");
  if (vt) vt.textContent = APP_VERSION;
}

function playTone(ctx, freq, startOffset, duration, type = "sine", vol = 0.16) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(vol, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration);
}

function playBeep() {
  ensureStateExtensions();
  const mode = state.timerSound || "beep";
  if (mode === "silent") return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume();

    if (mode === "beep") {
      playTone(ctx, 880, 0, 0.25, "sine", 0.16);
    } else if (mode === "double") {
      playTone(ctx, 880, 0, 0.14, "square", 0.12);
      playTone(ctx, 1175, 0.20, 0.16, "square", 0.12);
    } else if (mode === "bell") {
      playTone(ctx, 1046.5, 0, 0.65, "triangle", 0.22);
      playTone(ctx, 2093, 0, 0.45, "sine", 0.10);
    }
  } catch (e) {}
}

function startTimerWithSeconds(sec) {
  clearInterval(timerInterval);
  timerSeconds = sec;
  timerRunning = true;
  updateTimerUI();
  timerInterval = setInterval(() => {
    if (timerSeconds > 0) {
      timerSeconds--;
      updateTimerUI();
      if (timerSeconds === 0) {
        timerRunning = false;
        clearInterval(timerInterval);
        updateTimerUI();
        playBeep();
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        showToast("Recupero terminato!");
      }
    }
  }, 1000);
}

function toggleTimer() {
  if (timerRunning) { clearInterval(timerInterval); timerRunning = false; updateTimerUI(); }
  else { if (timerSeconds === 0) timerSeconds = 90; startTimerWithSeconds(timerSeconds); }
}

function adjustTimer(delta) { timerSeconds = Math.max(0, timerSeconds + delta); updateTimerUI(); }

let draftAvatar = "";

function getCurrentTheme() { ensureStateExtensions(); return state.theme || "night"; }

function applyTheme(themeName) {
  const norm = (themeName === "google") ? "day" : themeName;
  const valid = ["night", "steel", "amber", "crimson", "day"].includes(norm) ? norm : "night";
  document.body.classList.remove("theme-steel", "theme-amber", "theme-crimson", "theme-day");
  if (valid === "steel") document.body.classList.add("theme-steel");
  if (valid === "amber") document.body.classList.add("theme-amber");
  if (valid === "crimson") document.body.classList.add("theme-crimson");
  if (valid === "day") document.body.classList.add("theme-day");
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const colorMap = { night: "#0f172a", steel: "#0b0e11", amber: "#140f1e", crimson: "#26292e", day: "#f8f9fa" };
    metaTheme.setAttribute("content", colorMap[valid] || "#0f172a");
  }
  ["night", "steel", "amber", "crimson", "day"].forEach(t => {
    const btn = document.getElementById("themeBtn-" + t);
    if (btn) btn.classList.toggle("active", t === valid);
  });
}

function setTheme(themeName) {
  ensureStateExtensions();
  state.theme = ["night", "steel", "amber", "crimson", "day"].includes(themeName) ? themeName : "night";
  saveState();
  applyTheme(state.theme);
  showToast("Tema aggiornato");
}

function renderAvatarBox(avatarVal, nameVal) {
  const box = document.getElementById("profAvatarBox");
  if (!box) return;
  if (avatarVal && avatarVal.startsWith("data:image/")) box.innerHTML = `<img src="${escapeHtml(avatarVal)}" alt="Avatar" />`;
  else if (avatarVal && avatarVal.startsWith("avatar:")) box.textContent = avatarVal.slice(7);
  else box.textContent = (nameVal || "AT").trim().split(/\s+/).map(s => s[0]).join("").slice(0, 2).toUpperCase() || "AT";
}

function updateAvatarPresetButtons() {
  document.querySelectorAll(".avatar-preset-btn").forEach(btn => btn.classList.toggle("active", btn.dataset.preset === draftAvatar));
}

function selectAvatarPreset(preset) { draftAvatar = preset; updateAvatarPresetButtons(); renderAvatarBox(draftAvatar, document.getElementById("profInputName")?.value || state.profile.name); }
function clearAvatar() { draftAvatar = ""; updateAvatarPresetButtons(); renderAvatarBox("", document.getElementById("profInputName")?.value || state.profile.name); }

function handleAvatarFile(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement("canvas");
      const size = 160;
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      const minSide = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, size, size);
      draftAvatar = canvas.toDataURL("image/jpeg", 0.82);
      updateAvatarPresetButtons();
      renderAvatarBox(draftAvatar, document.getElementById("profInputName")?.value || state.profile.name);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
  event.target.value = "";
}

const verEl = document.getElementById("appVersionBadge");
if (verEl) verEl.textContent = APP_VERSION;

applyTheme(getCurrentTheme());
applyTimerSoundUI();
renderDashboard();
renderIconDock();
updateTimerUI();

if ("serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.protocol === "http:")) {
  window.addEventListener("load", function() {
    navigator.serviceWorker.register("./sw.js").catch(function(err) { console.log("SW info:", err); });
  });
}

const MUSCLE_GROUPS = [
  "Petto",
  "Dorso",
  "Spalle",
  "Deltoidi posteriori",
  "Bicipiti",
  "Tricipiti",
  "Quadricipiti",
  "Femorali",
  "Glutei",
  "Polpacci",
  "Core / Addome",
  "Full Body"
];

const TRAINING_METHODS = [
  { value: "", label: "Metodo: Standard" },
  { value: "Superserie", label: "Superserie" },
  { value: "Dropset", label: "Dropset" },
  { value: "Rest-Pause", label: "Rest-Pause" },
  { value: "Cluster", label: "Cluster" },
  { value: "Myo-Reps", label: "Myo-Reps" },
  { value: "EMOM / Circuito", label: "EMOM / Circuito" }
];

let draftProgramBuilder = {
  days: [
    { id: "bday_1", name: "Giorno A", exercises: [] }
  ]
};

function buildMuscleOptionsHtml(selectedVal) {
  const sel = selectedVal || "";
  const opts = [`<option value="">Distretto muscolare...</option>`];
  MUSCLE_GROUPS.forEach(m => {
    const active = m === sel ? " selected" : "";
    opts.push(`<option value="${escapeHtml(m)}"${active}>${escapeHtml(m)}</option>`);
  });
  if (sel && !MUSCLE_GROUPS.includes(sel)) {
    opts.push(`<option value="${escapeHtml(sel)}" selected>${escapeHtml(sel)}</option>`);
  }
  return opts.join("");
}

function buildMethodOptionsHtml(selectedVal) {
  const sel = selectedVal || "";
  return TRAINING_METHODS.map(m => {
    const active = m.value === sel ? " selected" : "";
    return `<option value="${escapeHtml(m.value)}"${active}>${escapeHtml(m.label)}</option>`;
  }).join("");
}

function applyPlanTemplateToBuilder(tpl) {
  if (tpl === "clone_current") {
    const cur = getActiveProgram() || state.programs[0];
    if (cur && Array.isArray(cur.days) && cur.days.length > 0) {
      draftProgramBuilder.days = cur.days.map((d, dIdx) => ({
        id: "bday_" + Date.now() + "_" + dIdx,
        name: d.name || `Giorno ${dIdx + 1}`,
        exercises: (d.exercises || []).map((ex, eIdx) => ({
          id: "bex_" + Date.now() + "_" + dIdx + "_" + eIdx,
          muscle: ex.muscle || "",
          name: ex.name || "",
          sets: ex.sets || "",
          repsTarget: ex.repsTarget || "",
          restSec: ex.restSec === 0 ? 0 : (ex.restSec || ""),
          rir: ex.rir || "",
          method: ex.method || "",
          groupTag: ex.groupTag || "",
          note: ex.note || ""
        }))
      }));
      renderProgramBuilder();
      return;
    }
  }
  const count = tpl === "empty_3" ? 3 : (tpl === "empty_2" ? 2 : 1);
  const labels = ["A", "B", "C", "D", "E"];
  draftProgramBuilder.days = Array.from({ length: count }, (_, idx) => ({
    id: "bday_" + Date.now() + "_" + idx,
    name: `Giorno ${labels[idx] || (idx + 1)}`,
    exercises: []
  }));
  renderProgramBuilder();
}

function addBuilderDay() {
  const idx = draftProgramBuilder.days.length;
  if (idx >= 14) {
    showToast("Massimo 14 giorni");
    return;
  }
  const doubleSplit = Boolean(document.getElementById("newPlanDoubleSplit")?.checked);
  draftProgramBuilder.days.push({
    id: "bday_" + Date.now() + "_" + idx,
    name: buildDaySlotLabel(idx, doubleSplit),
    exercises: []
  });
  const selDays = document.getElementById("newPlanDaysCount");
  if (selDays) selDays.value = String(draftProgramBuilder.days.length);
  renderProgramBuilder();
}

function removeBuilderDay(dayIdx) {
  if (draftProgramBuilder.days.length <= 1) {
    showToast("Deve restare almeno un giorno");
    return;
  }
  draftProgramBuilder.days.splice(dayIdx, 1);
  renderProgramBuilder();
}

function addBuilderExercise(dayIdx) {
  const day = draftProgramBuilder.days[dayIdx];
  if (!day) return;
  day.exercises.push({
    id: "bex_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    muscle: "",
    name: "",
    sets: "",
    repsTarget: "",
    restSec: "",
    rir: "",
    method: "",
    groupTag: "",
    note: ""
  });
  renderProgramBuilder();
}

function removeBuilderExercise(dayIdx, exIdx) {
  const day = draftProgramBuilder.days[dayIdx];
  if (!day) return;
  day.exercises.splice(exIdx, 1);
  renderProgramBuilder();
}

function updateBuilderDayName(dayIdx, val) {
  if (draftProgramBuilder.days[dayIdx]) draftProgramBuilder.days[dayIdx].name = val;
}

function updateBuilderExerciseField(dayIdx, exIdx, field, val) {
  const ex = draftProgramBuilder.days[dayIdx]?.exercises?.[exIdx];
  if (ex) ex[field] = val;
}

function zeroBuilderRest(dayIdx, exIdx) {
  const ex = draftProgramBuilder.days[dayIdx]?.exercises?.[exIdx];
  if (!ex) return;
  ex.restSec = 0;
  renderProgramBuilder();
  showToast("Recupero azzerato (0s)");
}


function toggleBuilderDays() {
  const c = document.getElementById("builderDaysContainer");
  const btn = document.getElementById("toggleBuilderDaysBtn");
  if (!c) return;
  const open = c.style.display === "flex";
  c.style.display = open ? "none" : "flex";
  if (btn) btn.textContent = open ? "Mostra giorni ed esercizi" : "Nascondi giorni ed esercizi";
  if (!open) renderProgramBuilder();
}

function renderProgramBuilder() {
  const container = document.getElementById("builderDaysContainer");
  if (!container) return;
  container.innerHTML = "";

  draftProgramBuilder.days.forEach((day, dIdx) => {
    const dayEl = document.createElement("div");
    dayEl.className = "builder-day-card";

    const exHtml = (day.exercises || []).map((ex, eIdx) => {
      const restVal = ex.restSec === 0 ? "0" : (ex.restSec || "");
      return `
        <div class="builder-ex-card">
          <div class="card-header-row">
            <span class="section-kicker">Esercizio ${eIdx + 1}</span>
            <button type="button" class="btn-danger" style="padding:4px 8px; font-size:11px;" onclick="removeBuilderExercise(${dIdx}, ${eIdx})">✕</button>
          </div>
          <div class="form-row-2">
            <select class="select-dark" onchange="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'muscle', this.value)">
              ${buildMuscleOptionsHtml(ex.muscle)}
            </select>
            <input type="text" class="input-dark" placeholder="Nome esercizio" value="${escapeHtml(ex.name || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'name', this.value)" />
          </div>
          <div class="form-row-2">
            <input type="number" class="input-dark" placeholder="Serie" min="1" max="15" value="${escapeHtml(String(ex.sets || ""))}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'sets', this.value)" />
            <input type="text" class="input-dark" placeholder="Ripetizioni (es. 8-12)" value="${escapeHtml(ex.repsTarget || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'repsTarget', this.value)" />
            <input type="text" class="input-dark" placeholder="RIR" value="${escapeHtml(ex.rir || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'rir', this.value)" />
          </div>
          <div class="form-row-2" style="align-items:center;">
            <input type="number" class="input-dark" placeholder="Recupero (s)" min="0" step="5" value="${escapeHtml(restVal)}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'restSec', this.value)" />
            <button type="button" class="btn-sm" onclick="zeroBuilderRest(${dIdx}, ${eIdx})">Rec 0s</button>
          </div>
          <div class="form-row-2">
            <select class="select-dark" onchange="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'method', this.value)">
              ${buildMethodOptionsHtml(ex.method)}
            </select>
            <input type="text" class="input-dark" placeholder="Sigla/Gruppo (es. SS1)" value="${escapeHtml(ex.groupTag || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'groupTag', this.value)" />
          </div>
          <input type="text" class="input-dark" placeholder="Note esercizio (opzionale)" value="${escapeHtml(ex.note || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'note', this.value)" />
        </div>
      `;
    }).join("");

    dayEl.innerHTML = `
      <div class="day-edit-row">
        <input type="text" class="input-dark" placeholder="Nome giorno" value="${escapeHtml(day.name || "")}" oninput="updateBuilderDayName(${dIdx}, this.value)" />
        ${draftProgramBuilder.days.length > 1 ? `<button type="button" class="btn-danger" onclick="removeBuilderDay(${dIdx})">Elimina</button>` : ""}
      </div>
      ${exHtml}
      <button type="button" class="btn-sm" onclick="addBuilderExercise(${dIdx})">+ Aggiungi Esercizio</button>
    `;
    container.appendChild(dayEl);
  });
}

function formatProgramShareText(prog) {
  const lines = [];
  lines.push(`SCHEDA: ${prog.name || "Scheda"} (${prog.durationWeeks || 6} sett.)`);
  if (prog.goal) lines.push(`Obiettivo: ${prog.goal}`);
  (prog.days || []).forEach(day => {
    lines.push(`\n[${day.name}]`);
    (day.exercises || []).forEach((ex, i) => {
      const methodTxt = ex.method ? ` [${ex.method}${ex.groupTag ? " " + ex.groupTag : ""}]` : (ex.groupTag ? ` [${ex.groupTag}]` : "");
      const setsTxt = ex.sets || "-";
      const repsTxt = ex.repsTarget || "-";
      const restTxt = ex.restSec === 0 ? "Rec 0s" : (ex.restSec ? `Rec ${ex.restSec}s` : "");
      const muscleTxt = ex.muscle ? `${ex.muscle} - ` : "";
      lines.push(`${i + 1}. ${muscleTxt}${ex.name || "Esercizio"}${methodTxt}: ${setsTxt}x${repsTxt}${restTxt ? " • " + restTxt : ""}`);
      if (ex.note) lines.push(`   Nota: ${ex.note}`);
    });
  });
  return lines.join("\n");
}

async function shareProgram(progId) {
  const prog = state.programs.find(p => p.id === progId);
  if (!prog) return;
  const text = formatProgramShareText(prog);

  if (navigator.share) {
    try {
      await navigator.share({ title: prog.name || "Scheda", text });
      showToast("Scheda condivisa");
      return;
    } catch (e) {
      if (e && (e.name === "AbortError" || e.name === "NotAllowedError")) {
        showToast("Condivisione annullata");
        return;
      }
    }
  }

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      showToast("Scheda copiata negli appunti!");
      return;
    }
  } catch (e) {}

  const blob = new Blob([JSON.stringify(prog, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `scheda_${(prog.name || "allenamento").toLowerCase().replace(/[^a-z0-9]+/g, "_")}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Scheda esportata in JSON");
}

function setProgramAsActive(progId) {
  const target = state.programs.find(p => p.id === progId);
  if (!target) return;
  state.programs.forEach(p => {
    if (p.id === progId) {
      p.status = "active";
      p.endDate = null;
    } else if (p.status === "active") {
      p.status = "archived";
      if (!p.endDate) p.endDate = todayFormatted();
    }
  });
  state.activeProgramId = target.id;
  saveState();
  renderDashboard();
  showToast(`"${target.name}" impostata come scheda attuale`);
}

function renderAllPlansList() {
  const listEl = document.getElementById("allPlansList");
  const badgeEl = document.getElementById("allPlansCountBadge");
  if (!listEl) return;
  const plans = state.programs || [];
  if (badgeEl) badgeEl.textContent = String(plans.length);
  listEl.innerHTML = "";

  if (plans.length === 0) {
    listEl.innerHTML = `<div class="card-sub">Nessuna scheda presente.</div>`;
    return;
  }

  plans.forEach(prog => {
    const isActive = prog.id === state.activeProgramId;
    const row = document.createElement("div");
    row.className = "history-item";
    row.innerHTML = `
      <div class="card-header-row">
        <div style="min-width:0;">
          <div style="font-weight:700; color:#f8fafc; font-size:15px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span>${escapeHtml(prog.name)}</span>
            ${isActive ? `<span class="active-pill">Attuale</span>` : ""}
          </div>
          <div class="card-sub">${prog.durationWeeks || 6} sett. • ${(prog.days || []).length} giorni${prog.goal ? " • " + escapeHtml(prog.goal) : ""}</div>
        </div>
      </div>
      <div class="history-actions">
        <button class="btn-sm" onclick="openProgramWorkout('${prog.id}')">Apri</button>
        <button class="btn-sm" onclick="openProgramWorkoutEdit('${prog.id}')">Modifica</button>
        ${!isActive ? `<button class="btn-sm active" onclick="setProgramAsActive('${prog.id}')">Imposta predefinita</button>` : ""}
        <button class="btn-sm" onclick="shareProgram('${prog.id}')">Condividi</button>
        <button class="btn-danger" onclick="deleteArchivedProgram('${prog.id}')">Elimina</button>
      </div>
    `;
    listEl.appendChild(row);
  });
}

function buildDaySlotLabel(index, doubleSplit) {
  if (!doubleSplit) return `Giorno ${index + 1}`;
  const dayNum = Math.floor(index / 2) + 1;
  const slot = (index % 2 === 0) ? "Mattina" : "Sera";
  return `Giorno ${dayNum} — ${slot}`;
}

function applyBuilderDaysCount(val) {
  const n = parseInt(val, 10);
  if (isNaN(n) || n < 1 || n > 14) return;
  const doubleSplit = Boolean(document.getElementById("newPlanDoubleSplit")?.checked);
  const currentDays = draftProgramBuilder.days || [];
  const nextDays = [];
  for (let i = 0; i < n; i++) {
    const existing = currentDays[i];
    nextDays.push({
      id: existing?.id || ("bday_" + Date.now() + "_" + i),
      name: existing?.name || buildDaySlotLabel(i, doubleSplit),
      exercises: existing?.exercises ? [...existing.exercises] : []
    });
  }
  draftProgramBuilder.days = nextDays;
  renderProgramBuilder();
}

function applyBuilderDoubleSplit(enabled) {
  const days = draftProgramBuilder.days || [];
  if (!enabled) {
    renderProgramBuilder();
    return;
  }
  const sel = document.getElementById("newPlanDaysCount");
  const currentCount = days.length;
  if (currentCount === 1) {
    days.push({
      id: "bday_" + Date.now() + "_1",
      name: "Giorno 1 — Sera",
      exercises: []
    });
    days[0].name = "Giorno 1 — Mattina";
    if (sel) sel.value = "2";
  } else {
    days.forEach((d, idx) => {
      if (!d.name || /^Giorno \d+$/.test(d.name.trim())) {
        d.name = buildDaySlotLabel(idx, true);
      }
    });
  }
  renderProgramBuilder();
}

function createAndOpenProgram() {
  const name = (document.getElementById("newPlanName")?.value || "").trim() || "Nuova Scheda";
  const rawWeeks = parseInt(document.getElementById("newPlanWeeks")?.value, 10);
  const durationWeeks = Math.max(1, Math.min(52, isNaN(rawWeeks) ? 6 : rawWeeks));
  const rawDaysCount = parseInt(document.getElementById("newPlanDaysCount")?.value, 10);
  const daysCount = Math.max(1, Math.min(14, isNaN(rawDaysCount) ? 1 : rawDaysCount));
  const goal = (document.getElementById("newPlanGoal")?.value || "").trim();
  const selectedSound = document.getElementById("newPlanTimerSound")?.value;
  if (selectedSound) {
    const valid = ["beep", "double", "bell", "silent"];
    state.timerSound = valid.includes(selectedSound) ? selectedSound : "beep";
  }

  const days = Array.from({ length: daysCount }, (_, idx) => ({
    id: "day_" + Date.now() + "_" + idx,
    name: `Giorno ${idx + 1}`,
    subtitle: "",
    exercises: []
  }));

  const newProgId = "prog_" + Date.now();
  const newProg = {
    id: newProgId,
    name,
    goal,
    durationWeeks,
    startDate: todayFormatted(),
    endDate: null,
    status: "draft",
    currentWeek: 1,
    currentDayId: days[0].id,
    days,
    logs: {},
    notes: {},
    sessionDatesMap: {},
    variantNames: {}
  };

  state.programs.unshift(newProg);
  saveState();

  const nEl = document.getElementById("newPlanName");
  const wEl = document.getElementById("newPlanWeeks");
  const dEl = document.getElementById("newPlanDaysCount");
  const gEl = document.getElementById("newPlanGoal");
  if (nEl) nEl.value = "";
  if (wEl) wEl.value = "";
  if (dEl) dEl.value = "";
  if (gEl) gEl.value = "";

  toggleNewPlanForm();
  renderDashboard();
  viewingProgramId = newProgId;
  editMode = true;
  clearExForm();
  switchToSubView("workout");
  renderWorkoutView();
  showToast("Scheda creata: aggiungi gli esercizi");
}

/* ==================== PROGRAM MANAGEMENT (PATCH) ==================== */
function toggleNewPlanForm() {
  const form = document.getElementById("newPlanForm");
  const btn = document.getElementById("toggleNewPlanBtn");
  const listsSec = document.getElementById("plansListsSection");
  if (!form) return;
  const isOpen = form.style.display === "flex";
  form.style.display = isOpen ? "none" : "flex";
  if (listsSec) listsSec.style.display = isOpen ? "block" : "none";
  if (!isOpen) {
    applyTimerSoundUI();
    const wInp = document.getElementById("newPlanWeeks");
    if (wInp && !wInp.value) wInp.value = "";
    const chk = document.getElementById("newPlanSetActive");
    if (chk) chk.checked = true;
    renderProgramBuilder();
  }
  if (btn) btn.textContent = isOpen ? "+ Nuova" : "Chiudi";
}

function createNewProgram(forceActive) {
  const name = (document.getElementById("newPlanName")?.value || "").trim() || "Nuova Scheda";
  const rawWeeks = parseInt(document.getElementById("newPlanWeeks")?.value, 10);
  const durationWeeks = Math.max(1, Math.min(52, isNaN(rawWeeks) ? 6 : rawWeeks));
  const goal = (document.getElementById("newPlanGoal")?.value || "").trim();
  const chkEl = document.getElementById("newPlanSetActive");
  const wantActive = (typeof forceActive === "boolean") ? forceActive : (chkEl ? chkEl.checked : true);
  const selectedSound = document.getElementById("newPlanTimerSound")?.value;
  if (selectedSound) {
    const valid = ["beep", "double", "bell", "silent"];
    state.timerSound = valid.includes(selectedSound) ? selectedSound : "beep";
  }

  const currentActive = getActiveProgram();
  if (wantActive && currentActive && currentActive.name && !confirm(`Impostare "${name}" come scheda attuale (la precedente passerà in archivio)?`)) {
    return;
  }

  const days = (draftProgramBuilder.days || []).map((d, dIdx) => ({
    id: "day_" + Date.now() + "_" + dIdx,
    name: (d.name || "").trim() || `Giorno ${dIdx + 1}`,
    subtitle: "",
    exercises: (d.exercises || [])
      .filter(ex => (ex.name || "").trim() || (ex.muscle || "").trim())
      .map((ex, eIdx) => {
        const parsedSets = parseInt(ex.sets, 10);
        const rawRest = ex.restSec === "" || ex.restSec === undefined || ex.restSec === null ? 0 : parseInt(ex.restSec, 10);
        return {
          id: "ex_" + Date.now() + "_" + dIdx + "_" + eIdx,
          muscle: (ex.muscle || "").trim(),
          name: (ex.name || "").trim() || "Esercizio",
          sets: (!isNaN(parsedSets) && parsedSets > 0) ? parsedSets : 3,
          repsTarget: (ex.repsTarget || "").trim(),
          restSec: isNaN(rawRest) ? 0 : Math.max(0, rawRest),
          rir: (ex.rir || "").trim(),
          method: (ex.method || "").trim(),
          groupTag: (ex.groupTag || "").trim(),
          note: (ex.note || "").trim()
        };
      })
  }));

  if (wantActive && currentActive) {
    currentActive.status = "archived";
    if (!currentActive.endDate) currentActive.endDate = todayFormatted();
  }

  const newProgId = "prog_" + Date.now();
  const newProg = {
    id: newProgId,
    name,
    goal,
    durationWeeks,
    startDate: todayFormatted(),
    endDate: null,
    status: wantActive ? "active" : "saved",
    currentWeek: 1,
    currentDayId: days[0]?.id || "day_a",
    days,
    logs: {},
    notes: {},
    sessionDatesMap: {},
    variantNames: {}
  };

  state.programs.unshift(newProg);
  if (wantActive || !state.activeProgramId) {
    state.activeProgramId = newProgId;
  }
  saveState();

  document.getElementById("newPlanName").value = "";
  document.getElementById("newPlanWeeks").value = "";
  document.getElementById("newPlanGoal").value = "";
  draftProgramBuilder = { days: [{ id: "bday_" + Date.now(), name: "Giorno A", exercises: [] }] };
  toggleNewPlanForm();
  renderDashboard();
  showToast(wantActive ? "Nuova scheda attivata" : "Scheda salvata nella lista");
}

function archiveActiveProgram(progId) {
  const prog = state.programs.find(p => p.id === progId);
  if (!prog) return;
  prog.status = "archived"; prog.endDate = todayFormatted();
  if (state.activeProgramId === progId) state.activeProgramId = null;
  saveState(); renderDashboard(); showToast("Scheda spostata in archivio");
}

function reactivateProgram(progId) {
  const target = state.programs.find(p => p.id === progId);
  if (!target) return;
  const prev = getActiveProgram();
  if (prev && prev.id !== progId) { prev.status = "archived"; if (!prev.endDate) prev.endDate = todayFormatted(); }
  target.status = "active"; target.endDate = null; state.activeProgramId = target.id;
  saveState(); renderDashboard(); showToast("Scheda impostata come attuale");
}

function deleteArchivedProgram(progId) {
  if (!confirm("Vuoi eliminare definitivamente questa scheda dall'archivio?")) return;
  state.programs = state.programs.filter(p => p.id !== progId);
  if (state.activeProgramId === progId) state.activeProgramId = state.programs[0]?.id || null;
  saveState(); renderDashboard(); showToast("Scheda eliminata");
}
