import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { documentSchema, fontNames, type LayerData, type TemplateDocument } from "../../src/editor/model.ts";
import { connectorBounds, connectorCaps, connectorPoints, targetCapRadii } from "../../src/editor/connectors.ts";
import { connectorCrossingWarnings } from "../../src/editor/connectorClearance.ts";
import { buildConnectorObstacles } from "../../src/editor/connectorGeometryCheck.ts";
import { seriesStripSheetLayout } from "../../src/editor/contactSheet.ts";
import { dimensionLineGeometry, dimensionLineLabelBounds, isDimensionLine } from "../../src/editor/dimensionLineGeometry.ts";
import { canvasFont } from "../../src/editor/fonts.ts";
import { missingGlyphWarnings } from "../../src/editor/glyphSupport.ts";
import { graphics } from "../../src/editor/graphics.ts";
import { paintedColors, paintedFont, paletteWarnings } from "../../src/editor/paletteAgreement.ts";
import { expandSeriesRecipe, projectPanoramicChanges, resolveSeriesPanoramicPalettes, seriesWantsStripPreview } from "../../src/editor/seriesComposition.ts";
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
    text: "⇒ 120 px",
  });
  const glyphWarns = missingGlyphWarnings(makeDoc([badGlyphCota]));
  assert.equal(glyphWarns.length, 1);
  assert.deepEqual(glyphWarns[0].glyphs, ["⇒"]);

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

test("Paquete 2 · Cotas dimensionLine solo protegen su etiqueta en CONNECTOR_CROSSING", () => {
  const cotaVacia = makeLayer("graphic", "Cota vacía", {
    style: "dimensionLine",
    x: 200,
    y: 400,
    width: 500,
    height: 40,
    text: "",
  });
  assert.equal(dimensionLineLabelBounds(cotaVacia), null);

  const cotaConTexto = makeLayer("graphic", "Cota 620 mm", {
    style: "dimensionLine",
    x: 200,
    y: 400,
    width: 500,
    height: 40,
    text: "620 mm",
    font: "IBM Plex Mono",
    fontSize: 18,
  });
  const labelBox = dimensionLineLabelBounds(cotaConTexto);
  assert.ok(labelBox);
  assert.ok(labelBox.width < 160, "La caja de obstáculo debe limitarse al texto, no a los 500 px de la cota");

  // Un conector que cruza solo el hilo fino izquierdo (x=280) no dispara aviso.
  const connPorHilo = makeLayer("graphic", "Conector por hilo", {
    style: "connector",
    x: 280,
    y: 260,
    width: 40,
    height: 300,
    connector: { start: { x: 0.5, y: 0 }, end: { x: 0.5, y: 1 }, thickness: 3, startCap: "none", endCap: "target" },
  });
  const docHilo = makeDoc([cotaVacia, cotaConTexto, connPorHilo]);
  assert.equal(
    buildConnectorObstacles(connPorHilo, docHilo.layers, docHilo.width, docHilo.height).some((o) => o.name === "Cota vacía"),
    false,
  );
  const measuredHilo = docHilo.layers.map((item, index) => ({
    index,
    name: item.name,
    kind: item.kind,
    bounds: { x: item.x, y: item.y, width: item.width, height: item.height },
  }));
  assert.equal(connectorCrossingWarnings(docHilo, measuredHilo).length, 0);

  // Un conector que cruza justo por el centro sobre la etiqueta "620 mm" sí dispara CONNECTOR_CROSSING.
  const connPorTexto = makeLayer("graphic", "Conector sobre texto", {
    style: "connector",
    x: 430,
    y: 260,
    width: 40,
    height: 300,
    connector: { start: { x: 0.5, y: 0 }, end: { x: 0.5, y: 1 }, thickness: 3, startCap: "none", endCap: "target" },
  });
  const docTexto = makeDoc([cotaConTexto, connPorTexto]);
  const measuredTexto = docTexto.layers.map((item, index) => ({
    index,
    name: item.name,
    kind: item.kind,
    bounds: { x: item.x, y: item.y, width: item.width, height: item.height },
  }));
  const warnings = connectorCrossingWarnings(docTexto, measuredTexto);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].crossed, "Cota 620 mm");

  // En vertical girada, el eje largo de la etiqueta se intercambia al alto.
  const cotaVert = makeLayer("graphic", "Cota vertical", {
    style: "dimensionLine",
    x: 800,
    y: 300,
    width: 40,
    height: 400,
    text: "400 mm",
    fontSize: 18,
  });
  const vLabel = dimensionLineLabelBounds(cotaVert);
  assert.ok(vLabel && vLabel.height > vLabel.width);
});

test("Paquete 2 · Paletas puente para capas panoramic que cruzan láminas distintas", () => {
  const series = {
    name: "Serie puente",
    base: { type: "blank", width: 1080, height: 1350, color: "#0b1020" },
    panoramic: [
      {
        op: "add",
        kind: "graphic",
        name: "Estrella puente",
        set: {
          style: "star4",
          x: 1034,
          y: 150,
          width: 92,
          height: 92,
          color: "#ec4899",
          design: { gradientFill: true, endColor: "#f59e0b", angle: 45 },
        },
      },
      {
        op: "add",
        kind: "graphic",
        name: "Acento solo L3",
        set: { style: "plain", x: 2400, y: 200, width: 120, height: 80, color: "#f59e0b" },
      },
    ],
    slides: [
      { name: "Aurora", palette: { colors: ["#0b1020", "#ec4899"], fonts: ["Oxanium"] }, changes: [] },
      { name: "Póster", palette: { colors: ["#ffd60a", "#f59e0b"], fonts: ["Anton"] }, changes: [] },
      { name: "Cierre", palette: { colors: ["#1f1016", "#f3d5a5"], fonts: ["Fraunces"] }, changes: [] },
    ],
  };

  const overrides = resolveSeriesPanoramicPalettes(series);
  // La estrella puente cruza 0 y 1: su override une ambas paletas en ambos índices.
  assert.ok(overrides.get(0)?.get("Estrella puente"));
  assert.ok(overrides.get(1)?.get("Estrella puente"));
  assert.equal(overrides.get(2)?.has("Estrella puente") ?? false, false);
  // La capa que solo aparece en la lámina 3 conserva la paleta estricta de la lámina 3.
  assert.equal(overrides.get(2)?.has("Acento solo L3") ?? false, false);

  const bridgeLayer = makeLayer("graphic", "Estrella puente", {
    style: "star4",
    color: "#ec4899",
    design: { gradientFill: true, endColor: "#f59e0b", angle: 45 },
  });
  const docSlide1: TemplateDocument = {
    ...makeDoc([bridgeLayer]),
    palette: { colors: ["#0b1020", "#ec4899"], fonts: ["Oxanium"] },
  };
  assert.equal(paletteWarnings(docSlide1).length, 1, "Sin override sí avisa sobre #f59e0b");
  assert.equal(
    paletteWarnings(docSlide1, { layerPaletteOverrides: overrides.get(0) }).length,
    0,
    "Con paleta puente acepta los colores de ambas láminas cruzadas",
  );

  // Un color ajeno a AMBAS láminas sigue disparando PALETTE_COLOR aunque la capa sea panorámica.
  const rogueBridge = makeLayer("graphic", "Estrella puente", {
    style: "star4",
    color: "#22c55e",
  });
  const rogueWarns = paletteWarnings(
    { ...docSlide1, layers: [rogueBridge] },
    { layerPaletteOverrides: overrides.get(0) },
  );
  assert.equal(rogueWarns.length, 1);
  assert.equal(rogueWarns[0].value, "#22c55e");

  // Si una de las dos láminas cruzadas no tiene paleta (`null`), el puente no se restringe.
  const openSeries = {
    ...series,
    slides: [
      { name: "Aurora", palette: { colors: ["#0b1020", "#ec4899"], fonts: ["Oxanium"] }, changes: [] },
      { name: "Libre", palette: null, changes: [] },
      { name: "Cierre", palette: { colors: ["#1f1016", "#f3d5a5"], fonts: ["Fraunces"] }, changes: [] },
    ],
  };
  const openOverrides = resolveSeriesPanoramicPalettes(openSeries);
  assert.equal(openOverrides.get(0)?.get("Estrella puente"), null);
  assert.equal(paletteWarnings(docSlide1, { layerPaletteOverrides: openOverrides.get(0) }).length, 0);
});
