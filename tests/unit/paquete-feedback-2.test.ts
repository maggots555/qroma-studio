import assert from "node:assert/strict";
import test from "node:test";
import { barChartGeometry } from "../../src/editor/chartGeometry.ts";
import { resolveChartValueText } from "../../src/editor/chartExtras.ts";
import { matchesPalette, matchesPaletteColor } from "../../src/editor/colorHarmony.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { horizontalBarChartGeometry } from "../../src/editor/horizontalBarChart.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import { sparklinePeakCallouts } from "../../src/editor/sparklinePeaks.ts";
import { stackedBarGeometry } from "../../src/editor/stackedBarGeometry.ts";

/**
 * Pruebas unitarias del segundo paquete de mejoras surgidas del feedback de uso del MCP:
 * 4) Regla `after: "Fondo"` documentada en la skill `qroma-diseno`.
 * 5) Tolerancia perceptual `isLightMutedTint` para tintes claros de lectura sobre paletas claro/oscuro.
 * 6) Leyenda limpia sin `%` duplicado en `stackedBar` y etiquetas `chartValueLabels` en `barChart`/`sparkline`.
 */

test("colorHarmony acepta tintes claros de lectura derivados de un pizarra oscuro sin abrir colores ajenos", () => {
  const editorialDeck = ["#13202a", "#1d2f3d", "#f5efe4", "#fffcf7", "#d94e3b", "#147d75", "#d99b26", "#43535e"];

  // Tintes claros de texto sobre fondo oscuro derivados del eje pizarra (#13202a / #43535e).
  assert.equal(matchesPalette("#bcc9d2", editorialDeck), true);
  assert.equal(matchesPalette("#a9bac6", editorialDeck), true);
  assert.equal(matchesPalette("#9fb1be", editorialDeck), true);
  assert.equal(matchesPalette("#cbd5e1", editorialDeck), true);
  // También acepta piedra cálida neutra sobre oscuro cálido.
  assert.equal(matchesPaletteColor("#d6d3d1", "#292524"), true);

  // Blanco puro no habilita #0f172a; ni colores cálidos o pasteles cromáticos (#dbeafe, #dcfce7) pasan desde pizarra.
  assert.equal(matchesPaletteColor("#0f172a", "#ffffff"), false);
  assert.equal(matchesPaletteColor("#bcc9d2", "#d94e3b"), false);
  assert.equal(matchesPaletteColor("#bcc9d2", "#f5efe4"), false);
  assert.equal(matchesPaletteColor("#dbeafe", "#111827"), false);
  assert.equal(matchesPalette("#dcfce7", ["#13202a", "#43535e", "#f5efe4"]), false);
  assert.equal(matchesPalette("#7c3aed", editorialDeck), false);
  assert.equal(matchesPalette("#2563eb", editorialDeck), false);
  assert.equal(matchesPaletteColor("#f3f4f6", "#2563eb"), false);
});

test("stackedBar omite (%) redundante en la leyenda cuando el porcentaje ya cabe dentro del segmento y lo conserva si es estrecho", () => {
  // 1800: los 3 segmentos (74%, 10%, 16%) caben dentro de la barra de 774 px -> leyenda limpia sin "(%)".
  const wide1800 = stackedBarGeometry(layer("graphic", "1800", {
    style: "stackedBar",
    width: 774,
    height: 64,
    color: "#d99b26",
    design: {
      chartOrientation: "horizontal",
      chartValues: [74, 10, 16],
      chartLabels: ["Agro", "Ind.", "Serv."],
      chartShowValues: true,
      chartFontSize: 18,
    },
  }));
  assert.ok(wide1800.segments.every((seg) => seg.showInlineText));
  assert.deepEqual(wide1800.legendItems.map((item) => item.text), ["Agro", "Ind.", "Serv."]);

  // 2020: Agro (2%) NO cabe dentro de la barra -> solo Agro conserva "(2%)" en la leyenda.
  const narrow2020 = stackedBarGeometry(layer("graphic", "2020", {
    style: "stackedBar",
    width: 774,
    height: 64,
    color: "#d99b26",
    design: {
      chartOrientation: "horizontal",
      chartValues: [2, 12, 86],
      chartLabels: ["Agro", "Ind.", "Serv."],
      chartShowValues: true,
      chartFontSize: 18,
    },
  }));
  assert.equal(narrow2020.segments[0].showInlineText, false);
  assert.equal(narrow2020.segments[1].showInlineText, true);
  assert.equal(narrow2020.segments[2].showInlineText, true);
  assert.deepEqual(narrow2020.legendItems.map((item) => item.text), ["Agro (2%)", "Ind.", "Serv."]);
});

test("chartValueLabels personaliza el texto visible en barChart vertical y horizontal sin alterar chartValues", () => {
  // Auxiliar puro con respaldo automático al formato numérico cuando falta texto o viene vacío.
  assert.equal(resolveChartValueText(0, 75, "number", { suffix: " años" }, ["", "2 meses"]), "75 años");
  assert.equal(resolveChartValueText(1, 0.2, "number", { suffix: " años" }, ["", "2 meses"]), "2 meses");

  // Horizontal barChart: la barra roja conserva su proporción real (0.2 vs 75) y muestra "2 meses".
  const horiz = horizontalBarChartGeometry(layer("graphic", "Velocidad", {
    style: "barChart",
    width: 900,
    height: 320,
    color: "#147d75",
    design: {
      chartOrientation: "horizontal",
      chartValues: [75, 16, 7, 0.2],
      chartLabels: ["Teléfono", "Móvil", "Web", "ChatGPT"],
      chartValueLabels: ["75 años", "16 años", "7 años", "2 meses"],
      chartShowValues: true,
      chartSuffix: " años",
    },
  }));
  assert.deepEqual(horiz.bars.map((b) => b.valueText), ["75 años", "16 años", "7 años", "2 meses"]);
  assert.ok(horiz.bars[0].width > horiz.bars[3].width * 10);

  // Vertical barChart: también aplica chartValueLabels.
  const vert = barChartGeometry(layer("graphic", "Vertical", {
    style: "barChart",
    width: 600,
    height: 300,
    color: "#147d75",
    design: {
      chartValues: [10, 20],
      chartValueLabels: ["Diez", "Veinte"],
      chartShowValues: true,
    },
  }));
  assert.deepEqual(vert.bars.map((b) => b.valueText), ["Diez", "Veinte"]);

  // Normalización de receta acepta cadena separada por comas en chartValueLabels.
  const normalized = normalizeRecipe({
    name: "Test",
    base: { type: "blank", width: 800, height: 600 },
    changes: [{
      op: "add",
      kind: "graphic",
      name: "Barras",
      set: { style: "barChart", design: { chartValues: [75, 0.2], chartValueLabels: "75 años, 2 meses" } },
    }],
  }) as { changes: Array<{ set: { design: { chartValueLabels?: string[] } } }> };
  assert.deepEqual(normalized.changes[0].set.design.chartValueLabels, ["75 años", "2 meses"]);

  // Contrato v1: aceptado en barChart/sparkline y rechazado en donutChart/stackedBar/pictogramChart.
  const goodDoc = blank("OK", 800, 600);
  goodDoc.layers.push(layer("graphic", "Barras", {
    style: "barChart",
    design: { chartValues: [75, 0.2], chartValueLabels: ["75 años", "2 meses"], chartShowValues: true },
  }));
  assert.equal(documentSchema.safeParse(goodDoc).success, true);

  const badDoc = blank("Bad", 800, 600);
  badDoc.layers.push(layer("graphic", "Dona", {
    style: "donutChart",
    design: { chartValues: [60, 40], chartValueLabels: ["A", "B"] },
  }));
  assert.equal(documentSchema.safeParse(badDoc).success, false);

  // Sub-esquemas de qroma_catalogo: presente en barChart/sparkline y ausente en stackedBar/pictogramChart.
  assert.ok(designSubSchemaOf("barChart")?.fields.chartValueLabels);
  assert.ok(designSubSchemaOf("sparkline")?.fields.chartValueLabels);
  assert.equal(designSubSchemaOf("stackedBar")?.fields.chartValueLabels, undefined);
  assert.equal(designSubSchemaOf("pictogramChart")?.fields.chartValueLabels, undefined);

  // sparklinePeakCallouts respeta customValueLabels cuando chartShowPeaks está activo sin chartShowValues.
  const peaks = sparklinePeakCallouts({
    points: [
      { index: 0, value: 10, x: 40, y: 120, solidColor: "#147d75", label: "Inicio", showLabel: true, valueText: "", valueY: 100, textX: 10, textWidth: 60, highlighted: false },
      { index: 1, value: 95, x: 260, y: 40, solidColor: "#d94e3b", label: "Final", showLabel: true, valueText: "", valueY: 20, textX: 230, textWidth: 60, highlighted: false },
    ],
    boxWidth: 320,
    boxHeight: 160,
    padTop: 28,
    bottomY: 132,
    dotRadius: 4,
    hasLabels: true,
    labelY: 140,
    baseColor: "#147d75",
    format: "number",
    formatOptions: {},
    customValueLabels: ["10 u.", "Récord"],
  });
  assert.equal(peaks.find((p) => p.kind === "max")?.text, "Final · Récord");
  assert.equal(peaks.find((p) => p.kind === "min")?.text, "Inicio · 10 u.");
});
