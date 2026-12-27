import assert from "node:assert/strict";
import test from "node:test";
import { formatChartValue } from "../../src/editor/chartExtras.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { resolveEffectiveSlidePptxTiming } from "../../src/editor/slidePptxTiming.ts";
import { funnelChartGeometry } from "../../src/editor/funnelChartGeometry.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";

/** Crea una capa gráfica mínima válida para probar `chartCompact`. */
function makeGraphic(style: LayerData["style"], overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `g-${style}`,
    name: `Gráfica ${style}`,
    kind: "graphic",
    style,
    x: 80,
    y: 120,
    width: 640,
    height: 360,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 16,
    bold: false,
    align: "center",
    color: "#3f6e5c",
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
    id: "doc-p3-l2",
    type: "template" as const,
    name: "Prueba Paquete 3 Lote 2",
    source: null,
    revision: 1,
    updatedAt: "2026-12-26T00:00:00.000Z",
    width: 1280,
    height: 720,
    layers,
  };
}

test("formatChartValue y funnelChart respetan chartCompact: false sin mezclar 1.0k con 620.0", () => {
  assert.equal(formatChartValue(1000, "number", { decimals: 1 }), "1.0k");
  assert.equal(formatChartValue(1000, "number", { decimals: 1, compact: false }), "1,000.0");
  assert.equal(formatChartValue(1250000, "number", { compact: false }), "1,250,000");
  assert.equal(formatChartValue(1250, "currency", { decimals: 1, compact: false }), "$1,250.0");
  assert.equal(formatChartValue(1250, "number", { prefix: "+", suffix: " pts", compact: false }), "+1,250 pts");

  const funnel = funnelChartGeometry(makeGraphic("funnelChart", {
    design: {
      chartValues: [1000, 620, 340, 180],
      chartShowValues: true,
      chartDecimals: 1,
      chartCompact: false,
    },
  }));
  assert.deepEqual(
    funnel.stages.map((s) => s.valueText),
    ["1,000.0", "620.0", "340.0", "180.0"],
  );
});

test("chartCompact se valida en contrato v1, se limpia al cambiar de estilo y se expone en catálogo", () => {
  assert.ok(documentContract().design.fields.includes("chartCompact"));
  for (const style of ["barChart", "sparkline", "funnelChart", "stackedBar", "groupedBar", "multiLine"] as const) {
    assert.ok(designSubSchemaOf(style)?.fields.chartCompact, `Falta chartCompact en ${style}`);
  }

  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("funnelChart", { design: { chartValues: [1000, 620], chartCompact: false } }),
  ])).success, true);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("donutChart", { design: { chartValues: [60, 40], chartCompact: false } }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("pictogramChart", { design: { chartValues: [60, 40], chartCompact: false } }),
  ])).success, false);

  const cleared = patchBadgeDesign(
    makeGraphic("barChart", { design: { chartValues: [1000, 500], chartCompact: false } }),
    { style: "donutChart" },
  );
  assert.equal(cleared?.chartCompact, undefined);
});

test("resolveEffectiveSlidePptxTiming respeta prioridad: override diálogo > doc.series > global diálogo", () => {
  // Sin override ni serie usa los valores globales del diálogo.
  assert.deepEqual(
    resolveEffectiveSlidePptxTiming(undefined, undefined, { transition: "fade", autoAdvanceSeconds: 8 }),
    { transition: "fade", autoAdvanceSeconds: 8 },
  );
  // `doc.series` gana sobre el global cuando no hay override en el diálogo.
  assert.deepEqual(
    resolveEffectiveSlidePptxTiming(undefined, { transition: "wipe", autoAdvanceSeconds: 12 }, { transition: "fade", autoAdvanceSeconds: 8 }),
    { transition: "wipe", autoAdvanceSeconds: 12 },
  );
  // Override explícito del diálogo gana sobre `doc.series` y permite forzar modo manual con `null`.
  assert.deepEqual(
    resolveEffectiveSlidePptxTiming({ transition: "push", autoAdvanceSeconds: null }, { transition: "wipe", autoAdvanceSeconds: 12 }, { transition: "fade", autoAdvanceSeconds: 8 }),
    { transition: "push", autoAdvanceSeconds: undefined },
  );
});
