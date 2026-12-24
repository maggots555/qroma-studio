import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { anchorOpaqueKey, anchorPhotoVisibleBox, type AnchorOpaqueMap } from "../../src/editor/anchorBounds.ts";
import { curvedUnderlineRadialSign, curvedWavyArcPoints, curvedWordDecorationArcs } from "../../src/editor/curvedTextDecoration.ts";
import { formatChartValue } from "../../src/editor/chartExtras.ts";
import { wrapContactLabel } from "../../src/editor/contactSheetLabel.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { supportedSymbolsCatalog, unsupportedGlyphs } from "../../src/editor/glyphSupport.ts";
import { edgeOrigin, anchorOrigin } from "../../src/editor/layerLayout.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { paletteWarnings } from "../../src/editor/paletteAgreement.ts";
import { progressBarGeometry } from "../../src/editor/progressBarGeometry.ts";
import { expandSeriesRecipe, resolveSeriesSlideExtendedColors } from "../../src/editor/seriesComposition.ts";
import { styleWordChangeSchema } from "../../src/editor/styleWordChange.ts";
import { changeLayerFont } from "../../src/editor/typography.ts";
import { styleWord } from "../../src/editor/wordStyles.ts";
import { defaultWordMarkerColor, resolveWordUnderlineColor, wavyUnderlinePoints, wordStrikeSegments, wordUnderlineSegments } from "../../src/editor/wordTextDecoration.ts";

/** Crea un documento mínimo válido para probar el contrato v1 y las revisiones de paleta. */
function baseDoc() {
  return blank("Pruebas Paquete 1", 1080, 1350);
}

test("Paquete 1 · Qroma Math cubre operadores matemáticos reales y rechaza glifos fuera del WOFF2", () => {
  const fontPath = path.resolve("public/assets/fonts/qroma-math-400.woff2");
  const boldFontPath = path.resolve("public/assets/fonts/qroma-math-700.woff2");
  assert.equal(fs.existsSync(fontPath), true, "Debe existir public/assets/fonts/qroma-math-400.woff2");
  assert.equal(fs.existsSync(boldFontPath), true, "Debe existir public/assets/fonts/qroma-math-700.woff2");
  assert.ok(fs.statSync(fontPath).size > 500, "El archivo WOFF2 400 debe contener datos reales");
  assert.ok(fs.statSync(boldFontPath).size > 500, "El archivo WOFF2 700 debe contener datos reales");

  // Operadores ahora cubiertos por fuentes latinas, Latin-1 y Qroma Math.
  assert.deepEqual(unsupportedGlyphs("± × ÷ ° − ≈ ≠ ≤ ≥ ∞ √ ≅"), []);
  // Símbolos fuera del subconjunto siguen disparando MISSING_GLYPH.
  assert.deepEqual(unsupportedGlyphs("⇒ 🚀"), ["⇒", "🚀"]);

  const catalog = supportedSymbolsCatalog(false);
  assert.ok(catalog.families.includes("Qroma Math"));
  assert.ok("math" in catalog.groups);
});

test("Paquete 1 · wrapContactLabel envuelve IDs largos en 2 renglones legibles por separadores", () => {
  // Simula una fuente monoespaciada de 6 px por carácter y ancho máximo de 188 px (~31 caracteres).
  const measure = (value: string) => value.length * 6;
  assert.deepEqual(wrapContactLabel("studio-nota-adhesiva", measure, 188), ["studio-nota-adhesiva"]);

  const wrapped = wrapContactLabel("studio-garabato-monito-temporizador", measure, 188);
  assert.equal(wrapped.length, 2);
  assert.equal(wrapped.join(""), "studio-garabato-monito-temporizador");
  assert.ok(wrapped.every((line) => !line.endsWith("…")), "Debe leerse completo sin truncarse");
  assert.ok(wrapped[0]!.endsWith("-"), "Debe cortar en un guión natural");

  const unbroken = wrapContactLabel("a".repeat(70), measure, 120);
  assert.equal(unbroken.length, 2);
  assert.ok(unbroken.every((line) => measure(line) <= 120));
});

test("Paquete 1 · anchor usa silueta visible (opaqueBounds) en recortes transparentes para edge y outside", () => {
  const sheet = layer("photo", "Hoja", {
    x: 500,
    y: 600,
    width: 400,
    height: 400,
    assetId: "studio-hoja-papel-cuadriculado",
    fit: "contain",
    photoZoom: 1,
  });
  const tape = layer("photo", "Cinta", {
    x: 100,
    y: 100,
    width: 160,
    height: 80,
    assetId: "studio-cinta-kraft",
    fit: "contain",
    photoZoom: 1,
  });
  const opaqueMap: AnchorOpaqueMap = new Map([
    [anchorOpaqueKey("studio-hoja-papel-cuadriculado", null), {
      width: 400,
      height: 400,
      opaqueBounds: { left: 0.05, top: 0.15, right: 0.95, bottom: 0.85 },
    }],
    [anchorOpaqueKey("studio-cinta-kraft", null), {
      width: 160,
      height: 80,
      opaqueBounds: { left: 0.05, top: 0.25, right: 0.95, bottom: 0.75 },
    }],
  ]);

  const sheetBox = anchorPhotoVisibleBox(sheet, opaqueMap)!;
  const tapeBox = anchorPhotoVisibleBox(tape, opaqueMap)!;
  assert.equal(sheetBox.y, 660); // 600 + 0.15 * 400
  assert.equal(tapeBox.height, 40); // (0.75 - 0.25) * 80

  const edge = edgeOrigin(tape, sheetBox, "top", 0, tapeBox);
  // El centro visual vertical de la cinta (edge.y + 0.25*80 + 20) debe caer exactamente sobre y=660.
  assert.equal(edge.y + 20 + 20, sheetBox.y);

  const outside = anchorOrigin(tape, sheetBox, "top", 10, tapeBox);
  // El borde visual inferior de la cinta (outside.y + 60) queda a 10 px arriba del borde visible de la hoja (660).
  assert.equal(outside.y + 60, sheetBox.y - 10);

  // Una foto ausente en el mapa opaco no inventa caja.
  assert.equal(anchorPhotoVisibleBox(layer("text", "Texto", { text: "hola" }), opaqueMap), undefined);
});

test("Paquete 1 · underline y strike en style-word validan contrato v1, se limpian y fusionan tramos", () => {
  const title = layer("text", "Titular", {
    text: "Datos reales sin mitos",
    font: "Arial",
    italic: true,
  });
  // Aplica subrayado marker a "Datos reales" y tachado a "mitos".
  title.wordStyles = styleWord(title, { match: "Datos reales" }, { underline: "marker", italic: true });
  title.wordStyles = styleWord(title, { match: "mitos" }, { strike: true, underline: "wavy" });

  const doc = { ...baseDoc(), layers: [...baseDoc().layers, title] };
  assert.equal(documentSchema.safeParse(doc).success, true);

  // Esquema de receta style-word acepta underline/strike y null para quitarlos.
  const schema = styleWordChangeSchema(documentSchema.shape.name);
  assert.equal(schema.safeParse({
    op: "style-word",
    layer: "Titular",
    match: "mitos",
    set: { underline: "solid", strike: false },
  }).success, true);
  assert.equal(schema.safeParse({
    op: "style-word",
    layer: "Titular",
    match: "mitos",
    set: { underline: null, strike: null },
  }).success, true);
  assert.equal(schema.safeParse({
    op: "style-word",
    layer: "Titular",
    match: "mitos",
    set: { underline: "dotted" },
  }).success, false);

  // Al cambiar a una fuente sin cursiva, se conserva la entrada porque aún tiene underline/strike.
  const fontPatch = changeLayerFont(title, "Anton");
  assert.ok(fontPatch.wordStyles?.words.length === 3);
  assert.equal(fontPatch.wordStyles?.words[0]?.underline, "marker");
  assert.equal(fontPatch.wordStyles?.words[2]?.strike, true);

  // Quitar solo underline deja el strike intacto; quitar ambos borra la entrada.
  const clearedUnderline = styleWord(title, { match: "mitos" }, { underline: null });
  const mitosEntry = clearedUnderline?.words.find((w) => w.index === 3);
  assert.equal(mitosEntry?.underline, undefined);
  assert.equal(mitosEntry?.strike, true);

  // Fusión de segmentos contiguos en un mismo renglón.
  const line = {
    x: 20,
    baseline: 100,
    words: [
      { x: 0, width: 80, fontSize: 40, ink: "#141413", underline: "marker" as const },
      { x: 92, width: 90, fontSize: 40, ink: "#141413", underline: "marker" as const },
      { x: 194, width: 50, fontSize: 40, ink: "#e8453c", underline: "wavy" as const, strike: true },
      { x: 256, width: 60, fontSize: 40, ink: "#e8453c", strike: true },
    ],
  };
  const underlines = wordUnderlineSegments(line);
  assert.equal(underlines.length, 2);
  assert.equal(underlines[0]?.style, "marker");
  assert.equal(underlines[0]?.color, defaultWordMarkerColor, "marker en tinta oscura debe usar amarillo resaltador por defecto");
  assert.ok(underlines[0]!.width > 182, "Debe fusionar las dos primeras palabras");
  assert.equal(underlines[1]?.style, "wavy");
  assert.equal(underlines[1]?.y, 100 + 40 * 0.19, "wavy debe tener despeje óptico bajo descendentes");
  assert.equal(resolveWordUnderlineColor("marker", "#141413", "#56d4c4"), "#56d4c4");
  assert.equal(resolveWordUnderlineColor("marker", "#faf4e8"), "#faf4e8");
  assert.equal(resolveWordUnderlineColor("solid", "#141413"), "#141413");

  // paletteWarnings vigila underlineColor cuando se define explícitamente en wordStyles.
  const colorTitle = layer("text", "Color underline", { text: "Hola mundo", ink: "#141413" });
  colorTitle.wordStyles = styleWord(colorTitle, { match: "Hola" }, { underline: "marker", underlineColor: "#ff00aa" });
  const ulDoc = {
    ...baseDoc(),
    palette: { colors: ["#faf4e8", "#141413"], fonts: ["Arial" as const] },
    layers: [baseDoc().layers[0]!, colorTitle],
  };
  assert.ok(paletteWarnings(ulDoc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#ff00aa"));

  // Despeje óptico de solid.
  const solidSegs = wordUnderlineSegments({
    x: 0, baseline: 100,
    words: [{ x: 0, width: 60, fontSize: 40, ink: "#141413", underline: "solid" }],
  });
  assert.equal(solidSegs[0]?.y, 100 + 40 * 0.17);
  const wavePts = wavyUnderlinePoints(underlines[1]!);
  assert.ok(wavePts.length >= 8);
  assert.ok(wavePts.some((pt) => pt.y !== underlines[1]!.y), "La onda debe oscilar verticalmente");

  const strikes = wordStrikeSegments(line);
  assert.equal(strikes.length, 1, "Debe fusionar ambas palabras tachadas del mismo color");
  assert.ok(strikes[0]!.width > 120);
});

test("Paquete 1 · progressBar marca activeSegmentColor solo en modo segmentado y se vigila en paleta", () => {
  const segmented = layer("graphic", "Progreso", {
    style: "progressBar",
    width: 400,
    height: 12,
    color: "#1b8a7e",
    design: { segments: 7, progress: 42.9, activeSegmentColor: "#e8453c" },
  });
  const bar = progressBarGeometry(segmented);
  assert.equal(bar.activeSegmentIndex, 2); // 3/7 = 42.86 % -> índices 0, 1, 2 llenos; 2 es el activo.
  assert.equal(bar.segmentBoxes[2]?.isActive, true);
  assert.equal(bar.segmentBoxes[1]?.isActive, false);
  assert.equal(bar.segmentBoxes[3]?.fillWidth, 0, "42.9 % en 7 segmentos no debe dejar astilla en el bloque 4");
  assert.equal(bar.activeSegmentColor, "#e8453c");

  // En barra continua (`segments: 1`), activeSegmentColor no aplica.
  const continuous = layer("graphic", "Continua", {
    style: "progressBar",
    width: 400,
    height: 12,
    color: "#1b8a7e",
    design: { segments: 1, progress: 50, activeSegmentColor: "#e8453c" },
  });
  assert.equal(progressBarGeometry(continuous).activeSegmentColor, undefined);

  // paletteWarnings vigila activeSegmentColor en modo segmentado.
  const doc = {
    ...baseDoc(),
    palette: { colors: ["#faf4e8", "#1b8a7e"], fonts: ["Arial" as const] },
    layers: [baseDoc().layers[0]!, segmented],
  };
  const warnings = paletteWarnings(doc);
  assert.ok(warnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#e8453c"));
});

test("Paquete 1 · chartPercentSpace agrega espacio inseparable antes de % en barChart, sparkline y donutChart", () => {
  assert.equal(formatChartValue(40, "percent"), "40%");
  assert.equal(formatChartValue(40, "percent", { percentSpace: true }), "40\u00a0%");
  assert.equal(formatChartValue(Number.NaN, "percent", { percentSpace: true }), "0\u00a0%");

  const donutDefault = donutChartGeometry(layer("graphic", "Dona", {
    style: "donutChart",
    width: 300,
    height: 300,
    design: { chartValues: [40, 60], chartShowValues: true },
  }));
  assert.equal(donutDefault.slices[0]?.percentText, "40%");

  const donutSpaced = donutChartGeometry(layer("graphic", "Dona", {
    style: "donutChart",
    width: 300,
    height: 300,
    design: { chartValues: [40, 60], chartShowValues: true, chartPercentSpace: true },
  }));
  assert.equal(donutSpaced.slices[0]?.percentText, "40\u00a0%");
});

test("Paquete 1 · paletteExtend en series resuelve tokens, valida hex y no muta doc.palette", () => {
  const series = {
    base: { type: "blank", width: 1080, height: 1350, color: "#faf4e8" },
    palette: { colors: ["#faf4e8", "#141413"], fonts: ["Arial"] },
    tokens: { darkAccent: "#56d4c4" },
    shared: [],
    slides: [
      { name: "Portada", changes: [] },
      { name: "Datos", paletteExtend: ["$darkAccent", "#ff8f87"], changes: [] },
    ],
  };
  const expanded = expandSeriesRecipe(series);
  assert.equal(expanded.length, 2);
  const extended = resolveSeriesSlideExtendedColors(series);
  assert.deepEqual(extended.get(1), ["#56d4c4", "#ff8f87"]);
  assert.equal(extended.get(0), undefined);

  // paletteWarnings acepta el color extendido sin modificar doc.palette.
  const doc = {
    ...baseDoc(),
    palette: { colors: ["#faf4e8", "#141413"], fonts: ["Arial" as const] },
    layers: [
      baseDoc().layers[0]!,
      layer("badge", "Etiqueta", { color: "#56d4c4", ink: "#141413", text: "Dato" }),
    ],
  };
  assert.ok(paletteWarnings(doc).some((w) => w.value === "#56d4c4"));
  assert.equal(paletteWarnings(doc, { extendedColors: extended.get(1) }).length, 0);
  assert.deepEqual(doc.palette.colors, ["#faf4e8", "#141413"]);

  // Un valor no hexadecimal en paletteExtend falla con error claro de lámina.
  assert.throws(() => expandSeriesRecipe({
    ...series,
    slides: [
      { name: "Portada", changes: [] },
      { name: "Datos", paletteExtend: ["no-es-hex"], changes: [] },
    ],
  }), /paletteExtend/);
});

test("Paquete 1 · curvedWordDecorationArcs calcula subrayado y tachado en arcos, sonrisas y textRing invertido", () => {
  assert.equal(curvedUnderlineRadialSign(true, false), -1);
  assert.equal(curvedUnderlineRadialSign(false, false), 1);
  assert.equal(curvedUnderlineRadialSign(true, true), 1);

  const words = [
    { startPhi: -0.4, endPhi: -0.1, fontSize: 40, ink: "#141413", centerX: 500, centerY: 500, baselineRadius: 200, underline: "wavy" as const },
    { startPhi: -0.05, endPhi: 0.25, fontSize: 40, ink: "#141413", centerX: 500, centerY: 500, baselineRadius: 200, underline: "wavy" as const },
    { startPhi: 0.4, endPhi: 0.7, fontSize: 40, ink: "#e8453c", centerX: 500, centerY: 500, baselineRadius: 200, inverted: true, underline: "solid" as const, strike: true },
  ];
  const upwardArcs = curvedWordDecorationArcs(words, true);
  // 1 onda fusionada (2 primeras palabras) + 1 línea sólida invertida + 1 tachado invertido.
  assert.equal(upwardArcs.length, 3);
  const wave = upwardArcs.find((a) => a.kind === "wavy")!;
  assert.ok(wave.radius < 200, "En bóveda superior el subrayado va hacia adentro del arco");
  const pts = curvedWavyArcPoints(wave, true);
  assert.ok(pts.length >= 12);
  const radii = pts.map((p) => Math.hypot(p.x - 500, p.y - 500));
  assert.ok(Math.max(...radii) - Math.min(...radii) > 2, "La onda curva debe oscilar radialmente");

  const solidInv = upwardArcs.find((a) => a.kind === "solid")!;
  const strikeInv = upwardArcs.find((a) => a.kind === "strike")!;
  assert.ok(solidInv.radius > 200, "En mitad inferior derecha el subrayado va hacia afuera");
  assert.ok(strikeInv.radius < 200, "En mitad inferior derecha el tachado va hacia adentro");

  // No fusiona palabras consecutivas si una es invertida y la otra no.
  const mixed = curvedWordDecorationArcs([
    { startPhi: 0, endPhi: 0.2, fontSize: 40, ink: "#141413", centerX: 0, centerY: 0, baselineRadius: 200, underline: "solid" as const },
    { startPhi: 0.25, endPhi: 0.45, fontSize: 40, ink: "#141413", centerX: 0, centerY: 0, baselineRadius: 200, inverted: true, underline: "solid" as const },
  ], true);
  assert.equal(mixed.length, 2);
});
