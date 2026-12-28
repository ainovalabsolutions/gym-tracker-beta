// ===== js/backup.js =====
// Gestione esportazione, normalizzazione e importazione backup JSON

function exportBackup() {
  try {
    const dataStr = JSON.stringify(state, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `gym-tracker-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Errore esportazione backup:", err);
    alert("Impossibile esportare il backup.");
  }
}

function normalizeImportedData(raw) {
  // senza elenco schede non è un backup (es. il JSON di una scheda condivisa): non sovrascrivere i dati
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.programs)) {
    throw new Error("Formato JSON non valido.");
  }
  return raw;
}

function applyImportedText(text) {
  const parsed = JSON.parse(text);
  const normalized = normalizeImportedData(parsed);
  state = normalized;
  if (typeof ensureStateExtensions === "function") ensureStateExtensions();
  if (typeof saveState === "function") saveState();
  if (typeof renderAll === "function") renderAll();
  else if (typeof renderDashboard === "function") {
    renderDashboard();
    if (typeof renderIconDock === "function") renderIconDock();
  } else if (typeof initApp === "function") initApp();
}

function importBackup(input) {
  // Estrae il File sia se viene passato direttamente un Blob/File, sia se viene passato l'evento dell'input
  const file = (input && input.target && input.target.files)
    ? input.target.files[0]
    : (input instanceof Blob ? input : null);

  if (!file) {
    alert("Nessun file selezionato.");
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      applyImportedText(e.target.result);
      alert("Backup importato con successo.");
    } catch (err) {
      console.error("Errore importazione backup:", err);
      alert("File di backup non valido.");
    } finally {
      if (input && input.target) input.target.value = "";
    }
  };
  reader.readAsText(file);
}