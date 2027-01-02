import { z } from "zod";
import {
  assignReadingSteps,
  isBackgroundTextureOverlay,
  isChromeText,
  isDecorativeCutout,
  isFrameProgressBar,
  looksLikeKpiNumber,
  sortByReadingOrder,
} from "./motionChoreographyRoles";
import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsMarqueeMotion,
  acceptsProgressSync,
  acceptsTextReveal,
  motionEntrances,
  motionExits,
  motionIdles,
  motionStepLimits,
  patchLayerMotion,
  type LayerMotion,
  type MotionCamera,
  type MotionEntrance,
  type MotionExit,
  type MotionIdle,
  type MotionTextReveal,
} from "./motionRules";
import {
  cleanDocumentMotion,
  motionReadingPaces,
  motionSpeedLimits,
  normalizeMotionReadingPace,
  type DocumentMotion,
  type MotionReadingPace,
} from "./documentMotion";
import { estimateSlideReadingPace } from "./motionReadingPace";
import type { LayerData } from "./model";

/**
 * Motor puro de coreografía editorial de 1 clic (`choreograph`) y edición de animación en lote.
 *
 * Reutilizado por el Inspector (toda la lámina o selección múltiple), las recetas (`op: "choreograph"`),
 * el chat BYOK y el MCP para animar una composición completa de forma coherente y determinista
 * sin que la persona tenga que configurar `step`, `entrance`, `dataReveal`, `countUp` y `exit` capa por capa.
 */

/** Presets de coreografía admitidos por el motor y el esquema de recetas. */
export const choreographyPresets = ["editorial", "dinamico", "datos", "limpiar"] as const;
export type ChoreographyPreset = (typeof choreographyPresets)[number];

/** Etiquetas y descripciones breves en español para el Inspector. */
export const choreographyPresetMeta: Record<ChoreographyPreset, { label: string; hint: string }> = {
  editorial: { label: "Editorial", hint: "Subida suave ordenada por bloques y datos revelados." },
  dinamico: { label: "Dinámico", hint: "Entradas laterales alternas, pop en insignias y flotado." },
  datos: { label: "Datos", hint: "Titular directo y protagonismo a gráficas, tablas y KPI." },
  limpiar: { label: "Quitar", hint: "Retira las animaciones de las capas objetivo." },
};

/** Parche de capa devuelto por los planificadores de coreografía y selección múltiple. */
export type LayerMotionUpdate = {
  id: string;
  patch: Partial<LayerData>;
};

/** Opciones para generar la coreografía de una lámina o subconjunto de capas. */
export type ChoreographyOptions = {
  preset: ChoreographyPreset;
  /** Si es true, asigna salidas coordinadas (`exit`) al cierre de la lámina. */
  withExit?: boolean;
  /** Ancho del lienzo en píxeles (para decidir entradas laterales y barras de marco). */
  canvasWidth?: number;
  /** Alto del lienzo en píxeles (para detectar encabezados y pies de lámina discretos). */
  canvasHeight?: number;
  /** Velocidad opcional (`0.5..2`) aplicada a cada capa coreografiada. */
  speed?: number;
  /** Subconjunto opcional de IDs de capa a coreografiar; si se omite aplica a todas las elegibles. */
  onlyIds?: ReadonlySet<string>;
};

/** Decide la animación `LayerMotion` adecuada para una capa según el preset elegido y su rol visual. */
function motionForLayer(
  layer: LayerData,
  step: number,
  options: ChoreographyOptions,
): LayerMotion {
  const canvasW = options.canvasWidth ?? 1080;
  const canvasH = options.canvasHeight ?? 1080;
  const centerX = layer.x + layer.width / 2;
  const wideSpan = layer.width >= canvasW * 0.62;
  const isLeftHalf = centerX < canvasW * 0.48;
  const isDecorative = isDecorativeCutout(layer);
  const isCutout = isDecorative || layer.kind === "logo";
  const isCoverPhoto = layer.kind === "photo" && layer.fit === "cover" && acceptsCamera(layer);
  const isData = acceptsDataReveal(layer);
  const isFrameBar = isFrameProgressBar(layer, canvasW);
  const isChrome = isChromeText(layer, canvasH);
  const isStroke = acceptsDrawStroke(layer);
  const isKpi = looksLikeKpiNumber(layer);
  const isMainHeadline = layer.kind === "text" && layer.fontSize >= 44 && !isKpi && acceptsTextReveal(layer);
  const isMultilineHeadline = isMainHeadline && (layer.text.includes("\n") || layer.text.length >= 24);
  const isTallPhoto = isCoverPhoto && layer.height > layer.width * 1.1;
  const isStampOrRing = layer.style === "waxSeal" || layer.style === "textRing";
  const isMarquee = layer.kind === "text" && !layer.assetId && layer.style === "textMarquee";
  const isStickerDecor = layer.style === "washiTape" || layer.style === "photoPolaroid";
  const isHorizontalBar = layer.style.startsWith("accentBar") || (layer.kind === "graphic" && layer.width >= layer.height * 4 && !isData && !isStroke);

  let entrance: MotionEntrance = "fadeUp";
  let idle: MotionIdle | undefined;
  let exit: MotionExit | undefined;
  let textReveal: MotionTextReveal | undefined;
  let camera: MotionCamera | undefined;

  if (isFrameBar) {
    // La barra de progreso de marco avanza suavemente desde el paso 0 sin salto vertical.
    entrance = "fade";
  } else if (isChrome) {
    // Encabezados pequeños, fuentes al pie y contadores `01 / 12` entran limpios sin robar foco.
    entrance = "fade";
  } else if (options.preset === "editorial") {
    if (isStroke) entrance = "drawStroke";
    else if (isStampOrRing) entrance = "zoomIn";
    else if (isDecorative) entrance = "tiltIn";
    else if (isData) entrance = "fadeUp";
    else if (layer.kind === "badge") entrance = "popScale";
    else if (isCutout) entrance = "popScale";
    else entrance = "fadeUp";
    if (isMarquee) idle = "marquee";
    else if (isStampOrRing) idle = "spinSlow";
    else if (isDecorative) idle = "float";
    if (isMainHeadline) textReveal = isMultilineHeadline ? "maskUp" : "lines";
    if (isCoverPhoto) camera = isTallPhoto ? "panUp" : "zoomPan";
  } else if (options.preset === "dinamico") {
    if (isStroke) entrance = "drawStroke";
    else if (isStampOrRing || isStickerDecor) entrance = "tiltIn";
    else if (layer.kind === "badge") entrance = "bounceIn";
    else if (isCutout) entrance = "popScale";
    else if (!wideSpan) entrance = isLeftHalf ? "fadeLeft" : "fadeRight";
    else entrance = "fadeUp";
    if (isMarquee) idle = "marquee";
    else if (isStampOrRing) idle = "spinSlow";
    else if (isStickerDecor) idle = "sway";
    else if (layer.kind === "badge") idle = "nudge";
    else if (isDecorative) idle = "float";
    if (isMainHeadline) textReveal = "words";
    if (isCoverPhoto) camera = "zoomIn";
  } else {
    // Preset `datos`: foco protagonista en gráficas, tablas y cifras KPI.
    if (isStroke) entrance = "drawStroke";
    else if (isStampOrRing) entrance = "zoomIn";
    else if (isData) entrance = "fadeUp";
    else if (isHorizontalBar) entrance = "wipeRight";
    else if (isKpi) entrance = "popScale";
    else if (isDecorative) entrance = "fadeUp";
    else entrance = step === 0 ? "fadeDown" : "fade";
    if (isMarquee) idle = "marquee";
    else if (isStampOrRing) idle = "spinSlow";
    else if (isDecorative) idle = "float";
    if (isMainHeadline) textReveal = "maskUp";
    if (isCoverPhoto) camera = "zoomIn";
  }

  if (options.withExit && !isFrameBar) {
    if (layer.kind === "badge" || isCutout) exit = "popScale";
    else if (!wideSpan && options.preset === "dinamico") exit = isLeftHalf ? "fadeLeft" : "fadeRight";
    else if (step === 0) exit = "fadeUp";
    else exit = "fadeDown";
  }

  return patchLayerMotion(undefined, {
    entrance,
    ...(step > 0 ? { step } : {}),
    ...(isData ? { dataReveal: true } : {}),
    ...(isKpi ? { countUp: true } : {}),
    ...(textReveal ? { textReveal } : {}),
    ...(camera ? { camera } : {}),
    ...(idle ? { idle } : {}),
    ...(exit ? { exit } : {}),
    ...(options.speed !== undefined ? { speed: options.speed } : {}),
  }) ?? { entrance: "fade" };
}

/**
 * Construye los parches `{ id, patch: { motion } }` para aplicar un preset de coreografía
 * sobre toda la lámina o sobre un subconjunto seleccionado (`onlyIds`).
 */
export function buildChoreographyPatches(
  layers: readonly LayerData[],
  options: ChoreographyOptions,
): LayerMotionUpdate[] {
  const canvasW = options.canvasWidth ?? 1080;
  const canvasH = options.canvasHeight ?? 1080;
  const eligible = layers.filter((layer) => {
    if (options.onlyIds && !options.onlyIds.has(layer.id)) return false;
    if (!acceptsLayerMotion(layer) || layer.visible === false || layer.locked) return false;
    // Al coreografiar toda la lámina (sin selección explícita), deja quietas las texturas de papel/rejilla de fondo.
    if (options.preset !== "limpiar" && !options.onlyIds && isBackgroundTextureOverlay(layer, canvasW, canvasH)) {
      return false;
    }
    return true;
  });

  if (options.preset === "limpiar") {
    return eligible
      .filter((layer) => layer.motion !== undefined)
      .map((layer) => ({ id: layer.id, patch: { motion: undefined } }));
  }

  const ordered = sortByReadingOrder(eligible);
  const steps = assignReadingSteps(ordered, options.canvasWidth, options.canvasHeight);
  return ordered.map((layer) => ({
    id: layer.id,
    patch: { motion: motionForLayer(layer, steps.get(layer.id) ?? 0, options) },
  }));
}

/** Plan puro que determina qué acciones están disponibles en «Coreografía de animación» para la lámina. */
export type DocumentChoreographyPlan = {
  canApply: boolean;
  canClear: boolean;
  eligibleCount: number;
  animatedCount: number;
  reason?: string;
};

/**
 * Evalúa si la lámina tiene capas visibles y desbloqueadas elegibles para coreografiar
 * y cuántas de ellas ya tienen una animación activa que se pueda quitar.
 */
export function planDocumentChoreography(layers: readonly LayerData[]): DocumentChoreographyPlan {
  const eligible = layers.filter((layer) => acceptsLayerMotion(layer) && layer.visible !== false && !layer.locked);
  const animatedCount = eligible.filter((layer) => layer.motion !== undefined).length;
  if (!eligible.length) {
    return {
      canApply: false,
      canClear: false,
      eligibleCount: 0,
      animatedCount: 0,
      reason: "Agrega o desbloquea alguna capa visible encima del fondo para coreografiar la lámina.",
    };
  }
  return {
    canApply: true,
    canClear: animatedCount > 0,
    eligibleCount: eligible.length,
    animatedCount,
  };
}

/** Valores comunes de animación compartidos por todas las capas elegibles de una selección (o `""` si difieren). */
export type SharedSelectionMotion = {
  entrance: "" | MotionEntrance;
  exit: "" | MotionExit;
  idle: "" | MotionIdle;
  hasAnyMotion: boolean;
};

/**
 * Calcula los valores comunes de `entrance`, `exit` e `idle` en la selección actual para mantener
 * los selectores de «Animación en lote» siempre sincronizados al cambiar selección o usar Deshacer.
 */
export function sharedSelectionMotion(selectedLayers: readonly LayerData[]): SharedSelectionMotion {
  const eligible = selectedLayers.filter((layer) => acceptsLayerMotion(layer) && !layer.locked);
  if (!eligible.length) return { entrance: "", exit: "", idle: "", hasAnyMotion: false };
  const firstEntrance: MotionEntrance = eligible[0]!.motion?.entrance ?? "none";
  const firstExit: MotionExit = eligible[0]!.motion?.exit ?? "none";
  const firstIdle: MotionIdle = eligible[0]!.motion?.idle ?? "none";
  return {
    entrance: eligible.every((l) => (l.motion?.entrance ?? "none") === firstEntrance) ? firstEntrance : "",
    exit: eligible.every((l) => (l.motion?.exit ?? "none") === firstExit) ? firstExit : "",
    idle: eligible.every((l) => (l.motion?.idle ?? "none") === firstIdle) ? firstIdle : "",
    hasAnyMotion: eligible.some((l) => l.motion !== undefined),
  };
}

/** Plan puro que determina si el panel «Animación en lote» debe mostrarse para la selección actual. */
export type SelectionMotionPlan = {
  visible: boolean;
  enabled: boolean;
  eligibleCount: number;
  reason?: string;
};

/**
 * Evalúa si una selección múltiple de capas admite edición en lote de animación.
 * Exige al menos 2 capas seleccionadas y descarta el fondo y las capas bloqueadas.
 */
export function planSelectionMotion(selectedLayers: readonly LayerData[]): SelectionMotionPlan {
  if (selectedLayers.length < 2) {
    return { visible: false, enabled: false, eligibleCount: 0 };
  }
  const eligible = selectedLayers.filter((layer) => acceptsLayerMotion(layer) && !layer.locked);
  if (eligible.length === 0) {
    return {
      visible: true,
      enabled: false,
      eligibleCount: 0,
      reason: "Desbloquea alguna capa encima del fondo para animarlas en lote.",
    };
  }
  return { visible: true, enabled: true, eligibleCount: eligible.length };
}

/** Acción de animación aplicable de una sola vez sobre una selección múltiple. */
export type SelectionMotionAction =
  | { kind: "patch"; patch: Partial<LayerMotion> }
  | { kind: "stagger" }
  | { kind: "clear" };

/**
 * Calcula los parches de `layer.motion` para una selección múltiple respetando todas las restricciones
 * del contrato v1 (`drawStroke`, `marquee`, `textReveal`, `camera`, `dataReveal` y `countUp`) para
 * no guardar nunca metadatos inválidos al editar capas heterogéneas en lote.
 */
export function buildSelectionMotionPatches(
  selectedLayers: readonly LayerData[],
  action: SelectionMotionAction,
): LayerMotionUpdate[] {
  const eligible = selectedLayers.filter((layer) => acceptsLayerMotion(layer) && !layer.locked);
  if (!eligible.length) return [];

  if (action.kind === "clear") {
    return eligible.map((layer) => ({ id: layer.id, patch: { motion: undefined } }));
  }

  if (action.kind === "stagger") {
    const ordered = sortByReadingOrder(eligible);
    return ordered.map((layer, index) => {
      const step = Math.min(motionStepLimits.max, index);
      // Si la capa aún no tenía animación activa, le asigna una entrada suave para que el paso surta efecto.
      const basePatch: Partial<LayerMotion> = layer.motion
        ? { step }
        : { entrance: acceptsDrawStroke(layer) ? "drawStroke" : "fadeUp", step };
      return { id: layer.id, patch: { motion: patchLayerMotion(layer.motion, basePatch) } };
    });
  }

  const updates: LayerMotionUpdate[] = [];
  for (const layer of eligible) {
    const safePatch: Partial<LayerMotion> = { ...action.patch };
    // Si alguna capa de la selección no admite drawStroke, cae limpiamente a fade.
    if (safePatch.entrance === "drawStroke" && !acceptsDrawStroke(layer)) {
      safePatch.entrance = "fade";
    }
    // Filtra efectos restringidos por tipo/estilo para no corromper el documento v1 en selecciones mixtas.
    if (safePatch.idle === "marquee" && !acceptsMarqueeMotion(layer)) delete safePatch.idle;
    if (safePatch.textReveal && safePatch.textReveal !== "none" && !acceptsTextReveal(layer)) delete safePatch.textReveal;
    if (safePatch.camera && safePatch.camera !== "none" && !acceptsCamera(layer)) delete safePatch.camera;
    if (safePatch.cameraIntensity && !acceptsCamera(layer)) delete safePatch.cameraIntensity;
    if (safePatch.dataReveal && !acceptsDataReveal(layer)) delete safePatch.dataReveal;
    if (safePatch.countUp && !acceptsCountUp(layer)) delete safePatch.countUp;
    if (safePatch.progressSync && safePatch.progressSync !== "none" && !acceptsProgressSync(layer)) delete safePatch.progressSync;
    if (safePatch.emphasisStep !== undefined && (!safePatch.emphasis || safePatch.emphasis === "none") && (!layer.motion?.emphasis || layer.motion.emphasis === "none")) {
      delete safePatch.emphasisStep;
    }
    if (Object.keys(safePatch).length === 0) continue;
    updates.push({
      id: layer.id,
      patch: { motion: patchLayerMotion(layer.motion, safePatch) },
    });
  }
  return updates;
}

/** Esquema Zod de la operación de receta `{ op: "choreograph", preset, withExit?, autoHold?, holdPace?, layers?, speed? }`. */
export function choreographChangeSchema<T extends z.ZodType>(layerRef: T) {
  return z.strictObject({
    op: z.literal("choreograph"),
    preset: z.enum(choreographyPresets).describe("Preset editorial de coreografía automática: editorial, dinamico, datos o limpiar."),
    withExit: z.boolean().optional().describe("true para añadir salidas coordinadas (exit) al cierre de la lámina."),
    autoHold: z.boolean().optional().describe("true para ajustar automáticamente motion.holdSeconds según el texto visible y gráficas de la lámina."),
    holdPace: z.enum(motionReadingPaces).optional().describe("Ritmo de lectura al calcular la pausa automática: normal (defecto), pausado (educativo, hasta 12 s) o presentacion (exposición/narrado en MP4, 10..20 s)."),
    layers: z.array(layerRef).min(1).max(200).optional().describe("Subconjunto opcional de capas; si se omite aplica a todas las capas visibles encima del fondo."),
    speed: z.number().min(motionSpeedLimits.min).max(motionSpeedLimits.max).optional().describe("Velocidad opcional (0.5..2) aplicada a las capas coreografiadas."),
  }).describe("Asigna automáticamente entrada, orden step, dataReveal, countUp, salida opcional y pausa de lectura sugerida.");
}

/** Normaliza alias, extracción desde `set` y coerción de tipos en `op: "choreograph"` antes de validar con Zod. */
export function normalizeChoreographChange(
  change: Record<string, unknown>,
  set?: Record<string, unknown>,
): void {
  if (set) {
    for (const key of ["preset", "withExit", "conSalida", "salidas", "autoHold", "pausaAuto", "ajustarPausa", "holdPace", "ritmoLectura", "layers", "speed"] as const) {
      if (change[key] === undefined && set[key] !== undefined) {
        change[key] = set[key];
        delete set[key];
      }
    }
  }
  if (typeof change.preset === "string") {
    const folded = change.preset.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (folded === "dynamic" || folded === "redes" || folded === "social") change.preset = "dinamico";
    else if (folded === "data" || folded === "kpi" || folded === "graficas") change.preset = "datos";
    else if (folded === "clean" || folded === "clear" || folded === "none" || folded === "quitar") change.preset = "limpiar";
    else if (folded === "suave" || folded === "clean-editorial") change.preset = "editorial";
    else change.preset = folded;
  }
  if (change.conSalida !== undefined && change.withExit === undefined) {
    change.withExit = change.conSalida;
    delete change.conSalida;
  }
  if (change.salidas !== undefined && change.withExit === undefined) {
    change.withExit = change.salidas;
    delete change.salidas;
  }
  if (change.pausaAuto !== undefined && change.autoHold === undefined) {
    change.autoHold = change.pausaAuto;
    delete change.pausaAuto;
  }
  if (change.ajustarPausa !== undefined && change.autoHold === undefined) {
    change.autoHold = change.ajustarPausa;
    delete change.ajustarPausa;
  }
  if (change.ritmoLectura !== undefined && change.holdPace === undefined) {
    change.holdPace = change.ritmoLectura;
    delete change.ritmoLectura;
  }
  if (change.holdPace !== undefined) change.holdPace = normalizeMotionReadingPace(change.holdPace);
  if (change.withExit === "true") change.withExit = true;
  if (change.withExit === "false") change.withExit = false;
  if (change.autoHold === "true") change.autoHold = true;
  if (change.autoHold === "false") change.autoHold = false;
  if (typeof change.speed === "string") {
    const parsed = Number(change.speed.trim().replace(/x$/i, ""));
    if (Number.isFinite(parsed)) change.speed = parsed;
  }
}

/** Aplica la operación `choreograph` mutando en sitio las capas elegibles del documento en composición. */
export function applyChoreographChange<T extends LayerData, R = unknown>(
  doc: { width: number; height?: number; layers: T[]; motion?: DocumentMotion },
  change: { preset: ChoreographyPreset; withExit?: boolean; autoHold?: boolean; holdPace?: MotionReadingPace; layers?: readonly R[]; speed?: number },
  resolveLayer: (ref: R) => T,
): void {
  let onlyIds: Set<string> | undefined;
  if (change.layers?.length) {
    const resolved = change.layers.map((ref) => resolveLayer(ref));
    const unsupported = resolved.find((layer) => !acceptsLayerMotion(layer));
    if (unsupported) {
      throw Error(`La capa «${unsupported.name}» no admite animación.`);
    }
    if (resolved.some((layer) => layer.locked)) {
      throw Error("Desbloquea las capas antes de aplicar coreografía.");
    }
    onlyIds = new Set(resolved.map((layer) => layer.id));
  }
  const updates = buildChoreographyPatches(doc.layers, {
    preset: change.preset,
    withExit: change.withExit,
    canvasWidth: doc.width,
    canvasHeight: doc.height,
    speed: change.speed,
    onlyIds,
  });
  const byId = new Map(doc.layers.map((layer) => [layer.id, layer]));
  for (const { id, patch } of updates) {
    const target = byId.get(id);
    if (target) Object.assign(target, patch);
  }
  // Si se pidió ajuste automático de lectura (o `holdPace`), calcula y fija `doc.motion.holdSeconds` sobre las capas actuales.
  const wantsAutoHold = change.autoHold === true || (change.holdPace !== undefined && change.autoHold !== false);
  if (wantsAutoHold && change.preset !== "limpiar") {
    const holdSeconds = estimateSlideReadingPace(doc, change.holdPace ?? "normal").recommendedHoldSeconds;
    const cleaned = cleanDocumentMotion({ ...doc.motion, holdSeconds });
    if (cleaned) doc.motion = cleaned;
    else delete doc.motion;
  }
}

export { motionEntrances, motionExits, motionIdles };
