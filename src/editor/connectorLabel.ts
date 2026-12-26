import { contrastInkOnHex } from "./chartExtras";
import { roundPolylinePoints } from "./connectorCorners";
import { connectorPathPoints, connectorSettings, isConnector, type ConnectorPoint, type ConnectorPoints } from "./connectors";
import type { LayerData } from "./model";

/**
 * Geometría pura para la etiqueta integrada opcional (`item.text`) de un conector (`style: "connector"`).
 *
 * Coloca el texto exactamente en el punto medio geométrico (por longitud de arco) de la trayectoria real
 * —sea recta, codo a 90°, codo a 45° o curva Bézier— dentro de una pastilla opaca con contraste automático,
 * compartida entre el lienzo Konva, `qroma_medir`, PNG, PDF y PowerPoint (`.pptx`).
 */

/** Tamaño inicial sugerido en píxeles cuando se escribe una etiqueta nueva en el inspector. */
export const defaultConnectorLabelFontSize = 14;

/** Límites permitidos (en píxeles del anuncio) para la tipografía de la etiqueta del conector. */
export const connectorLabelFontLimits = { min: 9, max: 48 } as const;

/** Datos geométricos y visuales listos para dibujar y reportar la pastilla de etiqueta de un conector. */
export type ConnectorLabelGeometry = {
  /** Texto normalizado en una sola línea. */
  text: string;
  /** Centro exacto de la pastilla en coordenadas del anuncio (punto medio real de la trayectoria). */
  center: ConnectorPoint;
  /** Caja envolvente de la pastilla en coordenadas del anuncio. */
  bounds: { x: number; y: number; width: number; height: number };
  /** Radio de redondeo de las esquinas de la pastilla en píxeles. */
  radius: number;
  /** Tamaño efectivo de la fuente en píxeles del anuncio. */
  fontSize: number;
  /** Relleno opaco de la pastilla (`design.trackColor` si se definió; si no, `item.color`). */
  pillFill: string;
  /** Tinta de texto de alto contraste elegida automáticamente frente a `pillFill`. */
  textColor: string;
  /** Color sutil de contorno cuando la pastilla usa `design.trackColor`. */
  borderColor: string | null;
};

/**
 * Calcula el punto medio real por longitud de arco sobre una polilínea de 2 o más vértices.
 * Así, en conectores con codo o curvas suaves la etiqueta siempre se posa sobre el trazo real.
 */
export function polylineArcMidpoint(path: readonly ConnectorPoint[]): ConnectorPoint {
  if (path.length === 0) return { x: 0, y: 0 };
  if (path.length === 1) return { x: path[0].x, y: path[0].y };
  let total = 0;
  const lengths: number[] = [];
  for (let i = 1; i < path.length; i += 1) {
    const segLen = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    lengths.push(segLen);
    total += segLen;
  }
  if (total <= 0) return { x: path[0].x, y: path[0].y };
  const half = total / 2;
  let walked = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const segLen = lengths[i];
    if (walked + segLen >= half && segLen > 0) {
      const t = (half - walked) / segLen;
      return {
        x: path[i].x + (path[i + 1].x - path[i].x) * t,
        y: path[i].y + (path[i + 1].y - path[i].y) * t,
      };
    }
    walked += segLen;
  }
  const last = path[path.length - 1];
  return { x: last.x, y: last.y };
}

/**
 * Calcula la geometría completa de la etiqueta de un conector a partir de sus extremos ya resueltos.
 * Devuelve `null` si la capa no es conector o si `item.text` está vacío.
 * Cuando se recibe `measuredTextWidth` (desde Konva), la pastilla abraza exactamente el ancho real de los glifos.
 */
export function connectorLabelGeometry(
  item: LayerData,
  points: ConnectorPoints,
  measuredTextWidth?: number,
): ConnectorLabelGeometry | null {
  if (!isConnector(item)) return null;
  const text = item.text.replace(/\s+/g, " ").trim();
  if (!text) return null;

  const rawPath = connectorPathPoints(item, points);
  const settings = connectorSettings(item);
  const path = (settings.route === "elbow" || settings.route === "chamfer" || settings.route === "bracket") && settings.cornerRadius > 0
    ? roundPolylinePoints(rawPath, settings.cornerRadius)
    : rawPath;
  const center = polylineArcMidpoint(path);
  const rawSize = item.fontSize > 0 ? item.fontSize : defaultConnectorLabelFontSize;
  const fontSize = Math.max(connectorLabelFontLimits.min, Math.min(connectorLabelFontLimits.max, Math.round(rawSize)));

  // Estima el ancho de manera determinista en cálculos sin lienzo y prioriza el ancho real si Konva lo midió.
  const estimatedWidth = text.length * fontSize * 0.6;
  const textWidth = measuredTextWidth !== undefined && measuredTextWidth > 0 ? measuredTextWidth : estimatedWidth;
  const padX = Math.max(8, Math.round(fontSize * 0.62));
  const padY = Math.max(4, Math.round(fontSize * 0.34));
  const width = Math.ceil(textWidth + padX * 2);
  const height = Math.ceil(fontSize * 1.2 + padY * 2);
  const radius = Math.min(height / 2, Math.max(6, Math.round(height * 0.45)));

  // Si hay `design.trackColor`, lo usa como tarjeta de etiqueta con borde del color del conector;
  // en caso contrario pinta la pastilla sólida con `item.color` para no introducir colores ajenos a la paleta.
  const customPill = item.design?.trackColor;
  const pillFill = customPill ?? item.color;
  const textColor = contrastInkOnHex(pillFill);
  const borderColor = customPill ? item.color : null;

  return {
    text,
    center,
    bounds: {
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
    },
    radius,
    fontSize,
    pillFill,
    textColor,
    borderColor,
  };
}
