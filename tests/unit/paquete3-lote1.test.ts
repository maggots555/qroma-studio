import assert from "node:assert/strict";
import test from "node:test";
import { explicitStepTicks, niceStepTicksWithin } from "../../src/editor/barChartGrid.ts";
import { chartCalloutWarningsForLayer } from "../../src/editor/chartCalloutWarnings.ts";
import { barChartGeometry } from "../../src/editor/chartGeometry.ts";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";

/** Crea una capa gráfica mínima válida para probar `chartTickStep` y `CHART_CALLOUT_OVERLAP`. */
function makeGraphic(style: LayerData["style"], overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `g-${style}`,
    name: `Gráfica ${style}`,
    kind: "graphic",
    style,
    x: 80,
    y: 120,
    width: 640,
    height: 320,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 16,
    bold: false,
    align: "center",
    color: "#264c5e",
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

/** Envuelve capas en un documento v1 válido para validar con Zod. */
function makeDoc(layers: LayerData[]) {
  return {
    schemaVersion: 1 as const,
    id: "doc-p3-l1",
    type: "template" as const,
    name: "Prueba Paquete 3 Lote 1",
    source: null,
    revision: 1,
    updatedAt: "2026-12-26T00:00:00.000Z",
    width: 1280,
    height: 720,
    layers,
  };
}

test("niceStepTicksWithin y explicitStepTicks producen marcas limpias con lockMax y chartTickStep", () => {
  // En `0..650` (caso real de la lámina 09), evita 162.5 / 487.5 y elige pasos redondos.
  const clean650 = niceStepTicksWithin(0, 650);
  assert.ok(clean650.length >= 2);
  assert.ok(clean650.every((v) => Number.isInteger(v) && v % 100 === 0));

  const bar650 = barChartGeometry(makeGraphic("barChart", {
    design: {
      chartValues: [441, 463, 590],
      chartMax: 650,
      chartShowGrid: true,
      chartShowGridLabels: true,
      chartPrefix: "$",
      chartSuffix: " B",
    },
  }));
  assert.equal(bar650.gridAxis.scaleMax, 650);
  assert.ok(bar650.gridAxis.ticks.every((t) => !t.label.includes(".")));

  // Paso explícito manual (`chartTickStep: 150` en `0..600`).
  assert.deepEqual(explicitStepTicks(0, 600, 150), [150, 300, 450, 600]);
  // Tope de seguridad ante pasos diminutos en rangos grandes.
  assert.ok(explicitStepTicks(0, 1000, 1).length <= 12);

  const barCustomStep = barChartGeometry(makeGraphic("barChart", {
    design: {
      chartValues: [120, 340, 580],
      chartMax: 600,
      chartTickStep: 150,
      chartShowGrid: true,
      chartShowGridLabels: true,
    },
  }));
  assert.deepEqual(barCustomStep.gridAxis.ticks.map((t) => t.value), [150, 300, 450, 600]);
});

test("chartTickStep se valida en contrato v1, se limpia al cambiar de estilo y se expone en catálogo", () => {
  assert.ok(documentContract().design.fields.includes("chartTickStep"));
  assert.ok(designSubSchemaOf("barChart")?.fields.chartTickStep);
  assert.ok(designSubSchemaOf("groupedBar")?.fields.chartTickStep);
  assert.ok(designSubSchemaOf("multiLine")?.fields.chartTickStep);

  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("barChart", { design: { chartValues: [10, 50], chartTickStep: 20 } }),
  ])).success, true);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("multiLine", {
      design: {
        chartSeries: [{ label: "A", values: [10, 20] }, { label: "B", values: [15, 25] }],
        chartTickStep: 5,
      },
    }),
  ])).success, true);
  // Rechaza fuera de barChart/groupedBar/multiLine.
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("donutChart", { design: { chartValues: [40, 60], chartTickStep: 20 } }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("sparkline", { design: { chartValues: [10, 20], chartTickStep: 5 } }),
  ])).success, false);

  const cleared = patchBadgeDesign(
    makeGraphic("barChart", { design: { chartValues: [10, 20], chartTickStep: 10 } }),
    { style: "donutChart" },
  );
  assert.equal(cleared?.chartTickStep, undefined);
});

test("CHART_CALLOUT_OVERLAP detecta colisiones entre callouts y se clasifica como info", () => {
  assert.equal(isInfoWarning({ code: "CHART_CALLOUT_OVERLAP" }), true);

  // Tres callouts largos dentro de una caja diminuta (150×84) agotan el espacio disponible y fuerzan `pill-sibling`.
  const tight = makeGraphic("barChart", {
    width: 150,
    height: 84,
    design: {
      chartValues: [50, 52, 51],
      chartMax: 100,
      chartCallouts: [
        { index: 0, label: "Etiqueta muy larga uno", side: "top" },
        { index: 1, label: "Etiqueta muy larga dos", side: "top" },
        { index: 2, label: "Etiqueta muy larga tres", side: "top" },
      ],
    },
  });
  const warns = chartCalloutWarningsForLayer(tight, 0);
  assert.ok(warns.some((w) => w.code === "CHART_CALLOUT_OVERLAP" && (w.reason === "pill-sibling" || w.reason === "pill-pin")));

  // Caso exacto de la auditoría en vivo (200×110): no debe pasar silenciosamente sin aviso.
  const auditTight = makeGraphic("barChart", {
    width: 200,
    height: 110,
    design: {
      chartValues: [50, 52, 51],
      chartMax: 100,
      chartCallouts: [
        { index: 0, label: "Etiqueta larga uno", side: "top" },
        { index: 1, label: "Etiqueta larga dos", side: "top" },
        { index: 2, label: "Etiqueta larga tres", side: "top" },
      ],
    },
  });
  const auditWarns = chartCalloutWarningsForLayer(auditTight, 0);
  assert.ok(auditWarns.some((w) => w.code === "CHART_CALLOUT_OVERLAP" && (w.reason === "pill-pin" || w.reason === "pill-sibling")));

  // En una gráfica amplia con callouts separados no debe emitir falsos positivos.
  const clean = makeGraphic("barChart", {
    width: 800,
    height: 360,
    design: {
      chartValues: [20, 60, 40, 80],
      chartMax: 120,
      chartShowValues: true,
      chartCallouts: [
        { index: 0, label: "Inicio", side: "top" },
        { index: 3, label: "Máximo", side: "top" },
      ],
    },
  });
  assert.equal(chartCalloutWarningsForLayer(clean, 0).length, 0);
});
