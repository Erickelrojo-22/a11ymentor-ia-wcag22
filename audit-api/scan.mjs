import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { approvedUrl, downloadAsset } from "./network.mjs";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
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
        contrast: Number.isFinite(details) ? { ratio: details, minimum: Number.isFinite(Number(minimum)) ? Number(minimum) : null } : null
      };
    });
  });
}

export async function openBrowser(options = {}) {
  return chromium.launch({
    ...options,
    chromiumSandbox: true,
    args: ["--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=<-loopback>"]
  });
}

export async function scanPage(browser, rawUrl, profile, hosts, { transport = downloadAsset, state = "loaded" } = {}) {
  const url = approvedUrl(rawUrl, hosts);
  const context = await browser.newContext({
    viewport: profile === "mobile" ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    serviceWorkers: "block",
    acceptDownloads: false
  });
  const deadline = Date.now() + 18000;
  let budget = 45;
  let documentReceived = false;
  let omitted = 0;
  try {
    await context.routeWebSocket("**/*", route => route.close());
    await context.route("**/*", async route => {
      try {
        const request = route.request();
        const address = approvedUrl(request.url(), hosts);
        const resourceType = request.resourceType();
        if (address.origin !== url.origin || request.method() !== "GET" ||
            !["document", "stylesheet", "script", "image", "font", "xhr", "fetch"].includes(resourceType) ||
            budget-- <= 0 || Date.now() > deadline) {
          omitted++;
          await route.abort();
          return;
        }
        const asset = await transport(address);
        if (request.isNavigationRequest() && resourceType === "document" && address.href.split("#")[0] === url.href.split("#")[0]) {
          documentReceived = /^text\/html\b/i.test(asset.contentType);
        }
        await route.fulfill(asset);
      } catch {
        omitted++;
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    const response = await page.goto(url.href, { waitUntil: "load", timeout: 11000 });
    if (!response?.ok() || !documentReceived) throw new Error("La URL no devolvió un documento HTML.");
    const expiry = setTimeout(() => { void context.close().catch(() => {}); }, Math.max(1, deadline - Date.now()));
    try {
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
      return {
        url: url.href, profile, state, expanded, checkedAt: result.timestamp, engine: result.testEngine,
        viewport: page.viewportSize(), findings,
        counts: { violations: result.violations.length, passed: result.passes.length, review: result.incomplete.length, inapplicable: result.inapplicable.length },
        manual: reviewedManually, omitted, truncated: complete.length > findings.length
      };
    } finally {
      clearTimeout(expiry);
    }
  } finally {
    await context.close().catch(() => {});
  }
}
