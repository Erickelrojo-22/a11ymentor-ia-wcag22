import { createServer } from "node:http";
import { publicHttpsUrl } from "./network.mjs";
import { openBrowser, scanPage } from "./scan.mjs";
import { auditFinding, htmlFindings, recommend, recommendFindings } from "./recommend.mjs";

const demoHost = "a11ymentor-ia-wcag22.onrender.com";
const configuredHosts = (process.env.AUDIT_ALLOWED_HOSTS || "").split(",")
  .map(host => host.trim().toLowerCase()).filter(Boolean);
const hosts = configuredHosts.length ? new Set([demoHost, ...configuredHosts]) : undefined;
const origins = new Set(["https://" + demoHost, ...(process.env.AUDIT_FRONTEND_ORIGINS || "").split(",")]
  .map(origin => origin.trim()).filter(Boolean));
const localBrowserPath = process.env.AUDIT_BROWSER_EXECUTABLE;
const windowMs = 60000;
const limits = new Map();
let attempts = 0;
let active = 0;
let browserPromise;
const aiOptions = { key: process.env.OPENAI_API_KEY?.trim(), model: process.env.OPENAI_MODEL?.trim() || undefined };

function browserInstance() {
  if (!browserPromise) {
    browserPromise = openBrowser(localBrowserPath ? { executablePath: localBrowserPath } : {})
      .then(browser => {
        browser.once("disconnected", () => { browserPromise = undefined; });
        return browser;
      })
      .catch(error => {
        browserPromise = undefined;
        throw error;
      });
  }
  return browserPromise;
}

const resets = setInterval(() => {
  limits.clear();
  attempts = 0;
}, windowMs);
resets.unref();

function send(response, status, data) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers["content-type"] || "")) {
    throw new Error("Envía la solicitud como JSON.");
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 7000) {
      request.resume();
      throw new Error("La solicitud es demasiado larga.");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    throw new Error("La solicitud no tiene un JSON válido.");
  }
}

function auditInput(value) {
  if (!value || !Array.isArray(value.urls) || value.urls.length < 1 || value.urls.length > 3 ||
      !["desktop", "mobile"].includes(value.profile) ||
      value.urls.some(url => typeof url !== "string" || url.length > 700)) {
    throw new Error("Indica de una a tres URLs válidas y un perfil de pantalla.");
  }
  const urls = [...new Set(value.urls.map(input => publicHttpsUrl(input.trim(), hosts).href))];
  if (new Set(urls.map(url => new URL(url).origin)).size > 1) {
    throw new Error("Usa páginas del mismo dominio en la misma evaluación.");
  }
  const state = value.state ?? "loaded";
  if (!["loaded", "details"].includes(state)) throw new Error("Selecciona un estado de página válido.");
  return { urls, profile: value.profile, state };
}

const server = createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && origins.has(origin)) {
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("vary", "Origin");
  }
  if (request.method === "GET" && request.url === "/health") {
    send(response, 200, { status: "ok" });
    return;
  }
  const isHtmlAdvice = request.url === "/api/recommendations/html";
  const isUrlAdvice = request.url === "/api/recommendations/url";
  if (request.url !== "/api/audits" && !isHtmlAdvice && !isUrlAdvice) {
    send(response, 404, { error: "Ruta no encontrada." });
    return;
  }
  if (origin && !origins.has(origin)) {
    send(response, 403, { error: "Origen no autorizado." });
    return;
  }
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "Content-Type", "access-control-max-age": "600" });
    response.end();
    return;
  }
  if (request.method !== "POST") {
    send(response, 405, { error: "Usa POST para crear una evaluación." });
    return;
  }

  let input;
  try {
    const json = await readJson(request);
    if (isHtmlAdvice) input = htmlFindings(json);
    else if (isUrlAdvice) input = auditFinding(json);
    else input = auditInput(json);
  } catch (error) {
    send(response, 400, { error: error.message });
    return;
  }

  const forwarded = request.headers["x-forwarded-for"];
  const client = typeof forwarded === "string" ? forwarded.split(",").at(-1).trim() : request.socket.remoteAddress;
  const count = limits.get(client) || 0;
  if (count >= 5 || attempts >= 24 || active >= 2) {
    response.setHeader("retry-after", "60");
    send(response, 429, { error: "El servicio alcanzó su límite temporal. Inténtalo de nuevo en un minuto." });
    return;
  }

  limits.set(client, count + 1);
  attempts++;
  active++;
  try {
    if (isHtmlAdvice) {
      send(response, 200, await recommend([{ findings: input }], aiOptions));
      return;
    }
    if (isUrlAdvice) {
      send(response, 200, await recommendFindings([input], aiOptions));
      return;
    }
    const browser = await browserInstance();
    const scans = [];
    for (const url of input.urls) {
      if (response.destroyed) return;
      try {
        const scan = await scanPage(browser, url, input.profile, { hosts, state: input.state });
        scan.findings.forEach((finding, index) => { finding.id = "p" + (scans.length + 1) + "-h" + (index + 1); });
        scans.push(scan);
      } catch (error) {
        console.warn("Falló el análisis de una página:", error.name);
        scans.push({ url, profile: input.profile, error: "No se pudo cargar la página para evaluarla. Comprueba que la URL sea pública, que abra sin iniciar sesión y que el sitio permita la carga automatizada." });
      }
    }
    if (response.destroyed) return;
    const successful = scans.filter(scan => !scan.error);
    const ai = successful.length
      ? await recommend(successful, aiOptions)
      : { status: "no-findings", recommendations: [] };
    send(response, 200, { scans, ai });
  } catch (error) {
    console.error("No se inició el navegador de auditoría:", error.message);
    send(response, 503, { error: "El navegador de auditoría no está disponible. Inténtalo más tarde." });
  } finally {
    active--;
  }
});

server.requestTimeout = 15000;
server.headersTimeout = 12000;
server.listen(Number(process.env.PORT ?? 3030), "0.0.0.0");
