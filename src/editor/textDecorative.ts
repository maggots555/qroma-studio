import type { z } from "zod";
import type { LayerData } from "./model";
import { acceptsTextHighlight } from "./textHighlight";
import { validateTextBalance } from "./textBalance";
import { validateTextShadowOffsets } from "./textEffects";
import { validateTextHollow } from "./textHollow";
import { validateTextMarquee } from "./textMarquee";
import { validateTextRing } from "./textRing";
import { acceptsTextVerticalAlign } from "./textVerticalAlign";

/**
 * Reglas puras para capas de texto decorativo o ambiental (`design.decorative`).
 *
 * Una tipografía monumental de fondo o marca de agua busca intencionalmente contraste sutil,
 * quedar detrás de un producto o sangrar más allá del margen de seguridad. Marcarla con
 * `design.decorative: true` informa al motor de medición (`qroma_medir`) que omita `LOW_CONTRAST`,
 * `TEXT_COVERED` y `OUTSIDE_SAFE_AREA`, conservando las revisiones reales de `TEXT_SHRUNK`,
 * `TEXT_CLIPPED`, `WORD_BROKEN`, `MISSING_GLYPH` y acuerdo de paleta.
 */

/** Indica si una capa admite el modo de texto decorativo (solo capas de texto libre sin imagen). */
export function acceptsDecorativeText(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return item.kind === "text" && !item.assetId;
}

/** Indica si una capa está marcada activamente como texto decorativo de fondo. */
export function isDecorativeText(item: Pick<LayerData, "kind" | "assetId" | "design">): boolean {
  return acceptsDecorativeText(item) && Boolean(item.design?.decorative);
}

/**
 * Construye el parche de `design` para activar o apagar el modo decorativo en el Inspector
 * sin dejar `decorative: false` ni un objeto `design` vacío dentro del documento v1.
 */
export function decorativeTextPatch(
  item: Pick<LayerData, "design">,
  enabled: boolean,
): Pick<LayerData, "design"> {
  const { decorative: _removed, ...rest } = item.design ?? {};
  if (enabled) return { design: { ...rest, decorative: true } };
  return { design: Object.keys(rest).length ? rest : undefined };
}

/**
 * Valida en `documentSchema` los campos exclusivos de diseño tipográfico (`decorative`,
 * resaltado por renglón y alineación vertical) para mantener `model.ts` compacto y consistente.
 */
export function validateTextDesign(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  // El modo decorativo aplica únicamente a capas de texto libre sin imagen.
  if (item.design?.decorative !== undefined && !acceptsDecorativeText(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "decorative"],
      message: "Usa decorative solo en una capa de texto sin imagen",
    });
  }
  // El resaltado por renglón solo aplica a capas de texto libre.
  const highlightField = item.design?.textHighlightOpacity !== undefined ? "textHighlightOpacity"
    : item.design?.textHighlightColor !== undefined ? "textHighlightColor" : null;
  if (highlightField && !acceptsTextHighlight(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", highlightField],
      message: "Usa el resaltado por renglón en una capa de texto sin imagen",
    });
  }
  // La alineación vertical explícita aplica a capas de texto libre y distintivos sin imagen.
  if (item.design?.verticalAlign !== undefined && !acceptsTextVerticalAlign(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "verticalAlign"],
      message: "Usa la alineación vertical en una capa de texto o un distintivo sin imagen",
    });
  }
  validateTextBalance(item, index, ctx);
  validateTextHollow(item, index, ctx);
  validateTextMarquee(item, index, ctx);
  validateTextRing(item, index, ctx);
  validateTextShadowOffsets(item, index, ctx);
}
