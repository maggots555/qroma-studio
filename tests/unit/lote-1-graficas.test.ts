import assert from "node:assert/strict";
import test from "node:test";
import { largestRemainderPercents } from "../../src/editor/chartExtras.ts";
import { barChartGeometry } from "../../src/editor/chartGeometry.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { horizontalBarChartGeometry } from "../../src/editor/horizontalBarChart.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { stackedBarGeometry } from "../../src/editor/stackedBarGeometry.ts";

/** Crea una capa gráfica mínima válida para probar precisión y escalas del Lote 1. */
function makeGraphic(overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: "g-lote1",
    name: "Grafica",
    kind: "graphic",
    style: "barChart",
    x: 80,
    y: 80,
    width: 900,
    height: 360,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 20,
    bold: false,
    align: "left",
    color: "#264c5e",
    ink: "#16141a",
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    assetId: null,
    maskId: null,
    enhanced: false,
    reflection: false,
    editable: [],
    ...overrides,
  };
}

/** Envuelve una capa en un documento v1 mínimo válido para validar con `documentSchema`. */
function makeDoc(layer: LayerData) {
  return {
    schemaVersion: 1 as const,
    id: "doc-lote1",
    revision: 0,
    name: "Prueba Lote 1",
    width: 1920,
    height: 1080,
    type: "template" as const,
    source: null,
    createdAt: "2026-12-26T00:00:00.000Z",
    layers: [layer],
  };
}

test("largestRemainderPercents reparte con 0, 1 y 2 decimales sumando exactamente 100", () => {
  assert.deepEqual(largestRemainderPercents([85.5, 14.5]), [86, 14]);
  assert.deepEqual(largestRemainderPercents([85.5, 14.5], 1), [85.5, 14.5]);
  assert.deepEqual(largestRemainderPercents([85.5, 14.5], 2), [85.5, 14.5]);

  // Tres partes iguales deben sumar exactamente 100.0 con 1 decimal y 100.00 con 2 decimales.
  const thirds1 = largestRemainderPercents([1, 1, 1], 1);
  assert.deepEqual(thirds1, [33.4, 33.3, 33.3]);
  assert.equal(Math.round(thirds1.reduce((a, b) => a + b, 0) * 10), 1000);

  const thirds2 = largestRemainderPercents([1, 1, 1], 2);
  assert.deepEqual(thirds2, [33.34, 33.33, 33.33]);
  assert.equal(Math.round(thirds2.reduce((a, b) => a + b, 0) * 100), 10000);

  // Los valores en 0 conservan 0 incluso con decimales.
  assert.deepEqual(largestRemainderPercents([50, 0, 50], 1), [50, 0, 50]);
});

test("donutChartGeometry respeta chartDecimals y chartPercentSpace sin redondear decimales reales", () => {
  const geo = donutChartGeometry(makeGraphic({
    style: "donutChart",
    width: 600,
    height: 360,
    design: {
      chartValues: [85.5, 14.5],
      chartLabels: ["Mujeres", "Hombres"],
      chartShowValues: true,
      chartShowLegend: true,
      chartDecimals: 1,
      chartPercentSpace: true,
    },
  }));
  assert.equal(geo.decimals, 1);
  assert.equal(geo.slices[0].percentText, "85.5\u00a0%");
  assert.equal(geo.slices[1].percentText, "14.5\u00a0%");
  assert.equal(geo.legendItems[0].text, "Mujeres (85.5\u00a0%)");
  assert.equal(geo.legendItems[1].text, "Hombres (14.5\u00a0%)");

  // Sin chartDecimals mantiene el comportamiento previo en enteros.
  const intGeo = donutChartGeometry(makeGraphic({
    style: "donutChart",
    design: { chartValues: [85.5, 14.5], chartShowValues: true },
  }));
  assert.equal(intGeo.slices[0].percentText, "86%");
  assert.equal(intGeo.slices[1].percentText, "14%");
});

test("stackedBarGeometry soporta chartValueMode percent, value y both con sufijo y decimales", () => {
  const baseRows = [
    { label: "Mujeres", values: [39.7, 21.4] },
    { label: "Hombres", values: [18.2, 39.8] },
  ];

  // Modo value muestra las horas reales con sufijo y decimales exactos.
  const valueGeo = stackedBarGeometry(makeGraphic({
    style: "stackedBar",
    width: 1000,
    height: 250,
    design: {
      stackedRows: baseRows,
      chartLabels: ["No remunerado", "Remunerado"],
      chartShowValues: true,
      chartValueMode: "value",
      chartDecimals: 1,
      chartSuffix: " h",
    },
  }));
  assert.equal(valueGeo.rows[0].segments[0].displayText, "39.7 h");
  assert.equal(valueGeo.rows[0].segments[1].displayText, "21.4 h");
  assert.equal(valueGeo.rows[1].segments[0].displayText, "18.2 h");
  assert.equal(valueGeo.rows[1].segments[1].displayText, "39.8 h");

  // Modo both combina valor real y porcentaje entre paréntesis.
  const bothGeo = stackedBarGeometry(makeGraphic({
    style: "stackedBar",
    width: 1000,
    height: 250,
    design: {
      stackedRows: baseRows,
      chartLabels: ["No remunerado", "Remunerado"],
      chartShowValues: true,
      chartValueMode: "both",
      chartDecimals: 1,
      chartSuffix: " h",
    },
  }));
  assert.equal(bothGeo.rows[0].segments[0].displayText, "39.7 h (65.0%)");
  assert.equal(bothGeo.rows[0].segments[1].displayText, "21.4 h (35.0%)");
  assert.equal(bothGeo.rows[0].segments[0].showInlineText, true);

  // Por defecto conserva el modo porcentaje entero previo.
  const defaultGeo = stackedBarGeometry(makeGraphic({
    style: "stackedBar",
    design: { stackedRows: baseRows, chartShowValues: true },
  }));
  assert.equal(defaultGeo.rows[0].segments[0].displayText, "65%");
  assert.equal(defaultGeo.rows[0].segments[1].displayText, "35%");
});

test("barChartGeometry y horizontalBarChartGeometry respetan chartMax explícito sin inflarlo", () => {
  const vertical = barChartGeometry(makeGraphic({
    style: "barChart",
    design: {
      chartValues: [54, 30, 11, 6.6],
      chartShowGrid: true,
      chartShowGridLabels: true,
      chartMax: 100,
      chartSuffix: " %",
    },
  }));
  assert.equal(vertical.gridAxis.scaleMax, 100);
  assert.deepEqual(vertical.gridAxis.ticks.map((t) => t.value), [25, 50, 75, 100]);
  // Con escala fija 0..100, la barra de 54 % debe medir ~54 % de la altura del área útil.
  const ratio = vertical.bars[0].height / vertical.plotHeight;
  assert.ok(ratio > 0.53 && ratio < 0.55, `proporción esperada ~0.54, recibida ${ratio}`);

  const horizontal = horizontalBarChartGeometry(makeGraphic({
    style: "barChart",
    design: {
      chartOrientation: "horizontal",
      chartValues: [42, 20],
      chartShowGrid: true,
      chartShowGridLabels: true,
      chartMax: 100,
    },
  }));
  assert.equal(horizontal.gridAxis.scaleMax, 100);
  assert.deepEqual(horizontal.gridAxis.ticks.map((t) => t.value), [25, 50, 75, 100]);
});

test("documentSchema, patchBadgeDesign, foldDesignFields y sub-esquemas validan chartMax y chartValueMode", () => {
  // Acepta chartMax válido en barChart, chartValueMode en stackedBar y chartDecimals en donutChart.
  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "barChart",
    design: { chartValues: [54, 30], chartMax: 100 },
  }))).success, true);

  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "stackedBar",
    design: { chartValues: [39.7, 21.4], chartValueMode: "both", chartDecimals: 1, chartSuffix: " h" },
  }))).success, true);

  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "donutChart",
    design: { chartValues: [85.5, 14.5], chartDecimals: 1 },
  }))).success, true);

  // Rechaza chartMax menor al dato más alto, menor que chartRefValue o en 0.
  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "barChart",
    design: { chartValues: [54, 30], chartMax: 40 },
  }))).success, false);
  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "barChart",
    design: { chartValues: [54, 30], chartRefValue: 120, chartMax: 100 },
  }))).success, false);
  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "barChart",
    design: { chartValues: [0, 0], chartMax: 0 },
  }))).success, false);

  // Rechaza chartMax en donutChart y chartValueMode en barChart.
  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "donutChart",
    design: { chartValues: [50, 50], chartMax: 100 },
  }))).success, false);
  assert.equal(documentSchema.safeParse(makeDoc(makeGraphic({
    style: "barChart",
    design: { chartValues: [50, 50], chartValueMode: "value" },
  }))).success, false);

  // patchBadgeDesign limpia chartMax y chartValueMode al cambiar de estilo.
  const fromBar = makeGraphic({ style: "barChart", design: { chartValues: [50, 30], chartMax: 100 } });
  assert.equal(patchBadgeDesign(fromBar, { style: "donutChart" })?.chartMax, undefined);

  const fromStacked = makeGraphic({ style: "stackedBar", design: { chartValues: [40, 60], chartValueMode: "both" } });
  assert.equal(patchBadgeDesign(fromStacked, { style: "barChart" })?.chartValueMode, undefined);

  // foldDesignFields normaliza chartMax numérico en string y conserva chartValueMode.
  const folded: Record<string, unknown> = { chartMax: "100", chartValueMode: "both" };
  foldDesignFields(folded);
  assert.equal((folded.design as Record<string, unknown>).chartMax, 100);
  assert.equal((folded.design as Record<string, unknown>).chartValueMode, "both");

  // Sub-esquemas exponen los campos nuevos en los estilos que corresponden.
  assert.ok(designSubSchemaOf("barChart")?.fields.chartMax);
  assert.ok(designSubSchemaOf("donutChart")?.fields.chartDecimals);
  assert.ok(designSubSchemaOf("stackedBar")?.fields.chartValueMode);
  assert.equal(designSubSchemaOf("donutChart")?.fields.chartMax, undefined);
});
