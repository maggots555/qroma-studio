/**
 * Compara colores en el espacio perceptual OKLab para el acuerdo visual de Qroma.
 * Permite que tintes pastel muy claros, tintes y sombras cercanos de la misma familia
 * (por ejemplo tarjetas suaves, texto secundario o la pista de una barra de progreso)
 * acompañen a la paleta sin llenar el informe de avisos, mientras sigue marcando colores
 * ajenos, tonos con otro matiz o pasteles cromáticos frente a una paleta neutra.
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
 * Indica si `color` coincide con `allowed` de forma exacta, como tinte/sombra cercano
 * o como tinte pastel claro derivado de la misma familia perceptual.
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
