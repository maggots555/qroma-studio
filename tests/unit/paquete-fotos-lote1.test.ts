import assert from "node:assert/strict";
import { test } from "node:test";
import { countWarningsBySeverity, isInfoWarning, sortWarningsBySeverity } from "../../src/editor/compactMeasurement.ts";
import { decorationBehindTextWarnings } from "../../src/editor/decorationBehindTextWarning.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import {
  photoKeepZoneWarnings,
  projectPhotoKeepZone,
  projectPhotoKeepZones,
} from "../../src/editor/photoKeepZones.ts";
import { seriesSharedLayerNames } from "../../src/editor/seriesComposition.ts";
import { groupSharedPaletteWarnings } from "../../src/editor/seriesPaletteSummary.ts";

test("groupSharedPaletteWarnings agrupa avisos repetidos de capas shared en 2+ láminas", () => {
  const sharedNames = new Set(["EncabezadoSerie", "PieIzq"]);
  const result = groupSharedPaletteWarnings(
    [
      {
        index: 1,
        warnings: [
          { code: "PALETTE_COLOR", severity: "info", layer: "EncabezadoSerie", value: "#6f5960" },
          { code: "PALETTE_COLOR", severity: "info", layer: "AdornoPropio", value: "#d6a9a5" },
        ],
      },
      {
        index: 2,
        warnings: [
          { code: "PALETTE_COLOR", severity: "info", layer: "EncabezadoSerie", value: "#6f5960" },
          { code: "PALETTE_COLOR", severity: "info", layer: "PieIzq", value: "#6f5960" },
        ],
      },
      {
        index: 3,
        warnings: [
          { code: "PALETTE_COLOR", severity: "info", layer: "EncabezadoSerie", value: "#6f5960" },
        ],
      },
    ],
    sharedNames,
  );

  assert.equal(result.sharedWarnings.length, 1);
  assert.deepEqual(result.sharedWarnings[0], {
    code: "PALETTE_COLOR",
    severity: "info",
    layer: "EncabezadoSerie",
    value: "#6f5960",
    count: 3,
    slides: [1, 2, 3],
    shared: true,
  });
  // AdornoPropio (no es shared) y PieIzq (solo apareció en la lámina 2) permanecen en su lámina.
  assert.equal(result.slides[0].warnings.length, 1);
  assert.equal(result.slides[0].warnings[0].layer, "AdornoPropio");
  assert.equal(result.slides[1].warnings.length, 1);
  assert.equal(result.slides[1].warnings[1], undefined);
  assert.equal(result.slides[1].warnings[0].layer, "PieIzq");
  assert.equal(result.slides[2].warnings.length, 0);
});

test("groupSharedPaletteWarnings conserva avisos intactos cuando solo se mide una lámina", () => {
  const result = groupSharedPaletteWarnings(
    [{ index: 4, warnings: [{ code: "PALETTE_COLOR", severity: "info", layer: "EncabezadoSerie", value: "#6f5960" }] }],
    new Set(["EncabezadoSerie"]),
  );
  assert.equal(result.sharedWarnings.length, 0);
  assert.equal(result.slides[0].warnings.length, 1);
});

test("seriesSharedLayerNames extrae únicamente las capas agregadas en shared", () => {
  const names = seriesSharedLayerNames({
    base: { type: "blank", width: 1080, height: 1350 },
    shared: [
      { op: "add", kind: "text", name: "EncabezadoSerie", set: { text: "Hola" } },
      { op: "edit", layer: "Fondo", set: { color: "#faf4eb" } },
      { op: "add", kind: "graphic", name: "BarraProgreso", set: { style: "progressBar" } },
    ],
    slides: [
      { name: "01", changes: [] },
      { name: "02", changes: [] },
    ],
  });
  assert.deepEqual([...names].sort(), ["BarraProgreso", "EncabezadoSerie"]);
});

test("decorationBehindTextWarnings detecta confeti detrás de texto y omite superficies escribibles", () => {
  const doc = blank("Prueba confeti", 1080, 1350);
  const confetti = layer("photo", "Confeti", { x: 40, y: 90, width: 1000, height: 340, opacity: 0.28, assetId: "studio-confeti" });
  const sticky = layer("photo", "Nota", { x: 40, y: 600, width: 280, height: 280, opacity: 1, assetId: "studio-nota-adhesiva" });
  const label = layer("text", "Etiqueta", { x: 300, y: 120, width: 400, height: 48, text: "nuestro futuro" });
  const stickyText = layer("text", "TextoNota", { x: 80, y: 660, width: 200, height: 140, text: "hola" });
  doc.layers.push(confetti, sticky, label, stickyText);

  const measured = [
    { index: 1, name: "Confeti", kind: "photo" as const, bounds: { x: 40, y: 90, width: 1000, height: 340 }, opaqueBounds: { x: 80, y: 100, width: 920, height: 300 } },
    {
      index: 2,
      name: "Nota",
      kind: "photo" as const,
      bounds: { x: 40, y: 600, width: 280, height: 280 },
      opaqueBounds: { x: 60, y: 620, width: 240, height: 240 },
      contentBox: { x: 80, y: 640, width: 200, height: 200 },
    },
    { index: 3, name: "Etiqueta", kind: "text" as const, bounds: { x: 300, y: 120, width: 400, height: 48 }, text: { bounds: { x: 300, y: 120, width: 400, height: 48 } } },
    { index: 4, name: "TextoNota", kind: "text" as const, bounds: { x: 80, y: 660, width: 200, height: 140 }, text: { bounds: { x: 80, y: 660, width: 200, height: 140 } } },
  ];

  const warnings = decorationBehindTextWarnings(doc, measured);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "DECORATION_BEHIND_TEXT");
  assert.equal(warnings[0].layer, "Etiqueta");
  assert.equal(warnings[0].target, "Confeti");
  assert.equal(isInfoWarning(warnings[0]), true);
  assert.deepEqual(countWarningsBySeverity(warnings), { total: 1, issueCount: 0, infoCount: 1 });
  assert.equal(sortWarningsBySeverity([warnings[0], { code: "TEXT_COVERED" }])[0].code, "TEXT_COVERED");
});

test("photoKeepZones valida el contrato en documentSchema y detecta recortes y capas encima", () => {
  const doc = blank("Zonas", 1080, 1350);
  const photo = layer("photo", "FotoPareja", {
    x: 280,
    y: 200,
    width: 520,
    height: 600,
    fit: "cover",
    focusX: 0.5,
    focusY: 0.9,
    assetId: "pareja",
    design: {
      photoKeepZones: [{ label: "Texto nuestra", x: 0.2, y: 0.0, width: 0.6, height: 0.14 }],
    },
  });
  const tape = layer("photo", "Cinta", { x: 380, y: 200, width: 220, height: 70, assetId: "studio-cinta-adhesiva" });
  const texture = layer("graphic", "Grano", { x: 0, y: 0, width: 1080, height: 1350, style: "patGrain", opacity: 0.2 });
  doc.layers.push(photo, tape, texture);

  // El documento válido con zonas protegidas en photo pasa Zod 4.
  assert.equal(documentSchema.safeParse(doc).success, true);

  // Una zona fuera de rango [0..1] se rechaza.
  const outOfRange = structuredClone(doc);
  outOfRange.layers[1].design!.photoKeepZones = [{ x: 0.8, y: 0.1, width: 0.4, height: 0.2 }];
  assert.equal(documentSchema.safeParse(outOfRange).success, false);

  // Una zona en una capa de texto se rechaza.
  const onText = blank("Invalida", 1080, 1350);
  onText.layers.push(layer("text", "Titulo", {
    text: "hola",
    design: { photoKeepZones: [{ x: 0.1, y: 0.1, width: 0.5, height: 0.2 }] },
  }));
  assert.equal(documentSchema.safeParse(onText).success, false);

  // Con focusY = 0.9 sobre una foto alta (3:4 dentro de caja más ancha), la franja superior queda recortada.
  const croppedZones = projectPhotoKeepZones(photo, { width: 768, height: 1024 });
  assert.equal(croppedZones.length, 1);
  assert.ok(croppedZones[0].visiblePercent < 85, `esperaba recorte, obtuvo ${croppedZones[0].visiblePercent}%`);
  const cropWarnings = photoKeepZoneWarnings(doc, 1, croppedZones, []);
  assert.equal(cropWarnings[0]?.code, "PHOTO_ZONE_CROPPED");

  // Con focusY = 0.0 la zona superior es 100 % visible, pero la cinta colocada encima dispara PHOTO_ZONE_COVERED (y Grano se ignora).
  const visiblePhoto = { ...photo, focusY: 0 };
  const visibleZone = projectPhotoKeepZone(visiblePhoto, { width: 768, height: 1024 }, photo.design!.photoKeepZones![0])!;
  assert.equal(visibleZone.visiblePercent, 100);
  const coverWarnings = photoKeepZoneWarnings(
    { layers: [doc.layers[0], visiblePhoto, tape, texture] },
    1,
    [visibleZone],
    [
      { index: 1, name: "FotoPareja", bounds: { x: 280, y: 200, width: 520, height: 600 } },
      { index: 2, name: "Cinta", bounds: { x: 380, y: 200, width: 220, height: 70 }, opaqueBounds: { x: 390, y: 210, width: 200, height: 50 } },
      { index: 3, name: "Grano", bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    ],
  );
  assert.equal(coverWarnings.length, 1);
  assert.equal(coverWarnings[0].code, "PHOTO_ZONE_COVERED");
  if (coverWarnings[0].code === "PHOTO_ZONE_COVERED") {
    assert.equal(coverWarnings[0].cover, "Cinta");
    assert.equal(coverWarnings[0].zoneLabel, "Texto nuestra");
  }
});

test("projectPhotoKeepZone refleja flip/flipY dentro de la ventana interior en photoPolaroid", () => {
  const polaroid = layer("photo", "Polaroid", {
    x: 100,
    y: 100,
    width: 500,
    height: 600,
    fit: "contain",
    style: "photoPolaroid",
    assetId: "foto",
    design: {
      flip: true,
      flipY: true,
      photoKeepZones: [{ label: "Esquina sup izq", x: 0, y: 0, width: 0.25, height: 0.25 }],
    },
  });
  const normalPolaroid = { ...polaroid, design: { photoKeepZones: polaroid.design!.photoKeepZones } };
  const normalZone = projectPhotoKeepZone(normalPolaroid, { width: 800, height: 800 }, polaroid.design!.photoKeepZones![0])!;
  const flippedZone = projectPhotoKeepZone(polaroid, { width: 800, height: 800 }, polaroid.design!.photoKeepZones![0])!;
  assert.equal(normalZone.visiblePercent, 100);
  assert.equal(flippedZone.visiblePercent, 100);
  // Al voltear en X y Y dentro de la ventana interior (no el marco total con barbilla), la esquina queda abajo-derecha de esa misma ventana.
  assert.ok(flippedZone.bounds.x > normalZone.bounds.x, "flip debe mover la zona hacia la derecha dentro de la ventana");
  assert.ok(flippedZone.bounds.y > normalZone.bounds.y, "flipY debe mover la zona hacia abajo dentro de la ventana");
  // Y nunca debe meterse en la barbilla inferior del Polaroid (y + height <= y_layer + ~0.8 * height).
  assert.ok(flippedZone.bounds.y + flippedZone.bounds.height <= 100 + 600 * 0.85, "la zona volteada debe permanecer dentro de la ventana del Polaroid");
});
