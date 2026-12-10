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
const wcagCriteria = {
  "1.1.1": ["non-text-content", "Contenido no textual", "Las imágenes y otros contenidos no textuales necesitan una alternativa adecuada a su función."],
  "1.2.1": ["audio-only-and-video-only-prerecorded", "Audio o video pregrabado", "El contenido solo visual o solo sonoro necesita una alternativa equivalente."],
  "1.2.2": ["captions-prerecorded", "Subtítulos pregrabados", "Los videos pregrabados con audio necesitan subtítulos para el diálogo y los sonidos relevantes."],
  "1.3.1": ["info-and-relationships", "Información y relaciones", "El lector de pantalla debe poder identificar la estructura y las relaciones que se muestran visualmente."],
  "1.3.4": ["orientation", "Orientación", "El contenido debe poder usarse en vertical y horizontal, salvo que una orientación sea esencial."],
  "1.3.5": ["identify-input-purpose", "Propósito de los campos", "El navegador debe poder reconocer el propósito de los campos comunes de datos personales."],
  "1.4.1": ["use-of-color", "Uso del color", "La información debe poder entenderse mediante una señal adicional al color."],
  "1.4.2": ["audio-control", "Control del audio", "El audio automático de más de tres segundos debe poder pausarse, detenerse o ajustarse por separado."],
  "1.4.3": ["contrast-minimum", "Contraste mínimo", "El texto debe distinguirse de su fondo. El mínimo depende del tamaño y grosor del texto."],
  "1.4.4": ["resize-text", "Ampliación del texto", "Debe ser posible ampliar el texto hasta el 200 % y seguir usando el contenido."],
  "1.4.12": ["text-spacing", "Espaciado del texto", "Aumentar el espaciado del texto debe conservar el contenido y los controles utilizables."],
  "2.1.1": ["keyboard", "Teclado", "Las funciones deben poder usarse con el teclado, salvo cuando dependan de la trayectoria del movimiento."],
  "2.1.3": ["keyboard-no-exception", "Teclado sin excepciones", "Todas las funciones deben poder realizarse mediante el teclado."],
  "2.2.1": ["timing-adjustable", "Tiempo ajustable", "Quien necesita más tiempo debe poder ajustar, desactivar o ampliar un límite de tiempo cuando corresponda."],
  "2.2.2": ["pause-stop-hide", "Pausar, detener u ocultar", "El movimiento o las actualizaciones automáticas deben poder controlarse cuando interfieren con la lectura."],
  "2.4.1": ["bypass-blocks", "Evitar bloques repetidos", "Debe haber una forma de saltar la navegación u otros bloques que se repiten entre páginas."],
  "2.4.2": ["page-titled", "Título de la página", "La página necesita un título que describa su tema o propósito."],
  "2.4.4": ["link-purpose-in-context", "Propósito del enlace", "El texto del enlace o su contexto debe permitir entender a dónde lleva."],
  "2.5.3": ["label-in-name", "Etiqueta dentro del nombre", "El nombre accesible debe incluir el texto que aparece como etiqueta visible."],
  "2.5.8": ["target-size-minimum", "Tamaño mínimo del objetivo", "Los controles necesitan un área de interacción o una separación suficiente, según el criterio."],
  "3.1.1": ["language-of-page", "Idioma de la página", "El idioma principal debe declararse para que el lector de pantalla use la pronunciación adecuada."],
  "3.1.2": ["language-of-parts", "Idioma de las partes", "Los pasajes en otro idioma deben identificarse cuando corresponda para que se pronuncien correctamente."],
  "3.3.2": ["labels-or-instructions", "Etiquetas o instrucciones", "Los campos que piden datos necesitan etiquetas o instrucciones que indiquen qué se debe ingresar."],
  "4.1.2": ["name-role-value", "Nombre, función y valor", "Las tecnologías de apoyo deben poder identificar el propósito, tipo y estado de los controles."]
};
const pendingExplanations = new Map();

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

function ruleLink(title, url, id) {
  const link = create("a", title);
  link.id = id;
  link.href = url;
  link.addEventListener("click", event => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) departingRule = link;
  });
  return link;
}

function findingRules(finding) {
  const content = create("section", "", "finding-explanation");
  const pending = finding.status === "review";
  content.append(create("h6", pending ? "Qué hay que verificar" : "Qué detectó la auditoría"));
  if (finding.contrast) {
    const { ratio, minimum } = finding.contrast;
    const measure = ratio >= 1 ? "Contraste medido entre texto y fondo " + ratio + ":1." :
      "La comprobación automática dejó el contraste sin medir.";
    content.append(create("p", measure + (minimum ? " Mínimo indicado para este elemento " + minimum + ":1." : "")));
  }
  if (pending) content.append(create("p", "La comprobación automática requiere una revisión manual para confirmar si existe una barrera."));
  if (finding.criteria.length) {
    const rules = create("div");
    for (const [index, code] of finding.criteria.entries()) {
      const [anchor, title, explanation] = wcagCriteria[code] || [];
      const criterion = create("p");
      const label = "WCAG 2.2 " + code + (title ? " · " + title : "");
      const standard = "https://www.w3.org/TR/WCAG22/";
      criterion.append(ruleLink(label, anchor ? standard + "#" + anchor : standard, "criterion-" + finding.id + "-" + index));
      if (explanation) criterion.append(document.createTextNode(" " + explanation));
      rules.append(criterion);
    }
    content.append(rules);
  }
  if (finding.help) content.append(ruleLink(
    "Consultar la regla", finding.help, "rule-" + finding.id
  ));
  return content;
}

function requestFindingExplanation(finding, report) {
  const pending = pendingExplanations.get(finding);
  if (pending) return pending;
  const { id, rule, status, criteria, element, contrast } = finding;
  const region = Object.hasOwn(regionLabels, finding.location?.region) ? finding.location.region : undefined;
  const request = fetch(apiOrigin + "/api/recommendations/url", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, rule, status, criteria, element, region, contrast }),
    signal: AbortSignal.timeout(55000)
  }).then(async response => {
    const result = await response.json();
    if (!response.ok) return { message: result.error || "La explicación no está disponible. Puedes volver a intentarlo." };
    const advice = result.recommendations?.find(item => item.findingId === id && item.problem);
    if (advice) {
      report.ai.recommendations.push(advice);
      if (latest === report) saveAuditSession();
      return { advice };
    }
    return { message: "La IA no devolvió una explicación. Puedes volver a intentarlo." };
  }).catch(() => ({ message: "No se pudo obtener la explicación con IA. Puedes volver a intentarlo." }))
    .finally(() => pendingExplanations.delete(finding));
  pendingExplanations.set(finding, request);
  return request;
}

function findingAdvice(finding, advice, report) {
  const details = create("details", "", "finding-explanation");
  details.id = "ai-advice-" + finding.id;
  const content = create("div");
  details.append(create("summary", "Explicación y corrección con IA"), content);
  const paragraph = (label, text) => {
    const line = create("p");
    line.append(create("strong", label + " "), document.createTextNode(text));
    return line;
  };
  function showAdvice(result) {
    content.replaceChildren();
    if (result.problem) content.append(paragraph("Qué ocurre.", result.problem));
    content.append(paragraph("A quién afecta.", result.impact),
      paragraph(finding.status === "review" ? "Qué corregir si se confirma." : "Cómo corregirlo.", result.correction));
    if (result.example) content.append(create("pre", result.example));
    content.append(paragraph("Cómo verificarlo.", result.verification));
  }
  if (advice) {
    showAdvice(advice);
  } else {
    const button = create("button", "Generar explicación con IA", "secondary");
    button.type = "button";
    const feedback = create("p", "", "hint");
    feedback.setAttribute("role", "status");
    content.append(button, feedback);
    async function showRequest(request, fromButton = false) {
      const returnFocus = fromButton && document.activeElement === button;
      button.disabled = true;
      feedback.textContent = "Generando la explicación de este hallazgo.";
      const result = await request;
      if (result.advice) {
        const hadFocus = returnFocus && (document.activeElement === button || document.activeElement === document.body);
        showAdvice(result.advice);
        if (hadFocus) details.querySelector("summary").focus();
      } else {
        feedback.textContent = result.message;
        button.disabled = false;
      }
    }
    button.addEventListener("click", () => showRequest(requestFindingExplanation(finding, report), true));
    const pending = pendingExplanations.get(finding);
    if (pending) void showRequest(pending);
  }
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
  entry.append(findingRules(finding), findingAdvice(finding, recommendations.get(finding.id), latest));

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
    generated: "Los hallazgos priorizados incluyen una explicación con IA. Puedes solicitarla en cualquier otro hallazgo.",
    "not-configured": "La explicación con IA requiere configuración. Las reglas y la evidencia técnica están disponibles.",
    unavailable: "La IA no respondió al terminar el análisis. Puedes volver a solicitar una explicación en cada hallazgo.",
    "no-findings": "Puedes solicitar una explicación con IA en los hallazgos que requieran revisión manual."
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
