import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { diagnostic, errorMessage, inPhase, traceTool } from "./qroma-diagnostics.mjs";
import { composeSeriesWithDeck, exportDeckFromQromaFiles } from "./qroma-deck.mjs";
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
    readMeasurement, readSeriesMeasurement, writeComposition,
  } = renderer;
  const server = new McpServer({ name: "qroma", version: serverVersion });
  const pending = new Set();
  // Medir y componer reciben la misma receta, serie o ruta .json para iterar sin reenviar el JSON completo.
  const receta = z.record(z.string(), z.json()).describe("Objeto con name, base, changes y opcionalmente palette según el esquema de qroma_catalogo.");
  const serie = z.record(z.string(), z.json()).describe("Serie de 2 a 12 láminas con name opcional (para nombrar la carpeta de salida, ej. qroma-cosmos-XXXXXX), base compartida, palette opcional, tokens opcionales (referenciables como \"$nombre\"), shared (cambios comunes), panoramic opcional (capas continuas proyectadas entre 0 y ancho * láminas), stripPreview opcional (true une las láminas sin márgenes en la hoja de contacto) y slides ([{ name, theme?: 'dark'|'light', tokens?, changes, palette? }]). Cada lámina puede definir su propia palette (o null para quitarla), útil cuando cambia a fondo oscuro o distinto.");
  const archivo = z.string().min(1).describe("Ruta local (preferiblemente absoluta, o relativa al directorio de trabajo del MCP) a un archivo .json con una receta o una serie (detecta serie automáticamente si contiene slides). Evita reenviar todo el JSON al iterar.");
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
    description: "Consulta plantillas, fotos, recortes de memes y collage, fuentes, estilos y el esquema de composición instalado en Qroma. Cada imagen trae background, note, crop, dominantColors (hasta 4 colores hex dominantes extraídos de sus píxeles) y, si tiene fondo transparente, opaqueBounds (caja visible sin aire transparente, de 0 a 1); los recortes con superficie escribible o ventana también incluyen contentBox y contentZones opcionales. Las formas que no se adivinan traen note. Con id devuelve una plantilla. Con recurso devuelve la ficha de una foto, un recorte, un logo, un gráfico o una forma; pide vistaPrevia para verla. Con recursos devuelve de dos a ocho fichas juntas; si además pides vistaPrevia: true, adjunta una sola hoja de contacto PNG con cada miniatura etiquetada por su id. width y height son la caja del dibujo en píxeles, no el tamaño de la miniatura. Usa parte para una sección o partes para consultar varias juntas, categoria, buscar y limite para filtrar fotos, operaciones para consultar solo operaciones puntuales en esquema, y compacto: true para recibir un JSON mucho más ligero de fotos, formas y esquema. Elige un solo selector.",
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
    description: "Revisa una receta, una serie o un archivo .json local antes de exportar; mide una frase suelta si envías frase; o inspecciona imágenes locales si envías solo imagenes (devuelve width, height, aspectRatio, orientation, background, note, crop, opaqueBounds y dominantColors de cada archivo, más una hoja de contacto PNG etiquetada con vistaPrevia: true). Con archivo, lee una receta o serie guardada en disco sin reenviar el JSON completo; con laminas (solo para series), mide únicamente las láminas indicadas (desde 1) conservando su numeración. Usa imagenes para cargar archivos locales y referencia sus claves con assetId. Devuelve las cajas (incluyendo opaqueBounds en píxeles para fotos con fondo transparente, photo con naturalWidth/naturalHeight/aspectRatio/renderedWidth/renderedHeight/scaleFactor/visibleAreaPercent/croppedPercent/dominantColors/keepZones en capas photo, contentBox en formas contenedor/recortes escribibles y contentZones en formas o recortes compuestos como ticket, polaroidFrame o studio-marco-instantaneo), ruleLine (orientation y strokeWidth en px), qr (version, ecLevel, dotStyle, modules, modulePx, contrastRatio, logo, scannable), la trayectoria real de cada conector (connector.route, connector.points y controlPoints en curve), innerMargins en tarjetas plain y los renglones/palabras con x, y, width y height. Emite los 45 avisos ordenando los accionables primero y los informativos (info) al final (en series agrupa PALETTE_* repetidos de capas shared en sharedWarnings): texto y tipografía (TEXT_SHRUNK con cause/recommendedBox/recommendedSameLinesBox/recommendedBubble, TEXT_CLIPPED, WORD_BROKEN, HIGHLIGHT_SPLIT, MISSING_GLYPH, ORPHAN_WORD [info], DETACHED_UNIT [info], UNBALANCED_LINES [info], LINE_GLYPH_COLLISION [info] con recommendedLeading); legibilidad, cobertura y margen (LOW_CONTRAST con ratio/minimum y atajos opcionales —omitido si design.decorative: true—, TEXT_COVERED con máscara curva real y SAT en capas giradas, LOGO_COVERED, OUTSIDE_SAFE_AREA, WRONG_PAINT_FIELD, UNKNOWN_STYLE); contenedores, globos, recortes y conectores (CONTAINER_EMPTY_SPACE [info], BUBBLE_OVERLAP [info], BUBBLE_TEXT_EDGE [info], CONNECTOR_CROSSING [info], CONNECTOR_LABEL_TIGHT [info], CUTOUT_CONTENT_OVERFLOW [info], CUTOUT_TEXT_PROXIMITY [info], DECORATION_OVERLAP [info], DECORATION_BEHIND_TEXT [info]); fotos y retoque (CLEAR_LIGHT_ON_DARK, PHOTO_ZONE_CROPPED, PHOTO_ZONE_COVERED, PHOTO_HEAVY_CROP [info], PHOTO_LOW_RES [info], PHOTO_TONE_OUTLIER [info] con dimension y recommendedFilter, SERIES_LAYOUT_REPEAT [info]); gráficas, timeline, tabla y QR (CHART_REF_LABEL_OVERLAP, CHART_REF_LINE_VALUE_OVERLAP [info], CHART_VALUE_LABEL_OVERLAP [info], CHART_CALLOUT_OVERLAP [info], WAFFLE_NORMALIZED [info], TIMELINE_TIGHT [info], TABLE_TIGHT [info], QR_LOW_CONTRAST, QR_TOO_SMALL, QR_TRUNCATED, QR_LOGO_TOO_LARGE, QR_DEFAULT_TEXT [info]); y acuerdo visual (PALETTE_COLOR [info], PALETTE_FONT [info]). Pide vistaPrevia para ver el diseño o la hoja de contacto (sin márgenes si stripPreview: true) sin generar archivos. La frase no tiene vista previa ni escribe archivos.",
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
      sinPaleta: z.boolean().optional().describe("Con receta, serie o archivo, omite únicamente avisos informativos de paleta (PALETTE_COLOR y PALETTE_FONT), conservando todos los avisos críticos y el resto de notas de maquetación."),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ receta, serie, archivo, laminas, frase, vistaPrevia, compacto, soloAvisos, sinPaleta, imagenes }) => {
    const selectors = Number(Boolean(receta)) + Number(Boolean(serie)) + Number(Boolean(archivo)) + Number(Boolean(frase));
    // Modo inspección previa de imágenes locales: sin receta, serie, archivo ni frase, solo `imagenes` (y `vistaPrevia` opcional).
    if (selectors === 0 && imagenes) {
      if (compacto) throw Error("Usa compacto solo con receta, serie o archivo.");
      if (soloAvisos) throw Error("Usa soloAvisos solo con receta, serie o archivo.");
      if (sinPaleta) throw Error("Usa sinPaleta solo con receta, serie o archivo.");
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
      if (sinPaleta) throw Error("Usa sinPaleta junto con receta, serie o archivo.");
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
        includePreview: Boolean(vistaPrevia), images, compact: Boolean(compacto), warningsOnly: Boolean(soloAvisos),
        slides: laminas, noPalette: Boolean(sinPaleta),
      });
      return vistaPrevia ? resultWithPreview(data) : result(data);
    }
    const data = await readMeasurement(payload, {
      includePreview: vistaPrevia, images, compact: Boolean(compacto), warningsOnly: Boolean(soloAvisos),
      noPalette: Boolean(sinPaleta),
    });
    return vistaPrevia ? resultWithPreview(data) : result(data);
  });

  register("qroma_componer", {
    description: "Dibuja una receta, una serie de 2 a 12 láminas o un archivo .json local en Qroma y devuelve sus PNG y archivos .qroma editables. Con archivo, lee la receta o serie directamente desde disco sin reenviar todo el JSON; con laminas (solo para series), exporta únicamente las láminas indicadas (desde 1) conservando su numeración original. Usa imagenes para cargar archivos locales y referencia sus claves con assetId. Las imágenes que uses quedan dentro del .qroma. Consulta qroma_catalogo para el esquema y los recursos. Para adaptar un archivo existente, usa la base devuelta por qroma_abrir. Omite directorio por defecto para guardar en una subcarpeta dentro de Descargas del sistema (con respaldo automático en la carpeta temporal si Descargas no está disponible) y evitar ensuciar la carpeta del proyecto; pasa directorio solo si el usuario pide otra ruta o junto con actualizar: true para reemplazar directamente las láminas dentro de una carpeta existente sin crear una subcarpeta nueva.",
    inputSchema: recipeInput.extend({
      receta: receta.optional(),
      serie: serie.optional(),
      archivo: archivo.optional(),
      laminas: laminas.optional(),
      formato: z.enum(["pdf", "pptx", "ambos"]).optional().describe("Solo con serie (o archivo de serie): además de PNG y .qroma, exporta la presentación completa en pdf, pptx o ambos. Si se combina con directorio + actualizar: true + laminas, re-empaqueta automáticamente la presentación completa con todos los .qroma de la carpeta."),
      calidad: z.number().int().min(60).max(100).optional().describe("Con formato: calidad JPEG en porcentaje (60 a 100, defecto 92) para PDF y PowerPoint en modo jpeg."),
      imagenPptx: z.enum(["jpeg", "png"]).optional().describe("Con formato: imagen incrustada en PowerPoint: jpeg (ligero, defecto) o png (sin pérdida)."),
      transicion: z.enum(["none", "fade", "push", "wipe"]).optional().describe("Con formato: transición OOXML opcional en PowerPoint (none, fade, push o wipe)."),
      directorio: z.string().min(1).optional().describe("Opcional: omítelo por defecto para guardar en Descargas del sistema (con respaldo automático en temporal si Descargas no existe o no permite escritura) y no ensuciar el proyecto. Pásalo solo si el usuario pidió otra carpeta o junto con actualizar: true sobre una carpeta existente."),
      actualizar: z.boolean().optional().describe("Solo junto con directorio: escribe atómicamente dentro de directorio sin crear subcarpeta nueva, reemplazando solo los archivos generados (ideal al re-exportar láminas puntuales con laminas)."),
    }),
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async ({ receta, serie, archivo, laminas, formato, calidad, imagenPptx, transicion, directorio, actualizar, imagenes }) => {
    const selectors = Number(Boolean(receta)) + Number(Boolean(serie)) + Number(Boolean(archivo));
    if (selectors !== 1) throw Error("Indica exactamente uno: receta, serie o archivo.");
    if (actualizar && !directorio) throw Error("Usa actualizar: true junto con directorio para indicar la carpeta existente.");
    const loaded = archivo ? await inPhase("leer archivo de receta", () => readRecipeFile(archivo)) : undefined;
    const isSeries = Boolean(serie) || Boolean(loaded?.isSeries);
    const payload = serie ?? loaded?.data ?? receta;
    if (laminas && !isSeries) throw Error("Usa laminas solo con una serie.");
    if (formato && !isSeries) throw Error("Usa formato solo con una serie.");
    if ((calidad !== undefined || imagenPptx !== undefined || transicion !== undefined) && !formato) {
      throw Error("Usa calidad, imagenPptx y transicion junto con formato en una serie.");
    }
    const images = await readLocalImages(imagenes);
    if (isSeries) {
      return result(await composeSeriesWithDeck(payload, {
        output: directorio, update: Boolean(actualizar), images, slides: laminas, deckFormat: formato,
        quality: calidad, pptxImageFormat: imagenPptx, transition: transicion,
      }));
    }
    return resultWithPreview(await writeComposition(payload, {
      output: directorio, update: Boolean(actualizar), includePreview: true, images,
    }));
  });

  register("qroma_presentar", {
    description: "Reúne archivos .qroma locales (desde una carpeta o una lista explícita de hasta 100 archivos, ideal para unir varias tandas de más de 12 láminas) y los exporta en un solo PDF y/o PowerPoint (.pptx) sin pasar por el navegador. Renderiza una lámina a la vez y escribe de forma atómica. Usa directorio para leer todos los .qroma de una carpeta, o archivos para indicar rutas exactas de distintas carpetas.",
    inputSchema: z.strictObject({
      directorio: z.string().min(1).optional().describe("Carpeta existente que contiene los archivos .qroma a unir (ignora subcarpetas y temporales)."),
      archivos: z.array(z.string().min(1)).min(1).max(100).optional().describe("Lista explícita de rutas locales a archivos .qroma (útil para juntar tandas guardadas en carpetas distintas)."),
      formato: z.enum(["pdf", "pptx", "ambos"]).describe("Formato de salida: pdf, pptx o ambos."),
      titulo: z.string().trim().min(1).max(120).optional().describe("Nombre de la presentación y del archivo generado. Si se omite, usa el series.name común o el nombre de la carpeta."),
      salida: z.string().min(1).optional().describe("Opcional: carpeta existente donde guardar el PDF/PPTX. Omítelo por defecto (con directorio guarda en esa misma carpeta; con archivos crea una subcarpeta en Descargas del sistema con respaldo en temporal) y pásalo solo si el usuario pidió otra ruta."),
      calidad: z.number().int().min(60).max(100).optional().describe("Calidad JPEG en porcentaje (60 a 100, defecto 92) para PDF y PowerPoint en modo jpeg."),
      imagenPptx: z.enum(["jpeg", "png"]).optional().describe("Formato de imagen incrustada en PowerPoint: jpeg (ligero, defecto) o png (sin pérdida)."),
      transicion: z.enum(["none", "fade", "push", "wipe"]).optional().describe("Transición OOXML opcional entre diapositivas PowerPoint: none (defecto), fade, push o wipe."),
      orden: z.enum(["auto", "serie", "archivo", "explicito"]).optional().describe("Orden de las láminas: auto (por series.order si comparten serie; si no, explicito con archivos o nombre natural con directorio), serie, archivo o explicito."),
    }),
    annotations: { destructiveHint: false, openWorldHint: false },
  }, async ({ directorio, archivos, formato, titulo, salida, calidad, imagenPptx, transicion, orden }) => {
    return result(await exportDeckFromQromaFiles({
      directory: directorio,
      files: archivos,
      format: formato,
      title: titulo,
      output: salida,
      quality: calidad,
      pptxImageFormat: imagenPptx,
      transition: transicion,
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
