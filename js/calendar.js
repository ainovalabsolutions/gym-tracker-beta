// ===== js/calendar.js =====
// Gestione obiettivo principale, calendario sedute, note giornaliere e spostamenti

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

  // 1. Sedute da state.sessionDates (schede + allenamenti liberi)
  Object.keys(state.sessionDates || {}).forEach(iso => {
    const list = state.sessionDates[iso] || [];
    list.forEach(rec => {
      // Allenamento Libero
      if (rec.isFree) {
        const freeSess = (state.freeSessions || []).find(s => s.id === rec.sessionId);
        if (!freeSess) return;
        const lines = [];
        (freeSess.exercises || []).forEach(ex => {
          const rows = (freeSess.logs && freeSess.logs[ex.id]) || [];
          const doneOrFilled = rows.filter(s => s && (s.done || hasValidSetMetrics(s))).length;
          if (doneOrFilled > 0) {
            lines.push(`${ex.name}: ${doneOrFilled}/${rows.length} serie`);
          }
        });
        if (lines.length > 0) {
          addEntry(iso, {
            isWorkout: true,
            isFree: true,
            recordKey: rec.key || `free__${freeSess.id}`,
            programId: "free",
            program: "Allenamento Libero",
            sessionKey: freeSess.id,
            dayName: "Libero",
            lines,
            note: ""
          });
        }
        return;
      }

      // Seduta da scheda normale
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
          isFree: false,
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

  // 2. Fallback: eventuali sessioni libere presenti in state.freeSessions ma non ancora in sessionDates
  (state.freeSessions || []).forEach(freeSess => {
    const iso = freeSess.date;
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    const lines = [];
    (freeSess.exercises || []).forEach(ex => {
      const rows = (freeSess.logs && freeSess.logs[ex.id]) || [];
      const doneOrFilled = rows.filter(s => s && (s.done || hasValidSetMetrics(s))).length;
      if (doneOrFilled > 0) {
        lines.push(`${ex.name}: ${doneOrFilled}/${rows.length} serie`);
      }
    });
    if (lines.length > 0) {
      addEntry(iso, {
        isWorkout: true,
        isFree: true,
        recordKey: `free__${freeSess.id}`,
        programId: "free",
        program: "Allenamento Libero",
        sessionKey: freeSess.id,
        dayName: "Libero",
        lines,
        note: ""
      });
    }
  });

  // 3. Rilevazioni peso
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
    if (hasWorkout && hasWeight) {
      icons.push(`<img src="icons/cal_both.png" class="cal-cell-ico" alt="Allenamento e peso" />`);
    } else {
      if (hasWorkout) icons.push(`<img src="icons/cal_workout.png" class="cal-cell-ico" alt="Allenamento" />`);
      if (hasWeight) icons.push(`<img src="icons/cal_weight.png" class="cal-cell-ico" alt="Peso" />`);
    }
    if (hasDayNote) icons.push(`<img src="icons/cal_note.png" class="cal-cell-ico" alt="Nota" />`);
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
        <span>Note del giorno</span>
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
    const icon = en.isWorkout
      ? `<img src="icons/cal_workout.png" class="cal-ico" alt="Allenamento" /> `
      : (en.programId === "weight"
          ? `<img src="icons/cal_weight.png" class="cal-ico" alt="Peso" /> `
          : "• ");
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
  if (recIndex !== -1) {
    const [moved] = srcList.splice(recIndex, 1);
    if (srcList.length === 0) delete state.sessionDates[fromIso];
    moved.recordedAt = new Date().toISOString();
    if (!Array.isArray(state.sessionDates[newIso])) state.sessionDates[newIso] = [];
    if (!state.sessionDates[newIso].some(r => (r.key || `${r.programId}__${r.sessionKey}`) === recordKey)) {
      state.sessionDates[newIso].push(moved);
    }
  }

  if (programId === "free") {
    const freeSess = (state.freeSessions || []).find(s => s.id === sessionKey);
    if (freeSess) freeSess.date = newIso;
  } else {
    const prog = (state.programs || []).find(p => p.id === programId);
    if (prog) {
      if (!prog.sessionDatesMap || typeof prog.sessionDatesMap !== "object") prog.sessionDatesMap = {};
      if (prog.sessionDatesMap[sessionKey] === fromIso || !prog.sessionDatesMap[sessionKey]) {
        prog.sessionDatesMap[sessionKey] = newIso;
      }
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
  const msg = programId === "free"
    ? "Eliminare definitivamente questo allenamento libero?"
    : "Rimuovere questa seduta dal calendario? (I log delle serie restano nella scheda)";
  if (!confirm(msg)) return;
  ensureStateExtensions();

  if (Array.isArray(state.sessionDates[iso])) {
    state.sessionDates[iso] = state.sessionDates[iso].filter(
      r => (r.key || `${r.programId}__${r.sessionKey}`) !== recordKey
    );
    if (state.sessionDates[iso].length === 0) delete state.sessionDates[iso];
  }

  if (programId === "free") {
    state.freeSessions = (state.freeSessions || []).filter(s => s.id !== sessionKey);
  } else {
    const prog = (state.programs || []).find(p => p.id === programId);
    if (prog && prog.sessionDatesMap && prog.sessionDatesMap[sessionKey] === iso) {
      delete prog.sessionDatesMap[sessionKey];
    }
  }

  saveState();
  renderGoalCalendar();
  showToast("Seduta rimossa dal calendario");
}