/**
 * Detector puro de colisión vertical entre acentos/ascendentes y descendentes de renglones consecutivos
 * (`LINE_GLYPH_COLLISION`, `severity: "info"`).
 *
 * Muy útil en español con fuentes display condensadas (como `Anton`, `Barlow Condensed` o `Bangers`)
 * donde un interlineado muy apretado (`leading < 1.05`) provoca que la tilde de `ÁÉÍÓÚÑÜ` en el
 * renglón inferior toque o se fusione con el renglón superior.
 */

/** Aviso informativo cuando dos renglones consecutivos quedan verticalmente demasiado pegados. */
export type LineGlyphCollisionWarning = {
  layer: string;
  index: number;
  code: "LINE_GLYPH_COLLISION";
  severity: "info";
  /** Número de renglón inferior (desde 1) cuyo acento o ascendente se acerca al renglón anterior. */
  line: number;
  /** Pareja de renglones consecutivos (superior e inferior) involucrados. */
  pair: [string, string];
  /** Separación estimada en píxeles (negativa cuando los glifos se tocan o cruzan). */
  gapPx: number;
  /** Interlineado actual usado al dibujar la capa. */
  currentLeading: number;
  /** Interlineado mínimo recomendado redondeado a pasos limpios de `0.05`. */
  recommendedLeading: number;
  /** Sugerencia clara en español lista para mostrar en el inspector o en `qroma_medir`. */
  hint: string;
};

/** Contexto tipográfico mínimo necesario para estimar la separación real entre renglones. */
export type LineGlyphTypography = {
  font: string;
  fontSize: number;
  leading: number;
};

// Familias display condensadas o de cómic con mayúsculas acentuadas altas que chocan antes con leading < 1.05.
const tallDisplayFonts = new Set(["Anton", "Barlow Condensed", "Bangers"]);
// Mayúsculas con diacrítico superior pronunciado (tildes, eñe, diéresis) frecuentes en español y portugués.
const uppercaseAccentPattern = /[ÁÉÍÓÚÑÜÀÈÌÒÙÂÊÎÔÛÃÕ]/u;
// Minúsculas acentuadas o signos invertidos con alcance vertical alto.
const tallLowerAccentPattern = /[áéíóúñüàèìòùâêîôûãõ¡¿]/u;
// Descendentes que ocupan espacio real bajo la línea base del renglón superior.
const descenderPattern = /[gjpqy,;]/u;
// Aire mínimo recomendado (en múltiplos de fontSize) para evitar que los trazos parezcan pegados.
const minSafeAirRatio = 0.04;

/** Redondea a una décima para reportes limpios en JSON. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Redondea a centésimas para mostrar `leading` sin residuos de punto flotante. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Evalúa pares de renglones consecutivos y emite `LINE_GLYPH_COLLISION` cuando el `leading`
 * es demasiado corto para los acentos y descendentes reales presentes en el texto.
 */
export function lineGlyphCollisionWarnings(
  layer: string,
  index: number,
  lines: readonly { text: string }[],
  typography?: LineGlyphTypography,
): LineGlyphCollisionWarning[] {
  if (!typography || lines.length < 2) return [];
  const { font, fontSize, leading } = typography;
  if (!(fontSize > 0) || !Number.isFinite(leading)) return [];
  // Un interlineado holgado (>= 1.25) rara vez produce colisiones en ninguna fuente del catálogo.
  if (leading >= 1.25) return [];

  const isTallDisplay = tallDisplayFonts.has(font);
  const warnings: LineGlyphCollisionWarning[] = [];

  for (let i = 0; i < lines.length - 1; i += 1) {
    const upper = lines[i].text.trim();
    const lower = lines[i + 1].text.trim();
    if (!upper || !lower) continue;

    // Estima cuánto se extiende hacia arriba la tinta del renglón inferior (calibrado para no generar
    // falsos positivos con el interlineado base 1.04× de Qroma en fuentes de cuerpo como Bricolage o Inter).
    const hasUpperAccent = uppercaseAccentPattern.test(lower);
    const hasLowerAccent = tallLowerAccentPattern.test(lower);
    const lowerAscent = hasUpperAccent
      ? (isTallDisplay ? 1.07 : 0.98)
      : hasLowerAccent
        ? (isTallDisplay ? 0.90 : 0.78)
        : (isTallDisplay ? 0.84 : 0.72);

    // Estima cuánto baja el renglón superior por debajo de su línea base.
    const hasDescender = descenderPattern.test(upper);
    const isAllCapsUpper = upper === upper.toUpperCase() && /[A-ZÁÉÍÓÚÑÜ]/u.test(upper);
    const upperDescent = hasDescender ? 0.21 : isAllCapsUpper ? 0.02 : 0.06;

    const minSpacing = lowerAscent + upperDescent;
    const rawGapRatio = leading - minSpacing;
    // Solo avisa cuando no alcanza el aire mínimo cómodo (4 % del cuerpo tipográfico).
    if (rawGapRatio >= minSafeAirRatio) continue;

    const recommendedLeading = Math.min(2.5, Math.ceil((minSpacing + minSafeAirRatio + 0.02) * 20) / 20);
    const gapPx = round1(rawGapRatio * fontSize);
    const reason = hasUpperAccent
      ? "los acentos en mayúsculas"
      : hasDescender
        ? "los descendentes"
        : "la altura de los glifos";

    warnings.push({
      layer,
      index,
      code: "LINE_GLYPH_COLLISION",
      severity: "info",
      line: i + 1,
      pair: [upper, lower],
      gapPx,
      currentLeading: round2(leading),
      recommendedLeading,
      hint: `Con interlineado ${round2(leading)}× ${reason} entre renglones quedan muy pegados (${gapPx} px). Sube design.leading a ≥ ${recommendedLeading}.`,
    });
  }

  return warnings;
}
