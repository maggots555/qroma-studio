/**
 * Cálculo puro de resaltado de columna (`highlightColumn`) y fila (`highlightRow`) para tablas nativas (`style: "table"`).
 *
 * Permite enfatizar una opción recomendada (p. ej. columna "Recomendado" en una tabla de precios) o una
 * fila totalizadora adaptando el tinte automáticamente tanto a tablas claras como oscuras, sin inflar `tableGeometry.ts`.
 */

/** Convierte un hex `#rrggbb` a canales RGB `0..255`; devuelve `null` si el formato no es válido. */
function parseHex(value: string): [number, number, number] | null {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return null;
  const n = Number.parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Calcula la luminancia relativa WCAG (`0..1`) para distinguir fondos oscuros de fondos claros. */
function luminanceOf(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 1;
  const linear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

/** Mezcla dos colores hex `#rrggbb` con peso `amount` (`0` = `base`, `1` = `accent`). */
function mixHexColors(base: string, accent: string, amount: number): string {
  const a = parseHex(base);
  const b = parseHex(accent);
  if (!a || !b) return base;
  const t = Math.max(0, Math.min(1, amount));
  const mix = (x: number, y: number) => Math.round(x * (1 - t) + y * t).toString(16).padStart(2, "0");
  return `#${mix(a[0], b[0])}${mix(a[1], b[1])}${mix(a[2], b[2])}`;
}

/** Paleta calculada para destacar de forma sutil y coherente una columna o fila de `table`. */
export type TableHighlightPalette = {
  /** Color de acento sólido para la franja superior del encabezado y bordes laterales sutiles. */
  accentColor: string;
  /** Relleno sutil del cuerpo en la columna o fila destacada (adaptado a tabla clara u oscura). */
  tintFill: string;
  /** Relleno ligeramente realzado para la celda del encabezado cuando se destaca una columna. */
  headerTintFill: string;
};

/**
 * Resuelve los tonos de resaltado a partir del encabezado (`headerFill`), el fondo del cuerpo (`bodyBg`)
 * y el color divisor (`borderColor`). Si el encabezado es muy neutro o idéntico al fondo, usa `borderColor`
 * o un azul técnico suave para garantizar que el destaque siempre sea visible.
 */
export function resolveTableHighlightPalette(
  headerFill: string,
  bodyBg: string,
  borderColor: string,
): TableHighlightPalette {
  const isDarkBody = luminanceOf(bodyBg) < 0.22;
  const bodyRgb = parseHex(bodyBg);
  const headerRgb = parseHex(headerFill);
  // Si el encabezado es casi igual al cuerpo en una tabla oscura, aclara ligeramente hacia blanco para mantener contraste.
  const headerDiff = bodyRgb && headerRgb
    ? Math.abs(bodyRgb[0] - headerRgb[0]) + Math.abs(bodyRgb[1] - headerRgb[1]) + Math.abs(bodyRgb[2] - headerRgb[2])
    : 120;
  const rawAccent = headerDiff < 48 ? borderColor : headerFill;
  const accentColor = isDarkBody && luminanceOf(rawAccent) < 0.14
    ? mixHexColors(rawAccent, "#60a5fa", 0.55)
    : rawAccent;
  // Tinte discreto para mantener la legibilidad del texto y las pastillas encima.
  const tintFill = isDarkBody
    ? mixHexColors(bodyBg, "#ffffff", 0.09)
    : mixHexColors(bodyBg, accentColor, 0.09);
  const headerTintFill = luminanceOf(headerFill) < 0.22
    ? mixHexColors(headerFill, "#ffffff", 0.12)
    : mixHexColors(headerFill, "#0f172a", 0.1);
  return { accentColor, tintFill, headerTintFill };
}

/** Valida un índice opcional de columna o fila destacada respecto al total disponible; devuelve `null` si no aplica. */
export function resolveHighlightIndex(index: number | undefined, count: number): number | null {
  if (index === undefined || !Number.isInteger(index)) return null;
  return index >= 0 && index < count ? index : null;
}
