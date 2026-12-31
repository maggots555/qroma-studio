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
 * Reglas puras para capas decorativas o ambientales (`design.decorative`).
 *
 * - En capas `text` sin imagen (tipografía monumental de fondo o marca de agua), `design.decorative: true`
 *   informa a `qroma_medir` que omita `LOW_CONTRAST`, `TEXT_COVERED` y `OUTSIDE_SAFE_AREA`, conservando
 *   las revisiones reales de `TEXT_SHRUNK`, `TEXT_CLIPPED`, `WORD_BROKEN`, `MISSING_GLYPH` y paleta.
 * - En capas `graphic` sin imagen (sellos de lacre, adornos o acentos que cruzan el borde de un boleto,
 *   nota o tarjeta a propósito), `design.decorative: true` indica que el cruce es intencional y omite
 *   `CUTOUT_CONTENT_OVERFLOW` sin alterar validaciones de estilo, paleta ni gráficas.
 */

/** Indica si una capa admite el modo de texto decorativo (solo capas de texto libre sin imagen). */
export function acceptsDecorativeText(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return item.kind === "text" && !item.assetId;
}

/** Indica si una capa admite `design.decorative` (texto libre o gráfico vectorial sin imagen). */
export function acceptsDecorativeLayer(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return (item.kind === "text" || item.kind === "graphic") && !item.assetId;
}

/** Indica si una capa está marcada activamente como texto decorativo de fondo. */
export function isDecorativeText(item: Pick<LayerData, "kind" | "assetId" | "design">): boolean {
  return acceptsDecorativeText(item) && Boolean(item.design?.decorative);
}

/** Indica si una capa de texto o gráfico sin imagen está marcada como elemento decorativo. */
export function isDecorativeLayer(item: Pick<LayerData, "kind" | "assetId" | "design">): boolean {
  return acceptsDecorativeLayer(item) && Boolean(item.design?.decorative);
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
  // El modo decorativo aplica únicamente a capas de texto libre o gráficos vectoriales sin imagen.
  if (item.design?.decorative !== undefined && !acceptsDecorativeLayer(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "decorative"],
      message: "Usa decorative solo en una capa de texto o gráfico sin imagen",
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
