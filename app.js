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
    if ((viewName === "workout" && !editMode) || viewName === "freeWorkout") timerBar.classList.add("visible");
    else timerBar.classList.remove("visible");
  }
  if (bottomNav) {
    bottomNav.style.display = (viewName === "workout" || viewName === "freeWorkout") ? "none" : "flex";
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

const DEFAULT_ICON_ORDER = ["home", "workout", "free", "plans", "new_plan", "weight", "charts", "calendar", "options"];
const ICON_META = {
  home: {
    icon: `<img src="icons/home.png" alt="Home" class="dock-img" />`,
    label: "Home",
    action: "backToDashboard()"
  },
  workout: {
    icon: `<img src="icons/workout.png" alt="Allenati" class="dock-img" />`,
    label: "Allenati",
    action: "openActiveWorkoutFromDash()"
  },
  free: {
    icon: `<img src="icons/free.png" alt="Libero" class="dock-img" />`,
    label: "Libero",
    action: "openFreeWorkoutModal()"
  },
  plans: {
    icon: `<img src="icons/plans.png" alt="Schede" class="dock-img" />`,
    label: "Schede",
    action: "openPlansView(false)"
  },
  new_plan: {
    icon: `<img src="icons/new_plan.png" alt="Nuova" class="dock-img" />`,
    label: "Nuova",
    action: "openPlansView(true)"
  },
  weight: {
    icon: `<img src="icons/weight.png" alt="Peso" class="dock-img" />`,
    label: "Peso",
    action: "openWeightHistoryView()"
  },
  charts: {
    icon: `<img src="icons/charts.png" alt="Grafici" class="dock-img" />`,
    label: "Grafici",
    action: "openChartsView()"
  },
  calendar: {
    icon: `<img src="icons/calendar.png" alt="Calendario" class="dock-img" />`,
    label: "Calendario",
    action: "openGoalCalendarView()"
  },
  options: {
    icon: `<img src="icons/options.png" alt="Opzioni" class="dock-img" />`,
    label: "Opzioni",
    action: "openOptionsView()"
  }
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
      <button type="button" class="btn-sm" style="width:100%;" onclick="openFreeWorkoutModal()">Allenamento libero</button>
      <div style="display:flex; justify-content:flex-end;">
        <button class="btn-sm" onclick="archiveActiveProgram('${activeProg.id}')">Archivia Scheda</button>
      </div>
    `;
  } else {
    activeCard.innerHTML = `
      <div class="section-kicker">Scheda Attuale</div>
      <div class="card-title">Nessuna scheda attiva</div>
      <button type="button" class="btn-sm" style="width:100%;" onclick="openFreeWorkoutModal()">Allenamento libero</button>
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
    const fi = document.getElementById("profInputFocus"); if (fi) fi.value = state.profile.focus || "";
    const si = document.getElementById("profInputSport"); if (si) si.value = state.profile.sport || "";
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

  const copyPrevBtn = document.getElementById("copyPrevBtn");
  if (copyPrevBtn) copyPrevBtn.style.display = "none";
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

    const canCopyPrevEx = (!readOnly && prevWeek && Array.isArray(prevSetsData) && prevSetsData.some(s => s && (s.weight || s.reps)));
    const copyPrevBtnHtml = canCopyPrevEx
      ? `<button type="button" class="btn-sm" onclick="copyPreviousWeekForExercise('${ex.id}')">Copia S${prevWeek}</button>`
      : "";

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
          ${copyPrevBtnHtml}
        </div>
        <div class="ex-name">${escapeHtml(effectiveName)}${inSS ? ` <span class="method-pill">SS ${escapeHtml(ex.groupTag)}</span>` : ""}${curVariant ? ` <span class="ex-variant-pill">Variante</span>` : ""}</div>
        <div class="ex-orig-sub">Originale scheda: <strong>${escapeHtml(ex.name)}</strong>${prevVariant ? ` • Ultima volta: <span style="color:#fbbf24;">${escapeHtml(prevVariant)}</span>` : ""}</div>
        ${variantControlHtml}
        ${ex.note ? `<div class="ex-note">${escapeHtml(ex.note)}</div>` : ""}
      </div>
      <div class="sets-container">${setsHtml}</div>
      <div class="ex-session-note-wrap">
        <label class="ex-session-note-label">Nota esercizio${curExNote.trim() ? " • Salvata" : ""}</label>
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

function copyPreviousWeekForExercise(exId) {
  if (isReadOnlyMode()) return;
  const prog = getViewingProgram();
  if (!prog || prog.currentWeek <= 1) return;

  const day = getCurrentDay(prog);
  const ex = day?.exercises?.find(e => e.id === exId);
  if (!day || !ex) return;

  const prevKey = getSessionKey(prog.currentWeek - 1, day.id);
  const currKey = getSessionKey(prog.currentWeek, day.id);
  const prevSets = prog.logs?.[prevKey]?.[exId];

  if (!Array.isArray(prevSets) || !prevSets.some(s => s && (s.weight || s.reps))) {
    showToast("Nessun dato nella settimana precedente per questo esercizio");
    return;
  }

  if (!prog.logs[currKey]) prog.logs[currKey] = {};
  prog.logs[currKey][exId] = Array.from({ length: ex.sets }, (_, i) => {
    const src = prevSets[i] || {};
    return {
      weight: src.weight || "",
      reps: src.reps || "",
      done: false
    };
  });

  saveState();
  renderExercises(prog, false);
  updateProgressBadge(prog);
  showToast(`Carichi copiati da Sett. ${prog.currentWeek - 1}`);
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
    exercises: []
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
  if (avatarVal && avatarVal.startsWith("data:image/")) {
    box.innerHTML = `<img src="${escapeHtml(avatarVal)}" alt="Avatar" />`;
  } else if (avatarVal && avatarVal.startsWith("img:")) {
    box.innerHTML = `<img src="${escapeHtml(avatarVal.slice(4))}" alt="Avatar" />`;
  } else if (avatarVal && avatarVal.startsWith("avatar:")) {
    box.textContent = avatarVal.slice(7);
  } else {
    box.textContent = (nameVal || "AT").trim().split(/\s+/).map(s => s[0]).join("").slice(0, 2).toUpperCase() || "AT";
  }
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
    const valid = ["beep", "double", "bell", "custom", "silent"];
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
    const valid = ["beep", "double", "bell", "custom", "silent"];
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