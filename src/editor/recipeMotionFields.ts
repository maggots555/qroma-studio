import { normalizeMotionFeel, normalizeMotionReadingPace, type MotionAmbientBackground } from "./documentMotion";
import { foldEmphasisAliases } from "./motionEmphasis";
import { foldProgressSyncAliases } from "./motionProgressBar";
import {
  patchLayerMotion,
  type LayerMotion,
  type MotionCamera,
  type MotionEntrance,
  type MotionExit,
  type MotionIdle,
  type MotionTextReveal,
} from "./layerMotion";
import { normalizeCameraIntensityValue } from "./photoCameraMotion";
import { aliasKey, asRecord } from "./recipeValues";

/**
 * Normaliza los campos de animación (`motion`) que llegan en recetas de IA o plantillas externas
 * hacia el formato estricto de `layerMotionSchema` en `layerMotion.ts`.
 *
 * Acepta alias frecuentes en inglés y español (como `fade-up`, `pop-scale`, `draw-stroke`,
 * `data-reveal`, `order`, `stagger`, `flotar`) sin inventar campos fuera del contrato v1.
 */

const entranceAliases: Record<string, MotionEntrance> = {
  none: "none",
  ninguna: "none",
  ninguno: "none",
  off: "none",
  fade: "fade",
  fadein: "fade",
  desvanecer: "fade",
  aparecer: "fade",
  fadeup: "fadeUp",
  slideup: "fadeUp",
  rise: "fadeUp",
  subir: "fadeUp",
  subidasuave: "fadeUp",
  fadedown: "fadeDown",
  slidedown: "fadeDown",
  drop: "fadeDown",
  bajar: "fadeDown",
  bajadasuave: "fadeDown",
  fadeleft: "fadeLeft",
  slideleft: "fadeLeft",
  izquierda: "fadeLeft",
  entradaizquierda: "fadeLeft",
  faderight: "fadeRight",
  slideright: "fadeRight",
  derecha: "fadeRight",
  entradaderecha: "fadeRight",
  pop: "popScale",
  popscale: "popScale",
  scale: "popScale",
  scalein: "popScale",
  zoom: "zoomIn",
  zoomin: "zoomIn",
  acercar: "zoomIn",
  spring: "popScale",
  bounce: "bounceIn",
  bouncein: "bounceIn",
  rebote: "bounceIn",
  tilt: "tiltIn",
  tiltin: "tiltIn",
  inclinacion: "tiltIn",
  inclinar: "tiltIn",
  blur: "blurIn",
  blurin: "blurIn",
  enfoque: "blurIn",
  enfocar: "blurIn",
  wipe: "wipeLeft",
  wipeleft: "wipeLeft",
  cortina: "wipeLeft",
  cortinaizquierda: "wipeLeft",
  wiperight: "wipeRight",
  cortinaderecha: "wipeRight",
  wipeup: "wipeUp",
  cortinaarriba: "wipeUp",
  wipedown: "wipeDown",
  cortinaabajo: "wipeDown",
  draw: "drawStroke",
  drawstroke: "drawStroke",
  stroke: "drawStroke",
  trazar: "drawStroke",
  trazo: "drawStroke",
};

const idleAliases: Record<string, MotionIdle> = {
  none: "none",
  ninguno: "none",
  off: "none",
  float: "float",
  flotar: "float",
  flotacion: "float",
  bob: "float",
  breathe: "pulse",
  respirar: "pulse",
  pulse: "pulse",
  pulsar: "pulse",
  pulso: "pulse",
  sway: "sway",
  vaiven: "sway",
  balanceo: "sway",
  spin: "spinSlow",
  spinslow: "spinSlow",
  girar: "spinSlow",
  girolento: "spinSlow",
  rotate: "spinSlow",
  shimmer: "shimmer",
  destello: "shimmer",
  brillo: "shimmer",
  nudge: "nudge",
  guino: "nudge",
  atencion: "nudge",
  marquee: "marquee",
  marquesina: "marquee",
  cinta: "marquee",
  scroll: "marquee",
};

const exitAliases: Record<string, MotionExit> = {
  none: "none",
  ninguna: "none",
  ninguno: "none",
  off: "none",
  fade: "fade",
  fadeout: "fade",
  desvanecer: "fade",
  salir: "fade",
  fadeup: "fadeUp",
  slideup: "fadeUp",
  subir: "fadeUp",
  fadedown: "fadeDown",
  slidedown: "fadeDown",
  bajar: "fadeDown",
  fadeleft: "fadeLeft",
  slideleft: "fadeLeft",
  izquierda: "fadeLeft",
  faderight: "fadeRight",
  slideright: "fadeRight",
  derecha: "fadeRight",
  pop: "popScale",
  popscale: "popScale",
  scale: "popScale",
  scaleout: "popScale",
  tilt: "tiltOut",
  tiltout: "tiltOut",
  inclinar: "tiltOut",
  zoomout: "zoomOut",
  alejar: "zoomOut",
  blur: "blurOut",
  blurout: "blurOut",
  desenfoque: "blurOut",
};

const textRevealAliases: Record<string, MotionTextReveal> = {
  none: "none",
  ninguno: "none",
  off: "none",
  words: "words",
  word: "words",
  palabras: "words",
  palabraporpalabra: "words",
  lines: "lines",
  line: "lines",
  renglones: "lines",
  lineas: "lines",
  renglonporrenglon: "lines",
  highlight: "highlight",
  resaltado: "highlight",
  marcador: "highlight",
  marker: "highlight",
  mask: "maskUp",
  maskup: "maskUp",
  mascara: "maskUp",
  cortina: "maskUp",
  typewriter: "typewriter",
  maquina: "typewriter",
  escribir: "typewriter",
  caracteres: "typewriter",
};

const cameraAliases: Record<string, MotionCamera> = {
  none: "none",
  ninguna: "none",
  ninguno: "none",
  off: "none",
  zoomin: "zoomIn",
  acercar: "zoomIn",
  acercamiento: "zoomIn",
  kenburns: "zoomIn",
  zoomout: "zoomOut",
  alejar: "zoomOut",
  alejamiento: "zoomOut",
  panleft: "panLeft",
  paneoizquierda: "panLeft",
  izquierda: "panLeft",
  panright: "panRight",
  paneoderecha: "panRight",
  derecha: "panRight",
  panup: "panUp",
  paneoarriba: "panUp",
  arriba: "panUp",
  pandown: "panDown",
  paneoabajo: "panDown",
  abajo: "panDown",
  zoompan: "zoomPan",
  diagonal: "zoomPan",
  documental: "zoomPan",
};

const ambientBackgroundAliases: Record<string, MotionAmbientBackground> = {
  none: "none",
  quieto: "none",
  ninguno: "none",
  off: "none",
  breathe: "breathe",
  respirar: "breathe",
  pulse: "breathe",
  pulso: "breathe",
  drift: "drift",
  orbita: "drift",
  deriva: "drift",
  orbit: "drift",
  flow: "flow",
  flujo: "flow",
  fluir: "flow",
  continuo: "flow",
};

/** Traduce un texto o alias conocido a un nombre canónico de entrada, conservando desconocidos para validación. */
function normalizeEntranceValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return entranceAliases[key] ?? value;
}

/** Traduce un texto o alias conocido a un nombre canónico de salida `exit`. */
function normalizeExitValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return exitAliases[key] ?? value;
}

/** Traduce un texto o alias conocido a un nombre canónico de movimiento ambiental `idle`. */
function normalizeIdleValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return idleAliases[key] ?? value;
}

/** Traduce un texto o alias conocido a un nombre canónico de revelado tipográfico `textReveal`. */
function normalizeTextRevealValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return textRevealAliases[key] ?? value;
}

/** Traduce un texto o alias conocido a un nombre canónico de cámara fotográfica `camera`. */
function normalizeCameraValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return cameraAliases[key] ?? value;
}

/** Traduce un texto o alias conocido a un nombre canónico de fondo vivo `ambientBackground`. */
function normalizeAmbientBackgroundValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return ambientBackgroundAliases[key] ?? value;
}

/** Convierte booleanos en texto ("true"/"false") a booleanos reales. */
function normalizeBoolean(value: unknown): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

/** Convierte un índice de paso enviado como texto numérico (p. ej. "2") a entero. */
function normalizeStep(value: unknown): unknown {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return value;
}

/** Convierte una velocidad o pausa enviada como texto numérico (p. ej. "0.8" o "1.25x") a número. */
function normalizeMotionFloat(value: unknown): unknown {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/[x×s]$/i, "").trim();
    if (/^\d+(?:\.\d+)?$/.test(cleaned)) return Number(cleaned);
  }
  return value;
}

/**
 * Sube alias de animación escritos en la raíz de `set` (como `entrance`, `dataReveal`, `idle`,
 * `animation` o `motionStep`) al objeto `set.motion` y normaliza sus valores.
 * Conserva `motion: null` para permitir quitar una animación existente en `op: "edit"`.
 */
export function foldMotionFields(set: Record<string, unknown>): void {
  // Permite `animation` como sinónimo de `motion` cuando no se indicó `motion`.
  if (set.motion === undefined && set.animation !== undefined) {
    set.motion = set.animation;
  }
  delete set.animation;

  // `motion: null` expresa la intención explícita de borrar la animación al editar una capa.
  if (set.motion === null) return;

  const rawMotion = asRecord(set.motion);
  const motion: Record<string, unknown> = rawMotion ? { ...rawMotion } : {};
  let touched = rawMotion !== null;

  // Absorbe campos sueltos frecuentes que el modelo puede mandar directamente en `set`.
  const rootAliases: Array<
    [string, "entrance" | "step" | "dataReveal" | "countUp" | "textReveal" | "camera" | "cameraIntensity" | "idle" | "exit" | "speed"]
  > = [
    ["entrance", "entrance"], ["motionEntrance", "entrance"], ["entrada", "entrance"],
    ["dataReveal", "dataReveal"], ["data-reveal", "dataReveal"], ["data_reveal", "dataReveal"],
    ["countUp", "countUp"], ["count-up", "countUp"], ["count_up", "countUp"], ["conteo", "countUp"],
    ["textReveal", "textReveal"], ["text-reveal", "textReveal"], ["text_reveal", "textReveal"], ["reveladoTexto", "textReveal"],
    ["camera", "camera"], ["camara", "camera"], ["kenBurns", "camera"], ["ken-burns", "camera"],
    ["cameraIntensity", "cameraIntensity"], ["camera-intensity", "cameraIntensity"], ["camera_intensity", "cameraIntensity"], ["intensidadCamara", "cameraIntensity"],
    ["idle", "idle"], ["motionIdle", "idle"],
    ["exit", "exit"], ["motionExit", "exit"], ["salida", "exit"],
    ["motionStep", "step"], ["stagger", "step"], ["motionSpeed", "speed"],
  ];
  for (const [alias, canonical] of rootAliases) {
    if (set[alias] !== undefined) {
      if (motion[canonical] === undefined) motion[canonical] = set[alias];
      delete set[alias];
      touched = true;
    }
  }

  if (foldEmphasisAliases(set, motion)) touched = true;
  if (foldProgressSyncAliases(set, motion)) touched = true;

  // `order` y `step` solo se suben desde `set` si ya existe otro campo de animación o vienen dentro de `motion`.
  if (touched) {
    for (const stepAlias of ["step", "order", "orden", "paso"] as const) {
      if (set[stepAlias] !== undefined) {
        if (motion.step === undefined) motion.step = set[stepAlias];
        delete set[stepAlias];
      }
    }
  }

  if (!touched) return;

  // Normaliza alias internos dentro del objeto `motion`.
  const nestedAliases: Array<
    [string, "entrance" | "step" | "dataReveal" | "countUp" | "textReveal" | "camera" | "cameraIntensity" | "idle" | "exit" | "speed"]
  > = [
    ["entrada", "entrance"], ["type", "entrance"],
    ["order", "step"], ["orden", "step"], ["paso", "step"], ["stagger", "step"],
    ["data-reveal", "dataReveal"], ["data_reveal", "dataReveal"], ["reveal", "dataReveal"],
    ["count-up", "countUp"], ["count_up", "countUp"], ["conteo", "countUp"], ["contar", "countUp"],
    ["text-reveal", "textReveal"], ["text_reveal", "textReveal"], ["reveladoTexto", "textReveal"],
    ["camara", "camera"], ["kenBurns", "camera"], ["ken-burns", "camera"],
    ["camera-intensity", "cameraIntensity"], ["camera_intensity", "cameraIntensity"], ["intensidadCamara", "cameraIntensity"], ["intensidad-camara", "cameraIntensity"],
    ["ambient", "idle"], ["loop", "idle"],
    ["salida", "exit"], ["out", "exit"],
    ["velocidad", "speed"], ["ritmo", "speed"], ["rate", "speed"],
  ];
  for (const [alias, canonical] of nestedAliases) {
    if (motion[alias] !== undefined) {
      if (motion[canonical] === undefined) motion[canonical] = motion[alias];
      delete motion[alias];
    }
  }

  if (motion.entrance !== undefined) motion.entrance = normalizeEntranceValue(motion.entrance);
  if (motion.exit !== undefined) motion.exit = normalizeExitValue(motion.exit);
  if (motion.idle !== undefined) motion.idle = normalizeIdleValue(motion.idle);
  if (motion.textReveal !== undefined) motion.textReveal = normalizeTextRevealValue(motion.textReveal);
  if (motion.camera !== undefined) motion.camera = normalizeCameraValue(motion.camera);
  if (motion.cameraIntensity !== undefined) motion.cameraIntensity = normalizeCameraIntensityValue(motion.cameraIntensity);
  if (motion.dataReveal !== undefined) motion.dataReveal = normalizeBoolean(motion.dataReveal);
  if (motion.countUp !== undefined) motion.countUp = normalizeBoolean(motion.countUp);
  if (motion.step !== undefined) motion.step = normalizeStep(motion.step);
  if (motion.speed !== undefined) motion.speed = normalizeMotionFloat(motion.speed);

  set.motion = motion;
}

/**
 * Normaliza el ritmo global `motion` en la raíz de una receta (`speed`, `holdSeconds`, `ambientBackground`)
 * y absorbe alias frecuentes en español o inglés sin inventar campos fuera del contrato v1.
 * Conserva `motion: null` para restablecer el ritmo al editar un diseño existente.
 */
export function foldDocumentMotion(recipe: Record<string, unknown>): void {
  if (recipe.motion === undefined && recipe.animation !== undefined) {
    recipe.motion = recipe.animation;
  }
  delete recipe.animation;
  if (recipe.motion === null) return;

  const rawMotion = asRecord(recipe.motion);
  const motion: Record<string, unknown> = rawMotion ? { ...rawMotion } : {};
  let touched = rawMotion !== null;

  const rootAliases: Array<[string, "speed" | "holdSeconds" | "ambientBackground" | "feel" | "autoHold" | "holdPace" | "loop"]> = [
    ["motionSpeed", "speed"], ["velocidad", "speed"], ["ritmo", "speed"],
    ["holdSeconds", "holdSeconds"], ["pausaFinal", "holdSeconds"],
    ["autoHold", "autoHold"], ["pausaAuto", "autoHold"],
    ["holdPace", "holdPace"], ["ritmoLectura", "holdPace"], ["modoLectura", "holdPace"],
    ["ambientBackground", "ambientBackground"], ["fondoVivo", "ambientBackground"],
    ["motionFeel", "feel"], ["caracter", "feel"],
    ["buclePerfecto", "loop"], ["motionLoop", "loop"],
  ];
  for (const [alias, canonical] of rootAliases) {
    if (recipe[alias] !== undefined) {
      if (motion[canonical] === undefined) motion[canonical] = recipe[alias];
      delete recipe[alias];
      touched = true;
    }
  }
  if (!touched) return;

  const nestedAliases: Array<[string, "speed" | "holdSeconds" | "ambientBackground" | "feel" | "autoHold" | "holdPace" | "loop"]> = [
    ["velocidad", "speed"], ["ritmo", "speed"], ["rate", "speed"],
    ["hold", "holdSeconds"], ["pausa", "holdSeconds"], ["pausaFinal", "holdSeconds"],
    ["pausaAuto", "autoHold"], ["ajustarPausa", "autoHold"],
    ["ritmoLectura", "holdPace"], ["modoLectura", "holdPace"], ["lectura", "holdPace"],
    ["fondoVivo", "ambientBackground"], ["ambient-background", "ambientBackground"], ["ambient_background", "ambientBackground"], ["backgroundMotion", "ambientBackground"],
    ["caracter", "feel"], ["estiloMovimiento", "feel"], ["easing", "feel"], ["curva", "feel"],
    ["bucle", "loop"], ["buclePerfecto", "loop"], ["cicloPerfecto", "loop"], ["seamlessLoop", "loop"],
  ];
  for (const [alias, canonical] of nestedAliases) {
    if (motion[alias] !== undefined) {
      if (motion[canonical] === undefined) motion[canonical] = motion[alias];
      delete motion[alias];
    }
  }
  // Acepta `holdSeconds: "auto"`, `"pausado"` o `"presentacion"/"narrado"` traduciéndolo a `autoHold` + `holdPace`.
  if (typeof motion.holdSeconds === "string") {
    const foldedHold = aliasKey(motion.holdSeconds);
    if (/^(auto|automatico|lectura|sugerido)$/i.test(foldedHold)) {
      if (motion.autoHold === undefined) motion.autoHold = true;
      delete motion.holdSeconds;
    } else if (/^(pausado|pausada|lento|lenta|tranquilo|educativo|holgado)$/i.test(foldedHold)) {
      if (motion.autoHold === undefined) motion.autoHold = true;
      if (motion.holdPace === undefined) motion.holdPace = "pausado";
      delete motion.holdSeconds;
    } else if (/^(presentacion|presentation|narrado|narrada|ponencia|exposicion|conferencia|deck)$/i.test(foldedHold)) {
      if (motion.autoHold === undefined) motion.autoHold = true;
      if (motion.holdPace === undefined) motion.holdPace = "presentacion";
      delete motion.holdSeconds;
    }
  }
  if (motion.speed !== undefined) motion.speed = normalizeMotionFloat(motion.speed);
  if (motion.holdSeconds !== undefined) motion.holdSeconds = normalizeMotionFloat(motion.holdSeconds);
  if (motion.autoHold !== undefined) motion.autoHold = normalizeBoolean(motion.autoHold);
  if (motion.holdPace !== undefined) motion.holdPace = normalizeMotionReadingPace(motion.holdPace);
  if (motion.ambientBackground !== undefined) {
    motion.ambientBackground = normalizeAmbientBackgroundValue(motion.ambientBackground);
  }
  if (motion.feel !== undefined) motion.feel = normalizeMotionFeel(motion.feel);
  if (motion.loop !== undefined) motion.loop = normalizeBoolean(motion.loop);
  recipe.motion = motion;
}

/**
 * Aplica `set.motion` (incluyendo `null` para quitar la animación) sobre la animación actual
 * de una capa y limpia valores neutros antes de guardar el resultado en el documento v1.
 */
export function resolveRecipeMotion<T extends { motion?: LayerMotion | null }>(
  current: LayerMotion | undefined,
  set: T,
): Omit<T, "motion"> & { motion?: LayerMotion } {
  if (!("motion" in set)) return set as Omit<T, "motion"> & { motion?: LayerMotion };
  const { motion, ...rest } = set;
  return { ...rest, motion: patchLayerMotion(current, motion) };
}
