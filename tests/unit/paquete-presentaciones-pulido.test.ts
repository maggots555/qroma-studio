import assert from "node:assert/strict";
import test from "node:test";
import { blank, layer } from "../../src/editor/model.ts";
import { matchesPalette, matchesPaletteColor } from "../../src/editor/colorHarmony.ts";
import { seriesContactSheetLayout } from "../../src/editor/contactSheet.ts";
import { paletteWarnings } from "../../src/editor/paletteAgreement.ts";
import { recipeValidationHint } from "../../src/editor/recipeValidationHints.ts";

test("colorHarmony acepta sombras oscuras semánticas derivadas de la paleta y rechaza familias ajenas", () => {
  const sigmaPalette = ["#0c192c", "#f4f6f9", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#64748b", "#ffffff"];

  // Sombras oscuras de alto contraste usadas en distintivos/insignias derivadas de colores cromáticos de la paleta.
  assert.equal(matchesPalette("#0f3d2e", sigmaPalette), true); // esmeralda oscuro de #10b981
  assert.equal(matchesPalette("#065f46", sigmaPalette), true); // esmeralda medio-oscuro de #10b981
  assert.equal(matchesPalette("#047857", sigmaPalette), true); // verde WCAG de #10b981
  assert.equal(matchesPalette("#422c07", sigmaPalette), true); // ámbar oscuro de #f59e0b
  assert.equal(matchesPalette("#92400e", sigmaPalette), true); // ámbar-café WCAG de #f59e0b
  assert.equal(matchesPalette("#451414", sigmaPalette), true); // rojo oscuro de #ef4444
  assert.equal(matchesPalette("#991b1b", sigmaPalette), true); // carmín WCAG de #ef4444
  assert.equal(matchesPalette("#0b3a54", sigmaPalette), true); // cian oscuro de #0ea5e9
  assert.equal(matchesPalette("#0369a1", sigmaPalette), true); // azul cian WCAG de #0ea5e9

  // Clásicos Tailwind -800/-900 de la misma familia cromática.
  assert.equal(matchesPaletteColor("#064e3b", "#16a34a"), true);
  assert.equal(matchesPaletteColor("#7f1d1d", "#dc2626"), true);
  assert.equal(matchesPaletteColor("#0c4a6e", "#0284c7"), true);
  assert.equal(matchesPaletteColor("#78350f", "#d97706"), true);

  // Rechaza cruces de familia, bases neutras y tonos que no son realmente oscuros o derivan de otro matiz.
  assert.equal(matchesPaletteColor("#0f3d2e", "#ef4444"), false);
  assert.equal(matchesPaletteColor("#0f3d2e", "#0ea5e9"), false);
  assert.equal(matchesPaletteColor("#451414", "#f59e0b"), false);
  assert.equal(matchesPaletteColor("#422c07", "#0ea5e9"), false);
  assert.equal(matchesPaletteColor("#0f3d2e", "#ffffff"), false);
  assert.equal(matchesPaletteColor("#14532d", "#0f172a"), false);
  assert.equal(matchesPaletteColor("#1e1b4b", "#be123c"), false);
  assert.equal(matchesPaletteColor("#0c192c", "#1d4ed8"), false);
  assert.equal(matchesPalette("#0f3d2e", ["#ffffff", "#0f172a"]), false);
  assert.equal(matchesPalette("#991b1b", ["#ffffff", "#0f172a"]), false);
  assert.equal(matchesPalette("#0f3d2e", ["#2563eb", "#be123c", "#f59e0b"]), false);
});

test("paletteWarnings no reporta PALETTE_COLOR en distintivos con sombras oscuras semánticas", () => {
  const doc = blank("Prueba sombras oscuras", 1920, 1080);
  doc.palette = {
    colors: ["#0c192c", "#f4f6f9", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444"],
    fonts: ["Inter Variable"],
  };
  doc.layers.push(layer("badge", "Insignia Celery", {
    id: "badge-ok",
    x: 100,
    y: 100,
    width: 220,
    height: 44,
    color: "#065f46",
    ink: "#ffffff",
    text: "ACTIVO",
    font: "Inter Variable",
    fontSize: 16,
    bold: true,
    align: "center",
    style: "plain",
  }));
  doc.layers.push(layer("badge", "Insignia Ajena", {
    id: "badge-bad",
    x: 100,
    y: 180,
    width: 220,
    height: 44,
    color: "#4c1d95", // morado oscuro fuera de la paleta cian/esmeralda/ámbar/rojo
    ink: "#ffffff",
    text: "AJENO",
    font: "Inter Variable",
    fontSize: 16,
    bold: true,
    align: "center",
    style: "plain",
  }));

  const warnings = paletteWarnings(doc);
  assert.deepEqual(
    warnings.map((w) => ({ layer: w.layer, value: w.value, code: w.code })),
    [{ layer: "Insignia Ajena", value: "#4c1d95", code: "PALETTE_COLOR" }],
  );
});

test("seriesContactSheetLayout aumenta nitidez en tandas cortas (1 a 4 láminas) sin cambiar series largas", () => {
  const twoWidescreen = seriesContactSheetLayout(2, 1920, 1080);
  assert.equal(twoWidescreen.columns, 2);
  assert.equal(twoWidescreen.rows, 1);
  assert.equal(twoWidescreen.cells[0].imageBox.width, 640);
  assert.equal(twoWidescreen.cells[0].imageBox.height, 360);

  const fourWidescreen = seriesContactSheetLayout(4, 1920, 1080);
  assert.equal(fourWidescreen.columns, 2);
  assert.equal(fourWidescreen.rows, 2);
  assert.equal(fourWidescreen.cells[0].imageBox.width, 540);
  assert.equal(fourWidescreen.cells[0].imageBox.height, 304);

  // En formato vertical 9:16 con 2 láminas aprovecha el tope vertical ampliado (680 px).
  const twoTall = seriesContactSheetLayout(2, 1080, 1920);
  assert.equal(twoTall.cells[0].imageBox.height, 680);
  assert.equal(twoTall.cells[0].imageBox.width, 383);

  // A partir de 5 láminas conserva la cuadrícula compacta original (320 px de ancho).
  const twelveWidescreen = seriesContactSheetLayout(12, 1920, 1080);
  assert.equal(twelveWidescreen.columns, 4);
  assert.equal(twelveWidescreen.rows, 3);
  assert.equal(twelveWidescreen.cells[0].imageBox.width, 320);
  assert.equal(twelveWidescreen.cells[0].imageBox.height, 180);
});

test("recipeValidationHint explica cuándo connector se colocó por error dentro de set.design", () => {
  const hint = recipeValidationHint([
    {
      code: "unrecognized_keys",
      path: ["changes", 11, "set", "design"],
      keys: ["connector"],
    },
  ]);
  assert.match(hint, /set\.connector/);
  assert.match(hint, /set\.design/);

  // No interfiere con otras claves desconocidas ajenas a connector.
  const otherHint = recipeValidationHint([
    {
      code: "unrecognized_keys",
      path: ["changes", 0, "set", "design"],
      keys: ["claveInexistente"],
    },
  ]);
  assert.equal(otherHint, "");
});
