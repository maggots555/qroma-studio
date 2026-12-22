import { z } from "zod";
import { isConnector } from "./connectors";
import type { LayerData } from "./model";

/**
 * Posiciones canónicas de pivote para girar una capa alrededor de un punto fijo de su caja.
 * El documento v1 guarda siempre la representación única `(x, y, width, height, rotation)`
 * con origen en la esquina superior izquierda; girar por pivote calcula el `(x, y)` exacto
 * para que el punto elegido permanezca inmóvil en el lienzo sin introducir un segundo sistema
 * de coordenadas ni desincronizar conectores, recortes `clipTo` o mediciones.
 */
export const rotationPivots = [
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
] as const;

export type RotationPivot = (typeof rotationPivots)[number];

/** Etiquetas en español para mostrar el selector de pivote en el Inspector. */
export const rotationPivotLabels: Record<RotationPivot, string> = {
  "top-left": "Esquina sup. izq.",
  top: "Borde superior",
  "top-right": "Esquina sup. der.",
  left: "Borde izquierdo",
  center: "Centro",
  right: "Borde derecho",
  "bottom-left": "Esquina inf. izq.",
  bottom: "Borde inferior",
  "bottom-right": "Esquina inf. der.",
};

// Fracciones locales (0..1) de ancho y alto para cada pivote dentro de la caja sin rotar.
const pivotFractions: Record<RotationPivot, { fx: number; fy: number }> = {
  "top-left": { fx: 0, fy: 0 },
  top: { fx: 0.5, fy: 0 },
  "top-right": { fx: 1, fy: 0 },
  left: { fx: 0, fy: 0.5 },
  center: { fx: 0.5, fy: 0.5 },
  right: { fx: 1, fy: 0.5 },
  "bottom-left": { fx: 0, fy: 1 },
  bottom: { fx: 0.5, fy: 1 },
  "bottom-right": { fx: 1, fy: 1 },
};

// Alias en español e inglés (camelCase, guiones o espacios) aceptados al normalizar recetas.
const pivotAliases: Record<string, RotationPivot> = {
  center: "center",
  centro: "center",
  middle: "center",
  medio: "center",
  topleft: "top-left",
  "top-left": "top-left",
  origin: "top-left",
  origen: "top-left",
  esquinasuperiorizquierda: "top-left",
  superiorizquierda: "top-left",
  arribaizquierda: "top-left",
  supizq: "top-left",
  top: "top",
  arriba: "top",
  superior: "top",
  bordesuperior: "top",
  topright: "top-right",
  "top-right": "top-right",
  esquinasuperiorderecha: "top-right",
  superiorderecha: "top-right",
  arribaderecha: "top-right",
  supder: "top-right",
  left: "left",
  izquierda: "left",
  bordeizquierdo: "left",
  right: "right",
  derecha: "right",
  bordederecho: "right",
  bottomleft: "bottom-left",
  "bottom-left": "bottom-left",
  esquinainferiorizquierda: "bottom-left",
  inferiorizquierda: "bottom-left",
  abajoizquierda: "bottom-left",
  infizq: "bottom-left",
  bottom: "bottom",
  abajo: "bottom",
  inferior: "bottom",
  base: "bottom",
  bordeinferior: "bottom",
  bottomright: "bottom-right",
  "bottom-right": "bottom-right",
  esquinainferiorderecha: "bottom-right",
  inferiorderecha: "bottom-right",
  abajoderecha: "bottom-right",
  infder: "bottom-right",
};

/** Esquema Zod compartido para validar `pivot` en `rotate`, `add` y `edit`. */
export const rotationPivotSchema = z
  .enum(rotationPivots)
  .describe("Punto de la caja que permanece fijo al girar: center (centro), top-left (esquina sup. izq.), top, top-right, left, right, bottom-left, bottom o bottom-right.");

type RotationFrame = Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">;

/** Redondea una coordenada en píxeles a centésimas evitando `-0` y dejando enteros exactos limpios. */
function cleanCoord(value: number): number {
  const nearestInt = Math.round(value);
  if (Math.abs(value - nearestInt) < 1e-6) return nearestInt === 0 ? 0 : nearestInt;
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

/**
 * Devuelve la coordenada `(x, y)` en píxeles del anuncio correspondiente a `pivot`
 * sobre una caja recta alineada a los ejes (por ejemplo la caja envolvente de un grupo).
 */
export function pivotPointOfBounds(
  bounds: { x: number; y: number; width: number; height: number },
  pivot: RotationPivot = "center",
): { x: number; y: number } {
  const { fx, fy } = pivotFractions[pivot];
  return {
    x: bounds.x + bounds.width * fx,
    y: bounds.y + bounds.height * fy,
  };
}

/**
 * Gira un punto `(x, y)` en píxeles alrededor de un centro `pivot` el ángulo `angle` en grados
 * (horario positivo, igual que Konva) devolviendo coordenadas limpias sin ruido de punto flotante.
 */
export function rotatePointAroundPivot(
  point: { x: number; y: number },
  pivot: { x: number; y: number },
  angle: number,
): { x: number; y: number } {
  if (!angle) return { x: point.x, y: point.y };
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: cleanCoord(pivot.x + dx * cos - dy * sin),
    y: cleanCoord(pivot.y + dx * sin + dy * cos),
  };
}

/**
 * Traduce un texto en español o inglés (como `"centro"`, `"topLeft"` o `"base"`)
 * al nombre canónico de `RotationPivot`, o devuelve `undefined` si no coincide.
 */
export function normalizeRotationPivot(value: unknown): RotationPivot | undefined {
  if (typeof value !== "string") return undefined;
  const key = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_]+/g, "");
  return pivotAliases[key] ?? pivotAliases[key.replace(/-/g, "")];
}

/**
 * Devuelve la posición actual `(x, y)` en píxeles del anuncio del punto `pivot` de la capa,
 * teniendo en cuenta su giro actual (`rotation` en grados).
 */
export function rotationPivotPoint(frame: RotationFrame, pivot: RotationPivot): { x: number; y: number } {
  const { fx, fy } = pivotFractions[pivot];
  const lx = frame.width * fx;
  const ly = frame.height * fy;
  if (lx === 0 && ly === 0) return { x: frame.x, y: frame.y };
  const radians = (frame.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: frame.x + lx * cos - ly * sin,
    y: frame.y + lx * sin + ly * cos,
  };
}

/**
 * Calcula el parche `{ x, y, rotation }` para girar una capa al ángulo `targetAngle` (en grados)
 * manteniendo fijo el punto `pivot` en el plano del anuncio.
 *
 * Con `pivot: "top-left"` devuelve exactamente el `(x, y)` original para conservar la semántica
 * directa del origen sin ruido de punto flotante.
 */
export function rotateLayerPatch(
  frame: RotationFrame,
  targetAngle: number,
  pivot: RotationPivot = "center",
): Pick<LayerData, "x" | "y" | "rotation"> {
  if (pivot === "top-left") {
    return { x: frame.x, y: frame.y, rotation: targetAngle };
  }
  const anchor = rotationPivotPoint(frame, pivot);
  const { fx, fy } = pivotFractions[pivot];
  const lx = frame.width * fx;
  const ly = frame.height * fy;
  const nextRadians = (targetAngle * Math.PI) / 180;
  const cos = Math.cos(nextRadians);
  const sin = Math.sin(nextRadians);
  return {
    x: cleanCoord(anchor.x - (lx * cos - ly * sin)),
    y: cleanCoord(anchor.y - (lx * sin + ly * cos)),
    rotation: targetAngle,
  };
}

/**
 * Aplica un giro alrededor de `pivot` al crear una capa nueva (`op: "add"`),
 * partiendo de su caja recta `(x, y, width, height, rotation: 0)` hacia `created.rotation`.
 */
export function applyAddRotationPivot(created: LayerData, pivot?: RotationPivot): LayerData {
  if (!pivot || pivot === "top-left") return created;
  if (isConnector(created)) throw Error("Usa connect para colocar los extremos del conector.");
  if (!created.rotation) return created;
  return {
    ...created,
    ...rotateLayerPatch({ ...created, rotation: 0 }, created.rotation, pivot),
  };
}

/**
 * Aplica un giro alrededor de `pivot` durante un `edit` cuando el parche modifica `rotation`.
 * Si `set` también fijó `x` o `y`, interpreta esos valores como la caja sin rotar antes de girar;
 * de lo contrario conserva inmóvil el punto `pivot` actual de la capa.
 */
export function applyEditRotationPivot(
  item: LayerData,
  set: Partial<LayerData>,
  pivot?: RotationPivot,
): Partial<LayerData> {
  if (!pivot || pivot === "top-left" || set.rotation === undefined) return set;
  if (isConnector(item)) throw Error("Usa connect para colocar los extremos del conector.");
  const repositioned = set.x !== undefined || set.y !== undefined;
  const baseFrame: RotationFrame = {
    x: set.x ?? item.x,
    y: set.y ?? item.y,
    width: set.width ?? item.width,
    height: set.height ?? item.height,
    rotation: repositioned ? 0 : item.rotation,
  };
  return {
    ...set,
    ...rotateLayerPatch(baseFrame, set.rotation, pivot),
  };
}

/**
 * Construye el esquema Zod de la operación `rotate` para recetas de composición, MCP y chat BYOK.
 * Por defecto gira alrededor del centro (`pivot: "center"`) sin desplazar el centro visual de la capa.
 */
export function rotateChangeSchema<TRef extends z.ZodType>(layerRef: TRef) {
  return z.strictObject({
    op: z.literal("rotate"),
    layer: layerRef,
    angle: z.number().min(-3600).max(3600)
      .describe("Ángulo en grados. Por defecto fija la rotación absoluta; con relative: true suma al ángulo actual."),
    pivot: rotationPivotSchema.optional()
      .describe("Punto de la caja que permanece inmóvil al girar (defecto center)."),
    relative: z.boolean().optional()
      .describe("Si es true, suma angle al giro actual de la capa; si se omite o es false, fija rotation en angle."),
  }).describe("Gira en grados sobre pivot (defecto center). Con relative: true suma angle al giro actual.");
}

/**
 * Resuelve una operación `rotate` sobre `item` devolviendo el parche `{ x, y, rotation }` exacto.
 * Rechaza conectores porque sus extremos se colocan mediante `connect`.
 */
export function resolveRotateChange(
  item: LayerData,
  change: { angle: number; pivot?: RotationPivot; relative?: boolean },
): Pick<LayerData, "x" | "y" | "rotation"> {
  if (isConnector(item)) throw Error("Usa connect para colocar los extremos del conector.");
  const targetAngle = change.relative ? item.rotation + change.angle : change.angle;
  return rotateLayerPatch(item, targetAngle, change.pivot ?? "center");
}
