import { z } from "zod";
import { documentHasAmbientBackground } from "./ambientBackgroundMotion";
import { clampMotionSpeed, motionSpeedLimits, type DocumentMotion } from "./documentMotion";
import { motionEmphases, type MotionEmphasis } from "./motionEmphasis";
import { acceptsProgressSync, motionProgressSyncs, type MotionProgressSync } from "./motionProgressBar";

export { acceptsProgressSync, motionEmphases, motionProgressSyncs, type MotionEmphasis, type MotionProgressSync };

/**
 * Reglas de compatibilidad, esquema Zod y limpieza de `layer.motion` en el documento v1.
 *
 * Extraído de `layerMotion.ts` para mantener ambos módulos por debajo del tope de 500 líneas
 * y separar el contrato declarativo (qué efectos admite cada capa) del reloj matemático.
 */

/** Catálogo acotado de entradas editoriales disponibles para las capas. */
export const motionEntrances = [
  "none",
  "fade",
  "fadeUp",
  "fadeDown",
  "fadeLeft",
  "fadeRight",
  "popScale",
  "zoomIn",
  "bounceIn",
  "tiltIn",
  "wipeLeft",
  "wipeRight",
  "wipeUp",
  "wipeDown",
  "blurIn",
  "drawStroke",
] as const;
export type MotionEntrance = (typeof motionEntrances)[number];

/** Catálogo acotado de salidas editoriales al cerrar una lámina o cambiar a la siguiente. */
export const motionExits = [
  "none",
  "fade",
  "fadeUp",
  "fadeDown",
  "fadeLeft",
  "fadeRight",
  "popScale",
  "tiltOut",
  "zoomOut",
  "blurOut",
] as const;
export type MotionExit = (typeof motionExits)[number];

/** Catálogo acotado de movimientos ambientales sutiles tras la aparición. */
export const motionIdles = ["none", "float", "pulse", "sway", "spinSlow", "shimmer", "nudge", "marquee"] as const;
export type MotionIdle = (typeof motionIdles)[number];

/** Catálogo acotado de revelado tipográfico cinético para textos y distintivos sin imagen. */
export const motionTextReveals = ["none", "words", "lines", "highlight", "maskUp", "typewriter"] as const;
export type MotionTextReveal = (typeof motionTextReveals)[number];

/** Catálogo acotado de movimiento de cámara fotográfica (Ken Burns) para capas `photo`. */
export const motionCameras = ["none", "zoomIn", "zoomOut", "panLeft", "panRight", "panUp", "panDown", "zoomPan"] as const;
export type MotionCamera = (typeof motionCameras)[number];

/** Intensidad relativa del movimiento de cámara fotográfica (`subtle` = recorrido contenido, `normal` = defecto, `strong` = expresivo). */
export const motionCameraIntensities = ["subtle", "normal", "strong"] as const;
export type MotionCameraIntensity = (typeof motionCameraIntensities)[number];

/** Rango permitido para el orden de secuencia `step` en la coreografía automática. */
export const motionStepLimits = { min: 0, max: 20 } as const;

/** Estilos gráficos que dibujan trazos compatibles con el revelado `drawStroke`. */
export const drawStrokeStyles = new Set(["connector", "ruleLine", "arc", "dimensionLine"]);

/** Estilos gráficos de datos, infografía y tablas compatibles con el revelado progresivo `dataReveal` (15/15). */
export const dataRevealStyles = new Set([
  "progressRing",
  "barChart",
  "progressBar",
  "funnelChart",
  "dumbbellChart",
  "donutChart",
  "sparkline",
  "groupedBar",
  "multiLine",
  "stackedBar",
  "waffleChart",
  "pictogramChart",
  "timeline",
  "ratingStars",
  "table",
]);

/**
 * Esquema estricto de `layer.motion` en el documento v1 (`.qroma`).
 * Todos los campos son opcionales para conservar 100 % de compatibilidad con documentos existentes
 * y mantener esquemas válidos para Gemini (sin números dentro de `enum`).
 */
export const layerMotionSchema = z.strictObject({
  entrance: z.enum(motionEntrances)
    .describe("Aparición inicial de la capa: none, fade, fadeUp/fadeDown/fadeLeft/fadeRight, popScale (escala con resorte), zoomIn (acercamiento limpio sin rebote), bounceIn (rebote elástico), tiltIn (giro −6°→0°), wipeLeft/wipeRight/wipeUp/wipeDown (cortina direccional), blurIn (enfoque cinematográfico) o drawStroke (trazado progresivo en conectores y líneas).")
    .optional(),
  step: z.number().int().min(motionStepLimits.min).max(motionStepLimits.max)
    .describe("Orden de secuencia en la coreografía (entero de 0 a 20). El motor calcula automáticamente el retraso como step × 154 ms / ritmo global.")
    .optional(),
  dataReveal: z.boolean()
    .describe("true anima los datos desde cero hasta su valor real en gráficas, infografías y tablas fila por fila (progressRing, barChart, progressBar, funnelChart, dumbbellChart, donutChart, sparkline, groupedBar, multiLine, stackedBar, waffleChart, pictogramChart, timeline, ratingStars y table).")
    .optional(),
  countUp: z.boolean()
    .describe("true cuenta desde cero las cifras numéricas de una capa de texto o distintivo sin imagen (p. ej. \"$400 M\", \"458,709\", \"82.5 %\"), conservando formato, unidades y tamaño de fuente.")
    .optional(),
  textReveal: z.enum(motionTextReveals)
    .describe("Revelado tipográfico cinético en capas de texto o distintivos sin imagen (sin texto curvo ni marquee): none (bloque completo), words (palabra por palabra), lines (renglón por renglón), highlight (barrido de resaltados/subrayados), maskUp (subida nítida desde máscara por renglón) o typewriter (máquina de escribir con cursor).")
    .optional(),
  camera: z.enum(motionCameras)
    .describe("Movimiento continuo de cámara fotográfica (Ken Burns) dentro del marco de una capa photo: none, zoomIn (+10 %), zoomOut, panLeft, panRight, panUp, panDown o zoomPan (acercamiento + paneo diagonal suave).")
    .optional(),
  cameraIntensity: z.enum(motionCameraIntensities)
    .describe("Intensidad opcional del recorrido de cámara Ken Burns en capas photo: subtle (+5 % zoom / ±7 % paneo, ideal para fotos con rostros o letreros cerca del borde), normal (defecto, +10 % zoom / ±14 % paneo) o strong (+16 % zoom / ±20 % paneo).")
    .optional(),
  idle: z.enum(motionIdles)
    .describe("Movimiento ambiental continuo después de aparecer: none, float (±3 px), pulse, sway (±2.5°), spinSlow (360°), shimmer (brillo sutil), nudge (guiño periódico con descanso) o marquee (cinta continua exclusiva de capas textMarquee).")
    .optional(),
  emphasis: z.enum(motionEmphases)
    .describe("Gesto único de atención después de entrar (sin bucle continuo): none, pulse (latido único +6 %), pop (golpe ágil +10 %), nudge (guiño único con leve vaivén) o shimmer (destello único).")
    .optional(),
  emphasisStep: z.number().int().min(motionStepLimits.min).max(motionStepLimits.max)
    .describe("Escalón opcional (0 a 20) en el que se dispara emphasis; si cae antes del cierre de la entrada, espera automáticamente a que termine de entrar la capa.")
    .optional(),
  progressSync: z.enum(motionProgressSyncs)
    .describe("Solo en progressBar: sincroniza el llenado de la barra con la duración real del video — none (fija), slide (llena la barra o el segmento activo durante esta lámina estilo historias) o series (progreso continuo del video completo).")
    .optional(),
  exit: z.enum(motionExits)
    .describe("Salida editorial al cierre de la lámina: none, fade, fadeUp, fadeDown, fadeLeft, fadeRight, popScale, tiltOut, zoomOut o blurOut (desenfoque cinematográfico).")
    .optional(),
  speed: z.number().min(motionSpeedLimits.min).max(motionSpeedLimits.max)
    .describe("Velocidad propia de esta capa (0.5 = más pausada, 1 = normal, 2 = doble de ágil). Multiplica al ritmo global del documento sin desincronizar su paso.")
    .optional(),
});

export type LayerMotion = z.infer<typeof layerMotionSchema>;

/** Mínimo de campos de una capa necesarios para validar o evaluar su animación. */
export type MotionLayerLike = {
  kind: string;
  style: string;
  assetId: string | null;
  visible?: boolean;
  design?: { textCurve?: number };
  motion?: LayerMotion;
};

/** Indica si el tipo de capa admite animación (todas excepto el fondo base). */
export function acceptsLayerMotion(layer: Pick<MotionLayerLike, "kind">): boolean {
  return layer.kind !== "background";
}

/** Indica si la capa dibuja un trazo compatible con la entrada `drawStroke`. */
export function acceptsDrawStroke(layer: Pick<MotionLayerLike, "kind" | "style" | "assetId">): boolean {
  return layer.kind === "graphic" && !layer.assetId && drawStrokeStyles.has(layer.style);
}

/** Indica si la capa corresponde a una gráfica, infografía o tabla compatible con `dataReveal`. */
export function acceptsDataReveal(layer: Pick<MotionLayerLike, "kind" | "style" | "assetId">): boolean {
  return layer.kind === "graphic" && !layer.assetId && dataRevealStyles.has(layer.style);
}

/** Indica si la capa admite conteo animado de cifras KPI (`text` o `badge` sin imagen). */
export function acceptsCountUp(layer: Pick<MotionLayerLike, "kind" | "assetId">): boolean {
  return (layer.kind === "text" || layer.kind === "badge") && !layer.assetId;
}

/**
 * Indica si la capa admite revelado tipográfico cinético (`textReveal`).
 * Aplica a capas `text` o `badge` sin imagen, excluyendo texto curvo (`|textCurve| >= 0.5`,
 * mismo umbral que `hasCurvedText`) y `textMarquee`/`textRing`.
 */
export function acceptsTextReveal(layer: Pick<MotionLayerLike, "kind" | "style" | "assetId" | "design">): boolean {
  if (!acceptsCountUp(layer)) return false;
  if (layer.style === "textMarquee" || layer.style === "textRing") return false;
  if (typeof layer.design?.textCurve === "number" && Math.abs(layer.design.textCurve) >= 0.5) return false;
  return true;
}

/** Indica si la capa admite movimiento de cámara fotográfica Ken Burns (`camera`). */
export function acceptsCamera(layer: Pick<MotionLayerLike, "kind">): boolean {
  return layer.kind === "photo";
}

/** Indica si la capa admite desplazamiento continuo de cinta (`idle: "marquee"`), exclusivo de `textMarquee`. */
export function acceptsMarqueeMotion(layer: Pick<MotionLayerLike, "kind" | "style" | "assetId">): boolean {
  return layer.kind === "text" && !layer.assetId && layer.style === "textMarquee";
}

/** Comprueba si una configuración de `motion` produce algún efecto visual real. */
export function isActiveMotion(motion: LayerMotion | undefined): boolean {
  if (!motion) return false;
  return (
    (motion.entrance !== undefined && motion.entrance !== "none") ||
    motion.dataReveal === true ||
    motion.countUp === true ||
    (motion.textReveal !== undefined && motion.textReveal !== "none") ||
    (motion.camera !== undefined && motion.camera !== "none") ||
    (motion.idle !== undefined && motion.idle !== "none") ||
    (motion.emphasis !== undefined && motion.emphasis !== "none") ||
    (motion.progressSync !== undefined && motion.progressSync !== "none") ||
    (motion.exit !== undefined && motion.exit !== "none")
  );
}

/** Comprueba si una capa visible tiene animación activa. */
export function hasActiveLayerMotion(layer: Pick<MotionLayerLike, "kind" | "visible" | "motion">): boolean {
  return layer.visible !== false && acceptsLayerMotion(layer) && isActiveMotion(layer.motion);
}

/** Indica si un documento tiene al menos una capa o grupo visible animado, o un fondo vivo activo. */
export function documentHasMotion(doc: {
  layers: readonly (MotionLayerLike & { id?: string })[];
  groups?: readonly { layerIds?: readonly string[]; motion?: LayerMotion }[];
  motion?: DocumentMotion;
}): boolean {
  if (doc.layers.some((item) => hasActiveLayerMotion(item)) || documentHasAmbientBackground(doc)) return true;
  if (!doc.groups?.length) return false;
  const visibleIds = new Set(doc.layers.filter((item) => item.visible !== false && item.id).map((item) => item.id!));
  return doc.groups.some((group) => {
    if (!isActiveMotion(group.motion)) return false;
    if (!group.layerIds?.length || !visibleIds.size) return true;
    return group.layerIds.some((id) => visibleIds.has(id));
  });
}

/**
 * Limpia propiedades en valor neutro (`none`, `false`, `speed: 1`) y devuelve `undefined`
 * cuando no queda ningún efecto activo, evitando guardar metadatos huérfanos como `{ step: 2 }`.
 */
export function cleanLayerMotion(motion: LayerMotion | undefined): LayerMotion | undefined {
  if (!motion) return undefined;
  const cleaned: LayerMotion = {};
  if (motion.entrance && motion.entrance !== "none") cleaned.entrance = motion.entrance;
  if (motion.dataReveal === true) cleaned.dataReveal = true;
  if (motion.countUp === true) cleaned.countUp = true;
  if (motion.textReveal && motion.textReveal !== "none") cleaned.textReveal = motion.textReveal;
  if (motion.camera && motion.camera !== "none") {
    cleaned.camera = motion.camera;
    // Conserva cameraIntensity solo cuando cambia respecto al valor por defecto ("normal").
    if (motion.cameraIntensity && motion.cameraIntensity !== "normal") {
      cleaned.cameraIntensity = motion.cameraIntensity;
    }
  }
  if (motion.idle && motion.idle !== "none") cleaned.idle = motion.idle;
  if (motion.emphasis && motion.emphasis !== "none") {
    cleaned.emphasis = motion.emphasis;
    if (motion.emphasisStep !== undefined && motion.emphasisStep > 0) {
      cleaned.emphasisStep = motion.emphasisStep;
    }
  }
  if (motion.progressSync && motion.progressSync !== "none") cleaned.progressSync = motion.progressSync;
  if (motion.exit && motion.exit !== "none") cleaned.exit = motion.exit;
  const hasEffect =
    cleaned.entrance !== undefined ||
    cleaned.dataReveal === true ||
    cleaned.countUp === true ||
    cleaned.textReveal !== undefined ||
    cleaned.camera !== undefined ||
    cleaned.idle !== undefined ||
    cleaned.emphasis !== undefined ||
    cleaned.progressSync !== undefined ||
    cleaned.exit !== undefined;
  if (!hasEffect) return undefined;
  if (motion.step !== undefined && motion.step > 0) {
    cleaned.step = motion.step;
  }
  if (motion.speed !== undefined && Number.isFinite(motion.speed)) {
    const speed = clampMotionSpeed(motion.speed);
    if (Math.abs(speed - motionSpeedLimits.default) >= 1e-4) cleaned.speed = speed;
  }
  return cleaned;
}

/**
 * Combina un cambio parcial de animación con el estado actual de la capa.
 * Pasar `null` elimina completamente la animación de la capa.
 */
export function patchLayerMotion(
  current: LayerMotion | undefined,
  patch: Partial<LayerMotion> | null | undefined,
): LayerMotion | undefined {
  if (patch === null) return undefined;
  if (patch === undefined) return current;
  return cleanLayerMotion({ ...current, ...patch });
}

/**
 * Retira campos de `motion` heredados que dejaron de ser válidos tras cambiar el estilo o imagen
 * de la capa, sin ocultar errores si el cambio actual solicitó explícitamente el campo incompatible.
 */
export function sanitizeInheritedMotion(
  target: MotionLayerLike,
  explicitMotion: LayerMotion | undefined,
): LayerMotion | undefined {
  const current = target.motion;
  if (!current) return undefined;
  if (!acceptsLayerMotion(target)) {
    return explicitMotion ? current : undefined;
  }
  const next: LayerMotion = { ...current };
  let changed = false;
  if (next.dataReveal && !acceptsDataReveal(target) && explicitMotion?.dataReveal !== true) {
    delete next.dataReveal;
    changed = true;
  }
  if (next.countUp && !acceptsCountUp(target) && explicitMotion?.countUp !== true) {
    delete next.countUp;
    changed = true;
  }
  if (next.textReveal && next.textReveal !== "none" && !acceptsTextReveal(target) && explicitMotion?.textReveal !== next.textReveal) {
    delete next.textReveal;
    changed = true;
  }
  if (next.camera && next.camera !== "none" && !acceptsCamera(target) && explicitMotion?.camera !== next.camera) {
    delete next.camera;
    delete next.cameraIntensity;
    changed = true;
  }
  if (next.cameraIntensity && (!next.camera || next.camera === "none") && explicitMotion?.cameraIntensity !== next.cameraIntensity) {
    delete next.cameraIntensity;
    changed = true;
  }
  if (next.entrance === "drawStroke" && !acceptsDrawStroke(target) && explicitMotion?.entrance !== "drawStroke") {
    delete next.entrance;
    changed = true;
  }
  if (next.idle === "marquee" && !acceptsMarqueeMotion(target) && explicitMotion?.idle !== "marquee") {
    delete next.idle;
    changed = true;
  }
  if (next.emphasisStep !== undefined && (!next.emphasis || next.emphasis === "none") && explicitMotion?.emphasisStep !== next.emphasisStep) {
    delete next.emphasisStep;
    changed = true;
  }
  if (next.progressSync && next.progressSync !== "none" && !acceptsProgressSync(target) && explicitMotion?.progressSync !== next.progressSync) {
    delete next.progressSync;
    changed = true;
  }
  return changed ? cleanLayerMotion(next) : current;
}

/**
 * Valida dentro de `documentSchema.superRefine` que `layer.motion` solo use efectos
 * compatibles con el tipo y estilo de esa capa.
 */
export function validateLayerMotion(
  item: MotionLayerLike,
  index: number,
  ctx: z.RefinementCtx,
): void {
  const motion = item.motion;
  if (!motion) return;
  if (!acceptsLayerMotion(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion"],
      message: "La animación se usa en capas encima del fondo",
    });
    return;
  }
  if (motion.entrance === "drawStroke" && !acceptsDrawStroke(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "entrance"],
      message: "Usa drawStroke solo en conectores, líneas divisorias, arcos o líneas de cota",
    });
  }
  if (motion.dataReveal && !acceptsDataReveal(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "dataReveal"],
      message: "Usa dataReveal solo en gráficas, infografías o tablas compatibles (progressRing, barChart, progressBar, funnelChart, dumbbellChart, donutChart, sparkline, groupedBar, multiLine, stackedBar, waffleChart, pictogramChart, timeline, ratingStars o table)",
    });
  }
  if (motion.countUp && !acceptsCountUp(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "countUp"],
      message: "Usa countUp solo en capas de texto o distintivos sin imagen",
    });
  }
  if (motion.textReveal && motion.textReveal !== "none" && !acceptsTextReveal(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "textReveal"],
      message: "Usa textReveal solo en capas de texto o distintivos sin imagen (sin texto curvo ni marquee)",
    });
  }
  if (motion.camera && motion.camera !== "none" && !acceptsCamera(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "camera"],
      message: "Usa camera (Ken Burns) solo en capas de foto",
    });
  }
  if (motion.cameraIntensity !== undefined) {
    if (!acceptsCamera(item)) {
      ctx.addIssue({
        code: "custom",
        path: ["layers", index, "motion", "cameraIntensity"],
        message: "Usa cameraIntensity solo en capas de foto",
      });
    } else if (!motion.camera || motion.camera === "none") {
      ctx.addIssue({
        code: "custom",
        path: ["layers", index, "motion", "cameraIntensity"],
        message: "Activa camera (distinto de none) para ajustar cameraIntensity",
      });
    }
  }
  if (motion.idle === "marquee" && !acceptsMarqueeMotion(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "idle"],
      message: "Usa idle: marquee solo en capas de texto con estilo textMarquee",
    });
  }
  if (motion.emphasisStep !== undefined && (!motion.emphasis || motion.emphasis === "none")) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "emphasisStep"],
      message: "Activa emphasis (distinto de none) para fijar emphasisStep",
    });
  }
  if (motion.progressSync && motion.progressSync !== "none" && !acceptsProgressSync(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "progressSync"],
      message: "Usa progressSync solo en capas gráficas con estilo progressBar",
    });
  }
}
