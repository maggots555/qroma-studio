import { z } from "zod";
import { contentZoneNames } from "./shapeContentBox";

/**
 * Construye el esquema Zod de la operación `anchor` para recetas de composición.
 * Coloca una capa respecto a otra: por fuera (`outside`, admitiendo `gap` negativo para acercar o traslapar),
 * montada justo sobre un borde (`edge`, ideal para cintas adhesivas o sellos) o por dentro (`inside`, usando su
 * `contentBox` seguro con margen `gap >= 0` o una `zone` nombrada como `main`/`stub` en `ticket` o `window`/`caption`
 * en `polaroidFrame`). También admite un tramo de texto (`word`, `match` o `line`), ajustar ancho y alto (`fit: true`)
 * o solo el ancho exacto (`fitWidth: true`), y sumar un desplazamiento fino opcional (`offsetX`, `offsetY`).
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
    textTarget: z.enum(["ink", "lastLine"]).optional()
      .describe("Área real dibujada del texto de referencia: ink (todas las palabras sin aire de la caja) o lastLine (último renglón dibujado, ideal para handUnderline con fitWidth)."),
    zone: z.enum(contentZoneNames).optional()
      .describe("Zona interior nombrada de una forma compuesta con place inside: main/stub en ticket o window/caption en polaroidFrame."),
    side: z.enum(["left", "right", "top", "bottom", "center"])
      .describe("Lado de la referencia. center solo vale con place inside y centra las dos cajas."),
    place: z.enum(["outside", "inside", "edge"]).optional()
      .describe("outside deja la capa junto al borde (gap negativo traslapa). edge la centra justo sobre el borde (ideal para cintas o sellos). inside la mete con margen gap >= 0. Por defecto outside."),
    gap: z.number().min(-8192).max(8192).optional()
      .describe("Píxeles del anuncio (por defecto 0). En outside/edge positivo separa hacia afuera y negativo acerca/traslapa hacia adentro. En inside es el margen interior (>= 0). Con center solo aplica si fit o fitWidth es true."),
    fit: z.boolean().optional()
      .describe("Solo con place inside y side center: además de centrar, ajusta width y height al tamaño interior (descontando gap)."),
    fitWidth: z.boolean().optional()
      .describe("Iguala width de la capa al ancho exacto de la referencia (palabra, frase, renglón o capa) conservando height. Ideal para subrayados y resaltadores."),
    offsetX: z.number().min(-8192).max(8192).optional()
      .describe("Desplazamiento horizontal fino en píxeles del anuncio sumado tras anclar (positivo a la derecha, negativo a la izquierda)."),
    offsetY: z.number().min(-8192).max(8192).optional()
      .describe("Desplazamiento vertical fino en píxeles del anuncio sumado tras anclar (positivo hacia abajo, negativo hacia arriba)."),
    matchRotation: z.boolean().optional()
      .describe("Si es true, hereda el ángulo de rotación de la capa de referencia y calcula el anclaje en su marco inclinado (ideal para pies de Polaroid, notas adhesivas y cintas)."),
  })
    .describe("Ancla a to (outside/inside/edge, word/match/line/zone, fitWidth, matchRotation, gap negativo en outside/edge).")
    .superRefine((change, ctx) => {
      // center solo existe dentro de una referencia y fit solo existe al centrar por dentro.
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
      // En modo interior `gap` es el margen interno; un margen negativo rompería el encuadre seguro.
      if (change.place === "inside" && (change.gap ?? 0) < 0) {
        ctx.addIssue({ code: "custom", message: "El margen interior (gap) con place inside debe ser mayor o igual a 0.", path: ["gap"] });
      }
      const selectorCount =
        Number(change.word !== undefined) +
        Number(change.match !== undefined) +
        Number(change.line !== undefined) +
        Number(change.textTarget !== undefined) +
        Number(change.zone !== undefined);
      if (selectorCount > 1) {
        ctx.addIssue({
          code: "custom",
          message: "Usa solo un selector entre word, match, line, textTarget o zone en el mismo anclaje.",
          path: [change.zone ? "zone" : change.textTarget ? "textTarget" : change.line !== undefined ? "line" : "match"],
        });
      }
      if (change.occurrence !== undefined && change.match === undefined) {
        ctx.addIssue({ code: "custom", message: "occurrence solo se usa junto con match.", path: ["occurrence"] });
      }
    });
}
