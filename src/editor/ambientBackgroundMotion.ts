import { resolveDocumentLoop, resolveDocumentSpeed, type DocumentMotion, type MotionAmbientBackground } from "./documentMotion";
import { harmonicCycleMs } from "./motionLoop";

/**
 * Motor matemático puro para fondos vivos sutiles (`doc.motion.ambientBackground`).
 *
 * Modula de forma determinista el ángulo (`drift`) o la difusión/respiración (`breathe`)
 * en fondos degradados y auroras (`backgroundAurora`, `gradientLinear`, `gradientRadial`,
 * `gradientTrio`, `backgroundHalo`, `spectrum`) sin romper la regla v1 de que la capa
 * `"Fondo"` rechaza `layer.motion`.
 */

/** Estilos de fondo compatibles con el movimiento ambiental `ambientBackground`. */
export const ambientBackgroundStyles = new Set([
  "backgroundAurora",
  "gradientLinear",
  "gradientRadial",
  "gradientTrio",
  "backgroundHalo",
  "spectrum",
]);

/** Duración base de un ciclo completo de respiración, deriva o flujo del fondo (en milisegundos). */
export const ambientBackgroundTiming = {
  breatheCycleMs: 6400,
  driftCycleMs: 8000,
  flowCycleMs: 12000,
  /** Amplitud máxima de deriva angular (±grados) en modo `drift`. */
  driftAngleDeg: 18,
  /** Amplitud máxima de variación de difusión/balance (±puntos porcentuales) en modo `breathe`. */
  breatheBalanceDelta: 10,
  /** Variación máxima relativa del radio en fondos radiales/halo (±factor). */
  radialPulseFactor: 0.06,
} as const;

/** Capa mínima de fondo necesaria para evaluar `ambientBackground`. */
export type AmbientBackgroundLayerLike = {
  kind: string;
  style: string;
  width?: number;
  height?: number;
  visible?: boolean;
  design?: {
    angle?: number;
    balance?: number;
  };
};

/**
 * Devuelve el ángulo base real del degradado cuando `design.angle` está omitido,
 * coincidiendo exactamente con `gradientAngleOf` en `designs.ts` para evitar saltos en `t = 0`.
 */
function defaultAmbientAngle(layer: Pick<AmbientBackgroundLayerLike, "style" | "width" | "height">): number {
  if (layer.style === "backgroundAurora") return 45;
  if (layer.style === "spectrum" && layer.width && layer.height) {
    return 360 - (Math.atan2(layer.height, layer.width) * 180) / Math.PI;
  }
  return 315;
}

/** Indica si un estilo de capa `background` admite movimiento ambiental. */
export function supportsAmbientBackgroundStyle(style: string): boolean {
  return ambientBackgroundStyles.has(style);
}

/** Comprueba si el documento tiene al menos una capa `background` visible compatible con fondo vivo. */
export function hasCompatibleAmbientBackgroundLayer(
  layers: readonly Pick<AmbientBackgroundLayerLike, "kind" | "style" | "visible">[],
): boolean {
  return layers.some(
    (layer) => layer.visible !== false && layer.kind === "background" && supportsAmbientBackgroundStyle(layer.style),
  );
}

/** Indica si el documento tiene un fondo vivo activo en `doc.motion.ambientBackground`. */
export function documentHasAmbientBackground(doc: {
  layers: readonly Pick<AmbientBackgroundLayerLike, "kind" | "style" | "visible">[];
  motion?: DocumentMotion;
}): boolean {
  const mode = doc.motion?.ambientBackground;
  if (!mode || mode === "none") return false;
  return hasCompatibleAmbientBackgroundLayer(doc.layers);
}

/** Resultado determinista del fondo vivo en el instante `timeMs`. */
export type AmbientBackgroundResult<T extends AmbientBackgroundLayerLike> = {
  layer: T;
  /** Factor multiplicativo de radio para fondos radiales/halo (`1` = sin cambio). */
  radialScale: number;
};

/**
 * Calcula la variación visual determinista de una capa de fondo en `timeMs` milisegundos.
 * Si el modo es `"none"`, el estilo no es compatible o `timeMs` es `undefined`, devuelve la capa intacta.
 * Cuando `docMotion.loop` es `true` y llega `clipDurationMs`, ajusta el periodo para cerrar exactamente en fase.
 */
export function evaluateAmbientBackground<T extends AmbientBackgroundLayerLike>(
  layer: T,
  mode: MotionAmbientBackground | undefined,
  timeMs: number | undefined,
  docMotion?: DocumentMotion,
  clipDurationMs?: number,
): AmbientBackgroundResult<T> {
  if (
    !mode ||
    mode === "none" ||
    timeMs === undefined ||
    !Number.isFinite(timeMs) ||
    layer.kind !== "background" ||
    !supportsAmbientBackgroundStyle(layer.style)
  ) {
    return { layer, radialScale: 1 };
  }

  const speed = resolveDocumentSpeed(docMotion);
  const loopEnabled = resolveDocumentLoop(docMotion);
  const t = Math.max(0, timeMs);

  if (mode === "breathe") {
    const cycleMs = harmonicCycleMs(ambientBackgroundTiming.breatheCycleMs / speed, clipDurationMs, loopEnabled);
    const wave = Math.sin((t / cycleMs) * Math.PI * 2);
    const defaultBalance = layer.style === "backgroundAurora" ? 55 : 50;
    const baseBalance = layer.design?.balance ?? defaultBalance;
    const nextBalance = Math.max(10, Math.min(90, baseBalance + wave * ambientBackgroundTiming.breatheBalanceDelta));
    const radialScale = 1 + wave * ambientBackgroundTiming.radialPulseFactor;
    return {
      layer: {
        ...layer,
        design: { ...layer.design, balance: Math.round(nextBalance * 100) / 100 },
      },
      radialScale,
    };
  }

  if (mode === "flow") {
    // Rotación angular continua 0°→360° partiendo del ángulo real del degradado (evita brincos en t = 0).
    const cycleMs = harmonicCycleMs(ambientBackgroundTiming.flowCycleMs / speed, clipDurationMs, loopEnabled);
    const baseAngle = layer.design?.angle ?? defaultAmbientAngle(layer);
    const nextAngle = Math.round(((baseAngle + (t / cycleMs) * 360) % 360) * 100) / 100;
    const radialScale = 1 + Math.sin((t / cycleMs) * Math.PI * 2) * (ambientBackgroundTiming.radialPulseFactor * 0.65);
    return {
      layer: {
        ...layer,
        design: { ...layer.design, angle: nextAngle },
      },
      radialScale,
    };
  }

  // Modo `drift`: órbita angular suave y continua + levísima variación de radio en halos radiales.
  const cycleMs = harmonicCycleMs(ambientBackgroundTiming.driftCycleMs / speed, clipDurationMs, loopEnabled);
  const wave = Math.sin((t / cycleMs) * Math.PI * 2);
  const baseAngle = layer.design?.angle ?? defaultAmbientAngle(layer);
  const nextAngle = Math.round((baseAngle + wave * ambientBackgroundTiming.driftAngleDeg) * 100) / 100;
  const radialScale = 1 + Math.sin((t / cycleMs) * Math.PI * 2 + Math.PI / 4) * (ambientBackgroundTiming.radialPulseFactor * 0.7);
  return {
    layer: {
      ...layer,
      design: { ...layer.design, angle: nextAngle },
    },
    radialScale,
  };
}
