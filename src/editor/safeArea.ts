/** Caja interior recomendada en píxeles del anuncio para texto, precios y logos. */
export type SafeArea = { x: number; y: number; width: number; height: number };

// Márgenes recomendados por Qroma, en píxeles del anuncio, para los formatos web, sociales, correo y panorámicos.
// Cada par se aplica a los dos bordes laterales y a los dos bordes verticales del tamaño indicado.
const marginsBySize = new Map([
  ["480x1200", { horizontal: 20, vertical: 48 }],
  ["1360x140", { horizontal: 40, vertical: 16 }],
  ["1360x180", { horizontal: 48, vertical: 20 }],
  ["1360x200", { horizontal: 56, vertical: 24 }],
  ["1080x1080", { horizontal: 48, vertical: 48 }],
  ["1080x1350", { horizontal: 48, vertical: 60 }],
  ["1080x1520", { horizontal: 54, vertical: 68 }],
  ["1080x1920", { horizontal: 54, vertical: 96 }],
  ["1200x628", { horizontal: 48, vertical: 32 }],
  ["1200x800", { horizontal: 48, vertical: 40 }],
  ["1200x450", { horizontal: 48, vertical: 28 }],
  ["1280x720", { horizontal: 56, vertical: 36 }],
  ["1600x900", { horizontal: 64, vertical: 48 }],
  ["1920x1080", { horizontal: 80, vertical: 54 }],
  ["600x200", { horizontal: 24, vertical: 16 }],
  ["400x120", { horizontal: 16, vertical: 12 }],
  ["300x250", { horizontal: 16, vertical: 16 }],
  ["728x90", { horizontal: 24, vertical: 12 }],
]);

// Debajo de este tamaño (miniaturas o piezas compactas sin formato estándar) no se impone un margen automático.
const minProportionalWidth = 640;
const minProportionalHeight = 450;
const minProportionalMargin = 16;
const maxProportionalMargin = 80;

/** Calcula un margen proporcional (~5 % por eje) para lienzos personalizados de al menos 640×450 px. */
function proportionalMargins(width: number, height: number) {
  if (width < minProportionalWidth || height < minProportionalHeight) return undefined;
  const clamp = (value: number) => Math.min(maxProportionalMargin, Math.max(minProportionalMargin, Math.round(value)));
  return { horizontal: clamp(width * 0.05), vertical: clamp(height * 0.05) };
}

/**
 * Devuelve la zona segura interior en píxeles para un formato reconocido o un margen proporcional
 * en tamaños personalizados de al menos 640×450 px. Devuelve undefined en lienzos compactos fuera de catálogo.
 */
export function safeAreaForDocument({ width, height }: { width: number; height: number }): SafeArea | undefined {
  // Las piezas y archivos importados conservan las dimensiones aunque cambien de nombre o identificador.
  const margins = marginsBySize.get(`${width}x${height}`) ?? proportionalMargins(width, height);
  if (!margins) return undefined;
  return {
    x: margins.horizontal,
    y: margins.vertical,
    width: width - 2 * margins.horizontal,
    height: height - 2 * margins.vertical,
  };
}

/**
 * Calcula los píxeles de desbordamiento y las coordenadas `suggestedX` / `suggestedY` para devolver
 * una capa dentro de `safeArea` cuando solo sobresale por un lado de cada eje.
 */
export function safeAreaOverflowFix(
  item: { x: number; y: number },
  clearance: { left: number; top: number; right: number; bottom: number },
) {
  const overflowPx = {
    left: Math.max(0, -clearance.left),
    top: Math.max(0, -clearance.top),
    right: Math.max(0, -clearance.right),
    bottom: Math.max(0, -clearance.bottom),
  };
  // Solo sugiere mover un eje cuando la capa cabe dentro de safeArea (no rebasa ambos lados a la vez).
  const suggestedX = (overflowPx.left > 0) !== (overflowPx.right > 0)
    ? Math.round(item.x + overflowPx.left - overflowPx.right)
    : undefined;
  const suggestedY = (overflowPx.top > 0) !== (overflowPx.bottom > 0)
    ? Math.round(item.y + overflowPx.top - overflowPx.bottom)
    : undefined;
  return {
    overflowPx,
    ...(suggestedX !== undefined && { suggestedX }),
    ...(suggestedY !== undefined && { suggestedY }),
  };
}
