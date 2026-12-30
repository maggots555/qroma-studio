import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { resolvePptxTransition } from "../../src/editor/deckSourcePlan.ts";
import { buildSlidesPdf } from "../../src/editor/exportPdf.ts";
import { buildSlidesPptx } from "../../src/editor/exportPptx.ts";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition.ts";
import { builtInSeriesTokens, mergeSeriesTokens, resolveSeriesTokens } from "../../src/editor/seriesTokens.ts";

// JPEG mínimo válido (SOI + APP0 + EOI) para validar estructura PDF y PPTX.
const minimalJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

test("tokens automáticos de serie ($num, $numPad, $total, $progreso) se resuelven e interpolan sin romper literales", () => {
  assert.deepEqual(builtInSeriesTokens(0, 12), { num: 1, numPad: "01", total: 12, progreso: 8 });
  assert.deepEqual(builtInSeriesTokens(11, 12), { num: 12, numPad: "12", total: 12, progreso: 100 });
  assert.deepEqual(builtInSeriesTokens(4, 120), { num: 5, numPad: "005", total: 120, progreso: 4 });

  // Los tokens de usuario tienen prioridad sobre los automáticos.
  const merged = mergeSeriesTokens({ total: 99 }, undefined, undefined, builtInSeriesTokens(1, 5));
  assert.equal(merged.num, 2);
  assert.equal(merged.total, 99);

  // Con strictUnknown: false, literales como "$precio" no fallan cuando la serie no declara tokens.
  assert.equal(resolveSeriesTokens("Precio $precio", builtInSeriesTokens(0, 4), "Portada", false), "Precio $precio");
  assert.equal(resolveSeriesTokens("$precio", builtInSeriesTokens(0, 4), "Portada", false), "$precio");

  // expandSeriesRecipe resuelve numeración exacta y porcentaje en shared para cada lámina.
  const expanded = expandSeriesRecipe({
    name: "Deck tokens",
    base: { type: "blank", width: 1920, height: 1080 },
    shared: [
      { op: "add", kind: "text", name: "Counter", set: { text: "$numPad / $total", x: 100, y: 40, width: 200, height: 30 } },
      { op: "add", kind: "graphic", name: "Bar", set: { style: "progressBar", x: 100, y: 20, width: 800, height: 8, design: { progress: "$progreso" } } },
    ],
    slides: [
      { name: "Portada", changes: [] },
      { name: "Métricas", changes: [] },
      { name: "Cierre", changes: [] },
    ],
  });
  const changes = (i: number) => (expanded[i].recipe.changes as Array<{ set: Record<string, unknown> }>);
  assert.equal(changes(0)[0].set.text, "01 / 3");
  assert.equal((changes(0)[1].set.design as { progress: number }).progress, 33);
  assert.equal(changes(1)[0].set.text, "02 / 3");
  assert.equal((changes(1)[1].set.design as { progress: number }).progress, 67);
  assert.equal(changes(2)[0].set.text, "03 / 3");
  assert.equal((changes(2)[1].set.design as { progress: number }).progress, 100);
});

test("buildSlidesPdf genera marcadores navegables /Outlines y tabla xref exacta", () => {
  const bytes = buildSlidesPdf([
    { jpeg: minimalJpeg, width: 1920, height: 1080, name: "Portada" },
    { jpeg: minimalJpeg, width: 1920, height: 1080, name: "Arquitectura y Módulos" },
    { jpeg: minimalJpeg, width: 1920, height: 1080 },
  ], "Presentación SIGMA");
  const text = Buffer.from(bytes).toString("latin1");

  assert.match(text, /\/Type \/Catalog \/Pages 2 0 R \/Outlines 13 0 R/);
  assert.match(text, /\/Type \/Outlines \/First 14 0 R \/Last 16 0 R \/Count 3/);
  assert.match(text, /\/Title \(Portada\)/);
  // Títulos con acento se codifican en UTF-16BE con BOM (FEFF).
  assert.match(text, /\/Title <FEFF/);
  assert.match(text, /\/Dest \[4 0 R \/Fit\] \/Next 15 0 R/);
  assert.match(text, /\/Dest \[7 0 R \/Fit\] \/Prev 14 0 R \/Next 16 0 R/);
  assert.match(text, /\/Dest \[10 0 R \/Fit\] \/Prev 15 0 R/);
  assert.match(text, /\/Size 17 /);

  // Comprueba que cada entrada xref apunta realmente al encabezado `N 0 obj`.
  const xrefMatch = /xref\n0 (\d+)\n([\s\S]+?)\ntrailer/.exec(text);
  assert.ok(xrefMatch);
  const total = Number(xrefMatch[1]);
  assert.equal(total, 17);
  const entries = xrefMatch[2].trim().split("\n");
  for (let id = 1; id < total; id += 1) {
    const offset = Number(entries[id].slice(0, 10));
    assert.ok(text.slice(offset).startsWith(`${id} 0 obj\n`), `offset inválido para objeto ${id}`);
  }
});

test("resolvePptxTransition y buildSlidesPptx generan <p:transition> OOXML válido", () => {
  assert.equal(resolvePptxTransition(undefined), "none");
  assert.equal(resolvePptxTransition("fade"), "fade");
  assert.equal(resolvePptxTransition("push"), "push");
  assert.equal(resolvePptxTransition("wipe"), "wipe");
  assert.equal(resolvePptxTransition("slideUp"), "slideUp");
  assert.equal(resolvePptxTransition("zoom"), "zoom");
  assert.throws(() => resolvePptxTransition("spin"));

  const zip = unzipSync(buildSlidesPptx([
    { image: minimalJpeg, format: "jpeg", width: 1280, height: 720, name: "S1", transition: "none" },
    { image: minimalJpeg, format: "jpeg", width: 1280, height: 720, name: "S2", transition: "fade" },
    { image: minimalJpeg, format: "jpeg", width: 1280, height: 720, name: "S3", transition: "push" },
    { image: minimalJpeg, format: "jpeg", width: 1280, height: 720, name: "S4", transition: "wipe" },
    { image: minimalJpeg, format: "jpeg", width: 1280, height: 720, name: "S5", transition: "slideUp" },
    { image: minimalJpeg, format: "jpeg", width: 1280, height: 720, name: "S6", transition: "zoom" },
  ], "Transiciones"));

  assert.doesNotMatch(strFromU8(zip["ppt/slides/slide1.xml"]), /<p:transition/);
  const s2 = strFromU8(zip["ppt/slides/slide2.xml"]);
  assert.match(s2, /<\/p:clrMapOvr><p:transition spd="med"><p:fade\/><\/p:transition><\/p:sld>$/);
  assert.match(strFromU8(zip["ppt/slides/slide3.xml"]), /<p:transition spd="med"><p:push dir="l"\/><\/p:transition>/);
  assert.match(strFromU8(zip["ppt/slides/slide4.xml"]), /<p:transition spd="med"><p:wipe dir="r"\/><\/p:transition>/);
  assert.match(strFromU8(zip["ppt/slides/slide5.xml"]), /<p:transition spd="med"><p:push dir="u"\/><\/p:transition>/);
  assert.match(strFromU8(zip["ppt/slides/slide6.xml"]), /<p:transition spd="med"><p:zoom dir="in"\/><\/p:transition>/);
});
