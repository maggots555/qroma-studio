import { z } from "zod";
import { wordStyleSchema } from "./model";

/**
 * Construye el esquema Zod de la operación `style-word` para recetas de composición.
 * Acepta seleccionar la palabra por `index` (desde cero) o por `match` (texto de la palabra, con `occurrence` opcional desde 1).
 */
export function styleWordChangeSchema<TRef extends z.ZodType>(layerRef: TRef) {
  return z.strictObject({
    op: z.literal("style-word"),
    layer: layerRef,
    index: wordStyleSchema.shape.index.optional()
      .describe("Índice de la palabra desde cero. Alternativa a match."),
    match: z.string().trim().min(1).max(200).optional()
      .describe("Palabra a buscar en el texto de la capa (sin espacios). Ignora mayúsculas y puntuación en los bordes si no hay coincidencia exacta."),
    occurrence: z.number().int().min(1).max(1000).optional()
      .describe("Con match, número de coincidencia desde 1 (por defecto 1, la primera aparición)."),
    set: z.strictObject({
      ink: wordStyleSchema.shape.ink.nullable(),
      bold: wordStyleSchema.shape.bold.nullable(),
      italic: wordStyleSchema.shape.italic.nullable().describe("true activa cursiva, false deja la palabra recta y null hereda el estilo de la capa."),
      fontSize: wordStyleSchema.shape.fontSize.nullable(),
      highlight: wordStyleSchema.shape.highlight.nullable().describe("Color hex de la pastilla detrás de esta palabra, o null para quitarla."),
      shadowColor: wordStyleSchema.shape.shadowColor.nullable().describe("Color hex de sombra para esta palabra, \"none\" para apagarla sobre una pastilla, o null para heredar la de la capa."),
    }).nullable().describe("Ajustes de la palabra. Usa null para restaurar toda la palabra o una propiedad."),
  }).superRefine((change, ctx) => {
    const hasIndex = change.index !== undefined;
    const hasMatch = change.match !== undefined;
    // Exige exactamente un selector para evitar ambigüedad entre posición fija y búsqueda por texto.
    if (hasIndex && hasMatch) {
      ctx.addIssue({ code: "custom", message: "Indica index o match en style-word, no los dos.", path: ["match"] });
    } else if (!hasIndex && !hasMatch) {
      ctx.addIssue({ code: "custom", message: "Indica index o match en style-word.", path: ["index"] });
    }
    if (change.occurrence !== undefined && !hasMatch) {
      ctx.addIssue({ code: "custom", message: "occurrence solo se usa junto con match.", path: ["occurrence"] });
    }
    if (hasMatch && /\s/u.test(change.match ?? "")) {
      ctx.addIssue({ code: "custom", message: "match busca una sola palabra sin espacios.", path: ["match"] });
    }
  });
}
