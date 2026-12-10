"use strict";

const DISABILITY_CATALOG = {
  visual: {
    label: "Visual",
    short: "Baja visión, ceguera, daltonismo",
    wcagFocus: "Alt en imágenes, contraste, tamaño al 200 %, etiquetas y encabezados"
  },
  hearing: {
    label: "Auditiva",
    short: "Sordera o hipoacusia",
    wcagFocus: "Subtítulos en multimedia, transcripción y avisos sin depender de audio"
  },
  motor: {
    label: "Motriz",
    short: "Teclado, puntero limitado, voz",
    wcagFocus: "Controles nativos, orden lógico de foco, autocompletado y objetivos amplios"
  },
  cognitive: {
    label: "Cognitiva",
    short: "Comprensión, memoria, prevención de errores",
    wcagFocus: "Instrucciones claras, campos obligatorios explícitos y avisos de error"
  },
  speech: {
    label: "Habla / Voz",
    short: "Dictado y comandos de voz",
    wcagFocus: "Coincidencia entre etiqueta visible y nombre accesible"
  },
  vestibular: {
    label: "Vestibular / Fotosensible",
    short: "Sensibilidad al movimiento o destellos",
    wcagFocus: "Sin animaciones ni desplazamientos automáticos sin control"
  }
};

const EXAMPLE_HTML = `<!doctype html>
<html>
<head><title>Contacto</title></head>
<body>
  <h1>Contáctanos</h1>
  <img src="equipo.png">
  <form>
    <input name="correo" type="email" placeholder="Tu correo">
    <button type="submit"></button>
  </form>
</body>
</html>`;

const COMPLEX_EXAMPLE_HTML = `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <title></title>
  <style>
    input:focus, button:focus { outline: none; }
  </style>
</head>
<body>
  <marquee>Inscripciones abiertas hasta hoy</marquee>
  <h3>Formulario de matrícula</h3>
  <img src="facultad.jpg">
  <video src="instrucciones.mp4" autoplay controls></video>
  <p>Cuando escuche el pitido, pulse <a href="ayuda.html">aquí</a>.</p>
  <form>
    <input type="text" name="nombre" placeholder="Nombre completo *" required tabindex="2">
    <input type="email" name="email" placeholder="Correo electrónico">
    <input type="password" name="clave" placeholder="Contraseña" onpaste="return false">
    <div>
      <input type="radio" name="modalidad" value="presencial"> Presencial
      <input type="radio" name="modalidad" value="virtual"> Virtual
    </div>
    <button type="button" aria-label="Guardar registro">Enviar</button>
    <div onclick="enviarFormulario()">Cancelar y limpiar</div>
  </form>
</body>
</html>`;

const CLEAN_EXAMPLE_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Formulario de contacto accesible</title>
</head>
<body>
  <a href="#contenido">Saltar al contenido</a>
  <main id="contenido">
    <h1>Contáctanos</h1>
    <p>Completa los campos obligatorios marcados con texto para enviar tu consulta.</p>
    <img src="equipo.png" alt="Equipo de soporte técnico en oficina">
    <form id="contact">
      <fieldset>
        <legend>Datos de contacto</legend>
        <label for="nombre">Nombre completo (obligatorio)</label>
        <input id="nombre" name="nombre" type="text" autocomplete="name" required>
        <label for="email">Correo electrónico (obligatorio)</label>
        <input id="email" name="email" type="email" autocomplete="email" required>
      </fieldset>
      <button type="submit">Enviar solicitud</button>
    </form>
    <p id="confirmation" role="status" aria-live="polite"></p>
  </main>
</body>
</html>`;

function hasText(element) {
  return Boolean(element?.textContent.trim());
}

function countLabel(count, singular, plural) {
  return count + " " + (count === 1 ? singular : plural);
}

function normalizeText(value) {
  return (value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function hasNameSignal(element, namedElements) {
  if (element.getAttribute("aria-label")?.trim()) return true;
  const references = (element.getAttribute("aria-labelledby") || "").match(/\S+/g) || [];
  return references.some(id => hasText(namedElements.get(id)));
}

function accessibleTextForControl(element, namedElements) {
  const ariaLabel = element.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;
  const references = (element.getAttribute("aria-labelledby") || "").match(/\S+/g) || [];
  const referencedText = references.map(id => namedElements.get(id)?.textContent.trim()).filter(Boolean).join(" ");
  if (referencedText) return referencedText;
  if (element.textContent.trim()) return element.textContent.trim();
  const imgAlt = [...element.querySelectorAll("img[alt]")].map(img => img.getAttribute("alt")?.trim()).filter(Boolean).join(" ");
  if (imgAlt) return imgAlt;
  return element.getAttribute("title")?.trim() || "";
}

function parseLocatedSource(source) {
  let marker = "data-a11y-source-offset";
  const lowerSource = source.toLowerCase();
  while (lowerSource.includes(marker)) marker += "-x";
  const tokens = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<([a-z][\w:.-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  const rawText = new Set(["script", "style", "title", "textarea", "iframe", "xmp", "noembed", "noframes"]);
  const ranges = [];
  const parts = [];
  let end = 0;
  for (let token; (token = tokens.exec(source));) {
    if (!token[1]) continue;
    const name = token[1].toLowerCase();
    const start = token.index;
    const tag = token[0];
    parts.push(source.slice(end, start));
    const safeTag = tag.replace(/"[^"]*"|'[^']*'|\s(on[a-z]+)\s*=/gi,
      (value, handler) => handler ? " data-a11y-" + handler + "=" : value);
    parts.push(safeTag.replace(/^<[^\s/>]+/, opening => opening + ` ${marker}="${ranges.length}"`));
    end = tokens.lastIndex;
    ranges.push({ start, end, name });
    if (name === "plaintext") break;
    if (rawText.has(name)) {
      const closing = new RegExp(`</${name}(?=[\\s/>])`, "gi");
      closing.lastIndex = end;
      const match = closing.exec(source);
      if (!match) break;
      tokens.lastIndex = match.index;
    }
  }
  parts.push(source.slice(end));
  const doc = new DOMParser().parseFromString(parts.join(""), "text/html");
  const sourceRanges = new WeakMap();
  for (const element of doc.querySelectorAll("[" + marker + "]")) {
    const range = ranges[Number(element.getAttribute(marker))];
    element.removeAttribute(marker);
    if (range?.name === element.localName.toLowerCase()) sourceRanges.set(element, range);
  }
  return { doc, sourceRanges };
}

function sourcePosition(source, range) {
  const newline = source.lastIndexOf("\n", range.start - 1);
  return {
    start: range.start, end: range.end,
    line: source.slice(0, range.start).split("\n").length, column: range.start - newline
  };
}

function locateSourceElement(element, forms, source, range) {
  const trail = [];
  for (let node = element; node; node = node.parentElement) {
    const idSelector = node.id && "#" + CSS.escape(node.id);
    if (idSelector && node.ownerDocument.querySelectorAll(idSelector).length === 1) {
      trail.unshift(idSelector);
      break;
    }
    let position = 1;
    for (let previous = node.previousElementSibling; previous; previous = previous.previousElementSibling) {
      if (previous.localName === node.localName) position++;
    }
    trail.unshift(node.localName + (node.parentElement ? `:nth-of-type(${position})` : ""));
  }
  const form = element.closest("form");
  const region = element.closest("main, nav, aside, header, footer, section, article, head");
  const regionNames = { main: "Contenido principal", nav: "Navegación", aside: "Contenido complementario",
    header: "Cabecera", footer: "Pie de página", section: "Sección", article: "Artículo", head: "Cabecera del HTML" };
  const section = form ? "Formulario " + (forms.indexOf(form) + 1)
    : regionNames[region?.localName] || "Documento HTML";
  const label = (form || region)?.querySelector("legend, h1, h2, h3, h4, h5, h6")?.textContent.trim().slice(0, 90);
  const snippet = range ? source.slice(range.start, range.end) : element.cloneNode(false).outerHTML.replace(/<\/[^>]+>$/, "")
    .replace(/\sdata-a11y-(on[a-z]+)=/gi, " $1=");
  return {
    section: label ? section + " · " + label : section, selector: trail.join(" > "),
    snippet: snippet.length > 360 ? snippet.slice(0, 360) + "…" : snippet, element: element.localName,
    position: range ? sourcePosition(source, range) : null
  };
}

function inspectSource(source) {
  const { doc, sourceRanges } = parseLocatedSource(source);
  const tree = doc;

  const names = new Map();
  for (const element of tree.querySelectorAll("[id]")) {
    if (!names.has(element.id)) names.set(element.id, element);
  }

  const labelElements = [...tree.querySelectorAll("label[for]")].filter(hasText);
  const labels = new Set(labelElements.map(label => label.htmlFor));
  const images = [...tree.querySelectorAll("img")];
  const fields = [...tree.querySelectorAll("input, textarea, select")].filter(
    field => !(field.localName === "input" && ["hidden", "button", "submit", "reset", "image"].includes(field.type))
  );
  const buttons = [...tree.querySelectorAll("button, input[type='button'], input[type='submit'], input[type='reset']")];
  const headings = [...tree.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  const links = [...tree.querySelectorAll("a")];
  const forms = [...tree.querySelectorAll("form")];
  const fieldsets = [...tree.querySelectorAll("fieldset")];
  const media = [...tree.querySelectorAll("video, audio")];
  const locations = {};
  function locate(rule, items) {
    if (items.length) locations[rule] = [...new Set(items)].slice(0, 6)
      .map(item => locateSourceElement(item, forms, source, sourceRanges.get(item)));
    return items.length;
  }

  // 1.1.1 Images without alt or generic alt
  const missingAltImages = images.filter(img => !img.hasAttribute("alt"));
  const genericAltImages = images.filter(img => {
    if (!img.hasAttribute("alt")) return false;
    const alt = normalizeText(img.getAttribute("alt"));
    return ["imagen", "foto", "picture", "image", "icono", "logo", "img"].includes(alt);
  });
  locate("WCAG-04", [...missingAltImages, ...genericAltImages]);

  // 1.3.1 / 4.1.2 Form fields without labels
  const unlabeledFields = fields.filter(field =>
    !hasNameSignal(field, names) && !labels.has(field.id) &&
    !hasText(field.closest("label")) && !field.getAttribute("title")?.trim()
  );
  locate("WCAG-01", unlabeledFields);
  const placeholderOnlyFields = locate("WCAG-02", fields.filter(field => {
    const hasExplicitLabel = hasNameSignal(field, names) || labels.has(field.id) || hasText(field.closest("label"));
    return !hasExplicitLabel && Boolean(field.getAttribute("placeholder")?.trim());
  }));

  // 1.3.1 Radio / Checkbox groups without fieldset/legend
  const checkGroups = new Map();
  for (const field of fields) {
    if (field.localName === "input" && ["radio", "checkbox"].includes(field.type) && field.name) {
      if (!checkGroups.has(field.name)) checkGroups.set(field.name, []);
      checkGroups.get(field.name).push(field);
    }
  }
  const choiceGroups = [...checkGroups.values()].filter(group =>
    group.length > 1 && group.some(item => !item.closest("fieldset") || !hasText(item.closest("fieldset")?.querySelector("legend")))
  );
  locate("WCAG-05", choiceGroups.flat());

  // 4.1.2 Buttons without accessible name
  const missingButtons = locate("WCAG-03", buttons.filter(btn => {
    if (btn.localName === "input") return !btn.value?.trim() && !hasNameSignal(btn, names) && !btn.getAttribute("title")?.trim();
    return !hasNameSignal(btn, names) && !hasText(btn) && !btn.getAttribute("title")?.trim() &&
      ![...btn.querySelectorAll("img[alt], svg title")].some(icon => icon.getAttribute("alt")?.trim() || hasText(icon));
  }));

  // 2.5.3 Label in name mismatch (visible text not included in aria-label)
  const labelInNameMismatch = locate("WCAG-16", [...tree.querySelectorAll("button[aria-label], a[aria-label]")].filter(el => {
    const visible = normalizeText(el.textContent);
    const aria = normalizeText(el.getAttribute("aria-label"));
    return visible.length > 0 && aria.length > 0 && !aria.includes(visible);
  }));

  // 2.1.1 Non-native clickable controls (div/span with onclick or a without href)
  const nonNativeInteractive = locate("WCAG-13", [
    ...tree.querySelectorAll("[data-a11y-onclick]:not(a):not(button):not(input):not(select):not(textarea)"),
    ...links.filter(a => !a.hasAttribute("href") && !a.hasAttribute("tabindex") && (a.hasAttribute("data-a11y-onclick") || a.getAttribute("role") === "button"))
  ]);

  // 2.4.3 Positive tabindex
  const positiveTabindex = locate("WCAG-14", [...tree.querySelectorAll("[tabindex]")].filter(el => {
    const val = Number.parseInt(el.getAttribute("tabindex"), 10);
    return Number.isFinite(val) && val > 0;
  }));

  // 2.4.4 Ambiguous or empty links
  const ambiguousLinkTexts = new Set(["aquí", "aqui", "clic aquí", "clic aqui", "click here", "ver más", "ver mas", "leer más", "leer mas", "más", "mas", "enlace", "link"]);
  const poorLinks = locate("WCAG-18", links.filter(a => {
    const txt = normalizeText(accessibleTextForControl(a, names));
    return !txt || ambiguousLinkTexts.has(txt);
  }));

  // 1.3.1 / 2.4.6 Heading structure
  const blankHeadings = headings.filter(h => !hasText(h));
  const hasH1 = headings.some(h => h.tagName === "H1");
  const skipped = [];
  let prevLevel = 0;
  for (const h of headings) {
    const level = Number(h.tagName[1]);
    if (prevLevel && level > prevLevel + 1) skipped.push(h);
    prevLevel = level;
  }

  // 1.2.1 / 1.2.2 / 1.4.2 Audio / Video & captions & autoplay
  const mediaWithoutCaptions = locate("WCAG-10", media.filter(el => {
    if (el.localName === "video") {
      const tracks = [...el.querySelectorAll("track")];
      return !tracks.some(t => ["captions", "subtitles"].includes((t.getAttribute("kind") || "").toLowerCase()));
    }
    // audio without adjacent transcription clue
    const parentText = normalizeText(el.parentElement?.textContent);
    return !parentText.includes("transcrip") && !parentText.includes("texto alternativo");
  }));
  const autoplayMedia = locate("WCAG-11", media.filter(el => el.hasAttribute("autoplay") && !el.hasAttribute("muted")));

  // 1.3.3 Sensory-only cues in text
  const bodyText = normalizeText(tree.body?.textContent);
  const audioCue = /\b(cuando escuche|al escuchar|pitido|sonido de alerta|timbre)\b/i;
  const sensoryAudioCues = audioCue.test(bodyText);
  if (sensoryAudioCues) {
    const candidates = [...tree.querySelectorAll("p, li, label, legend, span, button, a, h1, h2, h3, h4, h5, h6")];
    locate("WCAG-12", candidates.filter(element => audioCue.test(normalizeText(element.textContent)) &&
      ![...element.children].some(child => audioCue.test(normalizeText(child.textContent)))));
  }

  // 1.3.5 Autocomplete on personal data fields
  const personalPattern = /\b(name|nombre|apellido|email|correo|mail|tel|phone|telefono|cel|address|direccion|ciudad|city|postal|zip|user|usuario)\b/i;
  const personalFieldsNoAutocomplete = locate("WCAG-15", fields.filter(field => {
    if (field.localName !== "input") return false;
    const hint = [field.name, field.id, field.type, field.getAttribute("placeholder")].filter(Boolean).join(" ");
    const isPersonal = field.type === "email" || field.type === "tel" || personalPattern.test(hint);
    return isPersonal && !field.getAttribute("autocomplete")?.trim();
  }));

  // 3.3.8 Paste blocking / cognitive authentication barrier
  const pasteBlocked = locate("WCAG-17", [...tree.querySelectorAll("[data-a11y-onpaste*='false'], [data-a11y-onpaste*='preventDefault']")]);

  // 3.3.2 Required fields without clear text indicator or status region in forms
  const requiredWithoutTextIndicator = fields.filter(field => {
    if (!field.hasAttribute("required") && field.getAttribute("aria-required") !== "true") return false;
    const labelEl = field.id ? tree.querySelector(`label[for="${CSS.escape(field.id)}"]`) : field.closest("label");
    const labelText = normalizeText(labelEl?.textContent || field.getAttribute("aria-label") || "");
    return labelText && !labelText.includes("obligatori") && !labelText.includes("requerid") && !labelText.includes("*");
  }).length;

  const formsWithoutLiveRegion = forms.length > 0 &&
    !tree.querySelector("[role='alert'], [role='status'], [aria-live]") &&
    !tree.querySelector(".error, .errors, .field-error");
  if (formsWithoutLiveRegion) locate("WCAG-20", forms);

  // 1.4.4 Viewport zoom restriction
  const viewport = tree.querySelector("meta[name='viewport']");
  const viewportMeta = viewport?.getAttribute("content") || "";
  const blocksZoom = /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0+)?(?=\s*,|\s*$)/i.test(viewportMeta);
  if (blocksZoom) locate("WCAG-08", [viewport]);

  // 2.4.7 Focus outline removed in CSS
  const outlineRule = /:focus[^{]*\{[^}]*outline\s*:\s*(none|0)\b/i;
  const outlineStyles = [...tree.querySelectorAll("style")].filter(style => outlineRule.test(style.textContent));
  const inlineOutline = [...tree.querySelectorAll("[style*='outline:none'], [style*='outline: none'], [style*='outline:0']")];
  const removesOutline = locate("WCAG-09", [...outlineStyles, ...inlineOutline]) > 0;
  for (const [index, style] of outlineStyles.slice(0, 6).entries()) {
    const match = outlineRule.exec(style.textContent);
    const location = locations["WCAG-09"][index];
    const range = sourceRanges.get(style);
    location.snippet = match[0].trim().slice(0, 360);
    if (range && source.startsWith(match[0], range.end + match.index)) {
      const start = range.end + match.index;
      location.position = sourcePosition(source, { start, end: start + match[0].length });
    }
  }

  // 2.2.2 / 2.3.1 / 2.3.3 Motion / marquee / blink / meta refresh
  const distractingMotion = locate("WCAG-21", [...tree.querySelectorAll("marquee, blink, meta[http-equiv='refresh']")]);

  // 2.4.1 Bypass / main landmark (relevant for full documents)
  const isFullDocument = /<html[\s>]/i.test(source) || /<body[\s>]/i.test(source);
  const missingMainLandmark = isFullDocument && !tree.querySelector("main, [role='main']");
  if (missingMainLandmark) locate("WCAG-22", [tree.body]);

  // Root lang and title
  const language = (doc.documentElement?.getAttribute("lang") || "").trim();
  const title = doc.querySelector("title");
  const emptyTitle = !hasText(title);
  if (isFullDocument) {
    if (!language) locate("WCAG-06", [doc.documentElement]);
    if (emptyTitle) locate("WCAG-07", [title || doc.head]);
  }
  locate("WCAG-19", [...blankHeadings, ...skipped, ...(isFullDocument && !hasH1 ? [doc.body] : [])]);

  const inventory = {
    headings: headings.length,
    images: images.length,
    forms: forms.length,
    fields: fields.length,
    buttons: buttons.length,
    links: links.length,
    media: media.length,
    fieldsets: fieldsets.length,
    hasLang: Boolean(language),
    hasTitle: !emptyTitle,
    isFullDocument
  };

  return {
    inventory,
    locations,
    signals: {
      missingAlt: missingAltImages.length,
      genericAlt: genericAltImages.length,
      missingLabels: unlabeledFields.length,
      placeholderOnlyFields,
      ungroupedChoices: choiceGroups.length,
      missingButtons,
      labelInNameMismatch,
      nonNativeInteractive,
      positiveTabindex,
      poorLinks,
      emptyHeadings: blankHeadings.length,
      hasH1,
      skippedHeadings: skipped.length,
      mediaWithoutCaptions,
      autoplayMedia,
      sensoryAudioCues,
      personalFieldsNoAutocomplete,
      pasteBlocked,
      requiredWithoutTextIndicator,
      formsWithoutLiveRegion,
      blocksZoom,
      removesOutline,
      distractingMotion,
      missingMainLandmark,
      language,
      emptyTitle
    }
  };
}

function evaluateWCAG22(audit, selectedDisabilities = Object.keys(DISABILITY_CATALOG)) {
  const { inventory, signals } = audit;
  const focusSet = new Set(selectedDisabilities.length ? selectedDisabilities : Object.keys(DISABILITY_CATALOG));

  const rules = [
    {
      id: "WCAG-01",
      wcag: "1.3.1, 4.1.2",
      level: "A",
      principle: "Perceptible",
      disabilities: ["visual", "motor", "cognitive", "speech"],
      priority: "Alta",
      applicable: inventory.fields > 0,
      failed: signals.missingLabels > 0,
      title: "Campos de formulario sin etiqueta accesible",
      evidence: countLabel(signals.missingLabels, "campo", "campos") + " sin <label> asociado (for/id), aria-label o aria-labelledby.",
      reason: "Los lectores de pantalla, el control por voz y quienes amplían la vista no pueden identificar qué dato solicita cada campo.",
      fix: "Asocia un <label for=\"...\"> visible y único a cada <input>, <select> o <textarea>.",
      codeAfter: "<label for=\"correo\">Correo electrónico</label>\n<input id=\"correo\" name=\"correo\" type=\"email\" autocomplete=\"email\">"
    },
    {
      id: "WCAG-02",
      wcag: "3.3.2",
      level: "A",
      principle: "Comprensible",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.fields > 0,
      failed: signals.placeholderOnlyFields > 0,
      title: "Uso de placeholder como única etiqueta",
      evidence: countLabel(signals.placeholderOnlyFields, "campo usa", "campos usan") + " únicamente el atributo placeholder sin <label>.",
      reason: "El texto del placeholder desaparece al escribir y suele tener bajo contraste, generando olvidos y errores cognitivos.",
      fix: "Mantén un <label> visible permanente fuera del campo y usa placeholder solo como ejemplo opcional.",
      codeAfter: "<label for=\"nombre\">Nombre completo (obligatorio)</label>\n<input id=\"nombre\" type=\"text\" required>"
    },
    {
      id: "WCAG-03",
      wcag: "4.1.2",
      level: "A",
      principle: "Robusto",
      disabilities: ["visual", "motor", "speech"],
      priority: "Alta",
      applicable: inventory.buttons > 0,
      failed: signals.missingButtons > 0,
      title: "Botones sin nombre accesible",
      evidence: countLabel(signals.missingButtons, "botón", "botones") + " sin texto visible ni atributo aria-label/alt.",
      reason: "Un botón vacío impide conocer la acción antes de activarla mediante lector de pantalla o comandos de voz.",
      fix: "Incluye texto claro dentro de <button> o asigna un aria-label descriptivo si usa solo un icono.",
      codeAfter: "<button type=\"submit\">Enviar solicitud</button>"
    },
    {
      id: "WCAG-04",
      wcag: "1.1.1",
      level: "A",
      principle: "Perceptible",
      disabilities: ["visual"],
      priority: "Media",
      applicable: inventory.images > 0,
      failed: signals.missingAlt > 0 || signals.genericAlt > 0,
      title: "Imágenes sin texto alternativo descriptivo",
      evidence: [
        signals.missingAlt ? countLabel(signals.missingAlt, "imagen sin atributo alt", "imágenes sin atributo alt") : "",
        signals.genericAlt ? countLabel(signals.genericAlt, "imagen con alt genérico", "imágenes con alt genérico") : ""
      ].filter(Boolean).join("; ") + ".",
      reason: "Sin alternativa textual, las tecnologías de asistencia leen la ruta del archivo o una palabra genérica sin contexto.",
      fix: "Describe el contenido de las imágenes informativas en alt=\"...\" o usa alt=\"\" si son decorativas.",
      codeAfter: "<img src=\"equipo.png\" alt=\"Equipo de soporte atendiendo consultas\">"
    },
    {
      id: "WCAG-05",
      wcag: "1.3.1",
      level: "A",
      principle: "Perceptible",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.fields > 1,
      failed: signals.ungroupedChoices > 0,
      title: "Grupos de opciones sin fieldset y legend",
      evidence: countLabel(signals.ungroupedChoices, "grupo", "grupos") + " de radio/checkbox relacionados sin <fieldset> y <legend>.",
      reason: "Las personas ciegas o con sobrecarga cognitiva necesitan escuchar la pregunta común que agrupa a las opciones.",
      fix: "Envuelve los grupos de opciones relacionadas con <fieldset> y coloca la pregunta en <legend>.",
      codeAfter: "<fieldset>\n  <legend>Modalidad</legend>\n  <label><input type=\"radio\" name=\"mod\"> Presencial</label>\n</fieldset>"
    },
    {
      id: "WCAG-06",
      wcag: "3.1.1",
      level: "A",
      principle: "Comprensible",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.isFullDocument,
      failed: !signals.language,
      title: "Idioma principal del documento no declarado",
      evidence: "No se detectó atributo lang con valor en la etiqueta <html>.",
      reason: "Los lectores de pantalla requieren el atributo lang para seleccionar la pronunciación correcta del idioma.",
      fix: "Declara el idioma principal en la etiqueta raíz del documento.",
      codeAfter: "<html lang=\"es\">"
    },
    {
      id: "WCAG-07",
      wcag: "2.4.2",
      level: "A",
      principle: "Operable",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.isFullDocument,
      failed: signals.emptyTitle,
      title: "Título de página ausente o vacío",
      evidence: "La etiqueta <title> falta o no contiene texto descriptivo.",
      reason: "El título permite identificar la pestaña y orientarse al navegar con tecnologías de asistencia.",
      fix: "Agrega un <title> específico que describa el formulario o la vista actual.",
      codeAfter: "<head><title>Formulario de matrícula — Facultad</title></head>"
    },
    {
      id: "WCAG-08",
      wcag: "1.4.4, 1.4.10",
      level: "AA",
      principle: "Perceptible",
      disabilities: ["visual"],
      priority: "Alta",
      applicable: inventory.isFullDocument,
      failed: signals.blocksZoom,
      title: "Bloqueo de zoom del navegador en viewport",
      evidence: "La etiqueta <meta name=\"viewport\"> contiene user-scalable=no o maximum-scale=1.",
      reason: "Impide que personas con baja visión amplíen la pantalla al 200 % desde dispositivos móviles o navegadores.",
      fix: "Elimina user-scalable=no y maximum-scale=1 para permitir ampliación libre.",
      codeAfter: "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
    },
    {
      id: "WCAG-09",
      wcag: "2.4.7, 2.4.11",
      level: "AA",
      principle: "Operable",
      disabilities: ["visual", "motor"],
      priority: "Alta",
      applicable: true,
      failed: signals.removesOutline,
      title: "Supresión del indicador visual de foco",
      evidence: "Se detectó outline: none o outline: 0 en reglas CSS :focus o estilos en línea.",
      reason: "Quienes navegan con teclado o tienen baja visión pierden el rastro del elemento activo en el formulario.",
      fix: "Mantén un foco visible de alto contraste usando :focus-visible con al menos 2-3 px de grosor.",
      codeAfter: ":focus-visible { outline: 3px solid #85350b; outline-offset: 3px; }"
    },
    {
      id: "WCAG-10",
      wcag: "1.2.1, 1.2.2",
      level: "A",
      principle: "Perceptible",
      disabilities: ["hearing", "visual"],
      priority: "Alta",
      applicable: inventory.media > 0,
      failed: signals.mediaWithoutCaptions > 0,
      title: "Multimedia sin subtítulos ni transcripción",
      evidence: countLabel(signals.mediaWithoutCaptions, "elemento", "elementos") + " <video>/<audio> sin <track kind=\"captions\"> o transcripción.",
      reason: "Las personas con discapacidad auditiva quedan excluidas de las instrucciones habladas o sonidos del multimedia.",
      fix: "Añade pistas WebVTT (<track kind=\"captions\">) en videos y un enlace a la transcripción completa para audio.",
      codeAfter: "<video src=\"instrucciones.mp4\" controls>\n  <track kind=\"captions\" src=\"instrucciones-es.vtt\" srclang=\"es\" label=\"Español\" default>\n</video>"
    },
    {
      id: "WCAG-11",
      wcag: "1.4.2",
      level: "A",
      principle: "Perceptible",
      disabilities: ["hearing", "visual", "cognitive"],
      priority: "Alta",
      applicable: inventory.media > 0,
      failed: signals.autoplayMedia > 0,
      title: "Reproducción automática de audio o video",
      evidence: countLabel(signals.autoplayMedia, "elemento multimedia", "elementos multimedia") + " con autoplay sin muted.",
      reason: "El sonido automático interfiere con lectores de pantalla y dificulta la concentración o escucha de audífonos.",
      fix: "Elimina el atributo autoplay o inicia el medio silenciado con controles visibles para el usuario.",
      codeAfter: "<video src=\"instrucciones.mp4\" controls></video>"
    },
    {
      id: "WCAG-12",
      wcag: "1.3.3",
      level: "A",
      principle: "Perceptible",
      disabilities: ["hearing", "visual", "cognitive"],
      priority: "Media",
      applicable: true,
      failed: signals.sensoryAudioCues,
      title: "Instrucciones dependientes solo del sonido",
      evidence: "El texto incluye referencias sensoriales de audio («pitido», «cuando escuche»).",
      reason: "Las personas sordas o con audio desactivado no perciben señales acústicas para continuar un formulario.",
      fix: "Acompaña cualquier señal sonora con un mensaje visual equivalente en pantalla y en texto accesible.",
      codeAfter: "<p>Cuando aparezca el mensaje «Listo» en pantalla, selecciona Continuar.</p>"
    },
    {
      id: "WCAG-13",
      wcag: "2.1.1, 4.1.2",
      level: "A",
      principle: "Operable",
      disabilities: ["motor", "visual", "speech"],
      priority: "Alta",
      applicable: true,
      failed: signals.nonNativeInteractive > 0,
      title: "Controles interactivos con elementos no nativos",
      evidence: countLabel(signals.nonNativeInteractive, "elemento no nativo", "elementos no nativos") + " (como <div> o <a> sin href) con manejador onclick.",
      reason: "Un <div> con onclick no recibe foco con la tecla Tab ni se activa con Enter/Espacio por defecto.",
      fix: "Reemplaza los contenedores clickeables por elementos nativos <button type=\"button\"> o <a href=\"...\">.",
      codeAfter: "<button type=\"button\" id=\"btn-cancelar\">Cancelar y limpiar</button>"
    },
    {
      id: "WCAG-14",
      wcag: "2.4.3",
      level: "A",
      principle: "Operable",
      disabilities: ["motor", "visual"],
      priority: "Media",
      applicable: true,
      failed: signals.positiveTabindex > 0,
      title: "Uso de tabindex positivo que altera el orden lógico",
      evidence: countLabel(signals.positiveTabindex, "elemento", "elementos") + " con tabindex mayor a 0.",
      reason: "Rompe la secuencia natural de tabulación del DOM y desorienta a usuarios de teclado y lector de pantalla.",
      fix: "Ordena los elementos directamente en el HTML y usa tabindex=\"0\" solo si un control lo requiere.",
      codeAfter: "<input id=\"nombre\" type=\"text\" name=\"nombre\">"
    },
    {
      id: "WCAG-15",
      wcag: "1.3.5",
      level: "AA",
      principle: "Perceptible",
      disabilities: ["motor", "cognitive"],
      priority: "Media",
      applicable: inventory.fields > 0,
      failed: signals.personalFieldsNoAutocomplete > 0,
      title: "Campos de datos personales sin autocomplete",
      evidence: countLabel(signals.personalFieldsNoAutocomplete, "campo personal", "campos personales") + " (nombre, correo, teléfono o dirección) sin atributo autocomplete.",
      reason: "Obliga a teclear manualmente datos repetitivos, incrementando la fatiga motriz y errores tipográficos.",
      fix: "Agrega valores estándar como autocomplete=\"name\", \"email\", \"tel\" o \"street-address\".",
      codeAfter: "<input id=\"email\" name=\"email\" type=\"email\" autocomplete=\"email\">"
    },
    {
      id: "WCAG-16",
      wcag: "2.5.3",
      level: "A",
      principle: "Operable",
      disabilities: ["speech", "motor"],
      priority: "Media",
      applicable: inventory.buttons > 0 || inventory.links > 0,
      failed: signals.labelInNameMismatch > 0,
      title: "Etiqueta visible no incluida en el nombre accesible",
      evidence: countLabel(signals.labelInNameMismatch, "control", "controles") + " donde aria-label contradice u omite el texto visible.",
      reason: "Las personas que usan dictado por voz dicen el texto visible en pantalla; si aria-label difiere, el comando falla.",
      fix: "Usa el mismo texto visible como nombre o asegúrate de que aria-label comience con la etiqueta visible.",
      codeAfter: "<button type=\"button\">Enviar registro</button>"
    },
    {
      id: "WCAG-17",
      wcag: "3.3.8",
      level: "AA",
      principle: "Comprensible",
      disabilities: ["cognitive", "motor", "visual"],
      priority: "Alta",
      applicable: inventory.fields > 0,
      failed: signals.pasteBlocked > 0,
      title: "Bloqueo de pegado en campos del formulario",
      evidence: countLabel(signals.pasteBlocked, "campo", "campos") + " bloquea el evento onpaste.",
      reason: "Impide usar gestores de contraseñas y obliga a personas con dificultad motriz o cognitiva a memorizar y teclear cadenas.",
      fix: "Elimina onpaste=\"return false\" y permite el pegado y autocompletado seguro.",
      codeAfter: "<input id=\"clave\" type=\"password\" name=\"clave\" autocomplete=\"current-password\">"
    },
    {
      id: "WCAG-18",
      wcag: "2.4.4",
      level: "A",
      principle: "Operable",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.links > 0,
      failed: signals.poorLinks > 0,
      title: "Enlaces vacíos o con texto ambiguo",
      evidence: countLabel(signals.poorLinks, "enlace", "enlaces") + " sin texto o con frases genéricas («aquí», «ver más»).",
      reason: "Al explorar una lista de enlaces fuera de contexto no se comprende a qué recurso dirige cada vínculo.",
      fix: "Redacta enlaces autodescriptivos que indiquen el destino o acción exacta.",
      codeAfter: "<a href=\"ayuda.html\">consultar la guía de matrícula</a>"
    },
    {
      id: "WCAG-19",
      wcag: "2.4.6",
      level: "AA",
      principle: "Comprensible",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.isFullDocument || inventory.headings > 0,
      failed: signals.emptyHeadings > 0 || (inventory.isFullDocument && !signals.hasH1) || signals.skippedHeadings > 0,
      title: "Jerarquía de encabezados incompleta o saltada",
      evidence: [
        inventory.isFullDocument && !signals.hasH1 ? "Falta un encabezado principal <h1>" : "",
        signals.skippedHeadings ? countLabel(signals.skippedHeadings, "salto de nivel", "saltos de nivel") + " en encabezados" : "",
        signals.emptyHeadings ? countLabel(signals.emptyHeadings, "encabezado vacío", "encabezados vacíos") : ""
      ].filter(Boolean).join("; ") + ".",
      reason: "Los lectores de pantalla usan la jerarquía h1-h6 para navegar por secciones sin leer toda la página.",
      fix: "Inicia con un <h1> principal y avanza secuencialmente (h1 → h2 → h3) sin saltar niveles.",
      codeAfter: "<h1>Formulario de matrícula</h1>"
    },
    {
      id: "WCAG-20",
      wcag: "4.1.3",
      level: "AA",
      principle: "Robusto",
      disabilities: ["visual", "cognitive"],
      priority: "Media",
      applicable: inventory.forms > 0,
      failed: signals.formsWithoutLiveRegion,
      title: "Formulario sin región de estado o errores accesibles",
      evidence: "Se detectaron formularios sin un contenedor con role=\"status\", role=\"alert\" o aria-live.",
      reason: "Sin una región viva, el lector de pantalla no anuncia confirmaciones de envío ni mensajes de error dinámicos.",
      fix: "Agrega un bloque con role=\"status\" o role=\"alert\" vinculado al resultado del formulario.",
      codeAfter: "<form>...</form>\n<p id=\"estado\" role=\"status\" aria-live=\"polite\"></p>"
    },
    {
      id: "WCAG-21",
      wcag: "2.2.2, 2.3.1",
      level: "A",
      principle: "Operable",
      disabilities: ["vestibular", "cognitive", "visual"],
      priority: "Alta",
      applicable: true,
      failed: signals.distractingMotion > 0,
      title: "Movimiento automático o actualización sin control",
      evidence: countLabel(signals.distractingMotion, "elemento obsoleto o automático", "elementos obsoletos o automáticos") + " (<marquee>, <blink> o meta refresh).",
      reason: "El texto en movimiento continuo provoca distracción severa, mareos vestibulares y dificultad de lectura.",
      fix: "Elimina <marquee>, <blink> o redirecciones automáticas y presenta avisos estáticos.",
      codeAfter: "<p class=\"aviso\">Inscripciones abiertas hasta hoy.</p>"
    },
    {
      id: "WCAG-22",
      wcag: "1.3.1, 2.4.1",
      level: "A",
      principle: "Operable",
      disabilities: ["visual", "motor"],
      priority: "Baja",
      applicable: inventory.isFullDocument,
      failed: signals.missingMainLandmark,
      title: "Falta región principal (<main>) en la página",
      evidence: "Documento completo sin etiqueta semántica <main> ni role=\"main\".",
      reason: "Las regiones de referencia permiten saltar encabezados repetitivos e ir directamente al formulario.",
      fix: "Envuelve el contenido principal del formulario dentro de una etiqueta <main>.",
      codeAfter: "<body><main><h1>Contáctanos</h1><form>...</form></main></body>"
    }
  ];

  // Passing a source check only confirms the specific structural signal it tests.
  const structuralChecks = new Set(["WCAG-01", "WCAG-03", "WCAG-04", "WCAG-06", "WCAG-07"]);
  const applicableRules = rules.filter(rule => rule.applicable);
  const allFindings = applicableRules.filter(rule => rule.failed).map(rule => ({
    ...rule, locations: audit.locations?.[rule.id] ?? []
  }));
  const inFocus = rule => rule.disabilities.some(disability => focusSet.has(disability));
  const findings = allFindings.filter(inFocus);
  const checked = applicableRules.filter(rule => structuralChecks.has(rule.id) && !rule.failed);
  const pending = applicableRules.filter(rule => !structuralChecks.has(rule.id));
  const manual = [
    ["Teclado, orden y apariencia del foco en la página", ["visual", "motor"]],
    ["Contraste del texto y los controles, ampliación y redistribución del contenido", ["visual"]],
    ["Calidad de los subtítulos, alternativas y avisos durante el recorrido", ["hearing", "visual"]],
    ["Mensajes de error, comprensión de instrucciones y recuperación", ["visual", "cognitive"]]
  ];
  if (!inventory.isFullDocument) {
    manual.push(["Idioma, título y estructura de la página que contiene el fragmento", ["visual", "cognitive", "motor"]]);
  }

  const byDisability = {};
  for (const key of Object.keys(DISABILITY_CATALOG)) {
    byDisability[key] = {
      ...DISABILITY_CATALOG[key],
      selected: focusSet.has(key),
      checked: checked.filter(rule => rule.disabilities.includes(key)).length,
      failed: allFindings.filter(rule => rule.disabilities.includes(key)).length
    };
  }

  const priorityRank = { Alta: 0, Media: 1, Baja: 2 };
  const sortedFindings = [...findings].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);
  const sortedAll = [...allFindings].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  return {
    checkedCount: checked.filter(inFocus).length,
    pendingCount: pending.filter(inFocus).length,
    manualChecks: manual.filter(([, disabilities]) => disabilities.some(key => focusSet.has(key))).map(([label]) => label),
    findings: sortedFindings,
    allFindings: sortedAll,
    byDisability
  };
}

function inferFindings(audit, selectedDisabilities) {
  return evaluateWCAG22(audit, selectedDisabilities).findings;
}
