import assert from "node:assert/strict";
import test from "node:test";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { progressRingGeometry } from "../../src/editor/progressRingGeometry.ts";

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
