import { z } from "zod";
import { contentZoneNames } from "./shapeContentBox";

/**
 * Construye el esquema Zod de la operación `anchor` para recetas de composición.
 * Coloca una capa respecto a otra (por fuera o por dentro usando su `contentBox` seguro, una
 * zona nombrada como `main`/`stub` en `ticket` o un tramo de texto por `word`, `match` o `line`),
 * permite ajustar ancho y alto (`fit: true`) o solo el ancho exacto (`fitWidth: true`, ideal para
 * subrayados y resaltadores), y sumar un desplazamiento fino opcional (`offsetX`, `offsetY`).
 */
export function anchorChangeSchema<TRef extends z.ZodType>(layerRef: TRef) {
  return z.strictObject({
    op: z.literal("anchor"),
    layer: layerRef,
    to: layerRef,
    word: z.number().int().min(0).max(9999).optional()
      .describe("Índice de la palabra desde cero. Solo cuando la referencia es texto."),
    match: z.string().trim().min(1).max(200).optional()
      .describe("Palabra o frase consecutiva en el texto de referencia (alternativa a word y line)."),
    occurrence: z.number().int().min(1).max(1000).optional()
      .describe("Con match, número de coincidencia desde 1 (por defecto 1)."),
    line: z.number().int().min(0).max(999).optional()
      .describe("Índice del renglón escrito (separado por saltos de línea, desde 0) en el texto de referencia."),
    zone: z.enum(contentZoneNames).optional()
      .describe("Zona interior nombrada de una forma compuesta con place inside: main/stub en ticket o window/caption en polaroidFrame."),
    side: z.enum(["left", "right", "top", "bottom", "center"])
      .describe("Lado de la referencia. center solo vale con place inside y centra las dos cajas."),
    place: z.enum(["outside", "inside"]).optional()
      .describe("outside deja la capa junto al borde. inside la mete y usa gap como margen. Si se omite, queda por fuera."),
    gap: z.number().min(0).max(8192)
      .describe("Píxeles del anuncio. Por fuera separa los bordes. Por dentro es el margen. Con center solo aplica si fit o fitWidth es true."),
    fit: z.boolean().optional()
      .describe("Solo con place inside y side center: además de centrar, ajusta width y height al tamaño interior (descontando gap)."),
    fitWidth: z.boolean().optional()
      .describe("Iguala width de la capa al ancho exacto de la referencia (palabra, frase, renglón o capa) conservando height. Ideal para subrayados y resaltadores."),
    offsetX: z.number().min(-8192).max(8192).optional()
      .describe("Desplazamiento horizontal fino en píxeles del anuncio sumado tras anclar (positivo a la derecha, negativo a la izquierda)."),
    offsetY: z.number().min(-8192).max(8192).optional()
      .describe("Desplazamiento vertical fino en píxeles del anuncio sumado tras anclar (positivo hacia abajo, negativo hacia arriba)."),
  })
    .describe("Ancla a to (word/match/line/zone, fitWidth).")
    .superRefine((change, ctx) => {
      // center por fuera no tiene un borde de referencia y fit solo existe al centrar por dentro.
      if (change.side === "center" && change.place !== "inside") {
        ctx.addIssue({ code: "custom", message: "center solo se usa con place inside.", path: ["side"] });
      }
      if (change.fit && (change.place !== "inside" || change.side !== "center")) {
        ctx.addIssue({ code: "custom", message: "fit solo se usa con place inside y side center.", path: ["fit"] });
      }
      if (change.fit && change.fitWidth) {
        ctx.addIssue({ code: "custom", message: "No combines fit con fitWidth: fit ya ajusta ancho y alto.", path: ["fitWidth"] });
      }
      if (change.zone && change.place !== "inside") {
        ctx.addIssue({ code: "custom", message: "zone solo se usa con place inside.", path: ["zone"] });
      }
      const selectorCount =
        Number(change.word !== undefined) +
        Number(change.match !== undefined) +
        Number(change.line !== undefined) +
        Number(change.zone !== undefined);
      if (selectorCount > 1) {
        ctx.addIssue({
          code: "custom",
          message: "Usa solo un selector entre word, match, line o zone en el mismo anclaje.",
          path: [change.zone ? "zone" : change.line !== undefined ? "line" : "match"],
        });
      }
      if (change.occurrence !== undefined && change.match === undefined) {
        ctx.addIssue({ code: "custom", message: "occurrence solo se usa junto con match.", path: ["occurrence"] });
      }
    });
}
