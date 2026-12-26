import assert from "node:assert/strict";
import test from "node:test";
import { barChartGridTicks } from "../../src/editor/barChartGrid";
import { barChartGeometry } from "../../src/editor/chartGeometry";
import { invertChartScaleValue, normalizeChartScaleValue } from "../../src/editor/chartScale";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { horizontalBarChartGeometry } from "../../src/editor/horizontalBarChart";
import { documentSchema, type LayerData } from "../../src/editor/model";
import { sparklineGeometry } from "../../src/editor/sparklineGeometry";
import { selectVisibleSparklineXLabels } from "../../src/editor/sparklineScale";

/** Construye una capa gráfica mínima válida para pruebas de Tanda 4. */
function makeGraphicLayer(overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: "g-tanda-4",
    name: "Gráfica",
    kind: "graphic",
    style: "barChart",
    x: 40,
    y: 40,
    width: 640,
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
    color: "#1b8a7e",
    ink: "#0f172a",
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

test("chartScale normaliza e invierte log10(1+x) sin NaN ni -Infinity en cero", () => {
  assert.equal(normalizeChartScaleValue(0, 0, 1000, "log"), 0);
  assert.equal(normalizeChartScaleValue(1000, 0, 1000, "log"), 1);
  // En escala logarítmica, 10 ocupa ~1/3 de [0, 1000] en vez de 1/100.
  const tenLog = normalizeChartScaleValue(10, 0, 1000, "log");
  assert.ok(tenLog > 0.3 && tenLog < 0.4, `Esperaba ~0.347, obtuve ${tenLog}`);
  const hundredLog = normalizeChartScaleValue(100, 0, 1000, "log");
  assert.ok(hundredLog > 0.63 && hundredLog < 0.7, `Esperaba ~0.668, obtuve ${hundredLog}`);

  // Inversión exacta para etiquetas de las guías.
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const raw = invertChartScaleValue(frac, 0, 10_000, "log");
    const back = normalizeChartScaleValue(raw, 0, 10_000, "log");
    assert.ok(Math.abs(back - frac) < 1e-6);
  }

  // Las marcas de cuadrícula de escala log crecen exponencialmente.
  const logTicks = barChartGridTicks(10_000, "number", undefined, [0.25, 0.5, 0.75, 1], "log");
  assert.equal(logTicks.length, 4);
  assert.ok(logTicks[0].value < 12 && logTicks[0].value > 5);
  assert.ok(logTicks[1].value < 110 && logTicks[1].value > 80);
  assert.ok(logTicks[2].value < 1050 && logTicks[2].value > 950);
  assert.equal(logTicks[3].value, 10_000);
});

test("barChart (vertical y horizontal) y sparkline aplican chartScale: 'log' y validan contrato", () => {
  const values = [1, 10, 100, 1000, 10_000];
  const linBars = barChartGeometry(makeGraphicLayer({ design: { chartValues: values, chartScale: "linear" } }));
  const logBars = barChartGeometry(makeGraphicLayer({ design: { chartValues: values, chartScale: "log", chartShowGridLabels: true } }));

  // En lineal, 100 es casi plano (<= 10 px); en logarítmica mide alrededor de la mitad de la gráfica.
  assert.ok(linBars.bars[2].height < 12);
  assert.ok(logBars.bars[2].height > logBars.bars[4].height * 0.45);
  assert.ok(logBars.gridAxis.ticks[1].value < 110);

  const logHoriz = horizontalBarChartGeometry(
    makeGraphicLayer({ design: { chartValues: values, chartOrientation: "horizontal", chartScale: "log", chartShowGridLabels: true } }),
  );
  assert.ok(logHoriz.bars[2].width > logHoriz.bars[4].width * 0.45);

  const logSpark = sparklineGeometry(makeGraphicLayer({ style: "sparkline", design: { chartValues: values, chartScale: "log" } }));
  const linSpark = sparklineGeometry(makeGraphicLayer({ style: "sparkline", design: { chartValues: values, chartScale: "linear" } }));
  // En sparkline log, el punto intermedio (100) está mucho más arriba (menor Y) que en lineal.
  assert.ok(logSpark.points[2].y < linSpark.points[2].y - 40);

  // documentSchema acepta chartScale en barChart/sparkline y lo rechaza en donutChart.
  const validDoc = {
    schemaVersion: 1 as const,
    id: "doc-t4",
    name: "Tanda 4",
    type: "template" as const,
    source: null,
    revision: 1,
    width: 1280,
    height: 720,
    layers: [
      makeGraphicLayer({ id: "b", name: "Barras", style: "barChart", design: { chartValues: values, chartScale: "log" } }),
      makeGraphicLayer({ id: "s", name: "Linea", style: "sparkline", design: { chartValues: values, chartScale: "log" } }),
    ],
  };
  const ok = documentSchema.safeParse(validDoc);
  assert.equal(ok.success, true, ok.success ? "" : ok.error.message);

  const badDoc = {
    ...validDoc,
    layers: [makeGraphicLayer({ id: "d", name: "Dona", style: "donutChart", design: { chartValues: [30, 70], chartScale: "log" } })],
  };
  assert.equal(documentSchema.safeParse(badDoc).success, false);

  // Al cambiar de barChart a donutChart se limpia chartScale automáticamente.
  const cleaned = patchBadgeDesign(validDoc.layers[0], { style: "donutChart" });
  assert.equal(cleaned?.chartScale, undefined);

  // Sub-esquemas exponen chartScale en barChart y sparkline.
  assert.ok(designSubSchemaOf("barChart")?.fields.chartScale);
  assert.ok(designSubSchemaOf("sparkline")?.fields.chartScale);
});

test("módulos base (graphics, bubbleGeometry, layerLayout, connectors, shapeShadow) se importan sin ciclo ESM", async () => {
  const [shapeShadow, connectors, layerLayout, bubbleGeometry, graphics] = await Promise.all([
    import("../../src/editor/shapeShadow"),
    import("../../src/editor/connectors"),
    import("../../src/editor/layerLayout"),
    import("../../src/editor/bubbleGeometry"),
    import("../../src/editor/graphics"),
  ]);
  assert.equal(typeof shapeShadow.acceptsShapeShadow, "function");
  assert.equal(typeof connectors.connectorBounds, "function");
  assert.equal(typeof layerLayout.layerBounds, "function");
  assert.equal(typeof bubbleGeometry.bubblePath, "function");
  assert.equal(typeof graphics.isGraphicStyle, "function");
});

test("sparkline con chartXValues proporcional oculta etiquetas intermedias solapadas y conserva extremos", () => {
  const mask = selectVisibleSparklineXLabels([
    { x: 40, label: "1900", width: 40 },
    { x: 260, label: "1950", width: 40 },
    { x: 480, label: "2000", width: 40 },
    { x: 568, label: "2020", width: 40 },
    { x: 594, label: "2026", width: 40 },
  ]);
  assert.deepEqual(mask, [true, true, true, false, true]);

  const spark = sparklineGeometry(makeGraphicLayer({
    style: "sparkline",
    width: 720,
    height: 340,
    design: {
      chartScale: "log",
      chartValues: [2, 10, 100, 1000, 10000],
      chartXValues: [1900, 1950, 2000, 2020, 2026],
      chartLabels: ["1900", "1950", "2000", "2020", "2026"],
      chartFontSize: 16,
    },
  }));
  assert.equal(spark.points[0].showLabel, true);
  assert.equal(spark.points[3].showLabel, false);
  assert.equal(spark.points[4].showLabel, true);
});
