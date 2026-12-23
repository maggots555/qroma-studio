import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { diagnostic, errorMessage, inPhase, traceTool } from "./qroma-diagnostics.mjs";
import { inspectLocalImages } from "./qroma-image-inspect.mjs";
import { readLocalImages } from "./qroma-local-images.mjs";
import { readRecipeFile } from "./qroma-recipe-file.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const packageMeta = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const serverVersion = typeof packageMeta.version === "string" ? packageMeta.version : "1.0.0";

/** Entrega los datos de una herramienta como JSON para clientes con y sin resultados estructurados. */
function result(data) {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

/** Adjunta la miniatura como imagen del MCP y conserva la información de la plantilla en JSON. */
function resultWithPreview({ preview, ...data }) {
  const output = result(data);
  if (preview) output.content.push({ type: "image", mimeType: "image/png", data: preview });
  return output;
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
    readMeasurement, readSeriesMeasurement, writeComposition, writeSeriesComposition,
  } = renderer;
  const server = new McpServer({ name: "qroma", version: serverVersion });
  const pending = new Set();
  // Medir y componer reciben la misma receta, serie o ruta .json para iterar sin reenviar el JSON completo.
  const receta = z.record(z.string(), z.json()).describe("Objeto con name, base, changes y opcionalmente palette según el esquema de qroma_catalogo.");
  const serie = z.record(z.string(), z.json()).describe("Serie de 2 a 12 láminas con name opcional (para nombrar la carpeta de salida, ej. qroma-cosmos-XXXXXX), base compartida, palette opcional, shared (cambios comunes) y slides ([{ name, changes, palette? }]). Cada lámina puede definir su propia palette (o null para quitarla en esa lámina), útil cuando una lámina cambia a fondo oscuro o distinto.");
  const archivo = z.string().min(1).describe("Ruta local a un archivo .json con una receta o una serie (detecta serie automáticamente si contiene slides). Evita reenviar todo el JSON al iterar.");
  const laminas = z.array(z.number().int().min(1).max(12)).min(1).max(12).describe("Solo con serie (o archivo de serie): números de lámina desde 1 a medir o exportar (ej. [4] o [2, 4]), conservando su numeración original.");
  // Las rutas son argumentos del MCP. La receta sigue usando assetId para referirse a cualquier imagen.
  const imagenes = z.array(z.strictObject({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).describe("Clave única para usar como assetId en la receta."),
    ruta: z.string().min(1).describe("Ruta local absoluta o relativa al directorio de trabajo del MCP."),
  })).min(1).max(200).optional().describe("Imágenes JPG, PNG o WebP de esta receta. Vuelve a enviar la misma lista al medir y componer.");
  const recipeInput = z.strictObject({ receta, imagenes });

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
    description: "Consulta plantillas, fotos, recortes de memes y collage, fuentes, estilos y el esquema de composición instalado en Qroma. Cada imagen trae background, note, crop, dominantColors (hasta 4 colores hex dominantes extraídos de sus píxeles) y, si tiene fondo transparente, opaqueBounds (caja visible sin aire transparente, de 0 a 1). Las formas que no se adivinan traen note. Con id devuelve una plantilla. Con recurso devuelve la ficha de una foto, un recorte, un logo, un gráfico o una forma; pide vistaPrevia para verla. Con recursos devuelve de dos a ocho fichas juntas; si además pides vistaPrevia: true, adjunta una sola hoja de contacto PNG con cada miniatura etiquetada por su id. width y height son la caja del dibujo en píxeles, no el tamaño de la miniatura. Usa parte para una sección o partes para consultar varias juntas, categoria, buscar y limite para filtrar fotos, operaciones para consultar solo operaciones puntuales en esquema, y compacto: true para recibir un JSON mucho más ligero de fotos, formas y esquema. Elige un solo selector.",
    inputSchema: z.strictObject({
      id: z.string().optional().describe("Identificador de una plantilla del catálogo."),
      recurso: z.string().optional().describe("Identificador de una foto, un logo, un gráfico o una forma. No es una plantilla."),
      recursos: z.array(z.string().min(1)).min(2).max(8).optional()
        .describe("De dos a ocho id distintos. No lo combines con recurso, parte, partes ni id. Con vistaPrevia: true devuelve una hoja de contacto PNG etiquetada."),
      parte: catalogSection.optional()
        .describe("Trozo del catálogo. No lo combines con id ni con recurso."),
      partes: z.array(catalogSection).min(2).max(5).optional().describe("Dos a cinco secciones distintas, sin otro selector."),
      categoria: photoCategory.optional()
        .describe("Filtra la sección fotos por familia (tecnologia, reparacion, memes, garabatos, collage o estilo-de-vida) para reducir el tamaño de la respuesta."),
      buscar: z.string().trim().min(1).max(200).optional()
        .describe("Filtra la sección fotos por palabras clave en id, etiqueta y, en garabatos y memes, también por emoción/tema o dirección visual (izquierda, derecha, frente; sin acentos ni mayúsculas). Acepta varias búsquedas en una llamada separadas por coma o | (OR entre cláusulas, AND dentro de cada una; ej. 'orgullo, dinero, calma frente'). Combinable con categoria."),
      limite: z.number().int().min(1).max(100).optional()
        .describe("Recorta la lista de resultados de la sección fotos (1 a 100), reportando total y truncated cuando hay más elementos."),
      operaciones: z.array(z.string().min(1)).min(1).max(20).optional()
        .describe("Filtra la sección esquema para devolver únicamente las operaciones indicadas (ej. ['fit-container', 'connect']) y omite layerSet si no incluye add ni edit."),
      compacto: z.boolean().optional()
        .describe("Reduce el JSON al consultar secciones: omite fichas de píxeles en fotos (omitiendo facing='front' y tags en listados largos >20 sin buscar), agrupa estilos por familia con paintByGroup y notas breves en formas, y devuelve una guía estructural compacta en esquema. No se combina con id, recurso ni recursos."),
      vistaPrevia: z.boolean().optional().describe("Con recurso adjunta su miniatura; con recursos adjunta una sola hoja de contacto PNG etiquetada. No escribe archivos."),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ id, recurso, recursos, parte, partes, categoria, buscar, limite, operaciones, compacto, vistaPrevia }) => {
    // El mismo dibujante arma las secciones y conserva la miniatura de un recurso o la hoja de contacto de un lote.
    const data = await readCatalog({
      id, resource: recurso, resources: recursos, part: parte, parts: partes,
      category: categoria, query: buscar, limit: limite, operations: operaciones,
      compact: Boolean(compacto), includePreview: vistaPrevia,
    });
    return (recurso || recursos) && vistaPrevia ? resultWithPreview(data) : result(data);
  });

  register("qroma_abrir", {
    description: "Abre un archivo .qroma local y devuelve sus capas, grupos, márgenes y una base reutilizable. Pasa la base del resultado a qroma_medir o qroma_componer para trabajar en una copia. Usa el id de la capa si el nombre está repetido. Pide vistaPrevia para ver el diseño.",
    inputSchema: z.strictObject({ ruta: z.string().min(1), vistaPrevia: z.boolean().optional() }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ ruta, vistaPrevia }) => resultWithPreview(await inspectQromaFile(ruta, { includePreview: vistaPrevia })));

  register("qroma_comparar", {
    description: "Compara el original y la revisión de dos archivos .qroma locales. Devuelve el número de píxeles cambiados, su caja en píxeles y una miniatura que los marca en rosa sobre la revisión. Si el tamaño cambia, alinea ambas versiones por la esquina superior izquierda. No escribe archivos.",
    inputSchema: z.strictObject({
      original: z.string().min(1).describe("Ruta local del .qroma original."),
      revision: z.string().min(1).describe("Ruta local del .qroma revisado."),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ original, revision }) => resultWithPreview(await compareQromaFiles(original, revision)));

  register("qroma_medir", {
    description: "Revisa una receta, una serie o un archivo .json local antes de exportar; mide una frase suelta si envías frase; o inspecciona imágenes locales si envías solo imagenes (devuelve width, height, aspectRatio, orientation, background, note, crop, opaqueBounds y dominantColors de cada archivo, más una hoja de contacto PNG etiquetada con vistaPrevia: true). Con archivo, lee una receta o serie guardada en disco sin reenviar el JSON completo; con laminas (solo para series), mide únicamente las láminas indicadas (desde 1) conservando su numeración. Usa imagenes para cargar archivos locales y referencia sus claves con assetId. Devuelve las cajas (incluyendo opaqueBounds en píxeles para fotos con fondo transparente, photo con naturalWidth/naturalHeight/aspectRatio/renderedWidth/renderedHeight/scaleFactor/visibleAreaPercent/croppedPercent/dominantColors en capas photo, contentBox en formas contenedor y contentZones en formas compuestas como ticket o polaroidFrame) y los renglones en píxeles. Cada palabra trae x, y, width y height. TEXT_SHRUNK trae cause ('height', 'width' o 'wrap'), drawnLines, requestedLines, recommendedFontSize, recommendedBox (ancho y alto sugeridos), recommendedSameLinesBox (solo cuando cause es 'wrap': ancho mínimo para conservar los mismos renglones sin saltos extra) y recommendedBubble (layer, index, width y height sugeridos para el globo que lo contiene). Avisa si una palabra se partió a mitad de carácter por falta de ancho (WORD_BROKEN, con word, text y parts), si una pastilla continua de marcador quedó partida entre dos o más renglones (HIGHLIGHT_SPLIT, con highlight, words, text, parts y lines), si una palabra corta quedó sola en el último renglón de un párrafo envuelto (ORPHAN_WORD, informativo, con word, text, line y widthPercent; respeta saltos explícitos), si un salto automático separó un número de su símbolo o unidad o dejó puntuación suelta al inicio/fin de renglón (DETACHED_UNIT, informativo, con word, pair, line y suggestion con espacio inseparable \\u00a0; respeta saltos explícitos), si un bloque envuelto de 2 a 4 renglones dejó un último renglón de 2+ palabras demasiado corto (UNBALANCED_LINES, informativo, con line, lineCount, lastLineWidthPercent y hint para activar design.textBalance: true), si un texto usa caracteres fuera de las fuentes WOFF2 de Qroma y su respaldo Qroma Symbols (MISSING_GLYPH, con glyphs), si una tarjeta o globo tiene demasiada altura vacía frente a su contenido real (CONTAINER_EMPTY_SPACE, informativo, con containerHeight, contentHeight, emptyHeightPx, occupancyPercent, topMarginPx, bottomMarginPx y recommendedHeight; omite tarjetas gemelas igualadas en fila y bandas de fondo de borde a borde; además cada tarjeta plain con contenido reporta innerMargins con top, bottom, left, right y recommendedHeight, ajustable con fit-container individual o grupal mediante containers), si la cola o cuerpo de un globo invade la silueta opaca de un garabato o recorte transparente (BUBBLE_OVERLAP, informativo, con target, part 'tail'|'body', overlapPx y suggestedShift), si un conector atraviesa una capa intermedia o roza el borde de su caja de anclaje (CONNECTOR_CROSSING, informativo, con crossed, relation 'obstacle'|'endpoint', penetrationPx y suggested; omite tramas/miras técnicas de fondo y callouts que apuntan a un punto interior, y respeta pines interiores con avoidObstacles: true en connect), si una foto recorta demasiado contenido real (>= 45 %, PHOTO_HEAVY_CROP, informativo) o se amplía sobre su resolución nativa (> 1.5×, PHOTO_LOW_RES, informativo), si el texto se recortó o no contrasta con el fondo (LOW_CONTRAST, con ratio, minimum y pistas opcionales largeTextFontSize, largeTextWithBold, recommendedOpacity y hint cuando subir a texto grande o a opacidad 1 resuelve el aviso; las capas de texto con design.decorative: true omiten LOW_CONTRAST, TEXT_COVERED y OUTSIDE_SAFE_AREA), la trayectoria real de cada conector (connector.route, connector.points y, en route curve, connector.controlPoints), el grosor efectivo en píxeles de cada línea divisoria (ruleLine.orientation y ruleLine.strokeWidth), si una capa de encima tapa una palabra (TEXT_COVERED, con cover y word) o parte de un logo (LOGO_COVERED, con cover y coveredPercent), si alguna capa se sale del acuerdo visual de la receta (PALETTE_COLOR —acepta tintes pastel muy claros, tintes y sombras cercanos de la misma familia— y PALETTE_FONT), si una capa graphic recibió el campo de pintura equivocado color vs ink para su estilo (WRONG_PAINT_FIELD, con style, sentField, expectedField, ignoredValue y hint), si clear-light se aplicó a un fondo oscuro y cuánto cruzan el margen de seguridad el texto, los logos o los distintivos. Pide vistaPrevia para ver el diseño o la hoja de contacto sin generar archivos. La frase no tiene vista previa ni escribe archivos.",
    inputSchema: recipeInput.extend({
      receta: receta.optional(),
      serie: serie.optional(),
      archivo: archivo.optional(),
      laminas: laminas.optional(),
      frase: z.strictObject({
        text: z.string().min(1),
        font: z.string().min(1).describe("Nombre de una fuente del catálogo."),
        fontSize: z.number().positive().max(8192),
        bold: z.boolean(),
        italic: z.boolean().optional().describe("Cursiva auténtica. Consulta italicFonts en el catálogo de fuentes."),
        width: z.number().positive().max(8192).optional().describe("Ancho en píxeles. Si se omite, solo parten los saltos escritos."),
        tracking: z.number().min(0).max(30).optional(),
        leading: z.number().min(0.8).max(2.5).optional(),
      }).optional().describe("Mide una frase sin diseño. No la combines con receta, serie, archivo ni imagenes."),
      vistaPrevia: z.boolean().optional().describe("Con receta adjunta la miniatura del diseño; con serie o solo imagenes adjunta una sola hoja de contacto PNG etiquetada. No escribe archivos."),
      compacto: z.boolean().optional().describe("Con receta, serie o archivo, omite text.words para reducir el JSON conservando avisos, renglones y cajas. En series largas, combínalo con laminas: [n] después de revisar toda la serie con soloAvisos: true."),
      soloAvisos: z.boolean().optional().describe("Con receta, serie o archivo, devuelve solo warnings (accionables primero), dimensiones, safeArea y layerCount sin el listado de capas. Recomendado por defecto al medir series completas junto con vistaPrevia: true."),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ receta, serie, archivo, laminas, frase, vistaPrevia, compacto, soloAvisos, imagenes }) => {
    const selectors = Number(Boolean(receta)) + Number(Boolean(serie)) + Number(Boolean(archivo)) + Number(Boolean(frase));
    // Modo inspección previa de imágenes locales: sin receta, serie, archivo ni frase, solo `imagenes` (y `vistaPrevia` opcional).
    if (selectors === 0 && imagenes) {
      if (compacto) throw Error("Usa compacto solo con receta, serie o archivo.");
      if (soloAvisos) throw Error("Usa soloAvisos solo con receta, serie o archivo.");
      if (laminas) throw Error("Usa laminas solo con una serie.");
      const images = await readLocalImages(imagenes);
      const data = await inspectLocalImages(images, { includePreview: Boolean(vistaPrevia) });
      return vistaPrevia ? resultWithPreview(data) : result(data);
    }
    if (selectors !== 1) throw Error("Indica exactamente uno: receta, serie, archivo, frase o solo imagenes.");
    if (frase) {
      if (imagenes) throw Error("Usa imagenes junto con receta, serie o archivo.");
      if (vistaPrevia) throw Error("La frase no tiene vista previa.");
      if (compacto) throw Error("Usa compacto junto con receta, serie o archivo.");
      if (soloAvisos) throw Error("Usa soloAvisos junto con receta, serie o archivo.");
      if (laminas) throw Error("Usa laminas solo con una serie.");
      return result(await measureTextPhrase(frase));
    }
    const loaded = archivo ? await inPhase("leer archivo de receta", () => readRecipeFile(archivo)) : undefined;
    const isSeries = Boolean(serie) || Boolean(loaded?.isSeries);
    const payload = serie ?? loaded?.data ?? receta;
    if (laminas && !isSeries) throw Error("Usa laminas solo con una serie.");
    const images = await readLocalImages(imagenes);
    if (isSeries) {
      const data = await readSeriesMeasurement(payload, {
        includePreview: Boolean(vistaPrevia), images, compact: Boolean(compacto), warningsOnly: Boolean(soloAvisos), slides: laminas,
      });
      return vistaPrevia ? resultWithPreview(data) : result(data);
    }
    const data = await readMeasurement(payload, {
      includePreview: vistaPrevia, images, compact: Boolean(compacto), warningsOnly: Boolean(soloAvisos),
    });
    return vistaPrevia ? resultWithPreview(data) : result(data);
  });

  register("qroma_componer", {
    description: "Dibuja una receta, una serie de 2 a 12 láminas o un archivo .json local en Qroma y devuelve sus PNG y archivos .qroma editables. Con archivo, lee la receta o serie directamente desde disco sin reenviar todo el JSON; con laminas (solo para series), exporta únicamente las láminas indicadas (desde 1) conservando su numeración original. Usa imagenes para cargar archivos locales y referencia sus claves con assetId. Las imágenes que uses quedan dentro del .qroma. Consulta qroma_catalogo para el esquema y los recursos. Para adaptar un archivo existente, usa la base devuelta por qroma_abrir. Pasa directorio para crear la subcarpeta de salida dentro de una carpeta existente; añade actualizar: true junto con directorio para reemplazar directamente las láminas dentro de esa carpeta existente sin crear una subcarpeta nueva.",
    inputSchema: recipeInput.extend({
      receta: receta.optional(),
      serie: serie.optional(),
      archivo: archivo.optional(),
      laminas: laminas.optional(),
      directorio: z.string().min(1).optional().describe("Carpeta existente donde crear la subcarpeta de salida (o donde escribir directamente si actualizar es true). Si se omite, guarda en la carpeta de Descargas del sistema."),
      actualizar: z.boolean().optional().describe("Solo junto con directorio: escribe atómicamente dentro de directorio sin crear subcarpeta nueva, reemplazando solo los archivos generados (ideal al re-exportar láminas puntuales con laminas)."),
    }),
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async ({ receta, serie, archivo, laminas, directorio, actualizar, imagenes }) => {
    const selectors = Number(Boolean(receta)) + Number(Boolean(serie)) + Number(Boolean(archivo));
    if (selectors !== 1) throw Error("Indica exactamente uno: receta, serie o archivo.");
    if (actualizar && !directorio) throw Error("Usa actualizar: true junto con directorio para indicar la carpeta existente.");
    const loaded = archivo ? await inPhase("leer archivo de receta", () => readRecipeFile(archivo)) : undefined;
    const isSeries = Boolean(serie) || Boolean(loaded?.isSeries);
    const payload = serie ?? loaded?.data ?? receta;
    if (laminas && !isSeries) throw Error("Usa laminas solo con una serie.");
    const images = await readLocalImages(imagenes);
    if (isSeries) {
      return result(await writeSeriesComposition(payload, {
        output: directorio, update: Boolean(actualizar), images, slides: laminas,
      }));
    }
    return resultWithPreview(await writeComposition(payload, {
      output: directorio, update: Boolean(actualizar), includePreview: true, images,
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
