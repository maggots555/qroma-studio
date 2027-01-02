import { compose, compositionCatalog } from "./agentComposition";
import type { TemplateDocument } from "./model";
import type { DocumentSeries } from "./documentSeries";
import { createSeriesArchiveResolver, mergeRemasteredSlideMetadata, type SlideSeriesMergeOptions } from "./agentSeriesArchives";
import { exportFormatMeta, exportQualityLimits, type ExportFormat } from "./exportFormat";
import { renderExportFormats } from "./exportImage";
import type { MotionExportFormat } from "./exportMotion";
import { renderMotionBase64, type MotionAudioSource } from "./exportMotionBrowser";
import type { MotionVideoQuality } from "./motionVideoQuality";
import { extractDocumentPdfLinks } from "./pdfLinks";
import { estimateSeriesSpeakingTime, estimateSpeakingTime } from "./speakerNotes";
export { packSeriesDeck, renderArchiveDeckSlide } from "./deckPack";
export { renderArchiveSeriesMotion } from "./seriesMotionPack";
import { summarizeSeriesMotion } from "./motionWarnings";
import { renderMotionStoryboard, renderSeriesMotionStoryboard } from "./motionStoryboard";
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
  applyCatalogPhotoLimit, compactPhotoTagsThreshold, filterCatalogStylesByGroups,
  filterCompactSchemaOperations, filterFullSchemaOperations, validateCatalogQueryFilters,
} from "./catalogFilters";
import { previewDimensions } from "./previewSize";
import { libraryPhoto, photoCard, photoCardMap, photoThumbnail, type PhotoCard } from "./assetCard";
import { renderContactSheet, renderSeriesContactSheet, renderSeriesStripSheet, type ContactSheetEntry, type SeriesContactEntry } from "./contactSheet";
import { describeResource } from "./resourcePreview";
import { renderPNG, surface } from "./Scene";
import { formatLayoutGridSummary, layoutGridForDocument } from "./layoutGrid";
import { safeAreaForDocument } from "./safeArea";
import { assets, pack } from "./storage";
import { photoMetadataOf } from "./garabatoMetadata";
import { filterCatalogImagesByCategory, filterCatalogImagesByQuery, photoCategoryCounts, type PhotoCatalogCategory } from "./photoCatalogFilter";
import { supportedSymbolsCatalog } from "./glyphSupport";
import { formatSeriesSlideError } from "./recipeErrorContext";
import { expandSeriesRecipe, formatAggregatedSeriesErrors, resolveSeriesPanoramicPalettes, resolveSeriesSlideExtendedColors, selectSeriesSlides, seriesSharedLayerNames, seriesWantsStripPreview } from "./seriesComposition";
import { seriesArtDirectionWarnings } from "./seriesLayoutRhythm";
import { groupSharedPaletteWarnings } from "./seriesPaletteSummary";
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
  motionStoryboard?: string,
) {
  const visibleWarnings = noPalette ? filterPaletteWarnings(warnings) : warnings;
  const layoutGrid = formatLayoutGridSummary(layoutGridForDocument(report));
  const full = orderMeasurementReport({ ...report, layoutGrid, warnings: visibleWarnings, ...(preview && { preview }), ...(motionStoryboard && { motionStoryboard }) });
  if (warningsOnly) return warningsOnlyMeasurementReport(full);
  return compact ? compactMeasurementReport(full) : full;
}

/** Aplica una receta con sus imágenes y devuelve las medidas junto con las claves que conserva el origen. */
export async function measureComposition(
  input: unknown, archiveUrl?: string, includePreview = false, imageSources: readonly AgentImageSource[] = [],
  compact = false, warningsOnly = false, noPalette = false, includeMotionStoryboard = false,
) {
  const archive = archiveUrl ? await openAgentArchive(archiveUrl, true) : undefined;
  // Se toman las claves antes de componer porque las capas nuevas reciben un id distinto por llamada.
  const originalLayerIds = archive && new Set(archive.doc.layers.map(({ id }) => id));
  const doc = await compose(input, archive, await stageAgentImages(imageSources, archive));
  const report = await measureDocument(doc, originalLayerIds);
  // Los avisos de receta nombran la capa ya compuesta. No impiden exportar: informan, como el texto recortado.
  const warnings = [...report.warnings, ...await recipeAuditWarnings(input, doc)];
  const preview = includePreview ? await previewOf(await renderPNG(doc)) : undefined;
  const motionStoryboard = includeMotionStoryboard ? await renderMotionStoryboard(doc) : undefined;
  return formatMeasurementOutput(report, warnings, preview, compact, warningsOnly, noPalette, motionStoryboard);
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
  id, resource, resources, part, parts, category, query, limit, operations, groups, compact = false, includePreview = false, cards,
}: {
  id?: string; resource?: string; resources?: string[]; part?: CatalogPart; parts?: CatalogPart[];
  category?: PhotoCatalogCategory; query?: string; limit?: number; operations?: string[]; groups?: string[];
  compact?: boolean; includePreview?: boolean; cards?: Record<string, PhotoCard> | null;
}) {
  const { query: normalizedQuery, limit: normalizedLimit, operations: normalizedOperations, groups: normalizedGroups } =
    validateCatalogQueryFilters({ id, resource, resources, part, parts, category, query, limit, operations, groups, compact });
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
  const baseStyles = compact ? compactCatalogStyles(catalog.styles) : catalog.styles;
  const styles = normalizedGroups ? filterCatalogStylesByGroups(baseStyles, normalizedGroups, compact) : baseStyles;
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
  imageSources: readonly AgentImageSource[] = [], series?: DocumentSeries, includeJpeg = false,
  quality = exportQualityLimits.default, imageFormat: ExportFormat = "png",
  motionFormat?: MotionExportFormat, motionFps?: number, motionMaxDimension?: number, seriesMerge?: SlideSeriesMergeOptions, motionAudioSource?: MotionAudioSource, motionVideoQuality?: MotionVideoQuality,
) {
  const archive = archiveUrl ? await openAgentArchive(archiveUrl, true) : undefined;
  const doc = await compose(input, archive, await stageAgentImages(imageSources, archive));
  if (generatedWithAi) doc.origin = "ai";
  if (series) mergeRemasteredSlideMetadata(doc, series, archive?.doc, seriesMerge);
  const qroma = await pack(doc);
  const rendered = await renderExportFormats(doc, imageFormat, includeJpeg, quality);
  const preview = includePreview ? await previewOf(rendered.png ?? rendered.image) : undefined;
  const motionOutput = motionFormat
    ? await renderMotionBase64(doc, { format: motionFormat, fps: motionFps, maxDimension: motionMaxDimension, videoQuality: motionVideoQuality, audioSource: motionAudioSource })
    : undefined;
  const [qromaBase64, imageBase64, pngBase64, jpegBase64] = await Promise.all([
    blobToBase64(qroma),
    blobToBase64(rendered.image),
    rendered.png && rendered.png !== rendered.image ? blobToBase64(rendered.png) : Promise.resolve(undefined),
    rendered.jpeg ? blobToBase64(rendered.jpeg) : Promise.resolve(undefined),
  ]);
  const links = extractDocumentPdfLinks(doc);
  return {
    name: doc.name, width: doc.width, height: doc.height,
    ...(doc.series && { series: doc.series }),
    ...(doc.notes && { notes: doc.notes }), ...(links.length && { links }),
    preview, qromaBase64, imageBase64, imageExtension: exportFormatMeta[imageFormat].extension,
    pngBase64: imageFormat === "png" ? imageBase64 : pngBase64, jpegBase64,
    ...(motionOutput && motionOutput),
  };
}

/**
 * Evalúa una receta directamente en el navegador sobre el documento abierto y el Brand Kit local.
 * Devuelve las cajas, renglones, avisos y, si se solicita, miniatura PNG y/o storyboard de animación.
 * Limpia en `finally` las máscaras temporales de `op: "retouch"` para no dejar blobs huérfanos en IndexedDB.
 */
export async function measureInBrowser(
  input: unknown, currentDoc?: TemplateDocument, includePreview = false, compact = false,
  warningsOnly = false, noPalette = false, includeMotionStoryboard = false, signal?: AbortSignal,
) {
  const originalLayerIds = currentDoc && new Set(currentDoc.layers.map(({ id }) => id));
  const tempMasks = new Set<string>();
  try {
    const doc = await compose(input, undefined, undefined, currentDoc, { signal, trackMasks: tempMasks });
    const report = await measureDocument(doc, originalLayerIds);
    const warnings = [...report.warnings, ...await recipeAuditWarnings(input, doc)];
    const preview = includePreview ? await previewOf(await renderPNG(doc)) : undefined;
    const motionStoryboard = includeMotionStoryboard ? await renderMotionStoryboard(doc) : undefined;
    return formatMeasurementOutput(report, warnings, preview, compact, warningsOnly, noPalette, motionStoryboard);
  } finally {
    for (const maskId of tempMasks) await assets.remove?.(maskId).catch(() => {});
  }
}

/**
 * Compone la receta final directamente en el navegador sin descargar archivos ni usar servidor.
 * Devuelve el documento editable, el paquete .qroma en bytes y la miniatura PNG en base64.
 */
export async function composeInBrowser(
  input: unknown,
  currentDoc?: TemplateDocument,
  signal?: AbortSignal,
) {
  const doc = await compose(input, undefined, undefined, currentDoc, { signal });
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
  input: unknown, archiveUrl?: string, includePreview = false, imageSources: readonly AgentImageSource[] = [],
  compact = false, warningsOnly = false, onlySlides?: readonly number[], noPalette = false, slideArchiveUrls?: Record<string, string>,
  includeMotionStoryboard = false,
) {
  const expanded = selectSeriesSlides(expandSeriesRecipe(input), onlySlides);
  // Calcula las uniones y extensiones de paleta desde la serie completa para que `laminas: [n]` las respete.
  const panoramicPalettes = resolveSeriesPanoramicPalettes(input);
  const slideExtendedColors = resolveSeriesSlideExtendedColors(input);
  const sharedLayerNames = seriesSharedLayerNames(input);
  const stripPreview = seriesWantsStripPreview(input);
  // Registra primero las imágenes locales y luego abre cada .qroma único reservando esas claves para cero colisiones.
  const rootArchive = archiveUrl ? await openAgentArchive(archiveUrl, true) : undefined;
  const localIds = await stageAgentImages(imageSources, rootArchive);
  const resolveArchive = createSeriesArchiveResolver(archiveUrl, slideArchiveUrls, localIds);
  const sheetEntries: SeriesContactEntry[] = [], composeErrors: string[] = [];
  // Compone y valida todas las láminas antes de medir o renderizar vistas previas para no desperdiciar PNG si otra lámina falla.
  const composedDocs: Array<{ item: (typeof expanded)[number]; doc: TemplateDocument; originalLayerIds?: ReadonlySet<string> }> = [];
  for (const item of expanded) {
    try {
      const { archive, originalLayerIds } = await resolveArchive(item);
      const doc = await compose(item.recipe, archive, localIds);
      mergeRemasteredSlideMetadata(doc, item.series, archive?.doc, item.seriesMerge);
      composedDocs.push({ item, doc, originalLayerIds });
    } catch (error) {
      composeErrors.push(formatSeriesSlideError(item.index + 1, item.name, error, item.sharedCount));
    }
  }
  if (composeErrors.length) throw Error(formatAggregatedSeriesErrors(composeErrors));
  let slideWidth = 1080, slideHeight = 1080;
  const measuredSlides: Array<{
    item: (typeof expanded)[number]; doc: TemplateDocument;
    report: Awaited<ReturnType<typeof measureDocument>>; warnings: Awaited<ReturnType<typeof measureDocument>>["warnings"];
  }> = [];
  for (const { item, doc, originalLayerIds } of composedDocs) {
    slideWidth = doc.width; slideHeight = doc.height;
    try {
      const report = await measureDocument(doc, originalLayerIds, {
        layerPaletteOverrides: panoramicPalettes.get(item.index),
        extendedColors: slideExtendedColors.get(item.index),
        sharedLayerNames,
      });
      const rawWarnings = [...report.warnings, ...await recipeAuditWarnings(item.recipe, doc)];
      const warnings = noPalette ? filterPaletteWarnings(rawWarnings) : rawWarnings;
      measuredSlides.push({ item, doc, report, warnings });
    } catch (error) {
      composeErrors.push(formatSeriesSlideError(item.index + 1, item.name, error, item.sharedCount));
    }
  }
  if (composeErrors.length) throw Error(formatAggregatedSeriesErrors(composeErrors));
  // Agrupa los avisos repetidos de paleta originados en capas `shared` y detecta fotos fuera de tono en la serie.
  const grouped = groupSharedPaletteWarnings(
    measuredSlides.map((entry) => ({ index: entry.item.index + 1, warnings: entry.warnings })),
    sharedLayerNames,
  );
  const toneWarnings = seriesArtDirectionWarnings(
    measuredSlides.map((entry) => ({ index: entry.item.index + 1, doc: entry.doc, layers: entry.report.layers })),
  );
  const sharedWarnings = [...grouped.sharedWarnings, ...toneWarnings];
  const slides = [];
  let totalWarnings = sharedWarnings.length, totalIssues = 0, totalInfo = sharedWarnings.length;
  for (let pos = 0; pos < measuredSlides.length; pos += 1) {
    const { item, doc, report } = measuredSlides[pos];
    const visibleWarnings = grouped.slides[pos].warnings;
    const counts = countWarningsBySeverity(visibleWarnings);
    totalWarnings += counts.total; totalIssues += counts.issueCount; totalInfo += counts.infoCount;
    if (includePreview) {
      sheetEntries.push({
        label: `${String(item.index + 1).padStart(2, "0")} · ${doc.name}`,
        preview: await previewOf(await renderPNG(doc)),
        warningCount: counts.total, issueCount: counts.issueCount, infoCount: counts.infoCount,
      });
    }
    const formatted = formatMeasurementOutput(report, visibleWarnings, undefined, compact, warningsOnly, false);
    const slideSpeaking = estimateSpeakingTime(doc.notes);
    slides.push({
      index: item.index + 1,
      slug: item.slug,
      issueCount: counts.issueCount,
      infoCount: counts.infoCount,
      ...(slideSpeaking.words > 0 ? { speakingTime: slideSpeaking } : {}),
      ...formatted,
    });
  }
  const speakingTime = estimateSeriesSpeakingTime(composedDocs.map(({ doc }) => doc.notes));
  const motion = summarizeSeriesMotion(composedDocs.map(({ doc }) => ({ layers: doc.layers, groups: doc.groups, series: doc.series, motion: doc.motion })));
  const motionStoryboard = includeMotionStoryboard
    ? await renderSeriesMotionStoryboard(composedDocs.map(({ item, doc }) => ({ index: item.index + 1, doc })))
    : undefined;
  // Cuando solo se mide una lámina (ej. laminas: [4]), entrega su vista previa nítida completa en vez de encogerla a una celda de hoja de contacto.
  const preview = includePreview
    ? sheetEntries.length === 1
      ? sheetEntries[0].preview
      : stripPreview
        ? await renderSeriesStripSheet(sheetEntries, slideWidth, slideHeight)
        : await renderSeriesContactSheet(sheetEntries, slideWidth, slideHeight)
    : undefined;
  return {
    count: slides.length,
    totalWarnings,
    totalIssues,
    totalInfo,
    ...(sharedWarnings.length ? { sharedWarnings } : {}),
    ...(speakingTime.words > 0 ? { speakingTime } : {}),
    ...(motion ? { motion } : {}),
    slides,
    ...(preview ? { preview } : {}),
    ...(motionStoryboard ? { motionStoryboard } : {}),
  };
}
