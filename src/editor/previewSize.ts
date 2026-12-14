// Límites de la miniatura PNG que revisan los agentes: priorizan leer texto pequeño en formatos altos
// (como infografías o historias 1080×1920 -> 720×1280) manteniendo el peso total por debajo de ~0.92 MP.
export const maxPreviewSide = 1440;
export const maxPreviewPixels = 921_600;

/**
 * Calcula las dimensiones en píxeles de la miniatura PNG para revisión visual.
 * Limita tanto el lado largo (`maxPreviewSide`) como el área total (`maxPreviewPixels`) sin agrandar
 * nunca diseños pequeños, conservando así texto legible en lienzos verticales largos y horizontales anchos.
 */
export function previewDimensions(width: number, height: number): { width: number; height: number } {
  const safeWidth = Number.isFinite(width) && width > 0 ? Math.max(1, Math.round(width)) : 1;
  const safeHeight = Number.isFinite(height) && height > 0 ? Math.max(1, Math.round(height)) : 1;
  // El factor por área evita que un formato 9:16 quede demasiado angosto al limitar solo el lado mayor.
  const bySide = maxPreviewSide / Math.max(safeWidth, safeHeight);
  const byArea = Math.sqrt(maxPreviewPixels / (safeWidth * safeHeight));
  const ratio = Math.min(1, bySide, byArea);
  return {
    width: Math.max(1, Math.round(safeWidth * ratio)),
    height: Math.max(1, Math.round(safeHeight * ratio)),
  };
}
