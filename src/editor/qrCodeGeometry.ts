import { shapeBorderGeometry } from "./badgeBorder";
import type { LayerData } from "./model";
import { encodeQrMatrix, type QrMatrix } from "./qrEncoder";

/** Enlace inicial usado cuando una capa `qrCode` aún no tiene texto propio. */
export const defaultQrText = "https://qroma.studio";

/** Fondo claro por defecto de la tarjeta QR para garantizar escaneo sobre cualquier fondo. */
export const defaultQrBackground = "#ffffff";

/** Redondeo inicial de las esquinas de la tarjeta QR en porcentaje del lado más corto (0 a 30 %). */
export const defaultQrCornerCut = 8;

/** Margen mínimo de zona de silencio (*quiet zone*) en módulos alrededor de la matriz QR. */
export const qrQuietModules = 3;

/** Tamaño mínimo recomendado en píxeles por módulo para escaneo confiable en móviles. */
export const qrMinModulePx = 2;

/** Contraste mínimo WCAG recomendado entre los módulos del QR y su fondo para evitar fallos de cámara. */
export const qrMinContrastRatio = 4.5;

/** Límites del control de redondeo para la tarjeta del código QR (acotado al 30 % para no invadir la zona de silencio). */
export const qrCornerLimits = { min: 0, max: 30 } as const;

/** Comprueba si el estilo corresponde a la forma vectorial de código QR nativo. */
export function isQrCodeStyle(style: string): style is "qrCode" {
  return style === "qrCode";
}

/** Geometría completa en píxeles del anuncio para dibujar y auditar un código QR vectorial. */
export type QrCodeGeometry = {
  /** Texto efectivamente codificado (usa `defaultQrText` si `item.text` está vacío). */
  payload: string;
  /** Matriz ISO/IEC 18004 generada. */
  matrix: QrMatrix;
  /** Color hexadecimal de los módulos oscuros (`item.color`). */
  foreground: string;
  /** Color hexadecimal de la tarjeta de fondo (`design.trackColor` o blanco). */
  background: string;
  /** Posición y tamaño de la tarjeta exterior ya compensando el borde opcional. */
  cardX: number;
  cardY: number;
  cardWidth: number;
  cardHeight: number;
  /** Radio de esquina de la tarjeta exterior en píxeles (acotado para no invadir los patrones de búsqueda). */
  cardRadius: number;
  /** Esquina superior izquierda del área de módulos (después de la zona de silencio) en píxeles de la capa. */
  originX: number;
  originY: number;
  /** Tamaño real de cada módulo en píxeles del anuncio. */
  modulePx: number;
  /** Grosor, color y patrón del borde exterior opcional de la tarjeta QR. */
  strokeWidth: number;
  stroke: string | undefined;
  dash?: number[];
};

/**
 * Calcula la matriz ISO/IEC 18004 y las coordenadas exactas en píxeles para pintar una capa `qrCode`.
 *
 * La tarjeta exterior ocupa la caja de la capa (con redondeo opcional `design.frameCut` y borde opcional),
 * mientras la matriz QR siempre se centra en un cuadrado perfecto con una zona de silencio mínima de
 * `qrQuietModules` módulos por lado para asegurar escaneo inmediato sin deformar los módulos.
 */
export function qrCodeGeometry(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "color" | "ink" | "text" | "design">,
): QrCodeGeometry {
  const payload = item.text.trim() || defaultQrText;
  const matrix = encodeQrMatrix(payload);
  const foreground = item.color;
  const background = item.design?.trackColor ?? defaultQrBackground;
  const border = shapeBorderGeometry(item);
  const inset = border.inset;
  const cardWidth = Math.max(1, item.width - inset * 2);
  const cardHeight = Math.max(1, item.height - inset * 2);
  const innerInset = border.strokeWidth;
  const availableW = Math.max(1, item.width - innerInset * 2);
  const availableH = Math.max(1, item.height - innerInset * 2);
  const squareSide = Math.min(availableW, availableH);

  // Total de módulos por lado incluyendo la zona de silencio simétrica en ambos extremos.
  const totalModules = matrix.size + qrQuietModules * 2;
  const modulePx = squareSide / totalModules;
  const matrixSidePx = matrix.size * modulePx;
  const originX = (item.width - matrixSidePx) / 2;
  const originY = (item.height - matrixSidePx) / 2;

  // Acota el redondeo de la tarjeta para que nunca se acerque a las esquinas de los patrones de búsqueda.
  const rawCut = item.design?.frameCut ?? defaultQrCornerCut;
  const clampedCut = Math.max(qrCornerLimits.min, Math.min(qrCornerLimits.max, rawCut));
  const maxSafeRadius = Math.min(cardWidth, cardHeight) * 0.24;
  const cardRadius = Math.min(maxSafeRadius, (Math.min(cardWidth, cardHeight) * clampedCut) / 100);

  return {
    payload,
    matrix,
    foreground,
    background,
    cardX: inset,
    cardY: inset,
    cardWidth,
    cardHeight,
    cardRadius,
    originX,
    originY,
    modulePx,
    strokeWidth: border.strokeWidth,
    stroke: border.stroke,
    dash: border.dash,
  };
}
