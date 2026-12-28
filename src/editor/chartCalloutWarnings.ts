import {
  layoutChartCallouts,
  type ChartCalloutAnchor,
  type ChartCalloutAvoidBox,
} from "./chartCallouts";
import { chartItemWithoutFootnote } from "./chartFootnote";
import { barChartGeometry, isBarChartStyle, isSparklineStyle, sparklineGeometry } from "./chartGeometry";
import { chartOverlapSize, measureChartTextWidth, type ChartBox } from "./chartRefLabel";
import { canvasFont } from "./fonts";
import { horizontalBarChartGeometry, isHorizontalBarChart } from "./horizontalBarChart";
import type { LayerData } from "./model";
import { multiLineGeometry } from "./multiSeriesChart";

/**
 * Detector puro del aviso informativo `CHART_CALLOUT_OVERLAP` para anotaciones nativas
 * (`design.chartCallouts`) en `barChart` (vertical y horizontal), `sparkline` y `multiLine`.
 *
 * Reutiliza la misma geometría y el mismo `layoutChartCallouts` que los componentes Konva para
 * alertar si un marcador circular (`r=5.5`) o una pastilla roza una cifra visible o se encima con otra pastilla.
 */

const pinRadiusPx = 5.5;
const minOverlapPx = 1;

/** Aviso informativo cuando un callout (pastilla o pin) se solapa con cifras u otro callout. */
export type ChartCalloutOverlapWarning = {
  layer: string;
  index: number;
  code: "CHART_CALLOUT_OVERLAP";
  severity: "info";
  label: string;
  target: string;
  reason: "pin-value" | "pill-value" | "pill-sibling" | "pill-pin";
  overlapPx: { width: number; height: number };
};

/** Redondea una medida en píxeles a una décima para mantener reportes legibles. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Inspecciona los callouts de una sola capa gráfica y devuelve sus colisiones internas. */
export function chartCalloutWarningsForLayer(item: LayerData, index: number): ChartCalloutOverlapWarning[] {
  const callouts = item.design?.chartCallouts;
  if (!callouts?.length || !item.visible || item.opacity <= 0 || item.kind !== "graphic" || item.assetId) return [];
  const isMulti = item.style === "multiLine";
  if (!isBarChartStyle(item.style) && !isSparklineStyle(item.style) && !isMulti) return [];

  const fontFamily = canvasFont(item.font);
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  const anchors: ChartCalloutAnchor[] = [];
  const valueBoxes: (ChartCalloutAvoidBox & { text: string })[] = [];
  let fontRatio = 0.042;

  if (isBarChartStyle(item.style) && isHorizontalBarChart(item)) {
    const geo = horizontalBarChartGeometry(item);
    for (const c of callouts) {
      const bar = geo.bars[c.index];
      if (bar) anchors.push({ callout: c, x: bar.x + bar.width, y: bar.centerY, defaultColor: bar.solidColor ?? item.color });
    }
    if (geo.showValues) {
      for (const b of geo.bars) {
        if (!b.valueText) continue;
        const tw = Math.min(b.valueBoxWidth, measureWidth(b.valueText, geo.valueFontSize, true) + 10);
        valueBoxes.push({ text: b.valueText, x: b.valueX - 2, y: b.centerY - geo.valueFontSize * 0.65, width: tw, height: geo.valueFontSize * 1.3 });
      }
    }
  } else if (isBarChartStyle(item.style)) {
    const geo = barChartGeometry(chartItemWithoutFootnote(item));
    for (const c of callouts) {
      const bar = geo.bars[c.index];
      if (!bar) continue;
      // Debe coincidir exactamente con el anclaje usado en `ChartArtwork.tsx`.
      const anchorY = geo.showValues && bar.valueText ? Math.max(8, bar.valueY - 10) : bar.y;
      anchors.push({ callout: c, x: bar.centerX, y: anchorY, defaultColor: bar.solidColor ?? item.color });
    }
    if (geo.showValues) {
      for (const b of geo.bars) {
        if (!b.valueText) continue;
        const tw = Math.min(geo.slotWidth, measureWidth(b.valueText, geo.valueFontSize, true) + 10);
        valueBoxes.push({ text: b.valueText, x: b.centerX - tw / 2, y: b.valueY - 2, width: tw, height: geo.valueFontSize + 6 });
      }
    }
  } else if (isSparklineStyle(item.style)) {
    fontRatio = 0.048;
    const geo = sparklineGeometry(chartItemWithoutFootnote(item));
    for (const c of callouts) {
      const pt = geo.points[c.index];
      if (pt) anchors.push({ callout: c, x: pt.x, y: pt.y, defaultColor: pt.solidColor ?? item.color });
    }
    if (geo.showValues) {
      for (const pt of geo.points) {
        if (!pt.valueText) continue;
        const tw = Math.min(pt.textWidth, measureWidth(pt.valueText, geo.valueFontSize, true) + 6);
        valueBoxes.push({ text: pt.valueText, x: pt.x - tw / 2, y: pt.valueY, width: tw, height: geo.valueFontSize * 1.2 });
      }
    }
  } else {
    const geo = multiLineGeometry(chartItemWithoutFootnote(item));
    for (const c of callouts) {
      const line = geo.lines[c.seriesIndex ?? 0];
      const pt = line?.points[c.index];
      if (line && pt) anchors.push({ callout: c, x: pt.x, y: pt.y, defaultColor: line.color });
    }
  }

  if (!anchors.length) return [];
  const laidOut = layoutChartCallouts(
    anchors,
    item.width,
    item.height,
    Math.max(11, Math.min(16, Math.round(item.height * fontRatio))),
    measureWidth,
    { avoidBoxes: valueBoxes },
  );
  const warnings: ChartCalloutOverlapWarning[] = [];

  for (let i = 0; i < laidOut.length; i += 1) {
    const current = laidOut[i];
    const pillBox: ChartBox = { x: current.pillX, y: current.pillY, width: current.pillWidth, height: current.pillHeight };
    const pinBox: ChartBox = {
      x: current.anchorX - pinRadiusPx,
      y: current.anchorY - pinRadiusPx,
      width: pinRadiusPx * 2,
      height: pinRadiusPx * 2,
    };

    for (const val of valueBoxes) {
      const pillHit = chartOverlapSize(pillBox, val);
      if (pillHit.width >= minOverlapPx && pillHit.height >= minOverlapPx) {
        warnings.push({
          layer: item.name, index, code: "CHART_CALLOUT_OVERLAP", severity: "info",
          label: current.label, target: val.text, reason: "pill-value",
          overlapPx: { width: round1(pillHit.width), height: round1(pillHit.height) },
        });
      }
      const pinHit = chartOverlapSize(pinBox, val);
      if (pinHit.width >= minOverlapPx && pinHit.height >= minOverlapPx) {
        warnings.push({
          layer: item.name, index, code: "CHART_CALLOUT_OVERLAP", severity: "info",
          label: current.label, target: val.text, reason: "pin-value",
          overlapPx: { width: round1(pinHit.width), height: round1(pinHit.height) },
        });
      }
    }

    for (let j = 0; j < laidOut.length; j += 1) {
      const other = laidOut[j];
      const otherPin: ChartBox = {
        x: other.anchorX - pinRadiusPx,
        y: other.anchorY - pinRadiusPx,
        width: pinRadiusPx * 2,
        height: pinRadiusPx * 2,
      };
      // Detecta si la pastilla tapa su propio marcador o el marcador circular de otro callout.
      const pinHit = chartOverlapSize(pillBox, otherPin);
      if (pinHit.width >= minOverlapPx && pinHit.height >= minOverlapPx) {
        warnings.push({
          layer: item.name, index, code: "CHART_CALLOUT_OVERLAP", severity: "info",
          label: current.label, target: other.label, reason: "pill-pin",
          overlapPx: { width: round1(pinHit.width), height: round1(pinHit.height) },
        });
      }
      if (j <= i) continue;
      const otherBox: ChartBox = { x: other.pillX, y: other.pillY, width: other.pillWidth, height: other.pillHeight };
      const hit = chartOverlapSize(pillBox, otherBox);
      if (hit.width >= minOverlapPx && hit.height >= minOverlapPx) {
        warnings.push({
          layer: item.name, index, code: "CHART_CALLOUT_OVERLAP", severity: "info",
          label: current.label, target: other.label, reason: "pill-sibling",
          overlapPx: { width: round1(hit.width), height: round1(hit.height) },
        });
      }
    }
  }
  return warnings;
}
