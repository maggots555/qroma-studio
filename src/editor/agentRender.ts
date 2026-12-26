import { compose, compositionCatalog } from "./agentComposition";
import type { TemplateDocument } from "./model";
import { documentSeriesSchema, type DocumentSeries } from "./documentSeries";
import { seriesDeckBaseName } from "./exportDeck";
import { exportQualityLimits } from "./exportFormat";
import { renderExportImage, renderExportPngAndJpeg } from "./exportImage";
import { buildSlidesPdf } from "./exportPdf";
import { buildSlidesPptx, type PptxImageFormat, type PptxTransition } from "./exportPptx";
import { measurePhrase, type PhraseMeasure } from "./textMeasure";
import { openAgentArchive } from "./agentArchive";
import { stageAgentImages, type AgentImageSource } from "./agentImages";
import { measureDocument } from "./agentMeasurement";
import { recipeAuditWarnings } from "./recipeAudit";
import {
  compactMeasurementReport, countWarningsBySeverity, filterPaletteWarnings, orderMeasurementReport,
  warningsOnlyMeasurementReport,
} from "./compactMeasurement";
import { compactCatalogImages, compactCatalogSchema, compactCatalogStyles } from "./compactCatalog";
import { cutoutContentSpecOf } from "./cutoutContentBox";
import {
  applyCatalogPhotoLimit, compactPhotoTagsThreshold, filterCompactSchemaOperations, filterFullSchemaOperations,
  validateCatalogQueryFilters,
} from "./catalogFilters";
import { previewDimensions } from "./previewSize";
import { libraryPhoto, photoCard, photoCardMap, photoThumbnail, type PhotoCard } from "./assetCard";
import { renderContactSheet, renderSeriesContactSheet, renderSeriesStripSheet, type ContactSheetEntry, type SeriesContactEntry } from "./contactSheet";
import { describeResource } from "./resourcePreview";
import { renderPNG, surface } from "./Scene";
import { safeAreaForDocument } from "./safeArea";
import { assets, pack } from "./storage";
import { photoMetadataOf } from "./garabatoMetadata";
import {
  filterCatalogImagesByCategory,
  filterCatalogImagesByQuery,
  photoCategoryCounts,
  type PhotoCatalogCategory,
} from "./photoCatalogFilter";
import { supportedSymbolsCatalog } from "./glyphSupport";
import { formatSeriesSlideError } from "./recipeErrorContext";
import { expandSeriesRecipe, formatAggregatedSeriesErrors, resolveSeriesPanoramicPalettes, resolveSeriesSlideExtendedColors, selectSeriesSlides, seriesWantsStripPreview } from "./seriesComposition";
export { compositionCatalog } from "./agentComposition";
export { compareArchives } from "./agentComparison";
export { inspectAgentImages } from "./agentImageInspect";

/**
 * Aplica el nivel de detalle solicitado al informe de medición, garantizando que `warnings` vaya primero
 * tanto en MCP como en el chat BYOK del navegador.
 */
function formatMeasurementOutput(
  report: Awaited<ReturnType<typeof measureDocument>>,
  warnings: Awaited<ReturnType<typeof measureDocument>>["warnings"],
  preview: string | undefined,
  compact: boolean,
  warningsOnly: boolean,
  noPalette = false,
) {
  const visibleWarnings = noPalette ? filterPaletteWarnings(warnings) : warnings;
  const full = orderMeasurementReport({ ...report, warnings: visibleWarnings, ...(preview && { preview }) });
  if (warningsOnly) return warningsOnlyMeasurementReport(full);
  return compact ? compactMeasurementReport(full) : full;
}

/** Aplica una receta con sus imágenes y devuelve las medidas junto con las claves que conserva el origen. */
export async function measureComposition(
  input: unknown,
  archiveUrl?: string,
  includePreview = false,
  imageSources: readonly AgentImageSource[] = [],
  compact = false,
  warningsOnly = false,
  noPalette = false,
) {
  const archive = archiveUrl ? await openAgentArchive(archiveUrl, true) : undefined;
  // Se toman las claves antes de componer porque las capas nuevas reciben un id distinto por llamada.
  const originalLayerIds = archive && new Set(archive.doc.layers.map(({ id }) => id));
  const doc = await compose(input, archive, await stageAgentImages(imageSources, archive));
  const report = await measureDocument(doc, originalLayerIds);
  // Los avisos de receta nombran la capa ya compuesta. No impiden exportar: informan, como el texto recortado.
  const warnings = [...report.warnings, ...await recipeAuditWarnings(input, doc)];
  const preview = includePreview ? await previewOf(await renderPNG(doc)) : undefined;
  return formatMeasurementOutput(report, warnings, preview, compact, warningsOnly, noPalette);
}

// Son las secciones consultables por Gemini y el MCP. Todas salen del catálogo del editor.
const catalogParts = ["plantillas", "fotos", "formas", "fuentes", "esquema"] as const;
export type CatalogPart = (typeof catalogParts)[number];
// Un anuncio pide logo, fotos e iconos. Ocho fichas caben en una llamada y siguen siendo un JSON corto.
const minResourceBatch = 2;
const maxResourceBatch = 8;

/**
 * Entrega secciones del catálogo, una plantilla, una ficha o varias fichas.
 * Reutiliza las fichas de foto que el dibujante ya calculó y admite filtrar `fotos` por `category` y `query` (`buscar`).
 * Con `compact: true`, reduce el JSON de `fotos`, `formas` y `esquema` omitiendo fichas de píxeles,
 * agrupando estilos por familia y resumiendo el esquema de operaciones.
 * Con `resources` e `includePreview: true`, adjunta una sola hoja de contacto PNG etiquetada con cada `id`.
 */
export async function agentCatalog({
  id, resource, resources, part, parts, category, query, limit, operations, compact = false, includePreview = false, cards,
}: {
  id?: string;
  resource?: string;
  resources?: string[];
  part?: CatalogPart;
  parts?: CatalogPart[];
  category?: PhotoCatalogCategory;
  query?: string;
  limit?: number;
  operations?: string[];
  compact?: boolean;
  includePreview?: boolean;
  cards?: Record<string, PhotoCard> | null;
}) {
  const { query: normalizedQuery, limit: normalizedLimit, operations: normalizedOperations } =
    validateCatalogQueryFilters({ id, resource, resources, part, parts, category, query, limit, operations, compact });
  if (resources !== undefined && (resource !== undefined || part !== undefined || parts !== undefined || id !== undefined)) {
    throw Error("Usa recursos por separado de recurso, parte, partes e id.");
  }
  // El lote exige ids distintos. Una sola ficha sigue el camino de recurso, que sí puede traer miniatura.
  if (resources !== undefined && (!Array.isArray(resources) || resources.length < minResourceBatch || resources.length > maxResourceBatch
    || new Set(resources).size !== resources.length || resources.some((item) => typeof item !== "string" || !item))) {
    throw Error("Elige de dos a ocho recursos distintos.");
  }
  if (part && (id || resource)) throw Error("No combines parte con id o recurso.");
  if (parts !== undefined && (part !== undefined || id !== undefined || resource !== undefined)) {
    throw Error("Usa partes por separado de parte, id y recurso.");
  }
  // Pide secciones distintas y reconocidas para que el resultado tenga exactamente las entradas solicitadas.
  if (parts !== undefined && (!Array.isArray(parts) || parts.length < 2 || parts.length > catalogParts.length ||
    new Set(parts).size !== parts.length || parts.some((section) => !catalogParts.includes(section)))) {
    throw Error("Elige de dos a cinco secciones distintas del catálogo.");
  }
  if (part && !catalogParts.includes(part)) throw Error("La parte del catálogo no existe.");
  if (resources) {
    const fichas: Record<string, unknown> = {};
    const nextCards = { ...cards };
    const sheetEntries: ContactSheetEntry[] = [];
    for (const item of resources) {
      const photo = libraryPhoto(item);
      if (!photo) {
        // Logo, gráfico y forma usan la misma ficha que una consulta suelta; la miniatura se reúne en la hoja de contacto.
        const described = await describeResource(item, includePreview);
        if ("preview" in described && typeof described.preview === "string") {
          const { preview, ...card } = described;
          fichas[item] = card;
          sheetEntries.push({ id: item, preview });
        } else {
          fichas[item] = described;
        }
        continue;
      }
      const card = await photoCard(item);
      const meta = photoMetadataOf(item);
      const contentSpec = cutoutContentSpecOf(item);
      nextCards[item] = card;
      fichas[item] = {
        id: item, label: photo.label, kind: "photo" as const,
        ...(meta && { facing: meta.facing, tags: [...meta.tags] }),
        ...card,
        ...(contentSpec && { contentBox: contentSpec.contentBox }),
        ...(contentSpec?.contentZones && { contentZones: contentSpec.contentZones }),
      };
      if (includePreview) {
        sheetEntries.push({ id: item, preview: await photoThumbnail(item) });
      }
    }
    const preview = includePreview && sheetEntries.length ? await renderContactSheet(sheetEntries) : undefined;
    return { recursos: fichas, ...(preview && { preview }), cards: nextCards };
  }
  if (resource) {
    const photo = libraryPhoto(resource);
    // La foto conserva su ficha de fondo y encuadre. Logo, gráfico y forma salen del mismo catálogo, no de un segundo dibujo.
    if (!photo) return describeResource(resource, includePreview);
    const card = await photoCard(resource);
    const meta = photoMetadataOf(resource);
    const contentSpec = cutoutContentSpecOf(resource);
    const preview = includePreview ? await photoThumbnail(resource) : undefined;
    return {
      id: resource, label: photo.label, kind: "photo" as const,
      ...(meta && { facing: meta.facing, tags: [...meta.tags] }),
      ...card,
      ...(contentSpec && { contentBox: contentSpec.contentBox }),
      ...(contentSpec?.contentZones && { contentZones: contentSpec.contentZones }),
      ...(preview && { preview }),
      cards: { ...cards, [resource]: card },
    };
  }
  if (id !== undefined) return compositionCatalog(id);
  const catalog = compositionCatalog();
  if (!catalog.images) throw Error("El catálogo no devolvió las secciones pedidas.");
  const requested = parts ?? (part ? [part] : []);
  // Si se pidió categoría o búsqueda, filtra antes de abrir las fotos para ahorrar tiempo de lectura y tamaño de JSON.
  const byCategory = category ? filterCatalogImagesByCategory(catalog.images, category) : catalog.images;
  const matchedImages = normalizedQuery ? filterCatalogImagesByQuery(byCategory, normalizedQuery) : byCategory;
  const { images: selectedImages, total: totalMatchedImages, truncated: photosTruncated } =
    applyCatalogPhotoLimit(matchedImages, normalizedLimit);
  // Abrir las fotos del catálogo instalado es el paso caro. En modo compacto se omite esa lectura y se devuelven solo datos ligeros.
  const nextCards = !compact && (!requested.length || requested.includes("fotos"))
    ? await photoCardMap(
      selectedImages.flatMap((image) => image.kind === "photo" && libraryPhoto(image.id) ? [image.id] : []),
      cards ?? {},
    )
    : undefined;
  // En listados generales grandes sin `buscar` (> 20 fotos) omite `tags` para mantener el catálogo compacto bajo 10 KB.
  const omitCompactTags = !normalizedQuery && selectedImages.length > compactPhotoTagsThreshold;
  const images = compact
    ? compactCatalogImages(selectedImages, { omitTags: omitCompactTags })
    : nextCards
      ? selectedImages.map((image) => image.kind === "photo" && nextCards[image.id] ? { ...image, ...nextCards[image.id] } : image)
      : selectedImages;
  const categories = photoCategoryCounts();
  const styles = compact ? compactCatalogStyles(catalog.styles) : catalog.styles;
  const baseSchema = compact ? compactCatalogSchema(catalog.schema) : catalog.schema;
  const schema = normalizedOperations
    ? (compact
      ? filterCompactSchemaOperations(baseSchema as ReturnType<typeof compactCatalogSchema>, normalizedOperations)
      : filterFullSchemaOperations(baseSchema, normalizedOperations))
    : baseSchema;
  const symbols = supportedSymbolsCatalog(compact);
  // Cada sección conserva la estructura que tenía al pedirse por separado; compacto añade solo la marca y la nota guía.
  const sections = {
    plantillas: { parte: "plantillas", templates: catalog.templates },
    fuentes: { parte: "fuentes", fonts: catalog.fonts, italicFonts: catalog.italicFonts, symbols },
    formas: { parte: "formas", ...(compact && { compact: true }), styles },
    esquema: { parte: "esquema", ...(compact && { compact: true }), schema },
    fotos: {
      parte: "fotos",
      ...(compact && {
        compact: true,
        note: "facing omitido=front; usa recurso/recursos con vistaPrevia.",
      }),
      ...(category && { category }),
      ...(normalizedQuery && { query: normalizedQuery }),
      ...(photosTruncated && { total: totalMatchedImages, truncated: true }),
      categories,
      images,
    },
  };
  const payload = parts ? { partes: Object.fromEntries(parts.map((section) => [section, sections[section]])) }
    : part ? sections[part] : {
      ...catalog, symbols, ...(compact && { compact: true }), ...(category && { category }),
      ...(normalizedQuery && { query: normalizedQuery }),
      ...(photosTruncated && { total: totalMatchedImages, truncated: true }),
      categories, images, styles, schema,
    };
  return nextCards ? { ...payload, cards: nextCards } : payload;
}

/** Mide una frase sin crear un anuncio ni escribir archivos. */
export async function measureTextPhrase(input: PhraseMeasure) {
  return measurePhrase(input);
}

/**
 * Devuelve una miniatura PNG adaptada al formato del diseño (hasta 1440 px de lado y ~0.92 MP)
 * para que el agente pueda leer texto pequeño incluso en formatos verticales largos como 1080×1920.
 */
async function previewOf(png: Blob) {
  const image = await createImageBitmap(png);
  try {
    // Solo la miniatura cambia de tamaño. La descarga conserva las medidas originales de la receta.
    const size = previewDimensions(image.width, image.height);
    const canvas = surface(size.width, size.height);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
  } finally {
    image.close();
  }
}

/** Inspecciona el archivo tal como llegó y solo prepara imágenes para el lienzo si se pide miniatura. */
export async function inspectArchive(url: string, includePreview: boolean) {
  const { doc, embeddedIds } = await openAgentArchive(url, includePreview);
  const preview = includePreview ? await previewOf(await renderPNG(doc)) : undefined;
  return { ...doc, safeArea: safeAreaForDocument(doc) ?? null, embeddedAssetIds: [...embeddedIds], preview };
}

/**
 * Convierte un Blob binario (ZIP `.qroma` o imagen PNG) en texto base64 puro dentro de Chromium.
 * Evita disparar descargas `<a download>` del navegador, que Chromium bloquea tras 10 archivos en la misma pestaña.
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(Error("No se pudieron leer los bytes exportados del diseño."));
        return;
      }
      // `readAsDataURL` devuelve `data:<mime>;base64,<datos>`; conservamos solo los datos en base64.
      const commaIndex = reader.result.indexOf(",");
      resolve(commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result);
    };
    reader.onerror = () => reject(Error("No se pudieron convertir los archivos exportados a base64."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Dibuja con las imágenes de la llamada, empaqueta la copia editable y devuelve ambos archivos en base64
 * para que Node los escriba directamente en disco sin depender del límite de descargas de Chromium.
 * Si se pasa `series`, guarda el vínculo dentro del documento para agruparlo en la Biblioteca.
 * Si `includeJpeg` es true, obtiene PNG y JPEG desde un único renderizado de Konva para armar PDF/PPTX sin re-renderizar.
 */
export async function renderComposition(
  input: unknown, includePreview: boolean, archiveUrl?: string, generatedWithAi = false,
  imageSources: readonly AgentImageSource[] = [],
  series?: DocumentSeries,
  includeJpeg = false,
  quality = exportQualityLimits.default,
) {
  const archive = archiveUrl ? await openAgentArchive(archiveUrl, true) : undefined;
  const doc = await compose(input, archive, await stageAgentImages(imageSources, archive));
  // El servicio que aplica la receta conoce su origen. La marca viaja junto con el documento en el ZIP.
  if (generatedWithAi) doc.origin = "ai";
  if (series) doc.series = documentSeriesSchema.parse(series);
  // Prepara ambos archivos antes de entregar bytes para que una receta inválida no deje un diseño a medias.
  const qroma = await pack(doc);
  let png: Blob;
  let jpeg: Blob | undefined;
  if (includeJpeg) {
    const rendered = await renderExportPngAndJpeg(doc, quality);
    png = rendered.png;
    jpeg = rendered.jpeg;
  } else {
    png = await renderPNG(doc);
  }
  const preview = includePreview ? await previewOf(png) : undefined;
  const [qromaBase64, pngBase64, jpegBase64] = await Promise.all([
    blobToBase64(qroma),
    blobToBase64(png),
    jpeg ? blobToBase64(jpeg) : Promise.resolve(undefined),
  ]);
  return { name: doc.name, width: doc.width, height: doc.height, ...(doc.notes && { notes: doc.notes }), preview, qromaBase64, pngBase64, jpegBase64 };
}

/** Decodifica base64 a `Uint8Array` dentro del navegador para empaquetar PDF o PPTX sin re-renderizar. */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Abre un `.qroma`, extrae sus metadatos de serie y renderiza únicamente las imágenes solicitadas
 * (JPEG y/o PNG) en una sola pasada de Konva. Al terminar limpia sus recursos temporales de IndexedDB
 * para permitir exportar decenas de láminas en la misma sesión de Chromium sin fugas de memoria.
 */
export async function renderArchiveDeckSlide(
  archiveUrl: string,
  options: {
    needJpeg?: boolean;
    needPng?: boolean;
    quality?: number;
  } = {},
) {
  const needJpeg = options.needJpeg ?? true;
  const needPng = options.needPng ?? false;
  const quality = options.quality ?? exportQualityLimits.default;
  const archive = await openAgentArchive(archiveUrl, true);
  try {
    const doc = archive.doc;
    let jpegBlob: Blob | undefined;
    let pngBlob: Blob | undefined;
    if (needJpeg && needPng) {
      const both = await renderExportPngAndJpeg(doc, quality);
      jpegBlob = both.jpeg;
      pngBlob = both.png;
    } else if (needJpeg) {
      jpegBlob = await renderExportImage(doc, "jpeg", quality);
    } else if (needPng) {
      pngBlob = await renderExportImage(doc, "png");
    }
    const [jpegBase64, pngBase64] = await Promise.all([
      jpegBlob ? blobToBase64(jpegBlob) : Promise.resolve(undefined),
      pngBlob ? blobToBase64(pngBlob) : Promise.resolve(undefined),
    ]);
    return {
      name: doc.name,
      width: doc.width,
      height: doc.height,
      createdAt: doc.createdAt,
      series: doc.series,
      ...(doc.notes && { notes: doc.notes }),
      jpegBase64,
      pngBase64,
    };
  } finally {
    // Libera los blobs temporales del archivo en el IndexedDB aislado de esta página.
    for (const id of archive.embeddedIds) {
      await assets.remove?.(id).catch(() => {});
    }
  }
}

/**
 * Empaqueta PDF o PowerPoint (`.pptx`) a partir de imágenes ya renderizadas en la misma pasada,
 * evitando volver a componer o dibujar la serie en Chromium.
 */
export async function packSeriesDeck(
  slides: readonly { jpegBase64?: string; pngBase64?: string; width: number; height: number; name?: string; notes?: string }[],
  format: "pdf" | "pptx",
  title: string,
  selectedSlides?: readonly number[],
  totalSlides?: number,
  pptxImageFormat: PptxImageFormat = "jpeg",
  transition: PptxTransition = "none",
) {
  const bytes = format === "pdf"
    ? buildSlidesPdf(
        slides.map((s, idx) => {
          if (!s.jpegBase64) throw Error(`Falta imagen JPEG para la lámina ${idx + 1} del PDF.`);
          return { jpeg: base64ToBytes(s.jpegBase64), width: s.width, height: s.height, name: s.name };
        }),
        title,
      )
    : buildSlidesPptx(
        slides.map((s, idx) => {
          const raw = pptxImageFormat === "png" ? s.pngBase64 : s.jpegBase64;
          if (!raw) throw Error(`Falta imagen ${pptxImageFormat.toUpperCase()} para la lámina ${idx + 1} de PowerPoint.`);
          return {
            image: base64ToBytes(raw),
            format: pptxImageFormat,
            width: s.width,
            height: s.height,
            name: s.name,
            ...(s.notes && { notes: s.notes }),
            ...(transition !== "none" && { transition }),
          };
        }),
        title,
      );
  const baseName = seriesDeckBaseName(title, selectedSlides, totalSlides);
  const mime = format === "pdf"
    ? "application/pdf"
    : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const base64 = await blobToBase64(new Blob([new Uint8Array(bytes)], { type: mime }));
  return { fileName: `${baseName}.${format}`, base64 };
}

/**
 * Evalúa una receta directamente en el navegador sobre el documento abierto y el Brand Kit local.
 * Devuelve las cajas, renglones, avisos y, si se solicita, una miniatura PNG en base64.
 */
export async function measureInBrowser(
  input: unknown,
  currentDoc?: TemplateDocument,
  includePreview = false,
  compact = false,
  warningsOnly = false,
  noPalette = false,
) {
  const originalLayerIds = currentDoc && new Set(currentDoc.layers.map(({ id }) => id));
  const doc = await compose(input, undefined, undefined, currentDoc);
  const report = await measureDocument(doc, originalLayerIds);
  const warnings = [...report.warnings, ...await recipeAuditWarnings(input, doc)];
  const preview = includePreview ? await previewOf(await renderPNG(doc)) : undefined;
  return formatMeasurementOutput(report, warnings, preview, compact, warningsOnly, noPalette);
}

/**
 * Compone la receta final directamente en el navegador sin descargar archivos ni usar servidor.
 * Devuelve el documento editable, el paquete .qroma en bytes y la miniatura PNG en base64.
 */
export async function composeInBrowser(
  input: unknown,
  currentDoc?: TemplateDocument,
) {
  const doc = await compose(input, undefined, undefined, currentDoc);
  doc.origin = "ai";
  const png = await renderPNG(doc);
  const preview = await previewOf(png);
  const archive = await pack(doc);
  return { doc, preview, archive };
}

/**
 * Expande una receta de serie (`base`, `palette`, `shared`, `slides`) en recetas individuales listas
 * para medir o componer con el mismo motor sin repetir las capas comunes en cada lámina.
 * Si se indica `onlySlides` (números desde 1), filtra conservando el índice y slug originales.
 */
export function expandSeries(input: unknown, onlySlides?: readonly number[]) {
  return selectSeriesSlides(expandSeriesRecipe(input), onlySlides);
}

/**
 * Mide las láminas de una serie dentro de la misma sesión de navegador (todas o solo `onlySlides`).
 * Reutiliza el archivo de origen y las imágenes locales una sola vez y, si `includePreview` es true,
 * adjunta una sola hoja de contacto PNG con las láminas medidas etiquetadas en orden.
 */
export async function measureSeries(
  input: unknown,
  archiveUrl?: string,
  includePreview = false,
  imageSources: readonly AgentImageSource[] = [],
  compact = false,
  warningsOnly = false,
  onlySlides?: readonly number[],
  noPalette = false,
) {
  const expanded = selectSeriesSlides(expandSeriesRecipe(input), onlySlides);
  // Calcula las uniones y extensiones de paleta desde la serie completa para que `laminas: [n]` las respete.
  const panoramicPalettes = resolveSeriesPanoramicPalettes(input);
  const slideExtendedColors = resolveSeriesSlideExtendedColors(input);
  const stripPreview = seriesWantsStripPreview(input);
  // Carga también las imágenes del .qroma de origen para que contraste, opaqueBounds y clear-light midan igual que en una sola receta.
  const archive = archiveUrl ? await openAgentArchive(archiveUrl, true) : undefined;
  const originalLayerIds = archive && new Set(archive.doc.layers.map(({ id }) => id));
  const localIds = await stageAgentImages(imageSources, archive);
  const slides = [], sheetEntries: SeriesContactEntry[] = [], composeErrors: string[] = [];
  // Compone y valida todas las láminas antes de medir o renderizar vistas previas para no desperdiciar PNG si otra lámina falla.
  const composedDocs: Array<{ item: (typeof expanded)[number]; doc: TemplateDocument }> = [];
  for (const item of expanded) {
    try {
      composedDocs.push({ item, doc: await compose(item.recipe, archive, localIds) });
    } catch (error) {
      composeErrors.push(formatSeriesSlideError(item.index + 1, item.name, error, item.sharedCount));
    }
  }
  if (composeErrors.length) throw Error(formatAggregatedSeriesErrors(composeErrors));
  let totalWarnings = 0, totalIssues = 0, totalInfo = 0, slideWidth = 1080, slideHeight = 1080;
  for (const { item, doc } of composedDocs) {
    slideWidth = doc.width; slideHeight = doc.height;
    let report: Awaited<ReturnType<typeof measureDocument>>;
    let warnings: Awaited<ReturnType<typeof measureDocument>>["warnings"];
    try {
      report = await measureDocument(doc, originalLayerIds, {
        layerPaletteOverrides: panoramicPalettes.get(item.index),
        extendedColors: slideExtendedColors.get(item.index),
      });
      warnings = [...report.warnings, ...await recipeAuditWarnings(item.recipe, doc)];
    } catch (error) {
      composeErrors.push(formatSeriesSlideError(item.index + 1, item.name, error, item.sharedCount));
      continue;
    }
    const visibleWarnings = noPalette ? filterPaletteWarnings(warnings) : warnings;
    const counts = countWarningsBySeverity(visibleWarnings);
    totalWarnings += counts.total; totalIssues += counts.issueCount; totalInfo += counts.infoCount;
    if (includePreview && !composeErrors.length) {
      sheetEntries.push({
        label: `${String(item.index + 1).padStart(2, "0")} · ${doc.name}`,
        preview: await previewOf(await renderPNG(doc)),
        warningCount: counts.total, issueCount: counts.issueCount, infoCount: counts.infoCount,
      });
    }
    const formatted = formatMeasurementOutput(report, visibleWarnings, undefined, compact, warningsOnly, false);
    slides.push({ index: item.index + 1, slug: item.slug, issueCount: counts.issueCount, infoCount: counts.infoCount, ...formatted });
  }
  if (composeErrors.length) throw Error(formatAggregatedSeriesErrors(composeErrors));
  // Cuando solo se mide una lámina (ej. laminas: [4]), entrega su vista previa nítida completa en vez de encogerla a una celda de hoja de contacto.
  const preview = includePreview
    ? sheetEntries.length === 1
      ? sheetEntries[0].preview
      : stripPreview
        ? await renderSeriesStripSheet(sheetEntries, slideWidth, slideHeight)
        : await renderSeriesContactSheet(sheetEntries, slideWidth, slideHeight)
    : undefined;
  return { count: slides.length, totalWarnings, totalIssues, totalInfo, slides, ...(preview ? { preview } : {}) };
}
