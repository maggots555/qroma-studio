import { chartCalloutWarningsForLayer, type ChartCalloutOverlapWarning } from "./chartCalloutWarnings";
import { progressRingClippedWarningsForLayer, type ProgressRingTextClippedWarning } from "./progressRingGeometry";
import { waffleNormalizedWarningsForLayer, type WaffleNormalizedWarning } from "./waffleChartGeometry";
import { chartItemWithoutFootnote } from "./chartFootnote";
import { barChartGeometry, isBarChartStyle, isSparklineStyle, sparklineGeometry } from "./chartGeometry";
import { chartOverlapSize, measureChartTextWidth, type ChartBox } from "./chartRefLabel";
import { canvasFont } from "./fonts";
import { horizontalBarChartGeometry, isHorizontalBarChart } from "./horizontalBarChart";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Detector puro de colisiones internas en gráficas paramétricas (`barChart` y `sparkline`).
 *
 * `qroma_medir` audita normalmente solapes entre capas distintas; este módulo revisa lo que ocurre
 * *dentro* de la propia gráfica usando exactamente la misma geometría (`barChartGeometry` /
 * `sparklineGeometry`) y el mismo medidor de texto que `ChartArtwork.tsx`.
 *
 * Emite:
 * - `CHART_REF_LABEL_OVERLAP` (accionable): la pastilla de referencia tapa un valor numérico o una etiqueta de eje.
 * - `CHART_REF_LINE_VALUE_OVERLAP` (`severity: "info"`): la línea punteada cruza verticalmente un valor numérico.
 * - `CHART_VALUE_LABEL_OVERLAP` (`severity: "info"`): dos valores numéricos adyacentes se solapan entre sí.
 */

/** Solape mínimo (px) en ambos ejes para reportar un choque interno real y descartar residuos flotantes. */
const minOverlapPx = 1;

/** Aviso accionable cuando la pastilla de la línea de referencia tapa un texto de dato o de eje. */
export type ChartRefLabelOverlapWarning = {
  layer: string;
  index: number;
  code: "CHART_REF_LABEL_OVERLAP";
  label: string;
  target: string;
  targetKind: "value" | "axisLabel";
  overlapPx: { width: number; height: number };
};

/** Aviso informativo cuando la línea punteada de referencia atraviesa un valor numérico. */
export type ChartRefLineValueOverlapWarning = {
  layer: string;
  index: number;
  code: "CHART_REF_LINE_VALUE_OVERLAP";
  severity: "info";
  target: string;
};

/** Aviso informativo cuando dos valores numéricos adyacentes se solapan dentro de la misma gráfica. */
export type ChartValueLabelOverlapWarning = {
  layer: string;
  index: number;
  code: "CHART_VALUE_LABEL_OVERLAP";
  severity: "info";
  targets: [string, string];
  overlapPx: { width: number; height: number };
};

export type ChartInternalWarning =
  | ChartRefLabelOverlapWarning
  | ChartRefLineValueOverlapWarning
  | ChartValueLabelOverlapWarning
  | ChartCalloutOverlapWarning
  | WaffleNormalizedWarning
  | ProgressRingTextClippedWarning;

/** Redondea una medida en píxeles a una décima para mantener mensajes limpios en el JSON. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Representación común de un texto visible dentro de `barChart` o `sparkline`,
 * en coordenadas locales (px) de la caja de la gráfica.
 */
type TextEntry = {
  text: string;
  kind: "value" | "axisLabel";
  box: ChartBox;
  /** Ancho natural sin truncar (px), usado para detectar valores que no caben en su columna. */
  naturalWidth: number;
};

/** Audita colisiones internas entre pastilla, línea de referencia, valores y etiquetas de una sola gráfica. */
export function chartInternalWarningsForLayer(item: LayerData, index: number): ChartInternalWarning[] {
  if (!item.visible || item.opacity <= 0 || item.kind !== "graphic" || item.assetId) return [];
  if (!isBarChartStyle(item.style) && !isSparklineStyle(item.style)) return [];

  const fontFamily = canvasFont(item.font);
  const measureWidth = (text: string, size: number, bold: boolean) => measureChartTextWidth(text, size, fontFamily, bold);
  const warnings: ChartInternalWarning[] = [];
  const entries: TextEntry[] = [];
  let refLine: { y: number; label: string; labelX: number; labelY: number; pillWidth: number; pillHeight: number } | null = null;

  if (isBarChartStyle(item.style) && isHorizontalBarChart(item)) {
    const geo = horizontalBarChartGeometry(item);
    const valH = geo.valueFontSize * 1.2;
    const lblH = geo.labelFontSize * 1.2;
    const refPill: ChartBox | null = geo.refLine && geo.refLine.label
      ? { x: geo.refLine.labelX, y: geo.refLine.labelY, width: geo.refLine.pillWidth, height: geo.refLine.pillHeight }
      : null;
    for (const bar of geo.bars) {
      if (geo.showValues && bar.valueText) {
        const naturalWidth = measureWidth(bar.valueText, geo.valueFontSize, true);
        const box: ChartBox = { x: bar.valueX, y: bar.centerY - valH / 2, width: Math.min(bar.valueBoxWidth, naturalWidth), height: valH };
        if (refPill) {
          const overlap = chartOverlapSize(refPill, box);
          if (overlap.width >= minOverlapPx && overlap.height >= minOverlapPx) {
            warnings.push({
              layer: item.name,
              index,
              code: "CHART_REF_LABEL_OVERLAP",
              label: geo.refLine!.label,
              target: bar.valueText,
              targetKind: "value",
              overlapPx: { width: round1(overlap.width), height: round1(overlap.height) },
            });
          }
        }
        // Avisa también cuando la línea vertical punteada de referencia atraviesa el valor numérico de una barra.
        if (geo.refLine && geo.refLine.x > box.x + 1 && geo.refLine.x < box.x + box.width - 1) {
          warnings.push({
            layer: item.name,
            index,
            code: "CHART_REF_LINE_VALUE_OVERLAP",
            severity: "info",
            target: bar.valueText,
          });
        }
      }
      if (geo.hasLabels && bar.label && refPill) {
        const naturalWidth = measureWidth(bar.label, geo.labelFontSize, true);
        const w = Math.min(geo.labelColumnWidth, naturalWidth);
        const box: ChartBox = { x: geo.labelColumnWidth - w, y: bar.centerY - lblH / 2, width: w, height: lblH };
        const overlap = chartOverlapSize(refPill, box);
        if (overlap.width >= minOverlapPx && overlap.height >= minOverlapPx) {
          warnings.push({
            layer: item.name,
            index,
            code: "CHART_REF_LABEL_OVERLAP",
            label: geo.refLine!.label,
            target: bar.label,
            targetKind: "axisLabel",
            overlapPx: { width: round1(overlap.width), height: round1(overlap.height) },
          });
        }
      }
    }
    return warnings;
  }

  if (isBarChartStyle(item.style)) {
    const geo = barChartGeometry(chartItemWithoutFootnote(item));
    refLine = geo.refLine;
    const valH = geo.valueFontSize * 1.2;
    const lblH = geo.labelFontSize * 1.2;
    for (const bar of geo.bars) {
      if (geo.showValues && bar.valueText) {
        const naturalWidth = measureWidth(bar.valueText, geo.valueFontSize, true);
        const w = Math.min(geo.slotWidth, naturalWidth);
        entries.push({
          text: bar.valueText,
          kind: "value",
          box: { x: bar.centerX - w / 2, y: bar.valueY, width: w, height: valH },
          naturalWidth,
        });
      }
      if (geo.hasLabels && bar.label) {
        const naturalWidth = measureWidth(bar.label, geo.labelFontSize, false);
        const w = Math.min(geo.slotWidth, naturalWidth);
        entries.push({
          text: bar.label,
          kind: "axisLabel",
          box: { x: bar.centerX - w / 2, y: geo.labelY, width: w, height: lblH },
          naturalWidth,
        });
      }
    }
  } else {
    const geo = sparklineGeometry(chartItemWithoutFootnote(item));
    refLine = geo.refLine;
    const valH = geo.valueFontSize * 1.2;
    const lblH = geo.labelFontSize * 1.2;
    for (const pt of geo.points) {
      if (geo.showValues && pt.valueText) {
        const naturalWidth = measureWidth(pt.valueText, geo.valueFontSize, true);
        const w = Math.min(pt.textWidth, naturalWidth);
        entries.push({
          text: pt.valueText,
          kind: "value",
          box: { x: pt.x - w / 2, y: pt.valueY, width: w, height: valH },
          naturalWidth,
        });
      }
      if (geo.hasLabels && pt.label) {
        const naturalWidth = measureWidth(pt.label, geo.labelFontSize, false);
        const w = Math.min(pt.textWidth, naturalWidth);
        entries.push({
          text: pt.label,
          kind: "axisLabel",
          box: { x: pt.x - w / 2, y: geo.labelY, width: w, height: lblH },
          naturalWidth,
        });
      }
    }
  }

  // 1. Revisa colisión de la pastilla y de la línea punteada contra valores y etiquetas.
  if (refLine) {
    const pillBox: ChartBox | null = refLine.label
      ? { x: refLine.labelX, y: refLine.labelY, width: refLine.pillWidth, height: refLine.pillHeight }
      : null;

    for (const entry of entries) {
      if (pillBox) {
        const overlap = chartOverlapSize(pillBox, entry.box);
        if (overlap.width >= minOverlapPx && overlap.height >= minOverlapPx) {
          warnings.push({
            layer: item.name,
            index,
            code: "CHART_REF_LABEL_OVERLAP",
            label: refLine.label,
            target: entry.text,
            targetKind: entry.kind,
            overlapPx: { width: round1(overlap.width), height: round1(overlap.height) },
          });
        }
      }
      if (entry.kind === "value" && refLine.y > entry.box.y + 1 && refLine.y < entry.box.y + entry.box.height - 1) {
        warnings.push({
          layer: item.name,
          index,
          code: "CHART_REF_LINE_VALUE_OVERLAP",
          severity: "info",
          target: entry.text,
        });
      }
    }
  }

  // 2. Revisa si dos valores numéricos consecutivos se enciman por falta de ancho o fuente muy grande.
  // Usa el ancho natural sin recortar para avisar incluso cuando Konva aplicaría puntos suspensivos.
  const valueEntries = entries.filter((entry) => entry.kind === "value");
  for (let i = 0; i < valueEntries.length - 1; i += 1) {
    const left = valueEntries[i];
    const right = valueEntries[i + 1];
    const leftCenterX = left.box.x + left.box.width / 2;
    const rightCenterX = right.box.x + right.box.width / 2;
    const leftNatural: ChartBox = { ...left.box, x: leftCenterX - left.naturalWidth / 2, width: left.naturalWidth };
    const rightNatural: ChartBox = { ...right.box, x: rightCenterX - right.naturalWidth / 2, width: right.naturalWidth };
    const overlap = chartOverlapSize(leftNatural, rightNatural);
    if (overlap.width >= minOverlapPx && overlap.height >= minOverlapPx) {
      warnings.push({
        layer: item.name,
        index,
        code: "CHART_VALUE_LABEL_OVERLAP",
        severity: "info",
        targets: [left.text, right.text],
        overlapPx: { width: round1(overlap.width), height: round1(overlap.height) },
      });
    }
  }

  return warnings;
}

/** Audita todas las gráficas visibles de un documento en busca de colisiones internas y avisos de datos. */
export function chartInternalWarnings(doc: Pick<TemplateDocument, "layers">): ChartInternalWarning[] {
  const warnings: ChartInternalWarning[] = [];
  for (const [index, item] of doc.layers.entries()) {
    warnings.push(...chartInternalWarningsForLayer(item, index));
    warnings.push(...chartCalloutWarningsForLayer(item, index));
    warnings.push(...waffleNormalizedWarningsForLayer(item, index));
    warnings.push(...progressRingClippedWarningsForLayer(item, index));
  }
  return warnings;
}
