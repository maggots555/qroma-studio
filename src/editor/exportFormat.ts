/** Formatos de imagen descargables desde el navegador. */
export const exportFormats = ["png", "jpeg", "webp"] as const;
export type ExportFormat = (typeof exportFormats)[number];

/** Límites del deslizador de calidad en porcentaje para JPG y WebP. */
export const exportQualityLimits = { min: 60, max: 100, default: 92 } as const;

/** Metadatos de cada formato de exportación: etiqueta, tipo MIME, extensión y soporte de calidad. */
export const exportFormatMeta: Record<ExportFormat, {
  label: string;
  mime: string;
  extension: string;
  supportsQuality: boolean;
}> = {
  png: { label: "PNG", mime: "image/png", extension: "png", supportsQuality: false },
  jpeg: { label: "JPG", mime: "image/jpeg", extension: "jpg", supportsQuality: true },
  webp: { label: "WebP", mime: "image/webp", extension: "webp", supportsQuality: true },
};

/** Arma el nombre de archivo de salida usando el nombre del documento y la extensión del formato. */
export function exportFileName(docName: string, format: ExportFormat): string {
  return `${docName}.${exportFormatMeta[format].extension}`;
}

/** Convierte el porcentaje de calidad (60 a 100) en el factor 0..1 que acepta `canvas.toBlob`. */
export function normalizedExportQuality(percent: number): number {
  const clamped = Math.min(exportQualityLimits.max, Math.max(exportQualityLimits.min, Math.round(percent)));
  return clamped / 100;
}
