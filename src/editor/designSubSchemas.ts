import {
  chartAffixMaxLength,
  chartDecimalsLimits,
  chartFontSizeLimits,
  chartFormats,
  chartLabelMaxLength,
  chartRefLabelMaxLength,
  chartSeriesMaxItems,
  donutCenterSubtextMaxLength,
  donutCenterTextMaxLength,
} from "./chartExtras";
import { chartLimits } from "./chartGeometry";
import { cornerRadiusLimits } from "./cornerRadius";
import { designLimits } from "./designs";
import { motionSpeedLimits } from "./documentMotion";
import { donutThicknessLimits } from "./donutChartGeometry";
import { groupMotionEntrances, groupMotionIdles, groupMotionStaggers } from "./groupMotion";
import { motionExits, motionStepLimits } from "./motionRules";
import { pictogramDensityLimits, pictogramShapes } from "./pictogramChartGeometry";
import { qrCornerLimits, qrDotStyles, qrLogoFits, qrLogoSafeMaxPercent, qrLogoShapes, qrLogoSizeLimits } from "./qrCodeGeometry";
import { QR_MAX_BYTES, QR_MAX_BYTES_H } from "./qrVersionSpecs";
import { tableColumnAligns, tableLimits } from "./tableGeometry";
import { timelineLayouts, timelineLimits, timelineOrientations } from "./timelineGeometry";

/**
 * Fichas estructuradas de sub-esquema para estilos paramétricos (`table`, `timeline`, gráficas y `qrCode`).
 *
 * Todas las cotas y listas permitidas se leen directamente de los módulos fuente (`tableGeometry`,
 * `timelineGeometry`, `chartExtras`, `chartGeometry`, `designs`, `donutChartGeometry`,
 * `pictogramChartGeometry`, `qrCodeGeometry`, `qrVersionSpecs` y `cornerRadius`) para que el
 * catálogo (`qroma_catalogo` y `agentCatalog`), la CLI, el chat BYOK y el validador Zod compartan
 * una única fuente de verdad sin duplicar números.
 */

/** Estructura pública de una ficha de sub-esquema devuelta en `recurso`, `recursos` y `esquema`. */
export type DesignSubSchema = {
  /** Campo anidado principal dentro de `set.design` cuando existe (ej. `tableData` o `timelineItems`). */
  field?: string;
  /** Propiedades admitidas y su tipo/rango resumido. */
  fields: Record<string, string>;
  /** Campos de la propia capa (fuera de `design`) que también controlan el dibujo. */
  layerFields?: Record<string, string>;
  /** Aclaración breve sobre restricciones frecuentes (ej. campos exclusivos de otro estilo). */
  note?: string;
};

// Rango legible de series y etiquetas compartido por las cinco gráficas paramétricas.
const chartSeriesRange = `2..${chartSeriesMaxItems}`;
const chartLabelRange = `1..${chartSeriesMaxItems} textos (máx. ${chartLabelMaxLength} car.)`;
const chartFontRange = `número ${chartFontSizeLimits.min}..${chartFontSizeLimits.max} px`;
const chartFormatValues = chartFormats.join(" | ");
const affixRange = `texto (máx. ${chartAffixMaxLength} car.)`;
const refLabelRange = `texto (máx. ${chartRefLabelMaxLength} car.)`;
const cornerRadiusRange = `número ${cornerRadiusLimits.min}..${cornerRadiusLimits.max} px (usa ${cornerRadiusLimits.max} para pastillas)`;
const frameCutRange = `number? (${designLimits.frameCut.min}..${designLimits.frameCut.max} %)`;
const chartRefValueRange = `number? (${chartLimits.minValue}..${chartLimits.maxValue})`;
const strokeRange = `number? (${designLimits.stroke.min}..${designLimits.stroke.max} %)`;
const angleRange = `number? (${designLimits.angle.min}..${designLimits.angle.max}°)`;
const donutThicknessRange = `number? (${donutThicknessLimits.min}..${donutThicknessLimits.max} %)`;
const pictogramDensityRange = `int? (${pictogramDensityLimits.min}..${pictogramDensityLimits.max} íconos totales)`;

/**
 * Catálogo único de sub-esquemas para estilos paramétricos complejos.
 * Lo consultan `resourcePreview.ts` (en `recurso`/`recursos`), `compactCatalog.ts` (en `esquema`
 * compacto) y las pruebas unitarias para evitar divergencias con el contrato Zod.
 */
export const parametricDesignSubSchemas: Record<string, DesignSubSchema> = {
  table: {
    field: "tableData",
    fields: {
      headers: `string[] (${tableLimits.minCols}..${tableLimits.maxCols}, máx. ${tableLimits.headerMaxLength} car.)`,
      rows: `string[][] (${tableLimits.minRows}..${tableLimits.maxRows} filas, igual # de celdas, máx. ${tableLimits.cellMaxLength} car.)`,
      columnWidths: `number[]? (pesos >0..${tableLimits.maxColWeight})`,
      columnAligns: `Array<${tableColumnAligns.join(" | ")}>?`,
      columnBold: "boolean[]?",
      columnFonts: "string[]? (fuentes del catálogo)",
      badges: `Array<{ match (máx. ${tableLimits.badgeMatchMaxLength} car.), color (#rrggbb), ink? (#rrggbb) }>? (máx. ${tableLimits.maxBadges})`,
      cellStyles: `Array<{ row (0..${tableLimits.maxRows - 1}), col (0..${tableLimits.maxCols - 1}), color? (#rrggbb), ink? (#rrggbb), bold?: boolean }>?`,
      zebra: "boolean? (defecto true)",
      autoRowHeight: "boolean? (reparte alturas según renglones envueltos y saltos \\n)",
      verticalAlign: "top | middle | bottom (defecto middle)",
      headerInk: "#rrggbb? (defecto contraste automático)",
      highlightColumn: `int? (0..${tableLimits.maxCols - 1})`,
      highlightRow: `int? (0..${tableLimits.maxRows - 1})`,
    },
    layerFields: {
      font: "fuente del catálogo (fíjala para evitar PALETTE_FONT)",
      color: "encabezado (#rrggbb)",
      "design.endColor": "fondo de filas (#rrggbb)",
      "design.trackColor": "líneas divisorias (#rrggbb)",
      "design.chartLabelColor": "texto de celdas (#rrggbb)",
      "design.chartFontSize": chartFontRange,
      "design.cornerRadius": cornerRadiusRange,
    },
  },
  timeline: {
    field: "timelineItems",
    fields: {
      date: `string (obligatorio, máx. ${timelineLimits.dateMaxLength} car.)`,
      title: `string (obligatorio, máx. ${timelineLimits.titleMaxLength} car.)`,
      detail: `string? (máx. ${timelineLimits.detailMaxLength} car.)`,
      color: "#rrggbb?",
    },
    layerFields: {
      "design.timelineItems": `${timelineLimits.minItems}..${timelineLimits.maxItems} hitos`,
      "design.timelineOrientation": timelineOrientations.join(" | "),
      "design.timelineLayout": `${timelineLayouts.join(" | ")} (en horizontal)`,
      "design.timelineNumbered": "boolean? (nodos 1, 2, 3…)",
      "design.trackColor": "eje guía (#rrggbb)",
      "design.chartLabelColor": "color de textos (#rrggbb)",
      "design.chartFontSize": chartFontRange,
    },
  },
  barChart: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0)`,
      chartOrientation: "vertical | horizontal",
      chartColors: `string[]? (${chartSeriesRange} hex)`,
      chartLabels: chartLabelRange,
      chartValueLabels: `string[]? (${chartLabelRange}; reemplaza la cifra visible sin alterar la escala)`,
      chartShowValues: "boolean?",
      chartShowGrid: "boolean?",
      chartShowGridLabels: "boolean?",
      chartFormat: chartFormatValues,
      chartScale: "linear | log (log10(1+x))",
      chartMax: "number? (límite superior explícito del eje; >= dato más alto)",
      chartTickStep: "number? (paso explícito entre marcas del eje lineal, ej. 100 o 200)",
      chartCallouts: "Array<{ index (0..11), label (máx. 28 car.), color?: #rrggbb, side?: auto|top|bottom|left|right }>? (1..6)",
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartPrefix: affixRange,
      chartSuffix: affixRange,
      chartRefValue: chartRefValueRange,
      chartRefLabel: refLabelRange,
      chartRefColor: "#rrggbb?",
      chartHighlightIndex: `int? (0..${chartSeriesMaxItems - 1})`,
      patternFill: "boolean? (rayado diagonal)",
      frameCut: frameCutRange,
      chartLabelColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "pistas/guías (#rrggbb)",
    },
    note: "chartShowLegend solo se admite en donutChart, stackedBar, groupedBar y multiLine.",
  },
  groupedBar: {
    fields: {
      chartSeries: "Array<{ label (máx. 24 car.), values: number[] (2..12), color?: #rrggbb }> (2..6 series comparativas)",
      chartLabels: chartLabelRange,
      chartScale: "linear | log (log10(1+x))",
      chartTickStep: "number? (paso explícito entre marcas del eje lineal)",
      chartFormat: chartFormatValues,
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartPrefix: affixRange,
      chartSuffix: affixRange,
      chartShowValues: "boolean?",
      chartShowGrid: "boolean?",
      chartShowGridLabels: "boolean?",
      chartShowLegend: "boolean? (defecto true)",
      chartRefValue: chartRefValueRange,
      chartRefLabel: refLabelRange,
      chartRefColor: "#rrggbb?",
      frameCut: frameCutRange,
      chartLabelColor: "#rrggbb?",
      chartLegendColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "guías y base (#rrggbb)",
    },
  },
  sparkline: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0)`,
      chartXValues: `number[]? (misma longitud, estrictamente crecientes)`,
      chartColors: `string[]? (${chartSeriesRange} hex por nodo)`,
      chartLabels: chartLabelRange,
      chartValueLabels: `string[]? (${chartLabelRange}; reemplaza la cifra visible sin alterar la escala)`,
      chartShowArea: "boolean?",
      chartShowDots: "boolean?",
      chartSmooth: "boolean?",
      chartShowValues: "boolean?",
      chartShowPeaks: "boolean? (máximo y mínimo)",
      chartFormat: chartFormatValues,
      chartScale: "linear | log (log10(1+x))",
      chartMin: "number? (límite inferior explícito del eje Y; <= mínimo de la serie)",
      chartCallouts: "Array<{ index (0..11), label (máx. 28 car.), color?: #rrggbb, side?: auto|top|bottom|left|right }>? (1..6)",
      chartPercentSpace: "boolean?",
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartPrefix: affixRange,
      chartSuffix: affixRange,
      chartRefValue: chartRefValueRange,
      chartRefLabel: refLabelRange,
      chartRefColor: "#rrggbb?",
      chartHighlightIndex: `int? (0..${chartSeriesMaxItems - 1})`,
      stroke: strokeRange,
      chartLabelColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "guías (#rrggbb)",
    },
    note: "chartShowLegend solo se admite en donutChart, stackedBar, groupedBar y multiLine.",
  },
  multiLine: {
    fields: {
      chartSeries: "Array<{ label (máx. 24 car.), values: number[] (2..12), color?: #rrggbb }> (2..6 series comparativas)",
      chartLabels: chartLabelRange,
      chartXValues: "number[]? (misma longitud, estrictamente crecientes)",
      chartScale: "linear | log (log10(1+x))",
      chartMin: "number? (límite inferior explícito del eje Y; <= mínimo de las series)",
      chartTickStep: "number? (paso explícito entre marcas del eje lineal)",
      chartCallouts: "Array<{ index (0..11), label (máx. 28 car.), seriesIndex?: 0..5, color?: #rrggbb, side?: auto|top|bottom|left|right }>? (1..6)",
      chartFormat: chartFormatValues,
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartShowGrid: "boolean?",
      chartShowGridLabels: "boolean?",
      chartShowLegend: "boolean? (defecto true)",
      chartShowDots: "boolean?",
      chartSmooth: "boolean?",
      stroke: strokeRange,
      chartRefValue: chartRefValueRange,
      chartRefLabel: refLabelRange,
      chartRefColor: "#rrggbb?",
      chartLabelColor: "#rrggbb?",
      chartLegendColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "guías (#rrggbb)",
    },
  },
  donutChart: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0)`,
      chartColors: `string[]? (${chartSeriesRange} hex por sector)`,
      chartLabels: chartLabelRange,
      chartShowValues: "boolean? (% exactos que suman 100 %)",
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max}; decimales fijos en porcentajes de dona)`,
      chartShowLegend: "boolean? (leyenda horizontal adaptativa)",
      chartPercentSpace: "boolean?",
      chartCenterText: `texto? (máx. ${donutCenterTextMaxLength} car.)`,
      chartCenterSubtext: `texto? (máx. ${donutCenterSubtextMaxLength} car.)`,
      chartHighlightIndex: `int? (0..${chartSeriesMaxItems - 1})`,
      arcThickness: donutThicknessRange,
      angle: angleRange,
      chartLabelColor: "#rrggbb?",
      chartLegendColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "pista y escalones (#rrggbb)",
    },
  },
  stackedBar: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0)`,
      stackedRows: "Array<{ label (máx. 24 car.), values: number[] }> (2..8 filas comparativas, fuerza horizontal)",
      chartOrientation: "vertical | horizontal",
      chartColors: `string[]? (${chartSeriesRange} hex)`,
      chartLabels: chartLabelRange,
      chartShowValues: "boolean?",
      chartValueMode: "percent | value | both (defecto percent; combina con chartFormat/chartDecimals/chartPrefix/chartSuffix)",
      chartFormat: chartFormatValues,
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartPrefix: affixRange,
      chartSuffix: affixRange,
      chartShowLegend: "boolean? (defecto true cuando hay chartLabels)",
      chartPercentSpace: "boolean?",
      chartHighlightIndex: `int? (0..${chartSeriesMaxItems - 1})`,
      frameCut: frameCutRange,
      chartLabelColor: "#rrggbb?",
      chartLegendColor: "#rrggbb?",
      chartFontSize: chartFontRange,
    },
    note: "Con stackedRows comparte una sola leyenda inferior (sin % por fila) y oculta orientación vertical.",
  },
  pictogramChart: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0)`,
      density: pictogramDensityRange,
      pictogramShape: pictogramShapes.join(" | "),
      chartColors: `string[]? (${chartSeriesRange} hex)`,
      chartLabels: chartLabelRange,
      chartShowValues: "boolean?",
      chartPercentSpace: "boolean?",
      chartLegendColor: "#rrggbb?",
      trackColor: "íconos inactivos (#rrggbb)",
    },
    note: "No acepta chartShowLegend (solo donutChart, stackedBar, groupedBar y multiLine).",
  },
  funnelChart: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0)`,
      chartColors: `string[]? (${chartSeriesRange} hex por etapa)`,
      chartLabels: chartLabelRange,
      chartValueLabels: `string[]? (${chartLabelRange})`,
      chartShowValues: "boolean? (muestra valor y % de retención entre pasos)",
      chartFormat: chartFormatValues,
      chartScale: "linear | log (log10(1+x))",
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartPrefix: affixRange,
      chartSuffix: affixRange,
      chartPercentSpace: "boolean?",
      chartHighlightIndex: `int? (0..${chartSeriesMaxItems - 1})`,
      chartLabelColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "pastilla de retención entre pasos (#rrggbb)",
      frameCut: "number? (espacio vertical relativo entre etapas)",
    },
  },
  progressRing: {
    fields: {
      progress: "number? (0..100 %, defecto 68.5)",
      arcThickness: "number? (8..60 %, defecto 22)",
      angle: angleRange,
      gradientFill: "boolean? (degradado de color a endColor)",
      endColor: "#rrggbb?",
      chartCenterText: `texto? (máx. ${donutCenterTextMaxLength} car.; defecto porcentaje)`,
      chartCenterSubtext: `texto? (máx. ${donutCenterSubtextMaxLength} car.)`,
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartPercentSpace: "boolean?",
      chartShowValues: "boolean? (muestra el porcentaje restante bajo el centro)",
      chartLabels: "string[]? (si se usa chartShowValues, el segundo texto etiqueta el resto)",
      chartLabelColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "pista circular de fondo (#rrggbb)",
    },
  },
  waffleChart: {
    fields: {
      chartValues: `number[] (${chartSeriesRange}, >= 0; si no suma 100 se normaliza a 100 celdas y emite WAFFLE_NORMALIZED [info])`,
      chartColors: `string[]? (${chartSeriesRange} hex por categoría)`,
      chartLabels: chartLabelRange,
      chartShowValues: "boolean? (muestra % exactos en la leyenda)",
      chartShowLegend: "boolean? (defecto true cuando hay etiquetas o valores)",
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max}; decimales en leyenda)`,
      chartPercentSpace: "boolean?",
      chartHighlightIndex: `int? (0..${chartSeriesMaxItems - 1})`,
      frameCut: "number? (redondeo de cada celda 0..50 %, defecto 22)",
      chartLabelColor: "#rrggbb?",
      chartLegendColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "color de fondo / segunda serie (#rrggbb)",
    },
  },
  dumbbellChart: {
    fields: {
      chartSeries: "Array<{ label (máx. 24 car.), values: number[] (2..12), color?: #rrggbb }> (2 series a comparar)",
      chartLabels: chartLabelRange,
      chartShowValues: "boolean? (muestra extremos y Δ de brecha)",
      chartShowGrid: "boolean?",
      chartShowGridLabels: "boolean?",
      chartShowLegend: "boolean? (defecto true)",
      chartMin: "number? (límite inferior explícito del eje X; si es 0 el primer tick visible es el siguiente paso, si es > 0 se imprime)",
      chartTickStep: "number? (paso explícito entre marcas del eje lineal)",
      chartFormat: chartFormatValues,
      chartDecimals: `int? (${chartDecimalsLimits.min}..${chartDecimalsLimits.max})`,
      chartCompact: "boolean? (defecto true; false usa miles completos '1,000')",
      chartPrefix: affixRange,
      chartSuffix: affixRange,
      chartPercentSpace: "boolean?",
      chartLabelColor: "#rrggbb?",
      chartLegendColor: "#rrggbb?",
      chartFontSize: chartFontRange,
      trackColor: "puente horizontal de brecha y guías (#rrggbb)",
    },
  },
  qrCode: {
    fields: {
      qrDotStyle: qrDotStyles.join(" | "),
      qrLogoAssetId: `string? (activa nivel H hasta ${QR_MAX_BYTES_H} B UTF-8)`,
      qrLogoShape: qrLogoShapes.join(" | "),
      qrLogoFit: qrLogoFits.join(" | "),
      qrLogoSize: `number? (${qrLogoSizeLimits.min}..${qrLogoSizeLimits.max} %, seguro <= ${qrLogoSafeMaxPercent} %)`,
      frameCut: `number? (${qrCornerLimits.min}..${qrCornerLimits.max} %)`,
      trackColor: "fondo con zona de silencio (#rrggbb)",
    },
    layerFields: {
      text: `URL o contenido (nivel M hasta ${QR_MAX_BYTES} B UTF-8 sin logo)`,
      color: "módulos oscuros (#rrggbb)",
    },
  },
  backgroundAurora: {
    fields: {
      middleColor: "#rrggbb? (halo secundario)",
      endColor: "#rrggbb? (halo principal más luminoso)",
      angle: `${angleRange} (defecto 45°; gira en sentido horario: 0° endColor abajo-derecha, 45° abajo, 90° abajo-izquierda, 180° arriba-izquierda, 270° arriba-derecha)`,
      balance: "number? (10..90 %, defecto 55 %; difusión y alcance de los halos)",
    },
    layerFields: {
      color: "color base del lienzo (#rrggbb)",
    },
    note: "Para evitar LOW_CONTRAST, gira angle para alejar el foco de endColor de textos con color similar.",
  },
};

/**
 * Devuelve la ficha estructurada de sub-esquema de un estilo paramétrico, o `undefined` si ese estilo
 * no tiene campos compuestos especiales.
 */
export function designSubSchemaOf(styleId: string): DesignSubSchema | undefined {
  return parametricDesignSubSchemas[styleId];
}

/**
 * Resumen compacto de los sub-esquemas anidados más complejos (`tableData`, `timelineItems` y reglas
 * frecuentes de gráficas) para exponer dentro de `esquema` con `compacto: true` sin inflar la respuesta.
 */
export function compactDesignSubSchemas() {
  return {
    tableData: {
      ...parametricDesignSubSchemas.table.fields,
    },
    timelineItems: {
      ...parametricDesignSubSchemas.timeline.fields,
      count: `${timelineLimits.minItems}..${timelineLimits.maxItems}`,
    },
    chartRules: {
      valuesCount: chartSeriesRange,
      labelMaxLength: chartLabelMaxLength,
      chartShowLegendOn: "donutChart | stackedBar | groupedBar | multiLine",
      cornerRadiusMaxPx: cornerRadiusLimits.max,
    },
    groupMotion: {
      entrance: groupMotionEntrances.join(" | "),
      stagger: groupMotionStaggers.join(" | "),
      idle: groupMotionIdles.join(" | "),
      exit: motionExits.join(" | "),
      step: `int? (${motionStepLimits.min}..${motionStepLimits.max})`,
      speed: `number? (${motionSpeedLimits.min}..${motionSpeedLimits.max})`,
      note: "Sin drawStroke, marquee, emphasis, camera, dataReveal, countUp, textReveal ni progressSync; no incluir capa background.",
    },
    textHeightHint: "alto ≈ líneas × fontSize × leading × 1.08",
  };
}
