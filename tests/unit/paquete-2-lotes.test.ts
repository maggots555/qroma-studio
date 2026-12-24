import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultBatchSeriesMode,
  detectBatchSeriesName,
  formatBatchImportSummary,
  orderBatchFiles,
  planBatchSeriesAssignment,
  planImportSelection,
  sortBatchEntries,
} from "../../src/editor/batchImport";
import { blank } from "../../src/editor/model";

test("orderBatchFiles y planImportSelection manejan orden numérico natural y conteo", () => {
  assert.equal(planImportSelection(0), "none");
  assert.equal(planImportSelection(1), "single");
  assert.equal(planImportSelection(3), "batch");

  const ordered = orderBatchFiles([
    { name: "10-cierre.qroma" },
    { name: "02-paso.qroma" },
    { name: "1-portada.qroma" },
  ]);
  assert.deepEqual(ordered.map((f) => f.name), ["1-portada.qroma", "02-paso.qroma", "10-cierre.qroma"]);
});

test("detectBatchSeriesName reutiliza serie existente o detecta prefijo común", () => {
  assert.equal(
    detectBatchSeriesName([
      { fileName: "a.qroma", docName: "Uno", series: { id: "s1", name: "Campaña Café", order: 1 } },
      { fileName: "b.qroma", docName: "Dos", series: { id: "s1", name: "Campaña Café", order: 2 } },
    ]),
    "Campaña Café",
  );
  assert.equal(
    detectBatchSeriesName([
      { fileName: "01.qroma", docName: "Guía de sueño 01" },
      { fileName: "02.qroma", docName: "Guía de sueño 02" },
    ]),
    "Guía de sueño",
  );
  assert.equal(detectBatchSeriesName([]), "Serie importada");
});

test("sortBatchEntries y defaultBatchSeriesMode respetan metadatos de serie existentes", () => {
  const s1 = {
    key: "k1",
    fileName: "b.qroma",
    doc: { ...blank("Paso 2", 1080, 1080), series: { id: "ser", name: "Demo", order: 2 } },
  };
  const s2 = {
    key: "k2",
    fileName: "a.qroma",
    doc: { ...blank("Paso 1", 1080, 1080), series: { id: "ser", name: "Demo", order: 1 } },
  };
  assert.equal(defaultBatchSeriesMode([s1, s2]), "preserve");
  assert.deepEqual(sortBatchEntries([s1, s2]).map((item) => item.key), ["k2", "k1"]);

  const loose = { key: "k3", fileName: "c.qroma", doc: blank("Suelta", 1080, 1080) };
  assert.equal(defaultBatchSeriesMode([s1, loose]), "group-missing");
  assert.equal(defaultBatchSeriesMode([loose]), "group-missing");
});

test("planBatchSeriesAssignment resuelve preserve, group-missing y group-all", () => {
  const existing = {
    key: "e1",
    doc: { ...blank("Existente", 1080, 1080), series: { id: "orig", name: "Original", order: 3 } },
  };
  const loose1 = { key: "l1", doc: blank("Suelta 1", 1080, 1080) };
  const loose2 = { key: "l2", doc: blank("Suelta 2", 1080, 1080) };

  const preserved = planBatchSeriesAssignment([existing, loose1], {
    mode: "preserve", seriesId: "nueva-1", seriesName: "Nueva",
  });
  assert.deepEqual(preserved.get("e1"), { id: "orig", name: "Original", order: 3 });
  assert.equal(preserved.get("l1"), undefined);

  const groupedMissing = planBatchSeriesAssignment([existing, loose1, loose2], {
    mode: "group-missing", seriesId: "nueva-1", seriesName: "Nueva serie",
  });
  assert.deepEqual(groupedMissing.get("e1"), { id: "orig", name: "Original", order: 3 });
  assert.deepEqual(groupedMissing.get("l1"), { id: "nueva-1", name: "Nueva serie", order: 1 });
  assert.deepEqual(groupedMissing.get("l2"), { id: "nueva-1", name: "Nueva serie", order: 2 });

  const groupedAll = planBatchSeriesAssignment([existing, loose1], {
    mode: "group-all", seriesId: "unificada-9", seriesName: "Unificada",
  });
  assert.deepEqual(groupedAll.get("e1"), { id: "unificada-9", name: "Unificada", order: 1 });
  assert.deepEqual(groupedAll.get("l1"), { id: "unificada-9", name: "Unificada", order: 2 });
});

test("formatBatchImportSummary redacta resúmenes claros en singular y plural", () => {
  assert.equal(formatBatchImportSummary(1, 0), "Se importó 1 archivo a la Biblioteca.");
  assert.equal(formatBatchImportSummary(4, 0), "Se importaron 4 archivos a la Biblioteca.");
  assert.equal(formatBatchImportSummary(2, 1), "Se importaron 2 archivos a la Biblioteca. 1 archivo falló.");
  assert.equal(formatBatchImportSummary(0, 2), "No se pudo importar ningún archivo. 2 archivos fallaron.");
});
