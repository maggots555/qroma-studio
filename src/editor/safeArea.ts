/** Caja interior recomendada en píxeles del anuncio para texto, precios y logos. */
export type SafeArea = { x: number; y: number; width: number; height: number };

// Márgenes recomendados por Qroma, en píxeles del anuncio, para los formatos web y sociales más comunes.
// Cada par se aplica a los dos bordes laterales y a los dos bordes verticales del tamaño indicado.
const marginsBySize = new Map([
  ["480x1200", { horizontal: 20, vertical: 48 }],
  ["1360x140", { horizontal: 40, vertical: 16 }],
  ["1360x180", { horizontal: 48, vertical: 20 }],
  ["1360x200", { horizontal: 56, vertical: 24 }],
  ["1080x1080", { horizontal: 48, vertical: 48 }],
  ["1080x1350", { horizontal: 48, vertical: 60 }],
  ["1080x1920", { horizontal: 54, vertical: 96 }],
  ["1200x628", { horizontal: 48, vertical: 32 }],
]);

/** Devuelve la zona segura interior en píxeles para un formato reconocido, o undefined para otro tamaño. */
export function safeAreaForDocument({ width, height }: { width: number; height: number }): SafeArea | undefined {
  // Las piezas y archivos importados conservan las dimensiones aunque cambien de nombre o identificador.
  const margins = marginsBySize.get(`${width}x${height}`);
  if (!margins) return undefined;
  return {
    x: margins.horizontal,
    y: margins.vertical,
    width: width - 2 * margins.horizontal,
    height: height - 2 * margins.vertical,
  };
}
