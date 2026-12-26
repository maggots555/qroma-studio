import assert from "node:assert/strict";
import test from "node:test";
import { buildSlidesPdf } from "../../src/editor/exportPdf";
import type { LayerData, TemplateDocument } from "../../src/editor/model";
import {
  extractDocumentPdfLinks,
  extractSingleTextUrl,
  rotatedLayerRect,
  safePdfLinkUrl,
} from "../../src/editor/pdfLinks";
import {
  countSpeakerWords,
  defaultWordsPerMinute,
  estimateSeriesSpeakingTime,
  estimateSpeakingTime,
  formatSpeakingDuration,
} from "../../src/editor/speakerNotes";

// JPEG mínimo válido (SOI + APP0 + EOI) para pruebas de PDF.
const minimalJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

/** Construye una capa mínima para probar la extracción de enlaces PDF. */
function makeLayer(overrides: Partial<LayerData>): LayerData {
  return {
    id: "layer-1",
    name: "Capa",
    kind: "text",
    style: "plain",
    x: 100,
    y: 200,
    width: 300,
    height: 80,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 20,
    bold: false,
    align: "left",
    color: "#0f172a",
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

/** Envuelve capas en un documento mínimo de 1920×1080. */
function makeDoc(layers: LayerData[]): TemplateDocument {
  return {
    schemaVersion: 1,
    id: "doc-tanda-3",
    name: "Presentación Tanda 3",
    type: "template",
    source: null,
    revision: 1,
    width: 1920,
    height: 1080,
    layers,
  };
}

test("pdfLinks valida esquemas seguros, extrae URLs únicas y respeta rotación", () => {
  assert.equal(safePdfLinkUrl("https://qroma.studio/guia"), "https://qroma.studio/guia");
  assert.equal(safePdfLinkUrl("mailto:hola@qroma.studio"), "mailto:hola@qroma.studio");
  assert.equal(safePdfLinkUrl("tel:+525512345678"), "tel:+525512345678");
  // Bloquea esquemas peligrosos o texto sin protocolo válido.
  assert.equal(safePdfLinkUrl("javascript:alert(1)"), null);
  assert.equal(safePdfLinkUrl("data:text/html,hola"), null);
  assert.equal(safePdfLinkUrl("sin enlace"), null);

  assert.equal(extractSingleTextUrl("Fuente: https://ourworldindata.org/work."), "https://ourworldindata.org/work");
  assert.equal(
    extractSingleTextUrl("https://es.wikipedia.org/wiki/Revoluci%C3%B3n_Industrial_(prueba)"),
    "https://es.wikipedia.org/wiki/Revoluci%C3%B3n_Industrial_(prueba)",
  );
  assert.equal(
    extractSingleTextUrl("(ver https://es.wikipedia.org/wiki/Revoluci%C3%B3n_Industrial_(prueba))."),
    "https://es.wikipedia.org/wiki/Revoluci%C3%B3n_Industrial_(prueba)",
  );
  assert.equal(extractSingleTextUrl("(ver https://qroma.studio/)"), "https://qroma.studio/");
  assert.equal(extractSingleTextUrl("Dos: https://a.com y https://b.com"), null);

  const rotated = rotatedLayerRect({ x: 100, y: 100, width: 100, height: 50, rotation: 90 });
  assert.ok(Math.abs(rotated.x - 50) < 0.01);
  assert.ok(Math.abs(rotated.y - 100) < 0.01);
  assert.ok(Math.abs(rotated.width - 50) < 0.01);
  assert.ok(Math.abs(rotated.height - 100) < 0.01);

  const doc = makeDoc([
    makeLayer({ id: "qr", kind: "graphic", style: "qrCode", x: 1600, y: 800, width: 200, height: 200, text: "https://qroma.studio" }),
    makeLayer({ id: "cta", kind: "text", x: 80, y: 960, width: 520, height: 40, text: "Más en https://example.org/datos," }),
    makeLayer({ id: "deco", kind: "text", text: "https://ignorar.org", design: { decorative: true } }),
    makeLayer({ id: "hidden", kind: "text", visible: false, text: "https://oculto.org" }),
    makeLayer({ id: "unsafe", kind: "graphic", style: "qrCode", text: "javascript:alert(1)" }),
    makeLayer({ id: "multi", kind: "text", text: "https://uno.org y https://dos.org" }),
  ]);
  const links = extractDocumentPdfLinks(doc);
  assert.equal(links.length, 2);
  assert.equal(links[0].url, "https://qroma.studio/");
  assert.equal(links[1].url, "https://example.org/datos");
});

test("buildSlidesPdf incrusta anotaciones /Link con /Rect invertido a coordenadas PDF y xref exacto", () => {
  const bytes = buildSlidesPdf(
    [
      {
        jpeg: minimalJpeg,
        width: 1920,
        height: 1080,
        name: "Portada",
        links: [
          { x: 100, y: 100, width: 200, height: 200, url: "https://qroma.studio/" },
          { x: 0, y: 0, width: 100, height: 50, url: "javascript:alert(1)" },
        ],
      },
      { jpeg: minimalJpeg, width: 1920, height: 1080, name: "Cierre" },
    ],
    "Links PDF",
  );
  const text = Buffer.from(bytes).toString("latin1");

  // Solo debe crearse el enlace válido (1 anotación), nunca javascript:.
  assert.match(text, /\/Annots \[13 0 R\]/);
  assert.doesNotMatch(text, /javascript:/i);
  assert.match(text, /\/Type \/Annot \/Subtype \/Link \/Rect \[75 585 225 735\] \/Border \[0 0 0\] \/A << \/S \/URI \/URI \(https:\/\/qroma\.studio\/\) >>/);
  // La página 2 no lleva /Annots.
  assert.match(text, /7 0 obj\n<< \/Type \/Page \/Parent 2 0 R [^\n]+ \/Contents 9 0 R >>/);

  // Verifica que cada entrada xref apunta realmente al inicio del objeto `N 0 obj`.
  const xrefMatch = /xref\n0 (\d+)\n([\s\S]+?)\ntrailer/.exec(text);
  assert.ok(xrefMatch);
  const total = Number(xrefMatch[1]);
  assert.equal(total, 14);
  const entries = xrefMatch[2].trim().split("\n");
  for (let id = 1; id < total; id += 1) {
    const offset = Number(entries[id].slice(0, 10));
    assert.ok(text.slice(offset).startsWith(`${id} 0 obj\n`), `offset inválido para objeto ${id}`);
  }
});

test("speakerNotes calcula conteo de palabras y tiempo estimado por lámina y por serie", () => {
  assert.equal(countSpeakerWords(""), 0);
  assert.equal(countSpeakerWords("   \n\t  "), 0);
  assert.equal(countSpeakerWords("Uno dos\ntres   cuatro"), 4);

  assert.equal(formatSpeakingDuration(0), "0 s");
  assert.equal(formatSpeakingDuration(45), "45 s");
  assert.equal(formatSpeakingDuration(60), "1 min");
  assert.equal(formatSpeakingDuration(135), "2 min 15 s");

  const oneMinute = Array.from({ length: defaultWordsPerMinute }, (_, i) => `pal${i}`).join(" ");
  assert.deepEqual(estimateSpeakingTime(oneMinute), { words: 130, seconds: 60, formatted: "1 min" });
  assert.deepEqual(estimateSpeakingTime(undefined), { words: 0, seconds: 0, formatted: "0 s" });

  const series = estimateSeriesSpeakingTime([oneMinute, "", oneMinute + " " + "extra ".repeat(65)]);
  assert.equal(series.slidesWithNotes, 2);
  assert.equal(series.totalSlides, 3);
  assert.equal(series.words, 325);
  assert.equal(series.seconds, 150);
  assert.equal(series.formatted, "2 min 30 s");
  assert.equal(series.wordsPerMinute, defaultWordsPerMinute);
});
