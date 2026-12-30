import { chartAxisTextColor } from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Geometría pura para `progressRing` (anillo KPI compacto del grupo `Infografía`).
 *
 * Reutiliza `design.progress` (0..100 %, defecto 68.5), `design.arcThickness` (8..60 %, defecto 22),
 * `design.angle` (0..360° de inicio, defecto 0° = arriba), `design.trackColor`, `design.chartCenterText`,
 * `design.chartCenterSubtext`, `design.chartDecimals`, `design.chartPercentSpace`, `design.chartLabelColor`,
 * `design.chartFontSize`, `design.gradientFill` y `design.endColor` — sin ampliar el documento v1.
 */

export const defaultProgressRingPercent = 68.5;
export const defaultProgressRingThickness = 22;
export const defaultProgressRingTrackColor = "#e2e8f0";

/** Comprueba si el estilo corresponde al anillo KPI compacto (`progressRing`). */
export function isProgressRingStyle(style: string): style is "progressRing" {
  return style === "progressRing";
}

/** Convierte un ángulo en grados (0° = arriba / 12 en punto, sentido horario) a coordenadas cartesianas. */
function polarPoint(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}

/** Construye una ruta SVG abierta de arco circular centrado entre `startDeg` y `startDeg + sweepDeg`. */
function arcStrokePath(cx: number, cy: number, radius: number, startDeg: number, sweepDeg: number): string {
  const clamped = Math.max(0, Math.min(360, sweepDeg));
  if (clamped <= 0.01) return "";
  if (clamped >= 359.9) {
    // Un círculo exacto de 360° se traza en dos arcos de 180° para evitar colapso en SVG/Konva.
    const a = polarPoint(cx, cy, radius, startDeg);
    const b = polarPoint(cx, cy, radius, startDeg + 180);
    return `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} A${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${a.x.toFixed(2)} ${a.y.toFixed(2)}`;
  }
  const start = polarPoint(cx, cy, radius, startDeg);
  const end = polarPoint(cx, cy, radius, startDeg + clamped);
  const largeArc = clamped > 180 ? 1 : 0;
  return `M${start.x.toFixed(2)} ${start.y.toFixed(2)} A${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** Aviso accionable cuando algún texto central de `progressRing` sigue recortándose incluso en su tamaño mínimo. */
export type ProgressRingTextClippedWarning = {
  layer: string;
  index: number;
  code: "TEXT_CLIPPED";
  field: "chartCenterText" | "chartCenterSubtext" | "remainderText";
  text: string;
  hint: string;
};

/**
 * Ajusta el tamaño de letra de un texto centrado dentro del hueco del anillo para que quepa en `maxWidth`.
 * Parte de `initialSize` y, si el ancho medido rebasa el hueco, reduce proporcionalmente hasta `minSize`.
 * Devuelve el tamaño final en píxeles y `clipped: true` solo si incluso en `minSize` sigue sobresaliendo.
 */
function fitRingTextSize(
  text: string,
  initialSize: number,
  minSize: number,
  maxWidth: number,
  fontFamily: string | undefined,
  bold: boolean,
): { fontSize: number; clipped: boolean } {
  if (!text) return { fontSize: 0, clipped: false };
  // Deja 2 px de holgura respecto al ancho que recibe Konva para evitar cortes por redondeo subpíxel.
  const safeWidth = Math.max(16, maxWidth - 2);
  let size = Math.max(minSize, initialSize);
  const initialMeasured = measureChartTextWidth(text, size, fontFamily, bold);
  if (initialMeasured > safeWidth && initialMeasured > 0) {
    size = Math.max(minSize, Math.floor((size * safeWidth) / initialMeasured));
    // Si por métricas reales de la fuente todavía sobresale por 1–2 px, baja paso a paso hasta caber o llegar al mínimo.
    while (size > minSize && measureChartTextWidth(text, size, fontFamily, bold) > safeWidth) {
      size -= 1;
    }
  }
  const clipped = measureChartTextWidth(text, size, fontFamily, bold) > maxWidth;
  return { fontSize: size, clipped };
}

/**
 * Calcula el ancho horizontal disponible (cuerda del círculo interior) para una banda de texto
 * situada entre `yTop` y `yBottom`, respetando un margen interior para que las esquinas de la
 * caja de texto no rocen el arco circular.
 */
function ringChordWidth(
  cy: number,
  innerRadius: number,
  maxWidth: number,
  yTop: number,
  yBottom: number,
): number {
  const inset = Math.max(4, innerRadius * 0.08);
  const safeR = Math.max(12, innerRadius - inset);
  // Toma la esquina más alejada del centro vertical del círculo, que es la que primero toca el arco.
  const dy = Math.max(Math.abs(yTop - cy), Math.abs(yBottom - cy));
  if (dy >= safeR) return 24;
  const chord = 2 * Math.sqrt(safeR * safeR - dy * dy);
  return Math.max(24, Math.min(maxWidth, Math.floor(chord)));
}

/**
 * Calcula las coordenadas verticales (`textTopY`, `subY`, `remY`) de la pila centrada de texto
 * dentro del anillo, compartidas entre la geometría pura y `ProgressRingArtwork.tsx`.
 */
function ringTextStackPositions(
  cy: number,
  centerFontSize: number,
  subFontSize: number,
  remainderFontSize: number,
  hasSubtext: boolean,
  hasRemainder: boolean,
) {
  const centerBlockH = centerFontSize * (hasSubtext || hasRemainder ? 1.05 : 1);
  const subBlockH = hasSubtext ? subFontSize * 1.15 + 4 : 0;
  const remBlockH = hasRemainder ? remainderFontSize * 1.2 + 4 : 0;
  const textStackH = centerBlockH + subBlockH + remBlockH;
  const textTopY = cy - textStackH / 2;
  const subY = textTopY + centerFontSize * 1.05 + 4;
  const remY = hasSubtext ? subY + subFontSize * 1.15 + 4 : subY;
  return { textTopY, subY, remY };
}

/**
 * Calcula la geometría exacta de `progressRing` dentro de `width × height`:
 * radio máximo centrado, grosor del trazo, ruta SVG del arco activo, texto central formateado y subtítulo,
 * reduciendo automáticamente cada línea según el ancho real de la cuerda circular a su altura vertical.
 */
export function progressRingGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design"> & Partial<Pick<LayerData, "font">>,
  reveal = 1,
) {
  const w = Math.max(24, item.width);
  const h = Math.max(24, item.height);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  const targetProgress = Math.max(0, Math.min(100, item.design?.progress ?? defaultProgressRingPercent));
  const progress = targetProgress * safeReveal;
  const thicknessPct = Math.max(8, Math.min(60, item.design?.arcThickness ?? defaultProgressRingThickness));
  const startAngle = item.design?.angle ?? 0;
  const outerRadius = Math.max(10, Math.min(w, h) / 2 - 2);
  const strokeWidth = Math.max(4, (outerRadius * thicknessPct) / 100);
  const radius = Math.max(4, outerRadius - strokeWidth / 2);
  const innerRadius = Math.max(4, outerRadius - strokeWidth);
  const cx = w / 2;
  const cy = h / 2;
  const sweepDeg = (progress / 100) * 360;
  const centerMaxWidth = Math.max(24, innerRadius * 1.72);
  const fontFamily = item.font ? canvasFont(item.font) : undefined;

  const decimals = item.design?.chartDecimals;
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const formatPct = (val: number) => (decimals !== undefined
    ? `${val.toFixed(decimals)}${percentUnit}`
    : `${Number.isInteger(val) ? val : Number(val.toFixed(1))}${percentUnit}`);
  // Mide el tamaño de fuente contra el porcentaje final y en reposo (`reveal >= 1`) conserva todos los decimales exactos.
  const finalCenterText = item.design?.chartCenterText?.trim() || formatPct(targetProgress);
  const displayProgress = safeReveal >= 1 ? targetProgress : Math.round(progress * 10) / 10;
  const centerText = item.design?.chartCenterText?.trim() || formatPct(displayProgress);
  const centerSubtext = item.design?.chartCenterSubtext?.trim() ?? "";
  const customFontSize = item.design?.chartFontSize;
  const rawCenterSize = customFontSize !== undefined
    ? Math.round(customFontSize)
    : Math.max(12, Math.min(64, Math.round(innerRadius * (finalCenterText.length > 5 ? 0.44 : 0.54))));
  const fittedCenter = fitRingTextSize(finalCenterText, rawCenterSize, 11, centerMaxWidth, fontFamily, true);
  const centerFontSize = fittedCenter.fontSize;

  const rawSubSize = centerSubtext
    ? Math.max(9, Math.min(24, Math.round(centerFontSize * 0.34)))
    : 0;

  // Cuando `design.chartShowValues` está activo, muestra el complemento restante (ej. "35.8 % por igualar").
  const showRemainder = Boolean(item.design?.chartShowValues);
  const remainder = Math.max(0, Math.round((100 - progress) * 100) / 100);
  const finalRemainder = Math.max(0, Math.round((100 - targetProgress) * 100) / 100);
  const remainderLabel = item.design?.chartLabels?.[1]?.trim() || "restante";
  const remainderText = showRemainder ? `${formatPct(remainder)} ${remainderLabel}` : "";
  const finalRemainderText = showRemainder ? `${formatPct(finalRemainder)} ${remainderLabel}` : "";
  const rawRemainderSize = remainderText
    ? Math.max(8, Math.min(20, Math.round(centerFontSize * 0.26)))
    : 0;

  // Primera pasada: estima las alturas con el ancho ecuatorial y el texto final para evitar parpadeo en `dataReveal`.
  const firstSub = fitRingTextSize(centerSubtext, rawSubSize, 9, centerMaxWidth, fontFamily, false);
  const firstRem = fitRingTextSize(finalRemainderText, rawRemainderSize, 8, centerMaxWidth, fontFamily, false);
  const firstPos = ringTextStackPositions(
    cy,
    centerFontSize,
    firstSub.fontSize,
    firstRem.fontSize,
    Boolean(centerSubtext),
    Boolean(remainderText),
  );

  // Segunda pasada: calcula la cuerda horizontal real del círculo a la altura de cada línea inferior
  // y re-ajusta su tamaño para que nunca roce el arco interior en pilas de 2 o 3 renglones.
  const subMaxWidth = centerSubtext
    ? ringChordWidth(cy, innerRadius, centerMaxWidth, firstPos.subY, firstPos.subY + firstSub.fontSize * 1.15)
    : centerMaxWidth;
  const fittedSub = fitRingTextSize(centerSubtext, firstSub.fontSize, 9, subMaxWidth, fontFamily, false);
  const subFontSize = fittedSub.fontSize;

  const remMaxWidth = remainderText
    ? ringChordWidth(cy, innerRadius, centerMaxWidth, firstPos.remY, firstPos.remY + firstRem.fontSize * 1.2)
    : centerMaxWidth;
  const fittedRemainder = fitRingTextSize(finalRemainderText, firstRem.fontSize, 8, remMaxWidth, fontFamily, false);
  const remainderFontSize = fittedRemainder.fontSize;

  const finalPos = ringTextStackPositions(
    cy,
    centerFontSize,
    subFontSize,
    remainderFontSize,
    Boolean(centerSubtext),
    Boolean(remainderText),
  );

  return {
    cx,
    cy,
    radius,
    innerRadius,
    strokeWidth,
    progress,
    sweepDeg,
    startAngle,
    activePath: arcStrokePath(cx, cy, radius, startAngle, sweepDeg),
    color: item.color,
    endColor: item.design?.endColor ?? defaultGradientEnd,
    gradientFill: Boolean(item.design?.gradientFill),
    trackColor: item.design?.trackColor ?? defaultProgressRingTrackColor,
    textColor: item.design?.chartLabelColor ?? chartAxisTextColor(item),
    centerText,
    centerSubtext,
    centerFontSize,
    subFontSize,
    remainderText,
    remainderFontSize,
    centerMaxWidth,
    subMaxWidth,
    remainderMaxWidth: remMaxWidth,
    textTopY: finalPos.textTopY,
    subY: finalPos.subY,
    remY: finalPos.remY,
    centerTextClipped: fittedCenter.clipped,
    centerSubtextClipped: fittedSub.clipped,
    remainderTextClipped: fittedRemainder.clipped,
  };
}

/**
 * Emite avisos `TEXT_CLIPPED` para una capa `progressRing` cuando el texto central, su subtítulo
 * o el complemento restante no caben dentro del hueco del anillo ni tras reducirlos a su tamaño mínimo.
 */
export function progressRingClippedWarningsForLayer(
  item: LayerData,
  index: number,
): ProgressRingTextClippedWarning[] {
  if (!item.visible || item.opacity <= 0 || item.kind !== "graphic" || item.assetId) return [];
  if (!isProgressRingStyle(item.style)) return [];
  const geo = progressRingGeometry(item);
  const warnings: ProgressRingTextClippedWarning[] = [];
  if (geo.centerTextClipped) {
    warnings.push({
      layer: item.name,
      index,
      code: "TEXT_CLIPPED",
      field: "chartCenterText",
      text: geo.centerText,
      hint: `El texto central «${geo.centerText}» se corta dentro del anillo incluso al tamaño mínimo. Acórtalo, agranda la caja o reduce design.arcThickness.`,
    });
  }
  if (geo.centerSubtextClipped) {
    warnings.push({
      layer: item.name,
      index,
      code: "TEXT_CLIPPED",
      field: "chartCenterSubtext",
      text: geo.centerSubtext,
      hint: `El subtítulo «${geo.centerSubtext}» se corta dentro del anillo incluso al tamaño mínimo. Acórtalo, agranda la caja o reduce design.arcThickness.`,
    });
  }
  if (geo.remainderTextClipped) {
    warnings.push({
      layer: item.name,
      index,
      code: "TEXT_CLIPPED",
      field: "remainderText",
      text: geo.remainderText,
      hint: `La etiqueta restante «${geo.remainderText}» se corta dentro del anillo incluso al tamaño mínimo. Acorta chartLabels[1] o agranda la caja.`,
    });
  }
  return warnings;
}
