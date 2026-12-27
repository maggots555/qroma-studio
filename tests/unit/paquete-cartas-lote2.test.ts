import assert from "node:assert/strict";
import { test } from "node:test";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { rotatedCoverOverlapsWord } from "../../src/editor/orientedBox.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import {
  tapePatterns,
  washiPatternInk,
  waxSealHighlightPath,
  waxSealShadowArcPath,
} from "../../src/editor/stationeryPatterns.ts";
import { coveredTextWarnings } from "../../src/editor/textCoverageWarning.ts";

test("washiTape con tapePattern y photoFilm con filmLabel validan, aceptan alias y se limpian al cambiar de estilo", () => {
  const doc = blank("Papelería táctil", 1080, 1350);
  for (const pattern of tapePatterns) {
    doc.layers.push(layer("graphic", `Washi ${pattern}`, {
      style: "washiTape",
      x: 100,
      y: 100,
      width: 200,
      height: 48,
      color: "#ebd0cb",
      design: { tapePattern: pattern },
    }));
  }
  doc.layers.push(layer("photo", "Rollo", {
    style: "photoFilm",
    x: 120,
    y: 260,
    width: 480,
    height: 760,
    design: { trackColor: "#352432", filmLabel: "05A" },
  }));
  assert.equal(documentSchema.safeParse(doc).success, true);

  // filmLabel vacío o > 16 caracteres debe rechazarse.
  const badFilm = blank("Malo", 1080, 1350);
  badFilm.layers.push(layer("photo", "RolloLargo", {
    style: "photoFilm",
    x: 120,
    y: 260,
    width: 480,
    height: 760,
    design: { filmLabel: "12345678901234567" },
  }));
  assert.equal(documentSchema.safeParse(badFilm).success, false);

  // Contraste adaptativo en cinta clara vs oscura y trazos de relieve en lacre.
  assert.match(washiPatternInk("#f4e8e1", true), /rgba\(38, 28, 34/);
  assert.match(washiPatternInk("#352432", true), /rgba\(255, 255, 255/);
  assert.ok(waxSealHighlightPath.startsWith("M"));
  assert.ok(waxSealShadowArcPath.startsWith("M"));

  // Alias en español en recetas.
  const normalized = normalizeRecipe({
    name: "Alias papelería",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      { op: "add", kind: "graphic", name: "Cinta", set: { style: "washiTape", design: { tapePattern: "rayas" } } },
      { op: "add", kind: "graphic", name: "Cinta2", set: { style: "washiTape", design: { tapePattern: "lunares" } } },
      { op: "add", kind: "graphic", name: "Cinta3", set: { style: "washiTape", design: { tapePattern: "fibra" } } },
    ],
  });
  const changes = (normalized as { changes: Array<{ set?: { design?: { tapePattern?: string } } }> }).changes;
  const designs = changes.map((ch) => ch.set?.design?.tapePattern);
  assert.deepEqual(designs, ["stripes", "polka", "grain"]);

  // Al cambiar de estilo, tapePattern y filmLabel se limpian automáticamente.
  const tape = layer("graphic", "Cinta", { style: "washiTape", design: { tapePattern: "stripes" } });
  assert.equal(patchBadgeDesign(tape, { style: "ribbon" })?.tapePattern, undefined);
  const film = layer("photo", "Rollo", { style: "photoFilm", design: { filmLabel: "05A" } });
  assert.equal(patchBadgeDesign(film, { style: "photoPolaroid" })?.filmLabel, undefined);
});

test("rotatedCoverOverlapsWord (SAT) evita falsos TEXT_COVERED en subrayado girado y detecta cruces reales", () => {
  // Geometría exacta de la regresión QA Lote 1 Anchor Rotado (-6°, gap de 4 px).
  const title = layer("text", "TituloRotado", {
    x: 240, y: 400, width: 600, height: 180, rotation: -6, text: "Para ti, mi amor siempre",
  });
  const subClean = layer("graphic", "SubRotado", {
    style: "handUnderline", x: 444.97, y: 482, width: 211.89, height: 16, rotation: -6,
  });
  const wordAabb = { x: 438.9, y: 411.38, width: 215.88, height: 75.88 };

  assert.equal(rotatedCoverOverlapsWord(title, wordAabb, subClean, 8), false);

  const doc = blank("Rotado", 1080, 1350);
  doc.layers.push(title, subClean);
  const warnsClean = coveredTextWarnings(
    [
      { index: 1, name: "TituloRotado", bounds: { x: 240, y: 337.28, width: 615.53, height: 241.73 }, text: { words: [{ index: 4, text: "siempre", ...wordAabb }] } },
      { index: 2, name: "SubRotado", bounds: { x: 444.97, y: 469.14, width: 211.89, height: 38.01 } },
    ],
    new Map(),
    undefined,
    doc,
  );
  assert.equal(warnsClean.length, 0);

  // Cuando la barra realmente cruza el centro de la palabra girada, sí debe devolver true.
  const subHit = layer("graphic", "SubEncima", {
    style: "handUnderline", x: 444, y: 452, width: 211.89, height: 24, rotation: -6,
  });
  assert.equal(rotatedCoverOverlapsWord(title, wordAabb, subHit, 8), true);
});
