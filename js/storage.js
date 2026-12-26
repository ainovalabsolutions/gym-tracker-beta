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
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._hideTimeout);
  t._hideTimeout = setTimeout(() => t.classList.remove("show"), 1900);
}