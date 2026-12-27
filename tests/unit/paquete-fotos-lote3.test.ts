import assert from "node:assert/strict";
import { test } from "node:test";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import {
  isTextRingRepeat,
  textRingContentBounds,
  textRingShapeOf,
  textRingShapes,
} from "../../src/editor/textRing.ts";
import {
  buildRepeatedRingPhrase,
  buildRingArcTable,
  computeRingRepeatCount,
  endsWithRingSeparator,
  sampleRingPath,
} from "../../src/editor/textRingEllipse.ts";

test("buildRingArcTable aproxima el perímetro de círculo y elipse y tangentes exactas", () => {
  const circle = buildRingArcTable(200, 200, 100, 100);
  const expectedCircle = 2 * Math.PI * 100;
  assert.ok(Math.abs(circle.perimeter - expectedCircle) / expectedCircle < 0.002);

  // Elipse 220 × 320 comparada contra la aproximación de Ramanujan.
  const rx = 220;
  const ry = 320;
  const ellipse = buildRingArcTable(300, 400, rx, ry);
  const h = ((rx - ry) ** 2) / ((rx + ry) ** 2);
  const ramanujan = Math.PI * (rx + ry) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  assert.ok(Math.abs(ellipse.perimeter - ramanujan) / ramanujan < 0.002);

  // Arriba (distancia 0): tangente apunta hacia la derecha (ángulo 0 rad).
  const top = sampleRingPath(ellipse, 0);
  assert.ok(Math.abs(top.x - 300) < 0.5);
  assert.ok(Math.abs(top.y - (400 - ry)) < 0.5);
  assert.ok(Math.abs(top.rotation) < 0.02);

  // Derecha (cuarto de perímetro): tangente apunta hacia abajo (PI/2 rad).
  const right = sampleRingPath(ellipse, ellipse.perimeter / 4);
  assert.ok(Math.abs(right.x - (300 + rx)) < 2);
  assert.ok(Math.abs(right.y - 400) < 2);
  assert.ok(Math.abs(right.rotation - Math.PI / 2) < 0.03);

  // Offset exterior mueve el punto hacia afuera a lo largo de la normal.
  const outer = sampleRingPath(ellipse, 0, 15);
  assert.ok(outer.y < top.y - 14);
});

test("buildRepeatedRingPhrase y computeRingRepeatCount rellenan el perímetro sin duplicar separadores", () => {
  assert.equal(endsWithRingSeparator("ROSAS PARA TI •"), true);
  assert.equal(endsWithRingSeparator("ROSAS PARA TI"), false);
  assert.equal(buildRepeatedRingPhrase("ROSAS PARA TI", 3), "ROSAS PARA TI • ROSAS PARA TI • ROSAS PARA TI •");
  assert.equal(buildRepeatedRingPhrase("ROSAS PARA TI •", 2), "ROSAS PARA TI • ROSAS PARA TI •");
  assert.equal(computeRingRepeatCount(1200, 260, 30), 4);
  assert.equal(computeRingRepeatCount(100, 400, 20), 1);
  assert.equal(computeRingRepeatCount(50000, 10, 5), 24);
});

test("textRingContentBounds adapta la caja interior cuando textRingShape es ellipse", () => {
  const circleRing = layer("text", "AnilloCircular", {
    style: "textRing",
    x: 100,
    y: 100,
    width: 500,
    height: 700,
    fontSize: 20,
    text: "ROSAS",
  });
  const ellipseRing = layer("text", "AnilloOval", {
    ...circleRing,
    design: { textRingShape: "ellipse" },
  });
  assert.equal(textRingShapeOf(circleRing.design), "circle");
  assert.equal(textRingShapeOf(ellipseRing.design), "ellipse");
  assert.deepEqual([...textRingShapes], ["circle", "ellipse"]);

  const cBox = textRingContentBounds(circleRing);
  const eBox = textRingContentBounds(ellipseRing);
  assert.equal(Math.round(cBox.width), Math.round(cBox.height));
  assert.ok(eBox.height > cBox.height, "el rectángulo inscrito en una elipse alta debe ser más alto");
});

test("documentSchema y normalizeRecipe validan textRingShape y textRingRepeat solo en textRing", () => {
  const doc = blank("Anillo elíptico", 1080, 1350);
  const validRing = layer("text", "Sello", {
    style: "textRing",
    width: 520,
    height: 720,
    text: "CON MUCHO CARIÑO",
    design: { textRingShape: "ellipse", textRingRepeat: true, textRingUprightBottom: true },
  });
  doc.layers.push(validRing);
  assert.equal(isTextRingRepeat(validRing.design), true);
  assert.equal(documentSchema.safeParse(doc).success, true);

  // En una capa de texto plano debe rechazarse.
  const invalidPlain = blank("Inválido", 1080, 1350);
  invalidPlain.layers.push(layer("text", "Plano", {
    style: "plain",
    text: "Hola",
    design: { textRingShape: "ellipse" },
  }));
  assert.equal(documentSchema.safeParse(invalidPlain).success, false);

  const invalidRepeat = blank("Inválido 2", 1080, 1350);
  invalidRepeat.layers.push(layer("text", "Plano2", {
    style: "plain",
    text: "Hola",
    design: { textRingRepeat: true },
  }));
  assert.equal(documentSchema.safeParse(invalidRepeat).success, false);

  // Alias en español en normalizeRecipe.
  const normalized = normalizeRecipe({
    name: "Alias anillo",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      {
        op: "add",
        kind: "text",
        name: "Anillo",
        set: { style: "textRing", text: "PARA TI", textRingShape: "ovalo", textRingRepeat: true },
      },
    ],
  }) as { changes: Array<{ set: { design: { textRingShape: string; textRingRepeat: boolean } } }> };
  assert.equal(normalized.changes[0].set.design.textRingShape, "ellipse");
  assert.equal(normalized.changes[0].set.design.textRingRepeat, true);
});
