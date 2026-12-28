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

  if (mode === "custom") {
    if (playCustomTimerSound()) return;
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume();

    if (mode === "double") {
      playTone(ctx, 880, 0, 0.14, "square", 0.12);
      playTone(ctx, 1175, 0.20, 0.16, "square", 0.12);
    } else if (mode === "bell") {
      playTone(ctx, 1046.5, 0, 0.65, "triangle", 0.22);
      playTone(ctx, 2093, 0, 0.45, "sine", 0.10);
    } else {
      playTone(ctx, 880, 0, 0.25, "sine", 0.16);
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

// a timer avviato resta almeno 1s, così il conto alla rovescia termina con l'avviso
function adjustTimer(delta) { timerSeconds = Math.max(timerRunning ? 1 : 0, timerSeconds + delta); updateTimerUI(); }