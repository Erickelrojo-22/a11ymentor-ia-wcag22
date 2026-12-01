import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

const resolver = new Resolver({ timeout: 1200, tries: 2 });
const maxAssetBytes = 2 * 1024 * 1024;
const allowedTypes = /^(text\/(?:html|css|plain|javascript)|application\/(?:javascript|json|x-javascript)|image\/(?:png|jpeg|gif|webp|svg\+xml|avif)|font\/(?:woff2?|ttf|otf)|application\/font-woff)(?:;|$)/i;

const redirects = new Set([301, 302, 303, 307, 308]);
const localNames = /(?:^|\.)(?:local|localhost|localdomain|internal|lan|home\.arpa)$/;
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const extraRestrictedRanges = [ipaddr.parseCIDR("192.0.0.0/24"), ipaddr.parseCIDR("192.88.99.0/24")];

export function publicHttpsUrl(input, hosts) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Escribe una URL HTTPS válida.");
  }
  const hostname = url.hostname.replace(/\.$/, "");
  const labels = hostname.split(".");
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.href.length > 2048 ||
      hostname.length > 253 || labels.length < 2 || labels.some(part => !label.test(part)) ||
      isIP(hostname) || localNames.test(hostname)) {
    throw new Error("Usa una URL HTTPS de un dominio público, sin credenciales ni puertos personalizados.");
  }
  if (hosts && !hosts.has(hostname)) throw new Error("Este despliegue restringe la auditoría a una lista de dominios.");
  url.hostname = hostname;
  return url;
}

export function publicIPv4(address) {
  if (!ipaddr.IPv4.isValid(address)) return false;
  const ip = ipaddr.IPv4.parse(address);
  return ip.range() === "unicast" && !extraRestrictedRanges.some(range => ip.match(range)) && address !== "168.63.129.16";
}

export async function downloadAsset(input, { signal, resolve4 = hostname => resolver.resolve4(hostname) } = {}) {
  const url = publicHttpsUrl(input);
  signal?.throwIfAborted();
  const addresses = await resolve4(url.hostname);
  if (!addresses.length || addresses.some(address => !publicIPv4(address))) {
    throw new Error("El dominio no tiene una dirección pública permitida.");
  }
  const [address] = addresses;
  const timeout = AbortSignal.timeout(4500);
  return new Promise((resolve, reject) => {
    const outbound = request(url, {
      method: "GET",
      agent: false,
      family: 4,
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, [{ address, family: 4 }]);
        else callback(null, address, 4);
      },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { "accept-encoding": "identity", "user-agent": "A11yMentor/1.0 (Accessibility evaluation)" }
    }, response => {
      const status = response.statusCode;
      const type = response.headers["content-type"] || "";
      if (redirects.has(status) && typeof response.headers.location === "string") {
        resolve({ redirect: response.headers.location });
        response.destroy();
        return;
      }
      if (!status || status < 200 || status > 299 || !allowedTypes.test(type) ||
          Number(response.headers["content-length"]) > maxAssetBytes ||
          !["identity", undefined].includes(response.headers["content-encoding"])) {
        response.destroy();
        reject(new Error("El recurso no está disponible en el alcance de esta evaluación."));
        return;
      }
      const chunks = [];
      let length = 0;
      const cors = response.headers["access-control-allow-origin"];
      const headers = typeof cors === "string" ? { "access-control-allow-origin": cors } : {};
      response.on("data", chunk => {
        length += chunk.length;
        if (length > maxAssetBytes) {
          response.destroy(new Error("El recurso excede el tamaño permitido."));
          return;
        }
        chunks.push(chunk);
      });
      response.once("error", reject);
      response.once("end", () => resolve({ status, contentType: type, headers, body: Buffer.concat(chunks) }));
    });
    outbound.once("error", reject);
    outbound.end();
  });
}

export async function downloadPage(input, { transport = downloadAsset, hosts, signal } = {}) {
  let url = publicHttpsUrl(input, hosts);
  const visited = new Set();
  for (let hop = 0; hop <= 4; hop++) {
    signal?.throwIfAborted();
    const requestUrl = new URL(url);
    requestUrl.hash = "";
    if (visited.has(requestUrl.href)) break;
    visited.add(requestUrl.href);

    const asset = await transport(requestUrl, { signal });
    if (!asset.redirect) {
      if (!/^text\/html\b/i.test(asset.contentType)) throw new Error("La URL no devolvió un documento HTML.");
      return { url, asset };
    }
    if (hop === 4) break;
    const redirected = publicHttpsUrl(new URL(asset.redirect, url), hosts);
    if (!asset.redirect.includes("#")) redirected.hash = url.hash;
    url = redirected;
  }
  throw new Error("La página excedió el límite de redirecciones.");
}
