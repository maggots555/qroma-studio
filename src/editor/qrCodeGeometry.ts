import type { z } from "zod";
import { shapeBorderGeometry } from "./badgeBorder";
import type { LayerData } from "./model";
import { encodeQrMatrix, type QrErrorCorrectionLevel, type QrMatrix } from "./qrEncoder";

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

/** Estilos visuales de los módulos y esquinas ("ojos") de un código QR vectorial. */
export const qrDotStyles = ["square", "rounded", "dots"] as const;
export type QrDotStyle = (typeof qrDotStyles)[number];

/** Etiquetas legibles en español para el selector de estilo de módulos del QR en el Inspector. */
export const qrDotStyleLabels: Record<QrDotStyle, string> = {
  square: "Cuadrados clásicos",
  rounded: "Redondeados",
  dots: "Puntos circulares",
};

/** Formas disponibles para la ventana central limpia del logo dentro de un código QR. */
export const qrLogoShapes = ["rounded", "circle"] as const;
export type QrLogoShape = (typeof qrLogoShapes)[number];

/** Etiquetas legibles en español para el selector de forma del hueco del logo en el Inspector. */
export const qrLogoShapeLabels: Record<QrLogoShape, string> = {
  rounded: "Cuadrado redondeado",
  circle: "Circular",
};

/** Modos de encaje de la imagen central dentro de la ventana limpia de un código QR. */
export const qrLogoFits = ["contain", "cover"] as const;
export type QrLogoFit = (typeof qrLogoFits)[number];

/** Etiquetas legibles en español para el selector de encaje del logo del QR en el Inspector. */
export const qrLogoFitLabels: Record<QrLogoFit, string> = {
  contain: "Ajustar completo (sin recorte)",
  cover: "Llenar ventana (recorte)",
};

/** Límites porcentuales del tamaño de la ventana del logo respecto al lado de la matriz QR. */
export const qrLogoSizeLimits = { min: 12, max: 28 } as const;

/** Tamaño porcentual por defecto de la ventana del logo central (seguro bajo corrección de errores nivel H). */
export const defaultQrLogoSize = 22;

/** Porcentaje máximo de lado recomendado para la ventana del logo bajo nivel H antes de avisar `QR_LOGO_TOO_LARGE`. */
export const qrLogoSafeMaxPercent = 24;

/** Comprueba si el estilo corresponde a la forma vectorial de código QR nativo. */
export function isQrCodeStyle(style: string): style is "qrCode" {
  return style === "qrCode";
}

/** Comprueba si la coordenada `(row, col)` pertenece a alguno de los tres patrones de búsqueda 7×7 de las esquinas. */
export function isQrFinderModule(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

/** Medidas exactas en píxeles locales del hueco central y la imagen del logo dentro de un código QR. */
export type QrLogoGeometry = {
  assetId: string;
  shape: QrLogoShape;
  /** Modo de encaje de la imagen dentro de la ventana (`contain` completo con respiro, `cover` llenando la forma). */
  fit: QrLogoFit;
  /** Tamaño porcentual solicitado respecto al lado de la matriz (acotado a `12..28 %`). */
  sizePercent: number;
  /** Caja total despejada (incluye el respiro limpio del color de fondo alrededor del logo). */
  holeX: number;
  holeY: number;
  holeSize: number;
  holeRadius: number;
  /** Caja interior donde se encaja la imagen del logo respetando su proporción (`contain`). */
  logoX: number;
  logoY: number;
  logoSize: number;
  /** Porcentaje aproximado del área total de la matriz despejado por el hueco del logo. */
  clearedAreaPercent: number;
  /** Cantidad exacta de módulos omitidos para dejar limpia la ventana del logo. */
  clearedModules: number;
  /** `true` si el hueco central supera el tamaño seguro recomendado (`qrLogoSafeMaxPercent`). */
  exceedsSafeSize: boolean;
};

/** Geometría completa en píxeles del anuncio para dibujar y auditar un código QR vectorial. */
export type QrCodeGeometry = {
  /** Texto efectivamente codificado (usa `defaultQrText` si `item.text` está vacío). */
  payload: string;
  /** Nivel de corrección de errores elegido automáticamente (`"H"` con logo, `"M"` sin logo). */
  ecLevel: QrErrorCorrectionLevel;
  /** Estilo visual de módulos y patrones de búsqueda ("ojos"). */
  dotStyle: QrDotStyle;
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
  /** Lado total en píxeles de la matriz cuadrada sin incluir la zona de silencio. */
  matrixSidePx: number;
  /** Tamaño real de cada módulo en píxeles del anuncio. */
  modulePx: number;
  /** Grosor, color y patrón del borde exterior opcional de la tarjeta QR. */
  strokeWidth: number;
  stroke: string | undefined;
  dash?: number[];
  /** Configuración de la ventana central limpia cuando la capa tiene `design.qrLogoAssetId`. */
  logo: QrLogoGeometry | null;
};

/**
 * Calcula la caja de dibujo en píxeles locales para pintar el logo central de un código QR.
 *
 * En `contain` (por defecto) encaja toda la imagen sin recortarla dentro del área con respiro interior (`logoX/Y/Size`),
 * ideal para logos con fondo transparente. En `cover` llena por completo la ventana (`holeX/Y/Size`) para que una foto
 * rectangular adopte la forma circular o redondeada del recorte sin bordes sueltos.
 */
export function qrLogoDrawBox(
  naturalWidth: number,
  naturalHeight: number,
  logo: Pick<QrLogoGeometry, "fit" | "holeX" | "holeY" | "holeSize" | "logoX" | "logoY" | "logoSize">,
): { x: number; y: number; width: number; height: number } {
  const isCover = logo.fit === "cover";
  const boxX = isCover ? logo.holeX : logo.logoX;
  const boxY = isCover ? logo.holeY : logo.logoY;
  const boxSize = isCover ? logo.holeSize : logo.logoSize;
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
    return { x: boxX, y: boxY, width: boxSize, height: boxSize };
  }
  const scale = isCover
    ? Math.max(boxSize / naturalWidth, boxSize / naturalHeight)
    : Math.min(boxSize / naturalWidth, boxSize / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    x: boxX + (boxSize - width) / 2,
    y: boxY + (boxSize - height) / 2,
    width,
    height,
  };
}

/**
 * Determina si la celda `(row, col)` cae dentro de la ventana central despejada para el logo.
 * Nunca despeja módulos de los tres patrones de búsqueda 7×7 para garantizar la detección óptica.
 */
export function isModuleInLogoHole(
  row: number,
  col: number,
  matrixSize: number,
  originX: number,
  originY: number,
  modulePx: number,
  logo: Pick<QrLogoGeometry, "shape" | "holeX" | "holeY" | "holeSize"> | null,
): boolean {
  if (!logo || isQrFinderModule(row, col, matrixSize)) return false;
  const cx = originX + (col + 0.5) * modulePx;
  const cy = originY + (row + 0.5) * modulePx;
  const holeCx = logo.holeX + logo.holeSize / 2;
  const holeCy = logo.holeY + logo.holeSize / 2;
  const half = logo.holeSize / 2;
  // Añade un pequeño respiro (0.38 módulo) para que ningún punto quede mordido en el borde del hueco.
  const margin = modulePx * 0.38;
  if (logo.shape === "circle") {
    return Math.hypot(cx - holeCx, cy - holeCy) <= half + margin;
  }
  return Math.abs(cx - holeCx) <= half + margin && Math.abs(cy - holeCy) <= half + margin;
}

/**
 * Calcula la matriz ISO/IEC 18004 y las coordenadas exactas en píxeles para pintar una capa `qrCode`.
 *
 * Cuando `design.qrLogoAssetId` está presente, activa automáticamente corrección de errores nivel **H**
 * (~30 %) y calcula una ventana central limpia sin tocar los patrones de búsqueda.
 */
export function qrCodeGeometry(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "color" | "ink" | "text" | "design">,
): QrCodeGeometry {
  const payload = item.text.trim() || defaultQrText;
  const logoAssetId = item.design?.qrLogoAssetId;
  const ecLevel: QrErrorCorrectionLevel = logoAssetId ? "H" : "M";
  const dotStyle: QrDotStyle = item.design?.qrDotStyle ?? "square";
  const matrix = encodeQrMatrix(payload, { ecLevel });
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

  let logo: QrLogoGeometry | null = null;
  if (logoAssetId) {
    const rawPercent = item.design?.qrLogoSize ?? defaultQrLogoSize;
    const sizePercent = Math.max(qrLogoSizeLimits.min, Math.min(qrLogoSizeLimits.max, rawPercent));
    const shape: QrLogoShape = item.design?.qrLogoShape ?? "rounded";
    const fit: QrLogoFit = item.design?.qrLogoFit ?? "contain";
    const holeSize = matrixSidePx * (sizePercent / 100);
    const holeX = originX + (matrixSidePx - holeSize) / 2;
    const holeY = originY + (matrixSidePx - holeSize) / 2;
    const holeRadius = shape === "circle" ? holeSize / 2 : holeSize * 0.22;
    // Deja un respiro limpio dentro del hueco (el recorte de módulos ya añade 0.38 módulo exterior).
    const pad = Math.max(1.5, holeSize * 0.08);
    const logoSize = Math.max(1, holeSize - pad * 2);
    const logoX = holeX + (holeSize - logoSize) / 2;
    const logoY = holeY + (holeSize - logoSize) / 2;

    let clearedModules = 0;
    const tempHole = { shape, holeX, holeY, holeSize };
    for (let row = 0; row < matrix.size; row += 1) {
      for (let col = 0; col < matrix.size; col += 1) {
        if (isModuleInLogoHole(row, col, matrix.size, originX, originY, modulePx, tempHole)) {
          clearedModules += 1;
        }
      }
    }
    const clearedAreaPercent = Number(((clearedModules / (matrix.size * matrix.size)) * 100).toFixed(2));
    logo = {
      assetId: logoAssetId,
      shape,
      fit,
      sizePercent,
      holeX,
      holeY,
      holeSize,
      holeRadius,
      logoX,
      logoY,
      logoSize,
      clearedAreaPercent,
      clearedModules,
      exceedsSafeSize: sizePercent > qrLogoSafeMaxPercent,
    };
  }

  return {
    payload,
    ecLevel,
    dotStyle,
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
    matrixSidePx,
    modulePx,
    strokeWidth: border.strokeWidth,
    stroke: border.stroke,
    dash: border.dash,
    logo,
  };
}

/**
 * Valida dentro de `documentSchema` que las propiedades exclusivas de código QR
 * (`qrDotStyle`, `qrLogoAssetId`, `qrLogoSize`, `qrLogoShape`, `qrLogoFit`) solo se guarden en capas `graphic`
 * con `style: "qrCode"` sin `assetId` de foto.
 */
export function validateQrDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  const design = item.design;
  if (!design) return;
  const field = design.qrDotStyle !== undefined ? "qrDotStyle"
    : design.qrLogoAssetId !== undefined ? "qrLogoAssetId"
    : design.qrLogoSize !== undefined ? "qrLogoSize"
    : design.qrLogoShape !== undefined ? "qrLogoShape"
    : design.qrLogoFit !== undefined ? "qrLogoFit" : null;
  if (field && (item.kind !== "graphic" || Boolean(item.assetId) || !isQrCodeStyle(item.style))) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: "Usa las opciones de estilo y logo de QR solo en una capa gráfica con style qrCode",
    });
  }
}
