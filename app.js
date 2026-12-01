"use strict";

const $ = id => document.getElementById(id);
const value = id => $(id).value.trim();
const dataOrigin = () => new FormData($("scope-form")).get("origin");
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};

const forms = ["scope-form", "source-form", "sample-form", "audit-form"].map($);
const stages = [...document.querySelectorAll("[data-stage]")];
const stepButtons = [...document.querySelectorAll("[data-step]")];

const preferences = {
  contrast: { label: "Contraste reforzado (AAA)", style: "high-contrast" },
  dark: { label: "Modo oscuro / baja luminancia", style: "dark-mode" },
  spacing: { label: "Espaciado de lectura (WCAG 1.4.12)", style: "wide-spacing" },
  dyslexia: { label: "Tipografía legible / apoyo dislexia", style: "dyslexia-font" },
  focus: { label: "Foco reforzado (WCAG 2.4.13)", style: "strong-focus" },
  targets: { label: "Controles de al menos 44 × 44 px (WCAG 2.5.5)", style: "big-targets" },
  motion: { label: "Reducir movimiento (WCAG 2.3.3)", style: "reduced-motion" },
  guide: { label: "Guía de lectura horizontal", style: "reading-guide-active" },
  captions: { label: "Avisos en texto sin audio (apoyo auditivo)", style: "visual-alerts" }
};

const scaleClasses = {
  "50": "scale-50",
  "100": "",
  "150": "scale-150",
  "200": "large-text"
};

const needsSettings = {
  visual: { scale: "200", toggles: ["contrast", "focus"] },
  hearing: { scale: "100", toggles: ["captions"] },
  motor: { scale: "100", toggles: ["focus", "targets"] },
  cognitive: { scale: "100", toggles: ["spacing", "dyslexia", "guide", "motion"] },
  speech: { scale: "100", toggles: ["focus", "targets"] },
  vestibular: { scale: "100", toggles: ["motion"] }
};

const needLabels = {
  visual: "Visual",
  hearing: "Auditiva",
  motor: "Motriz",
  cognitive: "Cognitiva",
  speech: "Habla / Voz",
  vestibular: "Vestibular"
};

const preferenceKey = "a11ymentor.wcag22.ajustes.v2";
const preferenceInputs = new Map();

let prefState = readSettings();
let profile = null;
let demoProfile = false;
let step = 0;
let unlocked = 0;
let source = null;
let readingId = 0;
let reading = false;
let evaluationId = createId();
let lastEvaluation = null;

function createId() {
  return "EV-" + Date.now().toString(36).toUpperCase();
}

function readSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(preferenceKey));
    const scale = ["50", "100", "150", "200"].includes(stored?.scale) ? stored.scale : "100";
    const toggles = new Set(
      Object.keys(preferences).filter(key => Array.isArray(stored?.toggles) && stored.toggles.includes(key))
    );
    return { scale, toggles };
  } catch {
    return { scale: "100", toggles: new Set() };
  }
}

function announce(message) {
  $("notice").textContent = message;
}

function selectedEvalDisabilities() {
  return [...document.querySelectorAll('input[name="evalDisability"]:checked')].map(input => input.value);
}

function updateSettings() {
  for (const cls of Object.values(scaleClasses)) {
    if (cls) document.documentElement.classList.remove(cls);
  }
  const activeScaleClass = scaleClasses[prefState.scale];
  if (activeScaleClass) document.documentElement.classList.add(activeScaleClass);

  for (const radio of document.querySelectorAll('input[name="textScale"]')) {
    radio.checked = radio.value === prefState.scale;
  }

  for (const [key, preference] of Object.entries(preferences)) {
    const active = prefState.toggles.has(key);
    document.documentElement.classList.toggle(preference.style, active);
    if (preferenceInputs.has(key)) preferenceInputs.get(key).checked = active;
  }

  $("reading-guide").hidden = !prefState.toggles.has("guide");
  const activeCount = prefState.toggles.size + (prefState.scale !== "100" ? 1 : 0);
  $("active-pref-count").textContent = String(activeCount);
}

function saveSettings() {
  updateSettings();
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({
      scale: prefState.scale,
      toggles: [...prefState.toggles]
    }));
  } catch {
    $("access-storage").textContent = "Estos ajustes se conservan hasta que cierres o recargues la página.";
  }
}

function chosenNeeds() {
  return [...$("needs").querySelectorAll("input:checked")].map(input => input.value);
}

function suggested(needs) {
  const toggles = new Set();
  let scale = "100";
  for (const need of needs) {
    const rec = needsSettings[need];
    if (!rec) continue;
    if (Number(rec.scale) > Number(scale)) scale = rec.scale;
    for (const t of rec.toggles) toggles.add(t);
  }
  return { scale, toggles: [...toggles] };
}

function updateHeaderUser() {
  if (!profile) {
    $("header-user-name").textContent = "Sin registrar";
    $("header-user-role").textContent = "";
    $("header-user-action").textContent = "Identificarse";
    return;
  }
  const details = profile.needs.map(need => needLabels[need]);
  $("header-user-name").textContent = profile.alias;
  $("header-user-role").textContent = details.length ? "· " + details.join(", ") : "· Evaluador";
  $("header-user-action").textContent = "Cambiar usuario";
}

function showProfileOptions() {
  const wantsSupport = new FormData($("profile-form")).get("disability") === "yes";
  $("needs").hidden = !wantsSupport;
  const proposal = wantsSupport ? suggested(chosenNeeds()) : { scale: "100", toggles: [] };
  const parts = [];
  if (proposal.scale !== "100") parts.push("Texto al " + proposal.scale + " %");
  for (const t of proposal.toggles) parts.push(preferences[t].label);
  $("profile-preview").textContent = parts.length
    ? "Ajustes sugeridos en el menú flotante: " + parts.join(", ") + "."
    : "";
}

function renderProfile() {
  updateHeaderUser();
  const proposal = suggested(profile.needs);
  const details = profile.needs.map(need => needLabels[need]);
  $("profile-line").textContent = profile.alias + " · Profesional evaluador" +
    (details.length ? " · Apoyo: " + details.join(", ") : "");
  $("workspace-user-alias").textContent = profile.alias;
  const evalFocus = selectedEvalDisabilities().map(d => needLabels[d]).join(", ");
  $("workspace-user-focus").textContent = evalFocus
    ? "Enfoque WCAG 2.2: " + evalFocus
    : "Enfoque WCAG 2.2: Integral";

  const recParts = [];
  if (proposal.scale !== "100") recParts.push("Texto al " + proposal.scale + " %");
  for (const key of proposal.toggles) recParts.push(preferences[key].label);

  const menuText = recParts.length
    ? "Tu perfil recomienda: " + recParts.join(", ") + "."
    : "Tu perfil está listo. Puedes ajustar cualquier opción general en este menú flotante.";
  $("access-recommendation").textContent = menuText +
    (profile.needs.includes("hearing") ? " Todas las alertas, guías y resultados se presentan en texto sin depender de audio." : "");
  $("apply-profile").hidden = recParts.length === 0;

  for (const [key, input] of preferenceInputs) {
    const note = input.parentElement.querySelector("span");
    const isSuggested = proposal.toggles.includes(key);
    note.textContent = preferences[key].label + (isSuggested ? " (sugerido)" : "");
    note.toggleAttribute("data-suggested", isSuggested);
  }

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
    addLink("Ajustes sugeridos", () => openAccess(document.activeElement));
    addLink("Ir al paso actual", () => stages[step].querySelector("h2").focus());
  } else {
    addLink("Ir al paso actual", () => stages[step].querySelector("h2").focus());
    addLink("Abrir menú flotante", () => openAccess(document.activeElement));
  }
  $("shortcuts").replaceChildren(...links);
}

function useDemo(mode) {
  demoProfile = true;
  $("alias").value = mode === "access" ? "Andrea" : "Daniel";
  $("profile-form").querySelector('[name="disability"][value="' + (mode === "access" ? "yes" : "no") + '"]').checked = true;
  for (const input of $("needs").querySelectorAll("input")) {
    input.checked = mode === "access" && input.value === "visual";
  }
  showProfileOptions();
  clearErrors($("profile-form"));
  $("alias").focus();
}

function showRegistration(edit) {
  $("workspace").hidden = true;
  $("registration").hidden = false;
  $("profile-title").textContent = edit ? "Editar usuario y apoyos" : "Registro de usuario";
  $("register").textContent = edit ? "Guardar usuario" : "Registrar y continuar";
  $("cancel-edit").hidden = !edit;
  document.querySelector(".intro-details").hidden = edit;
  if (edit && profile) {
    $("alias").value = profile.alias;
    $("profile-form").querySelector('[name="disability"][value="' + profile.disability + '"]').checked = true;
    for (const input of $("needs").querySelectorAll("input")) input.checked = profile.needs.includes(input.value);
  }
  clearErrors($("profile-form"));
  showProfileOptions();
  $("alias").focus();
}

function showWorkspace() {
  $("registration").hidden = true;
  $("workspace").hidden = false;
  renderProfile();
  showStep(step);
}

function submitProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!showErrors(form, [[!value("alias"), "alias", "Escribe el nombre o alias del usuario."]])) return;
  const disability = new FormData(form).get("disability");
  const needs = disability === "yes" ? chosenNeeds() : [];
  const previous = profile;
  profile = { alias: value("alias"), disability, needs };

  const proposal = suggested(needs);
  const prevProposal = suggested(previous?.needs || []);
  if ((proposal.scale !== prevProposal.scale || proposal.toggles.join() !== prevProposal.toggles.join()) &&
      (proposal.scale !== "100" || proposal.toggles.length)) {
    if (proposal.scale !== "100") prefState.scale = proposal.scale;
    for (const key of proposal.toggles) prefState.toggles.add(key);
    saveSettings();
  }

  if (needs.length) {
    for (const cb of document.querySelectorAll('input[name="evalDisability"]')) {
      if (needs.includes(cb.value)) cb.checked = true;
    }
  }

  if (!previous && demoProfile) {
    if (!value("project")) $("project").value = "Formulario de contacto";
    if (!value("version")) $("version").value = "1.0 de ejemplo";
    if (!value("environment")) {
      $("environment").value = needs.length
        ? "Navegador de escritorio, teclado y texto ampliado"
        : "Navegador de escritorio y teclado";
    }
  }
  showWorkspace();
  announce(previous ? "Usuario actualizado." : "Usuario registrado. Paso 1 disponible.");
}

let accessInvoker;
function openAccess(invoker) {
  accessInvoker = invoker;
  $("access-open").setAttribute("aria-expanded", "true");
  $("access-dialog").showModal();
}

function initAccessibility() {
  for (const [key, preference] of Object.entries(preferences)) {
    const label = make("label");
    const input = make("input");
    input.type = "checkbox";
    input.id = "preference-" + key;
    input.addEventListener("change", () => {
      if (input.checked) {
        if (key === "contrast") prefState.toggles.delete("dark");
        if (key === "dark") prefState.toggles.delete("contrast");
        prefState.toggles.add(key);
      } else {
        prefState.toggles.delete(key);
      }
      saveSettings();
    });
    label.append(input, make("span", preference.label));
    $("preference-options").append(label);
    preferenceInputs.set(key, input);
  }

  for (const radio of document.querySelectorAll('input[name="textScale"]')) {
    radio.addEventListener("change", () => {
      if (radio.checked) {
        prefState.scale = radio.value;
        $("access-storage").textContent = "Escala de texto ajustada al " + radio.value + " %.";
        saveSettings();
      }
    });
  }

  updateSettings();
  $("access-open").addEventListener("click", event => openAccess(event.currentTarget));
  $("close-access").addEventListener("click", () => $("access-dialog").close());
  $("access-dialog").addEventListener("close", () => {
    $("access-open").setAttribute("aria-expanded", "false");
    accessInvoker?.focus();
  });

  $("reset-preferences").addEventListener("click", () => {
    prefState.scale = "100";
    prefState.toggles.clear();
    $("access-storage").textContent = "Opciones generales restablecidas al 100 %.";
    saveSettings();
  });

  $("apply-profile").addEventListener("click", () => {
    if (!profile) return;
    const proposal = suggested(profile.needs);
    if (proposal.scale !== "100") prefState.scale = proposal.scale;
    for (const key of proposal.toggles) prefState.toggles.add(key);
    $("access-storage").textContent = "Sugerencias del usuario aplicadas.";
    saveSettings();
  });

  document.addEventListener("pointermove", event => {
    if (!prefState.toggles.has("guide")) return;
    const guide = $("reading-guide");
    guide.style.top = Math.max(0, event.clientY - 18) + "px";
  });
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

function showStep(next) {
  step = next;
  stages.forEach((stage, index) => { stage.hidden = index !== next; });
  navState();
  announce("");
  if (next === 3) updateLiveIAPreview();
  stages[next].querySelector("h2").focus();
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
    intro.textContent = reading ? "Leyendo el archivo…" : "Carga un archivo, pega código HTML o elige un ejemplo para continuar.";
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
    updateSource(file.name, html);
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
  const html = $("source-code").value.trim();
  if (!html) {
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
  if (dataOrigin() === "demo" && !value("task")) {
    $("task").value = "Recorrer el formulario con teclado y verificar etiquetas, alertas y envío.";
    $("success").value = "Identifica cada campo, corrige errores y completa el envío sin barreras.";
  }
  if (!silent) announce("Código HTML inspeccionado correctamente.");
  return true;
}

function loadBuiltInExample(name, html, inventoryText, taskText, successText) {
  clearSource();
  clearErrors($("source-form"));
  invalidate(1);
  $("source").value = "";
  $("source-code").value = html;
  updateSource(name, html);
  $("inventory").value = inventoryText;
  if (dataOrigin() === "demo") {
    $("task").value = taskText;
    $("success").value = successText;
  }
  announce("Ejemplo cargado: " + name);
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

function renderFindingsList(container, findings) {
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
    fix.append(make("strong", "Mejora recomendada: "), document.createTextNode(finding.fix));

    item.append(meta, title, tags, evidence, reason, fix);

    if (finding.codeBefore && finding.codeAfter) {
      const compare = make("div", "", "code-compare");
      const boxBefore = make("div", "", "code-box");
      boxBefore.append(make("span", "Antes (código actual)", "code-box-title"));
      const preBefore = make("pre");
      preBefore.textContent = finding.codeBefore;
      boxBefore.append(preBefore);

      const boxAfter = make("div", "", "code-box");
      boxAfter.append(make("span", "Después (mejora WCAG 2.2)", "code-box-title"));
      const preAfter = make("pre");
      preAfter.textContent = finding.codeAfter;
      boxAfter.append(preAfter);

      compare.append(boxBefore, boxAfter);
      item.append(compare);
    }

    list.append(item);
  }
  container.append(list);
}

function generateReport() {
  const report = $("report");
  report.replaceChildren();

  const selectedDisabilities = selectedEvalDisabilities();
  const evaluation = evaluateWCAG22(source.audit, selectedDisabilities);
  lastEvaluation = { evaluation, selectedDisabilities };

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
    ["Origen de las mediciones", dataOrigin() === "demo" ? "Demostración" : "Observación de una persona"],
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

  // 4. Hallazgos IA WCAG 2.2
  const automated = reportSection(report, "Hallazgos del análisis de HTML y mejoras sugeridas");
  automated.append(make("p", "Análisis automático por reglas sobre una copia inerte del código HTML. Cada hallazgo indica las discapacidades afectadas y la corrección recomendada."));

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
  renderFindingsList(container, visible);
}

function downloadHtmlReport() {
  const reportHtml = $("report").innerHTML;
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
  const { evaluation, selectedDisabilities } = lastEvaluation;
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
      lines.push(`   Mejora: ${f.fix}`);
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
  $("apply-pasted-code").addEventListener("click", () => applyPastedCode(false));
  $("clear-source-code").addEventListener("click", () => {
    $("source-code").value = "";
    $("source").value = "";
    clearSource();
    invalidate(1);
    summarizeSource();
    $("source-code").focus();
  });

  $("load-example").addEventListener("click", () => loadBuiltInExample(
    "contacto-ejemplo.html (incluido)",
    EXAMPLE_HTML,
    "Formulario de contacto con un campo de correo y un botón de envío sin texto.",
    "Abrir el formulario, localizar el correo, ingresar un valor válido y activar el envío.",
    "Identifica el campo y la acción de envío y recibe una confirmación comprensible."
  ));

  $("load-complex-example").addEventListener("click", () => loadBuiltInExample(
    "matricula-barreras.html (incluido)",
    COMPLEX_EXAMPLE_HTML,
    "Formulario de matrícula con video autoplay, controles div onclick, tabindex positivo, bloqueo de zoom y pegado.",
    "Completar la matrícula con teclado, revisar instrucciones multimedia y enviar el formulario.",
    "Todos los campos, multimedia y controles son operables y comprensibles sin barreras."
  ));

  $("load-clean-example").addEventListener("click", () => loadBuiltInExample(
    "contacto-corregido.html (incluido)",
    CLEAN_EXAMPLE_HTML,
    "Formulario accesible con lang, main, fieldset/legend, autocomplete y región de estado.",
    "Ingresar nombre y correo electrónico y enviar el formulario.",
    "Se confirma el envío mediante un aviso textual accesible."
  ));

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
    if (!showErrors(sourceForm, [[!source, "source-code", "Pega código HTML, sube un archivo o carga un ejemplo."]])) return;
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

initAccessibility();
useForms();
updateHeaderUser();

$("profile-form").addEventListener("change", showProfileOptions);
$("profile-form").addEventListener("submit", submitProfile);
$("demo-access").addEventListener("click", () => useDemo("access"));
$("demo-standard").addEventListener("click", () => useDemo("standard"));
$("edit-profile").addEventListener("click", () => showRegistration(true));
$("header-user-action").addEventListener("click", () => {
  if (profile) showRegistration(true);
  else $("alias").focus();
});
$("cancel-edit").addEventListener("click", showWorkspace);
stepButtons.forEach((button, index) => button.addEventListener("click", () => showStep(index)));
document.querySelectorAll(".back").forEach(button => button.addEventListener("click", () => showStep(step - 1)));
$("report-disability-filter").addEventListener("change", filterReportFindings);
$("print").addEventListener("click", () => window.print());
$("download-report").addEventListener("click", downloadHtmlReport);
$("copy-improvements").addEventListener("click", copyImprovementsPlan);
$("new-evaluation").addEventListener("click", () => $("new-dialog").showModal());
$("cancel-new").addEventListener("click", () => $("new-dialog").close());
$("confirm-new").addEventListener("click", restart);
