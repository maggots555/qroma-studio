/**
 * Compara colores en el espacio perceptual OKLab para el acuerdo visual de Qroma.
 * Permite que tintes pastel muy claros, sombras oscuras semánticas y tintes/sombras cercanos
 * de la misma familia (por ejemplo tarjetas suaves, texto secundario, distintivos oscuros
 * de alto contraste o la pista de una barra de progreso) acompañen a la paleta sin llenar
 * el informe de avisos, mientras sigue marcando colores ajenos, tonos con otro matiz o
 * tintes/sombras cromáticos frente a una paleta neutra.
 */

type OkLab = { L: number; a: number; b: number };

// Diferencia máxima de luminosidad perceptual (0..1) para aceptar un tinte o sombra del mismo color base.
const maxTintLightnessDiff = 0.22;
// Umbral de croma por debajo del cual un color de la paleta se considera neutro (blanco, negro o gris puro).
const neutralChromaThreshold = 0.02;
// Desviación cromática máxima frente a un neutro puro: acepta grises suaves (#e2e8f0) pero rechaza pasteles verdes/rosas (#dcfce7).
const maxNeutralChromaDiff = 0.022;
// Desviación cromática máxima frente a un color con tono en la paleta (conserva la misma familia sin invadir otro matiz).
const maxChromaticDiff = 0.045;
// Croma mínimo para exigir coincidencia de ángulo de matiz entre dos colores saturados.
const hueCheckMinChroma = 0.04;
// Ángulo máximo en grados entre dos colores saturados para seguir perteneciendo a la misma familia.
const maxHueAngleDeg = 22;
// Luminosidad mínima (0..1) para considerar un candidato como tinte pastel claro (fondos de tarjetas y halos suaves).
const minPastelLightness = 0.86;
// Croma mínimo del color de paleta base para generar tintes pastel (impide que blanco o gris habiliten pasteles cromáticos).
const minPastelReferenceChroma = 0.06;
// Rango de croma permitido en el pastel: exige tinte visible (descarta grises neutros) y evita colores neón saturados.
const minPastelCandidateChroma = 0.012;
const maxPastelCandidateChroma = 0.08;
// Fracción máxima de croma del pastel respecto a su color base (un tinte hacia blanco siempre pierde saturación).
const maxPastelChromaRatio = 0.7;
// Ángulo máximo de matiz para pasteles claros: absorbe el leve desplazamiento en ámbar/naranja sRGB sin mezclar familias vecinas.
const maxPastelHueAngleDeg = 28;
// Rango de luminosidad (0..1) para sombras oscuras semánticas (p. ej. fondos de distintivo #065f46, #92400e, #991b1b).
const minDarkShadeLightness = 0.22;
const maxDarkShadeLightness = 0.56;
// Caída mínima de luminosidad frente al color base para confirmar que se trata realmente de una sombra más oscura.
const minDarkShadeLightnessDrop = 0.14;
// Croma mínimo del color base: exige un color cromático real e impide que blanco, negro o gris habiliten sombras de color.
const minDarkShadeReferenceChroma = 0.06;
// Croma mínimo del candidato: descarta grises carbón neutros y exige matiz visible de la misma familia.
const minDarkShadeCandidateChroma = 0.03;
// Fracción máxima de croma frente al color base: oscurecer hacia negro siempre contiene la saturación.
const maxDarkShadeChromaRatio = 0.9;
// Ángulo máximo de matiz para sombras oscuras: cubre el giro perceptual de ámbar→café oscuro (24°) sin cruzar a rojo (46°).
const maxDarkShadeHueAngleDeg = 26;
// Tintes claros de lectura (p. ej. texto secundario #bcc9d2, #a9bac6 o #cbd5e1 sobre fondo oscuro)
// derivados de un neutro/pizarra oscuro de la paleta (#13202a, #43535e).
const minLightMutedLightness = 0.65;
const maxLightMutedLightness = 0.90;
const minLightMutedLightnessLift = 0.14;
const maxLightMutedReferenceLightness = 0.55;
const minLightMutedRefChroma = 0.003;
const maxLightMutedRefChroma = 0.045;
const minLightMutedCandidateChroma = 0.002;
// Tope estricto (0.028) y L <= 0.90 para aceptar pizarras y piedras de lectura (#bcc9d2, #cbd5e1, #d6d3d1)
// sin confundir pasteles cromáticos de fondo (#dbeafe tiene L=0.932 y C=0.032).
const maxLightMutedCandidateChroma = 0.028;
const maxLightMutedChromaRatio = 1.05;
const maxLightMutedHueAngleDeg = 18;
// Cuando ambos tonos son prácticamente acromáticos (< 0.012), compara cercanía cromática en vez de ángulo.
const achromaticHueBypassChroma = 0.012;
const maxLightMutedChromaDiff = 0.018;

/** Convierte un canal sRGB (0 a 255) a luz lineal (0 a 1). */
function linearChannel(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

/** Convierte un color hexadecimal `#rrggbb` al espacio perceptual OKLab (`L` en 0..1, `a` y `b` en ejes cromáticos). */
export function hexToOkLab(hex: string): OkLab | null {
  const clean = hex.trim();
  if (!/^#[0-9a-f]{6}$/i.test(clean)) return null;
  const numeric = Number.parseInt(clean.slice(1), 16);
  const r = linearChannel((numeric >> 16) & 255);
  const g = linearChannel((numeric >> 8) & 255);
  const b = linearChannel(numeric & 255);

  // Transformación oficial sRGB lineal -> LMS -> OKLab de Björn Ottosson.
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}

/** Calcula la diferencia angular de matiz (en grados, de 0 a 180) entre dos colores OKLab con croma distinto de cero. */
function hueAngleDegrees(candidate: OkLab, reference: OkLab, candidateChroma: number, referenceChroma: number): number {
  const cosine = (candidate.a * reference.a + candidate.b * reference.b) / (candidateChroma * referenceChroma);
  return Math.acos(Math.min(1, Math.max(-1, cosine))) * (180 / Math.PI);
}

/**
 * Indica si `candidate` es un tinte pastel claro derivado de un color cromático `reference`
 * (alta luminosidad hacia blanco, croma suavizado y mismo sector de matiz en OKLab).
 * Rechaza pasteles cruzados de otra familia, grises neutros y tonos oscuros o neón.
 */
function isLightPastelTint(
  candidate: OkLab,
  reference: OkLab,
  candidateChroma: number,
  referenceChroma: number,
): boolean {
  if (candidate.L < minPastelLightness || candidate.L <= reference.L) return false;
  if (referenceChroma < minPastelReferenceChroma) return false;
  if (candidateChroma < minPastelCandidateChroma || candidateChroma > maxPastelCandidateChroma) return false;
  if (candidateChroma >= referenceChroma * maxPastelChromaRatio) return false;
  return hueAngleDegrees(candidate, reference, candidateChroma, referenceChroma) <= maxPastelHueAngleDeg;
}

/**
 * Indica si `candidate` es una sombra oscura semántica derivada de un color cromático `reference`
 * (baja luminosidad hacia negro para lograr alto contraste WCAG, croma contenido y mismo sector de matiz OKLab).
 * Rechaza sombras cruzadas de otra familia, grises carbón neutros, negros puros y tonos más saturados que el base.
 */
function isDarkShadeTint(
  candidate: OkLab,
  reference: OkLab,
  candidateChroma: number,
  referenceChroma: number,
): boolean {
  if (candidate.L < minDarkShadeLightness || candidate.L > maxDarkShadeLightness) return false;
  if (candidate.L > reference.L - minDarkShadeLightnessDrop) return false;
  if (referenceChroma < minDarkShadeReferenceChroma) return false;
  if (candidateChroma < minDarkShadeCandidateChroma) return false;
  if (candidateChroma > referenceChroma * maxDarkShadeChromaRatio) return false;
  return hueAngleDegrees(candidate, reference, candidateChroma, referenceChroma) <= maxDarkShadeHueAngleDeg;
}

/**
 * Indica si `candidate` es un tinte claro apagado de lectura derivado de un neutro o pizarra oscuro
 * de la paleta (por ejemplo `#bcc9d2`, `#a9bac6` o `#cbd5e1` a partir de `#13202a` o `#43535e`).
 * Facilita series que alternan láminas claras y oscuras sin exigir colores extra en `palette.colors`,
 * mientras rechaza grises frente a blancos puros (`referenceChroma === 0`) y tintes cromáticos.
 */
function isLightMutedTint(
  candidate: OkLab,
  reference: OkLab,
  candidateChroma: number,
  referenceChroma: number,
): boolean {
  if (candidate.L < minLightMutedLightness || candidate.L > maxLightMutedLightness) return false;
  if (candidate.L <= reference.L + minLightMutedLightnessLift) return false;
  if (reference.L > maxLightMutedReferenceLightness) return false;
  if (referenceChroma < minLightMutedRefChroma || referenceChroma > maxLightMutedRefChroma) return false;
  if (candidateChroma < minLightMutedCandidateChroma || candidateChroma > maxLightMutedCandidateChroma) return false;
  if (candidateChroma > referenceChroma * maxLightMutedChromaRatio) return false;
  // En tonos casi acromáticos (p. ej. piedra #d6d3d1 frente a #292524), el ángulo de matiz es inestable.
  if (candidateChroma < achromaticHueBypassChroma || referenceChroma < achromaticHueBypassChroma) {
    return Math.hypot(candidate.a - reference.a, candidate.b - reference.b) <= maxLightMutedChromaDiff;
  }
  return hueAngleDegrees(candidate, reference, candidateChroma, referenceChroma) <= maxLightMutedHueAngleDeg;
}

/**
 * Indica si `color` coincide con `allowed` de forma exacta, como tinte/sombra cercano,
 * como tinte pastel claro o como sombra oscura semántica derivada de la misma familia perceptual.
 * Ambos parámetros son cadenas hexadecimales `#rrggbb`.
 */
export function matchesPaletteColor(color: string, allowed: string): boolean {
  if (color.toLowerCase() === allowed.toLowerCase()) return true;
  const candidate = hexToOkLab(color);
  const reference = hexToOkLab(allowed);
  if (!candidate || !reference) return false;

  const chromaDiff = Math.hypot(candidate.a - reference.a, candidate.b - reference.b);
  const referenceChroma = Math.hypot(reference.a, reference.b);
  const candidateChroma = Math.hypot(candidate.a, candidate.b);

  // Acepta tintes pastel muy claros (p. ej. fondos #dbeafe, #ffe4e6, #fef3c7) cuando su color base vive en la paleta.
  if (isLightPastelTint(candidate, reference, candidateChroma, referenceChroma)) return true;

  // Acepta sombras oscuras semánticas (p. ej. insignias #0f3d2e, #065f46, #92400e, #991b1b) derivadas del color base.
  if (isDarkShadeTint(candidate, reference, candidateChroma, referenceChroma)) return true;

  // Acepta tintes claros de lectura (p. ej. #bcc9d2 sobre fondo oscuro) derivados de un pizarra/neutro oscuro de la paleta.
  if (isLightMutedTint(candidate, reference, candidateChroma, referenceChroma)) return true;

  // Rechaza saltos grandes de claridad en tonos no pastel (p. ej. café oscuro frente a crema, o marino frente a blanco).
  if (Math.abs(candidate.L - reference.L) > maxTintLightnessDiff) return false;

  // Frente a un neutro puro (blanco, negro o gris) solo acepta matices neutros muy cercanos, no pasteles de otro color.
  if (referenceChroma < neutralChromaThreshold) {
    return chromaDiff <= maxNeutralChromaDiff;
  }

  if (chromaDiff > maxChromaticDiff) return false;

  // Si ambos colores tienen saturación clara, evita que un azul pase por morado o un rojo por naranja.
  if (candidateChroma >= hueCheckMinChroma && referenceChroma >= hueCheckMinChroma) {
    if (hueAngleDegrees(candidate, reference, candidateChroma, referenceChroma) > maxHueAngleDeg) return false;
  }

  return true;
}

/**
 * Comprueba si `color` encaja en el acuerdo `allowedColors` (coincidencia exacta, tinte/sombra cercano o pastel derivado).
 */
export function matchesPalette(color: string, allowedColors: readonly string[]): boolean {
  return allowedColors.some((allowed) => matchesPaletteColor(color, allowed));
}
