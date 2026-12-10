"use strict";

const $ = id => document.getElementById(id);
const value = id => $(id).value.trim();
const dataOrigin = () => new FormData($("scope-form")).get("origin");
const htmlApiOrigin = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:3030" : "https://a11ymentor-audit-api.onrender.com";
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};

const forms = ["scope-form", "source-form", "sample-form", "audit-form"].map($);
const stages = [...document.querySelectorAll("[data-stage]")];
const stepButtons = [...document.querySelectorAll("[data-step]")];

const needLabels = {
  visual: "Visual",
  hearing: "Auditiva",
  motor: "Motriz",
  cognitive: "Cognitiva",
  speech: "Habla / Voz",
  vestibular: "Vestibular"
};

let profile = mentorAccess.currentProfile();
let returnAfterEdit = null;
let step = 0;
let unlocked = 0;
let source = null;
let readingId = 0;
let reading = false;
let evaluationId = createId();
let lastEvaluation = null;
let sourceReturnId;

function createId() {
  return "EV-" + Date.now().toString(36).toUpperCase();
}

function announce(message) {
  $("notice").textContent = message;
}

function selectedEvalDisabilities() {
  return [...document.querySelectorAll('input[name="evalDisability"]:checked')].map(input => input.value);
}

function chosenNeeds() {
  return [...$("needs").querySelectorAll("input:checked")].map(input => input.value);
}

function showProfileOptions() {
  const wantsSupport = new FormData($("profile-form")).get("disability") === "yes";
  $("needs").hidden = !wantsSupport;
  const parts = wantsSupport ? mentorAccess.describeNeeds(chosenNeeds()) : [];
  $("profile-preview").textContent = parts.length
    ? "Ajustes sugeridos en el menú flotante: " + parts.join(", ") + "."
    : "";
}

function renderProfile() {
  const details = profile.needs.map(need => needLabels[need]);
  $("profile-line").textContent = profile.alias + " · Profesional evaluador" +
    (details.length ? " · Apoyo: " + details.join(", ") : "");
  $("workspace-user-alias").textContent = profile.alias;
  const evalFocus = selectedEvalDisabilities().map(d => needLabels[d]).join(", ");
  $("workspace-user-focus").textContent = evalFocus
    ? "Enfoque WCAG 2.2: " + evalFocus
    : "Enfoque WCAG 2.2: Integral";

  const links = [];
  const addLink = (label, action) => {
    const item = make("li");
    const button = make("button", label, "secondary");
    button.type = "button";
    button.addEventListener("click", action);
    item.append(button);
    links.push(item);
  };
  if (profile.needs.length) {
    addLink("Ajustes sugeridos", () => mentorAccess.openAccess(document.activeElement));
    addLink("Ir al paso actual", () => stages[step].querySelector("h2").focus());
  } else {
    addLink("Ir al paso actual", () => stages[step].querySelector("h2").focus());
    addLink("Abrir menú flotante", () => mentorAccess.openAccess(document.activeElement));
  }
  $("shortcuts").replaceChildren(...links);
}

function showScreen(screen, focus = true) {
  $("registration").hidden = screen !== "registration";
  $("mode-selection").hidden = screen !== "chooser";
  $("workspace").hidden = screen !== "workspace";
  $("go-home").hidden = !profile || screen === "chooser";
  $("header-user-action").textContent = profile ? "Editar usuario" : "Identificarse";
  if (screen === "workspace") {
    renderProfile();
    showStep(step, focus);
  } else if (screen === "chooser" && focus) {
    $("mode-title").focus();
  }
}

function showRegistration() {
  returnAfterEdit = $("workspace").hidden ? "chooser" : "workspace";
  $("profile-title").textContent = "Editar usuario y apoyos";
  $("register").textContent = "Guardar usuario";
  $("cancel-edit").hidden = false;
  $("alias").value = profile.alias;
  $("profile-form").querySelector('[name="disability"][value="' + profile.disability + '"]').checked = true;
  for (const input of $("needs").querySelectorAll("input")) input.checked = profile.needs.includes(input.value);
  clearErrors($("profile-form"));
  showProfileOptions();
  showScreen("registration");
  $("alias").focus();
}

function showRequestedScreen(focus) {
  returnAfterEdit = null;
  const screen = !profile ? "registration" : location.hash === "#revisar-html" ? "workspace" : "chooser";
  showScreen(screen, focus);
}

function submitProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!showErrors(form, [[!value("alias"), "alias", "Escribe el nombre o alias del usuario."]])) return;
  const disability = new FormData(form).get("disability");
  const needs = disability === "yes" ? chosenNeeds() : [];
  const editing = Boolean(profile);
  profile = { alias: value("alias"), disability, needs };
  const stored = mentorAccess.saveProfile(profile);

  const destination = returnAfterEdit || "chooser";
  returnAfterEdit = null;
  if (!editing && location.hash === "#revisar-html") history.replaceState(null, "", "#inicio");
  showScreen(destination);
  announce(stored
    ? editing ? "Usuario actualizado." : "Usuario registrado. Elige el tipo de evaluación."
    : "Perfil activo en esta página. Para continuar por URL, habilita el almacenamiento del navegador.");
}

function clearErrors(form) {
  const summary = form.querySelector(".errors");
  summary.replaceChildren();
  summary.hidden = true;
  for (const error of form.querySelectorAll(".field-error")) {
    const input = $(error.dataset.input);
    if (input) {
      const descriptions = (input.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== error.id);
      if (descriptions.length) input.setAttribute("aria-describedby", descriptions.join(" "));
      else input.removeAttribute("aria-describedby");
      input.removeAttribute("aria-invalid");
    }
    error.remove();
  }
}

function showErrors(form, checks) {
  clearErrors(form);
  const errors = checks.filter(([invalid]) => invalid);
  if (!errors.length) return true;
  const summary = form.querySelector(".errors");
  const list = make("ul");
  for (const [, id, message] of errors) {
    const input = $(id) || form.querySelector(`[name="${id}"]`);
    const error = make("p", message, "field-error");
    error.id = id + "-error";
    error.dataset.input = input ? input.id || id : id;
    if (input) {
      input.setAttribute("aria-invalid", "true");
      const description = input.getAttribute("aria-describedby");
      input.setAttribute("aria-describedby", description ? description + " " + error.id : error.id);
      input.after(error);
    }
    const item = make("li");
    const link = make("a", message);
    link.href = "#" + (input?.id || id);
    link.addEventListener("click", event => {
      event.preventDefault();
      input?.focus();
    });
    item.append(link);
    list.append(item);
  }
  summary.append(make("strong", "Revisa los siguientes campos"), list);
  summary.hidden = false;
  summary.focus();
  return false;
}

function navState() {
  stepButtons.forEach((button, index) => {
    button.disabled = index > unlocked;
    if (index === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
}

function updateLiveIAPreview() {
  if (!source) {
    $("live-ia-preview").textContent = "";
    return;
  }
  const disabilities = selectedEvalDisabilities();
  const evaluation = evaluateWCAG22(source.audit, disabilities);
  const focusNames = disabilities.map(d => needLabels[d]).join(", ");
  $("audit-focus-summary").textContent = "Discapacidades seleccionadas: " + focusNames + ".";
  $("live-ia-preview").textContent =
    `Revisión preliminar de HTML: ${evaluation.findings.length} alertas, ${evaluation.checkedCount} comprobaciones de código superadas y ${evaluation.pendingCount} reglas que requieren verificación.`;
}

function showStep(next, focus = true) {
  if (next !== 1) $("return-to-finding").hidden = true;
  step = next;
  stages.forEach((stage, index) => { stage.hidden = index !== next; });
  navState();
  announce("");
  if (next === 3) updateLiveIAPreview();
  if (focus) stages[next].querySelector("h2").focus();
}

function advance(next) {
  unlocked = Math.max(unlocked, next);
  showStep(next);
}

function invalidate(index) {
  if (unlocked > index) {
    unlocked = index;
    $("report").replaceChildren();
    lastEvaluation = null;
    navState();
    announce("Cambio registrado. Completa los pasos siguientes para actualizar el informe.");
  }
}

function summarizeSource() {
  const intro = $("source-summary");
  if (!source) {
    intro.textContent = reading ? "Leyendo el archivo…" : "Sube un archivo o pega el código HTML para continuar.";
    return;
  }
  const { headings, images, forms: formCount, fields, buttons, links, media, fieldsets } = source.audit.inventory;
  intro.textContent = source.name + " · " + [
    countLabel(formCount, "formulario", "formularios"),
    countLabel(fields, "campo", "campos"),
    countLabel(buttons, "botón", "botones"),
    countLabel(fieldsets, "fieldset", "fieldsets"),
    countLabel(headings, "encabezado", "encabezados"),
    countLabel(images, "imagen", "imágenes"),
    countLabel(media, "multimedia", "multimedia"),
    countLabel(links, "enlace", "enlaces")
  ].join(", ") + ".";
}

function updateSource(name, html) {
  source = { name, html, audit: inspectSource(html) };
  summarizeSource();
}

function clearSource() {
  sourceReturnId = undefined;
  $("return-to-finding").hidden = true;
  readingId++;
  reading = false;
  source = null;
}

async function readFile() {
  const form = $("source-form");
  const file = $("source").files[0];
  clearErrors(form);
  if (!file) return;
  clearSource();
  invalidate(1);
  summarizeSource();
  if (!showErrors(form, [
    [!/\.(html|htm)$/i.test(file.name) || file.size > 2 * 1024 * 1024 || !file.size,
      "source", "Selecciona un archivo .html o .htm con contenido y de hasta 2 MB."]
  ])) return;
  const read = readingId;
  reading = true;
  summarizeSource();
  try {
    const html = await file.text();
    if (read !== readingId) return;
    reading = false;
    if (!html.trim()) {
      summarizeSource();
      showErrors(form, [[true, "source", "Selecciona un archivo HTML con contenido."]]);
      return;
    }
    $("source-code").value = html;
    updateSource(file.name, $("source-code").value);
  } catch {
    if (read !== readingId) return;
    reading = false;
    summarizeSource();
    showErrors(form, [[true, "source", "No se pudo leer el archivo. Selecciónalo de nuevo."]]);
  }
}

function applyPastedCode(silent) {
  const form = $("source-form");
  clearErrors(form);
  const html = $("source-code").value;
  if (!html.trim()) {
    if (!silent) {
      showErrors(form, [[true, "source-code", "Pega o escribe código HTML antes de inspeccionarlo."]]);
    }
    return false;
  }
  clearSource();
  invalidate(1);
  $("source").value = "";
  updateSource("código-pegado.html (editor)", html);
  if (!value("inventory")) {
    $("inventory").value = "Formulario HTML pegado en el editor para evaluación WCAG 2.2.";
  }
  if (!silent) announce("Código HTML inspeccionado correctamente.");
  return true;
}

function metricsChecks() {
  const numbers = ["attempts", "hits", "rating"].map(id => $(id));
  const filled = numbers.some(input => input.value || input.validity.badInput);
  return [
    [filled && (!numbers[0].value || !numbers[0].validity.valid), "attempts", "Indica entre 1 y 100 intentos enteros."],
    [filled && (!numbers[1].value || !numbers[1].validity.valid || numbers[1].valueAsNumber > numbers[0].valueAsNumber),
      "hits", "Indica un número entero de aciertos entre cero y el total de intentos."],
    [filled && (!numbers[2].value || !numbers[2].validity.valid), "rating", "Indica una valoración entera entre 1 y 5."]
  ];
}

function reportSection(parent, title) {
  const section = make("section");
  section.append(make("h3", title));
  parent.append(section);
  return section;
}

function addDetail(list, title, text) {
  const item = make("div");
  item.append(make("dt", title), make("dd", text));
  list.append(item);
}

function jumpToSource(position, buttonId) {
  const editor = $("source-code");
  if (!source || source.html !== editor.value) {
    announce("El código cambió. Genera el informe de nuevo para volver a localizar el fragmento.");
    return;
  }
  sourceReturnId = buttonId;
  showStep(1, false);
  $("return-to-finding").hidden = false;
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(position.start, position.end);
  editor.scrollTop = Math.max(0, position.line - 2) * parseFloat(getComputedStyle(editor).lineHeight);
  editor.scrollIntoView({ block: "center" });
  announce(`Fragmento seleccionado. Línea ${position.line}, columna ${position.column}.`);
}

function renderFindingsList(container, findings, recommendations = new Map()) {
  if (!findings.length) {
    container.append(make("p", "Las reglas WCAG 2.2 para este filtro no generaron alertas. Recuerda completar la verificación manual en el navegador."));
    return;
  }
  const list = make("ol", "", "findings");
  for (const finding of findings) {
    const prioClass = finding.priority === "Alta" ? "prio-alta" : finding.priority === "Media" ? "prio-media" : "";
    const item = make("li", "", prioClass);

    const meta = make("p", `${finding.id} · WCAG ${finding.wcag} (Nivel ${finding.level}) · Principio ${finding.principle}`, "finding-meta");
    const title = make("strong", finding.title);

    const tags = make("div", "", "finding-tags");
    tags.append(make("span", "Prioridad " + finding.priority, "tag " + prioClass));
    for (const d of finding.disabilities) {
      tags.append(make("span", needLabels[d] || d, "tag"));
    }

    const evidence = make("p");
    evidence.append(make("strong", "Evidencia: "), document.createTextNode(finding.evidence));

    const reason = make("p");
    reason.append(make("strong", "Impacto: "), document.createTextNode(finding.reason));

    const fix = make("p");
    fix.append(make("strong", "Orientación de la regla: "), document.createTextNode(finding.fix));

    item.append(meta, title, tags, evidence, reason, fix);

    for (const [index, location] of finding.locations.entries()) {
      const block = make("div", "", "code-box");
      const path = make("p", "Selector en el HTML ");
      path.append(make("code", location.selector));
      const position = location.position;
      const place = position ? `${location.section} · Línea ${position.line}, columna ${position.column}` : location.section;
      block.append(make("p", "Ubicación. " + place), path,
        make("span", "Fragmento detectado", "code-box-title"), make("pre", location.snippet));
      if (position) {
        const jump = make("button", `Ver línea ${position.line} en el editor`, "secondary finding-action");
        jump.type = "button";
        jump.id = `source-jump-${finding.id}-${index}`;
        jump.addEventListener("click", () => jumpToSource(position, jump.id));
        block.append(jump);
      }
      item.append(block);
    }
    if (!finding.locations.length) {
      item.append(make("p", "Ubicación. Indicio general en el documento. Revisa el contenido indicado en la evidencia.", "hint"));
    }
    if (finding.codeAfter) {
      const example = make("details", "", "code-box");
      example.append(make("summary", "Ejemplo de corrección de la regla"), make("pre", finding.codeAfter));
      item.append(example);
    }
    const advice = recommendations.get(finding.id);
    if (advice) {
      const detail = make("details", "", "code-box");
      detail.open = true;
      detail.append(make("summary", "Recomendación de IA"), make("p", advice.impact), make("p", advice.correction));
      if (advice.example) detail.append(make("pre", advice.example));
      detail.append(make("p", "Cómo verificarla. " + advice.verification));
      item.append(detail);
    }

    list.append(item);
  }
  container.append(list);
}

function addHtmlAdvice(section, report) {
  const actions = make("div");
  actions.id = "html-ai-actions";
  const button = make("button", "Generar recomendaciones con IA", "btn secondary");
  button.type = "button";
  button.classList.add("hide-print");
  const state = make("p", "", "hint");
  state.setAttribute("role", "status");
  actions.append(button, state);
  section.append(actions);
  button.addEventListener("click", async () => {
    const findings = report.evaluation.allFindings.slice(0, 8).map(finding => ({
      id: finding.id, elements: finding.locations.map(location => location.element)
    }));
    button.disabled = true;
    state.textContent = "Generando recomendaciones para los hallazgos priorizados…";
    try {
      const result = await fetch(htmlApiOrigin + "/api/recommendations/html", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ findings }), signal: AbortSignal.timeout(110000)
      });
      if (result.status === 429) {
        state.textContent = "El servicio alcanzó su límite temporal. Inténtalo de nuevo en un minuto.";
        return;
      }
      if (!result.ok) throw new Error("El servicio no está disponible.");
      const ai = await result.json();
      if (lastEvaluation !== report) return;
      if (ai.status === "generated") {
        report.recommendations = new Map(ai.recommendations.map(item => [item.findingId, item]));
        state.textContent = "OpenAI generó recomendaciones para " + report.recommendations.size + " hallazgos. Valida las correcciones en el formulario.";
        filterReportFindings();
      } else {
        state.textContent = ai.status === "not-configured" ? "La IA está pendiente de configuración en el servidor."
          : "La IA no generó una respuesta. Puedes consultar el diagnóstico técnico.";
      }
    } catch {
      state.textContent = "No se pudo consultar la IA. Puedes consultar el diagnóstico técnico.";
    } finally {
      button.disabled = false;
    }
  });
}

function generateReport() {
  const report = $("report");
  report.replaceChildren();

  const selectedDisabilities = selectedEvalDisabilities();
  const evaluation = evaluateWCAG22(source.audit, selectedDisabilities);
  lastEvaluation = { evaluation, selectedDisabilities, recommendations: new Map() };

  // 1. Resumen ejecutivo e índice WCAG 2.2
  const summary = reportSection(report, "Resumen ejecutivo WCAG 2.2");
  const kpiGrid = make("div", "", "kpi-grid");
  const highCount = evaluation.findings.filter(f => f.priority === "Alta").length;
  const kpis = [
    ["Alertas de código", String(evaluation.findings.length)],
    ["Comprobaciones de código superadas", String(evaluation.checkedCount)],
    ["Reglas por verificar", String(evaluation.pendingCount)],
    ["Prioridad alta", String(highCount)]
  ];
  for (const [label, val] of kpis) {
    const card = make("div", "", "kpi-card");
    card.append(make("span", label, "kpi-label"), make("strong", val, "kpi-value"));
    kpiGrid.append(card);
  }
  summary.append(kpiGrid, make("p", "Cada cifra describe las reglas aplicadas al HTML y a las categorías seleccionadas. La evaluación de conformidad requiere revisar el contexto y el recorrido."));

  // Desglose por tipo de discapacidad
  const disGrid = make("div", "", "disability-summary-grid");
  for (const [key, info] of Object.entries(evaluation.byDisability)) {
    const card = make("div", "", "disability-card" + (info.selected ? " is-focus" : ""));
    card.append(
      make("strong", info.label + (info.selected ? " (Evaluada)" : "")),
      make("p", `${info.checked} comprobaciones de código superadas · ${info.failed} alertas`, "hint")
    );
    disGrid.append(card);
  }
  summary.append(disGrid);

  // 2. Alcance y muestra (mantiene privacidad de datos personales del evaluador)
  const overview = reportSection(report, "Alcance y muestra");
  const meta = make("dl", "", "report-meta");
  const entries = [
    ["Evaluación", evaluationId],
    ["Página o formulario", value("project")],
    ["Versión", value("version")],
    ["Fecha", new Date().toLocaleDateString("es-EC")],
    ["Objetivo", "WCAG 2.2 (A / AA)"],
    ["Discapacidades evaluadas", selectedDisabilities.map(d => needLabels[d]).join(", ")],
    ["Entorno", value("environment")],
    ["Fuente analizada", source.name],
    ["Origen de las mediciones", dataOrigin() === "observed" ? "Observación de una persona" : "Revisión técnica"],
    ["Funcionalidad explorada", value("inventory") || "Sin descripción adicional"],
    ["Tarea T01", value("task")],
    ["Condición de éxito", value("success")]
  ];
  for (const [title, text] of entries) addDetail(meta, title, text);
  overview.append(meta);

  // 3. Revisión manual
  const manual = reportSection(report, "Revisión manual");
  const results = make("dl", "", "report-meta");
  addDetail(results, "M01 · Teclado y foco (2.1.1, 2.4.7)", value("keyboard"));
  addDetail(results, "M02 · Contraste visual (1.4.3, 1.4.11)", value("contrast"));
  addDetail(results, "M03 · Audio, subtítulos y alertas (1.2.2, 1.3.3)", value("media-check"));
  manual.append(results);
  if (value("manual-note")) manual.append(make("p", value("manual-note")));
  const reviewList = make("ul");
  for (const label of evaluation.manualChecks) reviewList.append(make("li", label));
  if (evaluation.manualChecks.length) manual.append(make("p", "Comprobaciones que requieren evidencia del navegador:"), reviewList);

  // 4. Hallazgos WCAG 2.2
  const automated = reportSection(report, "Hallazgos del análisis de HTML y mejoras sugeridas");
  automated.append(make("p", "Análisis por reglas sobre una copia del HTML. Cada hallazgo incluye su ubicación y una orientación técnica."));
  if (evaluation.allFindings.length && location.protocol !== "file:") addHtmlAdvice(automated, lastEvaluation);

  const filterMode = $("report-disability-filter").value;
  let visibleFindings = evaluation.findings;
  if (filterMode === "all") {
    visibleFindings = evaluation.allFindings;
  } else if (filterMode !== "selected") {
    visibleFindings = evaluation.allFindings.filter(f => f.disabilities.includes(filterMode));
  }
  const findingsWrapper = make("div");
  findingsWrapper.id = "report-findings-container";
  renderFindingsList(findingsWrapper, visibleFindings);
  automated.append(findingsWrapper);

  // 5. Plan de mejoras priorizado
  const plan = reportSection(report, "Plan de mejoras priorizado");
  if (evaluation.allFindings.length) {
    const stepsList = make("ol", "", "improvement-list");
    for (const f of evaluation.allFindings) {
      const li = make("li");
      li.append(
        make("strong", `[${f.priority} · WCAG ${f.wcag}] ${f.title}: `),
        document.createTextNode(f.fix)
      );
      stepsList.append(li);
    }
    plan.append(make("p", "Secuencia recomendada de corrección para elevar el cumplimiento de accesibilidad del formulario:"), stepsList);
  } else {
    plan.append(make("p", "No se detectaron correcciones automáticas pendientes. Mantén la revisión manual de contraste, foco real y lectura con tecnología de asistencia."));
  }

  // 6. Mediciones
  const measures = reportSection(report, "Mediciones de la tarea T01");
  if (value("attempts")) {
    const attempts = Number(value("attempts"));
    const hits = Number(value("hits"));
    const success = (hits / attempts) * 100;
    const formatted = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 1 }).format(success);
    const progress = make("meter", "", "report-bar");
    progress.min = 0;
    progress.max = 100;
    progress.value = success;
    progress.setAttribute("aria-label", "Porcentaje de intentos acertados");
    measures.append(
      make("p", "Éxito por intento " + formatted + " % (" + countLabel(hits, "acierto", "aciertos") +
        " / " + countLabel(attempts, "intento", "intentos") + " × 100)."),
      progress,
      make("p", "Facilidad percibida " + value("rating") + "/5. Registro individual.")
    );
  } else {
    measures.append(make("p", "Sin mediciones registradas."));
  }

  // 7. Límites
  const limits = reportSection(report, "Límites de la evaluación");
  limits.append(make("p", "El análisis cubre el código HTML cargado y la tarea documentada. La comprobación técnica cubre las señales estructurales detectables en el código. Los estados de interacción requieren revisión en el navegador."));
}

function filterReportFindings() {
  if (!lastEvaluation) return;
  const container = $("report-findings-container");
  if (!container) return;
  container.replaceChildren();
  const mode = $("report-disability-filter").value;
  let visible = lastEvaluation.evaluation.findings;
  if (mode === "all") visible = lastEvaluation.evaluation.allFindings;
  else if (mode !== "selected") {
    visible = lastEvaluation.evaluation.allFindings.filter(f => f.disabilities.includes(mode));
  }
  renderFindingsList(container, visible, lastEvaluation.recommendations);
}

function downloadHtmlReport() {
  const copy = $("report").cloneNode(true);
  copy.querySelector("#html-ai-actions button")?.remove();
  copy.querySelectorAll(".finding-action").forEach(control => control.remove());
  const reportHtml = copy.innerHTML;
  if (!reportHtml.trim()) return;
  const doc = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Informe WCAG 2.2 - ${evaluationId}</title>
<style>
  body { font-family: "Segoe UI", system-ui, sans-serif; line-height: 1.5; max-width: 60rem; margin: 2rem auto; padding: 0 1rem; color: #18302a; }
  h1, h2, h3 { color: #115846; }
  .kpi-grid, .disability-summary-grid, .report-meta, .code-compare { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .75rem; margin: .75rem 0; }
  .kpi-card, .disability-card, .code-box { border: 1px solid #a4b9b0; border-radius: 6px; padding: .6rem .8rem; background: #f8fbf9; }
  .findings { list-style: none; padding: 0; }
  .findings li { border: 1px solid #a4b9b0; border-left: 4px solid #115846; border-radius: 6px; padding: .8rem 1rem; margin-bottom: .75rem; }
  .findings li.prio-alta { border-left-color: #8e241d; }
  .tag { display: inline-block; font-size: .8rem; padding: .1rem .45rem; border: 1px solid #a4b9b0; border-radius: 999px; margin-right: .3rem; background: #e6f1eb; }
  pre { white-space: pre-wrap; font-family: Consolas, monospace; font-size: .85rem; margin: 0; }
</style>
</head>
<body>
<h1>A11yMentor IA · Informe de Evaluación y Mejoras WCAG 2.2</h1>
${reportHtml}
</body>
</html>`;
  const blob = new Blob([doc], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `informe-wcag22-${evaluationId.toLowerCase()}.html`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  announce("Informe HTML descargado.");
}

async function copyImprovementsPlan() {
  if (!lastEvaluation) return;
  const { evaluation, selectedDisabilities, recommendations } = lastEvaluation;
  const lines = [
    `A11yMentor IA - Plan de mejoras WCAG 2.2 (${evaluationId})`,
    `Formulario/Página: ${value("project")} (${value("version")})`,
    `Discapacidades evaluadas: ${selectedDisabilities.map(d => needLabels[d]).join(", ")}`,
    `Comprobaciones de código superadas: ${evaluation.checkedCount}. Reglas por verificar: ${evaluation.pendingCount}.`,
    ""
  ];
  if (evaluation.allFindings.length) {
    lines.push("Mejoras recomendadas:");
    evaluation.allFindings.forEach((f, idx) => {
      lines.push(`${idx + 1}. [${f.priority} | WCAG ${f.wcag}] ${f.title}`);
      lines.push(`   Evidencia: ${f.evidence}`);
      for (const location of f.locations) {
        const line = location.position ? `, línea ${location.position.line}, columna ${location.position.column}` : "";
        lines.push(`   Ubicación: ${location.section}, ${location.selector}${line}`);
      }
      lines.push(`   Mejora: ${f.fix}`);
      const advice = recommendations.get(f.id);
      if (advice) {
        lines.push(`   Recomendación de IA: ${advice.correction}`);
        lines.push(`   Verificación sugerida: ${advice.verification}`);
      }
    });
  } else {
    lines.push("No se detectaron alertas automáticas en el código HTML.");
  }
  const text = lines.join("\n");
  try {
    await navigator.clipboard.writeText(text);
    announce("Plan de mejoras copiado al portapapeles.");
  } catch {
    announce("No se pudo copiar automáticamente. Usa Imprimir o Descargar informe.");
  }
}

function useForms() {
  const [scopeForm, sourceForm, sampleForm, auditForm] = forms;

  forms.forEach((form, index) => {
    form.addEventListener("input", () => invalidate(index));
  });

  $("select-core-disabilities").addEventListener("click", () => {
    for (const cb of document.querySelectorAll('input[name="evalDisability"]')) {
      cb.checked = ["visual", "hearing", "motor"].includes(cb.value);
    }
    invalidate(0);
    if (profile) renderProfile();
  });

  $("select-all-disabilities").addEventListener("click", () => {
    for (const cb of document.querySelectorAll('input[name="evalDisability"]')) {
      cb.checked = true;
    }
    invalidate(0);
    if (profile) renderProfile();
  });

  scopeForm.addEventListener("submit", event => {
    event.preventDefault();
    const firstEvalCheckbox = document.querySelector('input[name="evalDisability"]');
    if (firstEvalCheckbox && !firstEvalCheckbox.id) firstEvalCheckbox.id = "eval-disability-first";
    const disabilities = selectedEvalDisabilities();
    if (showErrors(scopeForm, [
      [!value("project"), "project", "Escribe el nombre de la página o formulario."],
      [!value("version"), "version", "Indica la versión que vas a evaluar."],
      [!disabilities.length, "eval-disability-first", "Selecciona al menos un tipo de discapacidad para evaluar."],
      [!value("environment"), "environment", "Indica el navegador y las ayudas técnicas."]
    ])) {
      renderProfile();
      advance(1);
    }
  });

  $("source").addEventListener("change", readFile);
  $("return-to-finding").addEventListener("click", () => {
    showStep(4, false);
    ($(sourceReturnId) || $("report-title")).focus();
  });
  $("apply-pasted-code").addEventListener("click", () => applyPastedCode(false));
  $("clear-source-code").addEventListener("click", () => {
    $("source-code").value = "";
    $("source").value = "";
    clearSource();
    invalidate(1);
    summarizeSource();
    $("source-code").focus();
  });

  $("source-code").addEventListener("input", () => {
    clearSource();
    invalidate(1);
    summarizeSource();
  });

  sourceForm.addEventListener("submit", event => {
    event.preventDefault();
    if (reading) {
      announce("El archivo aún se está leyendo.");
      return;
    }
    if (!source && $("source-code").value.trim()) {
      applyPastedCode(true);
    }
    if (!showErrors(sourceForm, [[!source, "source-code", "Pega código HTML o sube un archivo."]])) return;
    $("sample-source").textContent = "Muestra técnica: " + source.name;
    advance(2);
  });

  sampleForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!showErrors(sampleForm, [
      [!value("task"), "task", "Describe la tarea desde el inicio hasta el resultado."],
      [!value("success"), "success", "Indica el resultado que permite comprobar el éxito."]
    ])) return;
    $("audit-task").textContent = "Tarea T01: " + value("task") + " Condición de éxito: " + value("success");
    advance(3);
  });

  auditForm.addEventListener("submit", event => {
    event.preventDefault();
    const manualReviewed = [value("keyboard"), value("contrast"), value("media-check")].some(
      status => status !== "Pendiente" && status !== "No aplica"
    );
    if (!showErrors(auditForm, [
      [manualReviewed && !value("manual-note"), "manual-note", "Registra la evidencia de la revisión manual."],
      ...metricsChecks()
    ])) return;
    generateReport();
    advance(4);
    announce("Informe de hallazgos y mejoras generado.");
  });
}

function restart() {
  $("new-dialog").close();
  for (const form of forms) {
    form.reset();
    clearErrors(form);
  }
  $("source-code").value = "";
  clearSource();
  summarizeSource();
  for (const id of ["sample-source", "audit-task", "report", "live-ia-preview"]) $(id).replaceChildren();
  lastEvaluation = null;
  evaluationId = createId();
  unlocked = 0;
  showStep(0);
  announce("Nueva evaluación iniciada.");
}

useForms();
showRequestedScreen(false);

$("profile-form").addEventListener("change", showProfileOptions);
$("profile-form").addEventListener("submit", submitProfile);
$("edit-profile").addEventListener("click", showRegistration);
$("header-user-action").addEventListener("click", () => {
  if (returnAfterEdit) $("alias").focus();
  else if (profile) showRegistration();
  else $("alias").focus();
});
$("cancel-edit").addEventListener("click", () => {
  showScreen(returnAfterEdit);
  returnAfterEdit = null;
});
window.addEventListener("hashchange", () => showRequestedScreen(true));
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  profile = mentorAccess.currentProfile();
  showRequestedScreen(false);
});
stepButtons.forEach((button, index) => button.addEventListener("click", () => showStep(index)));
document.querySelectorAll(".back").forEach(button => button.addEventListener("click", () => showStep(step - 1)));
$("report-disability-filter").addEventListener("change", filterReportFindings);
$("print").addEventListener("click", () => window.print());
$("download-report").addEventListener("click", downloadHtmlReport);
$("copy-improvements").addEventListener("click", copyImprovementsPlan);
$("new-evaluation").addEventListener("click", () => $("new-dialog").showModal());
$("cancel-new").addEventListener("click", () => $("new-dialog").close());
$("confirm-new").addEventListener("click", restart);
