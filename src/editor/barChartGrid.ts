import { formatChartValue, type ChartFormat, type ChartValueFormatOptions } from "./chartExtras";
import { invertChartScaleValue, type ChartScale } from "./chartScale";

/**
 * Cálculo puro de posiciones, rangos "redondos" y números de escala para las líneas guía
 * (`chartShowGrid` y `chartShowGridLabels`) de `barChart`, `groupedBar` y `multiLine`.
 *
 * Se comparte entre `ChartArtwork.tsx`, `HorizontalBarChartArtwork.tsx` y `MultiSeriesArtwork.tsx`
 * para que barras, curvas, líneas de referencia y etiquetas de escala usen exactamente los mismos límites.
 */

/** Fracciones estándar de escala sobre el área útil del gráfico (omite 0 %, donde ya existe la línea base). */
export const defaultBarChartGridFractions = [0.25, 0.5, 0.75, 1] as const;

/** Marca individual de escala asociada a una línea guía (fracción 0..1, valor real y texto formateado). */
export type BarChartGridTick = {
  fraction: number;
  value: number;
  label: string;
};

/** Resultado del cálculo de escala lineal con pasos "redondos" (`1, 2, 2.5, 5, 10 × 10^n`). */
export type NiceLinearScale = {
  min: number;
  max: number;
  step: number;
  /** Valores positivos de las líneas guía por encima de `min` (incluye `max`). */
  values: number[];
};

/** Reserva geométrica compartida por las gráficas con eje numérico cuando `chartShowGridLabels` está activo. */
export type BarChartGridAxis = {
  fontSize: number;
  /** Ancho reservado a la izquierda del área de dibujo en orientación vertical (0 si está apagado o en horizontal). */
  leftPad: number;
  /** Alto reservado debajo del área de dibujo en orientación horizontal (0 si está apagado o en vertical). */
  bottomBand: number;
  /** Límite inferior efectivo del eje numérico (redondeado cuando se activa escala lineal "redonda"). */
  scaleMin: number;
  /** Límite superior efectivo del eje numérico (redondeado cuando se activa escala lineal "redonda"). */
  scaleMax: number;
  /** Etiqueta formateada del límite inferior (`scaleMin`) cuando es mayor que cero (usada en `multiLine`). */
  minLabel?: string;
  ticks: BarChartGridTick[];
};

/** Limpia residuos de coma flotante al sumar múltiplos decimales (ej. `0.2 + 0.1 = 0.30000000000000004`). */
function roundClean(value: number, step: number): number {
  if (!(step > 0)) return value;
  const decimals = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step)) + 2));
  const rounded = Number(value.toFixed(decimals));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Calcula límites y marcas "redondas" para un rango lineal `[minVal, maxVal]`.
 *
 * Evalúa pasos `1, 2, 2.5, 5 × 10^n` cercanos a `range / 4` y escoge el que produce entre
 * 3 y 6 intervalos con el menor espacio sobrante por encima de `maxVal` y debajo de `minVal`.
 * Así evita cifras incómodas como `820.8 h` o `23.7% / 4 = 5.925%`.
 */
export function niceLinearScale(
  minVal: number,
  maxVal: number,
  targetSegments = 4,
  lockMin = false,
): NiceLinearScale {
  const safeMin = Number.isFinite(minVal) ? minVal : 0;
  const safeMax = Number.isFinite(maxVal) ? maxVal : 0;
  const range = safeMax - safeMin;
  if (!(range > 0)) {
    return { min: safeMin, max: safeMax, step: 0, values: [] };
  }

  const baseExp = Math.floor(Math.log10(range / Math.max(1, targetSegments)));
  const mantissas = [1, 2, 2.5, 5] as const;

  let best: NiceLinearScale | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  // Prueba un rango amplio de exponentes adyacentes para encontrar entre 3 y 6 intervalos exactos.
  for (let exp = baseExp - 1; exp <= baseExp + 2; exp += 1) {
    const scale = 10 ** exp;
    for (const mantissa of mantissas) {
      const step = mantissa * scale;
      if (!(step > 0)) continue;
      // Ancla en 0 cuando el mínimo ya es 0, o conserva exactamente `safeMin` cuando `chartMin` fue fijado.
      const niceMin = lockMin ? safeMin : (safeMin <= 0 ? 0 : roundClean(Math.floor(safeMin / step) * step, step));
      const niceMax = lockMin
        ? roundClean(niceMin + Math.ceil((safeMax - niceMin) / step) * step, step)
        : roundClean(Math.ceil(safeMax / step) * step, step);
      const count = Math.round((niceMax - niceMin) / step);
      if (count < 2 || count > 7) continue;

      const wasted = ((niceMax - niceMin) - range) / range;
      const countPenalty = count >= 3 && count <= 5 ? Math.abs(count - targetSegments) * 0.08 : 0.45 + Math.abs(count - targetSegments) * 0.12;
      // Prefiere ligeramente los múltiplos muy legibles (1, 2 y 5) frente a 2.5 en empates cercanos.
      const mantissaPenalty = mantissa === 2.5 ? 0.04 : 0;
      const score = wasted + countPenalty + mantissaPenalty;

      if (score < bestScore) {
        bestScore = score;
        const values: number[] = [];
        for (let i = 1; i <= count; i += 1) {
          values.push(roundClean(niceMin + step * i, step));
        }
        best = { min: niceMin, max: niceMax, step, values };
      }
    }
  }

  if (best) return best;

  // Respaldo seguro para rangos extremos.
  const fallbackStep = range / Math.max(1, targetSegments);
  return {
    min: safeMin,
    max: safeMax,
    step: fallbackStep,
    values: Array.from({ length: targetSegments }, (_, i) => roundClean(safeMin + fallbackStep * (i + 1), fallbackStep)),
  };
}

/**
 * Devuelve las coordenadas en píxeles de las líneas guía horizontales (en vertical)
 * o verticales (en horizontal) para las fracciones indicadas (`0..1`).
 */
export function barChartGridPositions(
  start: number,
  length: number,
  orientation: "vertical" | "horizontal",
  fractions: readonly number[] = defaultBarChartGridFractions,
): number[] {
  if (!(length > 0)) return [];
  return fractions
    .filter((f) => f > 0 && f <= 1)
    .map((fraction) => (orientation === "vertical" ? start + length * (1 - fraction) : start + length * fraction));
}

/** Calcula el tamaño discreto de tipografía para los números de escala de las guías. */
export function barChartGridLabelFontSize(refBoxSize: number, customFontSize?: number): number {
  if (customFontSize !== undefined) {
    return Math.max(8, Math.min(20, Math.round(customFontSize * 0.68)));
  }
  return Math.max(9, Math.min(13, Math.round(refBoxSize * 0.048)));
}

/**
 * Calcula los valores y textos formateados de las líneas guía usando las mismas opciones
 * (`chartFormat`, `chartDecimals`, `chartPrefix`, `chartSuffix`, `chartPercentSpace`) que las series.
 */
export function barChartGridTicks(
  scaleMax: number,
  format: ChartFormat = "number",
  formatOpts?: ChartValueFormatOptions,
  fractions: readonly number[] = defaultBarChartGridFractions,
  scale: ChartScale = "linear",
  scaleMin = 0,
): BarChartGridTick[] {
  if (!(scaleMax > scaleMin)) return [];
  return fractions
    .filter((f) => f > 0 && f <= 1)
    .map((fraction) => {
      const value = invertChartScaleValue(fraction, scaleMin, scaleMax, scale);
      // En escala log10(1+x), ajusta valores a menos de 2 % de una potencia de 10 (9 → 10, 99 → 100, 999 → 1k) para etiquetas limpias.
      let cleanValue = value;
      if (formatOpts?.decimals === undefined) {
        if (scale === "log" && value >= 8) {
          const power = 10 ** Math.round(Math.log10(value + 1));
          cleanValue = Math.abs((value + 1) / power - 1) < 0.02 ? power : Math.round(value);
        } else {
          cleanValue = Math.round(value * 100) / 100;
        }
      }
      return {
        fraction,
        value: cleanValue,
        label: formatChartValue(cleanValue, format, formatOpts),
      };
    });
}

/** Límite superior de marcas generadas con `chartTickStep` manual para evitar rejillas ilegibles. */
const maxManualTicks = 12;

/**
 * Calcula pasos limpios (`1, 2, 2.5, 5 × 10^n`) dentro de `[minVal, maxVal]` cuando `lockMax`
 * impide inflar el techo (p. ej. `0..650` elige paso `200` → `200, 400, 600` en vez de `162.5, 487.5`).
 */
export function niceStepTicksWithin(minVal: number, maxVal: number, targetSegments = 4): number[] {
  const span = maxVal - minVal;
  if (!(span > 0)) return [];
  const baseExp = Math.floor(Math.log10(span / Math.max(1, targetSegments)));
  const mantissas = [1, 2, 2.5, 5] as const;
  let bestStep = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let exp = baseExp - 1; exp <= baseExp + 1; exp += 1) {
    const scale = 10 ** exp;
    for (const mantissa of mantissas) {
      const step = mantissa * scale;
      if (!(step > 0)) continue;
      const count = Math.floor((span + step * 1e-9) / step);
      if (count < 2 || count > 6) continue;
      const remainderRatio = Math.abs(span - count * step) / span;
      // Favorece divisores exactos del rango y un conteo cercano a 3–5 marcas limpias.
      const countPenalty = Math.abs(count - targetSegments) * 0.1;
      const mantissaPenalty = mantissa === 2.5 ? 0.04 : 0;
      const score = remainderRatio * 1.4 + countPenalty + mantissaPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestStep = step;
      }
    }
  }
  if (!(bestStep > 0)) return [];
  const values: number[] = [];
  const maxSteps = Math.floor((span + bestStep * 1e-9) / bestStep);
  for (let i = 1; i <= maxSteps; i += 1) {
    const v = roundClean(minVal + bestStep * i, bestStep);
    if (v > minVal && v <= maxVal + bestStep * 1e-9) values.push(Math.min(maxVal, v));
  }
  return values;
}

/**
 * Calcula los valores de marca en `[minVal, maxVal]` usando un paso explícito (`chartTickStep`),
 * limitado a `maxManualTicks` para evitar saturar el eje en rangos enormes con pasos pequeños.
 */
export function explicitStepTicks(minVal: number, maxVal: number, step: number): number[] {
  const span = maxVal - minVal;
  if (!(span > 0) || !(step > 0) || !Number.isFinite(step)) return [];
  const totalCount = Math.floor((span + step * 1e-9) / step);
  const stride = totalCount > maxManualTicks ? Math.ceil(totalCount / maxManualTicks) : 1;
  const effectiveStep = step * stride;
  const count = Math.min(maxManualTicks, Math.floor((span + effectiveStep * 1e-9) / effectiveStep));
  const values: number[] = [];
  for (let i = 1; i <= count; i += 1) {
    const v = roundClean(minVal + effectiveStep * i, effectiveStep);
    if (v > minVal && v <= maxVal + effectiveStep * 1e-9) values.push(Math.min(maxVal, v));
  }
  return values;
}

/**
 * Calcula los límites efectivos (`scaleMin`/`scaleMax`), las marcas de escala "redondas"
 * y el margen exacto (`leftPad` en vertical, `bottomBand` en horizontal) para evitar cualquier colisión.
 */
export function barChartGridAxisReserve(params: {
  showLabels: boolean;
  scaleMax: number;
  scaleMin?: number;
  format: ChartFormat;
  formatOpts?: ChartValueFormatOptions;
  orientation: "vertical" | "horizontal";
  width: number;
  height: number;
  customFontSize?: number;
  scale?: ChartScale;
  /** Cuando es `true` en escala lineal, redondea límites y pasos a múltiplos limpios (`1, 2, 2.5, 5 × 10^n`). */
  useNiceScale?: boolean;
  /** Cuando es `true`, respeta exactamente `scaleMin` sin bajarlo con el redondeo automático (p. ej. `chartMin: 50`). */
  lockMin?: boolean;
  /** Cuando es `true`, respeta exactamente `scaleMax` sin inflarlo con el redondeo automático (p. ej. `chartMax: 100`). */
  lockMax?: boolean;
  /** Paso explícito opcional entre marcas del eje lineal (`design.chartTickStep`). */
  tickStep?: number;
  measureWidth: (text: string, size: number, bold?: boolean) => number;
}): BarChartGridAxis {
  const scaleMode = params.scale ?? "linear";
  const rawMin = params.scaleMin ?? 0;
  const rawMax = params.scaleMax;

  if (!(rawMax > rawMin)) {
    return { fontSize: 0, leftPad: 0, bottomBand: 0, scaleMin: rawMin, scaleMax: rawMax, ticks: [] };
  }

  // Determina límites redondeados cuando corresponde (solo en escala lineal y sin techo fijado manualmente por `chartMax`).
  const hasExplicitStep = Boolean(params.tickStep && params.tickStep > 0 && scaleMode === "linear");
  const shouldNice = Boolean(params.useNiceScale && !params.lockMax && !hasExplicitStep && scaleMode === "linear");
  const nice = shouldNice ? niceLinearScale(rawMin, rawMax, 4, Boolean(params.lockMin)) : null;
  const effMin = nice ? nice.min : rawMin;
  const effMax = nice ? nice.max : rawMax;
  const span = effMax - effMin;

  // Cuando el paso es explícito o el techo está bloqueado (`chartMax`), elige marcas redondas dentro de `[effMin, effMax]`.
  const lockedStepValues = hasExplicitStep
    ? explicitStepTicks(effMin, effMax, params.tickStep!)
    : (params.useNiceScale && params.lockMax && scaleMode === "linear")
      ? niceStepTicksWithin(effMin, effMax)
      : null;
  const customValues = nice ? nice.values : (lockedStepValues?.length ? lockedStepValues : null);

  if (!params.showLabels) {
    const hiddenTicks = customValues && span > 0
      ? customValues.map((val) => ({ fraction: (val - effMin) / span, value: val, label: "" }))
      : [];
    return { fontSize: 0, leftPad: 0, bottomBand: 0, scaleMin: effMin, scaleMax: effMax, ticks: hiddenTicks };
  }

  const refSize = params.orientation === "vertical" ? params.height : Math.min(params.width, params.height * 1.4);
  const fontSize = barChartGridLabelFontSize(refSize, params.customFontSize);
  const rawFormatOpts = params.formatOpts;
  const formatTick = (value: number, opts = rawFormatOpts) => formatChartValue(value, params.format, opts);
  const rawNiceLabels = customValues && span > 0 ? customValues.map((value) => formatTick(value)) : [];
  const rawMinLabel = effMin > 0 ? formatTick(effMin) : undefined;
  // Si `chartDecimals: 0` redondea dos marcas vecinas al mismo texto (ej. `1.5k` y `2k` → `"2k"`),
  // usa formato automático en los ticks para que el eje nunca muestre etiquetas repetidas.
  const allNiceLabels = rawMinLabel ? [rawMinLabel, ...rawNiceLabels] : rawNiceLabels;
  const hasDuplicateTickLabel = customValues !== null
    && rawFormatOpts?.decimals !== undefined
    && new Set(allNiceLabels).size < allNiceLabels.length;
  const axisFormatOpts = hasDuplicateTickLabel
    ? { ...rawFormatOpts, decimals: undefined }
    : rawFormatOpts;

  const ticks = customValues && span > 0
    ? customValues.map((value) => ({
      fraction: (value - effMin) / span,
      value,
      label: formatTick(value, axisFormatOpts),
    }))
    : barChartGridTicks(effMax, params.format, params.formatOpts, defaultBarChartGridFractions, scaleMode, effMin);

  if (!ticks.length) {
    return { fontSize: 0, leftPad: 0, bottomBand: 0, scaleMin: effMin, scaleMax: effMax, ticks: [] };
  }

  const minLabel = effMin > 0 ? formatTick(effMin, axisFormatOpts) : undefined;

  if (params.orientation === "vertical") {
    const candidateLabels = minLabel ? [minLabel, ...ticks.map((t) => t.label)] : ticks.map((t) => t.label);
    const widest = Math.max(...candidateLabels.map((text) => params.measureWidth(text, fontSize, false)), 0);
    // Acota la columna de escala al 24 % del ancho para no aplastar las barras ni las curvas en cajas muy angostas.
    const leftPad = Math.min(Math.round(params.width * 0.24), Math.max(24, Math.ceil(widest + 10)));
    return { fontSize, leftPad, bottomBand: 0, scaleMin: effMin, scaleMax: effMax, minLabel, ticks };
  }
  const bottomBand = Math.round(fontSize * 1.4) + 6;
  return { fontSize, leftPad: 0, bottomBand, scaleMin: effMin, scaleMax: effMax, minLabel, ticks };
}
