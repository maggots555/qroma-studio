import { z } from "zod";
import { chartAxisTextColor } from "./chartExtras";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Geometría, esquema y validación pura para la forma paramétrica `timeline` (línea de tiempo
 * horizontal o vertical del grupo `Infografía`).
 *
 * Agrupa de 2 a 6 hitos (`date`, `title`, `detail` opcional y `color` opcional) en una sola capa
 * editable desde el inspector, recetas JSON, `aiAgent.ts` y MCP, manteniendo nodos y textos alineados.
 */

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export const timelineOrientations = ["horizontal", "vertical"] as const;
export type TimelineOrientation = (typeof timelineOrientations)[number];

export const timelineOrientationLabels: Record<TimelineOrientation, string> = {
  horizontal: "Horizontal",
  vertical: "Vertical",
};

export const timelineLimits = {
  minItems: 2,
  maxItems: 6,
  dateMaxLength: 24,
  titleMaxLength: 48,
  detailMaxLength: 96,
} as const;

/** Esquema estricto de cada hito de `design.timelineItems`. */
export const timelineItemSchema = z.strictObject({
  date: z.string().trim().min(1).max(timelineLimits.dateMaxLength),
  title: z.string().trim().min(1).max(timelineLimits.titleMaxLength),
  detail: z.string().trim().max(timelineLimits.detailMaxLength).optional(),
  color: hex.optional(),
});
export type TimelineItem = z.infer<typeof timelineItemSchema>;

/** Hitos de muestra usados al crear una nueva línea de tiempo desde la galería. */
export const defaultTimelineItems: readonly TimelineItem[] = [
  { date: "2024", title: "Idea inicial", detail: "Primer prototipo", color: "#1b8a7e" },
  { date: "2025", title: "Validación", detail: "Pruebas con usuarios", color: "#f4b92e" },
  { date: "2026", title: "Lanzamiento", detail: "Versión pública", color: "#e8453c" },
];

export function isTimelineStyle(style: string): style is "timeline" {
  return style === "timeline";
}

export function effectiveTimelineItems(item: Pick<LayerData, "design">): readonly TimelineItem[] {
  const raw = item.design?.timelineItems;
  return raw && raw.length >= timelineLimits.minItems ? raw : defaultTimelineItems;
}

export type TimelineNodeLayout = {
  index: number;
  date: string;
  title: string;
  detail: string;
  color: string;
  nodeX: number;
  nodeY: number;
  textX: number;
  textY: number;
  textWidth: number;
  textAlign: "left" | "center";
  dateFontSize: number;
  titleFontSize: number;
  detailFontSize: number;
};

/**
 * Calcula las posiciones exactas de la línea guía, nodos circulares y cajas de texto para `timeline`
 * en orientación horizontal o vertical dentro de `width × height`.
 */
export function timelineGeometry(item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design">) {
  const w = Math.max(40, item.width);
  const h = Math.max(40, item.height);
  const items = effectiveTimelineItems(item);
  const orientation: TimelineOrientation = item.design?.timelineOrientation ?? "horizontal";
  const lineColor = item.design?.trackColor ?? item.color;
  const textColor = chartAxisTextColor(item);
  const baseFontSize = item.design?.chartFontSize;
  const n = items.length;

  if (orientation === "vertical") {
    const nodeRadius = Math.max(7, Math.min(14, Math.round(Math.min(w, h / n) * 0.085)));
    const strokeWidth = Math.max(2, Math.min(8, Math.round(nodeRadius * 0.35)));
    const nodeX = nodeRadius + 10;
    const padY = nodeRadius + 18;
    const spanY = Math.max(1, h - padY * 2);
    const slotH = h / n;
    const dateFontSize = baseFontSize ?? Math.max(12, Math.min(20, Math.round(slotH * 0.2)));
    const titleFontSize = Math.max(12, Math.min(24, Math.round(dateFontSize * 1.05)));
    const detailFontSize = Math.max(11, Math.min(19, Math.round(dateFontSize * 0.88)));
    const textX = nodeX + nodeRadius + 20;
    const textWidth = Math.max(40, w - textX - 8);
    const nodes: TimelineNodeLayout[] = items.map((entry, index) => {
      const nodeY = n > 1 ? padY + (index / (n - 1)) * spanY : h / 2;
      const hasDetail = Boolean(entry.detail?.trim());
      const blockH = dateFontSize * 1.24 + titleFontSize * 1.25 + (hasDetail ? detailFontSize * 1.35 : 0);
      return {
        index,
        date: entry.date,
        title: entry.title,
        detail: entry.detail ?? "",
        color: entry.color ?? item.color,
        nodeX,
        nodeY,
        textX,
        textY: Math.max(2, Math.min(h - blockH, nodeY - dateFontSize * 0.85)),
        textWidth,
        textAlign: "left",
        dateFontSize,
        titleFontSize,
        detailFontSize,
      };
    });
    return {
      orientation,
      linePoints: [nodeX, nodes[0].nodeY, nodeX, nodes[nodes.length - 1].nodeY],
      lineColor,
      strokeWidth,
      nodeRadius,
      textColor,
      nodes,
      slotSize: slotH,
    };
  }

  // Orientación horizontal: línea superior con nodos espaciados y bloques de texto debajo de cada hito.
  const nodeRadius = Math.max(5, Math.min(14, Math.round(Math.min(w / n, h) * 0.08)));
  const strokeWidth = Math.max(2, Math.min(8, Math.round(nodeRadius * 0.35)));
  const colW = w / n;
  const lineY = Math.max(nodeRadius + 4, Math.min(h * 0.28, nodeRadius + 20));
  // Permite fuente más pequeña en miniaturas del catálogo (< 180 px) para no truncar nombres.
  const minFont = w < 180 ? 7 : 12;
  const dateFontSize = baseFontSize ?? Math.max(minFont, Math.min(20, Math.round(Math.min(colW * 0.14, h * 0.16))));
  const titleFontSize = Math.max(minFont - 1, Math.min(22, Math.round(dateFontSize * 0.98)));
  const detailFontSize = Math.max(Math.max(6, minFont - 1), Math.min(18, Math.round(dateFontSize * 0.86)));
  const gapPx = Math.max(4, Math.min(18, colW * 0.06));
  const textY = lineY + nodeRadius + (w < 180 ? 6 : 14);
  const nodes: TimelineNodeLayout[] = items.map((entry, index) => {
    const nodeX = colW * index + colW / 2;
    return {
      index,
      date: entry.date,
      title: entry.title,
      detail: w < 180 ? "" : (entry.detail ?? ""),
      color: entry.color ?? item.color,
      nodeX,
      nodeY: lineY,
      textX: colW * index + gapPx / 2,
      textY,
      textWidth: Math.max(28, colW - gapPx),
      textAlign: "center",
      dateFontSize,
      titleFontSize,
      detailFontSize,
    };
  });
  return {
    orientation,
    linePoints: [nodes[0].nodeX, lineY, nodes[nodes.length - 1].nodeX, lineY],
    lineColor,
    strokeWidth,
    nodeRadius,
    textColor,
    nodes,
    slotSize: colW,
  };
}

/** Aviso informativo cuando una línea de tiempo tiene columnas o filas demasiado estrechas para leer sus hitos. */
export type TimelineTightWarning = {
  layer: string;
  index: number;
  code: "TIMELINE_TIGHT";
  severity: "info";
  orientation: TimelineOrientation;
  itemCount: number;
  slotPx: number;
  hint: string;
};

/** Revisa todas las capas `timeline` visibles y avisa si algún hito queda en un espacio demasiado apretado. */
export function timelineWarnings(doc: TemplateDocument): TimelineTightWarning[] {
  const warnings: TimelineTightWarning[] = [];
  doc.layers.forEach((item, index) => {
    if (!item.visible || item.kind !== "graphic" || !isTimelineStyle(item.style)) return;
    const geo = timelineGeometry(item);
    const minSlot = geo.orientation === "horizontal" ? 110 : 64;
    if (geo.slotSize < minSlot) {
      warnings.push({
        layer: item.name,
        index,
        code: "TIMELINE_TIGHT",
        severity: "info",
        orientation: geo.orientation,
        itemCount: geo.nodes.length,
        slotPx: Math.round(geo.slotSize),
        hint: geo.orientation === "horizontal"
          ? `Cada hito tiene ${Math.round(geo.slotSize)} px de ancho; ensancha la caja o usa orientación vertical.`
          : `Cada hito tiene ${Math.round(geo.slotSize)} px de alto; aumenta la altura o reduce la cantidad de hitos.`,
      });
    }
  });
  return warnings;
}

/** Valida dentro de `documentSchema` que `timelineItems` / `timelineOrientation` solo se guarden en `style: "timeline"`. */
export function validateTimelineDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  const design = item.design;
  if (!design) return;
  const field = design.timelineItems !== undefined
    ? "timelineItems"
    : design.timelineOrientation !== undefined
      ? "timelineOrientation"
      : null;
  if (!field) return;
  if (item.kind !== "graphic" || item.assetId || !isTimelineStyle(item.style)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: "Usa timelineItems y timelineOrientation únicamente en gráficos con style timeline sin imagen",
    });
  }
}
