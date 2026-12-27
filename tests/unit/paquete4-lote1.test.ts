import assert from "node:assert/strict";
import test from "node:test";
import { chartInternalWarnings } from "../../src/editor/chartWarnings.ts";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import type { LayerData, TemplateDocument } from "../../src/editor/model.ts";
import { waffleNormalizedWarningsForLayer } from "../../src/editor/waffleChartGeometry.ts";

/** Crea una capa `waffleChart` mínima para probar la detección de normalización. */
function makeWaffle(chartValues?: number[], extra: Partial<LayerData> = {}): LayerData {
  return {
    id: "waffle-1",
    name: "Waffle de prueba",
    kind: "graphic",
    style: "waffleChart",
    x: 40,
    y: 40,
    width: 300,
    height: 300,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    color: "#1e3a5f",
    ink: "#0f172a",
    text: "",
    font: "Inter Variable",
    fontSize: 16,
    bold: false,
    align: "left",
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    assetId: null,
    maskId: null,
    enhanced: false,
    reflection: false,
    editable: [],
    design: chartValues ? { chartValues } : undefined,
    ...extra,
  };
}

test("WAFFLE_NORMALIZED avisa como info solo cuando chartValues no suma 100", () => {
  assert.equal(isInfoWarning({ code: "WAFFLE_NORMALIZED" }), true);

  // Cuando suma exactamente 100 o usa la muestra por defecto ([64, 36]), no emite aviso.
  assert.deepEqual(waffleNormalizedWarningsForLayer(makeWaffle([42, 33, 25]), 1), []);
  assert.deepEqual(waffleNormalizedWarningsForLayer(makeWaffle(undefined), 1), []);
  assert.deepEqual(waffleNormalizedWarningsForLayer(makeWaffle([33.333333, 66.666667]), 1), []);

  // Cuando la suma difiere de 100 (p. ej. [40, 40] = 80), reporta suma real y normalización a 100.
  const warns = waffleNormalizedWarningsForLayer(makeWaffle([40, 40]), 2);
  assert.equal(warns.length, 1);
  assert.equal(warns[0].code, "WAFFLE_NORMALIZED");
  assert.equal(warns[0].severity, "info");
  assert.equal(warns[0].sum, 80);
  assert.equal(warns[0].normalizedTo, 100);
  assert.equal(warns[0].index, 2);

  // Capas ocultas o transparentes se ignoran.
  assert.deepEqual(waffleNormalizedWarningsForLayer(makeWaffle([40, 40], { visible: false }), 2), []);
  assert.deepEqual(waffleNormalizedWarningsForLayer(makeWaffle([40, 40], { opacity: 0 }), 2), []);

  // Integrado dentro de `chartInternalWarnings` (el mismo camino que usa `qroma_medir`).
  const doc = { layers: [makeWaffle([50, 30])] } as Pick<TemplateDocument, "layers">;
  const combined = chartInternalWarnings(doc);
  assert.ok(combined.some((w) => w.code === "WAFFLE_NORMALIZED" && w.severity === "info" && w.sum === 80));
});

test("subSchema de waffleChart y dumbbellChart documentan normalización y comportamiento de chartMin 0", () => {
  const waffleSchema = designSubSchemaOf("waffleChart");
  const dumbbellSchema = designSubSchemaOf("dumbbellChart");
  assert.match(waffleSchema?.fields.chartValues ?? "", /WAFFLE_NORMALIZED/);
  assert.match(dumbbellSchema?.fields.chartMin ?? "", /si es 0/i);
});
