import { arcLimits } from "./arcGeometry";
import { borderDashPattern } from "./badgeBorder";
import {
  chartAxisTextColor,
  chartLegendTextColor,
  contrastInkOnHex,
  customChartColors,
  effectiveChartLabels,
  largestRemainderPercents,
} from "./chartExtras";
import { defaultChartTrackColor, effectiveChartValues } from "./chartGeometry";
import { chartLegendLayout } from "./chartLegendRows";
import { measureChartTextWidth } from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { parseHexRgb } from "./photoDuotone";

/**
 * Geometría pura para la gráfica de dona / anillo paramétrica con datos reales (`donutChart`).
 *
 * Calcula el centro, los radios exterior e interior (`design.arcThickness`), el ángulo inicial
 * (`design.angle`), la separación angular entre sectores, el desplazamiento radial del segmento
 * destacado (`design.chartHighlightIndex`) y una rampa cromática armónica derivada de `color`
 * y `design.endColor` / `design.trackColor`.
 */

/** Serie inicial equilibrada para una gráfica de dona recién agregada. */
export const defaultDonutChartValues: readonly number[] = [42, 28, 18, 12];

/** Grosor inicial del anillo en porcentaje del radio exterior (34 %). */
export const defaultDonutThickness = 34;

/** Bloque de texto centrado dentro del agujero interior de `donutChart`. */
export type DonutCenterText = {
  text: string;
  subtext: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  subFontSize: number;
  subY: number;
  color: string;
};

/** Sector individual calculado en píxeles locales de la capa para `donutChart`. */
export type DonutSlice = {
  index: number;
  value: number;
  fraction: number;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  /** Ruta SVG cerrada del sector anular lista para dibujar en Konva `<Path>`. */
  path: string;
  color: string;
  highlighted: boolean;
  offsetX: number;
  offsetY: number;
  /** Etiqueta corta opcional del sector. */
  label: string;
  /** Porcentaje formateado opcional (`"44%"`). */
  percentText: string;
  /** Texto interior dibujado sobre el anillo cuando `chartShowValues` está activo y el sector tiene espacio. */
  insideText: string;
  insideX: number;
  insideY: number;
  insideColor: string;
  /** Texto exterior radial cuando hay `chartLabels` definidos. */
  outsideText: string;
  outsideX: number;
  outsideY: number;
  outsideWidth: number;
  outsideAlign: "left" | "center" | "right";
};

/** Convierte una tripleta RGB `[0..255]` en color hexadecimal `#rrggbb`. */
function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/** Mezcla linealmente dos colores hexadecimales según el factor `t` de 0 a 1. */
function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHexRgb(a);
  const [br, bg, bb] = parseHexRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

/**
 * Genera el color de cada segmento de la dona sin requerir arreglos extra de colores:
 * - Si el segmento es el destacado (`chartHighlightIndex`), resalta con `highlightColor` (`endColor`).
 * - Si `gradientFill` está activo, interpola suavemente de `baseColor` a `endColor` a lo largo de la serie.
 * - En modo estándar, crea escalones tonales distinguibles mezclando progresivamente hacia `trackColor`.
 */
function sliceColor(
  index: number,
  totalSlices: number,
  baseColor: string,
  endColor: string,
  trackColor: string,
  gradientFill: boolean,
  highlighted: boolean,
  customColors: readonly string[] | null,
): string {
  // Si el usuario definió colores por dato (`chartColors`), cada sector usa su color exacto aunque esté destacado.
  if (customColors && customColors.length > 0) return customColors[index % customColors.length];
  if (highlighted) return endColor;
  const ratio = totalSlices > 1 ? index / (totalSlices - 1) : 0;
  if (gradientFill) return mixHex(baseColor, endColor, ratio);
  // Mantiene el primer segmento en el color base puro y escalona los siguientes hacia `trackColor` (máx. 68 %).
  return mixHex(baseColor, trackColor, ratio * 0.68);
}

/**
 * Construye una ruta SVG cerrada de sector anular entre `startRad` y `endRad` (en radianes Canvas).
 * Si el sector cubre prácticamente la vuelta completa (`>= 2π - 0.002`), lo parte en dos arcos de 180°
 * porque el comando SVG `A` degenera cuando el punto inicial y el final coinciden.
 */
function annularSectorPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startRad: number,
  endRad: number,
): string {
  const sweep = endRad - startRad;
  if (sweep <= 0.0005) return "";
  const fullCircle = sweep >= Math.PI * 2 - 0.002;
  if (fullCircle) {
    const mid = startRad + Math.PI;
    const ox1 = cx + Math.cos(startRad) * outerR;
    const oy1 = cy + Math.sin(startRad) * outerR;
    const ox2 = cx + Math.cos(mid) * outerR;
    const oy2 = cy + Math.sin(mid) * outerR;
    const outer = `M${ox1.toFixed(2)} ${oy1.toFixed(2)} A${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 1 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)} A${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 1 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)} Z`;
    if (innerR <= 0.5) return outer;
    const ix1 = cx + Math.cos(startRad) * innerR;
    const iy1 = cy + Math.sin(startRad) * innerR;
    const ix2 = cx + Math.cos(mid) * innerR;
    const iy2 = cy + Math.sin(mid) * innerR;
    // Recorrido interior antihorario para perforar el centro limpiamente en Konva y SVG.
    const inner = ` M${ix1.toFixed(2)} ${iy1.toFixed(2)} A${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 1 0 ${ix2.toFixed(2)} ${iy2.toFixed(2)} A${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 1 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)} Z`;
    return outer + inner;
  }

  const largeArc = sweep > Math.PI ? 1 : 0;
  const ox1 = cx + Math.cos(startRad) * outerR;
  const oy1 = cy + Math.sin(startRad) * outerR;
  const ox2 = cx + Math.cos(endRad) * outerR;
  const oy2 = cy + Math.sin(endRad) * outerR;

  if (innerR <= 0.5) {
    return `M${cx.toFixed(2)} ${cy.toFixed(2)} L${ox1.toFixed(2)} ${oy1.toFixed(2)} A${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)} Z`;
  }

  const ix2 = cx + Math.cos(endRad) * innerR;
  const iy2 = cy + Math.sin(endRad) * innerR;
  const ix1 = cx + Math.cos(startRad) * innerR;
  const iy1 = cy + Math.sin(startRad) * innerR;
  return [
    `M${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    "Z",
  ].join(" ");
}

/**
 * Calcula la geometría completa de `donutChart` dentro de la caja `width × height`:
 * centro, radios, pista anular de fondo, sectores con separación limpia, segmento destacado
 * ligeramente desplazado hacia afuera y propiedades opcionales de borde.
 */
/** Rango efectivo en porcentaje del grosor de anillo permitido en `donutChart` (`design.arcThickness`). */
export const donutThicknessLimits = { min: 8, max: arcLimits.arcThickness.max } as const;

export function donutChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const values = effectiveChartValues(item);
  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0);
  const cx = w / 2;
  const minSide = Math.min(w, h);
  const highlightIndex = item.design?.chartHighlightIndex;
  const hasHighlight = highlightIndex !== undefined && highlightIndex >= 0 && highlightIndex < values.length;
  const customColors = customChartColors(item);
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const decimals = item.design?.chartDecimals ?? 0;
  const hasLabels = labels !== null;
  const showLegend = Boolean(item.design?.chartShowLegend && (hasLabels || showValues));
  // Cuando la leyenda va abajo, reserva una franja limpia y omite etiquetas radiales externas duplicadas.
  const useExternalRadial = hasLabels && !showLegend;
  const legendFontSize = showLegend
    ? (item.design?.chartFontSize !== undefined
      ? Math.max(10, Math.min(22, Math.round(item.design.chartFontSize * 0.9)))
      : Math.max(11, Math.min(18, Math.round(minSide * 0.048))))
    : 0;
  const maxPctSample = decimals > 0 ? `${(100).toFixed(decimals)} %` : "100 %";
  const legendPreviewTexts = showLegend
    ? values.map((v, i) => {
      if (v <= 0) return "";
      const label = labels?.[i]?.trim() ?? "";
      return label ? (showValues ? `${label} (${maxPctSample})` : label) : maxPctSample;
    }).filter(Boolean)
    : [];
  const legendMeta = showLegend ? chartLegendLayout(legendPreviewTexts, w, legendFontSize, 14) : null;
  const legendBand = legendMeta ? legendMeta.bandHeight : 0;
  const chartAreaH = Math.max(24, h - legendBand);
  const effectiveCy = chartAreaH / 2;

  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, Math.min(w, chartAreaH) * 0.08) : 0;
  // Si hay etiquetas radiales externas (`chartLabels` sin leyenda), reserva margen generoso para alojarlas.
  const labelMarginX = useExternalRadial ? Math.max(58, Math.min(138, w * (showValues ? 0.28 : 0.25))) : 0;
  const labelMarginY = useExternalRadial ? Math.max(26, Math.min(58, chartAreaH * 0.14)) : 0;
  const availableSide = Math.max(16, Math.min(w - labelMarginX * 2, chartAreaH - labelMarginY * 2));
  // Reserva margen radial cuando hay un sector destacado para que su empuje nunca toque el borde ni las etiquetas.
  const explodePad = hasHighlight ? Math.max(4, availableSide * 0.045) : 0;
  const outerRadius = Math.max(4, availableSide / 2 - strokeWidth / 2 - explodePad - 1);
  const thicknessPct = Math.max(
    donutThicknessLimits.min,
    Math.min(donutThicknessLimits.max, item.design?.arcThickness ?? defaultDonutThickness),
  );
  const innerRadius = Math.max(0, outerRadius * (1 - thicknessPct / 100));
  const ringThickness = Math.max(0, outerRadius - innerRadius);
  const customFontSize = item.design?.chartFontSize;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined
      ? Math.round(customFontSize)
      : Math.max(11, Math.min(17, Math.round(minSide * 0.045))))
    : 0;
  const valueFontSize = showValues
    ? (customFontSize !== undefined
      ? Math.round(customFontSize)
      : Math.max(10, Math.min(18, Math.round(Math.min(ringThickness * 0.42, minSide * 0.052)))))
    : 0;
  const axisTextColor = chartAxisTextColor(item);

  const trackColor = item.design?.trackColor ?? defaultChartTrackColor;
  const endColor = item.design?.endColor ?? defaultGradientEnd;
  const gradientFill = Boolean(item.design?.gradientFill);
  const trackPath = annularSectorPath(cx, effectiveCy, outerRadius, innerRadius, -Math.PI / 2, Math.PI * 1.5);

  const positiveCount = values.filter((v) => v > 0).length;
  // Separación angular limpia solo cuando hay dos o más sectores visibles con valor positivo.
  const gapRad = positiveCount > 1 ? Math.min(0.06, (2.2 * Math.PI) / 180) : 0;
  // 0° arranca arriba (las 12 en punto = -π/2 en Canvas); `design.angle` gira en sentido horario.
  const startOffsetRad = ((item.design?.angle ?? 0) - 90) * (Math.PI / 180);

  // Calcula porcentajes por método de mayor resto respetando `chartDecimals` (0..2) para sumar siempre 100 %.
  const roundedPercents = showValues ? largestRemainderPercents(values, decimals) : [];
  const slices: DonutSlice[] = [];
  if (total > 0) {
    let cursor = startOffsetRad;
    for (let index = 0; index < values.length; index += 1) {
      const value = Math.max(0, values[index]);
      if (value <= 0) continue;
      const fraction = value / total;
      const rawSweep = fraction * Math.PI * 2;
      const halfGap = Math.min(gapRad / 2, rawSweep * 0.28);
      const startAngle = cursor + halfGap;
      const endAngle = cursor + rawSweep - halfGap;
      const midAngle = (startAngle + endAngle) / 2;
      cursor += rawSweep;

      const highlighted = highlightIndex === index;
      const shift = highlighted ? explodePad : 0;
      const offsetX = shift ? Math.cos(midAngle) * shift : 0;
      const offsetY = shift ? Math.sin(midAngle) * shift : 0;
      const path = annularSectorPath(cx, effectiveCy, outerRadius, innerRadius, startAngle, endAngle);
      const color = sliceColor(index, values.length, item.color, endColor, trackColor, gradientFill, highlighted, customColors);
      const label = labels?.[index]?.trim() ?? "";
      const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
      const pctFormatted = showValues
        ? (decimals > 0 ? roundedPercents[index].toFixed(decimals) : String(roundedPercents[index]))
        : "";
      const percentText = showValues ? `${pctFormatted}${percentUnit}` : "";

      // Coloca el porcentaje dentro del anillo cuando tiene suficiente arco y grosor, garantizando
      // contraste automático contra el color real de cada sector (chartLabelColor queda para leyenda y etiquetas externas).
      const midRadius = innerRadius + ringThickness * 0.5;
      const fitsInside = showValues && (!useExternalRadial) && rawSweep >= 0.34 && ringThickness >= 18;
      const insideX = cx + Math.cos(midAngle) * midRadius + offsetX;
      const insideY = effectiveCy + Math.sin(midAngle) * midRadius + offsetY;
      const insideColor = contrastInkOnHex(color);

      // Con leyenda activa se omiten etiquetas externas radiales para evitar duplicar datos.
      const outsideText = useExternalRadial
        ? (label ? (showValues ? `${label} ${percentText}` : label) : percentText)
        : (!showLegend && !fitsInside && showValues ? percentText : "");
      const cosM = Math.cos(midAngle);
      const sinM = Math.sin(midAngle);
      const outsideR = outerRadius + explodePad + Math.max(8, minSide * 0.032);
      const anchorX = cx + cosM * outsideR;
      const anchorY = effectiveCy + sinM * outsideR;
      const outsideAlign: "left" | "center" | "right" = Math.abs(cosM) < 0.22
        ? "center"
        : cosM > 0 ? "left" : "right";
      const outsideWidth = outsideAlign === "center"
        ? Math.min(w - 8, Math.max(60, outerRadius * 1.4))
        : outsideAlign === "left"
          ? Math.max(32, w - anchorX - 4)
          : Math.max(32, anchorX - 4);
      const outsideX = outsideAlign === "center"
        ? Math.max(4, Math.min(w - outsideWidth - 4, anchorX - outsideWidth / 2))
        : outsideAlign === "left"
          ? anchorX
          : Math.max(4, anchorX - outsideWidth);
      const outsideFont = hasLabels ? labelFontSize : valueFontSize;
      const outsideY = Math.max(2, Math.min(chartAreaH - outsideFont * 1.3 - 2, anchorY - outsideFont * 0.6));

      slices.push({
        index,
        value,
        fraction,
        startAngle,
        endAngle,
        midAngle,
        path,
        color,
        highlighted,
        offsetX,
        offsetY,
        label,
        percentText,
        insideText: fitsInside ? percentText : "",
        insideX,
        insideY,
        insideColor,
        outsideText,
        outsideX,
        outsideY,
        outsideWidth,
        outsideAlign,
      });
    }
  }

  // Calcula el bloque de texto centrado dentro del agujero de la dona cuando el usuario lo configura.
  const rawCenter = item.design?.chartCenterText?.trim() ?? "";
  const rawSub = item.design?.chartCenterSubtext?.trim() ?? "";
  let centerText: DonutCenterText | null = null;
  if ((rawCenter || rawSub) && innerRadius >= 18) {
    const innerWidth = Math.max(24, innerRadius * 1.62);
    const fontFamily = item.font ? canvasFont(item.font) : undefined;
    let mainSize = rawCenter ? Math.max(12, Math.min(48, Math.round(innerRadius * 0.56))) : 0;
    if (rawCenter) {
      const measured = measureChartTextWidth(rawCenter, mainSize, fontFamily, true);
      if (measured > innerWidth && measured > 0) {
        mainSize = Math.max(11, Math.floor((mainSize * innerWidth) / measured));
      }
    }
    let subSize = rawSub ? Math.max(9, Math.min(22, Math.round(innerRadius * (rawCenter ? 0.24 : 0.34)))) : 0;
    if (rawSub) {
      const measuredSub = measureChartTextWidth(rawSub, subSize, fontFamily, false);
      if (measuredSub > innerWidth && measuredSub > 0) {
        subSize = Math.max(9, Math.floor((subSize * innerWidth) / measuredSub));
      }
    }
    const gap = rawCenter && rawSub ? Math.max(2, Math.round(subSize * 0.28)) : 0;
    const totalH = (rawCenter ? mainSize * 1.08 : 0) + gap + (rawSub ? subSize * 1.15 : 0);
    const topY = effectiveCy - totalH / 2;
    centerText = {
      text: rawCenter,
      subtext: rawSub,
      x: cx - innerWidth / 2,
      y: topY,
      width: innerWidth,
      fontSize: mainSize,
      subFontSize: subSize,
      subY: rawCenter ? topY + mainSize * 1.08 + gap : topY,
      color: axisTextColor,
    };
  }

  // Distribuye los elementos de leyenda horizontal en 1 o 2 filas bajo la dona cuando chartShowLegend está activo.
  const legendItems = legendMeta
    ? (() => {
      const colW = w / legendMeta.perRow;
      const startY = chartAreaH + 10;
      return slices.map((slice, i) => {
        const row = Math.floor(i / legendMeta.perRow);
        const col = i % legendMeta.perRow;
        const text = slice.label
          ? (showValues ? `${slice.label} (${slice.percentText})` : slice.label)
          : (slice.percentText || `#${slice.index + 1}`);
        return {
          index: slice.index,
          color: slice.color,
          text,
          x: col * colW + 4,
          y: startY + row * legendMeta.rowHeight,
          swatchSize: legendMeta.swatchSize,
          textWidth: Math.max(24, colW - legendMeta.swatchSize - 14),
          fontSize: legendMeta.fontSize,
        };
      });
    })()
    : [];

  return {
    cx,
    cy: effectiveCy,
    outerRadius,
    innerRadius,
    startAngleRad: startOffsetRad,
    total,
    slices,
    centerText,
    legendItems,
    trackPath,
    trackColor,
    highlightColor: endColor,
    hasLabels,
    showValues,
    decimals,
    labelFontSize,
    valueFontSize,
    textColor: axisTextColor,
    legendTextColor: chartLegendTextColor(item),
    strokeWidth,
    stroke: strokeWidth > 0 ? (item.design?.badgeBorderColor ?? item.ink) : undefined,
    dash: borderDashPattern(item.design?.badgeBorderDash, strokeWidth),
  };
}
