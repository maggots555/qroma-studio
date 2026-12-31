/**
 * Utilidades puras de color para dar acabado táctil a los marcos decorativos (`photoPolaroid` y `photoFilm`).
 *
 * A partir de un único color base `design.trackColor`, calcula:
 * - Un degradado diagonal sutil (ligeramente más luminoso arriba-izquierda y más profundo abajo-derecha)
 *   para imitar cartulina real o celuloide mate sin verse plano.
 * - Colores de filete exterior y líneas guía cinematográficas con contraste automático según luminancia.
 */

type Rgb = { r: number; g: number; b: number };

/** Convierte un color hexadecimal `#rrggbb` a canales RGB `0..255`. */
function hexToRgb(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return null;
  return {
    r: Number.parseInt(match[1], 16),
    g: Number.parseInt(match[2], 16),
    b: Number.parseInt(match[3], 16),
  };
}

/** Formatea canales RGB `0..255` de vuelta a `#rrggbb`. */
function rgbToHex({ r, g, b }: Rgb): string {
  const clampByte = (value: number) => Math.min(255, Math.max(0, Math.round(value)));
  return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Mezcla dos colores RGB en proporción `ratio` (`0` = base, `1` = target). */
function mixRgb(base: Rgb, target: Rgb, ratio: number): Rgb {
  return {
    r: base.r + (target.r - base.r) * ratio,
    g: base.g + (target.g - base.g) * ratio,
    b: base.b + (target.b - base.b) * ratio,
  };
}

/** Calcula la luminancia relativa aproximada (0 = negro, 1 = blanco) para elegir contrastes automáticos. */
export function frameColorLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/**
 * Calcula las paradas de degradado tonal y los colores de borde/respaldo para un marco decorativo
 * tintado con `frameColor`. Cuando `frameColor` no se especifica, devuelve los tonos clásicos
 * de cartulina crema (`photoPolaroid`) o celuloide negro grafito (`photoFilm`).
 * Si se indica `windowColor` (hex válido), reemplaza el respaldo interior de la ventana sin alterar el marco.
 */
export function decorativeFramePalette(
  style: "photoPolaroid" | "photoFilm",
  frameColor?: string | null,
  windowColor?: string | null,
): {
  start: string;
  mid: string;
  end: string;
  windowBackdrop: string;
  innerEdge: string;
  outerEdge: string;
  filmGuide: string;
  isDark: boolean;
} {
  const customWindow = windowColor && hexToRgb(windowColor) ? windowColor : null;
  if (!frameColor || !hexToRgb(frameColor)) {
    if (style === "photoPolaroid") {
      return {
        start: "#fcfaf5",
        mid: "#f7f3ea",
        end: "#f2ede2",
        windowBackdrop: customWindow ?? "#e8e3d8",
        innerEdge: "rgba(30, 41, 59, 0.14)",
        outerEdge: "rgba(15, 23, 42, 0.09)",
        filmGuide: "rgba(244, 185, 88, 0.36)",
        isDark: false,
      };
    }
    return {
      start: "#1c1c21",
      mid: "#141418",
      end: "#1a1a1f",
      windowBackdrop: customWindow ?? "#0b0b0e",
      innerEdge: "rgba(255, 255, 255, 0.14)",
      outerEdge: "rgba(255, 255, 255, 0.08)",
      filmGuide: "rgba(244, 185, 88, 0.36)",
      isDark: true,
    };
  }

  const base = hexToRgb(frameColor)!;
  const white = { r: 255, g: 255, b: 255 };
  const black = { r: 12, g: 10, b: 14 };
  const isDark = frameColorLuminance(frameColor) < 0.38;

  // Los marcos oscuros usan una variación sutil más suave hacia luz para no verse grises.
  const start = rgbToHex(mixRgb(base, white, isDark ? 0.08 : 0.14));
  const mid = rgbToHex(base);
  const end = rgbToHex(mixRgb(base, black, isDark ? 0.22 : 0.07));
  const windowBackdrop = customWindow ?? rgbToHex(mixRgb(base, black, isDark ? 0.42 : 0.1));

  return {
    start,
    mid,
    end,
    windowBackdrop,
    innerEdge: isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(30, 41, 59, 0.15)",
    outerEdge: isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(15, 23, 42, 0.11)",
    filmGuide: isDark ? "rgba(244, 185, 88, 0.38)" : "rgba(42, 33, 36, 0.26)",
    isDark,
  };
}
