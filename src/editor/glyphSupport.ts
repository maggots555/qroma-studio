/**
 * Verifica que los caracteres de un texto estén cubiertos por los archivos WOFF2 servidos por Qroma
 * (subconjunto latino de las fuentes del catálogo + respaldo tipográfico `Qroma Symbols` y `Qroma Symbols 2`).
 *
 * Evita que un diseño dependa de fuentes instaladas en el sistema operativo y avisa en `qroma_medir`
 * cuando aparece un emoji o símbolo exótico que conviene sustituir por un gráfico vectorial de Qroma.
 */

import { hasBrandArtwork } from "./designs";
import { isDimensionLineStyle } from "./dimensionLineGeometry";
import type { LayerData, TemplateDocument } from "./model";

/** Familias WOFF2 de respaldo que Qroma sirve para flechas, operadores matemáticos y símbolos editoriales comunes. */
export const symbolFallbackFamilies = ["Qroma Symbols", "Qroma Symbols 2", "Qroma Math"] as const;

/** Convierte un rango inclusivo de puntos de código Unicode en una lista de caracteres imprimibles. */
function expandCodePointRange(start: number, end: number): string[] {
  const chars: string[] = [];
  for (let code = start; code <= end; code += 1) {
    chars.push(String.fromCodePoint(code));
  }
  return chars;
}

// Catálogo legible de símbolos cubiertos por los WOFF2 latinos y `Qroma Symbols` / `Qroma Symbols 2` / `Qroma Math`.
// Se comparte en `parte: "fuentes"` para que la persona o una IA sepa antes de medir qué símbolos son válidos.
const catalogSymbolGroups = {
  editorial: ["–", "—", "•", "…", "“", "”", "‘", "’", "™", "€", "£", "¥", "¢"],
  math: ["±", "×", "÷", "°", "−", "≈", "≠", "≤", "≥", "∞", "√", "≅"],
  arrows: expandCodePointRange(0x2190, 0x2199),
  filledArrows: ["➔", "➜", "➤", "➢", "➣", "➥", "➦", "➧", "➨"],
  checksAndMarks: expandCodePointRange(0x2713, 0x2718),
  starsAndSparkles: ["★", "☆", "✦", "✧", "✩", "✪", "✫", "✳", "✴", "✵", "✶", "✷", "✸", "✹"],
  boxesAndAlerts: ["☐", "☑", "☒", "⚠", "⚡", "❄", "♥", "♡", "❤"],
  geometric: ["■", "□", "▪", "▫", "▲", "△", "▸", "▹", "▼", "▽", "◆", "◇", "○", "●", "◎", "◌"],
} as const;

/**
 * Devuelve el catálogo estructurado de símbolos cubiertos por las fuentes WOFF2 de Qroma y
 * sus respaldos `Qroma Symbols` / `Qroma Symbols 2` / `Qroma Math` para exponerlo en la sección `fuentes`.
 * En modo `compact: true` agrupa cada familia en una sola cadena continua (ahorrando comillas y comas)
 * y resume la nota guía para mantener ligera la consulta combinada del catálogo.
 */
export function supportedSymbolsCatalog(compact = false) {
  const groups = compact
    ? {
      editorial: catalogSymbolGroups.editorial.join(""),
      math: catalogSymbolGroups.math.join(""),
      arrows: catalogSymbolGroups.arrows.join(""),
      filledArrows: catalogSymbolGroups.filledArrows.join(""),
      checksAndMarks: catalogSymbolGroups.checksAndMarks.join(""),
      starsAndSparkles: catalogSymbolGroups.starsAndSparkles.join(""),
      boxesAndAlerts: catalogSymbolGroups.boxesAndAlerts.join(""),
      geometric: catalogSymbolGroups.geometric.join(""),
    }
    : {
      editorial: [...catalogSymbolGroups.editorial],
      math: [...catalogSymbolGroups.math],
      arrows: [...catalogSymbolGroups.arrows],
      filledArrows: [...catalogSymbolGroups.filledArrows],
      checksAndMarks: [...catalogSymbolGroups.checksAndMarks],
      starsAndSparkles: [...catalogSymbolGroups.starsAndSparkles],
      boxesAndAlerts: [...catalogSymbolGroups.boxesAndAlerts],
      geometric: [...catalogSymbolGroups.geometric],
    };
  return {
    families: [...symbolFallbackFamilies],
    groups,
    note: compact
      ? "Cubiertos por Qroma Symbols y Qroma Math; otros dan MISSING_GLYPH."
      : "Además de ASCII y latín extendido (acentos, ñ, ¡, ¿, ±, ×, ÷, °), Qroma Symbols y Qroma Math cubren estos símbolos. Cualquier otro (como ⇒ o emojis) dispara MISSING_GLYPH; sustitúyelo por texto o una forma vectorial de formas.",
  };
}

// Rangos Unicode cubiertos exactamente por los WOFF2 latinos y por el cmap real de `qroma-symbols-*.woff2`.
// Cada tupla es `[inicio, fin]` inclusivo en puntos de código Unicode.
const supportedRanges: readonly (readonly [number, number])[] = [
  [0x0020, 0x007e], // ASCII imprimible
  [0x00a0, 0x024f], // Latin-1 Supplement + Latin Extended-A + Latin Extended-B
  [0x2000, 0x206f], // Espacios tipográficos, guiones (–, —), viñeta (•), comillas y elipsis (…)
  [0x20a0, 0x20cf], // Símbolos de moneda (€, ¢, £, ¥, etc.)
  [0x2122, 0x2122], // Marca registrada ™
  [0x2190, 0x2199], // Flechas direccionales reales en qroma-symbols-400/700.woff2 (← ↑ → ↓ ↔ ↕ ↖ ↗ ↘ ↙)
  [0x2212, 0x2212], // Menos tipográfico − (incluido en las familias latinas y en qroma-math-400.woff2)
  [0x221a, 0x221a], // Raíz cuadrada √ en qroma-math-400.woff2
  [0x221e, 0x221e], // Infinito ∞ en qroma-math-400.woff2
  [0x2245, 0x2245], // Aproximadamente igual/congruente ≅ en qroma-math-400.woff2
  [0x2248, 0x2248], // Aproximadamente ≈ en qroma-math-400.woff2
  [0x2260, 0x2260], // Diferente de ≠ en qroma-math-400.woff2
  [0x2264, 0x2265], // Menor o igual ≤ y mayor o igual ≥ en qroma-math-400.woff2
  [0x25a0, 0x25ff], // Formas geométricas reales en qroma-symbols-2-400.woff2
  [0x2605, 0x2606], // Estrellas ★ ☆
  [0x2610, 0x2612], // Casillas ☐ ☑ ☒
  [0x2660, 0x2667], // Palos y corazones clásicos ♥ ♡
  [0x26a0, 0x26a1], // Alerta ⚠ y rayo ⚡
  [0x2713, 0x2718], // Palomitas y taches ✓ ✔ ✕ ✖ ✗ ✘
  [0x2726, 0x2727], // Destellos ✦ ✧
  [0x2729, 0x272b], // Estrellas editoriales
  [0x2733, 0x2739], // Asteriscos y estrellas de ocho puntas
  [0x2744, 0x2744], // Copo ❄
  [0x2764, 0x2764], // Corazón ❤
  [0x2794, 0x2794], // Flecha rellena ➔
  [0x2798, 0x27af], // Flechas rellenas ➜ ➤ y variantes
  [0x27b1, 0x27be], // Flechas ornamentales
];

/**
 * Indica si un punto de código Unicode es espacio/control inofensivo o está cubierto
 * por las fuentes WOFF2 que Qroma empaqueta.
 */
export function isSupportedGlyphCodePoint(codePoint: number): boolean {
  // Saltos de línea, tabuladores y selectores de variación invisibles no requieren glifo propio.
  if (codePoint === 0x0009 || codePoint === 0x000a || codePoint === 0x000d) return true;
  if (codePoint === 0xfe0e || codePoint === 0xfe0f || codePoint === 0x200d) return true;
  return supportedRanges.some(([start, end]) => codePoint >= start && codePoint <= end);
}

/**
 * Devuelve la lista sin duplicados de caracteres del texto que quedan fuera de los WOFF2 de Qroma
 * (por ejemplo emojis o escrituras no latinas que dependerían de la fuente del sistema operativo).
 */
export function unsupportedGlyphs(text: string): string[] {
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const char of text) {
    const codePoint = char.codePointAt(0);
    if (codePoint === undefined || isSupportedGlyphCodePoint(codePoint)) continue;
    if (!seen.has(char)) {
      seen.add(char);
      missing.push(char);
    }
  }
  return missing;
}

/** Indica si una capa dibuja texto visible sujeto a revisión tipográfica (incluye etiquetas de `dimensionLine`). */
function isVisibleTextLayer(item: LayerData): boolean {
  return item.visible
    && item.text.length > 0
    && (item.kind === "text" || item.kind === "badge" || hasBrandArtwork(item) || isDimensionLineStyle(item.style));
}

/** Aviso estructurado cuando una capa usa caracteres no incluidos en los WOFF2 de Qroma. */
export type MissingGlyphWarning = {
  layer: string;
  index: number;
  code: "MISSING_GLYPH";
  glyphs: string[];
  hint: string;
};

/**
 * Revisa todas las capas de texto visibles del documento y avisa si alguna contiene caracteres
 * que no viven en los WOFF2 de Qroma (ni en el respaldo `Qroma Symbols`).
 */
export function missingGlyphWarnings(doc: TemplateDocument): MissingGlyphWarning[] {
  const warnings: MissingGlyphWarning[] = [];
  for (const [index, item] of doc.layers.entries()) {
    if (!isVisibleTextLayer(item)) continue;
    const glyphs = unsupportedGlyphs(item.text);
    if (!glyphs.length) continue;
    warnings.push({
      layer: item.name,
      index,
      code: "MISSING_GLYPH",
      glyphs,
      hint: "Sustituye estos caracteres por un gráfico vectorial de Qroma o por símbolos cubiertos por Qroma Symbols para que se vean iguales en cualquier sistema.",
    });
  }
  return warnings;
}
