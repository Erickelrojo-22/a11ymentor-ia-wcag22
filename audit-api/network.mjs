import { lookup } from "node:dns/promises";
import { request } from "node:https";
import ipaddr from "ipaddr.js";

const maxAssetBytes = 768 * 1024;
const allowedTypes = /^(text\/(?:html|css|plain|javascript)|application\/(?:javascript|json|x-javascript)|image\/(?:png|jpeg|gif|webp|svg\+xml|avif)|font\/(?:woff2?|ttf|otf)|application\/font-woff)(?:;|$)/i;

export function approvedUrl(input, hosts) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Escribe una URL HTTPS válida.");
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password || !hosts.has(url.hostname)) {
    throw new Error("Usa una URL HTTPS de un dominio aprobado para el piloto.");
  }
  return url;
}

export function publicIPv4(address) {
  if (!ipaddr.IPv4.isValid(address)) return false;
  return ipaddr.parse(address).range() === "unicast";
}

export async function downloadAsset(url, timeout = 4500) {
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(({ address }) => !publicIPv4(address))) {
    throw new Error("El dominio no tiene una dirección pública permitida.");
  }
  const [{ address }] = addresses;
  return new Promise((resolve, reject) => {
    const outbound = request(url, {
      method: "GET",
      agent: false,
      family: 4,
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, [{ address, family: 4 }]);
        else callback(null, address, 4);
      },
      signal: AbortSignal.timeout(timeout),
      headers: { "accept-encoding": "identity", "user-agent": "A11yMentor/1.0 (Accessibility evaluation)" }
    }, response => {
      const status = response.statusCode;
      const type = response.headers["content-type"] || "";
      if (!status || status < 200 || status > 299 || !allowedTypes.test(type) ||
          Number(response.headers["content-length"]) > maxAssetBytes ||
          !["identity", undefined].includes(response.headers["content-encoding"])) {
        response.destroy();
        reject(new Error("El recurso no está disponible en el alcance de esta evaluación."));
        return;
      }
      const chunks = [];
      let length = 0;
      response.on("data", chunk => {
        length += chunk.length;
        if (length > maxAssetBytes) {
          response.destroy(new Error("El recurso excede el tamaño permitido."));
          return;
        }
        chunks.push(chunk);
      });
      response.once("error", reject);
      response.once("end", () => resolve({ status, contentType: type, body: Buffer.concat(chunks) }));
    });
    outbound.once("error", reject);
    outbound.end();
  });
}
