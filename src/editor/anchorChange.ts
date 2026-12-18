import { z } from "zod";
import { contentZoneNames } from "./shapeContentBox";

/**
 * Construye el esquema Zod de la operación `anchor` para recetas de composición.
 * Coloca una capa respecto a otra (por fuera o por dentro usando su `contentBox` seguro o una
 * zona nombrada como `main`/`stub` en `ticket` o `window`/`caption` en `polaroidFrame`),
 * permite ajustar ancho y alto al interior con `fit: true` y aplicar un desplazamiento fino
 * opcional en píxeles del anuncio (`offsetX` y `offsetY`).
 */
export function anchorChangeSchema<TRef extends z.ZodType>(layerRef: TRef) {
  return z.strictObject({
    op: z.literal("anchor"),
    layer: layerRef,
    to: layerRef,
    word: z.number().int().min(0).max(9999).optional()
      .describe("Índice de la palabra desde cero. Solo cuando la referencia es texto."),
    zone: z.enum(contentZoneNames).optional()
      .describe("Zona interior nombrada de una forma compuesta con place inside: main/stub en ticket o window/caption en polaroidFrame."),
    side: z.enum(["left", "right", "top", "bottom", "center"])
      .describe("Lado de la referencia. center solo vale con place inside y centra las dos cajas."),
    place: z.enum(["outside", "inside"]).optional()
      .describe("outside deja la capa junto al borde. inside la mete y usa gap como margen. Si se omite, queda por fuera."),
    gap: z.number().min(0).max(8192)
      .describe("Píxeles del anuncio. Por fuera separa los bordes. Por dentro es el margen. Con center solo aplica si fit es true."),
    fit: z.boolean().optional()
      .describe("Solo con place inside y side center: además de centrar, ajusta width y height al tamaño interior (descontando gap)."),
    offsetX: z.number().min(-8192).max(8192).optional()
      .describe("Desplazamiento horizontal fino en píxeles del anuncio sumado tras anclar (positivo a la derecha, negativo a la izquierda)."),
    offsetY: z.number().min(-8192).max(8192).optional()
      .describe("Desplazamiento vertical fino en píxeles del anuncio sumado tras anclar (positivo hacia abajo, negativo hacia arriba)."),
  })
    .describe("Ancla layer a to (outside/inside, zone) con gap y offsetX/Y.")
    .superRefine((change, ctx) => {
      // center por fuera no tiene un borde de referencia y fit solo existe al centrar por dentro.
      if (change.side === "center" && change.place !== "inside") {
        ctx.addIssue({ code: "custom", message: "center solo se usa con place inside.", path: ["side"] });
      }
      if (change.fit && (change.place !== "inside" || change.side !== "center")) {
        ctx.addIssue({ code: "custom", message: "fit solo se usa con place inside y side center.", path: ["fit"] });
      }
      if (change.zone && change.place !== "inside") {
        ctx.addIssue({ code: "custom", message: "zone solo se usa con place inside.", path: ["zone"] });
      }
      if (change.zone && change.word !== undefined) {
        ctx.addIssue({ code: "custom", message: "No combines zone con word en el mismo anclaje.", path: ["zone"] });
      }
    });
}
