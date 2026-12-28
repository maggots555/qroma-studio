import { z } from "zod";
import { chartAxisTextColor, contrastInkOnHex } from "./chartExtras";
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

/** Disposición de los hitos cuando `timeline` está en orientación horizontal. */
export const timelineLayouts = ["single", "alternate"] as const;
export type TimelineLayout = (typeof timelineLayouts)[number];

export const timelineLayoutLabels: Record<TimelineLayout, string> = {
  single: "Una fila (debajo del eje)",
  alternate: "Alternada (arriba y abajo)",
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

/**
 * Estima cuántos renglones ocupará un texto envuelto por palabras dentro de `maxWidth` píxeles.
 * Respeta saltos de línea explícitos (`\n`) para que `detailY` nunca se encime sobre títulos largos.
 */
function estimateWrappedLines(text: string, fontSize: number, maxWidth: number, bold: boolean): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charFactor = bold ? 0.58 : 0.52;
  const maxChars = Math.max(4, Math.floor(maxWidth / Math.max(1, fontSize * charFactor)));
  let total = 0;
  for (const paragraph of trimmed.split("\n")) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      total += 1;
      continue;
    }
    let lines = 1;
    let current = 0;
    for (const word of words) {
      const next = current === 0 ? word.length : current + 1 + word.length;
      if (next <= maxChars) {
        current = next;
      } else {
        lines += Math.max(1, Math.ceil(word.length / maxChars));
        current = word.length % maxChars || word.length;
      }
    }
    total += lines;
  }
  return Math.max(1, total);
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
  /** Coordenada vertical exacta donde inicia el detalle debajo de un título de 1 o varios renglones. */
  detailY: number;
  /** Altura total estimada del bloque de texto (fecha + título + detalle) para evitar encimamientos. */
  blockHeight: number;
  /** En `timelineLayout: "alternate"`, indica si el bloque se coloca arriba o abajo del eje horizontal. */
  side?: "above" | "below";
  /** Segmento guía corto opcional que une el círculo con su bloque de texto en modo alternado. */
  tickPoints?: [number, number, number, number];
  /** Color de contraste automático del número interior cuando `timelineNumbered` está activo. */
  numberColor?: string;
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
  const numbered = Boolean(item.design?.timelineNumbered);
  const n = items.length;

  if (orientation === "vertical") {
    const slotH = h / n;
    const dateFontSize = baseFontSize ?? Math.max(12, Math.min(20, Math.round(slotH * 0.2)));
    // Cuando el usuario o la receta fija `chartFontSize`, título y detalle escalan sin techo artificial de 24/19 px.
    const titleFontSize = baseFontSize !== undefined
      ? Math.max(12, Math.min(72, Math.round(dateFontSize * 1.12)))
      : Math.max(12, Math.min(24, Math.round(dateFontSize * 1.05)));
    const detailFontSize = baseFontSize !== undefined
      ? Math.max(11, Math.min(58, Math.round(dateFontSize * 0.88)))
      : Math.max(11, Math.min(19, Math.round(dateFontSize * 0.88)));
    const rawRadius = Math.max(7, Math.min(14, Math.round(Math.min(w, h / n) * 0.085)));
    // Con texto explícito grande (> 22 px), amplía suavemente el nodo para conservar proporción visual.
    const fontScaleBoost = baseFontSize !== undefined && dateFontSize > 22 ? Math.round((dateFontSize - 22) * 0.35) : 0;
    const nodeRadius = numbered
      ? Math.max(13, Math.min(24, Math.round(rawRadius * 1.45) + fontScaleBoost))
      : Math.min(18, rawRadius + fontScaleBoost);
    const strokeWidth = Math.max(2, Math.min(8, Math.round(nodeRadius * 0.3)));
    const numberFontSize = numbered ? Math.max(11, Math.round(nodeRadius * 0.95)) : 0;
    const nodeX = nodeRadius + 10;
    const padY = nodeRadius + 18;
    const spanY = Math.max(1, h - padY * 2);
    const textX = nodeX + nodeRadius + 20;
    const textWidth = Math.max(40, w - textX - 8);
    const nodes: TimelineNodeLayout[] = items.map((entry, index) => {
      const nodeY = n > 1 ? padY + (index / (n - 1)) * spanY : h / 2;
      const detail = entry.detail ?? "";
      const titleLines = estimateWrappedLines(entry.title, titleFontSize, textWidth, true);
      const detailLines = detail.trim() ? estimateWrappedLines(detail, detailFontSize, textWidth, false) : 0;
      const titleBlockH = titleLines * titleFontSize * 1.15 + Math.round(titleFontSize * 0.17);
      const detailBlockH = detailLines > 0 ? detailLines * detailFontSize * 1.18 + Math.round(detailFontSize * 0.12) : 0;
      const blockHeight = dateFontSize * 1.24 + titleBlockH + detailBlockH;
      const textY = Math.max(2, Math.min(h - blockHeight, nodeY - dateFontSize * 0.85));
      return {
        index,
        date: entry.date,
        title: entry.title,
        detail,
        color: entry.color ?? item.color,
        nodeX,
        nodeY,
        textX,
        textY,
        textWidth,
        textAlign: "left",
        dateFontSize,
        titleFontSize,
        detailFontSize,
        detailY: textY + dateFontSize * 1.24 + titleBlockH,
        blockHeight,
        ...(numbered && { numberColor: contrastInkOnHex(entry.color ?? item.color) }),
      };
    });
    return {
      orientation,
      layout: "single" as TimelineLayout,
      linePoints: [nodeX, nodes[0].nodeY, nodeX, nodes[nodes.length - 1].nodeY],
      lineColor,
      strokeWidth,
      nodeRadius,
      numbered,
      numberFontSize,
      textColor,
      nodes,
      slotSize: slotH,
    };
  }

  // Orientación horizontal: línea superior (single) o centrada con hitos alternados arriba/abajo (alternate).
  const layout: TimelineLayout = item.design?.timelineLayout === "alternate" ? "alternate" : "single";
  const rawRadius = Math.max(5, Math.min(14, Math.round(Math.min(w / n, h) * 0.08)));
  const nodeRadius = numbered ? Math.max(12, Math.min(22, Math.round(rawRadius * 1.5))) : rawRadius;
  const strokeWidth = Math.max(2, Math.min(8, Math.round(nodeRadius * 0.3)));
  const numberFontSize = numbered ? Math.max(10, Math.round(nodeRadius * 0.95)) : 0;
  const colW = w / n;
  const minFont = w < 180 ? 7 : 12;

  if (layout === "alternate" && w >= 180) {
    const lineY = Math.round(h / 2);
    const tickLen = Math.max(10, Math.min(24, Math.round(h * 0.075)));
    const halfBand = Math.max(24, lineY - nodeRadius - tickLen - 6);
    const dateFontSize = baseFontSize ?? Math.max(minFont, Math.min(19, Math.round(Math.min(colW * 0.14, halfBand * 0.3))));
    const titleFontSize = baseFontSize !== undefined
      ? Math.max(minFont - 1, Math.min(64, Math.round(dateFontSize * 0.98)))
      : Math.max(minFont - 1, Math.min(21, Math.round(dateFontSize * 0.98)));
    const detailFontSize = baseFontSize !== undefined
      ? Math.max(minFont - 1, Math.min(54, Math.round(dateFontSize * 0.85)))
      : Math.max(minFont - 1, Math.min(17, Math.round(dateFontSize * 0.85)));
    // Calcula el ancho útil y el margen lateral juntos para que cada bloque quede
    // centrado exactamente sobre su punto y guía vertical sin salirse del recuadro
    // ni chocar con el hito vecino del mismo lado.
    const marginX = 8;
    const sameSideGap = Math.min(16, Math.max(6, colW * 0.12));
    const maxNoOverlapWidth = n >= 3
      ? (2 * (w - marginX * 2) - sameSideGap * (n - 1)) / (n + 1)
      : w - marginX * 2;
    const targetTextWidth = n >= 3 ? colW * 1.45 : Math.min(colW * 0.9, (w - marginX * 2) * 0.45);
    const textWidth = Math.max(60, Math.min(w - marginX * 2, targetTextWidth, maxNoOverlapWidth));
    // Al reservar la mitad de textWidth en cada extremo, los nodos externos no se
    // desplazan respecto a su propia línea guía.
    const padX = n > 1
      ? Math.max(nodeRadius + 20, Math.min(w * 0.35, textWidth / 2 + marginX))
      : w / 2;
    const spanX = Math.max(1, w - padX * 2);
    const nodes: TimelineNodeLayout[] = items.map((entry, index) => {
      const nodeX = n > 1 ? padX + (index / (n - 1)) * spanX : w / 2;
      const side: "above" | "below" = index % 2 === 0 ? "above" : "below";
      const detail = entry.detail ?? "";
      const titleLines = estimateWrappedLines(entry.title, titleFontSize, textWidth, true);
      const detailLines = detail.trim() ? estimateWrappedLines(detail, detailFontSize, textWidth, false) : 0;
      const titleBlockH = titleLines * titleFontSize * 1.15 + Math.round(titleFontSize * 0.17);
      const detailBlockH = detailLines > 0 ? detailLines * detailFontSize * 1.18 + Math.round(detailFontSize * 0.12) : 0;
      const blockHeight = dateFontSize * 1.24 + titleBlockH + detailBlockH;
      const rawTextX = nodeX - textWidth / 2;
      const textX = Math.max(4, Math.min(w - textWidth - 4, rawTextX));
      const textY = side === "above"
        ? Math.max(2, lineY - nodeRadius - tickLen - 4 - blockHeight)
        : Math.min(h - blockHeight - 2, lineY + nodeRadius + tickLen + 4);
      const tickPoints: [number, number, number, number] = side === "above"
        ? [nodeX, lineY - nodeRadius, nodeX, lineY - nodeRadius - tickLen]
        : [nodeX, lineY + nodeRadius, nodeX, lineY + nodeRadius + tickLen];
      return {
        index,
        date: entry.date,
        title: entry.title,
        detail,
        color: entry.color ?? item.color,
        nodeX,
        nodeY: lineY,
        textX,
        textY,
        textWidth,
        textAlign: "center",
        dateFontSize,
        titleFontSize,
        detailFontSize,
        detailY: textY + dateFontSize * 1.24 + titleBlockH,
        blockHeight,
        side,
        tickPoints,
        ...(numbered && { numberColor: contrastInkOnHex(entry.color ?? item.color) }),
      };
    });
    return {
      orientation,
      layout,
      linePoints: [nodes[0].nodeX, lineY, nodes[nodes.length - 1].nodeX, lineY],
      lineColor,
      strokeWidth,
      nodeRadius,
      numbered,
      numberFontSize,
      textColor,
      nodes,
      slotSize: textWidth,
    };
  }

  const lineY = Math.max(nodeRadius + 4, Math.min(h * 0.28, nodeRadius + 20));
  // Permite fuente más pequeña en miniaturas del catálogo (< 180 px) para no truncar nombres.
  const dateFontSize = baseFontSize ?? Math.max(minFont, Math.min(20, Math.round(Math.min(colW * 0.14, h * 0.16))));
  const titleFontSize = baseFontSize !== undefined
    ? Math.max(minFont - 1, Math.min(64, Math.round(dateFontSize * 0.98)))
    : Math.max(minFont - 1, Math.min(22, Math.round(dateFontSize * 0.98)));
  const detailFontSize = baseFontSize !== undefined
    ? Math.max(Math.max(6, minFont - 1), Math.min(54, Math.round(dateFontSize * 0.86)))
    : Math.max(Math.max(6, minFont - 1), Math.min(18, Math.round(dateFontSize * 0.86)));
  const gapPx = Math.max(4, Math.min(18, colW * 0.06));
  const textY = lineY + nodeRadius + (w < 180 ? 6 : 14);
  const nodes: TimelineNodeLayout[] = items.map((entry, index) => {
    const nodeX = colW * index + colW / 2;
    const textWidth = Math.max(28, colW - gapPx);
    const detail = w < 180 ? "" : (entry.detail ?? "");
    const titleLines = estimateWrappedLines(entry.title, titleFontSize, textWidth, true);
    const detailLines = detail.trim() ? estimateWrappedLines(detail, detailFontSize, textWidth, false) : 0;
    const titleBlockH = titleLines * titleFontSize * 1.15 + Math.round(titleFontSize * 0.17);
    const detailBlockH = detailLines > 0 ? detailLines * detailFontSize * 1.18 + Math.round(detailFontSize * 0.12) : 0;
    const blockHeight = dateFontSize * 1.24 + titleBlockH + detailBlockH;
    return {
      index,
      date: entry.date,
      title: entry.title,
      detail,
      color: entry.color ?? item.color,
      nodeX,
      nodeY: lineY,
      textX: colW * index + gapPx / 2,
      textY,
      textWidth,
      textAlign: "center",
      dateFontSize,
      titleFontSize,
      detailFontSize,
      detailY: textY + dateFontSize * 1.24 + titleBlockH,
      blockHeight,
      ...(numbered && { numberColor: contrastInkOnHex(entry.color ?? item.color) }),
    };
  });
  return {
    orientation,
    layout: "single" as TimelineLayout,
    linePoints: [nodes[0].nodeX, lineY, nodes[nodes.length - 1].nodeX, lineY],
    lineColor,
    strokeWidth,
    nodeRadius,
    numbered,
    numberFontSize,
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
    // En vertical, además del mínimo base de 64 px, verifica que cada hito tenga altura suficiente para sus renglones reales.
    const requiredVerticalPx = geo.orientation === "vertical"
      ? Math.ceil(Math.max(64, ...geo.nodes.map((node) => node.blockHeight)))
      : 110;
    if (geo.slotSize < requiredVerticalPx) {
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
          : `Cada hito tiene ${Math.round(geo.slotSize)} px de alto (requiere ~${requiredVerticalPx} px); aumenta la altura, baja chartFontSize o reduce la cantidad de hitos.`,
      });
    }
  });
  return warnings;
}

/** Valida dentro de `documentSchema` que los campos `timeline*` solo se guarden en `style: "timeline"`. */
export function validateTimelineDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  const design = item.design;
  if (!design) return;
  const field = design.timelineItems !== undefined
    ? "timelineItems"
    : design.timelineOrientation !== undefined
      ? "timelineOrientation"
      : design.timelineLayout !== undefined
        ? "timelineLayout"
        : design.timelineNumbered !== undefined
          ? "timelineNumbered"
          : null;
  if (!field) return;
  if (item.kind !== "graphic" || item.assetId || !isTimelineStyle(item.style)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: "Usa timelineItems, timelineOrientation, timelineLayout y timelineNumbered únicamente en gráficos con style timeline sin imagen",
    });
  }
}
