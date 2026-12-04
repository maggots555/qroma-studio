import type { LayerData } from "./model";

/** Formas de marco vectorial cuyo grosor de trazo responde a design.stroke (1 a 300 %). */
export const frameStrokeStyles = ["frame", "ovalFrame", "photoCorners"] as const;
export type FrameStrokeStyle = (typeof frameStrokeStyles)[number];

/** Indica si el estilo corresponde a un marco vectorial con grosor configurable. */
export function isFrameStrokeStyle(style: string): style is FrameStrokeStyle {
  return (frameStrokeStyles as readonly string[]).includes(style);
}

/**
 * Calcula el grosor efectivo del marco en píxeles reales de la caja.
 * strokePercent va de 1 a 300 (100 equivale al 5 % del lado corto, conservando el trazo clásico).
 */
export function frameThickness(width: number, height: number, strokePercent = 100) {
  const short = Math.min(width, height);
  // Mantiene el trazo visible y garantiza que nunca alcance la mitad del lado corto ni invierta el hueco interior.
  const cap = Math.max(0.25, short * 0.24);
  return Math.max(Math.min(1, cap), Math.min(cap, short * 0.05 * (strokePercent / 100)));
}

/**
 * Genera el trazado SVG en píxeles de la caja real para frame, ovalFrame y photoCorners.
 * Al calcularse sobre width × height reales, el grosor se mantiene uniforme incluso en cajas rectangulares.
 */
export function framePath(
  style: FrameStrokeStyle,
  width: number,
  height: number,
  design?: LayerData["design"],
) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const t = frameThickness(w, h, design?.stroke ?? 100);
  if (style === "frame") {
    // El rectángulo interior recorre sentido contrario para recortar el centro y mostrar la foto debajo.
    const iw = Math.max(0.25, w - t * 2);
    const ih = Math.max(0.25, h - t * 2);
    return `M0 0H${w}V${h}H0Z M${t} ${t}V${t + ih}H${t + iw}V${t}Z`;
  }
  if (style === "ovalFrame") {
    const rx = w / 2;
    const ry = h / 2;
    const irx = Math.max(0.25, rx - t);
    const iry = Math.max(0.25, ry - t);
    return `M${w} ${ry}A${rx} ${ry} 0 1 1 0 ${ry}A${rx} ${ry} 0 1 1 ${w} ${ry}Z `
      + `M${rx + irx} ${ry}A${irx} ${iry} 0 1 0 ${rx - irx} ${ry}A${irx} ${iry} 0 1 0 ${rx + irx} ${ry}Z`;
  }
  // photoCorners: cuatro escuadras con brazos proporcionales que nunca se cruzan en el centro.
  const short = Math.min(w, h);
  const arm = Math.min(short * 0.45, Math.max(t * 2, short * 0.28));
  const cornerStroke = Math.min(t, arm * 0.48);
  return [
    `M0 0H${arm}V${cornerStroke}H${cornerStroke}V${arm}H0Z`,
    `M${w} 0V${arm}H${w - cornerStroke}V${cornerStroke}H${w - arm}V0Z`,
    `M${w} ${h}H${w - arm}V${h - cornerStroke}H${w - cornerStroke}V${h - arm}H${w}Z`,
    `M0 ${h}V${h - arm}H${cornerStroke}V${h - cornerStroke}H${arm}V${h}Z`,
  ].join(" ");
}
