"use strict";

const mentorAccess = (() => {
  const $ = id => document.getElementById(id);
  const make = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };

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

  const preferenceKey = "a11ymentor.wcag22.ajustes.v2";
  const preferenceInputs = new Map();

  let prefState = readSettings();
  const profileKey = "a11ymentor.wcag22.perfil.v1";
  let profile = readProfile();

  function readProfile() {
    try {
      const stored = JSON.parse(sessionStorage.getItem(profileKey));
      const alias = typeof stored?.alias === "string" ? stored.alias.trim() : "";
      if (!alias || alias.length > 60 || !["yes", "no", "private"].includes(stored.disability)) return null;
      const needs = stored.disability === "yes" && Array.isArray(stored.needs)
        ? Object.keys(needsSettings).filter(need => stored.needs.includes(need)) : [];
      return { alias, disability: stored.disability, needs };
    } catch {
      return null;
    }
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

  function describeSuggested(proposal) {
    const parts = [];
    if (proposal.scale !== "100") parts.push("Texto al " + proposal.scale + " %");
    for (const key of proposal.toggles) parts.push(preferences[key].label);
    return parts;
  }

  function applySuggestions(proposal) {
    if (proposal.scale !== "100") prefState.scale = proposal.scale;
    if (proposal.toggles.includes("contrast")) prefState.toggles.delete("dark");
    for (const key of proposal.toggles) prefState.toggles.add(key);
    saveSettings();
  }

  function updateProfileDisplay() {
    $("header-user-name").textContent = profile?.alias || "Sin registrar";
    const proposal = suggested(profile?.needs || []);
    const parts = describeSuggested(proposal);
    $("access-recommendation").textContent = parts.length
      ? "Tu perfil recomienda: " + parts.join(", ") + "."
      : "Puedes ajustar el tamaño, contraste, navegación y lectura en cualquier momento.";
    $("apply-profile").hidden = !parts.length;

    for (const [key, input] of preferenceInputs) {
      const label = input.nextElementSibling;
      const isSuggested = proposal.toggles.includes(key);
      label.textContent = preferences[key].label + (isSuggested ? " (sugerido)" : "");
      label.toggleAttribute("data-suggested", isSuggested);
    }
  }

  function saveProfile(next) {
    const previous = suggested(profile?.needs || []);
    profile = next;
    const proposal = suggested(profile.needs);
    if ((proposal.scale !== previous.scale || proposal.toggles.join() !== previous.toggles.join()) &&
        describeSuggested(proposal).length) applySuggestions(proposal);
    updateProfileDisplay();
    try {
      sessionStorage.setItem(profileKey, JSON.stringify(profile));
      return true;
    } catch {
      return false;
    }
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
      applySuggestions(suggested(profile.needs));
      $("access-storage").textContent = "Sugerencias del usuario aplicadas.";
    });

    document.addEventListener("pointermove", event => {
      if (!prefState.toggles.has("guide")) return;
      const guide = $("reading-guide");
      guide.style.top = Math.max(0, event.clientY - 18) + "px";
    });
  }

  document.body.insertAdjacentHTML("beforeend", `
    <div id="reading-guide" class="reading-guide" aria-hidden="true" hidden></div>
    <div class="floating-a11y">
      <button id="access-open" type="button" class="floating-trigger" aria-haspopup="dialog" aria-expanded="false" aria-controls="access-dialog">
        <span class="floating-icon" aria-hidden="true">♿</span>
        <span>Menú flotante</span>
        <span id="active-pref-count" class="floating-badge" aria-hidden="true">0</span>
      </button>
    </div>

    <dialog id="access-dialog" class="floating-dialog" aria-labelledby="access-title">
      <div class="dialog-header">
        <div>
          <p class="kicker">Opciones generales</p>
          <h2 id="access-title">Menú flotante de accesibilidad</h2>
        </div>
        <button id="close-access" type="button" class="secondary" autofocus>Cerrar</button>
      </div>

      <p id="access-recommendation" class="callout">Puedes ajustar el tamaño, contraste, navegación y lectura en cualquier momento.</p>

      <fieldset>
        <legend>Tamaño de texto (50 % a 200 %)</legend>
        <p class="hint">Permite reducir la vista compacta al 50 % o ampliar hasta el 200 % (WCAG 1.4.4).</p>
        <div class="scale-controls" role="radiogroup" aria-label="Escala de texto">
          <label class="scale-pill"><input type="radio" name="textScale" value="50"> <span>50 %</span></label>
          <label class="scale-pill"><input type="radio" name="textScale" value="100" checked> <span>100 %</span></label>
          <label class="scale-pill"><input type="radio" name="textScale" value="150"> <span>150 %</span></label>
          <label class="scale-pill"><input type="radio" name="textScale" value="200"> <span>200 %</span></label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Opciones generales de interfaz (Visual / Auditiva / Motriz / Cognitiva)</legend>
        <div id="preference-options" class="choices"></div>
      </fieldset>

      <p id="access-storage" class="hint" role="status"></p>

      <div class="actions">
        <button id="reset-preferences" type="button" class="secondary">Restablecer opciones</button>
        <button id="apply-profile" type="button" class="primary" hidden>Aplicar sugerencias del perfil</button>
      </div>
    </dialog>
  `);
  initAccessibility();
  updateProfileDisplay();

  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    profile = readProfile();
    prefState = readSettings();
    updateSettings();
    updateProfileDisplay();
  });

  return { currentProfile: () => profile, saveProfile, describeNeeds: needs => describeSuggested(suggested(needs)), openAccess };
})();
