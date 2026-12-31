/* ==================== GRAFICI DEDICATI ==================== */
const DAY_PALETTE = ["#38bdf8", "#10b981", "#f59e0b", "#f472b6", "#a78bfa", "#fb7185", "#2dd4bf"];
const FREE_SERIES_COLOR = "#f97316";

function renderLineChart(svgId, points, strokeColor) {
  const svg = document.getElementById(svgId);
  if (!svg) return;
  const W = 360, H = 175, padL = 42, padR = 14, padT = 16, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;

  if (!points || points.length === 0) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" fill="#94a3b8" font-size="12" text-anchor="middle">Completa un allenamento per iniziare</text>`;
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

function normalizeChartMuscle(raw) {
  if (typeof normalizeMuscleLabel === "function") return normalizeMuscleLabel(raw);
  return String(raw || "").trim();
}

function getProgramMuscleGroups(prog) {
  const set = new Set();
  if (prog && Array.isArray(prog.days)) {
    prog.days.forEach(d => {
      (d.exercises || []).forEach(ex => {
        const m = normalizeChartMuscle(ex.muscle);
        if (m) set.add(m);
      });
    });
  }
  if (typeof state !== "undefined" && Array.isArray(state.freeSessions)) {
    state.freeSessions.forEach(sess => {
      (sess.exercises || []).forEach(ex => {
        const m = normalizeChartMuscle(ex.muscle);
        if (m) set.add(m);
      });
    });
  }
  if (typeof getAllMuscleGroups === "function") {
    getAllMuscleGroups().forEach(m => {
      const clean = normalizeChartMuscle(m);
      if (clean) set.add(clean);
    });
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
}

function fallbackFreeSessionMetrics(session, muscleFilter) {
  const filter = (muscleFilter && muscleFilter !== "__all__") ? normalizeChartMuscle(muscleFilter).toLowerCase() : null;
  let volume = 0, maxLoad = 0, sumWeight = 0, weightCount = 0;

  (session?.exercises || []).forEach(ex => {
    if (filter && normalizeChartMuscle(ex.muscle).toLowerCase() !== filter) return;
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

function getFreeMetricsForSession(session, muscleFilter) {
  if (typeof computeFreeSessionMetrics === "function") {
    return computeFreeSessionMetrics(session, muscleFilter);
  }
  return fallbackFreeSessionMetrics(session, muscleFilter);
}

function getFreeWeekBuckets(prog, weeksCount, muscleFilter) {
  const buckets = Array.from({ length: weeksCount }, (_, i) => ({
    week: i + 1,
    volume: 0,
    maxLoad: 0,
    sumInt: 0,
    intCount: 0,
    hasData: false
  }));

  if (typeof state === "undefined" || !Array.isArray(state.freeSessions) || state.freeSessions.length === 0) {
    return buckets;
  }

  const startMs = prog && prog.startDate ? Date.parse(prog.startDate) : NaN;
  const fallbackWeek = Math.max(1, Math.min(weeksCount, Number(prog?.currentWeek) || 1));

  state.freeSessions.forEach(sess => {
    const m = getFreeMetricsForSession(sess, muscleFilter);
    if (!m.hasData) return;

    let weekIdx = fallbackWeek - 1;
    if (!isNaN(startMs) && sess.date) {
      const sessMs = Date.parse(sess.date);
      if (!isNaN(sessMs)) {
        const diffWeeks = Math.floor((sessMs - startMs) / (7 * 24 * 60 * 60 * 1000));
        weekIdx = Math.max(0, Math.min(weeksCount - 1, diffWeeks));
      }
    }

    const b = buckets[weekIdx];
    b.volume += m.volume;
    if (m.maxLoad > b.maxLoad) b.maxLoad = m.maxLoad;
    if (m.intensity > 0) {
      b.sumInt += m.intensity;
      b.intCount++;
    }
    b.hasData = true;
  });

  return buckets.map(b => ({
    week: b.week,
    label: `S${b.week}`,
    volume: Math.round(b.volume),
    maxLoad: Number(b.maxLoad.toFixed(1)),
    intensity: b.intCount > 0 ? Number((b.sumInt / b.intCount).toFixed(1)) : 0,
    hasData: b.hasData
  }));
}

function computeSessionMetrics(prog, week, day, muscleFilter) {
  if (!prog) return { label: "", volume: 0, maxLoad: 0, intensity: 0, hasData: false };
  const sKey = getSessionKey(week, day.id);
  const dayLogs = (prog.logs && prog.logs[sKey]) ? prog.logs[sKey] : {};
  const filter = (muscleFilter && muscleFilter !== "__all__") ? normalizeChartMuscle(muscleFilter).toLowerCase() : null;
  let volume = 0, maxLoad = 0, sumWeight = 0, weightCount = 0;

  (day.exercises || []).forEach(ex => {
    if (filter && normalizeChartMuscle(ex.muscle).toLowerCase() !== filter) return;
    const sets = dayLogs[ex.id] || [];
    sets.forEach(s => {
      const w = parseFloat(String(s.weight || "").replace(",", "."));
      const r = getSetTotalReps(s); // nel rest-pause contano anche le mini-serie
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

function renderMultiLineChart(svgId, legendId, daysList, weeksCount, metricKey, muscleFilter) {
  const svg = document.getElementById(svgId);
  const legend = document.getElementById(legendId);
  if (!svg) return;
  const W = 360, H = 175, padL = 42, padR = 14, padT = 16, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;

  const baseProg = getActiveProgram() || (state.programs && state.programs[0]);
  const filter = (muscleFilter && muscleFilter !== "__all__") ? muscleFilter : null;

  const seriesPerDay = (daysList || []).map((day, dIdx) => {
    const color = DAY_PALETTE[dIdx % DAY_PALETTE.length];
    const pts = [];
    for (let w = 1; w <= weeksCount; w++) {
      const m = computeSessionMetrics(baseProg, w, day, filter);
      pts.push({ week: w, label: `S${w}`, value: m[metricKey] || 0, hasData: m.hasData });
    }
    return { dayId: day.id, dayName: day.name, color, pts };
  }).filter(s => !filter || s.pts.some(p => p.hasData));

  const freeBuckets = getFreeWeekBuckets(baseProg, Math.max(1, weeksCount), filter);
  const freePts = freeBuckets.map(b => ({ week: b.week, label: b.label, value: b[metricKey] || 0, hasData: b.hasData }));
  if (freePts.some(p => p.hasData)) {
    seriesPerDay.push({
      dayId: "__free__",
      dayName: "Libero",
      color: FREE_SERIES_COLOR,
      pts: freePts
    });
  }

  const allVals = seriesPerDay.flatMap(s => s.pts.filter(p => p.hasData).map(p => p.value));
  if (seriesPerDay.length === 0 || weeksCount < 1 || allVals.length === 0) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" fill="#94a3b8" font-size="12" text-anchor="middle">Completa un allenamento per iniziare</text>`;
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

  if (typeof state !== "undefined" && Array.isArray(state.freeSessions)) {
    state.freeSessions.forEach(sess => {
      const fm = getFreeMetricsForSession(sess, selectedMuscle);
      if (fm.hasData) {
        lastVol += fm.volume;
        if (fm.maxLoad > lastLoad) lastLoad = fm.maxLoad;
        if (lastInt > 0 && fm.intensity > 0) {
          lastInt = Number(((lastInt + fm.intensity) / 2).toFixed(1));
        } else if (fm.intensity > 0) {
          lastInt = fm.intensity;
        }
      }
    });
  }

  document.getElementById("chartVolBadge").textContent = `${lastVol} kg·rip`;
  document.getElementById("chartLoadBadge").textContent = `${lastLoad} kg`;
  document.getElementById("chartIntBadge").textContent = `${lastInt} kg`;

  renderMultiLineChart("chartVolumeSvg", "chartVolumeLegend", daysList, dur, "volume", selectedMuscle);
  renderMultiLineChart("chartMaxLoadSvg", "chartMaxLoadLegend", daysList, dur, "maxLoad", selectedMuscle);
  renderMultiLineChart("chartIntensitySvg", "chartIntensityLegend", daysList, dur, "intensity", selectedMuscle);
}