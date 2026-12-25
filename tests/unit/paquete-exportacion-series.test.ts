import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import {
  buildSeriesSlug,
  groupDocumentsBySeries,
  inferSeriesName,
  nextSeriesOrder,
} from "../../src/editor/documentSeries";
import { deckExportFileName, seriesDeckBaseName } from "../../src/editor/exportDeck";
import { buildSlidesPdf, pdfPageSizePt } from "../../src/editor/exportPdf";
import { buildSlidesPptx, pptxSlideSizeEmu } from "../../src/editor/exportPptx";
import { blank } from "../../src/editor/model";
import { expandSeriesRecipe, selectSeriesSlides } from "../../src/editor/seriesComposition";

// JPEG mínimo sintético con cabecera SOI/EOI para probar estructura PDF/PPTX sin depender de un lienzo.
const sampleJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
const samplePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("auxiliares de series generan slugs, nombres sugeridos y agrupan en orden", () => {
  assert.equal(buildSeriesSlug("Guía de Sueño 2026!"), "guia-de-sueno-2026");
  assert.equal(inferSeriesName("Carrusel de hábitos 01"), "Carrusel de hábitos");
  assert.equal(inferSeriesName("Presentación (3)"), "Presentación");
  assert.equal(inferSeriesName("2026"), "2026");

  const d1 = { ...blank("Lámina 2", 1080, 1350), id: "d1", series: { id: "s1", name: "Hábitos", order: 2 } };
  const d2 = { ...blank("Lámina 1", 1080, 1350), id: "d2", series: { id: "s1", name: "Hábitos", order: 1 } };
  const d3 = { ...blank("Suelta", 1080, 1350), id: "d3" };

  const { seriesGroups, standalone } = groupDocumentsBySeries([d1, d3, d2]);
  assert.equal(seriesGroups.length, 1);
  assert.equal(seriesGroups[0].id, "s1");
  assert.deepEqual(seriesGroups[0].documents.map((d) => d.id), ["d2", "d1"]);
  assert.deepEqual(standalone.map((d) => d.id), ["d3"]);
  assert.equal(nextSeriesOrder("s1", [d1, d2]), 3);
  assert.equal(nextSeriesOrder("otra", [d1, d2]), 1);
});

test("expandSeriesRecipe asigna un series.id determinista y orden consecutivo", () => {
  const recipe = {
    name: "Carrusel Café",
    base: { type: "blank", width: 1080, height: 1350, color: "#faf3e6" },
    slides: [
      { name: "Portada", changes: [] },
      { name: "Cierre", changes: [] },
    ],
  };
  const expanded = expandSeriesRecipe(recipe);
  assert.equal(expanded.length, 2);
  assert.equal(expanded[0].series.id, expanded[1].series.id);
  assert.equal(expanded[0].series.name, "Carrusel Café");
  assert.equal(expanded[0].series.order, 1);
  assert.equal(expanded[1].series.order, 2);

  // Al filtrar una sola lámina se conserva exactamente el mismo series.id y su número de orden.
  const onlySecond = selectSeriesSlides(expanded, [2]);
  assert.equal(onlySecond[0].series.id, expanded[1].series.id);
  assert.equal(onlySecond[0].series.order, 2);
});

test("buildSlidesPdf genera un PDF 1.4 válido con MediaBox exacto y tabla xref correcta", () => {
  const page = pdfPageSizePt(1080, 1350);
  assert.equal(page.widthPt, 810);
  assert.equal(page.heightPt, 1012.5);

  const pdfBytes = buildSlidesPdf(
    [
      { jpeg: sampleJpeg, width: 1080, height: 1350 },
      { jpeg: sampleJpeg, width: 1920, height: 1080 },
    ],
    "Presentación ñ & café",
  );
  const text = new TextDecoder("latin1").decode(pdfBytes);

  assert.equal(text.startsWith("%PDF-1.4\n"), true);
  assert.match(text, /\/Count 2/);
  assert.match(text, /\/MediaBox \[0 0 810 1012\.5\]/);
  assert.match(text, /\/MediaBox \[0 0 1440 810\]/);
  assert.match(text, /\/Title <FEFF/);
  assert.match(text, /%%EOF\n$/);

  // Verifica que cada offset declarado en la tabla xref apunte al inicio real del objeto `N 0 obj`.
  const xrefSection = text.slice(text.indexOf("xref\n") + 5, text.indexOf("trailer\n")).trim().split("\n");
  const entryLines = xrefSection.slice(2);
  // 1 Catalog + 1 Pages + 1 Info + (3 × 2 láminas) + 1 Outlines + 2 marcadores = 12 objetos.
  assert.equal(entryLines.length, 12);
  for (let id = 1; id <= entryLines.length; id += 1) {
    const offset = Number(entryLines[id - 1].slice(0, 10));
    const slice = text.slice(offset, offset + `${id} 0 obj\n`.length);
    assert.equal(slice, `${id} 0 obj\n`);
  }

  assert.throws(() => buildSlidesPdf([], "Vacía"), /al menos una lámina/);
  assert.throws(() => buildSlidesPdf([{ jpeg: samplePng, width: 100, height: 100 }]), /JPEG válida/);
});

test("buildSlidesPptx empaqueta un OOXML válido con dimensiones personalizadas y XML escapado", () => {
  const size = pptxSlideSizeEmu(1080, 1350);
  assert.equal(size.cx, 1080 * 9525);
  assert.equal(size.cy, 1350 * 9525);

  const pptxBytes = buildSlidesPptx(
    [
      { image: sampleJpeg, format: "jpeg", width: 1080, height: 1350, name: "Portada & <1>" },
      { image: samplePng, format: "png", width: 1920, height: 1080, name: "Cierre" },
    ],
    "Deck <Qroma> & Café",
  );
  const files = unzipSync(pptxBytes);

  assert.ok(files["[Content_Types].xml"]);
  assert.ok(files["_rels/.rels"]);
  assert.ok(files["ppt/presentation.xml"]);
  assert.ok(files["ppt/slides/slide1.xml"]);
  assert.ok(files["ppt/slides/slide2.xml"]);
  assert.deepEqual(files["ppt/media/image1.jpg"], sampleJpeg);
  assert.deepEqual(files["ppt/media/image2.png"], samplePng);

  const contentTypes = strFromU8(files["[Content_Types].xml"]);
  assert.match(contentTypes, /Extension="jpg" ContentType="image\/jpeg"/);
  assert.match(contentTypes, /Extension="png" ContentType="image\/png"/);

  const presentation = strFromU8(files["ppt/presentation.xml"]);
  assert.match(presentation, new RegExp(`cx="${size.cx}" cy="${size.cy}"`));

  const core = strFromU8(files["docProps/core.xml"]);
  assert.match(core, /Deck &lt;Qroma&gt; &amp; Café/);

  const slide1 = strFromU8(files["ppt/slides/slide1.xml"]);
  assert.match(slide1, /Portada &amp; &lt;1&gt;/);

  const slide2 = strFromU8(files["ppt/slides/slide2.xml"]);
  // La segunda lámina (16:9) se encaja sin deformar dentro de la diapositiva vertical 4:5.
  assert.match(slide2, /<a:off x="0" y="\d+"\/>/);

  assert.throws(() => buildSlidesPptx([]), /al menos una lámina/);
  // Valida también dimensiones y firmas reales en láminas posteriores a la primera.
  assert.throws(
    () => buildSlidesPptx([
      { image: sampleJpeg, format: "jpeg", width: 800, height: 600 },
      { image: sampleJpeg, format: "jpeg", width: 0, height: 600 },
    ]),
    /lámina 2.*positivas/,
  );
  assert.throws(
    () => buildSlidesPptx([{ image: samplePng, format: "jpeg", width: 800, height: 600 }]),
    /JPEG válida/,
  );
  assert.throws(
    () => buildSlidesPptx([{ image: sampleJpeg, format: "png", width: 800, height: 600 }]),
    /PNG válida/,
  );

  // Retira caracteres de control prohibidos en XML 1.0 para que PowerPoint/LibreOffice no fallen.
  const controlBytes = buildSlidesPptx(
    [{ image: sampleJpeg, format: "jpeg", width: 800, height: 600, name: "Hola\x00\x0bMundo\x1f!" }],
    "Título\x07 limpio",
  );
  const controlFiles = unzipSync(controlBytes);
  assert.match(strFromU8(controlFiles["ppt/slides/slide1.xml"]), /name="HolaMundo!"/);
  assert.match(strFromU8(controlFiles["docProps/core.xml"]), /Título limpio/);
});

test("deckExportFileName y seriesDeckBaseName sanean nombres y protegen exportaciones parciales", () => {
  assert.equal(deckExportFileName("Mi: serie/2026?", "pdf"), "Mi- serie-2026-.pdf");
  assert.equal(deckExportFileName("   ", "pptx"), "Presentación.pptx");
  assert.equal(seriesDeckBaseName(undefined), "Serie");
  assert.equal(seriesDeckBaseName("Guía: 2026?", [4, 2], 5), "Guía- 2026--laminas-2-4");
  assert.equal(seriesDeckBaseName("Guía 2026", [1, 2], 2), "Guía 2026");
});
