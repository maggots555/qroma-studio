import assert from "node:assert/strict";
import test from "node:test";
import {
  formatLayoutGridSummary,
  gridSpanBox,
  layoutGridDefaults,
  layoutGridForDocument,
} from "../../src/editor/layoutGrid";

test("layoutGridForDocument calcula 12 columnas simétricas dentro de safeArea y compacta en tamaños pequeños", () => {
  const hd = layoutGridForDocument({ width: 1600, height: 900 });
  assert.equal(hd.columns, layoutGridDefaults.columns);
  assert.equal(hd.gutter, layoutGridDefaults.gutter);
  assert.equal(hd.area.x, 64);
  assert.equal(hd.area.width, 1472);
  assert.equal(hd.items.length, 12);

  // La suma de las 12 columnas más los 11 medianiles coincide exactamente con safeArea.width.
  const totalWidth = hd.items[11].right - hd.items[0].x;
  assert.ok(Math.abs(totalWidth - hd.area.width) < 0.05);

  // Dos bloques de 6 columnas parten simétricamente la zona segura con el medianil al centro.
  const leftHalf = gridSpanBox({ width: 1600, height: 900 }, 1, 6);
  const rightHalf = gridSpanBox({ width: 1600, height: 900 }, 7, 6);
  assert.equal(leftHalf.x, hd.area.x);
  assert.ok(Math.abs(rightHalf.x - (leftHalf.x + leftHalf.width + hd.gutter)) < 0.05);
  assert.ok(Math.abs(leftHalf.width - rightHalf.width) < 0.05);

  // En lienzos pequeños fuera de catálogo (sin safeArea), usa todo el lienzo con medianil proporcional.
  const small = layoutGridForDocument({ width: 320, height: 180 });
  assert.equal(small.area.x, 0);
  assert.equal(small.area.width, 320);
  assert.ok(small.gutter <= 24 && small.gutter >= 4);

  const summary = formatLayoutGridSummary(hd);
  assert.equal("items" in summary, false);
  assert.equal(summary.columns, 12);
  assert.equal(summary.area.width, 1472);

  assert.throws(() => gridSpanBox({ width: 1600, height: 900 }, 0, 4), /columna inicial/i);
  assert.throws(() => gridSpanBox({ width: 1600, height: 900 }, 10, 4), /supera el límite/i);
});
