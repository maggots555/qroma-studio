import { z } from "zod";
import { groupMotionSchema } from "./groupMotion";
import { normalizeGroupStaggerValue } from "./groupMotionStagger";
import { foldMotionFields } from "./recipeMotionFields";
import { asRecord } from "./recipeValues";

/**
 * Esquema y normalización de recetas para animar grupos rígidos (`op: "group-motion"` y
 * `motion` opcional dentro de `op: "group"`).
 *
 * Extraído como módulo hermano de `recipeShape.ts` y `agentComposition.ts` para conservar
 * ambos archivos por debajo del tope de líneas manteniendo la misma semántica de alias.
 */

/** Crea el esquema Zod de la operación `group-motion` para `compositionSchema`. */
export function groupMotionChangeSchema(groupNameSchema: z.ZodType<string>) {
  return z.strictObject({
    op: z.literal("group-motion"),
    group: groupNameSchema,
    motion: groupMotionSchema.nullable(),
  }).describe("Asigna o quita (`motion: null`) una animación rígida compartida a todas las capas de un grupo.");
}

/**
 * Extrae y normaliza `stagger`/`cascada` en objetos de animación de grupo antes de delegar
 * el resto a `foldMotionFields` (donde `stagger` en capas sueltas es alias de `step`).
 */
function extractGroupStagger(sources: Record<string, unknown>[]): unknown {
  let found: unknown;
  for (const src of sources) {
    for (const key of ["stagger", "cascada", "cascade", "staggerChildren"] as const) {
      if (src[key] !== undefined) {
        if (found === undefined) found = src[key];
        delete src[key];
      }
    }
  }
  return found !== undefined ? normalizeGroupStaggerValue(found) : undefined;
}

/**
 * Normaliza los campos de animación en operaciones de grupo (`group` y `group-motion`),
 * reutilizando los mismos alias en español e inglés que `foldMotionFields`.
 */
export function normalizeGroupMotionChange(
  hinted: string,
  next: Record<string, unknown>,
  set: Record<string, unknown>,
): boolean {
  if (hinted !== "group" && hinted !== "group-motion") return false;

  // En `group-motion`, permite mandar `name` en lugar de `group` o campos de animación en raíz/set.
  if (hinted === "group-motion") {
    if (next.group === undefined && typeof next.name === "string") {
      next.group = next.name;
      delete next.name;
    }
    if (next.motion === undefined && set.motion !== undefined) {
      next.motion = set.motion;
      delete set.motion;
    }
    if (next.motion === null) {
      // `motion: null` quita explícitamente la animación del grupo.
      for (const key of Object.keys(set)) delete set[key];
      return true;
    }
    // Captura `stagger`/`cascada` antes de `foldMotionFields` para no confundirlo con `step`.
    const motionRec = asRecord(next.motion) ? { ...(next.motion as Record<string, unknown>) } : null;
    const staggerVal = extractGroupStagger([next, set, ...(motionRec ? [motionRec] : [])]);
    // Reutiliza `foldMotionFields` absorbiendo campos en raíz de `next` o dentro de `set`.
    const scratch: Record<string, unknown> = { ...set };
    if (motionRec) scratch.motion = motionRec;
    else if (next.motion !== undefined) scratch.motion = next.motion;
    if (next.animation !== undefined) {
      scratch.animation = next.animation;
      delete next.animation;
    }
    for (const key of ["entrance", "entrada", "idle", "exit", "salida", "step", "paso", "order", "orden", "speed", "velocidad"] as const) {
      if (next[key] !== undefined) {
        scratch[key] = next[key];
        delete next[key];
      }
    }
    foldMotionFields(scratch);
    if (scratch.motion !== undefined || staggerVal !== undefined) {
      const merged = asRecord(scratch.motion) ? { ...(scratch.motion as Record<string, unknown>) } : {};
      if (staggerVal !== undefined) merged.stagger = staggerVal;
      next.motion = merged;
    }
    for (const key of Object.keys(set)) delete set[key];
    return true;
  }

  // En `op: "group"`, si viene `motion` (o `animation`), normaliza sus valores con el mismo motor.
  const rawMotion = next.motion ?? next.animation ?? set.motion;
  delete next.animation;
  delete set.motion;
  if (rawMotion === undefined) return true;
  if (rawMotion === null) {
    delete next.motion;
    return true;
  }
  const motionObj = asRecord(rawMotion);
  if (motionObj) {
    const cloned = { ...motionObj };
    const staggerVal = extractGroupStagger([cloned]);
    const scratch: Record<string, unknown> = { motion: cloned };
    foldMotionFields(scratch);
    const merged = asRecord(scratch.motion) ? { ...(scratch.motion as Record<string, unknown>) } : {};
    if (staggerVal !== undefined) merged.stagger = staggerVal;
    next.motion = merged;
  } else {
    next.motion = rawMotion;
  }
  return true;
}
