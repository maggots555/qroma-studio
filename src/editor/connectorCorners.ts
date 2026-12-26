import type { ConnectorPoint } from "./connectors";

/**
 * Suavizado geométrico puro para vértices interiores de conectores `elbow` y `chamfer`.
 *
 * Reemplaza cada esquina viva por una curva cuadrática Bézier cuyo radio efectivo se acota al 45 %
 * del segmento adyacente más corto, evitando giros deformados en conectores compactos.
 */

/** Límites permitidos (en píxeles del anuncio) para `connector.cornerRadius`. */
export const connectorCornerLimits = { min: 0, max: 60 } as const;

/**
 * Muestrea una polilínea con esquinas suavizadas por `radius` píxeles.
 * Si `radius <= 0` o la trayectoria tiene menos de 3 vértices (recta), devuelve una copia idéntica.
 */
export function roundPolylinePoints(
  path: readonly ConnectorPoint[],
  radius: number,
  segmentsPerCorner = 8,
): ConnectorPoint[] {
  if (!(radius > 0) || path.length < 3) return path.map((point) => ({ ...point }));
  const steps = Math.max(2, Math.round(segmentsPerCorner));
  const result: ConnectorPoint[] = [{ ...path[0] }];

  for (let i = 1; i < path.length - 1; i += 1) {
    const prev = path[i - 1];
    const corner = path[i];
    const next = path[i + 1];
    const prevLen = Math.hypot(corner.x - prev.x, corner.y - prev.y);
    const nextLen = Math.hypot(next.x - corner.x, next.y - corner.y);
    const maxR = Math.min(prevLen, nextLen) * 0.45;
    const r = Math.min(radius, maxR);
    // Si el tramo es demasiado corto para albergar un giro suave, conserva el vértice original.
    if (!(r >= 0.5)) {
      result.push({ ...corner });
      continue;
    }

    const pIn: ConnectorPoint = {
      x: corner.x - ((corner.x - prev.x) / prevLen) * r,
      y: corner.y - ((corner.y - prev.y) / prevLen) * r,
    };
    const pOut: ConnectorPoint = {
      x: corner.x + ((next.x - corner.x) / nextLen) * r,
      y: corner.y + ((next.y - corner.y) / nextLen) * r,
    };

    // Evalúa la curva cuadrática Bézier `pIn → corner → pOut` para mantener compatibilidad con dash y hit-test.
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const u = 1 - t;
      result.push({
        x: u * u * pIn.x + 2 * u * t * corner.x + t * t * pOut.x,
        y: u * u * pIn.y + 2 * u * t * corner.y + t * t * pOut.y,
      });
    }
  }

  result.push({ ...path[path.length - 1] });
  return result;
}
