import { clearLightOnDarkWarnings } from "./agentMeasurement";
import type { TemplateDocument } from "./model";
import { wrongPaintFieldWarnings, type WrongPaintFieldWarning } from "./paintFieldWarning";
import { unknownStyleWarnings, type UnknownStyleWarning } from "./styleKindWarning";

export type { WrongPaintFieldWarning, UnknownStyleWarning };

/**
 * Reúne en un solo paso los avisos de auditoría derivados de la receta aplicada y de la
 * coherencia `kind`/`style` del documento ya compuesto (`CLEAR_LIGHT_ON_DARK`, `WRONG_PAINT_FIELD`
 * y `UNKNOWN_STYLE`). No detiene la exportación: advierte antes de componer.
 */
export async function recipeAuditWarnings(input: unknown, doc: TemplateDocument) {
  return [
    ...await clearLightOnDarkWarnings(input, doc),
    ...wrongPaintFieldWarnings(input, doc),
    ...unknownStyleWarnings(doc),
  ];
}
