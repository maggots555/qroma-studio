import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsMarqueeMotion,
  acceptsProgressSync,
  acceptsTextReveal,
  cleanLayerMotion,
  type LayerMotion,
  type MotionLayerLike,
} from "./motionRules";

/**
 * Portapapeles ligero en memoria y adaptador puro para copiar y pegar `layer.motion` entre capas
 * sin producir configuraciones inválidas respecto al contrato v1 (`model.ts`).
 */

let copiedMotion: Readonly<LayerMotion> | null = null;
const listeners = new Set<() => void>();

/** Guarda una copia inmutable de `motion` en el portapapeles de sesión y avisa a los suscriptores. */
export function copyLayerMotion(motion: LayerMotion | undefined): void {
  const cleaned = cleanLayerMotion(motion);
  // Se congela la referencia para que `useSyncExternalStore` reciba siempre el mismo snapshot estable.
  copiedMotion = cleaned ? Object.freeze({ ...cleaned }) : null;
  for (const listener of listeners) listener();
}

/** Devuelve la referencia inmutable de la animación copiada (o `null` si está vacío). */
export function readCopiedLayerMotion(): Readonly<LayerMotion> | null {
  return copiedMotion;
}

/** Suscribe un componente React a cambios del portapapeles de animación. */
export function subscribeMotionClipboard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Adapta una animación copiada a las capacidades reales de la capa destino `target`:
 * conserva ritmo, paso, entrada, salida y movimiento continuo compatibles, y descarta
 * automáticamente campos exclusivos de otro tipo de capa (`camera`, `dataReveal`, `drawStroke`,
 * `countUp`, `textReveal` o `idle: "marquee"`).
 */
export function adaptMotionForLayer(
  source: LayerMotion | undefined,
  target: MotionLayerLike,
): LayerMotion | undefined {
  if (!source || !acceptsLayerMotion(target)) return undefined;
  const next: LayerMotion = { ...source };
  if (next.entrance === "drawStroke" && !acceptsDrawStroke(target)) delete next.entrance;
  if (next.dataReveal && !acceptsDataReveal(target)) delete next.dataReveal;
  if (next.countUp && !acceptsCountUp(target)) delete next.countUp;
  if (next.textReveal && next.textReveal !== "none" && !acceptsTextReveal(target)) delete next.textReveal;
  if (next.camera && next.camera !== "none" && !acceptsCamera(target)) {
    delete next.camera;
    delete next.cameraIntensity;
  }
  if (next.idle === "marquee" && !acceptsMarqueeMotion(target)) delete next.idle;
  if (next.progressSync && next.progressSync !== "none" && !acceptsProgressSync(target)) delete next.progressSync;
  return cleanLayerMotion(next);
}
