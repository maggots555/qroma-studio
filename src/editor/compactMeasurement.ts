/** Variante de una capa medida sin la lista `text.words` cuando se solicita el modo compacto. */
type CompactLayer<TLayer extends { text?: { words?: unknown } & Record<string, unknown> }> =
  Omit<TLayer, "text"> & (
    TLayer["text"] extends undefined
      ? { text?: undefined }
      : { text?: Omit<NonNullable<TLayer["text"]>, "words"> }
  );

/**
 * Recorta el desglose palabra por palabra (`text.words`) de un informe de medición para reducir el JSON
 * cuando solo se necesitan cajas (`bounds`, `contentBox`, `opaqueBounds`), renglones (`lines`) y avisos.
 * Nunca elimina advertencias (`warnings`), márgenes de seguridad ni medidas de capa.
 */
export function compactMeasurementReport<
  TLayer extends { text?: { words?: unknown } & Record<string, unknown> },
  TReport extends { layers: readonly TLayer[] },
>(report: TReport): Omit<TReport, "layers"> & { layers: CompactLayer<TLayer>[] } {
  return {
    ...report,
    layers: report.layers.map((layer) => {
      if (!layer.text || !("words" in layer.text)) return layer as CompactLayer<TLayer>;
      // Conserva tipografía, tamaño dibujado, renglones y caja del bloque, omitiendo solo la lista de palabras.
      const { words: _omitted, ...compactText } = layer.text;
      return { ...layer, text: compactText } as CompactLayer<TLayer>;
    }),
  };
}
