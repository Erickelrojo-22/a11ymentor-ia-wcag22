import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { publicHttpsUrl, downloadAsset, downloadPage } from "./network.mjs";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const publicAssets = new Set(["stylesheet", "script", "image", "font"]);
const firstPartyAssets = new Set(["document", "xhr", "fetch"]);
const reviewedManually = [
  "Navegación completa con teclado, orden y visibilidad del foco.",
  "Etiquetas, mensajes y orden de lectura con lector de pantalla.",
  "Calidad de subtítulos, alternativas y audiodescripción.",
  "Ampliación, redistribución del contenido y recorrido en otros estados."
];

const groupsByGuideline = {
  "11": ["visual"], "12": ["auditiva", "visual"], "13": ["visual", "auditiva", "cognitiva"],
  "14": ["visual", "auditiva"], "21": ["motriz"], "22": ["motriz", "cognitiva"],
  "23": ["vestibular"], "24": ["visual", "motriz", "cognitiva"],
  "25": ["motriz", "habla"], "31": ["visual", "cognitiva"], "32": ["cognitiva"],
  "33": ["visual", "cognitiva", "motriz"], "41": ["visual", "motriz", "habla"]
};

function safeHelpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "dequeuniversity.com" ? url.href : "";
  } catch {
    return "";
  }
}

export function ruleFindings(rules, status) {
  return rules.flatMap(rule => {
    const tags = rule.tags.filter(tag => /^wcag\d{3,4}$/.test(tag) && !wcagTags.includes(tag));
    const criteria = tags.map(tag => tag.slice(4).replace(/^(\d)(\d)(\d+)$/, "$1.$2.$3"));
    const groups = [...new Set(tags.flatMap(tag => groupsByGuideline[tag.slice(4, 6)] || []))];
    return rule.nodes.map(node => {
      const target = Array.isArray(node.target) ? node.target.flat(Infinity).filter(segment => typeof segment === "string").join(" → ").slice(0, 260) : "";
      const element = /^<([a-z][a-z0-9-]{0,30})\b/i.exec(node.html || "")?.[1]?.toLowerCase() || "elemento";
      const matchingCheck = [...(node.any || []), ...(node.all || []), ...(node.none || [])]
        .find(check => Number.isFinite(check.data?.contrastRatio));
      const details = matchingCheck?.data?.contrastRatio;
      const minimum = /^([0-9]+(?:\.[0-9]+)?)(?::1)?$/.exec(String(matchingCheck?.data?.expectedContrastRatio))?.[1];
      return {
        rule: rule.id, status, title: rule.help, help: safeHelpUrl(rule.helpUrl),
        impact: node.impact || rule.impact || null, criteria, groups, target, element,
        fragment: (node.html || "").slice(0, 360),
        contrast: Number.isFinite(details) ? { ratio: details, minimum: Number.isFinite(Number(minimum)) ? Number(minimum) : null } : null
      };
    });
  });
}

async function locateFindings(page, findings, deadline) {
  const selectors = [...new Set(findings.map(finding => finding.target).filter(Boolean))];
  const { title, locations, size } = await page.evaluate(targets => {
    const regions = "form, main, nav, aside, header, footer, section, article, dialog, details, fieldset, " +
      "[role=form], [role=main], [role=navigation], [role=dialog], [role=region]";
    const compact = text => (text || "").replace(/\s+/g, " ").trim().slice(0, 90);
    const named = node => compact((node.getAttribute("aria-labelledby") || "").split(/\s+/)
      .filter(Boolean).map(id => document.getElementById(id)?.textContent || "").join(" ")) ||
      compact(node.getAttribute("aria-label"));
    const regionOrder = new Map();
    const regionCounts = new Map();
    for (const node of document.querySelectorAll(regions)) {
      const region = node.getAttribute("role") || node.localName;
      const position = (regionCounts.get(region) || 0) + 1;
      regionCounts.set(region, position);
      regionOrder.set(node, { region, position });
    }
    const describeRegion = node => {
      const description = regionOrder.get(node);
      description.heading ??= named(node) || compact([...node.querySelectorAll("legend, summary, h1, h2, h3, h4, h5, h6")]
        .find(child => child.closest(regions) === node)?.textContent);
      return description;
    };
    const locations = targets.map(selector => {
      try {
        const matches = document.querySelectorAll(selector);
        if (matches.length !== 1) return null;
        const element = matches[0];
        const scope = element.matches("html, body") ? "page" : element.closest("head") ? "document" : "element";
        const path = [];
        const containers = [];
        let anchor;
        let pathComplete = false;
        for (let node = element; node; node = node.parentElement) {
          if (containers.length < 3 && regionOrder.has(node)) containers.unshift(describeRegion(node));
          if (pathComplete && (anchor || scope !== "element") && containers.length === 3) break;
          const idSelector = node.id ? "#" + CSS.escape(node.id) : "";
          const uniqueId = idSelector && document.querySelectorAll(idSelector).length === 1;
          if (!anchor && uniqueId && scope === "element" && node.id.length <= 120 &&
              node.id.toWellFormed() === node.id && !node.id.includes(":~:") &&
              node.checkVisibility({ visibilityProperty: true })) {
            anchor = { id: node.id, exact: node === element };
          }
          if (pathComplete) continue;
          if (uniqueId) {
            path.unshift(idSelector);
            pathComplete = true;
          } else {
            const siblings = node.parentElement?.children;
            const index = siblings ? [...siblings].indexOf(node) + 1 : 0;
            path.unshift(CSS.escape(node.localName) + (index ? `:nth-child(${index})` : ""));
          }
        }
        const verifiedPath = path.join(" > ");
        const visibleText = scope === "element" && element.childElementCount <= 4 && !regionOrder.has(element) &&
          !element.isContentEditable && !element.matches("input, select, textarea") ? compact(element.innerText) : "";
        const label = named(element) || compact(element.labels?.[0]?.textContent) ||
          compact(element.getAttribute("alt")) || compact(element.getAttribute("title")) || visibleText;
        const type = element.localName === "input" ? element.type : null;
        const container = element.parentElement?.closest(regions) || document.body;
        const similar = [...(container?.getElementsByTagName(element.localName) || [])]
          .filter(peer => !type || peer.type === type);
        const ordinal = similar.length > 1 ? similar.indexOf(element) + 1 : null;
        const rect = element.getBoundingClientRect();
        const visible = scope === "element" && rect.width > 0 && rect.height > 0 &&
          element.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
        return {
          bounds: visible ? { left: rect.left + scrollX, top: rect.top + scrollY, width: rect.width, height: rect.height } : null,
          location: {
            ...containers.at(-1), containers, scope, label, type, ordinal, visible, anchor,
            selector: verifiedPath.length <= 450 && document.querySelector(verifiedPath) === element ? verifiedPath : selector
          }
        };
      } catch {
        return null;
      }
    });
    const size = {
      width: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth, innerWidth),
      height: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, innerHeight)
    };
    return { title: compact(document.title), locations, size };
  }, selectors).catch(() => ({ title: "", locations: [], size: null }));
  const previews = size ? await capturePreviews(page, locations, size, deadline) : [];
  const bySelector = new Map(selectors.map((selector, index) => [selector, locations[index]]));
  for (const finding of findings) {
    const location = bySelector.get(finding.target)?.location;
    if (location) finding.location = location;
  }
  return { title, previews };
}

async function capturePreviews(page, locations, size, deadline) {
  const captures = [];
  const stopAt = Math.min(deadline - 150, Date.now() + 3500);
  let remainingBytes = 192 * 1024;
  for (const item of locations) {
    if (!item?.bounds) continue;
    const { left, top, width, height } = item.bounds;
    const x = Math.max(0, left);
    const y = Math.max(0, top);
    const right = Math.min(left + width, size.width);
    const bottom = Math.min(top + height, size.height);
    if (right <= x || bottom <= y || x > 50000 || y > 50000) continue;

    let index = captures.findIndex(({ clip }) => x >= clip.x && y >= clip.y &&
      right <= clip.x + clip.width && bottom <= clip.y + clip.height);
    if (index === -1) {
      const timeout = Math.min(1200, stopAt - Date.now());
      if (captures.length >= 12 || remainingBytes <= 0 || timeout <= 0) continue;
      const clipWidth = Math.min(size.width, 760);
      const clipHeight = Math.min(size.height, 400);
      const clip = {
        x: Math.floor(Math.max(0, Math.min(x - Math.max(12, (clipWidth - (right - x)) / 2), size.width - clipWidth))),
        y: Math.floor(Math.max(0, Math.min(y - Math.max(12, (clipHeight - (bottom - y)) / 2), size.height - clipHeight))),
        width: clipWidth, height: clipHeight
      };
      const image = await page.screenshot({ type: "jpeg", quality: 66, scale: "css", fullPage: true, clip, timeout })
        .catch(() => null);
      if (!image || image.length > remainingBytes) continue;
      remainingBytes -= image.length;
      index = captures.push({ clip, image: image.toString("base64") }) - 1;
    }
    const { clip } = captures[index];
    const intersectRight = Math.min(right, clip.x + clip.width);
    const intersectBottom = Math.min(bottom, clip.y + clip.height);
    if (intersectRight <= x || intersectBottom <= y) continue;
    item.location.preview = {
      index, left: (x - clip.x) / clip.width, top: (y - clip.y) / clip.height,
      width: (intersectRight - x) / clip.width, height: (intersectBottom - y) / clip.height,
      partial: left < 0 || top < 0 || intersectRight < left + width || intersectBottom < top + height
    };
  }
  return captures.map(({ clip, image }) => ({ width: clip.width, height: clip.height, image }));
}

export async function openBrowser(options = {}) {
  return chromium.launch({
    ...options,
    chromiumSandbox: true,
    args: [
      "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=<-loopback>",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"
    ]
  });
}

export async function scanPage(browser, rawUrl, profile, { hosts, transport = downloadAsset, state = "loaded" } = {}) {
  const original = publicHttpsUrl(rawUrl, hosts);
  const deadline = Date.now() + 22000;
  const signal = AbortSignal.timeout(22000);
  const { url, asset: document } = await downloadPage(original, { transport, hosts, signal });
  const documentUrl = new URL(url);
  documentUrl.hash = "";
  const context = await browser.newContext({
    viewport: profile === "mobile" ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    serviceWorkers: "block",
    acceptDownloads: false
  });
  const expiry = setTimeout(() => { void context.close().catch(() => {}); }, Math.max(1, deadline - Date.now()));
  const visitedHosts = new Set([url.hostname]);
  let remainingBytes = 8 * 1024 * 1024 - document.body.length;
  let budget = 45;
  let suppliedDocument = false;
  let omitted = 0;
  try {
    await context.routeWebSocket("**/*", route => route.close());
    const page = await context.newPage();
    await context.route("**/*", async route => {
      try {
        const request = route.request();
        const address = publicHttpsUrl(request.url(), hosts);
        address.hash = "";
        const resourceType = request.resourceType();
        if (request.method() !== "GET") throw new Error("Método fuera del alcance");
        const navigatesMainFrame = request.isNavigationRequest() && request.frame() === page.mainFrame();
        if (navigatesMainFrame) {
          if (suppliedDocument || address.href !== documentUrl.href) throw new Error("Navegación fuera del alcance");
          suppliedDocument = true;
          await route.fulfill(document);
          return;
        }
        const sameOrigin = address.origin === url.origin;
        if ((!publicAssets.has(resourceType) && !(sameOrigin && firstPartyAssets.has(resourceType))) ||
            budget-- <= 0 || remainingBytes <= 0 || (!visitedHosts.has(address.hostname) && visitedHosts.size >= 8)) {
          throw new Error("Recurso fuera del alcance");
        }
        signal.throwIfAborted();
        visitedHosts.add(address.hostname);
        const asset = await transport(address, { signal });
        if (asset.redirect || asset.body.length > remainingBytes) throw new Error("Recurso fuera del alcance");
        remainingBytes -= asset.body.length;
        await route.fulfill(asset);
      } catch {
        omitted++;
        await route.abort().catch(() => {});
      }
    });
    const response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 11000 });
    if (!response?.ok() || !suppliedDocument) throw new Error("La URL no devolvió un documento HTML.");
    const loaded = await page.waitForLoadState("load", { timeout: 2500 }).then(() => true, () => false);
    const expanded = state === "details" ? await page.locator("details:not([open])").evaluateAll(sections => {
      const sample = sections.slice(0, 10);
      for (const section of sample) section.open = true;
      return sample.length;
    }) : 0;
    const result = await new AxeBuilder({ page }).withTags(wcagTags).setLegacyMode(true).analyze();
    const complete = [
      ...ruleFindings(result.violations, "violation"), ...ruleFindings(result.incomplete, "review")
    ];
    const findings = complete.slice(0, 160);
    const { title, previews } = await locateFindings(page, findings, deadline);
    return {
      url: original.href, finalUrl: url.href, title, profile, state, expanded, checkedAt: result.timestamp, engine: result.testEngine,
      viewport: page.viewportSize(), findings,
      previews,
      counts: { violations: result.violations.length, passed: result.passes.length, review: result.incomplete.length, inapplicable: result.inapplicable.length },
      manual: reviewedManually, omitted, incompleteLoad: !loaded, truncated: complete.length > findings.length
    };
  } finally {
    clearTimeout(expiry);
    await context.close().catch(() => {});
  }
}
