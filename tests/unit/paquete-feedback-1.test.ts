import assert from "node:assert/strict";
import test from "node:test";
import { compactCatalogSchema } from "../../src/editor/compactCatalog.ts";
import { chartLabelMaxLength, chartSeriesMaxItems } from "../../src/editor/chartExtras.ts";
import { cornerRadiusLimits } from "../../src/editor/cornerRadius.ts";
import { compactDesignSubSchemas, designSubSchemaOf, parametricDesignSubSchemas } from "../../src/editor/designSubSchemas.ts";
import { formatAggregatedSeriesErrors, formatSeriesSlideError } from "../../src/editor/recipeErrorContext.ts";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition.ts";
import { tableLimits } from "../../src/editor/tableGeometry.ts";
import { coveredTextWarnings } from "../../src/editor/textCoverageWarning.ts";
import { timelineLimits } from "../../src/editor/timelineGeometry.ts";

/**
 * Pruebas unitarias del primer paquete de mejoras surgidas del feedback de uso del MCP:
 * 1) Validación acumulada de esquema en series (`expandSeriesRecipe` + `formatAggregatedSeriesErrors`).
 * 2) Sub-esquemas paramétricos reales en `qroma_catalogo` (`designSubSchemas` + `compactCatalogSchema`).
 * 3) Enriquecimiento de `TEXT_COVERED` con `text` exacto y `overlapPx` real en texto recto y curvo.
 */

test("expandSeriesRecipe acumula errores de múltiples láminas en una sola llamada y conserva el mensaje directo si solo falla una", () => {
  // Error único: mantiene el mensaje directo sin viñetas innecesarias.
  assert.equal(formatAggregatedSeriesErrors(["Lámina 1 («A») · error"]), "Lámina 1 («A») · error");
  // Múltiples errores: los agrupa indicando el total y cada lámina.
  const multi = formatAggregatedSeriesErrors(["Lámina 1 («A») · err1", "Lámina 3 («C») · err2"]);
  assert.match(multi, /Se encontraron 2 láminas con errores/);
  assert.match(multi, /- Lámina 1 \(«A»\) · err1/);
  assert.match(multi, /- Lámina 3 \(«C»\) · err2/);

  // Regresión: las pilas de Playwright (\n    at ...) no deben cortar láminas posteriores al pasar por errorMessage().
  const withStacks = formatAggregatedSeriesErrors([
    formatSeriesSlideError(1, "Uno", Error("page.evaluate: Error: cornerRadius > 400\n    at eval (a.js:1:2)")),
    formatSeriesSlideError(3, "Tres", Error("page.evaluate: Error: chartShowLegend solo en donutChart\n    at eval (b.js:1:2)")),
  ]);
  assert.doesNotMatch(withStacks, /\n\s*at eval/);
  assert.match(withStacks, /Lámina 1 \(«Uno»\)/);
  assert.match(withStacks, /Lámina 3 \(«Tres»\)/);

  // Dos láminas inválidas en la expansión (lámina 1: token inexistente; lámina 3: paletteExtend inválido) y una sana en medio.
  let thrown = "";
  try {
    expandSeriesRecipe({
      base: { type: "blank", width: 1920, height: 1080 },
      tokens: { ink: "#13202a" },
      slides: [
        {
          name: "Portada",
          changes: [{ op: "add", kind: "text", name: "Titulo", set: { text: "Hola", ink: "$noExiste" } }],
        },
        {
          name: "Lámina sana",
          changes: [{ op: "add", kind: "text", name: "Hola", set: { text: "OK", ink: "$ink" } }],
        },
        {
          name: "Gráfica",
          paletteExtend: ["no-es-hex"],
          changes: [{ op: "add", kind: "text", name: "Nota", set: { text: "Fin", ink: "$ink" } }],
        },
      ],
    });
  } catch (error) {
    thrown = error instanceof Error ? error.message : String(error);
  }
  assert.match(thrown, /Se encontraron 2 láminas con errores/);
  assert.match(thrown, /Lámina 1 \(«Portada»\)/);
  assert.match(thrown, /Lámina 3 \(«Gráfica»\)/);
  assert.doesNotMatch(thrown, /Lámina 2 \(«Lámina sana»\)/);
});

test("designSubSchemas expone sub-esquemas reales derivados de constantes y compactCatalogSchema los publica", () => {
  // Verifica los 8 estilos paramétricos complejos.
  for (const id of ["table", "timeline", "barChart", "sparkline", "donutChart", "stackedBar", "pictogramChart", "qrCode"]) {
    assert.ok(parametricDesignSubSchemas[id], `Falta sub-esquema para ${id}`);
    assert.equal(designSubSchemaOf(id), parametricDesignSubSchemas[id]);
  }
  assert.equal(designSubSchemaOf("circle"), undefined);

  // Cotas alineadas con los módulos fuente (sin números duplicados divergentes).
  const table = designSubSchemaOf("table")!;
  assert.equal(table.field, "tableData");
  assert.ok(table.fields.headers.includes(`${tableLimits.minCols}..${tableLimits.maxCols}`));
  assert.ok(table.fields.rows.includes(`${tableLimits.minRows}..${tableLimits.maxRows}`));
  assert.ok(table.fields.highlightRow.includes(`0..${tableLimits.maxRows - 1}`));
  assert.ok(table.layerFields?.["design.cornerRadius"]?.includes(`${cornerRadiusLimits.max}`));

  const timeline = designSubSchemaOf("timeline")!;
  assert.equal(timeline.field, "timelineItems");
  assert.ok(timeline.layerFields?.["design.timelineItems"]?.includes(`${timelineLimits.minItems}..${timelineLimits.maxItems}`));

  // compactDesignSubSchemas resume las reglas clave para el esquema compacto.
  const compactSub = compactDesignSubSchemas();
  assert.equal(compactSub.chartRules.valuesCount, `2..${chartSeriesMaxItems}`);
  assert.equal(compactSub.chartRules.labelMaxLength, chartLabelMaxLength);
  assert.equal(compactSub.chartRules.chartShowLegendOn, "donutChart | stackedBar | groupedBar | multiLine");
  assert.equal(compactSub.chartRules.cornerRadiusMaxPx, cornerRadiusLimits.max);

  // compactCatalogSchema incluye `subSchemas` en su salida.
  const compactSchema = compactCatalogSchema({
    type: "object",
    properties: {
      name: { type: "string" },
      base: { type: "object" },
      changes: { type: "array", items: { type: "object", properties: { op: { const: "edit" }, layer: { type: "string" }, set: { type: "object", properties: {} } } } },
    },
    required: ["name", "base", "changes"],
  }) as { subSchemas?: { chartRules?: { cornerRadiusMaxPx?: number } } };
  assert.equal(compactSchema.subSchemas?.chartRules?.cornerRadiusMaxPx, cornerRadiusLimits.max);
});

test("coveredTextWarnings reporta el texto exacto de la palabra y overlapPx real en texto recto y curvo", () => {
  // Caso 1: texto recto con `text` presente y solapamiento parcial exacto.
  const straightWarnings = coveredTextWarnings([
    {
      index: 1,
      name: "Titular",
      bounds: { x: 100, y: 100, width: 300, height: 60 },
      text: {
        words: [
          { index: 0, text: "HOLA", x: 100, y: 100, width: 80, height: 40 },
          { index: 1, text: "MUNDO", x: 200, y: 100, width: 100, height: 40 },
        ],
      },
    },
    {
      index: 2,
      name: "Tarjeta",
      bounds: { x: 240, y: 110, width: 120, height: 80 },
    },
  ], new Map());
  assert.equal(straightWarnings.length, 1);
  assert.equal(straightWarnings[0].code, "TEXT_COVERED");
  assert.equal(straightWarnings[0].word, 1);
  assert.equal(straightWarnings[0].text, "MUNDO");
  assert.deepEqual(straightWarnings[0].overlapPx, { width: 60, height: 30 });

  // Caso 2: palabra sin `text` opcional omite la clave `text`, pero conserva `overlapPx`.
  const noTextWarnings = coveredTextWarnings([
    {
      index: 1,
      name: "Sin texto",
      bounds: { x: 0, y: 0, width: 100, height: 40 },
      text: { words: [{ index: 0, x: 0, y: 0, width: 50, height: 30 }] },
    },
    { index: 2, name: "Tapa", bounds: { x: 10, y: 5, width: 20, height: 20 } },
  ], new Map());
  assert.equal(noTextWarnings.length, 1);
  assert.equal("text" in noTextWarnings[0], false);
  assert.deepEqual(noTextWarnings[0].overlapPx, { width: 20, height: 20 });

  // Caso 3: texto curvo / textRing reporta el glifo real de mayor cruce (no la AABB completa).
  const curvedWarnings = coveredTextWarnings([
    {
      index: 1,
      name: "Sello 360",
      bounds: { x: 0, y: 0, width: 320, height: 320 },
      text: { words: [{ index: 4, text: "TRABAJO", x: 180, y: 20, width: 120, height: 120 }] },
    },
    { index: 2, name: "Tarjeta dato", bounds: { x: 230, y: 20, width: 50, height: 50 } },
  ], new Map(), new Map([
    ["1:4", [{ x: 240, y: 24, width: 22, height: 24 }, { x: 274, y: 60, width: 22, height: 24 }]],
  ]));
  assert.equal(curvedWarnings.length, 1);
  assert.equal(curvedWarnings[0].word, 4);
  assert.equal(curvedWarnings[0].text, "TRABAJO");
  // Solo el primer glifo (240..262 × 24..48) cruza fuerte con 230..280 × 20..70 -> 22 × 24 px.
  assert.deepEqual(curvedWarnings[0].overlapPx, { width: 22, height: 24 });
});
