/**
 * Agrupación de avisos de paleta (`PALETTE_COLOR` / `PALETTE_FONT`) originados en capas `shared`
 * de una serie de varias láminas.
 *
 * Evita que una sola capa común (por ejemplo un encabezado o pie en `#6f5960`) repita el mismo
 * aviso informativo diez veces y tape los hallazgos propios de cada lámina. Los avisos individuales
 * solo se agrupan cuando se miden dos o más láminas, la capa proviene de `shared` y el mismo par
 * `(code, layer, value)` aparece en al menos dos láminas distintas.
 */

/** Forma mínima de un aviso de medición necesaria para detectar repeticiones de paleta. */
export type SeriesWarningLike = {
  code?: string;
  severity?: string;
  layer?: string;
  value?: string;
};

/** Aviso informativo agrupado que resume una misma discrepancia de paleta en varias láminas. */
export type SharedPaletteWarning = {
  code: "PALETTE_COLOR" | "PALETTE_FONT";
  severity: "info";
  layer: string;
  value: string;
  /** Cantidad de láminas donde se repitió este aviso exacto. */
  count: number;
  /** Números humanos de lámina (desde 1) donde apareció el aviso. */
  slides: number[];
  /** Indica explícitamente que el aviso proviene de una capa común (`shared`). */
  shared: true;
};

/** Entrada mínima por lámina para agrupar avisos repetidos de capas comunes. */
export type SeriesSlideWarningsEntry<TWarning> = {
  /** Número humano de la lámina (desde 1). */
  index: number;
  warnings: TWarning[];
};

const groupedPaletteCodes = new Set(["PALETTE_COLOR", "PALETTE_FONT"]);

/** Construye una clave estable para comparar avisos idénticos entre distintas láminas. */
function paletteWarningKey(warning: SeriesWarningLike): string | null {
  if (!warning.code || !groupedPaletteCodes.has(warning.code)) return null;
  if (typeof warning.layer !== "string" || !warning.layer) return null;
  if (typeof warning.value !== "string" || !warning.value) return null;
  return `${warning.code}\0${warning.layer}\0${warning.value.toLowerCase()}`;
}

/**
 * Extrae hacia `sharedWarnings` los avisos `PALETTE_COLOR` / `PALETTE_FONT` de capas `shared`
 * que se repiten en dos o más láminas de la serie, devolviendo los arreglos filtrados por lámina.
 *
 * Cuando solo se mide una lámina o una capa no pertenece a `shared`, sus avisos permanecen
 * intactos dentro de la lámina original para no alterar flujos puntuales ni pruebas existentes.
 */
export function groupSharedPaletteWarnings<TWarning extends SeriesWarningLike>(
  slides: readonly SeriesSlideWarningsEntry<TWarning>[],
  sharedLayerNames: ReadonlySet<string>,
): {
  slides: SeriesSlideWarningsEntry<TWarning>[];
  sharedWarnings: SharedPaletteWarning[];
} {
  // Con menos de dos láminas o sin capas compartidas no hay nada que agrupar.
  if (slides.length < 2 || sharedLayerNames.size === 0) {
    return {
      slides: slides.map((entry) => ({ ...entry, warnings: [...entry.warnings] })),
      sharedWarnings: [],
    };
  }

  // Registra en qué láminas distintas aparece cada aviso de paleta de una capa compartida.
  const occurrences = new Map<string, {
    code: "PALETTE_COLOR" | "PALETTE_FONT";
    layer: string;
    value: string;
    slides: number[];
  }>();

  for (const slide of slides) {
    const seenInSlide = new Set<string>();
    for (const warning of slide.warnings) {
      const key = paletteWarningKey(warning);
      if (!key || !sharedLayerNames.has(warning.layer!) || seenInSlide.has(key)) continue;
      seenInSlide.add(key);
      const current = occurrences.get(key);
      if (current) {
        current.slides.push(slide.index);
      } else {
        occurrences.set(key, {
          code: warning.code as "PALETTE_COLOR" | "PALETTE_FONT",
          layer: warning.layer!,
          value: warning.value!,
          slides: [slide.index],
        });
      }
    }
  }

  // Solo agrupa avisos que realmente se repitieron en dos o más láminas distintas.
  const groupedKeys = new Set<string>();
  const sharedWarnings: SharedPaletteWarning[] = [];
  for (const [key, entry] of occurrences) {
    if (entry.slides.length < 2) continue;
    groupedKeys.add(key);
    sharedWarnings.push({
      code: entry.code,
      severity: "info",
      layer: entry.layer,
      value: entry.value,
      count: entry.slides.length,
      slides: entry.slides,
      shared: true,
    });
  }

  if (groupedKeys.size === 0) {
    return {
      slides: slides.map((entry) => ({ ...entry, warnings: [...entry.warnings] })),
      sharedWarnings: [],
    };
  }

  // Quita de cada lámina únicamente los avisos que ya pasaron al resumen común.
  const filteredSlides = slides.map((slide) => ({
    ...slide,
    warnings: slide.warnings.filter((warning) => {
      const key = paletteWarningKey(warning);
      return !key || !groupedKeys.has(key);
    }),
  }));

  return { slides: filteredSlides, sharedWarnings };
}
