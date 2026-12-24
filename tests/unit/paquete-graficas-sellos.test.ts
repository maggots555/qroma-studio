import assert from "node:assert/strict";
import test from "node:test";
import { documentSchema, type LayerData, type TemplateDocument } from "../../src/editor/model.ts";
import { hasChartTextAnnotations } from "../../src/editor/chartExtras.ts";
import { barChartGeometry, sparklineGeometry } from "../../src/editor/chartGeometry.ts";
import { chartInternalWarningsForLayer } from "../../src/editor/chartWarnings.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { horizontalBarChartGeometry, isHorizontalBarChart } from "../../src/editor/horizontalBarChart.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import { acceptsLineDash } from "../../src/editor/ruleLineGeometry.ts";
import { sparklinePeakCallouts } from "../../src/editor/sparklinePeaks.ts";
import { isTextRingUprightBottom } from "../../src/editor/textRing.ts";
import {
  acceptsTicketPerforation,
  ticketOuterSvgPath,
  ticketPerforationGeometry,
  ticketPerforationRatio,
} from "../../src/editor/ticketGeometry.ts";

/** Construye una capa válida mínima para ejercitar cálculos puros y validación Zod. */
function makeLayer(
  kind: LayerData["kind"],
  name: string,
  extra: Partial<LayerData> = {},
): LayerData {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    kind,
    x: 80,
    y: 120,
    width: 480,
    height: 240,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#38bdf8",
    ink: "#0f172a",
    text: "",
    fontSize: 32,
    font: "Inter Variable",
    bold: false,
    align: "left",
    assetId: null,
    maskId: null,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    enhanced: false,
    reflection: false,
    editable: [],
    style: "plain",
    ...extra,
  };
}

/** Envuelve capas en un documento v1 mínimo válido para pasar por `documentSchema`. */
function makeDoc(layers: LayerData[]): TemplateDocument {
  return {
    schemaVersion: 1,
    id: "test-paquete-2",
    revision: 0,
    name: "Pruebas Paquete 2",
    width: 1080,
    height: 1350,
    type: "template",
    source: null,
    layers,
  };
}

test("Paquete 2.1 · barChart horizontal calcula ranking, columna de etiquetas, referencia y alias", () => {
  assert.deepEqual(documentContract().design.chartOrientation, ["vertical", "horizontal"]);

  const chart = makeLayer("graphic", "Ranking horizontal", {
    style: "barChart",
    width: 680,
    height: 280,
    color: "#14b8a6",
    design: {
      chartOrientation: "horizontal",
      chartValues: [17, 35, 100],
      chartLabels: ["Gato", "Perro", "Humano"],
      chartShowValues: true,
      chartSuffix: " %",
      chartRefValue: 100,
      chartRefLabel: "Base",
      chartLabelColor: "#0f172a",
      chartHighlightIndex: 0,
      endColor: "#ff6b35",
    },
  });

  assert.equal(isHorizontalBarChart(chart), true);
  assert.doesNotThrow(() => documentSchema.parse(makeDoc([chart])));

  const geo = horizontalBarChartGeometry(chart);
  assert.equal(geo.bars.length, 3);
  // Orden vertical descendente de índice: Gato arriba, Humano abajo.
  assert.ok(geo.bars[0].y < geo.bars[1].y && geo.bars[1].y < geo.bars[2].y);
  // La barra mayor (100) debe ser más ancha que las menores.
  assert.ok(geo.bars[2].width > geo.bars[1].width && geo.bars[1].width > geo.bars[0].width);
  // Reserva espacio real a la izquierda para etiquetas y traza la línea vertical de referencia.
  assert.ok(geo.labelColumnWidth > 30);
  assert.ok(geo.plotX > geo.labelColumnWidth);
  assert.ok(geo.refLine !== null && geo.refLine.label === "Base");
  assert.equal(geo.bars[0].highlighted, true);
  assert.equal(geo.bars[0].valueText, "17 %");

  // Colisión interna: cuando la línea vertical de referencia cruza un valor numérico horizontal, emite aviso info.
  const crossedChart = makeLayer("graphic", "Ranking cruzado", {
    style: "barChart",
    width: 680,
    height: 220,
    color: "#14b8a6",
    design: {
      chartOrientation: "horizontal",
      chartValues: [120, 88, 45, 0],
      chartLabels: ["Categoría muy larga 1", "Segunda op.", "Tercera", "En cero"],
      chartShowValues: true,
      chartPrefix: "+",
      chartSuffix: " pts",
      chartRefValue: 100,
      chartRefLabel: "Meta 100",
    },
  });
  const crossedWarnings = chartInternalWarningsForLayer(crossedChart, 0);
  assert.ok(
    crossedWarnings.some((w) => w.code === "CHART_REF_LINE_VALUE_OVERLAP"),
    "Debe avisar CHART_REF_LINE_VALUE_OVERLAP cuando la línea vertical de referencia cruza un valor horizontal",
  );

  // El modo vertical no cambia al omitir chartOrientation.
  const vertical = makeLayer("graphic", "Vertical", { style: "barChart", design: { chartValues: [10, 20] } });
  assert.equal(isHorizontalBarChart(vertical), false);
  assert.equal(barChartGeometry(vertical).bars.length, 2);

  // normalizeRecipe traduce alias en español ("ranking" -> "horizontal").
  const normalized = normalizeRecipe({
    name: "Alias orientación",
    base: { type: "blank", width: 800, height: 600 },
    changes: [
      {
        op: "add",
        kind: "graphic",
        name: "Top 3",
        set: { style: "barChart", chartOrientation: "ranking", chartValues: "10, 20, 30" },
      },
    ],
  }) as { changes: Array<{ set?: { design?: { chartOrientation?: string } } }> };
  assert.equal(normalized.changes[0].set?.design?.chartOrientation, "horizontal");

  // Rechaza chartOrientation en donutChart y lo limpia al cambiar de estilo en el inspector.
  assert.throws(() => documentSchema.parse(makeDoc([
    makeLayer("graphic", "Dona mala", { style: "donutChart", design: { chartOrientation: "horizontal" } }),
  ])), /chartOrientation|orientación/i);
  const cleaned = patchBadgeDesign(chart, { style: "donutChart" });
  assert.equal(cleaned?.chartOrientation, undefined);
});

test("Paquete 2.1 · donutChart calcula texto central nativo y valida exclusividad de estilo", () => {
  const donut = makeLayer("graphic", "Dona siesta", {
    style: "donutChart",
    width: 360,
    height: 360,
    color: "#ff6b35",
    design: {
      chartValues: [50, 17, 33],
      chartShowValues: true,
      chartCenterText: "67 %",
      chartCenterSubtext: "dormido",
      chartLabelColor: "#141026",
      arcThickness: 36,
    },
  });

  assert.doesNotThrow(() => documentSchema.parse(makeDoc([donut])));
  assert.equal(hasChartTextAnnotations(donut), true);

  const geo = donutChartGeometry(donut);
  assert.ok(geo.centerText !== null);
  assert.equal(geo.centerText.text, "67 %");
  assert.equal(geo.centerText.subtext, "dormido");
  assert.ok(geo.centerText.fontSize >= 12);
  assert.ok(geo.centerText.subY > geo.centerText.y);
  assert.equal(geo.centerText.color, "#141026");

  // En una dona muy pequeña sin hueco suficiente no fuerza texto apretado.
  const tiny = donutChartGeometry({ ...donut, width: 48, height: 48 });
  assert.equal(tiny.centerText, null);

  // Rechaza texto central en barChart y lo limpia al cambiar a barChart.
  assert.throws(() => documentSchema.parse(makeDoc([
    makeLayer("graphic", "Barras malas", { style: "barChart", design: { chartCenterText: "67 %" } }),
  ])), /chartCenterText/);
  const switched = patchBadgeDesign(donut, { style: "barChart" });
  assert.equal(switched?.chartCenterText, undefined);
  assert.equal(switched?.chartCenterSubtext, undefined);
});

test("Paquete 2.1 · sparkline calcula pastillas de pico máximo y mínimo con chartShowPeaks", () => {
  const spark = makeLayer("graphic", "Ritmo felino", {
    style: "sparkline",
    width: 520,
    height: 220,
    color: "#ff6b35",
    design: {
      chartValues: [30, 92, 48, 14, 96, 44],
      chartLabels: ["4h", "6h", "9h", "15h", "22h", "0h"],
      chartShowPeaks: true,
      chartSuffix: " %",
      endColor: "#e8487e",
    },
  });

  assert.doesNotThrow(() => documentSchema.parse(makeDoc([spark])));
  const geo = sparklineGeometry(spark);
  const callouts = sparklinePeakCallouts({
    points: geo.points,
    boxWidth: spark.width,
    boxHeight: spark.height,
    padTop: geo.padTop,
    bottomY: geo.bottomY,
    dotRadius: geo.dotRadius,
    hasLabels: geo.hasLabels,
    labelY: geo.labelY,
    baseColor: spark.color,
    highlightColor: geo.highlightColor,
    format: "number",
    formatOptions: { suffix: " %" },
  });

  assert.equal(callouts.length, 2);
  const maxCallout = callouts.find((entry) => entry.kind === "max");
  const minCallout = callouts.find((entry) => entry.kind === "min");
  assert.equal(maxCallout?.index, 4);
  assert.equal(maxCallout?.text, "22h · 96 %");
  assert.equal(minCallout?.index, 3);
  assert.equal(minCallout?.text, "15h · 14 %");

  // Serie constante no genera pastillas redundantes.
  const flat = makeLayer("graphic", "Plana", {
    style: "sparkline",
    width: 400,
    height: 180,
    design: { chartValues: [50, 50, 50], chartShowPeaks: true },
  });
  const flatGeo = sparklineGeometry(flat);
  assert.deepEqual(sparklinePeakCallouts({
    points: flatGeo.points,
    boxWidth: flat.width,
    boxHeight: flat.height,
    padTop: flatGeo.padTop,
    bottomY: flatGeo.bottomY,
    dotRadius: flatGeo.dotRadius,
    hasLabels: false,
    labelY: flatGeo.labelY,
    baseColor: flat.color,
    format: "number",
    formatOptions: {},
  }), []);

  // Rechaza chartShowPeaks en donutChart y lo limpia al cambiar de estilo.
  assert.throws(() => documentSchema.parse(makeDoc([
    makeLayer("graphic", "Dona mala", { style: "donutChart", design: { chartShowPeaks: true } }),
  ])), /chartShowPeaks/);
  assert.equal(patchBadgeDesign(spark, { style: "barChart" })?.chartShowPeaks, undefined);
});

test("Paquete 2.2 · textRingUprightBottom valida, limpia al cambiar de estilo y conserva default false", () => {
  const ring = makeLayer("text", "Sello derecho", {
    style: "textRing",
    width: 240,
    height: 240,
    text: "★ CIENCIA REAL ★ 2026 ★ REWIND ",
    design: { angle: 20, textRingUprightBottom: true },
  });

  assert.equal(isTextRingUprightBottom(ring.design), true);
  assert.equal(isTextRingUprightBottom(undefined), false);
  assert.doesNotThrow(() => documentSchema.parse(makeDoc([ring])));

  // Rechaza textRingUprightBottom en texto recto o foto.
  assert.throws(() => documentSchema.parse(makeDoc([
    makeLayer("text", "Texto recto inválido", { style: "plain", text: "Hola", design: { textRingUprightBottom: true } }),
  ])), /textRingUprightBottom/);

  // Al cambiar de textRing a plain limpia la bandera.
  const cleaned = patchBadgeDesign(ring, { style: "plain" });
  assert.equal(cleaned?.textRingUprightBottom, undefined);
});

test("Paquete 2.2 · ticket separa el contorno exterior de la perforación configurable y respeta paleta", () => {
  // El contorno exterior debe ser una sola figura cerrada (un solo comando Z), sin rectángulos de perforación pegados.
  assert.equal(ticketOuterSvgPath.match(/Z/g)?.length, 1);

  const ticket = makeLayer("graphic", "Boleto", {
    style: "ticket",
    width: 900,
    height: 240,
    color: "#f6d96b",
    ink: "#141026",
    design: {
      badgeBorderWidth: 6,
      badgeBorderColor: "#141026",
      symbolColor: "#9f1239",
      stroke: 120,
      lineDash: "dotted",
    },
  });

  assert.equal(acceptsTicketPerforation(ticket), true);
  assert.equal(acceptsLineDash(ticket), true);
  assert.equal(acceptsLineDash(makeLayer("graphic", "Círculo", { style: "circle" })), false);
  assert.doesNotThrow(() => documentSchema.parse(makeDoc([ticket])));

  const perf = ticketPerforationGeometry(ticket);
  assert.equal(perf.color, "#9f1239");
  assert.equal(perf.opacity, 1);
  assert.equal(perf.lineCap, "round");
  assert.ok(Array.isArray(perf.dash) && perf.dash.length === 2);
  // shapeBorderGeometry usa inset = strokeWidth / 2 (3 px por lado para badgeBorderWidth = 6).
  assert.ok(Math.abs(perf.points[0] - (3 + (900 - 6) * ticketPerforationRatio)) < 1);

  // Con flip horizontal la perforación pasa al lado izquierdo (~25.8 %).
  const flippedPerf = ticketPerforationGeometry({ ...ticket, design: { ...ticket.design, flip: true } });
  assert.ok(flippedPerf.points[0] < 300);

  // Con lineDash: "solid" no genera patrón dash y usa remate plano.
  const solidPerf = ticketPerforationGeometry({ ...ticket, design: { ...ticket.design, lineDash: "solid" } });
  assert.equal(solidPerf.dash, undefined);
  assert.equal(solidPerf.lineCap, "butt");

  // El acuerdo de paleta vigila el color propio de la perforación (`symbolColor`).
  assert.ok(paintedColors(ticket).includes("#9f1239"));
});
