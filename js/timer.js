// ===== js/timer.js =====
// Gestione timer di recupero e suoni di notifica

const CUSTOM_SOUND_STORAGE_KEY = "gym_custom_timer_sound_v1";
const MAX_CUSTOM_SOUND_BYTES = 900 * 1024; // ~900 KB per restare comodi in localStorage

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function updateTimerUI() {
  const tb = document.getElementById("timerBar");
  if (tb && ((activeView !== "workout" && activeView !== "freeWorkout") || (activeView === "workout" && editMode))) {
    tb.classList.remove("visible");
  }
  const disp = document.getElementById("timerDisplay");
  const btn = document.getElementById("timerToggleBtn");
  disp.textContent = formatTime(timerSeconds);
  disp.classList.toggle("running", timerRunning && timerSeconds > 0);
  disp.classList.toggle("finished", timerSeconds === 0);
  btn.textContent = timerRunning ? "Pausa" : "Avvia";
}

function loadCustomTimerSoundData() {
  try {
    const raw = localStorage.getItem(CUSTOM_SOUND_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function handleCustomTimerSoundFile(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  if (!file.type || !file.type.startsWith("audio/")) {
    showToast("Seleziona un file audio valido");
    event.target.value = "";
    return;
  }
  if (file.size > MAX_CUSTOM_SOUND_BYTES) {
    showToast("Audio troppo grande: usa un file sotto ~900 KB");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const payload = { name: file.name, dataUrl: e.target.result };
    try {
      localStorage.setItem(CUSTOM_SOUND_STORAGE_KEY, JSON.stringify(payload));
      ensureStateExtensions();
      state.timerSound = "custom";
      saveState();
      applyTimerSoundUI();
      playCustomTimerSound();
      showToast(`Audio impostato: ${file.name}`);
    } catch (err) {
      showToast("Spazio locale insufficiente per questo audio");
    }
  };
  reader.readAsDataURL(file);
  event.target.value = "";
}

function clearCustomTimerSound() {
  localStorage.removeItem(CUSTOM_SOUND_STORAGE_KEY);
  const inp = document.getElementById("customTimerSoundInput");
  if (inp) inp.value = "";
  ensureStateExtensions();
  if (state.timerSound === "custom") {
    state.timerSound = "beep";
    saveState();
  }
  applyTimerSoundUI();
  showToast("Audio personalizzato rimosso");
}

function playCustomTimerSound() {
  const saved = loadCustomTimerSoundData();
  if (!saved || !saved.dataUrl) return false;
  try {
    const audio = new Audio(saved.dataUrl);
    audio.play().catch(() => {});
    return true;
  } catch (e) {
    return false;
  }
}

function setTimerSound(soundName) {
  ensureStateExtensions();
  const valid = ["beep", "double", "bell", "custom", "silent"];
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

  const lbl = document.getElementById("customTimerSoundLabel");
  if (lbl) {
    const saved = loadCustomTimerSoundData();
    lbl.textContent = saved?.name ? `File attivo: ${saved.name}` : "Nessun audio personalizzato caricato";
  }

  const verEl = document.getElementById("appVersionBadge");
  if (verEl) verEl.textContent = APP_VERSION;
}

let timerAudioCtx = null;

// Un solo contesto audio riutilizzato; va sbloccato durante un tocco, altrimenti su alcuni telefoni resta muto
function getTimerAudioCtx() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!timerAudioCtx || timerAudioCtx.state === "closed") timerAudioCtx = new AudioCtx();
  if (timerAudioCtx.state !== "running") timerAudioCtx.resume().catch(() => {});
  return timerAudioCtx;
}

// hold = parte della nota a volume pieno prima della dissolvenza
function playTone(ctx, freq, startOffset, duration, type = "square", vol = 0.8, hold = 0.8) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(vol, start + 0.005);
  gain.gain.setValueAtTime(vol, start + Math.max(0.005, duration * hold));
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration);
}

// Volume vicino al massimo e frequenze (1-3 kHz) che gli altoparlanti dei telefoni rendono meglio
function playTimerTones(ctx, mode) {
  if (mode === "double") {
    playTone(ctx, 1320, 0, 0.18);
    playTone(ctx, 1760, 0.26, 0.24);
  } else if (mode === "bell") {
    [0, 0.7].forEach(t => {
      playTone(ctx, 1046.5, t, 1.1, "triangle", 0.55, 0.12);
      playTone(ctx, 2093, t, 0.8, "sine", 0.35, 0.12);
    });
  } else {
    [0, 0.3, 0.6].forEach(t => playTone(ctx, 1320, t, 0.2));
  }
}

function playBeep() {
  ensureStateExtensions();
  const mode = state.timerSound || "beep";
  if (mode === "silent") return;

  if (mode === "custom") {
    if (playCustomTimerSound()) return;
  }

  try {
    const ctx = getTimerAudioCtx();
    if (ctx) playTimerTones(ctx, mode);
  } catch (e) {}
}

function startTimerWithSeconds(sec, endMessage = "Recupero terminato!") {
  clearInterval(timerInterval);
  if (state.timerSound !== "silent") try { getTimerAudioCtx(); } catch (e) {}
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
        showToast(endMessage);
      }
    }
  }, 1000);
}

function toggleTimer() {
  if (timerRunning) { clearInterval(timerInterval); timerRunning = false; updateTimerUI(); }
  else { if (timerSeconds === 0) timerSeconds = 90; startTimerWithSeconds(timerSeconds); }
}

// a timer avviato resta almeno 1s, così il conto alla rovescia termina con l'avviso
function adjustTimer(delta) { timerSeconds = Math.max(timerRunning ? 1 : 0, timerSeconds + delta); updateTimerUI(); }