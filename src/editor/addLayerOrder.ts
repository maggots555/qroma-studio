import { z } from "zod";
import { rotationPivotSchema } from "./layerRotation";
import { layerSchema, type LayerData } from "./model";

/**
 * Construye el esquema Zod de la operación `edit` para recetas de composición.
 * Combina `set.design` y `set.connector` de forma parcial con la capa actual y acepta `pivot`
 * opcional cuando se modifica `rotation` para girar alrededor del centro u otro punto fijo.
 */
export function editLayerChangeSchema<TRef extends z.ZodType, TProps extends z.ZodType>(
  layerRef: TRef,
  layerProperties: TProps,
) {
  return z.strictObject({
    op: z.literal("edit"),
    layer: layerRef,
    pivot: rotationPivotSchema.optional()
      .describe("Pivote de giro opcional cuando set.rotation cambia (defecto top-left)."),
    set: layerProperties,
  }).describe("Edita capa (design/connector parcial). Solo envía los campos que cambian.");
}

/**
 * Construye el esquema Zod de la operación `add` para recetas de composición.
 * Permite insertar la nueva capa justo detrás (`before`) o delante (`after`) de otra capa existente,
 * y girar opcionalmente alrededor de `pivot` (por ejemplo `"center"`) si `set.rotation` viene indicado.
 */
export function addLayerChangeSchema<
  TRef extends z.ZodType,
  TName extends z.ZodType,
  TProps extends z.ZodType,
>(layerRef: TRef, layerName: TName, layerProperties: TProps) {
  return z.strictObject({
    op: z.literal("add"),
    kind: layerSchema.shape.kind,
    name: layerName,
    before: layerRef.optional()
      .describe("Capa existente detrás de la cual se inserta la nueva capa. No combinar con after."),
    after: layerRef.optional()
      .describe("Capa existente delante de la cual se inserta la nueva capa. No combinar con before."),
    pivot: rotationPivotSchema.optional()
      .describe("Pivote de giro opcional cuando set.rotation es distinto de 0 (defecto top-left)."),
    set: layerProperties.optional(),
  }).superRefine((change, ctx) => {
    // Exige como máximo una referencia de orden para evitar ambigüedad en el apilamiento.
    if (change.before !== undefined && change.after !== undefined) {
      ctx.addIssue({ code: "custom", message: "Indica before o after en add, no los dos.", path: ["after"] });
    }
  });
}

/**
 * Calcula la posición en el arreglo `layers` donde debe insertarse una capa nueva.
 * Sin `placement`, los fondos van tras el último fondo y el resto arriba; con `before` o `after`,
 * la capa entra justo detrás o justo delante del índice de referencia.
 */
export function resolveAddLayerIndex(
  layers: readonly Pick<LayerData, "kind">[],
  kind: LayerData["kind"],
  referenceIndex?: number,
  placement?: "before" | "after",
): number {
  if (placement && referenceIndex !== undefined) {
    if (!Number.isInteger(referenceIndex) || referenceIndex < 0 || referenceIndex >= layers.length) {
      throw Error("La capa de referencia para ordenar queda fuera de la lista.");
    }
    return placement === "before" ? referenceIndex : referenceIndex + 1;
  }
  return kind === "background"
    ? layers.findLastIndex((item) => item.kind === "background") + 1
    : layers.length;
}

/**
 * Construye el esquema Zod de la operación `distribute` para recetas de composición.
 * Sin `gap`, reparte el espacio uniforme entre 3 o más capas; con `gap` (en píxeles >= 0),
 * mantiene la primera capa fija y separa cada capa consecutiva exactamente `gap` píxeles (admite desde 2 capas).
 */
export function distributeChangeSchema<TRef extends z.ZodType, TAxis extends z.ZodType>(
  layerRef: TRef,
  axis: TAxis,
) {
  return z.strictObject({
    op: z.literal("distribute"),
    layers: z.array(layerRef).min(2).max(200),
    axis,
    gap: z.number().min(0).max(8192).optional()
      .describe("Separación fija en píxeles entre capas consecutivas (desde 2 capas). Si se omite, reparte el espacio entre al menos 3 capas."),
  }).superRefine((change, ctx) => {
    if (change.gap === undefined && change.layers.length < 3) {
      ctx.addIssue({ code: "custom", message: "Sin gap, distribute requiere al menos 3 capas.", path: ["layers"] });
    }
  });
}

/**
 * Construye el esquema Zod de la operación `stack` para apilar 2 o más capas en orden
 * con separación fija `gap` (px, defecto 16) y alineación perpendicular opcional (`start`, `center`, `end`).
 */
export function stackChangeSchema<TRef extends z.ZodType, TAxis extends z.ZodType>(
  layerRef: TRef,
  axis: TAxis,
) {
  return z.strictObject({
    op: z.literal("stack"),
    layers: z.array(layerRef).min(2).max(200),
    axis,
    gap: z.number().min(0).max(8192).optional()
      .describe("Separación fija en píxeles entre capas consecutivas (defecto 16)."),
    align: z.enum(["start", "center", "end"]).optional()
      .describe("Alineación perpendicular opcional respecto a la primera capa: start, center o end."),
  }).describe("Apila capas en orden (vertical u horizontal) con separación fija gap y alineación perpendicular opcional.");
}
