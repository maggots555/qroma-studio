import assert from "node:assert/strict";
import test from "node:test";
import { barChartGridAxisReserve, niceLinearScale } from "../../src/editor/barChartGrid.ts";
import { barChartGeometry } from "../../src/editor/chartGeometry.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { horizontalBarChartGeometry } from "../../src/editor/horizontalBarChart.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { groupedBarGeometry, multiLineGeometry } from "../../src/editor/multiSeriesChart.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { sparklineGeometry } from "../../src/editor/sparklineGeometry.ts";

/** Crea una capa gráfica mínima válida para probar ticks redondos y `chartMin`. */
function makeGraphic(overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: "g-nice",
    name: "Grafica",
    kind: "graphic",
    style: "barChart",
    x: 80,
    y: 80,
    width: 800,
    height: 320,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 20,
    bold: false,
    align: "left",
    color: "#147D75",
    ink: "#13202A",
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

/** Envuelve una o varias capas en un documento v1 válido para pasar por `documentSchema`. */
function wrapDoc(layers: LayerData[]) {
  return {
    schemaVersion: 1,
    id: "doc-nice",
    name: "Escala redonda",
    type: "template",
    source: null,
    revision: 1,
    width: 1920,
    height: 1080,
    layers,
  };
}

test("niceLinearScale produce límites y pasos limpios en series reales", () => {
  const fullHours = niceLinearScale(0, 3283);
  assert.equal(fullHours.min, 0);
  assert.equal(fullHours.max, 4000);
  assert.equal(fullHours.step, 1000);
  assert.deepEqual(fullHours.values, [1000, 2000, 3000, 4000]);

  const zoomedHours = niceLinearScale(1000, 3283);
  assert.equal(zoomedHours.min, 1000);
  assert.equal(zoomedHours.max, 3500);
  assert.equal(zoomedHours.step, 500);
  assert.deepEqual(zoomedHours.values, [1500, 2000, 2500, 3000, 3500]);

  const uk = niceLinearScale(0, 23.7);
  assert.equal(uk.min, 0);
  assert.equal(uk.max, 25);
  assert.deepEqual(uk.values, [5, 10, 15, 20, 25]);

  const imf = niceLinearScale(0, 60);
  assert.equal(imf.min, 0);
  assert.equal(imf.max, 60);
  assert.deepEqual(imf.values, [20, 40, 60]);

  const thousand = niceLinearScale(0, 1000);
  assert.deepEqual(thousand.values, [250, 500, 750, 1000]);

  const flat = niceLinearScale(50, 50);
  assert.deepEqual(flat.values, []);
});

test("barChart, horizontalBarChart y groupedBar comparten techo redondo entre barras y guías", () => {
  const vertical = barChartGeometry(
    makeGraphic({ design: { chartValues: [60, 40, 26], chartShowGridLabels: true, chartSuffix: "%" } }),
  );
  assert.equal(vertical.gridAxis.scaleMax, 60);
  assert.deepEqual(vertical.gridAxis.ticks.map((t) => t.label), ["20%", "40%", "60%"]);

  const horizontal = horizontalBarChartGeometry(
    makeGraphic({
      design: {
        chartValues: [75, 16, 7, 0.2],
        chartOrientation: "horizontal",
        chartShowGridLabels: true,
        chartSuffix: " a",
      },
    }),
  );
  assert.equal(horizontal.gridAxis.scaleMax, 80);
  assert.deepEqual(horizontal.gridAxis.ticks.map((t) => t.label), ["20 a", "40 a", "60 a", "80 a"]);

  const grouped = groupedBarGeometry(
    makeGraphic({
      style: "groupedBar",
      design: {
        chartSeries: [
          { label: "1871", values: [23.7, 1.1] },
          { label: "2011", values: [8.3, 12.2] },
        ],
        chartShowGridLabels: true,
        chartSuffix: "%",
      },
    }),
  );
  assert.equal(grouped.gridAxis.scaleMax, 25);
  assert.deepEqual(grouped.gridAxis.ticks.map((t) => t.label), ["5%", "10%", "15%", "20%", "25%"]);
  // La barra de 23.7 en techo 25 debe quedar ligeramente por debajo del borde superior del área útil.
  const barTop = grouped.groups[0].bars[0].y;
  assert.ok(barTop > grouped.plotY + 4);
});

test("multiLine y sparkline soportan chartMin, minLabel y mayor separación vertical", () => {
  const hoursSeries = [
    { label: "EE. UU.", values: [2964, 2998, 1987, 1828], color: "#13202A" },
    { label: "Reino Unido", values: [2951, 2611, 1979, 1691], color: "#147D75" },
    { label: "Francia", values: [2999, 2945, 1957, 1553], color: "#D99B26" },
    { label: "Alemania", values: [3283, 2934, 2316, 1341], color: "#D94E3B" },
  ];

  const fromZero = multiLineGeometry(
    makeGraphic({
      style: "multiLine",
      width: 1158,
      height: 262,
      design: {
        chartSeries: hoursSeries,
        chartXValues: [1870, 1900, 1950, 2000],
        chartShowGridLabels: true,
        chartSuffix: " h",
      },
    }),
  );
  assert.equal(fromZero.gridAxis.scaleMin, 0);
  assert.equal(fromZero.gridAxis.scaleMax, 4000);
  assert.deepEqual(fromZero.gridAxis.ticks.map((t) => t.label), ["1k h", "2k h", "3k h", "4k h"]);
  assert.equal(fromZero.gridAxis.minLabel, undefined);

  const zoomed = multiLineGeometry(
    makeGraphic({
      style: "multiLine",
      width: 1158,
      height: 262,
      design: {
        chartSeries: hoursSeries,
        chartXValues: [1870, 1900, 1950, 2000],
        chartMin: 1000,
        chartShowGridLabels: true,
        chartSuffix: " h",
      },
    }),
  );
  assert.equal(zoomed.gridAxis.scaleMin, 1000);
  assert.equal(zoomed.gridAxis.scaleMax, 3500);
  assert.equal(zoomed.gridAxis.minLabel, "1k h");
  assert.deepEqual(zoomed.gridAxis.ticks.map((t) => t.label), ["1.5k h", "2k h", "2.5k h", "3k h", "3.5k h"]);

  // Con chartMin: 1000, la distancia vertical entre EE. UU. (1828) y Alemania (1341) en 2000 es mucho mayor.
  const gapZero = Math.abs(fromZero.lines[3].points[3].y - fromZero.lines[0].points[3].y);
  const gapZoomed = Math.abs(zoomed.lines[3].points[3].y - zoomed.lines[0].points[3].y);
  assert.ok(gapZoomed > gapZero * 1.4, `Esperaba mayor separación (${gapZoomed} > ${gapZero * 1.4})`);

  // En sparkline, chartMin: 0 fuerza que la base arranque en 0 en vez del mínimo de la serie (50).
  const autoSpark = sparklineGeometry(makeGraphic({ style: "sparkline", design: { chartValues: [50, 75, 100] } }));
  const zeroSpark = sparklineGeometry(makeGraphic({ style: "sparkline", design: { chartValues: [50, 75, 100], chartMin: 0 } }));
  assert.ok(zeroSpark.points[0].y < autoSpark.points[0].y - 30);

  // El reserva de eje contempla minLabel en modo vertical.
  const axis = barChartGridAxisReserve({
    showLabels: true,
    scaleMin: 1000,
    scaleMax: 3283,
    format: "number",
    formatOpts: { suffix: " h" },
    orientation: "vertical",
    width: 600,
    height: 240,
    useNiceScale: true,
    measureWidth: (text, size) => text.length * size * 0.6,
  });
  assert.equal(axis.minLabel, "1k h");
  assert.ok(axis.leftPad >= 24);
  // Incluso con `chartDecimals: 0`, el eje no repite etiquetas (evita `2k h, 2k h, 3k h, 3k h`).
  const axisDedup = barChartGridAxisReserve({
    showLabels: true,
    scaleMin: 1000,
    scaleMax: 3283,
    format: "number",
    formatOpts: { decimals: 0, suffix: " h" },
    orientation: "vertical",
    width: 600,
    height: 240,
    useNiceScale: true,
    measureWidth: (text, size) => text.length * size * 0.6,
  });
  assert.equal(axisDedup.minLabel, "1k h");
  assert.deepEqual(axisDedup.ticks.map((t) => t.label), ["1.5k h", "2k h", "2.5k h", "3k h", "3.5k h"]);
});

test("documentSchema, recetas y sub-esquemas validan y limpian chartMin", () => {
  const validMulti = makeGraphic({
    style: "multiLine",
    design: {
      chartSeries: [
        { label: "A", values: [1341, 2000, 3283] },
        { label: "B", values: [1500, 1800, 2200] },
      ],
      chartMin: 1000,
    },
  });
  assert.equal(documentSchema.safeParse(wrapDoc([validMulti])).success, true);

  // Rechaza chartMin mayor que el dato mínimo de la serie.
  const tooHigh = makeGraphic({
    style: "multiLine",
    design: {
      chartSeries: [
        { label: "A", values: [1341, 2000, 3283] },
        { label: "B", values: [1500, 1800, 2200] },
      ],
      chartMin: 1500,
    },
  });
  const tooHighResult = documentSchema.safeParse(wrapDoc([tooHigh]));
  assert.equal(tooHighResult.success, false);
  assert.match(tooHighResult.error.message, /1341/);

  // Rechaza chartMin en barras (`barChart` y `groupedBar`).
  const onBar = makeGraphic({
    style: "barChart",
    design: { chartValues: [10, 20, 30], chartMin: 5 },
  });
  assert.equal(documentSchema.safeParse(wrapDoc([onBar])).success, false);

  const onGrouped = makeGraphic({
    style: "groupedBar",
    design: {
      chartSeries: [
        { label: "A", values: [10, 20] },
        { label: "B", values: [15, 25] },
      ],
      chartMin: 5,
    },
  });
  assert.equal(documentSchema.safeParse(wrapDoc([onGrouped])).success, false);

  // Al cambiar multiLine a groupedBar, patchBadgeDesign elimina chartMin.
  const cleaned = patchBadgeDesign(validMulti, { style: "groupedBar" });
  assert.equal(cleaned?.chartMin, undefined);

  // Las recetas normalizan chartMin cuando llega como texto numérico.
  const folded: Record<string, unknown> = { design: { chartMin: "1000" } };
  foldDesignFields(folded);
  assert.equal((folded.design as Record<string, unknown>).chartMin, 1000);

  // Sub-esquemas exponen chartMin solo en sparkline y multiLine.
  assert.ok(designSubSchemaOf("multiLine")?.fields.chartMin);
  assert.ok(designSubSchemaOf("sparkline")?.fields.chartMin);
  assert.equal(designSubSchemaOf("groupedBar")?.fields.chartMin, undefined);
});
