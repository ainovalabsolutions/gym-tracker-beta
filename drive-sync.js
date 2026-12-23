/* ==================== GOOGLE DRIVE SYNC (appDataFolder + CONFLICT SAFE) ==================== */
    const GDRIVE_CLIENT_ID = "266653961250-becvv481hvr46okibqv655pj7lm5lnvn.apps.googleusercontent.com";
    const GDRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    const GDRIVE_BACKUP_FILENAME = "gym_tracker_backup.json";
    const GDRIVE_META_KEY = "gym_tracker_gdrive_meta_v1";

    let gdriveTokenClient = null;
    let gdriveAccessToken = null;
    let gdriveFileId = null;
    let gdriveSyncTimer = null;
    let gdriveIsSyncing = false;

    function getGDriveMeta() {
      try { return JSON.parse(localStorage.getItem(GDRIVE_META_KEY) || "{}"); }
      catch (e) { return {}; }
    }

    function setGDriveMeta(meta) {
      try { localStorage.setItem(GDRIVE_META_KEY, JSON.stringify(meta || {})); }
      catch (e) {}
    }

    function updateGDriveUI(status, detail) {
      const badge = document.getElementById("gdriveStatusBadge");
      const text = document.getElementById("gdriveStatusText");
      const connectBtn = document.getElementById("gdriveConnectBtn");
      const syncBtn = document.getElementById("gdriveSyncNowBtn");
      const discBtn = document.getElementById("gdriveDisconnectBtn");

      const connected = Boolean(gdriveAccessToken);
      if (badge) badge.textContent = status || (connected ? "Connesso" : "Solo locale");
      if (text && detail) text.textContent = detail;
      if (connectBtn) connectBtn.style.display = connected ? "none" : "inline-block";
      if (syncBtn) syncBtn.style.display = connected ? "inline-block" : "none";
      if (discBtn) discBtn.style.display = connected ? "inline-block" : "none";
    }

    function initGDriveTokenClient() {
      if (typeof google === "undefined" || !google.accounts || !google.accounts.oauth2) return false;
      if (!gdriveTokenClient) {
        gdriveTokenClient = google.accounts.oauth2.initTokenClient({
          client_id: GDRIVE_CLIENT_ID,
          scope: GDRIVE_SCOPE,
          callback: async (tokenResponse) => {
            if (tokenResponse && tokenResponse.error) {
              updateGDriveUI("Errore", "Accesso Google annullato o non autorizzato.");
              showToast("Accesso Google non riuscito");
              return;
            }
            gdriveAccessToken = tokenResponse.access_token;
            const meta = getGDriveMeta();
            meta.connected = true;
            setGDriveMeta(meta);
            updateGDriveUI("Connesso", "Sincronizzazione con Google Drive in corso...");
            await initialGDriveSync();
          }
        });
      }
      return true;
    }

    function connectGoogleDrive() {
      if (window.location.protocol !== "https:" && window.location.hostname !== "localhost") {
        showToast("Apri l'app dal link HTTPS di GitHub Pages");
        return;
      }
      if (!initGDriveTokenClient()) {
        showToast("Servizio Google non ancora caricato, riprova tra 1 secondo");
        return;
      }
      gdriveTokenClient.requestAccessToken({ prompt: "consent" });
    }

    function disconnectGoogleDrive() {
      if (gdriveAccessToken && typeof google !== "undefined" && google.accounts && google.accounts.oauth2) {
        google.accounts.oauth2.revoke(gdriveAccessToken, () => {});
      }
      gdriveAccessToken = null;
      gdriveFileId = null;
      setGDriveMeta({ connected: false });
      updateGDriveUI("Solo locale", "Account scollegato. I dati restano salvati in locale su questo dispositivo.");
      showToast("Google Drive scollegato");
    }

    async function findGDriveBackupFile() {
      const q = encodeURIComponent(`name='${GDRIVE_BACKUP_FILENAME}' and trashed=false`);
      const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`, {
        headers: { Authorization: `Bearer ${gdriveAccessToken}` }
      });
      if (!res.ok) throw new Error("Drive list error " + res.status);
      const data = await res.json();
      return (data.files && data.files.length > 0) ? data.files[0] : null;
    }

    async function downloadGDriveBackup(fileId) {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { Authorization: `Bearer ${gdriveAccessToken}` }
      });
      if (!res.ok) throw new Error("Drive download error " + res.status);
      return await res.json();
    }

    async function uploadGDriveBackup() {
      const nowIso = new Date().toISOString();
      state.lastSyncedAt = nowIso;
      state.pendingSync = false;
      const payload = JSON.stringify(state);
      const metadata = { name: GDRIVE_BACKUP_FILENAME, mimeType: "application/json" };
      if (!gdriveFileId) metadata.parents = ["appDataFolder"];

      const boundary = "-------gymTrackerBoundary" + Date.now();
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${payload}\r\n--${boundary}--`;

      const url = gdriveFileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${gdriveFileId}?uploadType=multipart&fields=id,modifiedTime`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime`;

      const res = await fetch(url, {
        method: gdriveFileId ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${gdriveAccessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` },
        body
      });
      if (!res.ok) throw new Error("Drive upload error " + res.status);
      const data = await res.json();
      gdriveFileId = data.id;
      localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
      return data;
    }

    async function initialGDriveSync() {
      if (!gdriveAccessToken || gdriveIsSyncing) return;
      if (!navigator.onLine) {
        state.pendingSync = true;
        localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
        updateGDriveUI("Offline (in coda)", "Nessuna rete: le modifiche restano in locale e partiranno appena torni online.");
        return;
      }
      gdriveIsSyncing = true;
      try {
        const file = await findGDriveBackupFile();
        if (file) {
          gdriveFileId = file.id;
          const remoteData = await downloadGDriveBackup(file.id);
          const normalized = normalizeImportedData(remoteData);
          if (normalized) {
            const localTs = Date.parse(state.updatedAt || 0) || 0;
            const remoteTs = Date.parse(normalized.updatedAt || remoteData.updatedAt || file.modifiedTime || 0) || 0;
            const baseTs = Date.parse(state.lastSyncedAt || 0) || 0;

            const localChanged = Boolean(state.pendingSync) || (localTs > baseTs);
            const remoteChanged = remoteTs > baseTs;

            if (localChanged && remoteChanged && localTs !== remoteTs) {
              const useRemote = confirm(
                `Conflitto di sincronizzazione rilevato.\n` +
                `Locale: ${new Date(localTs).toLocaleString("it-IT")}\n` +
                `Drive: ${new Date(remoteTs).toLocaleString("it-IT")}\n\n` +
                `OK = Usa i dati da Google Drive\nAnnulla = Mantieni i dati locali e caricali su Drive`
              );
              if (useRemote) {
                normalized.lastSyncedAt = new Date().toISOString();
                normalized.pendingSync = false;
                state = normalized;
                localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
                applyTheme(getCurrentTheme());
                applyTimerSoundUI();
                renderDashboard();
                updateTimerUI();
                updateGDriveUI("Sincronizzato", "Conflitto risolto: applicati i dati da Drive.");
                showToast("Dati Drive applicati!");
                return;
              }
            } else if (remoteTs > localTs && !localChanged) {
              normalized.lastSyncedAt = new Date().toISOString();
              normalized.pendingSync = false;
              state = normalized;
              localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
              applyTheme(getCurrentTheme());
              applyTimerSoundUI();
              renderDashboard();
              updateTimerUI();
              const nowStr = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
              updateGDriveUI("Sincronizzato", `Dati più recenti ripristinati da Drive alle ${nowStr}.`);
              showToast("Backup caricato da Google Drive!");
              return;
            }
          }
        }
        await uploadGDriveBackup();
        const nowStr = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
        updateGDriveUI("Sincronizzato", `Backup salvato su Drive alle ${nowStr}.`);
        showToast("Backup sincronizzato su Google Drive!");
      } catch (err) {
        console.error("Errore sync iniziale Drive:", err);
        updateGDriveUI("Errore sync", "Impossibile sincronizzare con Drive. Riprova.");
        showToast("Errore sincronizzazione Drive");
      } finally {
        gdriveIsSyncing = false;
      }
    }

    async function syncToGoogleDrive(manual) {
      if (!gdriveAccessToken) { if (manual) connectGoogleDrive(); return; }
      if (!navigator.onLine) {
        state.pendingSync = true;
        localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(state));
        updateGDriveUI("Offline (in coda)", "Sei offline: i dati verranno inviati appena torna la connessione.");
        if (manual) showToast("Offline: salvataggio in coda");
        return;
      }
      if (gdriveIsSyncing) return;
      gdriveIsSyncing = true;
      try {
        updateGDriveUI("Salvataggio...", "Invio dati a Google Drive...");
        if (!gdriveFileId) {
          const file = await findGDriveBackupFile();
          if (file) gdriveFileId = file.id;
        }
        await uploadGDriveBackup();
        const nowStr = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
        updateGDriveUI("Sincronizzato", `Ultimo backup su Drive: ${nowStr}.`);
        if (manual) showToast("Salvato su Google Drive!");
      } catch (err) {
        console.error("Errore upload Drive:", err);
        if (String(err.message || "").includes("401")) {
          gdriveAccessToken = null;
          updateGDriveUI("Sessione scaduta", "Tocca 'Collega Google Drive' per rinnovare l'accesso.");
        } else {
          updateGDriveUI("Errore sync", "Salvataggio cloud non riuscito (i dati locali sono al sicuro).");
        }
        if (manual) showToast("Errore salvataggio Drive");
      } finally {
        gdriveIsSyncing = false;
      }
    }

    function scheduleGoogleDriveSync() {
      if (!gdriveAccessToken) return;
      clearTimeout(gdriveSyncTimer);
      gdriveSyncTimer = setTimeout(() => { syncToGoogleDrive(false); }, 2500);
    }

    window.addEventListener("online", () => {
      if (gdriveAccessToken && state.pendingSync) {
        syncToGoogleDrive(false);
      }
    });

    updateGDriveUI("Solo locale", getGDriveMeta().connected
      ? "Tocca 'Collega Google Drive' per riattivare la sincronizzazione di questa sessione."
      : "Collega il tuo account Google per salvare e sincronizzare automaticamente su Drive (cartella privata app).");
