// ===== js/free-workout.js =====
// Allenamento Libero rapido: data -> gruppo -> esercizio (con ultimo log) -> serie -> esercizio successivo -> salva

const BASE_MUSCLE_GROUPS = [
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

let freeDraft = null;
let freeCurrentExIndex = 0;

function ensureFreeWorkoutState() {
  if (typeof ensureStateExtensions === "function") ensureStateExtensions();
  if (!Array.isArray(state.freeSessions)) state.freeSessions = [];
  if (!Array.isArray(state.customMuscleGroups)) state.customMuscleGroups = [];
}

function normalizeMuscleLabel(raw) {
  const clean = String(raw || "").trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const all = BASE_MUSCLE_GROUPS.concat(state.customMuscleGroups || []);
  const match = all.find(m => m.toLowerCase() === clean.toLowerCase());
  return match || (clean.charAt(0).toUpperCase() + clean.slice(1));
}

function getAllMuscleGroups() {
  ensureFreeWorkoutState();
  const map = new Map();
  BASE_MUSCLE_GROUPS.forEach(m => map.set(m.toLowerCase(), m));
  (state.customMuscleGroups || []).forEach(m => {
    const n = normalizeMuscleLabel(m);
    if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
  });
  (state.freeSessions || []).forEach(sess => {
    (sess.exercises || []).forEach(ex => {
      const n = normalizeMuscleLabel(ex.muscle);
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
  });
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "it"));
}

function registerCustomMuscleGroup(rawName) {
  ensureFreeWorkoutState();
  const normalized = normalizeMuscleLabel(rawName);
  if (!normalized) return "";
  const inBase = BASE_MUSCLE_GROUPS.some(m => m.toLowerCase() === normalized.toLowerCase());
  const inCustom = state.customMuscleGroups.some(m => m.toLowerCase() === normalized.toLowerCase());
  if (!inBase && !inCustom) {
    state.customMuscleGroups.push(normalized);
    saveState();
  }
  return normalized;
}

function findLastExerciseLog(exerciseName, muscleName) {
  ensureFreeWorkoutState();
  const targetName = String(exerciseName || "").trim().toLowerCase();
  if (!targetName) return null;
  const targetMuscle = normalizeMuscleLabel(muscleName).toLowerCase();

  // 1. Cerca prima nelle sessioni libere più recenti
  for (let i = 0; i < state.freeSessions.length; i++) {
    const sess = state.freeSessions[i];
    const ex = (sess.exercises || []).find(e =>
      String(e.name || "").trim().toLowerCase() === targetName &&
      (!targetMuscle || normalizeMuscleLabel(e.muscle).toLowerCase() === targetMuscle)
    ) || (sess.exercises || []).find(e => String(e.name || "").trim().toLowerCase() === targetName);

    if (ex) {
      const rows = Array.isArray(sess.logs?.[ex.id]) ? sess.logs[ex.id] : [];
      if (rows.length > 0) {
        return {
          muscle: ex.muscle || muscleName || "",
          restSec: 60,
          sets: rows.map(r => ({ weight: r.weight || "", reps: r.reps || "", done: false }))
        };
      }
    }
  }

  // 2. Fallback: cerca nell'ultimo log delle schede
  const progs = Array.isArray(state.programs) ? state.programs : [];
  for (let p = 0; p < progs.length; p++) {
    const prog = progs[p];
    const logs = prog.logs || {};
    const keys = Object.keys(logs).reverse();
    for (let d = 0; d < (prog.days || []).length; d++) {
      const day = prog.days[d];
      const ex = (day.exercises || []).find(e => String(e.name || "").trim().toLowerCase() === targetName);
      if (!ex) continue;
      for (let k = 0; k < keys.length; k++) {
        const rows = logs[keys[k]]?.[ex.id];
        if (Array.isArray(rows) && rows.some(r => r && (r.weight || r.reps))) {
          return {
            muscle: ex.muscle || muscleName || "",
            restSec: 60,
            sets: rows.map(r => ({ weight: r.weight || "", reps: r.reps || "", done: false }))
          };
        }
      }
    }
  }
  return null;
}

function getCatalogByMuscle(muscleFilter) {
  ensureFreeWorkoutState();
  const mNorm = normalizeMuscleLabel(muscleFilter).toLowerCase();
  const names = new Set();

  (state.freeSessions || []).forEach(s => {
    (s.exercises || []).forEach(ex => {
      if (!ex?.name) return;
      if (!mNorm || normalizeMuscleLabel(ex.muscle).toLowerCase() === mNorm) {
        names.add(String(ex.name).trim());
      }
    });
  });

  (state.programs || []).forEach(p => {
    (p.days || []).forEach(d => {
      (d.exercises || []).forEach(ex => {
        if (!ex?.name) return;
        if (!mNorm || normalizeMuscleLabel(ex.muscle).toLowerCase() === mNorm) {
          names.add(String(ex.name).trim());
        }
      });
    });
  });

  return Array.from(names).sort((a, b) => a.localeCompare(b, "it"));
}

function initFreeDraft() {
  const iso = (typeof todayIso === "function") ? todayIso() : new Date().toISOString().slice(0, 10);
  freeDraft = {
    id: "free_" + Date.now(),
    date: iso,
    exercises: [
      { id: "fex_0", muscle: "", name: "", restSec: 60, sets: [{ weight: "", reps: "", done: false }] }
    ]
  };
  freeCurrentExIndex = 0;
}

function openFreeWorkoutModal() {
  ensureFreeWorkoutState();
  if (!freeDraft) initFreeDraft();
  switchToSubView("freeWorkout");
  timerSeconds = 60;
  if (typeof updateTimerUI === "function") updateTimerUI();
  renderFreeWorkoutScreen();
}

// Alias di compatibilità
function openFreeWorkoutView() {
  openFreeWorkoutModal();
}

function onFreeDateChange(val) {
  if (!freeDraft) initFreeDraft();
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) freeDraft.date = val;
}

function populateFreeMuscleDropdown(selectedMuscle = "") {
  const sel = document.getElementById("freeMuscleSelect");
  if (!sel) return;
  const groups = getAllMuscleGroups();
  sel.innerHTML =
    `<option value="">Seleziona gruppo...</option>` +
    groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("") +
    `<option value="__new__">+ Nuovo gruppo...</option>`;
  if (selectedMuscle && groups.includes(selectedMuscle)) sel.value = selectedMuscle;
}

function onFreeMuscleChange(val) {
  const inpNew = document.getElementById("freeNewMuscleInput");
  if (inpNew) {
    const isNew = val === "__new__";
    inpNew.style.display = isNew ? "block" : "none";
    if (isNew) inpNew.focus();
    else inpNew.value = "";
  }
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (ex && val !== "__new__") ex.muscle = val;
  populateFreeExerciseDropdown(val === "__new__" ? "" : val, "");
}

function populateFreeExerciseDropdown(muscleVal, selectedName = "") {
  const sel = document.getElementById("freeExerciseSelect");
  if (!sel) return;
  const list = getCatalogByMuscle(muscleVal);
  sel.innerHTML =
    `<option value="">Scegli esercizio memorizzato...</option>` +
    list.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
  if (selectedName && list.includes(selectedName)) sel.value = selectedName;
}

function onFreeExerciseSelect(nameVal) {
  const inp = document.getElementById("freeExerciseNameInput");
  if (inp && nameVal) inp.value = nameVal;
  loadLastLogIntoCurrentFreeExercise(nameVal);
}

function onFreeExerciseNameTyped(nameVal) {
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (!ex) return;
  ex.name = nameVal;
}

function loadLastLogIntoCurrentFreeExercise(nameVal) {
  if (!freeDraft) return;
  const ex = freeDraft.exercises[freeCurrentExIndex];
  if (!ex) return;

  const muscleSel = document.getElementById("freeMuscleSelect")?.value || "";
  const muscleNew = document.getElementById("freeNewMuscleInput")?.value || "";
  const muscle = muscleSel === "__new__" ? normalizeMuscleLabel(muscleNew) : muscleSel;

  ex.name = String(nameVal || "").trim();
  if (muscle) ex.muscle = muscle;

  const last = findLastExerciseLog(ex.name, ex.muscle);
  if (last && Array.isArray(last.sets) && last.sets.length > 0) {
    ex.sets = last.sets.map(r => ({ weight: r.weight || "", reps: r.reps || "", done: false }));
    showToast("Caricato ultimo log memorizzato");
  }
  renderFreeSetsList();
}

function addFreeSetRow() {
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (!ex) return;
  const lastRow = ex.sets[ex.sets.length - 1] || { weight: "", reps: "" };
  ex.sets.push({ weight: lastRow.weight || "", reps: lastRow.reps || "", done: false });
  renderFreeSetsList();
}

function removeFreeSetRow() {
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (!ex || ex.sets.length <= 1) {
    showToast("Deve restare almeno 1 serie");
    return;
  }
  ex.sets.pop();
  renderFreeSetsList();
}

function updateFreeSetValue(idx, field, val) {
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (!ex || !ex.sets[idx]) return;
  ex.sets[idx][field] = val;
}

function toggleFreeSetDone(idx) {
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (!ex || !ex.sets[idx]) return;
  const row = ex.sets[idx];
  const hasVal = String(row.weight || "").trim() || String(row.reps || "").trim();
  if (!row.done && !hasVal) {
    showToast("Inserisci kg o rep prima di spuntare");
    return;
  }
  row.done = !row.done;
  renderFreeSetsList();

  if (row.done) {
    const tb = document.getElementById("timerBar");
    if (tb) tb.classList.add("visible");
    const sec = Number(ex.restSec);
    const safeSec = (!isNaN(sec) && sec > 0) ? sec : 60;
    if (typeof startTimerWithSeconds === "function") {
      startTimerWithSeconds(safeSec);
    }
  }
}

function commitCurrentFreeExerciseToDraft() {
  if (!freeDraft) return false;
  const ex = freeDraft.exercises[freeCurrentExIndex];
  if (!ex) return false;

  const muscleSel = document.getElementById("freeMuscleSelect")?.value || "";
  const muscleNew = document.getElementById("freeNewMuscleInput")?.value || "";
  const rawMuscle = muscleSel === "__new__" ? muscleNew : muscleSel;
  const muscle = rawMuscle ? registerCustomMuscleGroup(rawMuscle) : "";
  const name = (document.getElementById("freeExerciseNameInput")?.value || "").trim();

  if (!name) return false;
  ex.muscle = muscle;
  ex.name = name;
  return true;
}

function nextFreeExerciseCycle() {
  if (!commitCurrentFreeExerciseToDraft()) {
    showToast("Inserisci o seleziona un esercizio prima di passare al successivo");
    return;
  }
  const current = freeDraft.exercises[freeCurrentExIndex];
  freeDraft.exercises.push({
    id: "fex_" + Date.now() + "_" + freeDraft.exercises.length,
    muscle: current.muscle || "",
    name: "",
    restSec: 60,
    sets: [{ weight: "", reps: "", done: false }]
  });
  freeCurrentExIndex = freeDraft.exercises.length - 1;
  timerSeconds = 60;
  if (typeof updateTimerUI === "function") updateTimerUI();
  renderFreeWorkoutScreen();
  showToast("Esercizio salvato nella seduta: scegli il prossimo");
}

function selectFreeExerciseTab(idx) {
  if (!freeDraft || idx < 0 || idx >= freeDraft.exercises.length) return;
  commitCurrentFreeExerciseToDraft();
  freeCurrentExIndex = idx;
  renderFreeWorkoutScreen();
}

function saveFreeWorkoutSession() {
  ensureFreeWorkoutState();
  if (!freeDraft) {
    showToast("Nessun allenamento da salvare");
    return;
  }
  commitCurrentFreeExerciseToDraft();

  const validExercises = freeDraft.exercises.filter(ex =>
    String(ex.name || "").trim() &&
    Array.isArray(ex.sets) &&
    ex.sets.some(r => String(r.weight || "").trim() || String(r.reps || "").trim() || r.done)
  );

  if (validExercises.length === 0) {
    showToast("Compila almeno un esercizio con serie prima di salvare");
    return;
  }

  const logsMap = {};
  const normalizedExercises = validExercises.map((ex, i) => {
    const exId = ex.id || ("fex_" + i);
    logsMap[exId] = ex.sets.map(r => ({
      weight: String(r.weight || "").trim(),
      reps: String(r.reps || "").trim(),
      done: Boolean(r.done)
    }));
    return {
      id: exId,
      muscle: ex.muscle || "",
      name: ex.name.trim(),
      sets: ex.sets.length,
      restSec: ex.restSec || 60
    };
  });

  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(freeDraft.date)
    ? freeDraft.date
    : ((typeof todayIso === "function") ? todayIso() : new Date().toISOString().slice(0, 10));

  const sessionRecord = {
    id: "free_" + Date.now(),
    date: dateIso,
    title: "Allenamento Libero",
    exercises: normalizedExercises,
    logs: logsMap,
    savedAt: new Date().toISOString()
  };

  state.freeSessions.unshift(sessionRecord);

  if (!state.sessionDates || typeof state.sessionDates !== "object") state.sessionDates = {};
  if (!Array.isArray(state.sessionDates[dateIso])) state.sessionDates[dateIso] = [];
  state.sessionDates[dateIso].push({
    key: `free__${sessionRecord.id}`,
    isFree: true,
    sessionId: sessionRecord.id,
    programName: "Allenamento Libero",
    dayName: "Libero",
    recordedAt: sessionRecord.savedAt
  });

  saveState();
  freeDraft = null;
  freeCurrentExIndex = 0;
  showToast("Allenamento libero salvato!");
  backToDashboard();
}

function renderFreeSetsList() {
  const wrap = document.getElementById("freeSetsList");
  const ex = freeDraft?.exercises?.[freeCurrentExIndex];
  if (!wrap || !ex) return;

  wrap.innerHTML = ex.sets.map((row, idx) => `
    <div class="set-row ${row.done ? "done" : ""}">
      <div class="set-label">S${idx + 1}</div>
      <div class="input-wrap">
        <input type="text" inputmode="decimal" placeholder="kg" value="${escapeHtml(row.weight || "")}"
          oninput="updateFreeSetValue(${idx}, 'weight', this.value)" />
        <span class="input-unit">kg</span>
      </div>
      <div class="input-wrap">
        <input type="number" inputmode="numeric" placeholder="rep" value="${escapeHtml(row.reps || "")}"
          oninput="updateFreeSetValue(${idx}, 'reps', this.value)" />
        <span class="input-unit">rep</span>
      </div>
      <button type="button" class="check-btn ${row.done ? "checked" : ""}" onclick="toggleFreeSetDone(${idx})">✓</button>
    </div>
  `).join("");
}

function renderFreeWorkoutScreen() {
  if (!freeDraft) initFreeDraft();
  const dateInp = document.getElementById("freeDateInput");
  if (dateInp) dateInp.value = freeDraft.date;

  const tabs = document.getElementById("freeExTabs");
  if (tabs) {
    tabs.innerHTML = freeDraft.exercises.map((ex, i) => `
      <button type="button" class="day-tab ${i === freeCurrentExIndex ? "active" : ""}" onclick="selectFreeExerciseTab(${i})">
        ${i + 1}. ${escapeHtml(ex.name || "Esercizio")}
      </button>
    `).join("");
  }

  const cur = freeDraft.exercises[freeCurrentExIndex] || { muscle: "", name: "", sets: [] };
  populateFreeMuscleDropdown(cur.muscle || "");
  const newMuscleInp = document.getElementById("freeNewMuscleInput");
  if (newMuscleInp) { newMuscleInp.value = ""; newMuscleInp.style.display = "none"; }

  populateFreeExerciseDropdown(cur.muscle || "", cur.name || "");
  const nameInp = document.getElementById("freeExerciseNameInput");
  if (nameInp) nameInp.value = cur.name || "";

  renderFreeSetsList();
}

function computeFreeSessionMetrics(session, muscleFilter) {
  const filter = (muscleFilter && muscleFilter !== "__all__") ? normalizeMuscleLabel(muscleFilter).toLowerCase() : null;
  let volume = 0, maxLoad = 0, sumWeight = 0, weightCount = 0;

  (session?.exercises || []).forEach(ex => {
    if (filter && normalizeMuscleLabel(ex.muscle).toLowerCase() !== filter) return;
    const rows = session.logs?.[ex.id] || [];
    rows.forEach(r => {
      const w = parseFloat(String(r.weight || "").replace(",", "."));
      const rep = parseFloat(String(r.reps || "").replace(",", "."));
      if (!isNaN(w) && w > 0) {
        if (w > maxLoad) maxLoad = w;
        sumWeight += w;
        weightCount++;
        if (!isNaN(rep) && rep > 0) volume += w * rep;
      }
    });
  });

  return {
    volume: Math.round(volume),
    maxLoad: Number(maxLoad.toFixed(1)),
    intensity: weightCount > 0 ? Number((sumWeight / weightCount).toFixed(1)) : 0,
    hasData: volume > 0 || maxLoad > 0 || weightCount > 0
  };
}