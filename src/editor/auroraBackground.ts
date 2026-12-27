import { defaultGradientEnd, defaultGradientMiddle } from "./designs";
import type { LayerData } from "./model";

/**
 * Geometría pura para fondos multicolor orgánicos tipo aurora / malla de luz (`style: "backgroundAurora"`).
 *
 * Calcula un gradiente base sutil más 4 halos elípticos suaves posicionados de forma determinista
 * alrededor del lienzo usando `color` (base), `design.middleColor`, `design.endColor`,
 * `design.angle` (rotación de la constelación de luces, 45° por defecto) y `design.balance`
 * (amplitud de difusión de 10 a 90 %, 55 % por defecto).
 */

/** Ángulo inicial sugerido para la constelación de halos en una aurora (45°). */
export const defaultAuroraAngle = 45;
/** Difusión sugerida (10..90 %) para la amplitud y suavidad de los halos de la aurora. */
export const defaultAuroraBalance = 55;

/** Definición geométrica de un halo radial elíptico que compone la aurora. */
export type AuroraHalo = {
  /** Posición horizontal del centro del halo en píxeles. */
  x: number;
  /** Posición vertical del centro del halo en píxeles. */
  y: number;
  /** Radio horizontal del halo en píxeles. */
  radiusX: number;
  /** Radio vertical del halo en píxeles. */
  radiusY: number;
  /** Color hexadecimal principal del halo. */
  color: string;
  /** Opacidad pico en el centro del halo (0..1). */
  opacity: number;
};

/** Indica si el estilo de fondo corresponde a la malla multicolor tipo aurora. */
export function isAuroraStyle(style: string): style is "backgroundAurora" {
  return style === "backgroundAurora";
}

/** Convierte un hex `#rrggbb` y una opacidad `0..1` en una cadena `rgba(...)` válida para Konva. */
export function auroraRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

/** Mezcla linealmente dos colores hexadecimales `#rrggbb` en proporción `t` (`0..1`). */
function mixHex(a: string, b: string, t: number): string {
  const ca = a.replace("#", "");
  const cb = b.replace("#", "");
  const mix = (offset: number) => {
    const va = Number.parseInt(ca.slice(offset, offset + 2), 16) || 0;
    const vb = Number.parseInt(cb.slice(offset, offset + 2), 16) || 0;
    return Math.round(va + (vb - va) * t).toString(16).padStart(2, "0");
  };
  return `#${mix(0)}${mix(2)}${mix(4)}`;
}

/**
 * Calcula los 4 halos orgánicos y colores efectivos de una capa `background` con `style: "backgroundAurora"`.
 * Rotar `design.angle` gira toda la constelación en sentido horario alrededor del centro del lienzo:
 * - `0°`: foco principal (`endColor`, opacidad `0.90`) abajo-derecha y `middleColor` arriba-izquierda.
 * - `45°` (defecto): `endColor` abajo y `middleColor` arriba.
 * - `90°`: `endColor` abajo-izquierda y `middleColor` arriba-derecha.
 * - `180°`: `endColor` arriba-izquierda y `middleColor` abajo-derecha.
 * - `270°`: `endColor` arriba-derecha y `middleColor` abajo-izquierda.
 * Ajustar `design.balance` (`10..90 %`) regula el alcance de cada foco (desde halos concentrados hasta
 * una atmósfera envolvente).
 */
export function auroraBackgroundGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "design">,
): {
  baseColor: string;
  middleColor: string;
  endColor: string;
  baseEndColor: string;
  angle: number;
  balance: number;
  halos: AuroraHalo[];
} {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const baseColor = item.color;
  const middleColor = item.design?.middleColor ?? defaultGradientMiddle;
  const endColor = item.design?.endColor ?? defaultGradientEnd;
  const angle = item.design?.angle ?? defaultAuroraAngle;
  const rawBalance = item.design?.balance ?? defaultAuroraBalance;
  const balance = Math.max(10, Math.min(90, rawBalance));
  // Escala el radio de cada foco entre 0.72× (concentrado) y 1.32× (muy difuso) según `balance`.
  const spread = 0.72 + ((balance - 10) / 80) * 0.6;
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w / 2;
  const cy = h / 2;

  /** Proyecta coordenadas relativas normalizadas `(-0.5..0.5)` giradas por `angle` sobre la caja `w × h`. */
  const orbit = (nx: number, ny: number) => ({
    x: cx + (nx * cos - ny * sin) * w,
    y: cy + (nx * sin + ny * cos) * h,
  });

  // Cuatro focos asimétricos con radios elípticos distintos crean una malla orgánica sin simetría rígida.
  const accentColor = mixHex(middleColor, endColor, 0.45);
  const p1 = orbit(-0.34, -0.3);
  const p2 = orbit(0.36, 0.24);
  const p3 = orbit(0.28, -0.34);
  const p4 = orbit(-0.28, 0.34);

  const halos: AuroraHalo[] = [
    {
      x: p1.x,
      y: p1.y,
      radiusX: w * 0.64 * spread,
      radiusY: h * 0.56 * spread,
      color: middleColor,
      opacity: 0.88,
    },
    {
      x: p2.x,
      y: p2.y,
      radiusX: w * 0.68 * spread,
      radiusY: h * 0.6 * spread,
      color: endColor,
      opacity: 0.9,
    },
    {
      x: p3.x,
      y: p3.y,
      radiusX: w * 0.52 * spread,
      radiusY: h * 0.48 * spread,
      color: accentColor,
      opacity: 0.66,
    },
    {
      x: p4.x,
      y: p4.y,
      radiusX: w * 0.56 * spread,
      radiusY: h * 0.5 * spread,
      color: middleColor,
      opacity: 0.52,
    },
  ];

  return {
    baseColor,
    middleColor,
    endColor,
    // El lienzo base se funde suavemente hacia una variante profunda de `endColor` para dar cuerpo a las esquinas.
    baseEndColor: mixHex(baseColor, endColor, 0.32),
    angle,
    balance,
    halos,
  };
}
