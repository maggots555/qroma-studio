import type { LayerData } from "./model";
import {
  defaultQrText, isQrCodeStyle, qrCodeGeometry, qrLogoSafeMaxPercent, qrMinContrastRatio, qrMinModulePx,
  type QrDotStyle, type QrLogoFit, type QrLogoShape,
} from "./qrCodeGeometry";
import type { QrErrorCorrectionLevel } from "./qrEncoder";

/**
 * Resumen técnico de un código QR vectorial incluido en el informe de `qroma_medir`.
 * Permite a una persona o a la IA verificar si el código será fácil de escanear en pantalla o impresión.
 */
export type MeasuredQrCode = {
  /** Texto o URL codificado en la matriz. */
  text: string;
  /** Versión ISO del símbolo (1 a 10). */
  version: number;
  /** Nivel de corrección de errores efectivo (`"M"` = 15 % sin logo, `"H"` = 30 % automático con logo). */
  ecLevel: QrErrorCorrectionLevel;
  /** Estilo visual de los módulos y esquinas (`"square"`, `"rounded"` o `"dots"`). */
  dotStyle: QrDotStyle;
  /** Número de módulos por lado (21 a 57). */
  modules: number;
  /** Tamaño real de cada módulo en píxeles del diseño. */
  modulePx: number;
  /** Relación de contraste WCAG entre los módulos oscuros y la tarjeta de fondo. */
  contrastRatio: number;
  /** Resumen del logo central cuando `design.qrLogoAssetId` está activo. */
  logo?: {
    assetId: string;
    sizePercent: number;
    shape: QrLogoShape;
    fit: QrLogoFit;
    clearedAreaPercent: number;
  };
  /** `true` si cumple contraste mínimo, módulos oscuros sobre fondo claro, tamaño suficiente, sin recorte y logo en rango seguro. */
  scannable: boolean;
};

/** Avisos emitidos por `qroma_medir` cuando un código QR compromete su lectura óptica o conserva el enlace de muestra. */
export type QrCodeWarning =
  | { code: "QR_LOW_CONTRAST"; layer: string; index: number; ratio: number; required: number; inverted: boolean }
  | { code: "QR_TOO_SMALL"; layer: string; index: number; modulePx: number; minimumPx: number }
  | { code: "QR_TRUNCATED"; layer: string; index: number; byteLength: number; ecLevel: QrErrorCorrectionLevel }
  | { code: "QR_LOGO_TOO_LARGE"; layer: string; index: number; sizePercent: number; recommendedMaxPercent: number }
  | { code: "QR_DEFAULT_TEXT"; severity: "info"; layer: string; index: number; defaultText: string; hint: string };

/** Convierte un color hexadecimal `#rrggbb` a su luminancia relativa WCAG (0 a 1). */
function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const channel = (start: number) => {
    const raw = (Number.parseInt(clean.slice(start, start + 2), 16) || 0) / 255;
    return raw <= 0.03928 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/**
 * Mide la geometría, el contraste óptico, la capacidad y la ventana del logo de una capa `qrCode`,
 * devolviendo su ficha de medición y cualquier aviso de escaneabilidad para `qroma_medir`.
 */
export function measureQrCode(
  item: LayerData,
  index: number,
): { qr: MeasuredQrCode; warnings: QrCodeWarning[] } | null {
  if (item.kind !== "graphic" || item.assetId || !isQrCodeStyle(item.style)) return null;
  const geom = qrCodeGeometry(item);
  const fgLum = relativeLuminance(geom.foreground);
  const bgLum = relativeLuminance(geom.background);
  const lighter = Math.max(fgLum, bgLum);
  const darker = Math.min(fgLum, bgLum);
  const ratio = Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
  // Los escáneres clásicos esperan módulos más oscuros que el fondo; invertirlos provoca fallos frecuentes.
  const inverted = fgLum > bgLum;
  const modulePx = Number(geom.modulePx.toFixed(2));
  const warnings: QrCodeWarning[] = [];

  if (ratio < qrMinContrastRatio || inverted) {
    warnings.push({
      code: "QR_LOW_CONTRAST",
      layer: item.name,
      index,
      ratio,
      required: qrMinContrastRatio,
      inverted,
    });
  }
  if (modulePx < qrMinModulePx) {
    warnings.push({
      code: "QR_TOO_SMALL",
      layer: item.name,
      index,
      modulePx,
      minimumPx: qrMinModulePx,
    });
  }
  if (geom.matrix.truncated) {
    warnings.push({
      code: "QR_TRUNCATED",
      layer: item.name,
      index,
      byteLength: geom.matrix.byteLength,
      ecLevel: geom.ecLevel,
    });
  }
  if (geom.logo?.exceedsSafeSize) {
    warnings.push({
      code: "QR_LOGO_TOO_LARGE",
      layer: item.name,
      index,
      sizePercent: geom.logo.sizePercent,
      recommendedMaxPercent: qrLogoSafeMaxPercent,
    });
  }
  // Avisa sin marcar como ilegible cuando la capa no tiene texto propio y sigue codificando el enlace de muestra.
  if (!item.text.trim()) {
    warnings.push({
      code: "QR_DEFAULT_TEXT",
      severity: "info",
      layer: item.name,
      index,
      defaultText: defaultQrText,
      hint: `La capa no define text y codifica el enlace de ejemplo (${defaultQrText}). Indica la URL o texto real antes de exportar.`,
    });
  }
  // `QR_DEFAULT_TEXT` es informativo: no compromete la lectura óptica del símbolo.
  const hasOpticalIssue = warnings.some((warning) => warning.code !== "QR_DEFAULT_TEXT");

  return {
    qr: {
      text: geom.payload,
      version: geom.matrix.version,
      ecLevel: geom.ecLevel,
      dotStyle: geom.dotStyle,
      modules: geom.matrix.size,
      modulePx,
      contrastRatio: ratio,
      ...(geom.logo && {
        logo: {
          assetId: geom.logo.assetId,
          sizePercent: geom.logo.sizePercent,
          shape: geom.logo.shape,
          fit: geom.logo.fit,
          clearedAreaPercent: geom.logo.clearedAreaPercent,
        },
      }),
      scannable: !hasOpticalIssue,
    },
    warnings,
  };
}
