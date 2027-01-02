// ===== js/pyramid.js =====
// Serie piramidali: ripetizioni diverse per ogni serie, salvate in repsTarget come "12/10/8/6"

const MAX_PYRAMID_SETS = 15;

// Restituisce le ripetizioni serie per serie, oppure null se il testo non è una piramide.
// "12/10/8" e "12-10-8" sono piramidi; "8-12" resta un intervallo uguale per tutte le serie.
// Con due soli valori ("8/12") è una piramide solo se le serie sono 2, altrimenti è un intervallo.
function parsePyramid(text, sets) {
  const str = String(text || "").trim();
  let parts = null;
  if (str.includes("/")) parts = str.split("/").map(p => p.trim()).filter(Boolean);
  else if (/^\d+(?:(?:\s*[-–,]\s*|\s+)\d+){2,}$/.test(str)) parts = str.match(/\d+/g);
  if (!parts || parts.length < 2 || (parts.length === 2 && Number(sets) !== 2) || !parts.every(p => /^\d/.test(p))) return null;
  return parts.slice(0, MAX_PYRAMID_SETS);
}

// Obiettivo di una singola serie (se le serie sono più dei gradini vale l'ultimo)
function getSetRepsTarget(repsTarget, setIdx, sets) {
  const steps = parsePyramid(repsTarget, sets);
  if (!steps) return repsTarget || "";
  return steps[Math.min(setIdx, steps.length - 1)];
}

function getPyramidFields(box) {
  return {
    setsEl: document.getElementById(box.dataset.sets),
    repsEl: document.getElementById(box.dataset.reps)
  };
}

function setPyramidField(el, value) {
  el.value = value;
  // il modulo "nuova scheda" aggiorna la bozza sull'evento input
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function getPyramidInputs(box) {
  return Array.from(box.querySelectorAll("input"), el => el.value.replace(/\//g, "").trim());
}

function renderPyramidBox(box, open, values) {
  const { setsEl, repsEl } = getPyramidFields(box);
  if (!setsEl || !repsEl) return;
  const steps = values || parsePyramid(repsEl.value, setsEl.value) || [];
  const isOpen = open === undefined ? steps.length > 0 : open;
  const count = Math.max(2, Math.min(MAX_PYRAMID_SETS, parseInt(setsEl.value, 10) || 3));

  const inputs = !isOpen ? "" : `
    <div class="pyramid-grid">
      ${Array.from({ length: count }, (_, i) => `
        <label class="pyramid-step">
          <span>S${i + 1}</span>
          <input autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" data-form-type="other" type="text" inputmode="numeric" class="input-dark" placeholder="rep" aria-label="Ripetizioni serie ${i + 1}" value="${escapeHtml(steps.length ? steps[Math.min(i, steps.length - 1)] : "")}" />
        </label>`).join("")}
    </div>
    <div class="card-sub">Ripetizioni di ogni serie. Per aggiungere o togliere serie cambia il numero in "Serie".</div>`;

  box.classList.toggle("open", isOpen);
  box.innerHTML = `<button type="button" class="btn-sm${isOpen ? " active" : ""}" aria-pressed="${isOpen}">${isOpen ? "Piramidale attiva ✕" : "Serie piramidali"}</button>${inputs}`;
  box.querySelector("button").addEventListener("click", () => togglePyramidBox(box, !isOpen));
  box.querySelectorAll("input").forEach(el => el.addEventListener("input", () => writePyramidSteps(box)));
}

function togglePyramidBox(box, open) {
  const { setsEl, repsEl } = getPyramidFields(box);
  if (open) {
    const n = parseInt(setsEl.value, 10);
    if (!(n >= 2)) setPyramidField(setsEl, "3");
    renderPyramidBox(box, true);
    box.querySelector("input")?.focus();
  } else {
    const first = getPyramidInputs(box).find(Boolean);
    if (first) setPyramidField(repsEl, first);
    renderPyramidBox(box, false);
  }
}

// I campi lasciati vuoti prendono il valore della serie prima
function writePyramidSteps(box) {
  const { repsEl } = getPyramidFields(box);
  const values = getPyramidInputs(box);
  let last = values.find(Boolean) || "";
  const steps = values.map(v => (last = v || last));
  setPyramidField(repsEl, last ? steps.join("/") : "");
}

function syncPyramidBoxes() {
  document.querySelectorAll(".pyramid-box").forEach(box => renderPyramidBox(box));
}

document.addEventListener("change", e => {
  const id = e.target.id;
  if (!id) return;
  const box = Array.from(document.querySelectorAll(".pyramid-box")).find(b => b.dataset.sets === id || b.dataset.reps === id);
  if (!box) return;
  const { setsEl, repsEl } = getPyramidFields(box);
  if (id === box.dataset.reps) {
    // piramide scritta a mano: il numero di serie segue i gradini
    const steps = parsePyramid(repsEl.value, setsEl.value);
    if (steps) setPyramidField(setsEl, String(steps.length));
    renderPyramidBox(box);
  } else if (box.querySelector(".pyramid-grid")) {
    if (parseInt(setsEl.value, 10) === 1) { togglePyramidBox(box, false); return; }
    const values = getPyramidInputs(box);
    renderPyramidBox(box, true, values);
    if (values.some(Boolean)) writePyramidSteps(box);
  }
});
