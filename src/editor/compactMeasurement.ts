/** Variante de una capa medida sin la lista `text.words` cuando se solicita el modo compacto. */
type CompactLayer<TLayer extends { text?: { words?: unknown } & Record<string, unknown> }> =
  Omit<TLayer, "text"> & (
    TLayer["text"] extends undefined
      ? { text?: undefined }
      : { text?: Omit<NonNullable<TLayer["text"]>, "words"> }
  );

/**
 * Reordena las propiedades de un informe de medición para que `warnings` aparezca siempre primero en el JSON.
 * Así, aunque un cliente recorte una respuesta larga, los avisos se leen antes que el listado de capas.
 */
export function orderMeasurementReport<TReport extends { warnings: readonly unknown[] }>(
  report: TReport,
): TReport {
  const { warnings, ...rest } = report;
  return { warnings, ...rest } as TReport;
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
    preview?: string;
  },
>(report: TReport) {
  return {
    warnings: report.warnings,
    name: report.name,
    width: report.width,
    height: report.height,
    safeArea: report.safeArea,
    layerCount: report.layers.length,
    ...(report.preview ? { preview: report.preview } : {}),
  };
}
