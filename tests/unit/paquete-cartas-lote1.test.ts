import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { anchorChangeSchema } from "../../src/editor/anchorChange.ts";
import { blank, layer } from "../../src/editor/model.ts";
import { photoKeepZoneWarnings } from "../../src/editor/photoKeepZones.ts";
import {
  hasExactPhotoFrameMask,
  pointInPhotoFrame,
  shapeFrameOverlapSize,
} from "../../src/editor/photoShapeGeometry.ts";
import { resolveTextSpanLocalBox } from "../../src/editor/textAnchorSpan.ts";
import { coveredTextWarnings } from "../../src/editor/textCoverageWarning.ts";

test("photoShapeGeometry distingue esquinas vacías y cuerpo real en photoOval, photoRound, photoArch, photoRounded y photoChamfer", () => {
  const oval = layer("photo", "Ovalo", { style: "photoOval", x: 100, y: 100, width: 400, height: 600 });
  const round = layer("photo", "Circulo", { style: "photoRound", x: 100, y: 100, width: 300, height: 300 });
  const arch = layer("photo", "Arco", { style: "photoArch", x: 100, y: 100, width: 300, height: 500 });
  const chamfer = layer("photo", "Bisel", { style: "photoChamfer", x: 100, y: 100, width: 200, height: 200, design: { frameCut: 25 } });
  const plain = layer("photo", "Recta", { style: "plain", x: 100, y: 100, width: 200, height: 200 });

  assert.equal(hasExactPhotoFrameMask(oval), true);
  assert.equal(hasExactPhotoFrameMask(round), true);
  assert.equal(hasExactPhotoFrameMask(arch), true);
  assert.equal(hasExactPhotoFrameMask(chamfer), true);
  assert.equal(hasExactPhotoFrameMask(plain), false);

  // Esquina superior izquierda del óvalo: dentro de la AABB pero fuera de la elipse.
  assert.equal(pointInPhotoFrame(oval, 108, 108), false);
  assert.equal(pointInPhotoFrame(oval, 300, 400), true);

  // Círculo: centro dentro, esquina fuera.
  assert.equal(pointInPhotoFrame(round, 250, 250), true);
  assert.equal(pointInPhotoFrame(round, 105, 105), false);

  // Arco: esquina superior izquierda vacía, esquina inferior izquierda llena (rectángulo base).
  assert.equal(pointInPhotoFrame(arch, 108, 108), false);
  assert.equal(pointInPhotoFrame(arch, 108, 590), true);

  // Bisel: esquina recortada fuera, centro dentro.
  assert.equal(pointInPhotoFrame(chamfer, 105, 105), false);
  assert.equal(pointInPhotoFrame(chamfer, 200, 200), true);

  // Intersección con esquina vacía de photoOval devuelve 0×0.
  const emptyCorner = shapeFrameOverlapSize(
    oval,
    { x: 100, y: 100, width: 400, height: 600 },
    { x: 102, y: 102, width: 42, height: 42 },
  );
  assert.deepEqual(emptyCorner, { width: 0, height: 0 });

  // Intersección sobre el centro del óvalo sí reporta área real.
  const centerHit = shapeFrameOverlapSize(
    oval,
    { x: 100, y: 100, width: 400, height: 600 },
    { x: 250, y: 350, width: 60, height: 60 },
  );
  assert.ok(centerHit.width > 50 && centerHit.height > 50);
});

test("coveredTextWarnings y photoKeepZoneWarnings omiten esquinas vacías de photoOval y detectan cruces reales", () => {
  const doc = blank("Cobertura curva", 1080, 1350);
  const ringText = layer("text", "Anillo", { x: 200, y: 150, width: 600, height: 700, text: "ROSAS PARA TI" });
  const ovalPhoto = layer("photo", "FotoOvalo", { style: "photoOval", x: 300, y: 200, width: 400, height: 600 });
  doc.layers.push(ringText, ovalPhoto);

  const cornerWord = { index: 0, text: "ROSAS", x: 304, y: 204, width: 40, height: 40 };
  const centerWord = { index: 1, text: "PARA", x: 470, y: 470, width: 60, height: 40 };

  const measuredCornerOnly = [
    { index: 1, name: "Anillo", bounds: { x: 200, y: 150, width: 600, height: 700 }, text: { words: [cornerWord] } },
    { index: 2, name: "FotoOvalo", bounds: { x: 300, y: 200, width: 400, height: 600 } },
  ];
  assert.equal(coveredTextWarnings(measuredCornerOnly, new Map(), undefined, doc).length, 0);

  const measuredWithCenter = [
    { index: 1, name: "Anillo", bounds: { x: 200, y: 150, width: 600, height: 700 }, text: { words: [cornerWord, centerWord] } },
    { index: 2, name: "FotoOvalo", bounds: { x: 300, y: 200, width: 400, height: 600 } },
  ];
  const warns = coveredTextWarnings(measuredWithCenter, new Map(), undefined, doc);
  assert.equal(warns.length, 1);
  assert.equal(warns[0].text, "PARA");

  // En photoKeepZones, un sticker ovalado cuya esquina vacía roza una cara no dispara PHOTO_ZONE_COVERED.
  const basePhoto = layer("photo", "Base", { x: 100, y: 100, width: 400, height: 400 });
  const ovalSticker = layer("photo", "StickerOvalo", { style: "photoOval", x: 300, y: 300, width: 200, height: 200 });
  const zoneWarnings = photoKeepZoneWarnings(
    { layers: [basePhoto, ovalSticker] },
    0,
    [{ label: "Rostro", bounds: { x: 295, y: 295, width: 32, height: 32 }, visiblePercent: 100 }],
    [
      { index: 0, name: "Base", bounds: { x: 100, y: 100, width: 400, height: 400 } },
      { index: 1, name: "StickerOvalo", bounds: { x: 300, y: 300, width: 200, height: 200 } },
    ],
  );
  assert.equal(zoneWarnings.length, 0);
});

test("textTarget ink y lastLine calculan el envolvente exacto de las palabras y validan exclusión mutua", () => {
  const title = layer("text", "Titulo", { x: 86, y: 192, width: 908, height: 176, text: "Diez pruebas de que\nte quiero mucho" });
  const words = [
    { index: 0, text: "Diez", line: 0, x: 160, y: 10, width: 120, height: 60 },
    { index: 1, text: "pruebas", line: 0, x: 295, y: 10, width: 220, height: 60 },
    { index: 2, text: "te", line: 1, x: 280, y: 80, width: 60, height: 60 },
    { index: 3, text: "quiero", line: 1, x: 355, y: 80, width: 170, height: 60 },
    { index: 4, text: "mucho", line: 1, x: 540, y: 80, width: 160, height: 60 },
  ];

  const inkBox = resolveTextSpanLocalBox(title, words, { textTarget: "ink" });
  assert.deepEqual(inkBox, { x: 160, y: 10, width: 540, height: 130 });

  const lastLineBox = resolveTextSpanLocalBox(title, words, { textTarget: "lastLine" });
  assert.deepEqual(lastLineBox, { x: 280, y: 80, width: 420, height: 60 });

  assert.throws(() => resolveTextSpanLocalBox(title, words, { textTarget: "ink", word: 0 }));
  assert.throws(() => resolveTextSpanLocalBox(title, words, { textTarget: "lastLine", occurrence: 2 }));
  assert.throws(() => resolveTextSpanLocalBox(title, [], { textTarget: "ink" }));

  const schema = anchorChangeSchema(z.string().min(1));
  assert.equal(schema.safeParse({ op: "anchor", layer: "Sub", to: "Titulo", side: "bottom", textTarget: "lastLine", fitWidth: true }).success, true);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Sub", to: "Titulo", side: "bottom", textTarget: "ink" }).success, true);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Sub", to: "Titulo", side: "bottom", textTarget: "lastLine", match: "quiero" }).success, false);
});
