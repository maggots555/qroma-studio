import type { z } from "zod";
import { chartAxisTextColor } from "./chartExtras";
import type { LayerData } from "./model";

/**
 * Geometría y validación pura para títulos nativos de eje X e Y en gráficas cartesianas
 * (`design.chartXTitle` y `design.chartYTitle`).
 *
 * Reserva espacio limpio en el borde inferior (eje X) y/o izquierdo (eje Y rotado -90°)
 * para que el área de dibujo de la gráfica se ajuste automáticamente sin encimar etiquetas.
 */

export const chartAxisTitleMaxLength = 60;

// Gráficas con ejes cartesianos que admiten título de eje X y/o título de eje Y.
const axisTitleChartStyles = new Set([
  "barChart",
  "groupedBar",
  "sparkline",
  "multiLine",
  "dumbbellChart",
]);

/** Indica si una capa corresponde a una gráfica de ejes que admite `chartXTitle` y `chartYTitle`. */
export function acceptsChartAxisTitles(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return item.kind === "graphic" && !item.assetId && axisTitleChartStyles.has(item.style);
}

/** Disposición calculada para los títulos de eje y el rectángulo interior resultante de la gráfica. */
export type ChartAxisTitlesLayout = {
  offsetX: number;
  innerWidth: number;
  innerHeight: number;
  xTitle?: {
    text: string;
    fontSize: number;
    x: number;
    y: number;
    width: number;
    height: number;
    color: string;
  };
  yTitle?: {
    text: string;
    fontSize: number;
    /** Centro X del bloque rotado -90° dentro de la franja izquierda. */
    x: number;
    /** Inicio Y inferior del bloque rotado -90° (en Konva rotation=-90 dibuja hacia arriba). */
    y: number;
    width: number;
    height: number;
    color: string;
  };
};

/**
 * Calcula el espacio reservado para `chartXTitle` y/o `chartYTitle` dentro de `item.width × availableHeight`.
 * Devuelve `null` si no hay títulos activos o si la caja es demasiado pequeña (`< 90 px`).
 */
export function chartAxisTitlesLayout(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
  availableHeight: number = item.height,
): ChartAxisTitlesLayout | null {
  if (!acceptsChartAxisTitles(item)) return null;
  const xText = item.design?.chartXTitle?.trim();
  const yText = item.design?.chartYTitle?.trim();
  if (!xText && !yText) return null;
  if (item.width < 90 || availableHeight < 90) return null;

  const fontSize = Math.max(12, Math.min(20, Math.round(Math.min(item.width, availableHeight) * 0.036)));
  const color = chartAxisTextColor(item);
  const gap = Math.max(6, Math.round(fontSize * 0.4));
  const reservedBottom = xText ? Math.min(Math.round(availableHeight * 0.2), Math.round(fontSize * 1.35 + gap)) : 0;
  const reservedLeft = yText ? Math.min(Math.round(item.width * 0.16), Math.round(fontSize * 1.45 + gap)) : 0;

  const innerWidth = Math.max(48, item.width - reservedLeft);
  const innerHeight = Math.max(48, availableHeight - reservedBottom);

  return {
    offsetX: reservedLeft,
    innerWidth,
    innerHeight,
    ...(xText && {
      xTitle: {
        text: xText,
        fontSize,
        x: reservedLeft,
        y: innerHeight + gap,
        width: innerWidth,
        height: Math.max(fontSize, reservedBottom - gap),
        color,
      },
    }),
    ...(yText && {
      yTitle: {
        text: yText,
        fontSize,
        x: Math.max(0, Math.round((reservedLeft - gap - fontSize) / 2)),
        y: innerHeight,
        width: innerHeight,
        height: Math.max(fontSize, reservedLeft - gap),
        color,
      },
    }),
  };
}

/** Valida dentro de `documentSchema` que `chartXTitle` y `chartYTitle` solo se guarden en gráficas de ejes sin imagen. */
export function validateChartAxisTitlesDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  const design = item.design;
  if (!design) return;
  const field = design.chartXTitle !== undefined
    ? "chartXTitle"
    : design.chartYTitle !== undefined
      ? "chartYTitle"
      : null;
  if (!field) return;
  if (!acceptsChartAxisTitles(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: "Usa chartXTitle y chartYTitle únicamente en gráficas de ejes (barChart, groupedBar, sparkline, multiLine o dumbbellChart) sin imagen",
    });
  }
}
