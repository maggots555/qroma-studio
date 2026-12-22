import { hexToOkLab } from "./colorHarmony";
import { paletteColorLimits, type PaletteAgreement, type TemplateDocument } from "./model";
import { contrastRatio } from "./readability";

/**
 * Extracción determinista de colores dominantes y generación de paletas armónicas en OKLab
 * a partir de las fotografías del diseño.
 *
 * Corre 100 % en el navegador y en Node sin dependencias externas: cuantiza los píxeles visibles,
 * separa tonos distintos en el espacio perceptual OKLab y construye un acuerdo visual listo
 * para Qroma (fondo legible, tinta con alto contraste WCAG y acentos extraídos de las fotos).
 */

type OkLab = { L: number; a: number; b: number };
type PixelSample = { data: Uint8ClampedArray; width: number; height: number };

/** Plan puro de estado para el botón «Sugerir desde fotos» del panel de acuerdo visual. */
export type PhotoPalettePlan = {
  /** Muestra el botón cuando el diseño tiene al menos una capa de foto con imagen asignada. */
  visible: boolean;
  /** Lista única de `assetId` de las fotos visibles disponibles para analizar. */
  photoAssetIds: string[];
};

// Umbral mínimo de opacidad alfa (0..255) para incluir un píxel en el análisis de color.
const minOpaqueAlpha = 128;
// Tamaño de celda de cuantización por canal RGB (16 -> 16×16×16 = 4096 cubos posibles).
const bucketStep = 16;
// Distancia perceptual en OKLab para fusionar cubos vecinos de un mismo sujeto con luz/sombra.
const clusterMergeGap = 0.11;
// Distancia perceptual mínima en OKLab entre dos colores dominantes seleccionados.
const primaryOkLabGap = 0.15;
const relaxedOkLabGap = 0.09;

/** Convierte un componente lineal (0..1) a sRGB comprimido (0..255). */
function srgbByte(linear: number): number {
  const clamped = Math.min(1, Math.max(0, linear));
  const encoded = clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * (clamped ** (1 / 2.4)) - 0.055;
  return Math.min(255, Math.max(0, Math.round(encoded * 255)));
}

/** Convierte una tripleta RGB (0..255) a hexadecimal `#rrggbb` en minúsculas. */
function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (value: number) => Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Convierte un color del espacio perceptual OKLab de vuelta a `#rrggbb` en gama sRGB. */
export function okLabToHex({ L, a, b }: OkLab): string {
  // Inversa oficial OKLab -> LMS -> sRGB lineal de Björn Ottosson.
  const lPrime = L + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = L - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = lPrime * lPrime * lPrime;
  const m = mPrime * mPrime * mPrime;
  const s = sPrime * sPrime * sPrime;
  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return rgbToHex(srgbByte(r), srgbByte(g), srgbByte(bl));
}

/** Calcula la distancia euclidiana perceptual entre dos colores en OKLab. */
function okLabDistance(left: OkLab, right: OkLab): number {
  return Math.hypot(left.L - right.L, left.a - right.a, left.b - right.b);
}

/**
 * Extrae hasta `maxColors` colores dominantes en formato `#rrggbb` desde una muestra RGBA.
 * Ignora píxeles transparentes, pondera la presencia junto con la riqueza cromática y garantiza
 * separación perceptual en OKLab para devolver una muestra variada y representativa de la foto.
 */
export function extractDominantColors(sample: PixelSample, maxColors = 4): string[] {
  if (!(sample.width > 0) || !(sample.height > 0) || maxColors < 1) return [];
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>();
  const data = sample.data;

  for (let offset = 0; offset + 3 < data.length; offset += 4) {
    if ((data[offset + 3] ?? 0) < minOpaqueAlpha) continue;
    const r = data[offset] ?? 0;
    const g = data[offset + 1] ?? 0;
    const b = data[offset + 2] ?? 0;
    const key = (Math.floor(r / bucketStep) << 8) | (Math.floor(g / bucketStep) << 4) | Math.floor(b / bucketStep);
    const entry = buckets.get(key);
    if (entry) {
      entry.r += r;
      entry.g += g;
      entry.b += b;
      entry.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  if (!buckets.size) return [];

  // 1. Convierte cada cubo RGB a su centroide en OKLab antes de agrupar variaciones de luz/sombra.
  const rawBuckets: Array<{ r: number; g: number; b: number; count: number; lab: OkLab; chroma: number }> = [];
  for (const entry of buckets.values()) {
    const hex = rgbToHex(entry.r / entry.count, entry.g / entry.count, entry.b / entry.count);
    const lab = hexToOkLab(hex);
    if (!lab) continue;
    rawBuckets.push({
      r: entry.r,
      g: entry.g,
      b: entry.b,
      count: entry.count,
      lab,
      chroma: Math.hypot(lab.a, lab.b),
    });
  }
  // Procesa primero los núcleos más poblados y cromáticos para evitar que un fondo gris absorba bordes de color.
  rawBuckets.sort((left, right) =>
    right.count * (1 + right.chroma * 6) - left.count * (1 + left.chroma * 6)
    || right.count - left.count,
  );

  // 2. Fusiona cubos perceptualmente cercanos en OKLab para reunir pétalos, piel o telas con degradado de luz.
  const clusters: Array<{ r: number; g: number; b: number; count: number; lab: OkLab }> = [];
  for (const bucket of rawBuckets) {
    let bestCluster: (typeof clusters)[number] | null = null;
    let bestGap = clusterMergeGap;
    for (const cluster of clusters) {
      const gap = okLabDistance(cluster.lab, bucket.lab);
      if (gap < bestGap) {
        bestGap = gap;
        bestCluster = cluster;
      }
    }
    if (bestCluster) {
      bestCluster.r += bucket.r;
      bestCluster.g += bucket.g;
      bestCluster.b += bucket.b;
      bestCluster.count += bucket.count;
      const mergedHex = rgbToHex(
        bestCluster.r / bestCluster.count,
        bestCluster.g / bestCluster.count,
        bestCluster.b / bestCluster.count,
      );
      const mergedLab = hexToOkLab(mergedHex);
      if (mergedLab) bestCluster.lab = mergedLab;
    } else {
      clusters.push({ r: bucket.r, g: bucket.g, b: bucket.b, count: bucket.count, lab: bucket.lab });
    }
  }

  // 3. Puntúa cada cluster combinando masa real y riqueza cromática (evita que paredes grises opaquen al sujeto).
  const candidates: Array<{ hex: string; lab: OkLab; chroma: number; count: number; score: number }> = [];
  for (const cluster of clusters) {
    const hex = rgbToHex(cluster.r / cluster.count, cluster.g / cluster.count, cluster.b / cluster.count);
    const lab = hexToOkLab(hex);
    if (!lab) continue;
    const chroma = Math.hypot(lab.a, lab.b);
    const chromaWeight = chroma < 0.025 ? 0.45 : 1 + chroma * 14;
    const lightnessWeight = lab.L > 0.14 && lab.L < 0.94 ? 1.15 : 0.75;
    const score = cluster.count * chromaWeight * lightnessWeight;
    candidates.push({ hex, lab, chroma, count: cluster.count, score });
  }

  candidates.sort((left, right) => right.score - left.score || right.count - left.count || left.hex.localeCompare(right.hex));

  const picked: Array<{ hex: string; lab: OkLab }> = [];
  for (const minGap of [primaryOkLabGap, relaxedOkLabGap]) {
    for (const candidate of candidates) {
      if (picked.length >= maxColors) break;
      if (picked.some((chosen) => chosen.hex === candidate.hex || okLabDistance(chosen.lab, candidate.lab) < minGap)) {
        continue;
      }
      picked.push({ hex: candidate.hex, lab: candidate.lab });
    }
    if (picked.length >= maxColors) break;
  }

  return picked.map((item) => item.hex);
}

/** Convierte un `#rrggbb` a `{ r, g, b }` y devuelve el contraste WCAG contra otro color hex. */
function hexContrast(first: string, second: string): number {
  const parse = (hex: string) => ({
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  });
  return contrastRatio(parse(first), parse(second));
}

/** Genera un tinte armónico conservando el ángulo de matiz del color base en OKLab. */
function tintedVariant(base: OkLab, targetL: number, maxChroma: number): string {
  const chroma = Math.hypot(base.a, base.b);
  if (chroma < 0.005) return okLabToHex({ L: targetL, a: 0, b: 0 });
  const scale = Math.min(1, maxChroma / chroma);
  return okLabToHex({ L: targetL, a: base.a * scale, b: base.b * scale });
}

/**
 * Construye un acuerdo visual completo de Qroma (fondo claro cálido/armónico, tinta oscura legible,
 * hasta 3 acentos reales extraídos de las fotos y un pastel de apoyo) garantizando contraste WCAG >= 7:1
 * entre el fondo y la tinta principal. Devuelve `null` si no recibe ningún color hexadecimal válido.
 */
export function buildHarmonyPaletteFromColors(
  dominantHexes: readonly string[],
  fonts: PaletteAgreement["fonts"] = ["Arial"],
): PaletteAgreement | null {
  const parsed: Array<{ hex: string; lab: OkLab; chroma: number }> = [];
  for (const raw of dominantHexes) {
    const normalized = raw.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(normalized)) continue;
    const lab = hexToOkLab(normalized);
    if (!lab) continue;
    if (parsed.some((entry) => entry.hex === normalized)) continue;
    parsed.push({ hex: normalized, lab, chroma: Math.hypot(lab.a, lab.b) });
  }
  if (!parsed.length) return null;

  // El color con mayor riqueza cromática orienta la temperatura del papel y de la tinta.
  const chromatic = [...parsed].sort((left, right) => right.chroma - left.chroma);
  const anchor = chromatic[0]!;

  // 1. Fondo claro armonizado con la temperatura de la foto (papel suave de alta legibilidad).
  const background = tintedVariant(anchor.lab, 0.965, 0.016);
  // 2. Tinta profunda armonizada con el mismo matiz; baja luminosidad hasta superar contraste 7:1.
  let ink = tintedVariant(anchor.lab, 0.24, 0.028);
  if (hexContrast(ink, background) < 7) {
    ink = tintedVariant(anchor.lab, 0.18, 0.018);
  }
  if (hexContrast(ink, background) < 7) {
    ink = "#111827";
  }

  const colors: string[] = [background, ink];
  const pushUnique = (hex: string, minGap = 0.09) => {
    const lower = hex.toLowerCase();
    if (colors.length >= 6 || colors.includes(lower)) return;
    const lab = hexToOkLab(lower);
    if (!lab) return;
    if (colors.some((existing) => {
      const existingLab = hexToOkLab(existing);
      return existingLab ? okLabDistance(existingLab, lab) < minGap : false;
    })) return;
    colors.push(lower);
  };

  // 3. Acentos extraídos directamente de las fotos (evitando tonos casi blancos o casi negros ya cubiertos).
  const accentOrder = [...parsed].sort((left, right) => {
    const score = (entry: { lab: OkLab; chroma: number }) =>
      entry.chroma * 2 + (entry.lab.L >= 0.3 && entry.lab.L <= 0.78 ? 0.35 : 0);
    return score(right) - score(left);
  });
  for (const accent of accentOrder) {
    if (colors.length >= 5) break;
    pushUnique(accent.hex, 0.12);
  }

  // 4. Pastel suave de apoyo para tarjetas o distintivos derivado del acento principal.
  if (anchor.chroma >= 0.04 && colors.length < 6) {
    pushUnique(tintedVariant(anchor.lab, 0.9, 0.045), 0.05);
  }

  // Respaldo por si las fotos eran completamente monocromas: conserva al menos el mínimo del contrato (2 colores).
  if (colors.length < paletteColorLimits.min) {
    colors.push(colors.includes("#111111") ? "#ffffff" : "#111111");
  }

  const chosenFonts = fonts.filter((font, index) => fonts.indexOf(font) === index).slice(0, 2);
  return {
    colors: colors.slice(0, paletteColorLimits.max),
    fonts: chosenFonts.length ? chosenFonts : ["Arial"],
  };
}

/**
 * Planifica si el panel de acuerdo visual puede ofrecer la creación automática de paleta
 * a partir de las fotografías visibles del documento abierto.
 */
export function planPhotoPalette(doc: Pick<TemplateDocument, "layers">): PhotoPalettePlan {
  const seen = new Set<string>();
  const photoAssetIds: string[] = [];
  for (const item of doc.layers) {
    if (!item.visible || item.opacity === 0 || item.kind !== "photo" || !item.assetId) continue;
    if (seen.has(item.assetId)) continue;
    seen.add(item.assetId);
    photoAssetIds.push(item.assetId);
  }
  return { visible: photoAssetIds.length > 0, photoAssetIds };
}
