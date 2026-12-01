import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { approvedUrl, publicIPv4 } from "../network.mjs";
import { openBrowser, scanPage } from "../scan.mjs";
import { recommend } from "../recommend.mjs";

test("limita el origen a dominios aprobados y direcciones IPv4 públicas", () => {
  const hosts = new Set(["demo.example"]);
  assert.equal(approvedUrl("https://demo.example/form", hosts).hostname, "demo.example");
  for (const url of ["http://demo.example", "https://other.example", "https://demo.example:8080", "https://user@demo.example"]) {
    assert.throws(() => approvedUrl(url, hosts));
  }
  assert.equal(publicIPv4("8.8.8.8"), true);
  for (const address of ["127.0.0.1", "169.254.169.254", "10.2.3.4", "::1", "100.64.0.1", "192.0.2.1"]) {
    assert.equal(publicIPv4(address), false, address);
  }
});

test("la IA recibe evidencia estructurada y el informe técnico sigue disponible si el proveedor falla", async () => {
  const findings = [{ id: "p1-h1", status: "violation", rule: "button-name", criteria: ["4.1.2"], title: "Name buttons",
    element: "button", target: "#privado", html: "texto privado" }];
  const scans = [{ url: "https://sitioprivado.example", findings }];
  assert.equal((await recommend(scans, {})).status, "not-configured");
  const advice = { findingId: "p1-h1", impact: "Impacto", correction: "Corrección", example: "", verification: "Prueba" };
  const response = await recommend(scans, {
    key: "test", send: async (url, options) => {
      assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/interactions");
      assert.equal(options.headers["x-goog-api-key"], "test");
      const request = JSON.parse(options.body);
      assert.equal(request.model, "gemini-3.8-flash");
      assert.equal(request.response_format.mime_type, "application/json");
      assert.equal(request.store, false);
      for (const secret of ["privado", "texto privado"]) assert.ok(!options.body.includes(secret));
      const recommendations = [advice, { ...advice, findingId: "invented" }];
      return { ok: true, json: async () => ({ steps: [
        { type: "model_output", status: "done", content: [{ type: "text", text: JSON.stringify({ recommendations }) }] }
      ] }) };
    }
  });
  assert.deepEqual(response, { status: "generated", model: "gemini-3.8-flash", recommendations: [advice] });
  assert.equal((await recommend(scans, { key: "test", send: async () => ({ ok: true, json: async () => ({
    steps: [{ type: "model_output", status: "incomplete" }]
  }) }) })).status, "unavailable");
});

test("Chromium y axe detectan barreras renderizadas y confirman el resultado en el ejemplo corregido", async () => {
  const executablePath = process.env.AUDIT_BROWSER_EXECUTABLE;
  const browser = await openBrowser(executablePath ? { executablePath } : {});
  const hosts = new Set(["demo.example"]);
  const fixtures = new URL("../../demos/", import.meta.url);
  const transport = async url => ({
    status: 200,
    contentType: url.pathname.endsWith(".css") ? "text/css" : "text/html",
    body: await readFile(new URL(url.pathname.split("/").at(-1), fixtures))
  });
  try {
    const before = await scanPage(browser, "https://demo.example/formulario-inicial.html", "desktop", hosts, { transport });
    const after = await scanPage(browser, "https://demo.example/formulario-corregido.html", "desktop", hosts, { transport, state: "details" });
    const error = await scanPage(browser, "https://demo.example/formulario-con-error.html", "mobile", hosts, { transport });
    const failed = new Set(before.findings.filter(item => item.status === "violation").map(item => item.rule));
    assert.ok(failed.has("color-contrast"));
    assert.ok(failed.has("button-name"));
    assert.ok(failed.has("label"));
    assert.equal(before.findings.find(item => item.rule === "color-contrast").contrast.minimum, 4.5);
    assert.equal(after.expanded, 1);
    assert.equal(after.counts.violations, 0);
    assert.equal(error.counts.violations, 0);
  } finally {
    await browser.close();
  }
});
