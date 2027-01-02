import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  deckOrderModes,
  deckSourceQualityLimits,
  maxDeckSourceFiles,
  pptxTransitions,
} from "../src/editor/deckSourcePlan.ts";
import { diagnostic, errorMessage, inPhase, traceTool } from "./qroma-diagnostics.mjs";
import { composeSeriesWithDeck, exportDeckFromQromaFiles } from "./qroma-deck.mjs";
import { inspectLocalImages } from "./qroma-image-inspect.mjs";
import { hasMotionAudioOptions, localAudioPresets, localAudioSfxModes, motionAudioFormatError } from "./qroma-local-audio.mjs";
import { readLocalImages } from "./qroma-local-images.mjs";
import { readRecipeFile } from "./qroma-recipe-file.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const packageMeta = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const serverVersion = typeof packageMeta.version === "string" ? packageMeta.version : "2.0.0";

/**
 * Guía breve que el servidor MCP envía al cliente al inicializar la conexión.
 * Permite que cualquier agente (incluso sin la skill local) siga el flujo correcto de Qroma.
 */
const serverInstructions = [
  "Qroma Studio diseña, mide y exporta piezas gráficas, carruseles y presentaciones editables (.png, .qroma, .pdf, .pptx, .mp4, .webm y .gif).",
  "",
  "Flujo recomendado:",
  "1. Catálogo: llama `qroma_catalogo` con `partes` (ej. [\"fotos\", \"formas\", \"fuentes\"]) y `compacto: true`. Inspecciona visualmente solo los 2 a 8 candidatos elegidos con `recursos` + `vistaPrevia: true`.",
  "2. Medición: valida siempre con `qroma_medir` y `vistaPrevia: true` antes de exportar (no escribe archivos). En series (2 a 12 láminas), usa `soloAvisos: true` + `vistaPrevia: true` primero y luego `laminas: [n]` + `compacto: true` para ajustar detalles.",
  "3. Recetas largas en disco: guarda el `.json` de trabajo en la carpeta temporal del sistema (`/tmp` o `%TEMP%`), nunca dentro del repositorio, y pásalo en `archivo`.",
  "4. Exportación: llama `qroma_componer` omitiendo `directorio` para guardar en Descargas del sistema (con respaldo automático en temporal). Pasa `directorio` solo si el usuario pide otra carpeta o junto con `actualizar: true` sobre una carpeta existente.",
  "5. Revisión visual: revisa siempre la miniatura o el PNG final aunque haya cero avisos (legibilidad, contraste, ortografía y logos completos).",
  "6. Entorno local: todo corre localmente sin APIs externas; solo `retouch` con `op: \"remove-bg\"` descarga una única vez el modelo ONNX a la caché local (`~/.cache/qroma-studio/models` o `QROMA_MODEL_CACHE_DIR`).",
].join("\n");

/** Entrega los datos de una herramienta como JSON para clientes con y sin resultados estructurados. */
function result(data) {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

/** Adjunta la miniatura y/o storyboard de animación como imágenes PNG del MCP conservando el JSON. */
function resultWithPreview({ preview, motionStoryboard, ...data }) {
  const output = result(data);
  if (preview) output.content.push({ type: "image", mimeType: "image/png", data: preview });
  if (motionStoryboard) output.content.push({ type: "image", mimeType: "image/png", data: motionStoryboard });
  return output;
}

/**
 * Traduce los argumentos de audio del MCP (en español) a las claves canónicas internas
 * compartidas por `writeComposition`, `composeSeriesWithDeck` y `exportDeckFromQromaFiles`.
 * @param {Record<string, unknown>} args Argumentos recibidos por `qroma_componer` o `qroma_presentar`.
 */
function mcpAudioOptions(args) {
  return {
    audioPath: args.audio,
    audioPreset: args.audioPreset,
    audioSfx: args.audioSfx,
    audioVolume: args.volumenAudio,
    audioStart: args.inicioAudio,
    audioFadeIn: args.entradaAudio,
    audioFadeOut: args.desvanecidoAudio,
    audioLoop: args.bucleAudio,
  };
}

/** Expone por stdio el catálogo, la apertura, la medición y la composición del comando local. */
async function main() {
  // Las importaciones dinámicas permiten informar si el servidor falla antes de abrir stdin y stdout.
  diagnostic("arranque", `Cargando Qroma Studio v${serverVersion} desde ${projectRoot}`);
  const [{ McpServer }, { StdioServerTransport }, { z }, renderer] = await inPhase("cargar dependencias", () => Promise.all([
    import("@modelcontextprotocol/server"), import("@modelcontextprotocol/server/stdio"),
    import("zod"), import("./qroma-render.mjs"),
  ]), "Si falta un paquete, ejecuta pnpm install --frozen-lockfile en Qroma.");
  const {
    compareQromaFiles, inspectQromaFile, measureTextPhrase, readCatalog,
    readMeasurement, readSeriesMeasurement, writeComposition,
  } = renderer;
  // Metadatos del servidor visibles en clientes MCP y directorios (como M8VEN y OpenAI).
  const server = new McpServer(
    {
      name: "qroma",
      title: "Qroma Studio",
      version: serverVersion,
      description: "Diseña, mide y exporta piezas gráficas, carruseles, presentaciones y videos editables en formato .qroma, PNG, WebP, JPEG, PDF, PPTX, MP4, WebM y GIF.",
    },
    { instructions: serverInstructions },
  );
  const pending = new Set();

  // Validadores compartidos: rechazan rutas con solo espacios y evitan emitir `$defs`/`$ref` recursivos en JSON Schema.
  const nonEmptyPath = z.string().trim().min(1);
  const nonEmptyId = z.string().trim().min(1);

  // Medir y componer reciben un objeto libre de receta o serie (validado internamente por el motor de Qroma) o ruta .json.
  const receta = z.looseObject({})
    .describe("Receta de un diseño con name, base, changes y palette opcional según qroma_catalogo (parte: 'esquema').");
  const serie = z.looseObject({})
    .describe("Serie de 2 a 12 láminas con base compartida (u opcional si cada lámina trae slides[i].base, p. ej. { type: 'qroma', path } para remasterizar en una sola llamada), slides ([{ name?, base?, theme?, tokens?, changes, palette?, motion? }]) y opcionales name, palette, tokens, shared, panoramic, motion y stripPreview.");
  const archivo = nonEmptyPath
    .describe("Ruta local (preferiblemente absoluta, ej. en /tmp) a un archivo .json con receta o serie (detecta serie automáticamente si contiene slides).");
  const laminas = z.array(z.number().int().min(1).max(12)).min(1).max(12)
    .describe("Solo con serie (o archivo de serie): números de lámina desde 1 a medir o exportar (ej. [4] o [2, 4]), conservando su numeración.");
  // Las rutas son argumentos del MCP. La receta sigue usando assetId para referirse a cualquier imagen.
  const imagenes = z.array(z.strictObject({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).describe("Clave única para usar como assetId en la receta."),
    ruta: nonEmptyPath.describe("Ruta local absoluta o relativa al directorio de trabajo del MCP."),
  })).min(1).max(200).optional()
    .describe("Imágenes JPG, PNG o WebP locales usadas en la receta; vuelve a enviar la misma lista al medir y componer.");
  const recipeInput = z.strictObject({ receta, imagenes });

  // Validadores compartidos de presentaciones: leen los límites y catálogos desde `deckSourcePlan.ts`.
  const deckFormat = z.enum(["pdf", "pptx", "ambos"]);
  const presentationFormat = z.enum(["pdf", "pptx", "ambos", "mp4", "webm", "gif"]);
  const deckQuality = z.number().int().min(deckSourceQualityLimits.min).max(deckSourceQualityLimits.max);
  const pptxImageFormat = z.enum(["jpeg", "png"]);
  const pptxTransition = z.enum(pptxTransitions);
  const deckOrder = z.enum(deckOrderModes);
  const qualityRangeText = `${deckSourceQualityLimits.min} a ${deckSourceQualityLimits.max}, defecto ${deckSourceQualityLimits.default}`;
  const transitionsText = pptxTransitions.join(", ");
  // Validadores compartidos de pista de audio opcional para exportaciones de video MP4 y WebM.
  const audioPathSchema = nonEmptyPath.optional()
    .describe("Solo con video mp4 o webm: ruta local a un archivo de audio (MP3, WAV, M4A, OGG o WebM, hasta 24 MB) que se incrusta al exportar sin modificar el .qroma.");
  const audioPresetSchema = z.enum(localAudioPresets).optional()
    .describe(`Solo con video mp4 o webm (sin combinar con audio): música ambiental generativa 100 % offline y sin copyright (${localAudioPresets.join(", ")}).`);
  const audioSfxSchema = z.enum(localAudioSfxModes).optional()
    .describe(`Solo con video mp4 o webm: micro-sonidos generativos 100 % offline sincronizados con transiciones, golpes pop, KPIs y énfasis (${localAudioSfxModes.join(", ")}); combinable con audio, con audioPreset o solo.`);
  const audioVolumeSchema = z.number().min(0).max(1).optional()
    .describe("Con audio o audioPreset: volumen de salida de 0 a 1 (defecto 0.85).");
  const audioStartSchema = z.number().min(0).max(600).optional()
    .describe("Con archivo local en audio: segundo desde donde empieza a sonar la pista (0 a 600, defecto 0).");
  const audioFadeInSchema = z.number().min(0).max(10).optional()
    .describe("Con audio o audioPreset: duración del desvanecido inicial en segundos (0 a 10, defecto 0.25).");
  const audioFadeOutSchema = z.number().min(0).max(10).optional()
    .describe("Con audio o audioPreset: duración del desvanecido final en segundos (0 a 10, defecto 1.2).");
  const audioLoopSchema = z.boolean().optional()
    .describe("Con archivo local en audio: true (defecto) repite la pista con crossfade suave de 0.35 s si es más corta que el video; false la deja terminar en silencio.");
  const videoQualitySchema = z.enum(["ligera", "estandar", "alta"]).optional()
    .describe("Solo con video mp4 o webm: perfil de compresión (ligera reduce el peso ~50 % ideal para WhatsApp y web; estandar es el equilibrio por defecto; alta da mayor nitidez en degradados y foto).");

  /** Registra la última etapa de cada herramienta y le entrega la señal de cancelación del protocolo. */
  function register(name, options, handler) {
    server.registerTool(name, options, (input, { mcpReq }) =>
      traceTool(pending, name, mcpReq.signal, () => handler(input)),
    );
  }

  // Los selectores simples y agrupados consultan las mismas secciones del catálogo.
  const catalogSection = z.enum(["plantillas", "fotos", "formas", "fuentes", "esquema"]);
  const photoCategory = z.enum(["tecnologia", "reparacion", "memes", "garabatos", "collage", "estilo-de-vida"]);
  register("qroma_catalogo", {
    title: "Consultar catálogo de Qroma",
    description: "Consulta el catálogo instalado en Qroma (plantillas, fotos, recortes transparentes, logos, formas, fuentes y esquema de recetas). Elige exactamente un selector: id (plantilla), recurso (1 ficha), recursos (2 a 8 fichas con hoja de contacto opcional), parte (1 sección) o partes (2 a 5 secciones). Usa compacto: true en secciones para reducir tokens y vistaPrevia: true con recurso o recursos para ver miniaturas.",
    inputSchema: z.strictObject({
      id: nonEmptyId.optional()
        .describe("Selector único: ID de una plantilla del catálogo. No combinar con recurso, recursos, parte ni partes."),
      recurso: nonEmptyId.optional()
        .describe("Selector único: ID de una foto, recorte, logo, gráfico o forma (no plantilla). No combinar con id, recursos, parte ni partes."),
      recursos: z.array(nonEmptyId).min(2).max(8).optional()
        .describe("Selector único: de 2 a 8 IDs de recursos distintos. Con vistaPrevia: true devuelve una sola hoja de contacto PNG etiquetada. No combinar con id, recurso, parte ni partes."),
      parte: catalogSection.optional()
        .describe("Selector único: una sección del catálogo. No combinar con id, recurso, recursos ni partes."),
      partes: z.array(catalogSection).min(2).max(5).optional()
        .describe("Selector único: de 2 a 5 secciones distintas en una sola llamada. No combinar con id, recurso, recursos ni parte."),
      categoria: photoCategory.optional()
        .describe("Filtra la sección fotos por familia (tecnologia, reparacion, memes, garabatos, collage o estilo-de-vida)."),
      buscar: z.string().trim().min(1).max(200).optional()
        .describe("Filtra fotos por texto en id, etiqueta, emoción o dirección visual (izquierda, derecha, frente; sin acentos). Acepta varias consultas separadas por coma o | (ej. 'orgullo, calma frente'). Combinable con categoria."),
      limite: z.number().int().min(1).max(100).optional()
        .describe("Máximo de resultados en la sección fotos (1 a 100); devuelve total y truncated si hay más."),
      operaciones: z.array(nonEmptyId).min(1).max(20).optional()
        .describe("Filtra la sección esquema para devolver solo las operaciones indicadas (ej. ['fit-container', 'connect'])."),
      grupos: z.array(nonEmptyId).min(1).max(12).optional()
        .describe("Filtra la sección formas para devolver solo los grupos de gráficos indicados (ej. ['Gráficos', 'Pinceladas', 'Infografía'])."),
      compacto: z.boolean().optional()
        .describe("Con parte o partes: devuelve un JSON ligero (omite fichas de píxeles en fotos, agrupa estilos en formas y resume esquema). No usar con id, recurso ni recursos."),
      vistaPrevia: z.boolean().optional()
        .describe("Con recurso adjunta su miniatura; con recursos adjunta una hoja de contacto PNG etiquetada. No escribe archivos."),
    }),
    // Todas las herramientas de consulta declaran explícitamente los 4 hints MCP para clientes y directorios.
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ id, recurso, recursos, parte, partes, categoria, buscar, limite, operaciones, grupos, compacto, vistaPrevia }) => {
    // El mismo dibujante arma las secciones y conserva la miniatura de un recurso o la hoja de contacto de un lote.
    const data = await readCatalog({
      id, resource: recurso, resources: recursos, part: parte, parts: partes,
      category: categoria, query: buscar, limit: limite, operations: operaciones, groups: grupos,
      compact: Boolean(compacto), includePreview: vistaPrevia,
    });
    return (recurso || recursos) && vistaPrevia ? resultWithPreview(data) : result(data);
  });

  register("qroma_abrir", {
    title: "Abrir archivo .qroma",
    description: "Abre un archivo .qroma local y devuelve sus capas, grupos, márgenes de seguridad, notas, recursos incrustados y una base reutilizable para editar una copia en qroma_medir o qroma_componer. No escribe archivos.",
    inputSchema: z.strictObject({
      ruta: nonEmptyPath.describe("Ruta local del archivo .qroma (preferiblemente absoluta, o relativa al directorio de trabajo del MCP)."),
      vistaPrevia: z.boolean().optional().describe("Si es true, adjunta una miniatura PNG del diseño actual."),
    }),
    // Todas las herramientas de consulta declaran explícitamente los 4 hints MCP para clientes y directorios.
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ ruta, vistaPrevia }) => resultWithPreview(await inspectQromaFile(ruta, { includePreview: vistaPrevia })));

  register("qroma_comparar", {
    title: "Comparar dos archivos .qroma",
    description: "Compara dos archivos .qroma locales píxel por píxel. Devuelve changedPixels, la caja de cambios en píxeles y una miniatura PNG que marca las diferencias en rosa sobre la revisión. No escribe archivos.",
    inputSchema: z.strictObject({
      original: nonEmptyPath.describe("Ruta local del archivo .qroma original."),
      revision: nonEmptyPath.describe("Ruta local del archivo .qroma revisado."),
    }),
    // Todas las herramientas de consulta declaran explícitamente los 4 hints MCP para clientes y directorios.
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ original, revision }) => resultWithPreview(await compareQromaFiles(original, revision)));

  register("qroma_medir", {
    title: "Medir diseño antes de exportar",
    description: "Evalúa un diseño antes de exportar sin escribir archivos. Elige exactamente un modo: receta (1 diseño), serie (2 a 12 láminas), archivo (.json local de receta o serie), frase (medir texto suelto) o solo imagenes (inspeccionar dimensiones, fondo, opaqueBounds y paleta de fotos locales). Devuelve cajas reales, renglones, safeArea y avisos de diseño (accionables primero e informativos [info] al final). Pide vistaPrevia: true para ver la miniatura o hoja de contacto (en series, combínalo con soloAvisos: true).",
    inputSchema: recipeInput.extend({
      receta: receta.optional(),
      serie: serie.optional(),
      archivo: archivo.optional(),
      laminas: laminas.optional(),
      frase: z.strictObject({
        text: z.string().min(1).describe("Texto a medir (admite saltos de línea \\n)."),
        font: nonEmptyId.describe("Nombre exacto de una fuente del catálogo."),
        fontSize: z.number().positive().max(8192).describe("Tamaño de fuente en píxeles (mayor que 0 hasta 8192)."),
        bold: z.boolean().describe("true para negrita (700), false para regular (400)."),
        italic: z.boolean().optional().describe("Cursiva auténtica; consulta italicFonts en el catálogo de fuentes."),
        width: z.number().positive().max(8192).optional().describe("Ancho máximo en píxeles para envolver renglones; si se omite, solo parten los saltos explícitos."),
        tracking: z.number().min(0).max(30).optional().describe("Separación adicional entre letras (0 a 30)."),
        leading: z.number().min(0.8).max(2.5).optional().describe("Multiplicador de interlineado (0.8 a 2.5)."),
      }).optional().describe("Mide una frase suelta sin diseño (sin vistaPrevia). No combinar con receta, serie, archivo ni imagenes."),
      vistaPrevia: z.boolean().optional().describe("Con receta adjunta miniatura PNG; con serie o solo imagenes adjunta una hoja de contacto PNG etiquetada. No escribe archivos."),
      vistaAnimacion: z.boolean().optional().describe("Con receta, serie o archivo animado, adjunta un storyboard PNG de 4 cuadros clave (inicio, desarrollo, asentado y final/salida) para revisar la coreografía en segundos antes de exportar video. No escribe archivos."),
      compacto: z.boolean().optional().describe("Con receta, serie o archivo, omite text.words para reducir el JSON conservando avisos, renglones y cajas."),
      soloAvisos: z.boolean().optional().describe("Con receta, serie o archivo, devuelve solo warnings, dimensiones, safeArea y layerCount sin el listado de capas (recomendado en series con vistaPrevia: true)."),
      sinPaleta: z.boolean().optional().describe("Con receta, serie o archivo, oculta temporalmente PALETTE_COLOR y PALETTE_FONT conservando los demás avisos."),
    }),
    // Todas las herramientas de consulta declaran explícitamente los 4 hints MCP para clientes y directorios.
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ receta, serie, archivo, laminas, frase, vistaPrevia, vistaAnimacion, compacto, soloAvisos, sinPaleta, imagenes }) => {
    const selectors = Number(Boolean(receta)) + Number(Boolean(serie)) + Number(Boolean(archivo)) + Number(Boolean(frase));
    // Modo inspección previa de imágenes locales: sin receta, serie, archivo ni frase, solo `imagenes` (y `vistaPrevia` opcional).
    if (selectors === 0 && imagenes) {
      if (compacto) throw Error("Usa compacto solo con receta, serie o archivo.");
      if (soloAvisos) throw Error("Usa soloAvisos solo con receta, serie o archivo.");
      if (sinPaleta) throw Error("Usa sinPaleta solo con receta, serie o archivo.");
      if (vistaAnimacion) throw Error("Usa vistaAnimacion solo con receta, serie o archivo.");
      if (laminas) throw Error("Usa laminas solo con una serie.");
      const images = await readLocalImages(imagenes);
      const data = await inspectLocalImages(images, { includePreview: Boolean(vistaPrevia) });
      return vistaPrevia ? resultWithPreview(data) : result(data);
    }
    if (selectors !== 1) throw Error("Indica exactamente uno: receta, serie, archivo, frase o solo imagenes.");
    if (frase) {
      if (imagenes) throw Error("Usa imagenes junto con receta, serie o archivo.");
      if (vistaPrevia || vistaAnimacion) throw Error("La frase no tiene vista previa ni storyboard de animación.");
      if (compacto) throw Error("Usa compacto junto con receta, serie o archivo.");
      if (soloAvisos) throw Error("Usa soloAvisos junto con receta, serie o archivo.");
      if (sinPaleta) throw Error("Usa sinPaleta junto con receta, serie o archivo.");
      if (laminas) throw Error("Usa laminas solo con una serie.");
      return result(await measureTextPhrase(frase));
    }
    const loaded = archivo ? await inPhase("leer archivo de receta", () => readRecipeFile(archivo)) : undefined;
    const isSeries = Boolean(serie) || Boolean(loaded?.isSeries);
    const payload = serie ?? loaded?.data ?? receta;
    if (laminas && !isSeries) throw Error("Usa laminas solo con una serie.");
    const images = await readLocalImages(imagenes);
    const hasImages = Boolean(vistaPrevia) || Boolean(vistaAnimacion);
    if (isSeries) {
      const data = await readSeriesMeasurement(payload, {
        includePreview: Boolean(vistaPrevia), includeMotionStoryboard: Boolean(vistaAnimacion), images,
        compact: Boolean(compacto), warningsOnly: Boolean(soloAvisos), slides: laminas, noPalette: Boolean(sinPaleta),
      });
      return hasImages ? resultWithPreview(data) : result(data);
    }
    const data = await readMeasurement(payload, {
      includePreview: vistaPrevia, includeMotionStoryboard: Boolean(vistaAnimacion), images,
      compact: Boolean(compacto), warningsOnly: Boolean(soloAvisos), noPalette: Boolean(sinPaleta),
    });
    return hasImages ? resultWithPreview(data) : result(data);
  });

  register("qroma_componer", {
    title: "Componer y exportar diseño",
    description: "Renderiza y exporta archivos .png y .qroma editables (más .pdf/.pptx y .mp4/.webm/.gif opcionales). Elige exactamente uno: receta, serie o archivo (.json local). Omite directorio por defecto para guardar en Descargas del sistema (con respaldo automático en temporal) sin ensuciar el proyecto; pasa directorio solo si el usuario pide otra ruta o junto con actualizar: true para sobrescribir en sitio una carpeta existente.",
    inputSchema: recipeInput.extend({
      receta: receta.optional(),
      serie: serie.optional(),
      archivo: archivo.optional(),
      laminas: laminas.optional(),
      formato: deckFormat.optional().describe("Solo con serie (o archivo de serie): además de imagen y .qroma, exporta la presentación en pdf, pptx o ambos. Con directorio + actualizar: true + laminas re-empaqueta todos los .qroma de esa carpeta."),
      formatoImagen: z.enum(["png", "jpeg", "webp"]).optional().describe("Formato de imagen de salida para cada pieza o lámina: png (defecto, sin pérdida), webp o jpeg."),
      animacion: z.enum(["mp4", "webm", "gif"]).optional().describe("Exporta además la animación determinista en mp4 (H.264), webm o gif con el mismo motor del navegador (en receta individual con layer.motion o en serie completa con transiciones)."),
      fps: z.number().int().min(6).max(60).optional().describe("Con animacion: cuadros por segundo (defecto 30 en mp4/webm, 15 en gif)."),
      ladoMaximoAnimacion: z.number().int().min(240).max(1920).optional().describe("Con animacion: lado máximo en píxeles de salida (defecto 1080 en mp4/webm, 640 en gif)."),
      calidadVideo: videoQualitySchema,
      porLamina: z.union([z.boolean(), z.literal("ambos")]).optional().describe("Solo con animacion en una serie: true exporta un clip independiente por cada lámina (01-..., 02-...), false (defecto) un solo video y \"ambos\" genera el video completo más todos los clips en una sola pasada sin renderizar dos veces."),
      audio: audioPathSchema,
      audioPreset: audioPresetSchema,
      audioSfx: audioSfxSchema,
      volumenAudio: audioVolumeSchema,
      inicioAudio: audioStartSchema,
      entradaAudio: audioFadeInSchema,
      desvanecidoAudio: audioFadeOutSchema,
      bucleAudio: audioLoopSchema,
      calidad: deckQuality.optional().describe(`Calidad en porcentaje (${qualityRangeText}) para formatoImagen webp/jpeg o para PDF y PPTX en modo jpeg.`),
      imagenPptx: pptxImageFormat.optional().describe("Con formato: imagen incrustada en PowerPoint: jpeg (ligero, defecto) o png (sin pérdida)."),
      transicion: pptxTransition.optional().describe(`Con formato o animacion en una serie: transición entre láminas (${transitionsText}).`),
      directorio: nonEmptyPath.optional().describe("Opcional: omítelo por defecto para guardar en Descargas del sistema (con respaldo en temporal) y no ensuciar el proyecto. Pásalo solo si el usuario pide otra carpeta o junto con actualizar: true."),
      actualizar: z.boolean().optional().describe("Solo junto con directorio: escribe atómicamente dentro de directorio sin crear subcarpeta nueva, reemplazando solo los archivos generados."),
    }),
    // Escribe archivos locales sin salir a internet ni destruir archivos ajenos; no es idempotente porque sin directorio crea subcarpetas nuevas.
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ receta, serie, archivo, laminas, formato, formatoImagen, animacion, fps, ladoMaximoAnimacion, calidadVideo, porLamina, audio, audioPreset, audioSfx, volumenAudio, inicioAudio, entradaAudio, desvanecidoAudio, bucleAudio, calidad, imagenPptx, transicion, directorio, actualizar, imagenes }) => {
    const selectors = Number(Boolean(receta)) + Number(Boolean(serie)) + Number(Boolean(archivo));
    if (selectors !== 1) throw Error("Indica exactamente uno: receta, serie o archivo.");
    if (actualizar && !directorio) throw Error("Usa actualizar: true junto con directorio para indicar la carpeta existente.");
    const loaded = archivo ? await inPhase("leer archivo de receta", () => readRecipeFile(archivo)) : undefined;
    const isSeries = Boolean(serie) || Boolean(loaded?.isSeries);
    const payload = serie ?? loaded?.data ?? receta;
    if (laminas && !isSeries) throw Error("Usa laminas solo con una serie.");
    if (formato && !isSeries) throw Error("Usa formato solo con una serie.");
    if (porLamina && !isSeries) throw Error("Usa porLamina solo con una serie.");
    if ((fps !== undefined || ladoMaximoAnimacion !== undefined || porLamina) && !animacion) {
      throw Error("Usa fps, ladoMaximoAnimacion y porLamina junto con animacion.");
    }
    if (calidadVideo !== undefined && animacion !== "mp4" && animacion !== "webm") {
      throw Error("Usa calidadVideo solo con animacion mp4 o webm.");
    }
    const audioOptions = mcpAudioOptions({ audio, audioPreset, audioSfx, volumenAudio, inicioAudio, entradaAudio, desvanecidoAudio, bucleAudio });
    if (hasMotionAudioOptions(audioOptions) && animacion !== "mp4" && animacion !== "webm") {
      throw Error(motionAudioFormatError);
    }
    if (imagenPptx !== undefined && !formato) {
      throw Error("Usa imagenPptx junto con formato en una serie.");
    }
    if (transicion !== undefined && !formato && !(animacion && isSeries)) {
      throw Error("Usa transicion junto con formato o animacion en una serie.");
    }
    const imageUsesQuality = formatoImagen === "jpeg" || formatoImagen === "webp";
    if (calidad !== undefined && !formato && !imageUsesQuality) {
      throw Error("Usa calidad junto con formatoImagen (jpeg o webp) o con formato en una serie.");
    }
    const images = await readLocalImages(imagenes);
    if (isSeries) {
      return result(await composeSeriesWithDeck(payload, {
        output: directorio, update: Boolean(actualizar), images, slides: laminas, deckFormat: formato,
        quality: calidad, pptxImageFormat: imagenPptx, transition: transicion, imageFormat: formatoImagen,
        motionFormat: animacion, motionFps: fps, motionMaxDimension: ladoMaximoAnimacion, motionVideoQuality: calidadVideo, motionPerSlide: porLamina ?? false,
        ...audioOptions,
      }));
    }
    return resultWithPreview(await writeComposition(payload, {
      output: directorio, update: Boolean(actualizar), includePreview: true, images,
      imageFormat: formatoImagen, quality: calidad,
      motionFormat: animacion, motionFps: fps, motionMaxDimension: ladoMaximoAnimacion, motionVideoQuality: calidadVideo,
      ...audioOptions,
    }));
  });

  register("qroma_presentar", {
    title: "Exportar presentación o video desde .qroma",
    description: `Reúne archivos .qroma locales (desde una carpeta o una lista de hasta ${maxDeckSourceFiles} archivos) y los exporta en un solo PDF, PowerPoint (.pptx), video MP4, WebM o GIF animado sin pasar por el navegador; ideal para re-empaquetar o unir tandas de más de 12 láminas. Indica exactamente uno: directorio o archivos.`,
    inputSchema: z.strictObject({
      directorio: nonEmptyPath.optional().describe("Selector único: carpeta existente con los archivos .qroma a unir (ignora subcarpetas y temporales). No combinar con archivos."),
      archivos: z.array(nonEmptyPath).min(1).max(maxDeckSourceFiles).optional().describe("Selector único: lista explícita de rutas locales a archivos .qroma (útil para juntar tandas de carpetas distintas). No combinar con directorio."),
      formato: presentationFormat.describe("Formato de salida: pdf, pptx, ambos, mp4, webm o gif."),
      titulo: z.string().trim().min(1).max(120).optional().describe("Nombre de la presentación o video y del archivo generado; si se omite, usa series.name común o el nombre de la carpeta."),
      salida: nonEmptyPath.optional().describe("Opcional: carpeta existente donde guardar el archivo generado. Omítelo por defecto (con directorio guarda ahí mismo; con archivos crea una subcarpeta en Descargas con respaldo en temporal) y pásalo solo si el usuario pide otra ruta."),
      calidad: deckQuality.optional().describe(`Calidad JPEG en porcentaje (${qualityRangeText}) para PDF y PPTX en modo jpeg.`),
      imagenPptx: pptxImageFormat.optional().describe("Imagen incrustada en PowerPoint: jpeg (ligero, defecto) o png (sin pérdida)."),
      transicion: pptxTransition.optional().describe(`Transición entre láminas para PowerPoint, MP4, WebM o GIF: ${transitionsText}. Si se omite, respeta la transición guardada en cada .qroma (o corte directo none si no tienen).`),
      fps: z.number().int().min(6).max(60).optional().describe("Solo con formato mp4, webm o gif: cuadros por segundo (defecto 30 en mp4/webm, 15 en gif)."),
      ladoMaximoAnimacion: z.number().int().min(240).max(1920).optional().describe("Solo con formato mp4, webm o gif: lado máximo en píxeles de salida (defecto 1080 en mp4/webm, 640 en gif)."),
      calidadVideo: videoQualitySchema,
      avanceAutomatico: z.number().min(0.5).max(30).optional().describe("Solo con formato mp4, webm o gif: pausa opcional en segundos por lámina cuando la lámina no fija autoAdvanceSeconds propio (0.5 a 30 s)."),
      velocidad: z.number().min(0.5).max(2).optional().describe("Solo con formato mp4, webm o gif: multiplicador global opcional de ritmo (0.5 = más pausado, 1 = según diseño, 2 = doble de ágil) aplicado al exportar sin modificar los .qroma."),
      porLamina: z.union([z.boolean(), z.literal("ambos")]).optional().describe("Solo con formato mp4, webm o gif: true exporta un clip independiente por cada lámina (01-..., 02-...), false (defecto) un solo video y \"ambos\" genera el video completo más todos los clips en una sola pasada sin renderizar dos veces."),
      audio: audioPathSchema,
      audioPreset: audioPresetSchema,
      audioSfx: audioSfxSchema,
      volumenAudio: audioVolumeSchema,
      inicioAudio: audioStartSchema,
      entradaAudio: audioFadeInSchema,
      desvanecidoAudio: audioFadeOutSchema,
      bucleAudio: audioLoopSchema,
      orden: deckOrder.optional().describe("Orden de las láminas: auto (por series.order si comparten serie; si no, explicito con archivos o nombre natural con directorio), serie, archivo o explicito."),
    }),
    // Escribe archivos locales sin salir a internet ni destruir archivos ajenos; no es idempotente porque sin directorio crea subcarpetas nuevas.
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ directorio, archivos, formato, titulo, salida, calidad, imagenPptx, transicion, fps, ladoMaximoAnimacion, calidadVideo, avanceAutomatico, velocidad, porLamina, audio, audioPreset, audioSfx, volumenAudio, inicioAudio, entradaAudio, desvanecidoAudio, bucleAudio, orden }) => {
    const audioOptions = mcpAudioOptions({ audio, audioPreset, audioSfx, volumenAudio, inicioAudio, entradaAudio, desvanecidoAudio, bucleAudio });
    return result(await exportDeckFromQromaFiles({
      directory: directorio,
      files: archivos,
      format: formato,
      title: titulo,
      output: salida,
      quality: calidad,
      pptxImageFormat: imagenPptx,
      transition: transicion,
      fps,
      maxDimension: ladoMaximoAnimacion,
      videoQuality: calidadVideo,
      autoAdvanceSeconds: avanceAutomatico,
      speedMultiplier: velocidad,
      perSlide: porLamina ?? false,
      ...audioOptions,
      order: orden ?? "auto",
    }));
  });

  let initialized = false;
  // El proceso puede quedarse sin cliente antes de enviar una respuesta. Los diagnósticos quedan en stderr.
  server.server.oninitialized = () => {
    initialized = true;
    diagnostic("conexión", "Cliente MCP inicializado.");
  };
  server.server.onerror = (error) => diagnostic("transporte stdio", errorMessage(error));
  server.server.onclose = () => {
    if (!initialized) diagnostic("conexión", "El transporte se cerró antes de completar la inicialización MCP.");
    for (const { name, phase } of pending) diagnostic(name, `El transporte se cerró durante «${phase}».`);
  };
  diagnostic("conexión", "Esperando la inicialización MCP por stdin y stdout.");
  await inPhase("abrir transporte stdio", () => server.connect(new StdioServerTransport()));
}

try {
  await main();
} catch (error) {
  diagnostic("arranque", errorMessage(error));
  process.exitCode = 1;
}
