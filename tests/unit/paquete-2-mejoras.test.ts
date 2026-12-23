import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { documentSchema, fontNames, type LayerData, type TemplateDocument } from "../../src/editor/model.ts";
import { connectorBounds, connectorCaps, connectorPoints, targetCapRadii } from "../../src/editor/connectors.ts";
import { seriesStripSheetLayout } from "../../src/editor/contactSheet.ts";
import { dimensionLineGeometry, isDimensionLine } from "../../src/editor/dimensionLineGeometry.ts";
import { canvasFont } from "../../src/editor/fonts.ts";
import { missingGlyphWarnings } from "../../src/editor/glyphSupport.ts";
import { graphics } from "../../src/editor/graphics.ts";
import { paintedColors, paintedFont } from "../../src/editor/paletteAgreement.ts";
import { expandSeriesRecipe, projectPanoramicChanges, seriesWantsStripPreview } from "../../src/editor/seriesComposition.ts";
import { isTextMarquee, marqueeRepeatCount, normalizeMarqueeUnit } from "../../src/editor/textMarquee.ts";

/** Construye una capa mínima válida para validar cálculos y esquema v1. */
function makeLayer(kind: LayerData["kind"], name: string, overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `id-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    kind,
    name,
    x: 0,
    y: 0,
    width: 300,
    height: 120,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#2563eb",
    ink: "#0f172a",
    text: "",
    fontSize: 32,
    font: "Inter Variable",
    bold: false,
    align: "left",
    assetId: null,
    maskId: null,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    enhanced: false,
    reflection: false,
    style: "plain",
    editable: [],
    ...overrides,
  };
}

/** Envuelve capas dentro de una plantilla mínima 1080×1350. */
function makeDoc(layers: LayerData[]): TemplateDocument {
  return {
    schemaVersion: 1,
    id: "test-paquete-2",
    type: "template",
    name: "Prueba paquete 2",
    revision: 1,
    source: null,
    width: 1080,
    height: 1350,
    layers,
  };
}

test("Paquete 2 · Fuente manuscrita Caveat registrada con pesos 400, 700 y licencia OFL", () => {
  assert.ok(fontNames.includes("Caveat"));
  assert.equal(canvasFont("Caveat"), "Qroma Caveat");
  const fontsDir = path.resolve("public/assets/fonts");
  for (const file of ["caveat-400.woff2", "caveat-700.woff2", "LICENCIA-caveat.txt"]) {
    const full = path.join(fontsDir, file);
    assert.ok(fs.existsSync(full), `Falta el archivo ${full}`);
    assert.ok(fs.statSync(full).size > 1000, `Archivo demasiado pequeño: ${full}`);
  }
  const layer = makeLayer("text", "Nota manuscrita", { font: "Caveat", text: "¡Hecho a mano!", bold: true });
  assert.equal(documentSchema.safeParse(makeDoc([layer])).success, true);
});

test("Paquete 2 · Banda tipográfica repetida textMarquee", () => {
  assert.equal(normalizeMarqueeUnit("★ 2×1\nQROMA"), "★ 2×1 QROMA ");
  assert.equal(normalizeMarqueeUnit("   "), "");
  assert.equal(marqueeRepeatCount(1000, 250), 5);
  assert.equal(marqueeRepeatCount(50000, 10), 200);

  const marquee = makeLayer("text", "Cinta promo", {
    style: "textMarquee",
    width: 1080,
    height: 70,
    text: "★ 2×1 ★ EDITABLE",
    fontSize: 36,
    bold: true,
    ink: "#141414",
  });
  assert.equal(isTextMarquee(marquee), true);
  assert.equal(documentSchema.safeParse(makeDoc([marquee])).success, true);

  // Rechaza textMarquee fuera de capas de texto libre sin imagen.
  const invalidBadge = makeLayer("badge", "Badge inválido", { style: "textMarquee", text: "X" });
  assert.equal(documentSchema.safeParse(makeDoc([invalidBadge])).success, false);
});

test("Paquete 2 · Remate target en conectores y línea de cota dimensionLine", () => {
  assert.ok(connectorCaps.includes("target"));
  const connector = makeLayer("graphic", "Callout mira", {
    style: "connector",
    color: "#38bdf8",
    connector: {
      start: { x: 0, y: 0.5 },
      end: { x: 1, y: 0.5 },
      startCap: "none",
      endCap: "target",
      thickness: 3,
    },
  });
  assert.equal(documentSchema.safeParse(makeDoc([connector])).success, true);

  // La caja de `connectorBounds` incluye el radio real del anillo exterior de `target` (con y sin contorno).
  const targetPts = connectorPoints(connector, new Map());
  const targetBounds = connectorBounds(connector, targetPts);
  const targetRadii = targetCapRadii(3 * 1.25, 3, 0);
  assert.ok(
    targetBounds.height >= targetRadii.outerRadius * 2 - 0.01,
    `connectorBounds.height=${targetBounds.height} no cubre target outerRadius=${targetRadii.outerRadius}`,
  );
  const outlinedTarget = makeLayer("graphic", "Callout mira borde", {
    style: "connector",
    connector: { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 }, startCap: "target", endCap: "target", thickness: 4, outlineWidth: 3 },
  });
  const outlinedBounds = connectorBounds(outlinedTarget, connectorPoints(outlinedTarget, new Map()));
  const outlinedRadii = targetCapRadii(4 * 1.25, 4, 3);
  assert.ok(outlinedBounds.height >= outlinedRadii.outerRadius * 2 - 0.01);

  assert.ok(graphics.dimensionLine);
  const horiz = makeLayer("graphic", "Cota horizontal", {
    style: "dimensionLine",
    width: 320,
    height: 44,
    color: "#0f172a",
    ink: "#dc2626",
    text: "145 mm",
    font: "IBM Plex Mono",
    fontSize: 20,
  });
  assert.equal(isDimensionLine(horiz), true);
  const hGeo = dimensionLineGeometry(horiz);
  assert.equal(hGeo.orientation, "horizontal");
  assert.equal(hGeo.shaftSegments.length, 2, "Debe partir el trazo cuando hay etiqueta de medida");
  assert.equal(hGeo.labelCenter.rotation, 0);
  assert.deepEqual(paintedColors(horiz), ["#0f172a", "#dc2626"]);
  assert.equal(paintedFont(horiz), "IBM Plex Mono");
  assert.equal(documentSchema.safeParse(makeDoc([horiz])).success, true);

  // Con override medido en Konva, el hueco del trazo y la fuente reflejan la medición exacta.
  const fittedGeo = dimensionLineGeometry(horiz, { fontSize: 16, labelGap: 92 });
  assert.equal(fittedGeo.fontSize, 16);
  assert.equal(fittedGeo.labelGap, 92);

  // La etiqueta de una cota también pasa por la revisión de glifos faltantes (`MISSING_GLYPH`).
  const badGlyphCota = makeLayer("graphic", "Cota glifo", {
    style: "dimensionLine",
    width: 320,
    height: 44,
    text: "≈ 120 px",
  });
  const glyphWarns = missingGlyphWarnings(makeDoc([badGlyphCota]));
  assert.equal(glyphWarns.length, 1);
  assert.deepEqual(glyphWarns[0].glyphs, ["≈"]);

  const vert = makeLayer("graphic", "Cota vertical", {
    style: "dimensionLine",
    width: 44,
    height: 280,
    color: "#0f172a",
    text: "",
  });
  const vGeo = dimensionLineGeometry(vert);
  assert.equal(vGeo.orientation, "vertical");
  assert.equal(vGeo.shaftSegments.length, 1, "Sin etiqueta traza una sola barra continua");
  assert.equal(vGeo.labelCenter.rotation, -90);
});

test("Paquete 2 · Serie panorámica continua (panoramic) y tira sin márgenes (stripPreview)", () => {
  const panoramic = [
    {
      op: "add",
      kind: "graphic",
      name: "Cinta continua",
      set: { style: "plain", x: 780, y: 500, width: 640, height: 80, color: "#ec4899" },
    },
  ];
  const slide0 = projectPanoramicChanges(panoramic, 0, 1080) as Array<{ set: { x: number } }>;
  const slide1 = projectPanoramicChanges(panoramic, 1, 1080) as Array<{ set: { x: number } }>;
  const slide2 = projectPanoramicChanges(panoramic, 2, 1080);
  assert.equal(slide0.length, 1);
  assert.equal(slide0[0].set.x, 780);
  assert.equal(slide1.length, 1);
  assert.equal(slide1[0].set.x, -300);
  assert.equal(slide2.length, 0);

  const seriesInput = {
    name: "Carrusel panorámico",
    base: { type: "blank", width: 1080, height: 1350, color: "#0f172a" },
    stripPreview: true,
    panoramic,
    slides: [
      { name: "Lámina 1", changes: [] },
      { name: "Lámina 2", changes: [] },
      { name: "Lámina 3", changes: [] },
    ],
  };
  assert.equal(seriesWantsStripPreview(seriesInput), true);
  const expanded = expandSeriesRecipe(seriesInput);
  assert.equal(expanded.length, 3);
  const s1Changes = (expanded[0].recipe as { changes: Array<{ name?: string; set?: { x?: number } }> }).changes;
  const s2Changes = (expanded[1].recipe as { changes: Array<{ name?: string; set?: { x?: number } }> }).changes;
  const s3Changes = (expanded[2].recipe as { changes: Array<{ name?: string }> }).changes;
  assert.equal(s1Changes.find((c) => c.name === "Cinta continua")?.set?.x, 780);
  assert.equal(s2Changes.find((c) => c.name === "Cinta continua")?.set?.x, -300);
  assert.equal(s3Changes.find((c) => c.name === "Cinta continua"), undefined);

  // Distribución de tira continua: las celdas se tocan exactamente borde con borde (gap = 0).
  const strip = seriesStripSheetLayout(3, 1080, 1350);
  assert.equal(strip.cells[1].x, strip.cells[0].x + strip.cells[0].width);
  assert.equal(strip.cells[2].x, strip.cells[1].x + strip.cells[1].width);
});
