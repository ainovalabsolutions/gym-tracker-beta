/* Chrome Android: autocomplete="off" viene spesso ignorato e compare la
   striscia autofill (chiave/carta/posizione) sopra la tastiera.
   "new-password" + nome non semantico + attributi ignore la sopprimono.
   Applicato anche ai campi creati dinamicamente via MutationObserver. */
let gtFieldCounter = 0;
function gtDisableAutofill(el) {
  if (!el || el.dataset.gtNoAutofill) return;
  const type = (el.getAttribute("type") || "text").toLowerCase();
  if (["checkbox", "radio", "file", "hidden", "button", "submit"].includes(type)) return;
  el.dataset.gtNoAutofill = "1";
  if (el.tagName === "INPUT") el.setAttribute("autocomplete", "new-password");
  else el.setAttribute("autocomplete", "off");
  el.setAttribute("data-lpignore", "true");
  el.setAttribute("data-1p-ignore", "true");
  el.setAttribute("data-form-type", "other");
  if (!el.getAttribute("name")) {
    gtFieldCounter += 1;
    el.setAttribute("name", "gt-f" + gtFieldCounter + "-" + Math.random().toString(36).slice(2, 8));
  }
}
function gtDisableAutofillIn(root) {
  if (root.nodeType !== 1) return;
  if (root.matches && root.matches("input, textarea")) gtDisableAutofill(root);
  if (root.querySelectorAll) root.querySelectorAll("input, textarea").forEach(gtDisableAutofill);
}
gtDisableAutofillIn(document.documentElement);
new MutationObserver(mutations => {
  mutations.forEach(m => m.addedNodes.forEach(gtDisableAutofillIn));
}).observe(document.documentElement, { childList: true, subtree: true });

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
    label: "Agenda",
    action: "openGoalCalendarView()"
  },
  options: {
    icon: `<img src="icons/options.png" alt="Opzioni" class="dock-img" />`,
    label: "Altro",
    action: "openOptionsView()"
  }
};

function getHiddenIcons() {
  ensureStateExtensions();
  if (!state.dockV3) { state.hiddenIcons = ["free", "new_plan", "workout"]; state.dockV3 = true; saveState(); }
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
        <span>${m.icon} <strong>${m.label}</strong>${isHidden ? ' <span style="font-size:11px; color:var(--muted);">(nascosta)</span>' : ''}</span>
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



function backToDashboard() {
  editMode = false;
  switchToSubView("dashboard", false);
  renderDashboard();
}

/* ==================== DASHBOARD LOGIC ==================== */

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
      <button type="button" class="btn-primary" onclick="openPlansView(true)">Crea la tua prima scheda</button>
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
      <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark custom-lbl-input" placeholder="Nome (es. Altezza)" value="${escapeHtml(f.label || "")}" />
      <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark custom-val-input" placeholder="Valore (es. 178 cm)" value="${escapeHtml(f.value || "")}" />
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
    <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark custom-lbl-input" placeholder="Nome (es. Altra disciplina)" value="" />
    <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark custom-val-input" placeholder="Valore (es. Corsa)" value="" />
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
      <span style="color:var(--accent-text); font-weight:800;">${escapeHtml(String(entry.weight))} kg</span>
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

  document.getElementById("saveWorkoutBtn").style.display = (!editMode && !readOnly && prog.id === state.activeProgramId) ? "block" : "none";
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
    btn.dataset.dayId = day.id;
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
      <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark" value="${escapeHtml(day.name)}" onchange="renameDay('${day.id}', this.value)" />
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
  syncPyramidBoxes();
  renderRestPauseBox(document.getElementById("exFormRestPause"), null);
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
  syncPyramidBoxes();
  renderRestPauseBox(document.getElementById("exFormRestPause"), getRestPause(ex));
  const t= document.getElementById("exBuilderFormTitle");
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
  const rawRest = restStr === "" ? getDefaultRest() : parseInt(restStr, 10);
  const restSec = isNaN(rawRest) ? 0 : Math.max(0, rawRest);
  const note = (document.getElementById("exFormNote")?.value || "").trim();
  const restPause = readRestPauseBox(document.getElementById("exFormRestPause"));

  if (editingExId) {
    const ex = day.exercises.find(e => e.id === editingExId);
    if (ex) {
      ex.muscle = muscle;
      ex.name = name;
      ex.sets = sets;
      ex.repsTarget = repsTarget;
      ex.restSec = restSec;
      ex.note = note;
      ex.restPause = restPause;
      if (ex.method === "Rest-Pause") ex.method = "";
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
      restPause,
      note
    });
    showToast("Esercizio aggiunto al giorno");
  }

  saveState();
  clearExForm();
  renderExercises(prog, false);
  updateProgressBadge(prog);
}

// Blocchi: un esercizio singolo oppure gli esercizi contigui di una stessa superserie
function getExerciseBlocks(list) {
  const blocks = [];
  list.forEach(ex => {
    const last = blocks[blocks.length - 1];
    if (last && ex.groupTag && last[0].groupTag === ex.groupTag) last.push(ex);
    else blocks.push([ex]);
  });
  return blocks;
}

function cleanupSupersets(day) {
  getExerciseBlocks(day.exercises).forEach(b => {
    if (b.length === 1 && b[0].groupTag) { b[0].groupTag = ""; b[0].method = ""; }
  });
}

function moveExercise(exId, delta) {
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  if (!day) return;
  const idx = day.exercises.findIndex(e => e.id === exId);
  const next = idx + delta;
  if (idx === -1 || next < 0 || next >= day.exercises.length) return;
  const tag = day.exercises[idx].groupTag;
  if (tag && day.exercises[next].groupTag === tag) {
    [day.exercises[idx], day.exercises[next]] = [day.exercises[next], day.exercises[idx]];
  } else {
    const blocks = getExerciseBlocks(day.exercises);
    const b = blocks.findIndex(x => x.some(e => e.id === exId));
    const t = b + delta;
    if (t < 0 || t >= blocks.length) return;
    [blocks[b], blocks[t]] = [blocks[t], blocks[b]];
    day.exercises = blocks.flat();
  }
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
  const oldTags = [cur.groupTag, nxt.groupTag].filter(Boolean);
  day.exercises.forEach(e => { if (oldTags.includes(e.groupTag)) e.groupTag = tag; });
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
  cleanupSupersets(day);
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
      container.innerHTML = `<div class="card-sub" style="text-align:center; padding:8px;">Nessun esercizio in questo giorno. Usa il modulo qui sopra per aggiungerne uno.</div>`;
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
            <div class="card-sub">${ex.sets}x${escapeHtml(ex.repsTarget || "-")} • Rec ${restTxt}${getRestPause(ex) ? " • " + getRestPauseLabel(ex) : ""}${ex.note ? " • " + escapeHtml(ex.note) : ""}</div>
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
    card.id = "ex-" + ex.id;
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
      const prevS = prevSetsData?.[i]?.weight || prevSetsData?.[i]?.reps ? prevSetsData[i] : findLastExerciseLog(ex.name, ex.muscle)?.sets[i];
      const wPlaceholder = prevS && prevS.weight ? prevS.weight : "kg";
      const setTarget = getSetRepsTarget(ex.repsTarget, i, ex.sets);
      const rPlaceholder = prevS && prevS.reps ? prevS.reps : (setTarget || "rep");
      // nelle piramidali l'obiettivo della serie resta visibile accanto al campo
      const rUnit = parsePyramid(ex.repsTarget, ex.sets) ? `/ ${setTarget}` : "rep";
      const disabledAttr = readOnly ? "disabled" : "";
      setsHtml += `
        <div class="set-row ${s.done ? "done" : ""}" id="set-${ex.id}-${i}">
          <div class="set-label">S${i + 1}</div>
          <div class="input-wrap">
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" inputmode="text" ${disabledAttr} placeholder="${escapeHtml(wPlaceholder)}" value="${escapeHtml(s.weight)}"
              oninput="updateSetField('${ex.id}', ${i}, 'weight', this.value)" />
            <span class="input-unit">kg</span>
          </div>
          <div class="input-wrap">
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" inputmode="text" autocapitalize="characters" ${disabledAttr} placeholder="${escapeHtml(rPlaceholder)}" value="${escapeHtml(s.reps)}"
              oninput="updateSetField('${ex.id}', ${i}, 'reps', this.value)" />
            <span class="input-unit">${escapeHtml(rUnit)}</span>
          </div>
          <button class="check-btn ${s.done ? "checked" : ""}" ${disabledAttr} onclick="toggleSetDone('${ex.id}', ${i}, ${ex.restSec})">✓</button>
        </div>
        ${buildRestPauseRow(ex, i, s, prevS, readOnly)}
      `;
    }

    const variantControlHtml = !readOnly ? `
      <div class="ex-variant-row">
        <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="ex-inline-name-input" placeholder="Variante seduta (es. manubri, presa inversa)" value="${escapeHtml(curVariant)}" onchange="saveSessionExerciseVariant('${ex.id}', this.value)" />
        ${curVariant ? `<button type="button" class="btn-sm" onclick="clearSessionExerciseVariant('${ex.id}')">Originale</button>` : ""}
      </div>
    ` : "";

    card.innerHTML = `
      <div class="ex-header">
        <div class="ex-tag-row">
          <span class="ex-muscle">${escapeHtml(ex.muscle || "")}</span>
          <span class="ex-meta-pill">${ex.sets}x${escapeHtml(ex.repsTarget || "-")} • Rec ${ex.restSec === 0 ? "0s (No rec)" : (ex.restSec + "s")}</span>
          ${getRestPause(ex) ? `<span class="ex-meta-pill">${getRestPauseLabel(ex)}</span>` : ""}
          ${copyPrevBtnHtml}
        </div>
        <div class="ex-name">${escapeHtml(effectiveName)}${inSS ? ` <span class="method-pill">${escapeHtml(ex.groupTag)}</span>` : ""}${curVariant ? ` <span class="ex-variant-pill">Variante</span>` : ""}</div>
        <div class="ex-orig-sub">Originale scheda: <strong>${escapeHtml(ex.name)}</strong>${prevVariant ? ` • Ultima volta: <span style="color:var(--warn-text);">${escapeHtml(prevVariant)}</span>` : ""}</div>
        ${variantControlHtml}
        ${ex.note ? `<div class="ex-note">${escapeHtml(ex.note)}</div>` : ""}
      </div>
      <div class="sets-container">${setsHtml}</div>
      <div class="ex-session-note-wrap">
        <label class="ex-session-note-label">Nota esercizio${curExNote.trim() ? " • Salvata" : ""}</label>
        ${prevExNote ? `<div class="ex-prev-note-hint">Sett. prec.: ${escapeHtml(prevExNote)}</div>` : ""}
        <textarea autocomplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other" class="ex-session-note-input" placeholder="Sensazioni, presa, fermo, fastidi su questo esercizio..." ${readOnly ? "disabled" : ""} oninput="saveSessionExerciseNote('${ex.id}', this.value)" onchange="saveSessionExerciseNote('${ex.id}', this.value)">${escapeHtml(curExNote)}</textarea>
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
  if (field === "reps") updateRestPauseTotal(exId, setIdx, sets[setIdx]);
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
    // campi vuoti: la spunta conferma i valori dell'ultima volta
    const prev = prog.currentWeek > 1 ? getExerciseLog(prog, prog.currentWeek - 1, day.id, ex.id, ex.sets)[setIdx] : null;
    const src = prev?.weight || prev?.reps ? prev : findLastExerciseLog(ex.name, ex.muscle)?.sets[setIdx];
    if (src) {
      setObj.weight = src.weight || "";
      setObj.reps = src.reps || "";
      if (isRestPauseSet(ex, setIdx) && !getFilledMinis(setObj).length && Array.isArray(src.mini)) setObj.mini = [...src.mini];
    }
  }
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
  if (!setObj.done) return;

  const blocks = getExerciseBlocks(day.exercises);
  const b = blocks.findIndex(x => x.some(e => e.id === exId));
  const block = blocks[b];
  const pending = (e, i) => i < e.sets && !getExerciseLog(prog, prog.currentWeek, day.id, e.id, e.sets)[i].done;
  const pos = block.findIndex(e => e.id === exId);
  const inRound = block.slice(pos + 1).concat(block.slice(0, pos)).find(e => pending(e, setIdx));
  // prima serie da fare: giro per giro nel blocco, poi i blocchi successivi
  const firstPending = list => {
    for (let i = 0; i < Math.max(...list.map(e => e.sets)); i++) {
      const e = list.find(x => pending(x, i));
      if (e) return [e, i];
    }
    return null;
  };
  const next = inRound ? [inRound, setIdx]
    : blocks.slice(b).concat(blocks.slice(0, b)).map(firstPending).find(Boolean);
  if (next) scrollToRow(`set-${next[0].id}-${next[1]}`);
  if (inRound) {
    showToast(`Senza recupero: ora ${inRound.name}`);
    return;
  }
  // nelle superserie vale il recupero dell'ultimo esercizio del gruppo; 0 = nessun timer
  const rest = block.length > 1 ? block[block.length - 1].restSec : restSec;
  if (rest !== 0) startTimerWithSeconds(rest || 90);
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
      ...(isRestPauseSet(ex, i) && Array.isArray(src.mini) ? { mini: [...src.mini] } : {}),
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
  if (day) {
    day.name = trimmed;
    saveState();
    // Aggiorna l'etichetta sul posto, senza ricostruire le linguette:
    // ricostruirle sul blur del campo nome farebbe perdere il primo
    // click sulla linguetta di un altro giorno.
    const tab = document.querySelector(`.day-tab[data-day-id="${dayId}"]`);
    if (tab) tab.textContent = trimmed;
  }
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



function deleteExercise(exId) {
  if (!confirm("Eliminare questo esercizio dalla scheda?")) return;
  const prog = getViewingProgram();
  const day = getCurrentDay(prog);
  day.exercises = day.exercises.filter(e => e.id !== exId);
  cleanupSupersets(day);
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
  const rawRest = restStr === "" ? getDefaultRest() : parseInt(restStr, 10);
  const restSec = isNaN(rawRest) ? getDefaultRest() : Math.max(0, rawRest);
  const note = (document.getElementById("qaExNote")?.value || "").trim();
  const restPause = readRestPauseBox(document.getElementById("qaExRestPause"));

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
    restPause,
    note
  });

  saveState();
  if (document.getElementById("qaExName")) document.getElementById("qaExName").value = "";
  if (document.getElementById("qaExMuscle")) document.getElementById("qaExMuscle").value = "";
  if (document.getElementById("qaExSets")) document.getElementById("qaExSets").value = "3";
  if (document.getElementById("qaExReps")) document.getElementById("qaExReps").value = "";
  if (document.getElementById("qaExRest")) document.getElementById("qaExRest").value = String(getDefaultRest());
  if (document.getElementById("qaExNote")) document.getElementById("qaExNote").value = "";
  syncPyramidBoxes();
  renderRestPauseBox(document.getElementById("qaExRestPause"), null);
  toggleWorkoutQuickAdd();
  renderWorkoutView();
  showToast("Esercizio aggiunto alla seduta!");
}
window.saveWorkoutQuickAddExercise = saveWorkoutQuickAddExercise;
window.saveSessionExerciseNote = saveSessionExerciseNote;

let draftAvatar = "";

function getCurrentTheme() { ensureStateExtensions(); return state.theme || "night"; }

function applyTheme(themeName) {
  const auto = themeName === "auto";
  const norm = auto ? (matchMedia("(prefers-color-scheme: light)").matches ? "day" : "night") : (themeName === "google" ? "day" : themeName);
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
  ["auto", "night", "steel", "amber", "crimson", "day"].forEach(t => {
    const btn = document.getElementById("themeBtn-" + t);
    if (btn) btn.classList.toggle("active", t === (auto ? "auto" : valid));
  });
}

function setTheme(themeName) {
  ensureStateExtensions();
  state.theme = ["auto", "night", "steel", "amber", "crimson", "day"].includes(themeName) ? themeName : "night";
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
syncPyramidBoxes();
document.querySelectorAll(".restpause-box").forEach(box => renderRestPauseBox(box, null));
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
  { value: "", label: "Nessun metodo" },
  { value: "Superserie", label: "Superserie" },
  { value: "Dropset", label: "Dropset" },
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
            <input type="text" class="input-dark" placeholder="Nome esercizio" autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" data-suggest="" data-muscle="${escapeHtml(ex.muscle || "")}" onchange="fillBuilderExercise(${dIdx}, ${eIdx}, this.value)" value="${escapeHtml(ex.name || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'name', this.value)" />
          </div>
          <div class="form-row-2">
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="number" id="bSets_${dIdx}_${eIdx}" class="input-dark" placeholder="Serie" min="1" max="15" value="${escapeHtml(String(ex.sets || ""))}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'sets', this.value)" />
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" id="bReps_${dIdx}_${eIdx}" class="input-dark" placeholder="Ripetizioni (es. 8-12)" value="${escapeHtml(ex.repsTarget || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'repsTarget', this.value)" />
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark" placeholder="RIR" value="${escapeHtml(ex.rir || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'rir', this.value)" />
          </div>
          <div class="set-options">
            <div class="pyramid-box" data-sets="bSets_${dIdx}_${eIdx}" data-reps="bReps_${dIdx}_${eIdx}"></div>
            <div class="restpause-box" data-day="${dIdx}" data-ex="${eIdx}"></div>
          </div>
          <div class="form-row-2" style="align-items:center;">
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="number" class="input-dark" placeholder="Recupero (s)" min="0" step="5" value="${escapeHtml(restVal)}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'restSec', this.value)" />
            <button type="button" class="btn-sm" onclick="zeroBuilderRest(${dIdx}, ${eIdx})">Rec 0s</button>
          </div>
          <div class="form-row-2">
            <select class="select-dark" onchange="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'method', this.value)">
              ${buildMethodOptionsHtml(ex.method)}
            </select>
            <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark" placeholder="Gruppo (SS1)" value="${escapeHtml(ex.groupTag || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'groupTag', this.value)" />
          </div>
          <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark" placeholder="Note esercizio (opzionale)" value="${escapeHtml(ex.note || "")}" oninput="updateBuilderExerciseField(${dIdx}, ${eIdx}, 'note', this.value)" />
        </div>
      `;
    }).join("");

    dayEl.innerHTML = `
      <div class="day-edit-row">
        <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" class="input-dark" placeholder="Nome giorno" value="${escapeHtml(day.name || "")}" oninput="updateBuilderDayName(${dIdx}, this.value)" />
        ${draftProgramBuilder.days.length > 1 ? `<button type="button" class="btn-danger" onclick="removeBuilderDay(${dIdx})">Elimina</button>` : ""}
      </div>
      ${exHtml}
      <button type="button" class="btn-sm" onclick="addBuilderExercise(${dIdx})">+ Aggiungi Esercizio</button>
    `;
    container.appendChild(dayEl);
  });
  syncPyramidBoxes();
  container.querySelectorAll(".restpause-box").forEach(box => {
    renderRestPauseBox(box, draftProgramBuilder.days[box.dataset.day].exercises[box.dataset.ex].restPause);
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
      lines.push(`${i + 1}. ${muscleTxt}${ex.name || "Esercizio"}${methodTxt}: ${setsTxt}x${repsTxt}${restTxt ? " • " + restTxt : ""}${getRestPause(ex) ? " • " + getRestPauseLabel(ex) : ""}`);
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

  const built = draftProgramBuilder.days || [];
  if (built.some(d => (d.exercises || []).some(e => String(e.name || "").trim()))) {
    newProg.days = built.map((d, i) => ({
      id: days[i]?.id || "day_" + Date.now() + "_" + i,
      name: d.name || `Giorno ${i + 1}`,
      subtitle: "",
      exercises: (d.exercises || []).filter(e => String(e.name || "").trim()).map(e => ({
        ...e,
        sets: Math.min(15, parseInt(e.sets, 10) || 3),
        restSec: e.restSec === "" || isNaN(parseInt(e.restSec, 10)) ? getDefaultRest() : Math.max(0, parseInt(e.restSec, 10))
      }))
    }));
    // se i giorni richiesti sono più di quelli compilati, aggiunge i mancanti vuoti
    newProg.days.push(...days.slice(newProg.days.length));
    newProg.currentDayId = newProg.days[0].id;
    draftProgramBuilder.days = [];
    document.getElementById("builderDaysContainer").innerHTML = "";
  }

  const makeActive = !getActiveProgram() || document.getElementById("newPlanMakeActive")?.checked;
  state.programs.unshift(newProg);
  saveState();
  if (makeActive) reactivateProgram(newProgId);

  const nEl = document.getElementById("newPlanName");
  const wEl = document.getElementById("newPlanWeeks");
  const dEl = document.getElementById("newPlanDaysCount");
  const gEl = document.getElementById("newPlanGoal");
  if (nEl) nEl.value = "";
  if (wEl) wEl.value = "";
  if (dEl) dEl.value = "";
  if (gEl) gEl.value = "";
  const mEl = document.getElementById("newPlanMakeActive");
  if (mEl) mEl.checked = false;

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
  if (state.activeProgramId === progId) state.activeProgramId = null;
  saveState(); renderDashboard(); showToast("Scheda eliminata");
}
// Precompilazione degli esercizi già memorizzati (schede e allenamenti liberi)
function findExerciseDefaults(name) {
  const key = String(name || "").trim().toLowerCase();
  if (!key) return null;
  const same = e => String(e.name || "").trim().toLowerCase() === key;
  for (const p of state.programs || []) {
    for (const d of p.days || []) {
      const ex = (d.exercises || []).find(same);
      if (ex) return { muscle: ex.muscle, sets: ex.sets, repsTarget: ex.repsTarget, restSec: ex.restSec };
    }
  }
  const last = findLastExerciseLog(name, "");
  return last ? { muscle: last.muscle, sets: last.sets.length, repsTarget: last.sets[0]?.reps || "", restSec: "" } : null;
}

// riempie solo i campi ancora vuoti
function fillExerciseFields(name, ids) {
  const found = findExerciseDefaults(name);
  if (!found) return;
  Object.entries(ids).forEach(([field, id]) => {
    const el = document.getElementById(id);
    const value = found[field];
    if (el && (!el.value || el.value === el.defaultValue) && value !== "" && value != null) el.value = value;
  });
  syncPyramidBoxes();
}

function fillBuilderExercise(dayIdx, exIdx, name) {
  const ex = draftProgramBuilder.days[dayIdx]?.exercises?.[exIdx];
  const found = findExerciseDefaults(name);
  if (!ex || !found) return;
  Object.entries(found).forEach(([field, value]) => {
    if ((ex[field] === "" || ex[field] == null) && value != null) ex[field] = value;
  });
  renderProgramBuilder();
}

function refreshExerciseCatalog() {
  const row = document.getElementById("makeActiveRow");
  if (row) row.style.display = getActiveProgram() ? "flex" : "none";
}

document.addEventListener("focusin", refreshExerciseCatalog);
document.addEventListener("click", () => setTimeout(refreshExerciseCatalog, 0));
document.addEventListener("change", e => {
  const forms = {
    exFormName: { muscle: "exFormMuscleSelect", sets: "exFormSets", repsTarget: "exFormReps", restSec: "exFormRest" },
    qaExName: { muscle: "qaExMuscle", sets: "qaExSets", repsTarget: "qaExReps", restSec: "qaExRest" }
  };
  if (forms[e.target.id]) fillExerciseFields(e.target.value, forms[e.target.id]);
});

function scrollToRow(id) {
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
}

// Suggerimenti esercizi: filtrati per gruppo muscolare e per testo digitato
function showSuggestions(input) {
  hideSuggestions();
  const source = document.getElementById(input.dataset.suggest);
  let muscle = source ? source.value : input.dataset.muscle || "";
  if (muscle.startsWith("__") || /^altro/i.test(muscle)) muscle = "";
  const typed = input.value.trim().toLowerCase();
  const names = getCatalogByMuscle(muscle).filter(n => n.toLowerCase().includes(typed) && n.toLowerCase() !== typed).slice(0, 8);
  if (!names.length) return;
  const box = document.createElement("div");
  box.className = "suggest-box";
  names.forEach(name => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = name;
    btn.addEventListener("pointerdown", e => e.preventDefault());
    btn.addEventListener("click", () => {
      input.value = name;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      hideSuggestions();
      input.blur();
    });
    box.appendChild(btn);
  });
  input.insertAdjacentElement("afterend", box);
}

function hideSuggestions() {
  document.querySelectorAll(".suggest-box").forEach(el => el.remove());
}

["focusin", "input"].forEach(type => document.addEventListener(type, e => {
  if (e.isTrusted && e.target.matches?.("input[data-suggest]")) showSuggestions(e.target);
}));
document.addEventListener("focusout", e => {
  if (e.target.matches?.("input[data-suggest]")) hideSuggestions();
});

// Cancella solo i dati di questa app salvati nel browser (non il backup su Drive)
function resetAllData() {
  if (!confirm("Azzerare tutti i dati su questo dispositivo? Schede, storico, peso e profilo verranno cancellati. Il backup su Google Drive non viene toccato. Se vuoi una copia, annulla ed esegui prima Esporta JSON.")) return;
  ["gym_tracker_dashboard_v3", "gym_tracker_gdrive_meta_v1", "gym_custom_timer_sound_v1"].forEach(k => localStorage.removeItem(k));
  location.reload();
}

// Chiude la seduta e prepara il prossimo giorno in programma
function saveWorkoutSession() {
  const prog = getViewingProgram();
  if (!prog || isReadOnlyMode() || prog.id !== state.activeProgramId) return;
  const day = getCurrentDay(prog);
  if (!day) return;
  const done = day.exercises.some(ex => getExerciseLog(prog, prog.currentWeek, day.id, ex.id, ex.sets).some(s => s.done));
  if (!done) {
    showToast("Spunta almeno una serie prima di salvare");
    return;
  }
  setSessionDateForCurrent(prog, day, document.getElementById("sessionDateInput")?.value, false);

  const idx = prog.days.findIndex(d => d.id === day.id);
  let message = "Scheda completata!";
  if (idx < prog.days.length - 1) {
    prog.currentDayId = prog.days[idx + 1].id;
    message = `Salvato. Prossimo: ${prog.days[idx + 1].name}`;
  } else if (prog.currentWeek < (prog.durationWeeks || 6)) {
    prog.currentWeek += 1;
    prog.currentDayId = prog.days[0].id;
    message = `Salvato. Prossimo: settimana ${prog.currentWeek}, ${prog.days[0].name}`;
  }
  saveState();
  backToDashboard();
  showToast(message);
}

function getDefaultRest() {
  return Number.isFinite(state.defaultRest) ? state.defaultRest : 90;
}

function setDefaultRest(value) {
  const n = parseInt(value, 10);
  state.defaultRest = Number.isNaN(n) ? 90 : Math.max(0, n);
  saveState();
  applyDefaultRest();
}

function applyDefaultRest() {
  const input = document.getElementById("defaultRestInput");
  if (input) input.value = getDefaultRest();
  ["exFormRest", "qaExRest"].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.defaultValue = String(getDefaultRest()); el.placeholder = String(getDefaultRest()); }
  });
}
applyDefaultRest();
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if (state.theme === "auto") applyTheme("auto"); });

function reportProblem() {
  const body = `Cosa è successo:\n\n\nVersione: ${APP_VERSION}\nDispositivo: ${navigator.userAgent}`;
  location.href = `mailto:ainovalabsolutions@gmail.com?subject=${encodeURIComponent("Problema Gym Tracker")}&body=${encodeURIComponent(body)}`;
}
