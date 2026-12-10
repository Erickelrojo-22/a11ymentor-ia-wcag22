import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { downloadAsset, downloadPage, publicHttpsUrl, publicIPv4 } from "../network.mjs";
import { openBrowser, scanPage } from "../scan.mjs";
import { auditFinding, defaultOpenAIModel, htmlFindings, recommend, recommendFindings } from "../recommend.mjs";

test("admite dominios HTTPS públicos y conserva una lista opcional", () => {
  const hosts = new Set(["demo.example"]);
  assert.equal(publicHttpsUrl("https://demo.example/form", hosts).hostname, "demo.example");
  assert.equal(publicHttpsUrl("https://other.example./form").hostname, "other.example");
  assert.throws(() => publicHttpsUrl("https://other.example", hosts));
  for (const url of ["http://demo.example", "https://127.0.0.1", "https://[::1]", "https://demo.localhost",
    "https://nodo.internal", "https://demo.example:8080", "https://user@demo.example"]) {
    assert.throws(() => publicHttpsUrl(url));
  }
  assert.equal(publicIPv4("8.8.8.8"), true);
  for (const address of ["127.0.0.1", "169.254.169.254", "10.2.3.4", "::1", "100.64.0.1",
    "192.0.2.1", "192.0.0.8", "192.88.99.1", "168.63.129.16"]) {
    assert.equal(publicIPv4(address), false, address);
  }
});

test("detiene la descarga si el DNS incluye direcciones privadas", async () => {
  await assert.rejects(downloadAsset("https://demo.example", {
    resolve4: async () => ["8.8.8.8", "10.2.3.4"]
  }), /dirección pública permitida/);
});

test("valida cada redirección del documento, conserva el fragmento y detecta ciclos", async () => {
  const html = { contentType: "text/html", body: Buffer.from("<h1>Documento</h1>") };
  const requested = [];
  const transport = async url => {
    requested.push(url.href);
    return url.hostname === "demo.example" ? { redirect: "https://www.demo.example/final" } : html;
  };
  const page = await downloadPage("https://demo.example/#contenido", { transport });
  assert.equal(page.url.href, "https://www.demo.example/final#contenido");
  assert.deepEqual(requested, ["https://demo.example/", "https://www.demo.example/final"]);

  let attempted = 0;
  await assert.rejects(downloadPage("https://demo.example", { transport: async () => {
    attempted++;
    return { redirect: "https://local.internal/" };
  } }), /HTTPS de un dominio público/);
  assert.equal(attempted, 1);
  await assert.rejects(downloadPage("https://demo.example", {
    transport: async () => ({ redirect: "/" })
  }), /límite de redirecciones/);
});

test("la IA recibe evidencia estructurada y el informe técnico sigue disponible si el proveedor falla", async () => {
  const findings = [{ id: "p1-h1", status: "violation", rule: "button-name", criteria: ["4.1.2"], title: "Name buttons",
    element: "button", target: "#privado", fragment: "texto privado",
    location: { region: "form", heading: "Título privado" } }];
  const scans = [{ url: "https://sitioprivado.example", findings }];
  assert.equal((await recommend(scans, {})).status, "not-configured");
  const advice = { findingId: "p1-h1", problem: "El botón necesita un nombre según WCAG 4.1.2.",
    impact: "Impacto", correction: "Corrección", example: "", verification: "Prueba" };
  const response = await recommend(scans, {
    key: "test", send: async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(options.headers.authorization, "Bearer test");
      const request = JSON.parse(options.body);
      assert.equal(request.model, defaultOpenAIModel);
      assert.equal(request.text.format.type, "json_schema");
      assert.equal(request.text.format.strict, true);
      assert.equal(request.store, false);
      assert.ok(request.text.format.schema.properties.recommendations.items.required.includes("problem"));
      assert.equal(JSON.parse(request.input)[0].region, "form");
      assert.ok(!options.body.includes("privado"));
      const recommendations = [advice, { ...advice, findingId: "invented" }];
      return { ok: true, json: async () => ({ status: "completed", output: [
        { type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify({ recommendations }) }] }
      ] }) };
    }
  });
  assert.deepEqual(response, { status: "generated", model: defaultOpenAIModel, recommendations: [advice] });
  assert.equal((await recommend(scans, { key: "test", send: async () => ({ ok: true, json: async () => ({
    status: "incomplete"
  }) }) })).status, "unavailable");
});

test("un hallazgo pendiente admite una explicación individual sin enviar capturas ni fragmentos", async () => {
  const finding = { id: "p2-h18", status: "review", rule: "color-contrast", element: "span", criteria: ["1.4.3"],
    region: "form", contrast: { ratio: 2.1, minimum: 4.5 }, fragment: "texto de la página", image: "captura" };
  const advice = { findingId: finding.id, problem: "Revisa el contraste en el elemento.", impact: "Puede dificultar la lectura.",
    correction: "Si se confirma, ajusta el contraste.", example: "", verification: "Mide el contraste sobre el fondo real." };
  const result = await recommendFindings([auditFinding(finding)], { key: "test", send: async (_, options) => {
    const { instructions, input } = JSON.parse(options.body);
    assert.match(instructions, /Para status review explica qué queda por verificar/);
    assert.deepEqual(JSON.parse(input), [{ id: finding.id, rule: finding.rule, status: "review",
      criteria: ["1.4.3"], elements: ["span"], region: "form", contrast: finding.contrast }]);
    return { ok: true, json: async () => ({ status: "completed", output: [
      { type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify({ recommendations: [advice] }) }] }
    ] }) };
  } });
  assert.deepEqual(result.recommendations, [advice]);
  assert.deepEqual(auditFinding({ ...finding, contrast: { ratio: 0, minimum: 4.5 } }).contrast, { ratio: null, minimum: 4.5 });
  assert.throws(() => auditFinding({ ...finding, contrast: { ratio: "inválido" } }));
  assert.throws(() => auditFinding({ ...finding, rule: "regla con texto libre" }));
});

test("las recomendaciones de HTML solo reciben datos de reglas conocidas y tipos de elemento", () => {
  const row = { id: "WCAG-01", elements: ["input", "input", "textarea"], fragment: "texto privado" };
  const [finding] = htmlFindings({ findings: [row] });
  assert.equal(finding.id, "WCAG-01");
  assert.equal(finding.title, "Campo sin etiqueta accesible");
  assert.deepEqual(finding.elements, ["input", "textarea"]);
  assert.equal(finding.fragment, undefined);
  assert.throws(() => htmlFindings({ findings: [row, row] }));
  assert.throws(() => htmlFindings({ findings: [{ ...row, id: "WCAG-99" }] }));
  assert.throws(() => htmlFindings({ findings: [{ ...row, elements: ["<input value='privado'>"] }] }));
});

test("Chromium y axe detectan barreras renderizadas y confirman el resultado en el ejemplo corregido", async () => {
  const executablePath = process.env.AUDIT_BROWSER_EXECUTABLE;
  const browser = await openBrowser(executablePath ? { executablePath } : {});
  const fixtures = new URL("../../demos/", import.meta.url);
  const seen = new Set();
  const transport = async url => {
    seen.add(url.href);
    if (url.pathname === "/entrada") return { redirect: "/formulario-inicial.html" };
    if (url.pathname === "/sin-ancla") {
      return {
        status: 200, contentType: "text/html",
        body: Buffer.from(`<!doctype html><html><head><meta charset="utf-8"><title>Solicitud de información</title></head>
          <body><main><h1>Atención al usuario</h1><div style="height:1600px"></div>
          <details><summary>Contacto</summary><form><input type="tel"><input type="tel"></form></details>
          </main></body></html>`)
      };
    }
    const css = url.pathname.endsWith(".css");
    const file = await readFile(new URL(url.pathname.split("/").at(-1), fixtures));
    return {
      status: 200, contentType: css ? "text/css" : "text/html",
      body: css ? file : Buffer.from(file.toString()
        .replace("style-src 'self'", "style-src 'self' https://cdn.example")
        .replace('href="formularios.css"', 'href="https://cdn.example/formularios.css"'))
    };
  };
  try {
    const before = await scanPage(browser, "https://demo.example/entrada", "desktop", { transport });
    assert.equal(before.finalUrl, "https://demo.example/formulario-inicial.html");
    assert.ok(seen.has("https://cdn.example/formularios.css"));
    const after = await scanPage(browser, "https://demo.example/formulario-corregido.html", "desktop", { transport, state: "details" });
    const error = await scanPage(browser, "https://demo.example/formulario-con-error.html", "mobile", { transport });
    const failed = new Set(before.findings.filter(item => item.status === "violation").map(item => item.rule));
    assert.ok(failed.has("color-contrast"));
    assert.ok(failed.has("button-name"));
    assert.ok(failed.has("label"));
    assert.equal(before.findings.find(item => item.rule === "color-contrast").contrast.minimum, 4.5);
    const unlabeled = before.findings.find(item => item.rule === "label");
    assert.ok(unlabeled.target);
    assert.match(unlabeled.fragment, /<input\b/);
    assert.equal(unlabeled.location.region, "form");
    assert.equal(unlabeled.location.selector, "#correo");
    assert.deepEqual(unlabeled.location.anchor, { id: "correo", exact: true });
    assert.ok(before.previews[unlabeled.location.preview.index]);
    assert.equal(after.expanded, 1);
    assert.equal(after.counts.violations, 0);
    assert.equal(error.counts.violations, 0);

    const mobile = await scanPage(browser, "https://demo.example/sin-ancla", "mobile", { transport, state: "details" });
    assert.equal(mobile.title, "Solicitud de información");
    assert.equal(mobile.expanded, 1);
    const fields = mobile.findings.filter(item => item.rule === "label");
    assert.deepEqual(fields.map(item => item.location.ordinal), [1, 2]);
    assert.deepEqual(fields[1].location.containers.map(item => item.region), ["main", "details", "form"]);
    assert.equal(fields[1].location.containers[1].heading, "Contacto");
    assert.equal(fields[1].location.anchor, undefined);
    const box = fields[1].location.preview;
    assert.equal(box.index, fields[0].location.preview.index);
    assert.ok(box.top > fields[0].location.preview.top || box.left > fields[0].location.preview.left);
    assert.ok(box.width > 0 && box.left + box.width <= 1);
    assert.equal(mobile.previews[box.index].width, 390);
    assert.equal(Buffer.from(mobile.previews[box.index].image, "base64").readUInt16BE(0), 0xffd8);
    const language = mobile.findings.find(item => item.rule === "html-has-lang");
    assert.equal(language.location.scope, "page");
    assert.equal(language.location.preview, undefined);
    const local = await browser.newPage();
    try {
      await local.addScriptTag({ path: fileURLToPath(new URL("../../analysis.js", import.meta.url)) });
      const snippet = "<input id='contacto' data-note='a > b' type='text'>";
      const source = [
        "", '<script>const ignored = "<input>";</script>',
        '<!-- <input id="ignorado"> -->', '<main><form id="solicitud"><legend>Contacto</legend>',
        "  " + snippet, "</form></main>"
      ].join("\n");
      const finding = await local.evaluate(html => evaluateWCAG22(inspectSource(html))
        .allFindings.find(item => item.id === "WCAG-01"), source);
      assert.equal(finding.locations.length, 1);
      const location = finding.locations[0];
      assert.equal(location.selector, "#contacto");
      assert.equal(location.section, "Formulario 1 · Contacto");
      assert.equal(location.snippet, snippet);
      assert.equal(location.position.line, 5);
      assert.equal(location.position.column, 3);
      assert.equal(source.slice(location.position.start, location.position.end), snippet);
    } finally {
      await local.close();
    }
  } finally {
    await browser.close();
  }
});
