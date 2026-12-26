import { hasCurvedText } from "./textCurve";
import { isTextMarquee } from "./textMarquee";
import type { LayerData } from "./model";
import { acceptsWordStyles } from "./wordStyles";

/**
 * Detección pura de viñetas de lista para aplicar sangría francesa automática (*hanging indent*).
 *
 * Cuando un párrafo alineado a la izquierda empieza con un marcador de viñeta y espacio (`• `,
 * `● `, `▪ `, `◦ `, `- `, `– ` o `— `) seguido de texto real, los renglones envueltos de ese
 * párrafo se alinean automáticamente debajo de la primera palabra posterior al marcador,
 * igual en el lienzo, en `qroma_medir`, en el chat BYOK, en PNG, PDF y PPTX.
 */

// Reconoce viñetas comunes seguidas de espacio/tabulación en la misma línea y al menos un carácter visible.
const bulletParagraphPattern = /^[•●▪◦\-–—][ \t]+\S/u;
// Reconoce el marcador suelto que ocupa el primer token de un párrafo de lista en `styledRuns`.
const bulletMarkerTokenPattern = /^[•●▪◦\-–—]$/u;
// Reconoce espacios horizontales que separan la viñeta de la primera palabra real (no saltos de línea).
const horizontalSpacePattern = /^[ \t]+$/u;
// Límite proporcional para impedir que una caja muy estrecha pierda todo el ancho útil por la sangría.
export const maxBulletIndentRatio = 0.4;

/**
 * Indica si un texto contiene al menos un párrafo con viñeta válida para sangría francesa.
 */
export function textHasBulletParagraph(text: string): boolean {
  if (!text) return false;
  return text.split(/\r\n|[\r\n\u2028\u2029]/u).some((line) => bulletParagraphPattern.test(line));
}

/**
 * Indica si una capa debe usar sangría francesa automática al componerse con `layoutWordText`.
 * Solo aplica a texto recto alineado a la izquierda (`align: "left"`), nunca en texto curvo,
 * banda repetida ni párrafos centrados o alineados a la derecha.
 */
export function hasBulletHangingIndent(item: LayerData): boolean {
  return acceptsWordStyles(item)
    && item.align === "left"
    && !hasCurvedText(item)
    && !isTextMarquee(item)
    && textHasBulletParagraph(item.text);
}

/**
 * Comprueba si un párrafo de `runs` comienza con `<marcador> <espacio> <palabra>` y devuelve los
 * dos primeros tokens (`marker` y `space`) necesarios para medir el ancho exacto de la sangría francesa.
 */
export function bulletPrefixRunsAt<TRun extends { text: string; index: number }>(
  runs: readonly TRun[],
  paraStart: number,
  paraEnd: number,
): { marker: TRun; space: TRun } | null {
  if (paraStart + 2 >= paraEnd) return null;
  const marker = runs[paraStart];
  const space = runs[paraStart + 1];
  const firstContent = runs[paraStart + 2];
  if (!marker || !space || !firstContent) return null;
  if (marker.index < 0 || !bulletMarkerTokenPattern.test(marker.text)) return null;
  if (space.index >= 0 || !horizontalSpacePattern.test(space.text)) return null;
  if (firstContent.index < 0) return null;
  return { marker, space };
}
