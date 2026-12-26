/**
 * Límites numéricos compartidos para las series de las gráficas paramétricas (`barChart`,
 * `sparkline`, `donutChart`, `stackedBar` y `pictogramChart`).
 *
 * Vive en su propio módulo sin dependencias para evitar ciclos de importación entre
 * `chartGeometry.ts`, `chartExtras.ts` y `stackedBarRows.ts`.
 */
export const chartLimits = {
  minItems: 2,
  maxItems: 12,
  minValue: 0,
  maxValue: 1_000_000,
} as const;
