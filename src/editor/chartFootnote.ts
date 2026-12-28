import type { z } from "zod";
import { chartAxisTitlesLayout } from "./chartAxisTitles";
import { chartAxisTextColor } from "./chartExtras";
import type { LayerData } from "./model";

/**
 * Geometría y validación pura para la nota al pie o fuente de datos nativa en gráficas
 * (`design.chartFootnote`).
 *
 * Permite agregar una aclaración o fuente editorial (ej. `"Fuente: INEGI 2026"` o
 * `"* Gráfica ilustrativa"`) directamente en cualquier gráfica de datos sin crear una capa
 * de texto aparte ni desalinearla al mover o redimensionar la gráfica.
 */

export const chartFootnoteMaxLength = 120;

// Conjunto de todas las gráficas paramétricas de datos que aceptan nota al pie nativa.
const footnoteChartStyles = new Set([
  "barChart",
  "groupedBar",
  "sparkline",
  "multiLine",
  "donutChart",
  "stackedBar",
  "pictogramChart",
  "funnelChart",
  "dumbbellChart",
  "progressRing",
  "waffleChart",
]);

/** Indica si una capa corresponde a una gráfica de datos que admite `design.chartFootnote`. */
export function acceptsChartFootnote(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return item.kind === "graphic" && !item.assetId && footnoteChartStyles.has(item.style);
}

/** Disposición calculada para la nota al pie y el alto interior restante de la gráfica. */
export type ChartFootnoteLayout = {
  text: string;
  fontSize: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Alto disponible para dibujar la gráfica arriba de la nota al pie sin encimar ejes ni leyendas. */
  innerHeight: number;
  color: string;
  opacity: number;
};

/**
 * Calcula la franja inferior reservada para `design.chartFootnote` cuando el texto no está vacío
 * y la caja tiene suficiente alto (`>= 80 px`). Devuelve `null` si no aplica.
 */
export function chartFootnoteLayout(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): ChartFootnoteLayout | null {
  if (!acceptsChartFootnote(item)) return null;
  const text = item.design?.chartFootnote?.trim();
  if (!text || item.height < 80) return null;
  const w = Math.max(40, item.width);
  const h = item.height;
  // Escala discretamente con la gráfica (11 a 18 px) para acompañar ejes y leyendas sin competir con el dato.
  const fontSize = Math.max(11, Math.min(18, Math.round(Math.min(w, h) * 0.032)));
  const topGap = Math.max(6, Math.round(fontSize * 0.45));
  const reservedHeight = Math.min(Math.round(h * 0.22), Math.round(fontSize * 1.35 + topGap));
  const innerHeight = Math.max(40, h - reservedHeight);
  return {
    text,
    fontSize,
    x: 4,
    y: innerHeight + topGap,
    width: Math.max(32, w - 8),
    height: Math.max(fontSize, reservedHeight - topGap),
    innerHeight,
    color: chartAxisTextColor(item),
    opacity: 0.72,
  };
}

/**
 * Devuelve una copia de la capa con su tamaño interior reducido cuando `design.chartFootnote`,
 * `design.chartXTitle` o `design.chartYTitle` están activos.
 * Lo comparten el dibujante (`ChartFootnoteArtwork.tsx`) y las auditorías (`chartWarnings.ts` y
 * `chartCalloutWarnings.ts`) para medir exactamente la misma geometría que se pinta en el lienzo.
 */
export function chartItemWithoutFootnote(item: LayerData): LayerData {
  const footnote = chartFootnoteLayout(item);
  const availableHeight = footnote ? footnote.innerHeight : item.height;
  const axis = chartAxisTitlesLayout(item, availableHeight);
  if (!footnote && !axis) return item;
  return {
    ...item,
    width: axis ? axis.innerWidth : item.width,
    height: axis ? axis.innerHeight : availableHeight,
  };
}

/** Valida dentro de `documentSchema` que `design.chartFootnote` solo se guarde en gráficas de datos sin imagen. */
export function validateChartFootnoteDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  if (item.design?.chartFootnote !== undefined && !acceptsChartFootnote(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "chartFootnote"],
      message: "Usa design.chartFootnote únicamente en gráficas de datos sin imagen",
    });
  }
}
