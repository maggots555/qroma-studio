import type { z } from "zod";
import { connectorDashArray, connectorDashes, type ConnectorDash } from "./connectors";
import type { LayerData } from "./model";

/** Clave de estilo de la regla o línea divisoria editorial paramétrica. */
export const ruleLineStyle = "ruleLine" as const;

/** Patrones de trazo válidos para una línea divisoria (`solid`, `dashed` o `dotted`). */
export const ruleLineDashes = connectorDashes;
export type RuleLineDash = ConnectorDash;

/** Etiquetas en español para el selector de trazo de la línea divisoria en el inspector. */
export const ruleLineDashLabels: Record<RuleLineDash, string> = {
  solid: "Continua",
  dashed: "Guiones",
  dotted: "Punteada",
};

/** Geometría calculada en píxeles reales de la caja para dibujar una línea divisoria en Konva. */
export type RuleLineGeometry = {
  /** Extremos `[x1, y1, x2, y2]` en coordenadas locales de la capa, en píxeles del anuncio. */
  points: [number, number, number, number];
  /** Grosor real del trazo en píxeles del anuncio, siempre acotado al lado corto de la caja. */
  strokeWidth: number;
  /** Patrón `dash` de Konva en píxeles, o `undefined` cuando el trazo es continuo. */
  dash: number[] | undefined;
  /** Remate de los extremos: recto en línea continua y redondo en guiones o puntos. */
  lineCap: "butt" | "round";
  /** Eje principal elegido automáticamente según qué lado de la caja es mayor. */
  orientation: "horizontal" | "vertical";
};

/** Indica si el estilo corresponde a la línea divisoria editorial paramétrica. */
export function isRuleLineStyle(style: string): style is typeof ruleLineStyle {
  return style === ruleLineStyle;
}

/** Indica si la capa admite `design.lineDash` (solo gráficos `ruleLine` sin imagen). */
export function acceptsLineDash(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return item.kind === "graphic" && !item.assetId && isRuleLineStyle(item.style);
}

/**
 * Calcula el grosor efectivo de una línea divisoria en píxeles del anuncio.
 * `strokePercent` va de 1 a 300 (100 equivale al 25 % del lado corto con un mínimo base de 2 px)
 * y siempre queda acotado a `[min(1, ladoCorto), ladoCorto]` para no salirse de su caja.
 */
export function ruleLineThickness(width: number, height: number, strokePercent = 100): number {
  const short = Math.max(1, Math.min(width, height));
  const base = Math.min(short, Math.max(2, short * 0.25));
  const minThickness = Math.min(1, short);
  return Math.max(minThickness, Math.min(short, base * (strokePercent / 100)));
}

/**
 * Calcula los puntos, grosor y patrón de trazo de una línea divisoria en píxeles reales de su caja.
 * Se orienta en horizontal cuando `width >= height` y en vertical cuando `height > width`,
 * siempre centrada sobre el eje corto para facilitar su selección y alineación en el lienzo.
 */
export function ruleLineGeometry(
  item: Pick<LayerData, "width" | "height" | "design">,
): RuleLineGeometry {
  const width = Math.max(1, item.width);
  const height = Math.max(1, item.height);
  const strokeWidth = ruleLineThickness(width, height, item.design?.stroke ?? 100);
  const dashKind: RuleLineDash = item.design?.lineDash ?? "solid";
  const dash = connectorDashArray(dashKind, strokeWidth, 0);
  const lineCap: "butt" | "round" = dash ? "round" : "butt";
  // Con remate redondo, cada extremo sobresale medio grosor; lo descontamos para mantener la línea dentro de la caja.
  const inset = lineCap === "round" ? Math.min(strokeWidth / 2, Math.max(width, height) / 2) : 0;
  if (width >= height) {
    const y = height / 2;
    return {
      points: [inset, y, Math.max(inset, width - inset), y],
      strokeWidth,
      dash,
      lineCap,
      orientation: "horizontal",
    };
  }
  const x = width / 2;
  return {
    points: [x, inset, x, Math.max(inset, height - inset)],
    strokeWidth,
    dash,
    lineCap,
    orientation: "vertical",
  };
}

/**
 * Valida en `documentSchema` que el patrón de trazo `design.lineDash` solo se guarde en una
 * capa gráfica de línea divisoria (`style: "ruleLine"`) sin imagen.
 */
export function validateRuleLine(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "design">,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.lineDash !== undefined && !acceptsLineDash(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "lineDash"],
      message: "Usa el estilo de trazo lineDash en una línea divisoria (ruleLine)",
    });
  }
}
