import assert from "node:assert/strict";
import test from "node:test";
import { chartInternalWarnings } from "../../src/editor/chartWarnings.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { layerSchema, type LayerData } from "../../src/editor/model.ts";
import { progressRingClippedWarningsForLayer, progressRingGeometry } from "../../src/editor/progressRingGeometry.ts";

test("progressRing calcula etiqueta opcional del resto con chartShowValues y chartLabels[1]", () => {
  const base = { width: 320, height: 320, color: "#264c5e", ink: "#0f172a" };

  // Desactivado por defecto: no dibuja etiqueta de resto.
  const off = progressRingGeometry({ ...base, design: { progress: 64.2 } });
  assert.equal(off.remainderText, "");
  assert.equal(off.remainderFontSize, 0);

  // Activado con decimales y espacio antes de %: usa "restante" por defecto.
  const def = progressRingGeometry({
    ...base,
    design: { progress: 64.2, chartShowValues: true, chartDecimals: 1, chartPercentSpace: true },
  });
  assert.equal(def.remainderText, "35.8\u00a0% restante");
  assert.ok(def.remainderFontSize >= 8);

  // Con chartLabels[1] personalizado, usa esa etiqueta exacta ("por igualar").
  const custom = progressRingGeometry({
    ...base,
    design: {
      progress: 64.2,
      chartShowValues: true,
      chartDecimals: 1,
      chartPercentSpace: true,
      chartLabels: ["Reconocidos", "por igualar"],
    },
  });
  assert.equal(custom.remainderText, "35.8\u00a0% por igualar");

  // En 100 %, nunca arroja negativos.
  const full = progressRingGeometry({
    ...base,
    design: { progress: 100, chartShowValues: true, chartDecimals: 0 },
  });
  assert.equal(full.remainderText, "0% restante");

  // El catálogo documenta ambos campos.
  const schema = designSubSchemaOf("progressRing");
  assert.ok(schema?.fields.chartShowValues);
  assert.ok(schema?.fields.chartLabels);
});

/** Crea una capa `progressRing` válida según `layerSchema` para probar medición y avisos de recorte. */
function makeRingLayer(overrides: Partial<LayerData> = {}): LayerData {
  return layerSchema.parse({
    id: "ring-1",
    name: "Anillo avisos",
    kind: "graphic",
    style: "progressRing",
    x: 0,
    y: 0,
    width: 300,
    height: 290,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Bricolage Grotesque",
    fontSize: 24,
    bold: true,
    align: "center",
    color: "#ff5a4e",
    ink: "#16130f",
    assetId: null,
    maskId: null,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    photoZoom: 1,
    enhanced: false,
    reflection: false,
    editable: [],
    design: {
      progress: 42,
      arcThickness: 24,
      chartCenterText: "19",
      chartCenterSubtext: "de 45 son accionables",
    },
    ...overrides,
  });
}

test("progressRingGeometry encoge el subtítulo largo para que quepa sin truncarse", () => {
  const shortSub = progressRingGeometry(makeRingLayer({
    design: { progress: 42, arcThickness: 24, chartCenterText: "19", chartCenterSubtext: "avisos" },
  }));
  const longSub = progressRingGeometry(makeRingLayer({
    design: { progress: 42, arcThickness: 24, chartCenterText: "19", chartCenterSubtext: "de 45 son accionables" },
  }));
  // El subtítulo largo debe reducir su fuente respecto al corto en lugar de quedarse fijo en 34 %.
  assert.ok(longSub.subFontSize < shortSub.subFontSize);
  assert.equal(longSub.centerSubtextClipped, false);
  assert.deepEqual(progressRingClippedWarningsForLayer(makeRingLayer(), 0), []);
});

test("progressRingClippedWarningsForLayer avisa TEXT_CLIPPED si el texto sigue sin caber ni en el mínimo", () => {
  // En una caja muy pequeña con arco grueso y texto largo, ni en 9 px cabe el subtítulo.
  const cramped = makeRingLayer({
    width: 96,
    height: 96,
    design: {
      progress: 42,
      arcThickness: 40,
      chartCenterText: "19 de 45 avisos",
      chartCenterSubtext: "de 45 son accionables hoy",
    },
  });
  const geo = progressRingGeometry(cramped);
  assert.equal(geo.centerTextClipped, true);
  assert.equal(geo.centerSubtextClipped, true);

  const layerWarnings = progressRingClippedWarningsForLayer(cramped, 3);
  assert.equal(layerWarnings.length, 2);
  assert.equal(layerWarnings[0].code, "TEXT_CLIPPED");
  assert.equal(layerWarnings[0].field, "chartCenterText");
  assert.equal(layerWarnings[1].code, "TEXT_CLIPPED");
  assert.equal(layerWarnings[1].field, "chartCenterSubtext");

  // Integrado dentro de `chartInternalWarnings` (el camino de `qroma_medir`).
  const combined = chartInternalWarnings({ layers: [cramped] });
  assert.equal(combined.filter((w) => w.code === "TEXT_CLIPPED").length, 2);

  // Capas ocultas o transparentes no emiten aviso.
  assert.deepEqual(progressRingClippedWarningsForLayer(makeRingLayer({ ...cramped, visible: false }), 0), []);
  assert.deepEqual(progressRingClippedWarningsForLayer(makeRingLayer({ ...cramped, opacity: 0 }), 0), []);
});

test("progressRingGeometry acota las líneas inferiores a la cuerda real del círculo", () => {
  const threeLines = progressRingGeometry(makeRingLayer({
    width: 300,
    height: 290,
    design: {
      progress: 68.5,
      arcThickness: 24,
      chartCenterSubtext: "completado en Q4",
      chartShowValues: true,
      chartLabels: ["Avance", "pendiente de cierre"],
    },
  }));
  // La tercera línea queda más abajo que el subtítulo, por lo que su cuerda horizontal útil es más angosta.
  assert.ok(threeLines.remainderMaxWidth < threeLines.subMaxWidth);
  assert.ok(threeLines.subMaxWidth <= threeLines.centerMaxWidth);
  assert.ok(threeLines.textTopY < threeLines.subY);
  assert.ok(threeLines.subY < threeLines.remY);
  assert.equal(threeLines.remainderTextClipped, false);
});
