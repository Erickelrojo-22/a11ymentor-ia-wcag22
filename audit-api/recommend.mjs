const resultSchema = {
  type: "object",
  properties: {
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          findingId: { type: "string" },
          impact: { type: "string" },
          correction: { type: "string" },
          example: { type: "string" },
          verification: { type: "string" }
        },
        required: ["findingId", "impact", "correction", "example", "verification"],
        additionalProperties: false
      }
    }
  },
  required: ["recommendations"],
  additionalProperties: false
};

const recommendationFields = ["impact", "correction", "example", "verification"];
const impactPriority = { critical: 0, serious: 1, moderate: 2, minor: 3 };

export async function recommend(scans, { key, model, send = fetch }) {
  const selected = scans.flatMap(scan => scan.findings)
    .filter(finding => finding.status === "violation")
    .sort((left, right) => (impactPriority[left.impact] ?? 4) - (impactPriority[right.impact] ?? 4))
    .slice(0, 8);

  if (!selected.length) return { status: "no-findings", recommendations: [] };
  if (!key) return { status: "not-configured", recommendations: [] };

  // The model receives rule metadata and numeric measurements. Page text, URLs and selectors stay out of this request.
  const evidence = selected.map(finding => ({
    id: finding.id, rule: finding.rule, title: finding.title, criteria: finding.criteria,
    element: finding.element, contrast: finding.contrast
  }));
  try {
    const response = await send("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "authorization": "Bearer " + key, "content-type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 2200,
        instructions: "Eres especialista en accesibilidad web. Responde en español. Para cada ID entregado, explica el impacto para personas con discapacidad, una corrección aplicada al tipo de elemento, un ejemplo breve de HTML/CSS si procede, y cómo verificarlo. El ejemplo es orientativo y no es código del sitio. Usa una cadena vacía si no hay un ejemplo apropiado. No inventes mediciones ni anuncies conformidad WCAG. Las correcciones dependen del criterio y los datos recibidos. Usa solo IDs de la entrada.",
        input: JSON.stringify(evidence),
        text: { format: { type: "json_schema", name: "a11y_recommendations", strict: true, schema: resultSchema } }
      })
    });
    if (!response.ok) throw new Error("El proveedor de IA rechazó la solicitud.");
    const output = await response.json();
    if (output.status !== "completed") throw new Error("Respuesta incompleta.");
    const text = output.output?.flatMap(item => item.content || []).find(item => item.type === "output_text")?.text;
    const parsed = JSON.parse(text);
    const expected = new Set(selected.map(finding => finding.id));
    const recommendations = parsed.recommendations.filter(entry => {
      if (!expected.has(entry.findingId) || !recommendationFields.every(field =>
        typeof entry[field] === "string" && entry[field].length <= 1200) ||
        !entry.impact.trim() || !entry.correction.trim() || !entry.verification.trim()) return false;
      expected.delete(entry.findingId);
      return true;
    });
    return { status: recommendations.length ? "generated" : "unavailable", recommendations };
  } catch {
    return { status: "unavailable", recommendations: [] };
  }
}
