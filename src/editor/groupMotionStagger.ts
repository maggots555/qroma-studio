import { resolveDocumentFeel, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import { motionFeelProfile } from "./layerMotionMath";
import { aliasKey } from "./recipeValues";

/**
 * Cascada automática de capas dentro de un grupo animado (`group.motion.stagger`).
 *
 * Por defecto (`"none"`), un grupo se anima como un bloque rígido único. Al activar
 * `"agil"` o `"suave"`, las capas del grupo conservan su unidad en la línea de tiempo
 * (un solo `step`) pero entran en cascada ordenada de atrás hacia delante (p. ej.
 * fondo de tarjeta → etiqueta → título → cuerpo) y después comparten el mismo `idle`.
 */

/** Modos de cascada disponibles para los miembros de un grupo con `group.motion`. */
export const groupMotionStaggers = ["none", "agil", "suave"] as const;
export type GroupMotionStagger = (typeof groupMotionStaggers)[number];

/** Etiquetas en español mostradas en el Inspector para `group.motion.stagger`. */
export const groupMotionStaggerLabels: Record<GroupMotionStagger, string> = {
  none: "Bloque rígido (juntas)",
  agil: "Cascada ágil",
  suave: "Cascada suave",
};

/** Separación base en milisegundos entre capas consecutivas del grupo a velocidad 1×. */
export const groupMotionStaggerBaseMs: Record<Exclude<GroupMotionStagger, "none">, number> = {
  agil: 65,
  suave: 115,
};

const staggerAliases: Record<string, GroupMotionStagger> = {
  none: "none",
  ninguno: "none",
  ninguna: "none",
  off: "none",
  rigido: "none",
  bloque: "none",
  juntas: "none",
  agil: "agil",
  rapido: "agil",
  rapida: "agil",
  tight: "agil",
  fast: "agil",
  snappy: "agil",
  suave: "suave",
  normal: "suave",
  editorial: "suave",
  smooth: "suave",
  cascade: "suave",
  cascada: "suave",
  true: "suave",
};

/** Traduce un texto, booleano o alias conocido al valor canónico de `group.motion.stagger`. */
export function normalizeGroupStaggerValue(value: unknown): unknown {
  if (value === true) return "suave";
  if (value === false) return "none";
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return staggerAliases[key] ?? value;
}

/**
 * Calcula el desfase en milisegundos entre cada capa consecutiva del grupo según `stagger`,
 * el carácter `feel` y la velocidad global del documento (`0` cuando `stagger` es `"none"`).
 */
export function groupStaggerStepMs(
  stagger: GroupMotionStagger | undefined,
  docMotion?: DocumentMotion,
): number {
  if (!stagger || stagger === "none") return 0;
  const base = groupMotionStaggerBaseMs[stagger];
  const feelScale = motionFeelProfile(resolveDocumentFeel(docMotion)).staggerScale;
  return (base * feelScale) / resolveDocumentSpeed(docMotion);
}

/** Indica si un grupo contiene al menos una capa de fondo (`kind === "background"`). */
export function groupIncludesBackground(
  layers: readonly { id: string; kind: string }[],
  group: { layerIds: readonly string[] },
): boolean {
  const layerKinds = new Map(layers.map((item) => [item.id, item.kind]));
  return group.layerIds.some((id) => layerKinds.get(id) === "background");
}
