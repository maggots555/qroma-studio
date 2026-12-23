import type { Bounds } from "./layerLayout";

/**
 * Utilidades geométricas puras para proyectar anclajes que heredan la rotación de su capa
 * de referencia (`matchRotation: true` en la operación `anchor`).
 *
 * En Qroma/Konva cada capa gira alrededor de su esquina superior izquierda `(x, y)` en sentido
 * horario (`rotation` en grados). Para que un pie de Polaroid, texto de nota adhesiva o cinta
 * adhesiva quede perfectamente alineado dentro o sobre una foto inclinada, primero calculamos la
 * colocación en el marco local sin rotar de la referencia y después giramos el origen resultante
 * con la misma matriz afín.
 */

/** Normaliza un ángulo en grados al rango `[-180, 180]` para evitar vueltas innecesarias. */
export function normalizeAnchorAngle(degrees: number): number {
  const wrapped = ((degrees % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/**
 * Proyecta un punto local `(localX, localY)` definido respecto a la esquina superior izquierda
 * sin rotar de `origin` al sistema de coordenadas del anuncio aplicando `angleDeg` (grados horarios).
 */
export function rotateLocalPointToWorld(
  origin: { x: number; y: number },
  angleDeg: number,
  localX: number,
  localY: number,
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: origin.x + localX * cos - localY * sin,
    y: origin.y + localX * sin + localY * cos,
  };
}

/**
 * Convierte un parche de anclaje calculado en el marco local sin rotar de `target`
 * en coordenadas finales del anuncio, heredando la rotación exacta de `target`.
 */
export function projectRotatedAnchorPatch(
  target: { x: number; y: number; rotation?: number },
  localPatch: { x: number; y: number; width?: number; height?: number },
): { x: number; y: number; width?: number; height?: number; rotation: number } {
  const angle = target.rotation ?? 0;
  const world = rotateLocalPointToWorld(target, angle, localPatch.x, localPatch.y);
  return {
    x: world.x,
    y: world.y,
    ...(localPatch.width !== undefined && { width: localPatch.width }),
    ...(localPatch.height !== undefined && { height: localPatch.height }),
    rotation: angle,
  };
}

/** Crea una copia de `target` sin traslación ni rotación para medir su caja o subzona en espacio local. */
export function unrotatedLocalTarget<T extends Bounds & { rotation?: number }>(target: T): T {
  return {
    ...target,
    x: 0,
    y: 0,
    rotation: 0,
  };
}
