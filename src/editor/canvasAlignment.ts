type Dimensions = { width: number; height: number };
type Bounds = Dimensions & { x: number; y: number };
type AxisAlignment = { guide: number; position: number };

// El ajuste se activa dentro de este margen en píxeles de pantalla, incluso si cambia el zoom.
const snapDistance = 7;

/** Encuentra el borde o centro más cercano y devuelve la posición final de la caja en ese eje. */
function alignAxis(origin: number, size: number, extent: number, tolerance: number): AxisAlignment | null {
  let nearest: AxisAlignment | null = null;
  // Compara los bordes correspondientes y los centros. Si hay empate, el centro tiene prioridad.
  for (const fraction of [0.5, 0, 1]) {
    const guide = extent * fraction;
    const position = guide - size * fraction;
    const distance = Math.abs(position - origin);
    if (distance <= tolerance && (!nearest || distance < Math.abs(nearest.position - origin))) {
      nearest = { guide, position };
    }
  }
  return nearest;
}

/** Calcula la guía y la posición final, en píxeles del documento, para cada eje de una caja. */
export function canvasAlignment(bounds: Bounds, canvas: Dimensions, scale: number) {
  // Konva mide la caja en coordenadas del anuncio. Convierte el alcance visual a esas mismas unidades.
  const tolerance = snapDistance / scale;
  return {
    x: alignAxis(bounds.x, bounds.width, canvas.width, tolerance),
    y: alignAxis(bounds.y, bounds.height, canvas.height, tolerance),
  };
}
