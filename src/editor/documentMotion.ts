import { z } from "zod";

/**
 * Contrato declarativo y utilidades puras para el ritmo global de animación del documento (`doc.motion`).
 *
 * Permite ajustar tanto la velocidad general de la coreografía (`speed`, de `0.5×` a `2×`)
 * como la pausa final de lectura (`holdSeconds`, de `0.5` a `20 s`), manteniendo 100 % de
 * compatibilidad con `.qroma` v1 y esquemas válidos para Gemini (sin números dentro de `enum`).
 */

/** Rango y paso compartidos para la velocidad de animación global y por capa. */
export const motionSpeedLimits = {
  min: 0.5,
  max: 2,
  step: 0.05,
  default: 1,
} as const;

/** Atajos editoriales rápidos mostrados en el reproductor y en el diálogo de exportación. */
export const motionSpeedPresets = [0.75, 0.9, 1, 1.25, 1.5] as const;

/** Rango y valor por defecto (en segundos) de la pausa final de lectura tras las entradas. */
export const motionHoldLimits = {
  min: 0.5,
  max: 20,
  step: 0.1,
  defaultSeconds: 1.8,
} as const;

/** Presets holgados de pausa fija (en segundos) mostrados en el Inspector para carruseles largos y presentaciones MP4. */
export const motionHoldPresets = [12, 16, 20] as const;

/** Ritmos de cálculo automático para `autoHold` / pausa de lectura en recetas e Inspector. */
export const motionReadingPaces = ["normal", "pausado", "presentacion"] as const;
export type MotionReadingPace = (typeof motionReadingPaces)[number];

const motionReadingPaceAliases: Record<string, MotionReadingPace> = {
  normal: "normal",
  estandar: "normal",
  editorial: "normal",
  default: "normal",
  pausado: "pausado",
  pausada: "pausado",
  lento: "pausado",
  lenta: "pausado",
  tranquilo: "pausado",
  tranquila: "pausado",
  educativo: "pausado",
  educativa: "pausado",
  holgado: "pausado",
  slow: "pausado",
  relaxed: "pausado",
  presentacion: "presentacion",
  presentacionmp4: "presentacion",
  presentation: "presentacion",
  narrado: "presentacion",
  narrada: "presentacion",
  ponencia: "presentacion",
  exposicion: "presentacion",
  conferencia: "presentacion",
  deck: "presentacion",
  speech: "presentacion",
  talk: "presentacion",
  muypausado: "presentacion",
};

/** Traduce un texto o alias conocido al valor canónico de `holdPace` (`"normal"`, `"pausado"` o `"presentacion"`). */
export function normalizeMotionReadingPace(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s_-]+/g, "");
  return motionReadingPaceAliases[key] ?? value;
}

/** Modos de movimiento ambiental sutil aplicables a fondos degradados o auroras (`doc.motion.ambientBackground`). */
export const motionAmbientBackgrounds = ["none", "breathe", "drift", "flow"] as const;
export type MotionAmbientBackground = (typeof motionAmbientBackgrounds)[number];

/** Carácter global de curvas y dinamismo del movimiento (`doc.motion.feel`). */
export const motionFeels = ["suave", "agil", "elastico"] as const;
export type MotionFeel = (typeof motionFeels)[number];

/** Etiquetas y descripciones en español para el selector de carácter en el Inspector. */
export const motionFeelMeta: Record<MotionFeel, { label: string; hint: string }> = {
  suave: { label: "Suave (Editorial)", hint: "Desaceleración clásica y fluida para marcas, historias y carruseles." },
  agil: { label: "Ágil (Preciso)", hint: "Arranque rápido y frenado seco sin rebote, ideal para datos y producto." },
  elastico: { label: "Elástico (Juguetón)", hint: "Rebote sutil y mayor recorrido para Reels, anuncios y redes." },
};

const motionFeelAliases: Record<string, MotionFeel> = {
  suave: "suave",
  editorial: "suave",
  smooth: "suave",
  calm: "suave",
  calma: "suave",
  default: "suave",
  agil: "agil",
  snappy: "agil",
  sharp: "agil",
  crisp: "agil",
  preciso: "agil",
  corporativo: "agil",
  rapido: "agil",
  elastico: "elastico",
  elastic: "elastico",
  bouncy: "elastico",
  spring: "elastico",
  jugueton: "elastico",
  playful: "elastico",
  dinamico: "elastico",
};

/** Traduce un texto o alias conocido al valor canónico de `doc.motion.feel`, conservando desconocidos para validación. */
export function normalizeMotionFeel(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s_-]+/g, "");
  return motionFeelAliases[key] ?? value;
}

/**
 * Esquema estricto de `doc.motion` en el documento v1 (`.qroma`), en recetas y en series.
 * Todos los campos son opcionales; si coinciden con los valores por defecto se omiten al limpiar.
 */
export const documentMotionSchema = z.strictObject({
  speed: z.number().min(motionSpeedLimits.min).max(motionSpeedLimits.max)
    .describe("Ritmo global de la lámina (0.5 = más pausado, 1 = normal, 2 = doble de ágil). Escala el escalonamiento, las entradas, los datos y las transiciones.")
    .optional(),
  holdSeconds: z.number().min(motionHoldLimits.min).max(motionHoldLimits.max)
    .describe("Pausa final de lectura en segundos tras terminar todas las entradas (0.5 a 20 s, defecto 1.8 s).")
    .optional(),
  ambientBackground: z.enum(motionAmbientBackgrounds)
    .describe("Movimiento ambiental sutil para fondos degradados o auroras (backgroundAurora, gradientLinear, gradientRadial, gradientTrio, backgroundHalo, spectrum): none (quieto), breathe (respiración lenta de difusión/radio), drift (órbita angular orgánica) o flow (rotación angular continua 0°→360°).")
    .optional(),
  feel: z.enum(motionFeels)
    .describe("Carácter global de las curvas de animación: suave (editorial clásico, defecto), agil (preciso y seco sin rebote) o elastico (resorte expresivo para redes).")
    .optional(),
  loop: z.boolean()
    .describe("Si es true, ajusta la duración del clip y sincroniza las ondas continuas (idle, fondo vivo y textMarquee) para cerrar exactamente en fase al terminar, ideal para GIF y bucles en redes.")
    .optional(),
});

export type DocumentMotion = z.infer<typeof documentMotionSchema>;

/**
 * Esquema de `motion` en la raíz de recetas y series: extiende el contrato v1 con `autoHold`
 * y `holdPace` (sin `anyOf` ni números en `enum` para Gemini), que se resuelven a `holdSeconds`
 * numérico al componer.
 */
export const recipeDocumentMotionSchema = documentMotionSchema.extend({
  autoHold: z.boolean()
    .describe("Si es true, calcula automáticamente motion.holdSeconds (1.2..20 s) según el texto visible y las gráficas de la lámina.")
    .optional(),
  holdPace: z.enum(motionReadingPaces)
    .describe("Ritmo de cálculo de la pausa de lectura automática: normal (editorial, defecto), pausado (educativo, hasta 12 s) o presentacion (exposición/narrado en MP4, 10..20 s). Si se indica sin holdSeconds fijo, activa el ajuste automático.")
    .optional(),
});

export type RecipeDocumentMotion = z.infer<typeof recipeDocumentMotionSchema>;

/** Redondea a dos decimales para evitar ruido binario de punto flotante en el JSON del documento. */
export function roundMotionNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Acota una velocidad opcional al rango válido `[0.5, 2]` con respaldo en `1`. */
export function clampMotionSpeed(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return motionSpeedLimits.default;
  return roundMotionNumber(Math.max(motionSpeedLimits.min, Math.min(motionSpeedLimits.max, value)));
}

/** Acota la pausa final opcional al rango válido `[0.5, 20]` segundos con respaldo en `1.8 s`. */
export function clampMotionHoldSeconds(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return motionHoldLimits.defaultSeconds;
  return roundMotionNumber(Math.max(motionHoldLimits.min, Math.min(motionHoldLimits.max, value)));
}

/**
 * Limpia valores neutros (`speed === 1`, `holdSeconds === 1.8`, `ambientBackground === "none"`, `feel === "suave"`)
 * y devuelve `undefined` cuando no queda ningún ajuste distinto del defecto, manteniendo limpios los `.qroma`.
 */
export function cleanDocumentMotion(motion: DocumentMotion | undefined): DocumentMotion | undefined {
  if (!motion) return undefined;
  const cleaned: DocumentMotion = {};
  if (motion.speed !== undefined && Number.isFinite(motion.speed)) {
    const speed = clampMotionSpeed(motion.speed);
    if (Math.abs(speed - motionSpeedLimits.default) >= 1e-4) cleaned.speed = speed;
  }
  if (motion.holdSeconds !== undefined && Number.isFinite(motion.holdSeconds)) {
    const holdSeconds = clampMotionHoldSeconds(motion.holdSeconds);
    if (Math.abs(holdSeconds - motionHoldLimits.defaultSeconds) >= 1e-4) cleaned.holdSeconds = holdSeconds;
  }
  if (motion.ambientBackground && motion.ambientBackground !== "none") {
    cleaned.ambientBackground = motion.ambientBackground;
  }
  if (motion.feel && motion.feel !== "suave") {
    cleaned.feel = motion.feel;
  }
  if (motion.loop === true) {
    cleaned.loop = true;
  }
  return cleaned.speed !== undefined
    || cleaned.holdSeconds !== undefined
    || cleaned.ambientBackground !== undefined
    || cleaned.feel !== undefined
    || cleaned.loop === true
    ? cleaned
    : undefined;
}

/** Devuelve true cuando el documento tiene activado el modo bucle perfecto (`doc.motion.loop`). */
export function resolveDocumentLoop(motion: DocumentMotion | undefined): boolean {
  return motion?.loop === true;
}

/** Devuelve el carácter global de curvas efectivo del documento (`"suave"` por defecto). */
export function resolveDocumentFeel(motion: DocumentMotion | undefined): MotionFeel {
  return motion?.feel ?? "suave";
}

/** Devuelve el modo de fondo vivo efectivo del documento (`"none"` por defecto). */
export function resolveDocumentAmbientBackground(motion: DocumentMotion | undefined): MotionAmbientBackground {
  return motion?.ambientBackground ?? "none";
}

/** Devuelve el factor de ritmo efectivo del documento (`0.5..2`, defecto `1`). */
export function resolveDocumentSpeed(motion: DocumentMotion | undefined): number {
  return clampMotionSpeed(motion?.speed);
}

/** Devuelve la pausa final efectiva del documento en milisegundos (`500..20000`, defecto `1800`). */
export function resolveDocumentHoldMs(motion: DocumentMotion | undefined): number {
  return Math.round(clampMotionHoldSeconds(motion?.holdSeconds) * 1000);
}

/** Devuelve el factor de velocidad efectivo de una capa individual (`0.5..2`, defecto `1`). */
export function resolveLayerSpeed(speed: number | undefined): number {
  return clampMotionSpeed(speed);
}

/**
 * Calcula la velocidad combinada de una capa multiplicando el ritmo global del documento
 * por la velocidad propia de la capa (`0.25..4.0`).
 */
export function effectiveLayerSpeed(
  docMotion: DocumentMotion | undefined,
  layerSpeed: number | undefined,
): number {
  return resolveDocumentSpeed(docMotion) * resolveLayerSpeed(layerSpeed);
}

/**
 * Devuelve una copia inmutable del documento con `doc.motion` actualizado o limpiado.
 * Sigue el mismo patrón de `documentWithNotes` y `documentWithPalette` para integrarse con Deshacer/Rehacer.
 */
export function documentWithMotion<T extends { motion?: DocumentMotion }>(
  doc: T,
  motion: DocumentMotion | null | undefined,
): T {
  const next = { ...doc };
  const cleaned = motion === null ? undefined : cleanDocumentMotion(motion);
  if (cleaned !== undefined) next.motion = cleaned;
  else delete next.motion;
  return next;
}

/**
 * Aplica sobre el documento el ritmo global recibido en una receta o serie.
 * `undefined` conserva el existente; `null` restablece los valores por defecto.
 */
export function rememberDocumentMotion(
  doc: { motion?: DocumentMotion },
  motion: DocumentMotion | null | undefined,
): void {
  if (motion === undefined) return;
  const cleaned = motion === null ? undefined : cleanDocumentMotion(motion);
  if (cleaned !== undefined) doc.motion = cleaned;
  else delete doc.motion;
}

/**
 * Combina el bloque `motion` heredado de la raíz de una serie con el bloque `motion` propio
 * de una lámina (`slides[i].motion`), aplicando mezcla parcial para que la lámina conserve
 * `speed`, `feel`, `holdSeconds`, `autoHold` o `ambientBackground` de la serie salvo en los
 * campos que sobrescribe explícitamente.
 *
 * Reglas de prioridad:
 * - Si `slideMotion` es `undefined`, hereda íntegro `seriesMotion`.
 * - Si `slideMotion` es `null`, restablece el ritmo de esa lámina sin heredar la serie.
 * - Si la lámina fija un `holdSeconds` explícito (sin `autoHold`), descarta `autoHold` heredado.
 * - Si la lámina activa `autoHold: true` (sin `holdSeconds`), descarta un `holdSeconds` fijo heredado
 *   para que la pausa automática de lectura pueda calcularse en esa lámina.
 */
export function mergeSeriesSlideMotion(
  seriesMotion: Record<string, unknown> | null | undefined,
  slideMotion: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null | undefined {
  if (slideMotion === undefined) return seriesMotion;
  if (slideMotion === null) return null;
  if (!seriesMotion) return { ...slideMotion };

  const merged: Record<string, unknown> = { ...seriesMotion, ...slideMotion };
  // Una pausa numérica explícita en la lámina prevalece sobre `autoHold`/`holdPace` heredados de la serie.
  if (slideMotion.holdSeconds !== undefined && slideMotion.autoHold === undefined && slideMotion.holdPace === undefined) {
    delete merged.autoHold;
    delete merged.holdPace;
  }
  // Activar `autoHold: true` o fijar `holdPace` en la lámina retira una pausa fija heredada para recalcularla al componer.
  if ((slideMotion.autoHold === true || slideMotion.holdPace !== undefined) && slideMotion.holdSeconds === undefined) {
    delete merged.holdSeconds;
  }
  return merged;
}

/**
 * Resuelve y guarda `motion` de una receta o serie tras aplicar todas sus operaciones `changes`:
 * - Si `motion` es `undefined`, conserva cualquier ajuste previo (p. ej. `choreograph` con `autoHold`).
 * - Si `motion` es `null`, limpia todo `doc.motion`.
 * - Si `motion.autoHold` es `true` o viene `motion.holdPace` (sin `holdSeconds` explícito), calcula `holdSeconds` con `resolveAutoHold`.
 * - Si `motion` trae solo otros campos (como `feel` o `ambientBackground`), preserva un `holdSeconds` ya calculado por `choreograph`.
 */
export function applyRecipeDocumentMotion(
  doc: { motion?: DocumentMotion },
  motion: RecipeDocumentMotion | null | undefined,
  resolveAutoHold?: (pace: MotionReadingPace) => number,
): void {
  if (motion === undefined) return;
  if (motion === null) {
    delete doc.motion;
    return;
  }
  const { autoHold, holdPace, ...explicit } = motion;
  const next: DocumentMotion = {
    ...(doc.motion ?? {}),
    ...explicit,
  };
  const wantsAutoHold = autoHold === true || (holdPace !== undefined && autoHold !== false);
  if (wantsAutoHold && explicit.holdSeconds === undefined && resolveAutoHold) {
    next.holdSeconds = resolveAutoHold(holdPace ?? "normal");
  }
  const cleaned = cleanDocumentMotion(next);
  if (cleaned !== undefined) doc.motion = cleaned;
  else delete doc.motion;
}

/**
 * Devuelve una copia ligera del documento con un multiplicador temporal de velocidad de exportación
 * aplicado sobre su ritmo propio, acotado al contrato `[0.5, 2]` y sin mutar el documento guardado.
 * Si el documento heredaba `series.autoAdvanceSeconds`, también lo escala por `1 / factor`
 * para que la duración total del video/GIF responda al multiplicador (respetando overrides explícitos).
 */
export function applyExportSpeedMultiplier<
  T extends { motion?: DocumentMotion; series?: { autoAdvanceSeconds?: number } },
>(
  doc: T,
  multiplier: number | undefined,
): T {
  if (multiplier === undefined || !Number.isFinite(multiplier)) return doc;
  const factor = clampMotionSpeed(multiplier);
  if (Math.abs(factor - 1) < 1e-4) return doc;
  const combinedSpeed = clampMotionSpeed(resolveDocumentSpeed(doc.motion) * factor);
  const next = documentWithMotion(doc, { ...doc.motion, speed: combinedSpeed });
  const inheritedAdvance = next.series?.autoAdvanceSeconds;
  if (inheritedAdvance !== undefined && Number.isFinite(inheritedAdvance)) {
    const scaledAdvance = roundMotionNumber(Math.max(0.5, Math.min(30, inheritedAdvance / factor)));
    return {
      ...next,
      series: { ...next.series, autoAdvanceSeconds: scaledAdvance },
    };
  }
  return next;
}
