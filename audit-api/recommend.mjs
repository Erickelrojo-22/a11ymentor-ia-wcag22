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
export const geminiModel = "gemini-3.8-flash";

export async function recommend(scans, { key, send = fetch }) {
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
    const response = await send("https://generativelanguage.googleapis.com/v1beta/models/" + geminiModel + ":generateContent", {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      signal: AbortSignal.timeout(35000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "Eres especialista en accesibilidad web. Responde en español. Para cada ID, explica brevemente el impacto, propone una corrección concreta y describe cómo verificarla. Incluye un ejemplo breve de HTML o CSS si ayuda, o una cadena vacía. Usa solo la evidencia recibida. Evita afirmar conformidad WCAG o inventar mediciones." }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(evidence) }] }],
        generationConfig: {
          maxOutputTokens: 3600,
          thinkingConfig: { thinkingLevel: "LOW" },
          responseMimeType: "application/json",
          responseJsonSchema: resultSchema
        }
      })
    });
    if (!response.ok) {
      console.warn("Gemini devolvió un error HTTP:", response.status);
      return { status: "unavailable", recommendations: [] };
    }
    const output = await response.json();
    const candidate = output.candidates?.[0];
    if (candidate?.finishReason !== "STOP") return { status: "unavailable", recommendations: [] };
    const text = candidate.content?.parts?.filter(part => !part.thought && typeof part.text === "string")
      .map(part => part.text).join("");
    const parsed = JSON.parse(text);
    const expected = new Set(selected.map(finding => finding.id));
    const recommendations = parsed.recommendations.filter(entry => {
      if (!entry || !expected.has(entry.findingId) || !recommendationFields.every(field =>
        typeof entry[field] === "string" && entry[field].length <= 1200) ||
        !entry.impact.trim() || !entry.correction.trim() || !entry.verification.trim()) return false;
      expected.delete(entry.findingId);
      return true;
    });
    if (recommendations.length) return { status: "generated", model: geminiModel, recommendations };
    return { status: "unavailable", recommendations: [] };
  } catch {
    return { status: "unavailable", recommendations: [] };
  }
}
