/** Variante de una capa medida sin la lista `text.words` cuando se solicita el modo compacto. */
type CompactLayer<TLayer extends { text?: { words?: unknown } & Record<string, unknown> }> =
  Omit<TLayer, "text"> & (
    TLayer["text"] extends undefined
      ? { text?: undefined }
      : { text?: Omit<NonNullable<TLayer["text"]>, "words"> }
  );

/**
 * Reordena las propiedades de un informe de medición para que `warnings` aparezca siempre primero en el JSON,
 * y coloca dentro de `warnings` los avisos accionables antes que los informativos (`severity: "info"`).
 * Así, aunque un cliente recorte una respuesta larga, los fallos críticos se leen antes que las notas de paleta o las capas.
 */
export function orderMeasurementReport<TReport extends { warnings: readonly unknown[] }>(
  report: TReport,
): TReport {
  const { warnings, ...rest } = report;
  const sorted = sortWarningsBySeverity(warnings) as TReport["warnings"];
  return { warnings: sorted, ...rest } as TReport;
}

/**
 * Recorta el desglose palabra por palabra (`text.words`) de un informe de medición para reducir el JSON
 * cuando solo se necesitan cajas (`bounds`, `contentBox`, `opaqueBounds`), renglones (`lines`) y avisos.
 * Coloca `warnings` al principio y nunca elimina advertencias, márgenes de seguridad ni medidas de capa.
 */
export function compactMeasurementReport<
  TLayer extends { text?: { words?: unknown } & Record<string, unknown> },
  TReport extends { layers: readonly TLayer[]; warnings: readonly unknown[] },
>(report: TReport): Omit<TReport, "layers"> & { layers: CompactLayer<TLayer>[] } {
  const ordered = orderMeasurementReport(report);
  return {
    ...ordered,
    layers: ordered.layers.map((layer) => {
      if (!layer.text || !("words" in layer.text)) return layer as CompactLayer<TLayer>;
      // Conserva tipografía, tamaño dibujado, renglones y caja del bloque, omitiendo solo la lista de palabras.
      const { words: _omitted, ...compactText } = layer.text;
      return { ...layer, text: compactText } as CompactLayer<TLayer>;
    }),
  };
}

// Códigos informativos de guía visual que no implican texto ilegible, recortado ni fuera de margen.
const infoWarningCodes = new Set([
  "PALETTE_COLOR", "PALETTE_FONT", "CONTAINER_EMPTY_SPACE", "ORPHAN_WORD", "DETACHED_UNIT", "UNBALANCED_LINES",
  "LINE_GLYPH_COLLISION", "CUTOUT_CONTENT_OVERFLOW",
  "BUBBLE_OVERLAP", "BUBBLE_TEXT_EDGE", "CONNECTOR_CROSSING", "CONNECTOR_LABEL_TIGHT", "CUTOUT_TEXT_PROXIMITY", "DECORATION_OVERLAP", "DECORATION_BEHIND_TEXT",
  "PHOTO_HEAVY_CROP", "PHOTO_LOW_RES", "PHOTO_TONE_OUTLIER", "PHOTO_ZONE_CAMERA_CROP", "SERIES_LAYOUT_REPEAT", "CHART_REF_LINE_VALUE_OVERLAP", "CHART_VALUE_LABEL_OVERLAP", "CHART_CALLOUT_OVERLAP", "WAFFLE_NORMALIZED", "TIMELINE_TIGHT", "TABLE_TIGHT", "QR_DEFAULT_TEXT", "MOTION_HIDDEN_LAYER", "MOTION_NO_STAGGER", "MOTION_HOLD_TIGHT",
]);

// Códigos informativos exclusivos del acuerdo visual de paleta que pueden ocultarse con `sinPaleta: true`.
const paletteWarningCodes = new Set(["PALETTE_COLOR", "PALETTE_FONT"]);

/**
 * Indica si un aviso pertenece al acuerdo visual de paleta (`PALETTE_COLOR` o `PALETTE_FONT`).
 */
export function isPaletteWarning(warning: unknown): boolean {
  if (!warning || typeof warning !== "object") return false;
  return "code" in warning && typeof warning.code === "string" && paletteWarningCodes.has(warning.code);
}

/**
 * Devuelve una copia de `warnings` sin los avisos de paleta (`PALETTE_COLOR` y `PALETTE_FONT`),
 * conservando intactos todos los avisos críticos y el resto de notas informativas de maquetación.
 */
export function filterPaletteWarnings<TWarning>(warnings: readonly TWarning[]): TWarning[] {
  return warnings.filter((warning) => !isPaletteWarning(warning));
}

/**
 * Indica si un aviso de medición es informativo (paleta o espacio vacío de contenedor) en lugar de un
 * problema accionable de legibilidad, contraste, recorte, cobertura o zona segura.
 */
export function isInfoWarning(warning: unknown): boolean {
  if (!warning || typeof warning !== "object") return false;
  if ("severity" in warning && warning.severity === "info") return true;
  if ("code" in warning && typeof warning.code === "string") return infoWarningCodes.has(warning.code);
  return false;
}

/**
 * Devuelve una copia de `warnings` ubicando primero todos los avisos accionables (contraste, recorte,
 * texto encogido, cobertura o zona segura) y al final los informativos (paleta y espacio vacío),
 * conservando el orden relativo dentro de cada grupo.
 */
export function sortWarningsBySeverity<TWarning>(warnings: readonly TWarning[]): TWarning[] {
  const issues: TWarning[] = [];
  const info: TWarning[] = [];
  for (const warning of warnings) {
    if (isInfoWarning(warning)) info.push(warning);
    else issues.push(warning);
  }
  return [...issues, ...info];
}

/**
 * Separa el total de avisos en problemas accionables (`issueCount`) e informativos (`infoCount`).
 * Sirve para que resúmenes de serie y hojas de contacto resalten los fallos críticos sin taparlos con notas de paleta.
 */
export function countWarningsBySeverity(warnings: readonly unknown[]): {
  total: number;
  issueCount: number;
  infoCount: number;
} {
  let infoCount = 0;
  for (const warning of warnings) {
    if (isInfoWarning(warning)) infoCount += 1;
  }
  return {
    total: warnings.length,
    issueCount: warnings.length - infoCount,
    infoCount,
  };
}

/**
 * Resume un informe de medición al mínimo indispensable para iteraciones rápidas (`soloAvisos: true`).
 * Conserva `warnings` al principio, dimensiones, zona segura, número de capas y la miniatura si se pidió.
 */
export function warningsOnlyMeasurementReport<
  TWarnings extends readonly unknown[],
  TReport extends {
    name: string;
    width: number;
    height: number;
    safeArea: unknown;
    layers: readonly unknown[];
    warnings: TWarnings;
    motion?: unknown;
    preview?: string;
    motionStoryboard?: string;
  },
>(report: TReport) {
  return {
    warnings: report.warnings,
    name: report.name,
    width: report.width,
    height: report.height,
    safeArea: report.safeArea,
    layerCount: report.layers.length,
    ...(report.motion ? { motion: report.motion } : {}),
    ...(report.preview ? { preview: report.preview } : {}),
    ...(report.motionStoryboard ? { motionStoryboard: report.motionStoryboard } : {}),
  };
}
