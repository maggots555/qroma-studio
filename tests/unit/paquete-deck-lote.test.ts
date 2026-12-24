import assert from "node:assert/strict";
import { test } from "node:test";
import {
  maxDeckSourceFiles,
  orderDeckSourceEntries,
  parseDeckExportFormats,
  resolveDeckOutputTitle,
  resolveDeckQuality,
  resolvePptxImageFormat,
  validateDeckSourceCount,
} from "../../src/editor/deckSourcePlan";

test("parseDeckExportFormats, resolveDeckQuality, resolvePptxImageFormat y validateDeckSourceCount validan entradas", () => {
  assert.deepEqual(parseDeckExportFormats("pdf"), ["pdf"]);
  assert.deepEqual(parseDeckExportFormats("pptx"), ["pptx"]);
  assert.deepEqual(parseDeckExportFormats("ambos"), ["pdf", "pptx"]);
  assert.throws(() => parseDeckExportFormats("gif"), /Formato de presentación inválido/);

  assert.equal(resolveDeckQuality(undefined), 92);
  assert.equal(resolveDeckQuality(85.4), 85);
  assert.throws(() => resolveDeckQuality(40), /entre 60 y 100/);
  assert.throws(() => resolveDeckQuality(120), /entre 60 y 100/);

  assert.equal(resolvePptxImageFormat(undefined), "jpeg");
  assert.equal(resolvePptxImageFormat("png"), "png");
  assert.throws(() => resolvePptxImageFormat("webp"), /jpeg o png/);

  validateDeckSourceCount(1);
  validateDeckSourceCount(maxDeckSourceFiles);
  assert.throws(() => validateDeckSourceCount(0), /al menos un archivo/);
  assert.throws(() => validateDeckSourceCount(maxDeckSourceFiles + 1), /Demasiados archivos/);
});

test("orderDeckSourceEntries ordena por serie, nombre natural o lista explícita", () => {
  const sameSeries = [
    { inputIndex: 0, fileName: "c.qroma", name: "C", width: 800, height: 600, series: { id: "s1", name: "Deck", order: 3 } },
    { inputIndex: 1, fileName: "a.qroma", name: "A", width: 800, height: 600, series: { id: "s1", name: "Deck", order: 1 } },
    { inputIndex: 2, fileName: "b.qroma", name: "B", width: 800, height: 600, series: { id: "s1", name: "Deck", order: 2 } },
  ];
  const autoSeries = orderDeckSourceEntries(sameSeries, "auto", false);
  assert.equal(autoSeries.orderBy, "serie");
  assert.deepEqual(autoSeries.ordered.map((s) => s.name), ["A", "B", "C"]);

  const mixed = [
    { inputIndex: 0, fileName: "10-cierre.qroma", name: "Cierre", width: 800, height: 600 },
    { inputIndex: 1, fileName: "2-paso.qroma", name: "Paso", width: 800, height: 600 },
    { inputIndex: 2, fileName: "1-inicio.qroma", name: "Inicio", width: 800, height: 600 },
  ];
  const fromDir = orderDeckSourceEntries(mixed, "auto", false);
  assert.equal(fromDir.orderBy, "archivo");
  assert.deepEqual(fromDir.ordered.map((s) => s.name), ["Inicio", "Paso", "Cierre"]);

  const fromExplicit = orderDeckSourceEntries(mixed, "auto", true);
  assert.equal(fromExplicit.orderBy, "explicito");
  assert.deepEqual(fromExplicit.ordered.map((s) => s.name), ["Cierre", "Paso", "Inicio"]);
});

test("resolveDeckOutputTitle prioriza título explícito, luego serie compartida, luego carpeta", () => {
  const entries = [
    { inputIndex: 0, fileName: "01.qroma", name: "Uno", width: 800, height: 600, series: { id: "s1", name: "Mi Curso", order: 1 } },
    { inputIndex: 1, fileName: "02.qroma", name: "Dos", width: 800, height: 600, series: { id: "s1", name: "Mi Curso", order: 2 } },
  ];
  assert.equal(resolveDeckOutputTitle("Nombre Final", entries, "carpeta"), "Nombre Final");
  assert.equal(resolveDeckOutputTitle(undefined, entries, "carpeta"), "Mi Curso");
  assert.equal(
    resolveDeckOutputTitle(undefined, [{ inputIndex: 0, fileName: "01.qroma", name: "Uno", width: 800, height: 600 }], "mi-carpeta"),
    "mi-carpeta",
  );
  assert.equal(resolveDeckOutputTitle(undefined, [], undefined), "Presentación");
});
