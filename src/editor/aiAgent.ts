import { agentCatalog, composeInBrowser, measureInBrowser, measureTextPhrase, type CatalogPart } from "./agentRender";
import { agentTools, systemInstructions } from "./aiAgentPrompt";
import type { PhotoCatalogCategory } from "./photoCatalogFilter";
import { readBrandKit } from "./brandKit";
import { paletteFromBrandColors } from "./paletteAgreement";
import type { ChatMessage, RevisionSuggestion } from "./aiApi";
import type { TemplateDocument } from "./model";
import { encodeAiDesign, describeCanvas } from "./aiWork";
import {
  requestJsonCompletion,
  requestProviderStep,
  type AgentToolCall,
  type AgentToolResult,
  type AgentTurn,
} from "./aiProviders";
import { isLocalEndpoint, type AiSettings } from "./aiSettings";

// Límite de rondas de herramientas por encargo para evitar bucles largos que consuman créditos de la API Key.
const maxAgentTurns = 12;

/** Resultado completo de una ejecución del agente local en el navegador. */
export type LocalAiDesignResult = {
  text: string;
  doc: TemplateDocument | null;
  qroma: string | null;
  preview: string | null;
};

/** Describe la etapa actual en español para la animación del lienzo y el indicador del chat. */
function phaseForTool(name: string): { phase: string; detail: string } {
  if (name === "qroma_catalogo") return { phase: "viendo el catálogo", detail: "Consultando catálogo y Kit de diseño" };
  if (name === "qroma_frase") return { phase: "midiendo", detail: "Midiendo tipografía del titular" };
  if (name === "qroma_medir") return { phase: "midiendo", detail: "Midiendo cajas, contraste y vista previa" };
  if (name === "qroma_componer") return { phase: "dibujando", detail: "Componiendo el anuncio final en el lienzo" };
  return { phase: "pensando", detail: `Ejecutando ${name}` };
}

/**
 * Ejecuta el bucle completo de diseño asistido directamente en el navegador usando la API Key del usuario.
 * No requiere servidor: las herramientas llaman al mismo motor de composición y medición del editor.
 */
export async function runLocalAiDesign({
  settings,
  prompt,
  history,
  source,
  continueFromCanvas,
  signal,
  onPhase,
}: {
  settings: AiSettings;
  prompt: string;
  history: readonly ChatMessage[];
  source: TemplateDocument;
  continueFromCanvas: boolean;
  signal: AbortSignal;
  onPhase: (phase: string, detail?: string) => void;
}): Promise<LocalAiDesignResult> {
  onPhase("preparando el diseño", "Preparando lienzo y Kit de diseño");
  const kit = await readBrandKit();
  signal.throwIfAborted();

  // Conserva los últimos turnos de la conversación para mantener contexto sin inflar tokens.
  const turns: AgentTurn[] = history
    .slice(-8)
    .filter((entry) => entry.text.trim())
    .map((entry) => entry.role === "user"
      ? { role: "user", text: entry.text }
      : { role: "assistant", text: entry.text, toolCalls: [] });

  const canvasSummary = describeCanvas(source);
  const brandSummary = {
    name: kit.name,
    colors: kit.colors.map(({ label, hex }) => ({ label, hex })),
    logos: kit.logos.map(({ id, label, width, height }) => ({ id, label, width, height })),
    photos: kit.photos.map(({ id, label, width, height }) => ({ id, label, width, height })),
    snippets: kit.snippets.map(({ label, text }) => ({ label, text })),
    // El objeto ya cabe en la receta. La IA lo copia cuando el encargo es de marca.
    acuerdo: paletteFromBrandColors(kit.colors.map(({ hex }) => hex)),
    logoPrincipal: kit.logos[0]?.id ?? null,
  };
  const contextNote = [
    `Encargo del usuario:\n${prompt}`,
    `Lienzo actual (${source.width}×${source.height} px, ${continueFromCanvas ? "el usuario pidió continuar sobre este lienzo" : "puedes continuar con base.type='current' o crear uno nuevo según el encargo"}):`,
    JSON.stringify(canvasSummary),
    `Kit de diseño local disponible:\n${JSON.stringify(brandSummary)}`,
  ].join("\n\n");

  turns.push({ role: "user", text: contextNote });

  let composed: { doc: TemplateDocument; qroma: string; preview: string } | null = null;
  let finalText = "";
  let usedAnyTool = false;
  let nudgedForCompose = false;

  const localServer = settings.provider === "openai-compatible" && isLocalEndpoint(settings.baseUrl);
  // En servidores locales evita pedir "esquema" o secciones pesadas innecesarias para no desbordar ventanas de 4k-8k tokens.
  const activeInstructions = localServer
    ? `${systemInstructions}\n\nOPTIMIZACIÓN PARA MODELO LOCAL\n- NO pidas "esquema" en qroma_catalogo: usa el ejemplo de receta de arriba para no llenar tu ventana de contexto.\n- Solo pide "fotos" si el encargo requiere una foto del catálogo; si ya conoces los datos o trabajas sobre el lienzo actual, pasa directo a qroma_medir.\n- Si qroma_medir devuelve cero avisos críticos, llama de inmediato a qroma_componer y responde en 1 o 2 frases en español.`
    : systemInstructions;

  for (let stepIndex = 0; stepIndex < maxAgentTurns; stepIndex++) {
    signal.throwIfAborted();
    onPhase("pensando", stepIndex === 0 ? "Analizando el encargo" : "Revisando resultados y ajustando diseño");
    const step = await requestProviderStep(
      settings,
      activeInstructions,
      turns,
      agentTools,
      signal,
      (progress) => {
        if (progress.activeTool) {
          onPhase("pensando", `Preparando ${progress.activeTool}…`);
        } else if (progress.thinking) {
          onPhase("pensando", `Razonando… (${progress.chunks} fragmentos)`);
        } else {
          onPhase("pensando", `Generando respuesta… (${progress.chunks} fragmentos)`);
        }
      },
    );
    signal.throwIfAborted();

    if (step.text) finalText = step.text;
    turns.push({ role: "assistant", text: step.text, toolCalls: step.toolCalls });

    if (!step.toolCalls.length) {
      // Si el modelo ya consultó herramientas pero contestó solo teoría/análisis sin componer, le da 1 recordatorio concreto.
      if (usedAnyTool && !composed && !nudgedForCompose && stepIndex < maxAgentTurns - 2) {
        nudgedForCompose = true;
        turns.push({
          role: "user",
          text: `No analices el esquema ni describas el plan en texto. Ejecuta ahora qroma_medir y qroma_componer para aplicar el diseño real al lienzo según el encargo: "${prompt}"`,
        });
        continue;
      }
      break;
    }

    usedAnyTool = true;
    const results: AgentToolResult[] = [];
    for (const call of step.toolCalls) {
      signal.throwIfAborted();
      const info = phaseForTool(call.name);
      onPhase(info.phase, info.detail);
      const executed = await executeToolCall(call, source, signal);
      if (executed.composed) composed = executed.composed;
      results.push(executed.result);
    }
    turns.push({ role: "tool", results });
  }

  onPhase("listo", composed ? "Diseño listo" : "Respuesta lista");
  return {
    text: finalText || (composed ? "Listo, apliqué el diseño al lienzo." : "No se generó ningún cambio en el lienzo."),
    doc: composed?.doc ?? null,
    qroma: composed?.qroma ?? null,
    preview: composed?.preview ?? null,
  };
}

/** Ejecuta una llamada de herramienta solicitada por el modelo usando los módulos locales de Qroma. */
async function executeToolCall(
  call: AgentToolCall,
  currentDoc: TemplateDocument,
  signal: AbortSignal,
): Promise<{
  result: AgentToolResult;
  composed?: { doc: TemplateDocument; qroma: string; preview: string };
}> {
  if (call.parseError) {
    return {
      result: { callId: call.id, name: call.name, output: { error: call.parseError } },
    };
  }
  try {
    if (call.name === "qroma_catalogo") {
      const args = call.args;
      const includePreview = Boolean(args.vistaPrevia);
      const data = await agentCatalog({
        id: typeof args.id === "string" ? args.id : undefined,
        resource: typeof args.recurso === "string" ? args.recurso : undefined,
        resources: Array.isArray(args.recursos) ? args.recursos.filter((item): item is string => typeof item === "string") : undefined,
        part: typeof args.parte === "string" ? args.parte as CatalogPart : undefined,
        parts: Array.isArray(args.partes) ? args.partes.filter((item): item is CatalogPart => typeof item === "string") : undefined,
        // Pasa el valor crudo para que agentCatalog devuelva un error claro si el modelo envía una categoría inexistente.
        category: typeof args.categoria === "string" ? (args.categoria as PhotoCatalogCategory) : undefined,
        query: typeof args.buscar === "string" ? args.buscar : undefined,
        limit: typeof args.limite === "number" ? args.limite : undefined,
        operations: Array.isArray(args.operaciones) ? args.operaciones.filter((item): item is string => typeof item === "string") : undefined,
        groups: Array.isArray(args.grupos) ? args.grupos.filter((item): item is string => typeof item === "string") : undefined,
        compact: args.compacto === true,
        includePreview,
      });
      if ("preview" in data && typeof data.preview === "string") {
        const { preview, ...rest } = data;
        return { result: { callId: call.id, name: call.name, output: rest, previewBase64: preview } };
      }
      return { result: { callId: call.id, name: call.name, output: data } };
    }
    if (call.name === "qroma_frase") {
      const args = call.args;
      const measured = await measureTextPhrase({
        text: String(args.text ?? ""),
        font: String(args.font ?? "Inter Variable") as Parameters<typeof measureTextPhrase>[0]["font"],
        fontSize: Number(args.fontSize ?? 48),
        bold: Boolean(args.bold),
        italic: Boolean(args.italic),
        ...(typeof args.width === "number" ? { width: args.width } : {}),
      });
      return { result: { callId: call.id, name: call.name, output: measured } };
    }
    if (call.name === "qroma_medir") {
      // Compara estrictamente con true para que una cadena "false" enviada por un modelo no active la bandera.
      const report = await measureInBrowser(
        call.args.receta,
        currentDoc,
        call.args.vistaPrevia === true,
        call.args.compacto === true,
        call.args.soloAvisos === true,
        call.args.sinPaleta === true,
        call.args.vistaAnimacion === true,
        signal,
      );
      const { preview, motionStoryboard, ...metrics } = report as typeof report & { motionStoryboard?: string };
      const extraPreviews = motionStoryboard && preview
        ? [{ label: "Storyboard PNG de animación (4 cuadros clave) generado por qroma_medir.", base64: motionStoryboard }]
        : undefined;
      return {
        result: {
          callId: call.id,
          name: call.name,
          output: metrics,
          // Si solo se pidió `vistaAnimacion` sin `vistaPrevia`, lo adjunta como miniatura principal.
          ...(preview ? { previewBase64: preview } : motionStoryboard ? { previewBase64: motionStoryboard } : {}),
          ...(extraPreviews ? { extraPreviews } : {}),
        },
      };
    }
    if (call.name === "qroma_componer") {
      const built = await composeInBrowser(call.args.receta, currentDoc, signal);
      signal.throwIfAborted();
      const qroma = await encodeAiDesign(built.doc, signal);
      return {
        result: {
          callId: call.id,
          name: call.name,
          output: { ok: true, name: built.doc.name, width: built.doc.width, height: built.doc.height },
          previewBase64: built.preview,
        },
        composed: { doc: built.doc, qroma, preview: built.preview },
      };
    }
    return {
      result: { callId: call.id, name: call.name, output: { error: `Herramienta desconocida: ${call.name}` } },
    };
  } catch (error) {
    // Si la persona canceló la generación, propaga la cancelación para detener el bucle de inmediato.
    if (signal.aborted) throw error;
    // Devuelve el error estructurado al modelo para que corrija su receta en el siguiente turno.
    return {
      result: {
        callId: call.id,
        name: call.name,
        output: { error: error instanceof Error ? error.message : String(error) },
      },
    };
  }
}

/**
 * Solicita al proveedor BYOK una idea completa para rellenar el formulario de anuncio genérico.
 * Garantiza que los campos elegidos manualmente por la persona se conserven.
 */
export async function suggestLocalRevision(
  settings: AiSettings,
  photos: { id: string; label: string }[],
  choice: {
    tipo?: RevisionSuggestion["tipo"];
    diseno?: RevisionSuggestion["diseno"];
    formato?: RevisionSuggestion["formato"];
  },
  signal: AbortSignal,
): Promise<RevisionSuggestion> {
  const photoList = photos.slice(0, 40).map((item) => item.label).join(", ");
  const prompt = [
    "Propón una idea concreta y profesional en español para un anuncio promocional o informativo.",
    `Fotos disponibles en el catálogo (elige nombres descriptivos de esta lista): ${photoList}.`,
    `Preferencias fijadas por el usuario (respétalas si tienen valor): ${JSON.stringify(choice)}.`,
    "Devuelve un JSON con exactamente estas claves de texto (y zoom booleano):",
    'diseno ("revision"|"panel"|"franja"|"cartel"|"comparacion"), formato ("skyscraper"|"cabecera"|"medio"|"footer"), tipo ("servicio"|"producto"|"recomendación"|"tip"), categoria, titular, apoyo, impacto, frase, foto, zoom (boolean), etiqueta, decision, explicacion, destaque, boton, antesFoto, antesNombre, antesDetalle, ahoraNombre, ahoraDetalle, beneficio1, beneficio2, beneficio3.',
  ].join("\n\n");

  const parsed = await requestJsonCompletion(
    settings,
    "Eres un redactor publicitario en español (es-MX). Responde solo JSON válido con textos breves y claros.",
    prompt,
    signal,
  ) as Partial<RevisionSuggestion>;

  const validDisenos = new Set<RevisionSuggestion["diseno"]>(["revision", "panel", "franja", "cartel", "comparacion"]);
  const validFormatos = new Set<RevisionSuggestion["formato"]>(["skyscraper", "cabecera", "medio", "footer"]);
  const validTipos = new Set<RevisionSuggestion["tipo"]>(["servicio", "producto", "recomendación", "tip"]);

  const diseno = choice.diseno ?? (parsed.diseno && validDisenos.has(parsed.diseno) ? parsed.diseno : "revision");
  const formato = choice.formato ?? (parsed.formato && validFormatos.has(parsed.formato) ? parsed.formato : "skyscraper");
  const tipo = choice.tipo ?? (parsed.tipo && validTipos.has(parsed.tipo) ? parsed.tipo : "producto");
  const str = (value: unknown, fallback = "") => typeof value === "string" ? value.trim() : fallback;

  return {
    diseno,
    formato,
    tipo,
    categoria: str(parsed.categoria, "DESTACADO"),
    titular: str(parsed.titular, "Diseño que comunica"),
    apoyo: str(parsed.apoyo, "Solución práctica para"),
    impacto: str(parsed.impacto, "TU DÍA"),
    frase: str(parsed.frase, "Calidad y desempeño listos cuando los necesitas."),
    foto: str(parsed.foto, photos[0]?.label ?? "Laptop"),
    zoom: diseno === "cartel" || diseno === "comparacion" ? false : Boolean(parsed.zoom),
    etiqueta: str(parsed.etiqueta, "DETALLE CLAVE"),
    decision: str(parsed.decision, "¿Listo para dar el siguiente paso?"),
    explicacion: str(parsed.explicacion, "Compara opciones claras y elige la alternativa que mejor se adapta a tu proyecto."),
    destaque: str(parsed.destaque, ""),
    boton: str(parsed.boton, "Conocer más"),
    antesFoto: str(parsed.antesFoto, photos[1]?.label ?? photos[0]?.label ?? ""),
    antesNombre: str(parsed.antesNombre, "Antes"),
    antesDetalle: str(parsed.antesDetalle, "Proceso manual lento y sin orden."),
    ahoraNombre: str(parsed.ahoraNombre, "Ahora"),
    ahoraDetalle: str(parsed.ahoraDetalle, "Flujo ágil con resultados consistentes."),
    beneficio1: str(parsed.beneficio1, "Ahorra tiempo desde el primer día"),
    beneficio2: str(parsed.beneficio2, "Resultados profesionales y editables"),
    beneficio3: str(parsed.beneficio3, "Listo para publicar en cualquier formato"),
  };
}
