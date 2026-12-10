"use strict";

const el = id => document.getElementById(id);

function requireProfile() {
  const registered = Boolean(mentorAccess.currentProfile());
  el("main").hidden = !registered;
  if (!registered) location.replace("index.html");
}

requireProfile();
const form = el("url-audit-form");
const urls = el("audit-urls");
const status = el("url-status");
const filter = el("url-filter");
const screen = el("audit-profile");
const pageState = el("audit-state");
const storageKey = "a11ymentor.url-reference.v1";
const sessionKey = "a11ymentor.url-audit-session.v1";
const apiOrigin = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:3030" : "https://a11ymentor-audit-api.onrender.com";
const impactLabels = { critical: "Crítico", serious: "Alto", moderate: "Medio", minor: "Leve" };
const regionLabels = {
  form: "Formulario", main: "Contenido principal", nav: "Navegación", navigation: "Navegación",
  aside: "Contenido complementario", header: "Cabecera", footer: "Pie de página", section: "Sección", article: "Artículo",
  dialog: "Diálogo", details: "Sección desplegable", fieldset: "Grupo de campos", region: "Región"
};
const elementLabels = {
  a: "Enlace", button: "Botón", img: "Imagen", input: "Campo", select: "Lista desplegable",
  textarea: "Área de texto", label: "Etiqueta de un campo", summary: "Control de sección desplegable",
  h1: "Encabezado de nivel 1", h2: "Encabezado de nivel 2", h3: "Encabezado de nivel 3",
  h4: "Encabezado de nivel 4", h5: "Encabezado de nivel 5", h6: "Encabezado de nivel 6"
};
const inputLabels = {
  email: "Campo de correo", tel: "Campo de teléfono", text: "Campo de texto", password: "Campo de contraseña",
  checkbox: "Casilla", radio: "Botón de opción", search: "Campo de búsqueda", file: "Campo para adjuntar archivos",
  number: "Campo numérico", submit: "Botón de envío"
};

let latest;
let baseline = readBaseline();
let recentAudit;
let lastDuration;
let departingRule;

history.scrollRestoration = "manual";

function create(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function readBaseline() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved) && saved.length && saved.every(scan => Array.isArray(scan.findings) && typeof scan.url === "string" && typeof scan.checkedAt === "string")) return saved;
  } catch {
    return [];
  }
  return [];
}

function openPanels() {
  return [...document.querySelectorAll("main details[id][open]")].map(panel => panel.id);
}

function restorePanels(ids) {
  const open = new Set(ids);
  for (const panel of document.querySelectorAll("main details[id]")) panel.open = open.has(panel.id);
}

function withoutPreviews(scans) {
  return scans.map(({ previews, ...scan }) => scan);
}

function saveAuditSession() {
  if (!mentorAccess.currentProfile()) return;
  const position = {
    scrollY: window.scrollY,
    ruleId: departingRule?.id,
    ruleTop: departingRule?.getBoundingClientRect().top
  };
  const snapshot = {
    report: latest, duration: lastDuration, urls: urls.value,
    screen: screen.value, pageState: pageState.value, filter: filter.value, panels: openPanels(), position
  };
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify(snapshot));
  } catch {
    if (!latest?.scans.some(scan => scan.previews?.length)) return;
    try {
      snapshot.report = { ...latest, scans: withoutPreviews(latest.scans) };
      sessionStorage.setItem(sessionKey, JSON.stringify(snapshot));
    } catch {
      // The active report remains usable if browser storage is unavailable.
    }
  }
}

function restoreAuditSession() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(sessionKey));
  } catch {
    return;
  }
  if (!saved || typeof saved.urls !== "string" || !Array.isArray(saved.panels)) return;
  urls.value = saved.urls;
  for (const [select, value] of [[screen, saved.screen], [pageState, saved.pageState], [filter, saved.filter]]) {
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  if (Array.isArray(saved.report?.scans) && Array.isArray(saved.report.ai?.recommendations)) {
    latest = saved.report;
    lastDuration = saved.duration;
    renderResults();
    el("url-results-section").hidden = false;
    if (Number.isFinite(lastDuration)) showFinishedProgress(lastDuration);
    status.textContent = "Informe recuperado de esta sesión.";
  }
  baseline = readBaseline();
  renderComparison();
  restorePanels(saved.panels);

  const position = saved.position;
  if (!Number.isFinite(position?.scrollY)) return;
  requestAnimationFrame(() => {
    const rule = position.ruleId ? el(position.ruleId) : null;
    rule?.focus({ preventScroll: true });
    const top = rule && Number.isFinite(position.ruleTop)
      ? window.scrollY + rule.getBoundingClientRect().top - position.ruleTop
      : position.scrollY;
    window.scrollTo(0, top);
  });
}

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(+date) ? "" : date.toLocaleString("es-EC");
}

function comparisonKey(finding) {
  return [finding.rule, finding.target].join("|");
}

function compareFindings(reference, current) {
  const past = new Map(reference.findings.filter(item => item.status === "violation").map(item => [comparisonKey(item), item]));
  const present = new Map(current.findings.filter(item => item.status === "violation").map(item => [comparisonKey(item), item]));
  const pending = new Set(current.findings.filter(item => item.status === "review").map(comparisonKey));
  const newFindings = [...present].filter(([key]) => !past.has(key)).map(([, value]) => value);
  const recurring = [...present].filter(([key]) => past.has(key)).map(([, value]) => value);
  const noLongerDetected = [...past].filter(([key]) => !present.has(key) && !pending.has(key)).map(([, value]) => value);
  const requiresReview = [...past].filter(([key]) => !present.has(key) && pending.has(key)).map(([, value]) => value);
  return { newFindings, recurring, noLongerDetected, requiresReview };
}

function showDifferences(destination, id, name, findings) {
  const details = create("details");
  details.id = id;
  details.append(create("summary", name + " (" + findings.length + ")"));
  if (findings.length) {
    const list = create("ul");
    for (const item of findings) list.append(create("li", item.title + (item.target ? " · " + item.target : "")));
    details.append(list);
  }
  destination.append(details);
}

function renderComparison() {
  const container = el("comparison");
  const currentScans = latest?.scans.filter(scan => !scan.error) || [];
  container.replaceChildren();
  el("baseline-info").textContent = baseline.length
    ? "Referencia guardada " + dateLabel(baseline[0].checkedAt) + " · " + baseline.length + (baseline.length === 1 ? " página." : " páginas.")
    : "Guarda el informe actual como referencia para compararlo con el siguiente en este navegador.";
  el("url-comparison-section").hidden = !baseline.length && !currentScans.length;
  el("clear-baseline").disabled = !baseline.length;
  el("save-baseline").disabled = !currentScans.length;
  if (!baseline.length || !currentScans.length) return;

  const singlePair = baseline.length === 1 && currentScans.length === 1 &&
    new URL(baseline[0].url).origin === new URL(currentScans[0].url).origin;
  for (const [index, scan] of currentScans.entries()) {
    const previous = baseline.find(entry => entry.url === scan.url) || (singlePair ? baseline[0] : null);
    if (!previous) continue;
    if (previous.checkedAt === scan.checkedAt && previous.url === scan.url) continue;
    const block = create("div", "", "audit-comparison");
    block.append(create("h3", "Comparación con la referencia"),
      create("p", previous.url + " → " + scan.url));
    container.append(block);
    if (previous.profile !== scan.profile || (previous.state || "loaded") !== (scan.state || "loaded") || previous.truncated || scan.truncated ||
        previous.engine?.version !== scan.engine?.version) {
      block.append(create("p", "Usa el mismo perfil, estado y versión del motor. Los informes con resultados resumidos requieren revisión manual."));
      continue;
    }
    const delta = compareFindings(previous, scan);
    showDifferences(block, "compare-new-" + index, "Nuevas", delta.newFindings);
    showDifferences(block, "compare-recurring-" + index, "Persisten", delta.recurring);
    showDifferences(block, "compare-resolved-" + index, "Ya no detectadas", delta.noLongerDetected);
    showDifferences(block, "compare-review-" + index, "Requieren verificar", delta.requiresReview);
    block.append(create("p", "La comparación usa la regla y el selector. Si cambió la estructura o faltaron recursos, confirma el resultado en la página.", "hint"));
  }
}

function findingLocation(finding) {
  const location = finding.location;
  if (location?.scope === "page") return "Toda la página";
  if (location?.scope === "document" || location?.region === "head") return "Cabecera del documento HTML";
  if (finding.element === "html" || finding.element === "body") return "Toda la página";
  if (!location) return "Elemento identificado por su selector o fragmento";

  const regions = location.containers || (location.region ? [location] : []);
  const steps = regions.map(({ region, position, heading }) => {
    const name = regionLabels[region] || "Región";
    return heading ? name + " «" + heading + "»" : [name, position].filter(Boolean).join(" ");
  });
  let element = inputLabels[location.type] || elementLabels[finding.element] ||
    (regionLabels[finding.element] || "Elemento") + " <" + finding.element + ">";
  if (location.ordinal) element += " " + location.ordinal;
  if (location.label && location.label !== location.heading) element += " «" + location.label + "»";
  return [...steps, element].join(" → ");
}

function findingPreview(finding, scan, description) {
  const box = finding.location?.preview;
  const preview = scan.previews?.[box?.index];
  if (!preview || typeof preview.image !== "string" || !preview.image || !/^[A-Za-z0-9+/]+=*$/.test(preview.image) ||
      ![box.left, box.top, box.width, box.height].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return null;

  const details = create("details", "", "finding-preview");
  details.id = "preview-" + finding.id;
  const figure = create("figure");
  const frame = create("div", "", "preview-frame");
  const image = create("img");
  image.alt = "Captura de la página auditada. Ubicación marcada. " + description;
  image.width = preview.width;
  image.height = preview.height;
  image.loading = "lazy";
  const marker = create("span", "", "preview-marker");
  marker.setAttribute("aria-hidden", "true");
  for (const dimension of ["left", "top", "width", "height"]) marker.style[dimension] = (box[dimension] * 100) + "%";
  frame.append(image, marker);
  const screenName = scan.profile === "mobile" ? "Móvil" : "Escritorio";
  const screenSize = scan.viewport ? " · " + scan.viewport.width + " × " + scan.viewport.height + " px" : "";
  const state = scan.state === "details" ? " · Secciones desplegadas durante la auditoría" : "";
  const partial = box.partial ? ". Se muestra solo la parte visible en el recorte" : "";
  figure.append(frame, create("figcaption", screenName + screenSize + state + partial));
  details.append(create("summary", "Ver hallazgo en pantalla"), figure);
  details.addEventListener("toggle", () => {
    if (details.open && !image.hasAttribute("src")) image.src = "data:image/jpeg;base64," + preview.image;
  });
  return details;
}

function renderFinding(list, finding, recommendations, scan) {
  const entry = create("li");
  const header = create("header", "", "finding-header");
  const description = findingLocation(finding);
  const location = create("p", "", "finding-location");
  location.append(create("strong", "Ubicación "), document.createTextNode(description));
  header.append(create("h5", finding.title), location,
    create("p", [finding.criteria.length ? "WCAG " + finding.criteria.join(", ") : "Regla " + finding.rule,
      impactLabels[finding.impact]].filter(Boolean).join(" · "), "finding-meta"));
  entry.append(header);

  const preview = findingPreview(finding, scan, description);
  if (preview) entry.append(preview);
  else if (finding.location?.visible === false && finding.location.scope === "element") {
    entry.append(create("p", "El elemento no era visible en el estado auditado.", "hint"));
  }

  const actions = create("div", "", "actions finding-action");
  const selector = finding.location?.selector || finding.target;
  if (selector) {
    const evidence = create("p", "Selector en la página ");
    const code = create("code", selector, "finding-selector");
    evidence.append(code);
    entry.append(evidence);
    if (!selector.includes(" → ")) {
      const copy = create("button", "Copiar selector", "secondary");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(selector);
          status.textContent = "Selector copiado. Pégalo en la búsqueda del inspector de elementos.";
        } catch {
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(code);
          selection.removeAllRanges();
          selection.addRange(range);
          status.textContent = "Selector seleccionado para copiar.";
        }
      });
      actions.append(copy);
    }
  }
  const url = new URL(scan.finalUrl || scan.url);
  const anchor = finding.location?.anchor;
  const targetHash = anchor ? "#" + encodeURIComponent(anchor.id) : null;
  const useAnchor = targetHash && (!url.hash || url.hash === targetHash);
  if (useAnchor) {
    url.hash = targetHash;
    const open = create("a", anchor.exact ? "Ir al elemento" : "Ir a la zona del elemento");
    open.href = url.href;
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    actions.prepend(open);
  }
  if (actions.childElementCount) entry.append(actions);
  if (finding.fragment) {
    const fragment = create("details", "", "code-box");
    fragment.id = "source-" + finding.id;
    fragment.append(create("summary", "Ver fragmento detectado"), create("pre", finding.fragment));
    entry.append(fragment);
  }
  if (finding.contrast) entry.append(create("p", "Contraste medido " + finding.contrast.ratio + ":1." +
    (finding.contrast.minimum ? " Mínimo para este elemento " + finding.contrast.minimum + ":1." : "")));
  if (finding.help) {
    const link = create("a", "Consultar la regla");
    link.id = "rule-" + finding.id;
    link.href = finding.help;
    link.addEventListener("click", event => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) departingRule = link;
    });
    entry.append(link);
  }
  const advice = recommendations.get(finding.id);
  if (advice) {
    const content = create("details");
    content.id = "ai-advice-" + finding.id;
    content.append(create("summary", "Recomendación de IA"), create("p", advice.impact), create("p", advice.correction));
    if (advice.example) content.append(create("pre", advice.example));
    content.append(create("p", "Verificación sugerida. " + advice.verification));
    entry.append(content);
  }
  list.append(entry);
}

function manualReview(scan, index) {
  const review = create("details");
  review.id = "manual-review-" + (index + 1);
  const list = create("ul");
  const id = "manual-evidence-" + (index + 1);
  const label = create("label", "Evidencia de revisión manual");
  label.htmlFor = id;
  const evidence = create("textarea");
  evidence.id = id;
  evidence.rows = 3;
  evidence.maxLength = 1500;
  evidence.value = scan.manualEvidence || "";
  const printed = create("p", evidence.value, "print-title");
  evidence.addEventListener("input", () => {
    scan.manualEvidence = evidence.value;
    printed.textContent = evidence.value;
  });
  for (const item of scan.manual) list.append(create("li", item));
  review.open = Boolean(evidence.value);
  review.append(create("summary", "Pruebas que requieren revisión manual"), list, label, evidence, printed);
  return review;
}

function renderResults() {
  const results = el("url-results");
  results.replaceChildren();
  const messages = {
    generated: "OpenAI generó recomendaciones para los hallazgos priorizados. Valida cada corrección en la página.",
    "not-configured": "Las recomendaciones de IA están pendientes de configuración. El diagnóstico técnico está disponible.",
    unavailable: "El proveedor de IA no respondió. El diagnóstico técnico está disponible.",
    "no-findings": "La IA requiere hallazgos técnicos para sugerir correcciones."
  };
  el("ia-status").textContent = messages[latest.ai.status];
  const recommendations = new Map(latest.ai.recommendations.map(advice => [advice.findingId, advice]));
  for (const [index, scan] of latest.scans.entries()) {
    const section = create("section", "", "url-page-result");
    section.append(create("h3", scan.title || scan.url));
    results.append(section);
    if (scan.error) {
      section.append(create("p", scan.error));
      continue;
    }
    const pageLink = create("a", "Abrir página original");
    pageLink.href = scan.finalUrl || scan.url;
    pageLink.target = "_blank";
    pageLink.rel = "noopener noreferrer";
    const address = create("p", "", "hint");
    address.append(pageLink, document.createTextNode(" · " + (scan.finalUrl || scan.url)));
    section.append(address);
    if (scan.finalUrl && scan.finalUrl !== scan.url) section.append(create("p", "URL solicitada: " + scan.url, "hint"));
    section.append(create("p", scan.viewport.width + " × " + scan.viewport.height + " · " + dateLabel(scan.checkedAt) +
      " · " + scan.engine.name + " " + scan.engine.version, "hint"));
    if (scan.state === "details") section.append(create("p", "Secciones desplegables abiertas para la evaluación: " + scan.expanded + "."));
    section.append(create("p", scan.counts.violations + " reglas con fallos · " + scan.counts.passed +
      " reglas con comprobaciones superadas · " + scan.counts.review + " pendientes de verificar · " +
      scan.counts.inapplicable + " sin elementos aplicables."));
    if (scan.omitted || scan.incompleteLoad || scan.truncated) {
      const notes = [];
      if (scan.omitted) notes.push("Recursos excluidos o sin respuesta: " + scan.omitted + ". El resultado puede tener cobertura parcial.");
      if (scan.incompleteLoad) notes.push("La página seguía cargando al iniciar las comprobaciones.");
      if (scan.truncated) notes.push("El informe muestra los primeros 160 elementos afectados.");
      section.append(create("p", notes.join(" "), "callout"));
    }
    const visible = scan.findings.filter(finding => filter.value === "all" || finding.groups.includes(filter.value));
    for (const [statusName, heading] of [["violation", "Fallos detectados"], ["review", "Resultados pendientes de verificar"]]) {
      section.append(create("h4", heading));
      const matches = visible.filter(finding => finding.status === statusName);
      if (!matches.length) {
        section.append(create("p", "Sin resultados de este tipo para el filtro actual."));
        continue;
      }
      const list = create("ul", "", "findings");
      for (const finding of matches) renderFinding(list, finding, recommendations, scan);
      section.append(list);
    }
    section.append(manualReview(scan, index));
  }
}

el("url-print").addEventListener("click", () => window.print());
filter.addEventListener("change", () => {
  const panels = openPanels();
  renderResults();
  restorePanels(panels);
});
el("save-baseline").addEventListener("click", () => {
  const reference = withoutPreviews(latest.scans.filter(scan => !scan.error));
  try {
    localStorage.setItem(storageKey, JSON.stringify(reference));
    baseline = reference;
    renderComparison();
    status.textContent = "Resultado guardado como referencia.";
  } catch {
    status.textContent = "El navegador impidió guardar la referencia.";
  }
});
el("clear-baseline").addEventListener("click", () => {
  try {
    localStorage.removeItem(storageKey);
    baseline = [];
    renderComparison();
    status.textContent = "Referencia eliminada de este navegador.";
  } catch {
    status.textContent = "El navegador impidió quitar la referencia.";
  }
});

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes ? minutes + " min " + (seconds % 60) + " s" : seconds + " s";
}

function showFinishedProgress(duration) {
  el("audit-progress-panel").hidden = false;
  el("audit-progress").value = 100;
  el("audit-progress-percent").textContent = "100 %";
  el("audit-progress-elapsed").textContent = "Transcurrido: " + formatDuration(Math.max(1, Math.round(duration)));
  el("audit-progress-remaining").textContent = "Auditoría finalizada";
}

function startAuditProgress(pageCount) {
  const panel = el("audit-progress-panel");
  const bar = el("audit-progress");
  const percent = el("audit-progress-percent");
  const elapsedLabel = el("audit-progress-elapsed");
  const remainingLabel = el("audit-progress-remaining");
  const started = performance.now();
  const recent = recentAudit && started - recentAudit.ended < 300000 ? recentAudit : null;
  const estimate = recent
    ? Math.max(4, Math.ceil(recent.duration * (pageCount + 1) / (recent.pages + 1) * 1.25))
    : 18 + (pageCount - 1) * 10;

  function update() {
    const elapsed = Math.floor((performance.now() - started) / 1000);
    elapsedLabel.textContent = "Transcurrido: " + formatDuration(elapsed);
    const remaining = estimate - elapsed;
    if (remaining <= 0) {
      bar.removeAttribute("value");
      percent.textContent = "En curso";
      remainingLabel.textContent = "El análisis está tardando más de lo estimado.";
      return;
    }
    bar.value = Math.min(95, Math.floor(100 * elapsed / estimate));
    percent.textContent = bar.value + " % estimado";
    remainingLabel.textContent = "Tiempo restante estimado: " + formatDuration(remaining);
  }

  panel.hidden = false;
  update();
  const timer = setInterval(update, 1000);
  return ({ completed, successful }) => {
    clearInterval(timer);
    panel.hidden = !completed;
    if (!completed) return;
    const ended = performance.now();
    const duration = (ended - started) / 1000;
    if (successful) recentAudit = { duration, pages: pageCount, ended };
    lastDuration = duration;
    showFinishedProgress(duration);
  };
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const button = el("audit-submit");
  if (button.disabled) return;
  const values = urls.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!values.length || values.length > 3) {
    status.textContent = "Escribe de uno a tres enlaces, uno por línea.";
    urls.focus();
    return;
  }
  button.disabled = true;
  status.textContent = "Analizando las páginas.";
  const finishProgress = startAuditProgress(new Set(values).size);
  let completed = false;
  let successful = false;
  try {
    const response = await fetch(apiOrigin + "/api/audits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ urls: values, profile: screen.value, state: pageState.value }),
      signal: AbortSignal.timeout(135000)
    });
    const report = await response.json();
    if (!response.ok) {
      status.textContent = report.error || "El servicio no pudo completar el análisis.";
      return;
    }
    latest = report;
    renderResults();
    renderComparison();
    el("url-results-section").hidden = false;
    completed = true;
    successful = report.scans.every(scan => !scan.error);
    status.textContent = successful ? "Evaluación finalizada. Revisa los resultados." :
      "Evaluación finalizada. Revisa las páginas que no pudieron analizarse.";
    el("url-results-title").focus();
  } catch (error) {
    status.textContent = error.name === "TimeoutError"
      ? "La auditoría excedió el tiempo de espera. Inténtalo de nuevo."
      : "No se pudo conectar con el servicio de auditoría. Verifica que esté disponible e inténtalo de nuevo.";
  } finally {
    finishProgress({ completed, successful });
    button.disabled = false;
    if (completed) saveAuditSession();
  }
});

renderComparison();
if (mentorAccess.currentProfile()) restoreAuditSession();
window.addEventListener("pagehide", saveAuditSession);
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  requireProfile();
  departingRule = undefined;
  if (mentorAccess.currentProfile()) restoreAuditSession();
});
