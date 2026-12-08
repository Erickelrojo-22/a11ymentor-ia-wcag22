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
export const defaultOpenAIModel = "gpt-6-luna";

const htmlRules = [
  "Campo sin etiqueta accesible", "Placeholder como única etiqueta", "Botón sin nombre accesible",
  "Imagen sin texto alternativo adecuado", "Grupo de radio o casillas sin fieldset y legend",
  "Idioma del documento sin declarar", "Título de documento ausente o vacío", "Ampliación limitada por la meta viewport",
  "Posible eliminación del indicador de foco", "Multimedia sin pista de subtítulos o indicio de transcripción",
  "Multimedia con reproducción automática", "Instrucción que depende de una señal auditiva",
  "Control interactivo sin semántica nativa", "Orden de foco con tabindex positivo",
  "Dato personal sin autocompletado", "Nombre accesible que omite su etiqueta visible",
  "Campo que bloquea el pegado", "Enlace con nombre ambiguo o vacío",
  "Encabezado vacío, ausente o con salto de nivel", "Formulario sin región de estado detectada",
  "Movimiento automático o actualización periódica", "Documento sin región de contenido principal"
];

export function htmlFindings(input) {
  if (!Array.isArray(input?.findings) || input.findings.length < 1 || input.findings.length > 8) {
    throw new Error("Indica de uno a ocho hallazgos de HTML.");
  }
  const seen = new Set();
  return input.findings.map(finding => {
    const rule = /^WCAG-(0[1-9]|1[0-9]|2[0-2])$/.exec(finding?.id);
    if (!rule || seen.has(finding.id) || !Array.isArray(finding.elements) || finding.elements.length > 6 ||
        finding.elements.some(tag => typeof tag !== "string" || !/^[a-z][a-z0-9-]{0,30}$/.test(tag))) {
      throw new Error("El resumen de hallazgos de HTML no es válido.");
    }
    seen.add(finding.id);
    return {
      id: finding.id, rule: finding.id, status: "violation", title: htmlRules[Number(rule[1]) - 1],
      elements: [...new Set(finding.elements)]
    };
  });
}

export async function recommend(scans, { key, model = defaultOpenAIModel, send = fetch }) {
  const selected = scans.flatMap(scan => scan.findings)
    .filter(finding => finding.status === "violation")
    .sort((left, right) => (impactPriority[left.impact] ?? 4) - (impactPriority[right.impact] ?? 4))
    .slice(0, 8);

  if (!selected.length) return { status: "no-findings", recommendations: [] };
  if (!key) return { status: "not-configured", recommendations: [] };

  // HTML fragments, selectors and page text remain in the report.
  const evidence = selected.map(finding => ({
    id: finding.id, rule: finding.rule, title: finding.title, criteria: finding.criteria,
    elements: finding.elements ?? [finding.element], region: finding.location?.region, contrast: finding.contrast
  }));
  const guidance = "Eres especialista en accesibilidad web. Responde en español. Para cada ID recibido, explica en términos concretos el impacto para la persona usuaria, propone un cambio aplicable al tipo de elemento indicado y da pasos breves para comprobarlo. Distingue los posibles indicios de los fallos medidos. Cuando sirva, incluye un ejemplo breve de HTML o CSS que corresponda al tipo de elemento, identificado como ejemplo. Usa solo los datos recibidos, no inventes selectores, atributos, fragmentos originales, mediciones ni conformidad WCAG.";
  try {
    const response = await send("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model, store: false, instructions: guidance,
        input: JSON.stringify(evidence),
        reasoning: { effort: "low" },
        max_output_tokens: 3200,
        text: { format: { type: "json_schema", name: "accessibility_recommendations", strict: true, schema: resultSchema } }
      })
    });
    if (!response.ok) {
      console.warn("OpenAI devolvió un error HTTP:", response.status);
      return { status: "unavailable", recommendations: [] };
    }
    const output = await response.json();
    if (output.status !== "completed") return { status: "unavailable", recommendations: [] };
    const text = output.output?.filter(item => item.type === "message" && item.role === "assistant")
      .flatMap(item => item.content || [])
      .filter(part => part.type === "output_text" && typeof part.text === "string").map(part => part.text).join("");
    const parsed = JSON.parse(text);
    const expected = new Set(selected.map(finding => finding.id));
    const recommendations = parsed.recommendations.filter(entry => {
      if (!entry || !expected.has(entry.findingId) || !recommendationFields.every(field =>
        typeof entry[field] === "string" && entry[field].length <= 1200) ||
        !entry.impact.trim() || !entry.correction.trim() || !entry.verification.trim()) return false;
      expected.delete(entry.findingId);
      return true;
    });
    if (recommendations.length) return { status: "generated", model, recommendations };
    return { status: "unavailable", recommendations: [] };
  } catch (error) {
    console.warn("No se pudo obtener una recomendación de OpenAI:", error.name);
    return { status: "unavailable", recommendations: [] };
  }
}
