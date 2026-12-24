import { z } from "zod";
import { wordStyleSchema } from "./model";

/**
 * Construye el esquema Zod de la operación `style-word` para recetas de composición.
 * Acepta seleccionar por `index` (una palabra desde 0), `match` (palabra o frase consecutiva, con `occurrence` opcional desde 1)
 * o `line` (un renglón escrito completo separado por saltos de línea, desde 0).
 */
export function styleWordChangeSchema<TRef extends z.ZodType>(layerRef: TRef) {
  return z.strictObject({
    op: z.literal("style-word"),
    layer: layerRef,
    index: wordStyleSchema.shape.index.optional()
      .describe("Índice de la palabra desde cero. Alternativa a match y line."),
    match: z.string().trim().min(1).max(200).optional()
      .describe("Palabra o frase consecutiva a buscar en el texto de la capa. Ignora mayúsculas y puntuación en los bordes si no hay coincidencia exacta."),
    occurrence: z.number().int().min(1).max(1000).optional()
      .describe("Con match, número de coincidencia desde 1 (por defecto 1, la primera aparición)."),
    line: z.number().int().min(0).max(999).optional()
      .describe("Índice del renglón escrito (separado por saltos de línea, desde 0) para estilizar todas sus palabras juntas. Alternativa a index y match."),
    set: z.strictObject({
      ink: wordStyleSchema.shape.ink.nullable(),
      bold: wordStyleSchema.shape.bold.nullable(),
      italic: wordStyleSchema.shape.italic.nullable().describe("true activa cursiva, false deja la palabra recta y null hereda el estilo de la capa."),
      fontSize: wordStyleSchema.shape.fontSize.nullable(),
      highlight: wordStyleSchema.shape.highlight.nullable().describe("Color hex de la pastilla detrás de esta palabra, o null para quitarla."),
      shadowColor: wordStyleSchema.shape.shadowColor.nullable().describe("Color hex de sombra para esta palabra, \"none\" para apagarla sobre una pastilla, o null para heredar la de la capa."),
      underline: wordStyleSchema.shape.underline.nullable().describe("Subrayado de esta palabra: solid, wavy, marker o null para quitarlo."),
      underlineColor: wordStyleSchema.shape.underlineColor.nullable().describe("Color hex independiente del subrayado o marcador, o null para volver al color automático."),
      strike: wordStyleSchema.shape.strike.nullable().describe("true tacha esta palabra; false o null quita el tachado."),
    }).nullable().describe("Ajustes aplicados a las palabras elegidas. Usa null para restaurar todo el tramo o una propiedad."),
  })
    .describe("Estiliza por index, match o line (text/badge sin imagen).")
    .superRefine((change, ctx) => {
      const hasIndex = change.index !== undefined;
      const hasMatch = change.match !== undefined;
      const hasLine = change.line !== undefined;
      const selectorCount = Number(hasIndex) + Number(hasMatch) + Number(hasLine);
      // Exige exactamente un selector para evitar ambigüedad entre posición fija, búsqueda por texto y renglón.
      if (selectorCount > 1) {
        const path = hasLine ? ["line"] : ["match"];
        ctx.addIssue({ code: "custom", message: "Indica solo uno de index, match o line en style-word.", path });
      } else if (selectorCount === 0) {
        ctx.addIssue({ code: "custom", message: "Indica index, match o line en style-word.", path: ["index"] });
      }
      if (change.occurrence !== undefined && !hasMatch) {
        ctx.addIssue({ code: "custom", message: "occurrence solo se usa junto con match.", path: ["occurrence"] });
      }
    });
}
