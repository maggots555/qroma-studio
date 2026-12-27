import { z } from "zod";
import { contrastInkOnHex } from "./chartExtras";
import { chartLimits } from "./chartLimits";

/**
 * Esquema, límites, parser y cálculo puro para anotaciones nativas (`design.chartCallouts`)
 * ancladas a puntos de datos exactos en `sparkline`, `multiLine` y `barChart`.
 *
 * Evita colocar flechas y pastillas flotantes a mano: cada callout sigue automáticamente la
 * coordenada del dato real cuando cambian los valores o el tamaño de la gráfica.
 */

export const chartCalloutLimits = {
  minItems: 1,
  maxItems: 6,
  labelMaxLength: 28,
} as const;

export const chartCalloutSides = ["auto", "top", "bottom", "left", "right"] as const;
export type ChartCalloutSide = (typeof chartCalloutSides)[number];

/** Esquema estricto de cada anotación dentro de `design.chartCallouts`. */
export const chartCalloutSchema = z.strictObject({
  index: z.number().int().min(0).max(chartLimits.maxItems - 1),
  label: z.string().trim().min(1, "Cada anotación requiere texto.").max(chartCalloutLimits.labelMaxLength),
  seriesIndex: z.number().int().min(0).max(5).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  side: z.enum(chartCalloutSides).optional(),
});

export type ChartCalloutItem = z.infer<typeof chartCalloutSchema>;

/** Esquema estricto del arreglo `design.chartCallouts`. */
export const chartCalloutsSchema = z.array(chartCalloutSchema)
  .min(chartCalloutLimits.minItems)
  .max(chartCalloutLimits.maxItems);

/** Punto ancla en píxeles locales de la gráfica resuelto para una anotación. */
export type ChartCalloutAnchor = {
  callout: ChartCalloutItem;
  x: number;
  y: number;
  defaultColor: string;
};

/** Geometría lista para dibujar un callout (pin, línea líder y pastilla con contraste automático). */
export type PositionedChartCallout = {
  index: number;
  label: string;
  anchorX: number;
  anchorY: number;
  pillX: number;
  pillY: number;
  pillWidth: number;
  pillHeight: number;
  leaderPoints: [number, number, number, number];
  bgColor: string;
  textColor: string;
  fontSize: number;
};

/** Convierte `design.chartCallouts` en líneas editables `"2: Primer hijo"` (o `"1.2: Caída"` en multiLine). */
export function formatChartCalloutsInput(callouts: readonly ChartCalloutItem[] | undefined): string {
  if (!callouts?.length) return "";
  return callouts.map((c) => {
    const key = c.seriesIndex !== undefined ? `${c.seriesIndex}.${c.index}` : String(c.index);
    return `${key}: ${c.label}`;
  }).join("\n");
}

/**
 * Parsea líneas `"índice: etiqueta"` (o `"serie.índice: etiqueta"` en `multiLine`) para el inspector.
 * Devuelve `{ callouts }` (`[]` si se borró todo) o `{ error }` en español.
 */
export function parseChartCalloutsInput(
  raw: string,
  maxIndex: number,
  allowSeries = false,
): { callouts: ChartCalloutItem[] } | { error: string } {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { callouts: [] };
  if (lines.length > chartCalloutLimits.maxItems) {
    return { error: `Usa como máximo ${chartCalloutLimits.maxItems} anotaciones.` };
  }
  const callouts: ChartCalloutItem[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(":");
    if (colon <= 0) {
      return { error: `Línea ${i + 1}: usa el formato «${allowSeries ? "serie.índice" : "índice"}: texto».` };
    }
    const keyPart = lines[i].slice(0, colon).trim();
    const label = lines[i].slice(colon + 1).trim();
    if (!label || label.length > chartCalloutLimits.labelMaxLength) {
      return { error: `Línea ${i + 1}: el texto debe medir de 1 a ${chartCalloutLimits.labelMaxLength} caracteres.` };
    }
    let seriesIndex: number | undefined;
    let index: number;
    if (allowSeries && keyPart.includes(".")) {
      const [sStr, iStr] = keyPart.split(".");
      const s = Number(sStr);
      index = Number(iStr);
      if (!Number.isInteger(s) || s < 0 || s > 5) {
        return { error: `Línea ${i + 1}: serie inválida (${sStr}).` };
      }
      seriesIndex = s;
    } else {
      index = Number(keyPart);
    }
    if (!Number.isInteger(index) || index < 0 || index > maxIndex) {
      return { error: `Línea ${i + 1}: índice debe estar entre 0 y ${maxIndex}.` };
    }
    callouts.push({ index, label, ...(seriesIndex !== undefined ? { seriesIndex } : {}) });
  }
  return { callouts };
}

/** Caja rectangular en píxeles locales que una pastilla de callout procura evitar (p. ej. cifras de `chartShowValues`). */
export type ChartCalloutAvoidBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Opciones adicionales para evitar solapes con cifras o bordes en `layoutChartCallouts`. */
export type LayoutChartCalloutsOptions = {
  avoidBoxes?: readonly ChartCalloutAvoidBox[];
};

/** Calcula el área de intersección en px² entre dos rectángulos; devuelve `0` si no se tocan. */
function rectOverlapArea(
  ax: number, ay: number, aw: number, ah: number,
  bx: number, by: number, bw: number, bh: number,
): number {
  const ox = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const oy = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  return ox * oy;
}

/** Calcula la posición y el punto de anclaje de la línea líder para un lado candidato dentro de `width × height`. */
function placePillForSide(
  side: Exclude<ChartCalloutSide, "auto">,
  x: number,
  y: number,
  pillW: number,
  pillH: number,
  gap: number,
  width: number,
  height: number,
) {
  let rawX = x - pillW / 2;
  let rawY = y - gap - pillH;
  if (side === "bottom") {
    rawY = y + gap;
  } else if (side === "left") {
    rawX = x - gap - pillW;
    rawY = y - pillH / 2;
  } else if (side === "right") {
    rawX = x + gap;
    rawY = y - pillH / 2;
  }
  const pillX = Math.max(4, Math.min(width - pillW - 4, rawX));
  const pillY = Math.max(2, Math.min(height - pillH - 2, rawY));
  const clampShift = Math.abs(pillX - rawX) + Math.abs(pillY - rawY);

  let endX = x;
  let endY = pillY + pillH;
  if (side === "top") {
    endX = Math.max(pillX + 10, Math.min(pillX + pillW - 10, x));
    endY = pillY + pillH;
  } else if (side === "bottom") {
    endX = Math.max(pillX + 10, Math.min(pillX + pillW - 10, x));
    endY = pillY;
  } else if (side === "left") {
    // Recalcula el extremo tras limitar la pastilla para que la línea líder nunca quede despegada.
    endX = pillX + pillW;
    endY = Math.max(pillY + 6, Math.min(pillY + pillH - 6, y));
  } else {
    endX = pillX;
    endY = Math.max(pillY + 6, Math.min(pillY + pillH - 6, y));
  }
  return { pillX, pillY, endX, endY, clampShift };
}

/**
 * Calcula la ubicación final de cada pastilla y su línea líder dentro de `width × height`.
 * Evalúa los lados candidatos evitando tapar el propio punto ancla, las cajas de cifras (`avoidBoxes`)
 * y otras pastillas ya colocadas.
 */
export function layoutChartCallouts(
  anchors: readonly ChartCalloutAnchor[],
  width: number,
  height: number,
  fontSize: number,
  measureWidth: (text: string, size: number, bold?: boolean) => number,
  options: LayoutChartCalloutsOptions = {},
): PositionedChartCallout[] {
  const safeFont = Math.max(10, Math.min(18, Math.round(fontSize)));
  const pillH = Math.round(safeFont * 1.45 + 6);
  const gap = Math.max(16, Math.round(safeFont * 1.35));
  const avoidBoxes = options.avoidBoxes ?? [];
  const pinBoxes: ChartCalloutAvoidBox[] = anchors.map((a) => ({ x: a.x - 9, y: a.y - 9, width: 18, height: 18 }));
  const placed: ChartCalloutAvoidBox[] = [];

  return anchors.map((entry, idx) => {
    const { callout, x, y, defaultColor } = entry;
    const bgColor = callout.color ?? defaultColor;
    const textColor = contrastInkOnHex(bgColor);
    const pillW = Math.min(Math.max(48, width - 8), Math.ceil(measureWidth(callout.label, safeFont, true) + 18));
    const requested = callout.side ?? "auto";
    const candidates: Exclude<ChartCalloutSide, "auto">[] = requested === "auto"
      ? ["top", "bottom", "right", "left"]
      : [requested, ...(["top", "bottom", "right", "left"] as const).filter((s) => s !== requested)];

    let best: { pillX: number; pillY: number; endX: number; endY: number; score: number } | null = null;
    for (let sIdx = 0; sIdx < candidates.length; sIdx += 1) {
      const candidate = placePillForSide(candidates[sIdx], x, y, pillW, pillH, gap, width, height);
      // Evita tapar tanto el pin propio como los marcadores circulares de otros callouts.
      const pinOverlap = pinBoxes.reduce(
        (sum, box, pIdx) => sum + rectOverlapArea(candidate.pillX, candidate.pillY, pillW, pillH, box.x, box.y, box.width, box.height) * (pIdx === idx ? 2 : 1),
        0,
      );
      const avoidOverlap = avoidBoxes.reduce(
        (sum, box) => sum + rectOverlapArea(candidate.pillX, candidate.pillY, pillW, pillH, box.x, box.y, box.width, box.height),
        0,
      );
      const siblingOverlap = placed.reduce(
        (sum, box) => sum + rectOverlapArea(candidate.pillX, candidate.pillY, pillW, pillH, box.x, box.y, box.width, box.height),
        0,
      );
      // Prioriza cero colisiones con marcadores, cifras visibles y otras pastillas; desempata por lado preferido.
      const score = pinOverlap * 50 + avoidOverlap * 10 + siblingOverlap * 5 + candidate.clampShift * 0.1 + sIdx * 1;
      if (!best || score < best.score) {
        best = { pillX: candidate.pillX, pillY: candidate.pillY, endX: candidate.endX, endY: candidate.endY, score };
      }
    }

    const chosen = best!;
    placed.push({ x: chosen.pillX, y: chosen.pillY, width: pillW, height: pillH });

    return {
      index: idx,
      label: callout.label,
      anchorX: x,
      anchorY: y,
      pillX: chosen.pillX,
      pillY: chosen.pillY,
      pillWidth: pillW,
      pillHeight: pillH,
      leaderPoints: [x, y, chosen.endX, chosen.endY],
      bgColor,
      textColor,
      fontSize: safeFont,
    };
  });
}
