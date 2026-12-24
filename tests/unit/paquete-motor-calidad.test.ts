import assert from "node:assert/strict";
import test from "node:test";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";
import { cutoutContentBounds, cutoutContentSpecOf, hasCutoutContentBox } from "../../src/editor/cutoutContentBox.ts";
import { cutoutContentOverflowWarnings } from "../../src/editor/cutoutOverflowWarning.ts";
import { lineGlyphCollisionWarnings } from "../../src/editor/lineGlyphCollisionWarning.ts";
import type { LayerData } from "../../src/editor/model.ts";
import { textLineWarnings } from "../../src/editor/textLineWarnings.ts";

/** Construye una capa mínima válida para ejercitar detectores puros sin lienzo Konva. */
function makeLayer(
  kind: LayerData["kind"],
  name: string,
  extra: Partial<LayerData> = {},
): LayerData {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    kind,
    x: 100,
    y: 100,
    width: 400,
    height: 300,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#ffffff",
    ink: "#141026",
    text: "",
    fontSize: 32,
    font: "Anton",
    bold: false,
    align: "left",
    assetId: null,
    maskId: null,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    enhanced: false,
    reflection: false,
    editable: [],
    style: "plain",
    ...extra,
  };
}

test("Paquete 1.1 · LINE_GLYPH_COLLISION detecta acentos y descendentes apretados sin falsos positivos", () => {
  // Caso real detectado en la lámina 04: Anton con leading 0.96 y tilde en ENERGÍA.
  const tight = lineGlyphCollisionWarnings(
    "Titulo sol",
    1,
    [{ text: "BATERÍA AL 100 %" }, { text: "CON ENERGÍA SOLAR" }],
    { font: "Anton", fontSize: 80, leading: 0.96 },
  );
  assert.equal(tight.length, 1);
  assert.equal(tight[0].code, "LINE_GLYPH_COLLISION");
  assert.equal(tight[0].severity, "info");
  assert.equal(tight[0].line, 1);
  assert.ok(tight[0].gapPx < 0, "Debe reportar solape negativo cuando la tilde invade el renglón superior");
  assert.ok(tight[0].recommendedLeading >= 1.15);
  assert.equal(isInfoWarning(tight[0]), true);

  // Al subir el interlineado por encima del recomendado desaparece el aviso.
  const clean = lineGlyphCollisionWarnings(
    "Titulo sol",
    1,
    [{ text: "BATERÍA AL 100 %" }, { text: "CON ENERGÍA SOLAR" }],
    { font: "Anton", fontSize: 80, leading: 1.18 },
  );
  assert.deepEqual(clean, []);

  // Combina descendente superior + acento mayúsculo inferior en fuente estándar.
  const descenderHit = lineGlyphCollisionWarnings(
    "Bajada",
    2,
    [{ text: "Algo mejor" }, { text: "ÁREA LIBRE" }],
    { font: "Inter Variable", fontSize: 36, leading: 1.05 },
  );
  assert.equal(descenderHit.length, 1);
  assert.ok(descenderHit[0].recommendedLeading >= 1.25);

  // Un solo renglón, leading holgado (>= 1.25) o texto normal con defaultLineHeight 1.04 sin choque real no emiten aviso.
  assert.deepEqual(lineGlyphCollisionWarnings("Corto", 0, [{ text: "ENERGÍA" }], { font: "Anton", fontSize: 80, leading: 0.9 }), []);
  assert.deepEqual(
    lineGlyphCollisionWarnings("Holgado", 0, [{ text: "Algo" }, { text: "ÁREA" }], { font: "Inter Variable", fontSize: 36, leading: 1.3 }),
    [],
  );
  assert.deepEqual(
    lineGlyphCollisionWarnings(
      "Cuerpo normal",
      0,
      [{ text: "Texto limpio dentro del papel" }, { text: "sin ningún desbordamiento" }],
      { font: "Bricolage Grotesque", fontSize: 24, leading: 1.04 },
    ),
    [],
  );

  // También se integra correctamente dentro de textLineWarnings.
  const bundled = textLineWarnings(
    "Titulo sol",
    1,
    "BATERÍA AL 100 %\nCON ENERGÍA SOLAR",
    {
      clipped: false,
      lines: [
        { text: "BATERÍA AL 100 %", width: 520 },
        { text: "CON ENERGÍA SOLAR", width: 540 },
      ],
      words: [],
    },
    false,
    { font: "Anton", fontSize: 80, leading: 0.96 },
  );
  assert.ok(bundled.some((warning) => warning.code === "LINE_GLYPH_COLLISION"));
});

test("Paquete 1.2 · studio-sello-lacre tiene contentBox medido píxel a píxel y proyecta con giro", () => {
  const spec = cutoutContentSpecOf("studio-sello-lacre");
  assert.ok(spec);
  assert.deepEqual(spec.naturalSize, { width: 960, height: 960 });
  assert.deepEqual(spec.contentBox, { left: 0.31, top: 0.31, right: 0.69, bottom: 0.69 });

  const seal = makeLayer("photo", "Sello lacre", {
    assetId: "studio-sello-lacre",
    x: 100,
    y: 200,
    width: 200,
    height: 200,
  });
  assert.equal(hasCutoutContentBox(seal), true);

  const box = cutoutContentBounds(seal);
  assert.ok(box !== null);
  assert.ok(Math.abs(box.x - (100 + 200 * 0.31)) < 0.5);
  assert.ok(Math.abs(box.y - (200 + 200 * 0.31)) < 0.5);
  assert.ok(Math.abs(box.width - 200 * 0.38) < 0.5);
  assert.ok(Math.abs(box.height - 200 * 0.38) < 0.5);
});

test("Paquete 1.2 · CUTOUT_CONTENT_OVERFLOW detecta texto que rebasa bordes de collage sin falsos positivos", () => {
  const paper = makeLayer("photo", "Papel cuadriculado", {
    assetId: "studio-hoja-papel-cuadriculado",
    x: 500,
    y: 400,
    width: 480,
    height: 360,
  });
  const safeBox = cutoutContentBounds(paper)!;

  const textOverflow = makeLayer("text", "Etiqueta estrellas", {
    x: safeBox.x + 12,
    y: safeBox.y + safeBox.height - 10,
    width: 220,
    height: 30,
    text: "5 / 5 confianza",
  });
  const textInside = makeLayer("text", "Título interno", {
    x: safeBox.x + 20,
    y: safeBox.y + 20,
    width: 200,
    height: 40,
    text: "Estudio 2020",
  });
  const textBehind = makeLayer("text", "Detrás del papel", {
    x: safeBox.x + 10,
    y: safeBox.y + safeBox.height - 5,
    width: 200,
    height: 30,
    text: "Fondo",
  });
  const frame = makeLayer("photo", "Marco instantáneo", {
    assetId: "studio-marco-instantaneo",
    x: 80,
    y: 400,
    width: 320,
    height: 320,
  });
  const photoInFrame = makeLayer("text", "Etiqueta sobre marco", {
    x: 110,
    y: 660,
    width: 260,
    height: 36,
    text: "Verano 2026",
  });

  const layers = [textBehind, paper, textOverflow, textInside, frame, photoInFrame];
  const measured = [
    { index: 0, name: textBehind.name, kind: "text" as const, bounds: { x: textBehind.x, y: textBehind.y, width: textBehind.width, height: textBehind.height }, text: { bounds: { x: textBehind.x, y: textBehind.y, width: textBehind.width, height: textBehind.height } } },
    { index: 1, name: paper.name, kind: "photo" as const, bounds: { x: paper.x, y: paper.y, width: paper.width, height: paper.height }, contentBox: safeBox },
    { index: 2, name: textOverflow.name, kind: "text" as const, bounds: { x: textOverflow.x, y: textOverflow.y, width: textOverflow.width, height: textOverflow.height }, text: { bounds: { x: textOverflow.x, y: textOverflow.y, width: textOverflow.width, height: textOverflow.height } } },
    { index: 3, name: textInside.name, kind: "text" as const, bounds: { x: textInside.x, y: textInside.y, width: textInside.width, height: textInside.height }, text: { bounds: { x: textInside.x, y: textInside.y, width: textInside.width, height: textInside.height } } },
    { index: 4, name: frame.name, kind: "photo" as const, bounds: { x: frame.x, y: frame.y, width: frame.width, height: frame.height }, contentBox: cutoutContentBounds(frame)! },
    { index: 5, name: photoInFrame.name, kind: "text" as const, bounds: { x: photoInFrame.x, y: photoInFrame.y, width: photoInFrame.width, height: photoInFrame.height }, text: { bounds: { x: photoInFrame.x, y: photoInFrame.y, width: photoInFrame.width, height: photoInFrame.height } } },
  ];

  const warnings = cutoutContentOverflowWarnings({ layers }, measured);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "CUTOUT_CONTENT_OVERFLOW");
  assert.equal(warnings[0].severity, "info");
  assert.equal(warnings[0].layer, "Etiqueta estrellas");
  assert.equal(warnings[0].target, "Papel cuadriculado");
  assert.ok(warnings[0].overflowPx.bottom > 10);
  assert.equal(isInfoWarning(warnings[0]), true);
});
