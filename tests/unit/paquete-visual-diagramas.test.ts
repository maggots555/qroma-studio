import assert from "node:assert/strict";
import test from "node:test";
import { barChartGridPositions } from "../../src/editor/barChartGrid.ts";
import { extendedChartFieldError, stripChartDesignFields } from "../../src/editor/chartExtras.ts";
import { connectorLabelGeometry, polylineArcMidpoint } from "../../src/editor/connectorLabel.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { paintedColors, paintedFont } from "../../src/editor/paletteAgreement.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { tableGeometry } from "../../src/editor/tableGeometry.ts";
import { resolveHighlightIndex, resolveTableHighlightPalette } from "../../src/editor/tableHighlight.ts";

/**
 * Pruebas unitarias de las 3 mejoras visuales para diagramas, tablas y gráficas:
 * etiqueta integrada en `connector`, columna/fila destacada en `table` y líneas guía `chartShowGrid` en `barChart`.
 */

test("connectorLabelGeometry centra la etiqueta por longitud de arco real y respeta paleta/contraste", () => {
  // En una polilínea en L de 100 px + 100 px, el punto medio por arco es el codo (100, 0), no el centro (50, 50).
  assert.deepEqual(
    polylineArcMidpoint([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]),
    { x: 100, y: 0 },
  );

  const emptyConnector = layer("graphic", "Flecha muda", {
    style: "connector",
    color: "#2563eb",
    connector: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, thickness: 3, route: "straight" },
  });
  assert.equal(connectorLabelGeometry(emptyConnector, { start: { x: 0, y: 0 }, end: { x: 200, y: 0 } }), null);
  assert.equal(paintedFont(emptyConnector), undefined);

  const labeled = layer("graphic", "Flecha JWT", {
    style: "connector",
    color: "#2563eb",
    font: "IBM Plex Mono",
    fontSize: 15,
    text: "  JWT  +  API  ",
    connector: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, thickness: 3, route: "straight" },
  });
  const geom = connectorLabelGeometry(labeled, { start: { x: 100, y: 50 }, end: { x: 300, y: 50 } })!;
  assert.equal(geom.text, "JWT + API");
  assert.deepEqual(geom.center, { x: 200, y: 50 });
  assert.equal(geom.pillFill, "#2563eb");
  assert.equal(geom.textColor, "#ffffff");
  assert.equal(geom.borderColor, null);
  assert.equal(paintedFont(labeled), "IBM Plex Mono");

  // Con `design.trackColor` personalizado, el fondo cambia, añade borde del conector y la paleta lo vigila.
  const customPill = { ...labeled, design: { trackColor: "#fef3c7" } };
  const customGeom = connectorLabelGeometry(customPill, { start: { x: 100, y: 50 }, end: { x: 300, y: 50 } }, 80)!;
  assert.equal(customGeom.pillFill, "#fef3c7");
  assert.equal(customGeom.textColor, "#0f172a");
  assert.equal(customGeom.borderColor, "#2563eb");
  assert.equal(customGeom.bounds.width, 80 + Math.max(8, Math.round(15 * 0.62)) * 2);
  assert.ok(paintedColors(customPill).includes("#fef3c7"));
});

test("tableHighlight adapta tintes a tablas claras y oscuras y valida índices en documentSchema", () => {
  const lightPalette = resolveTableHighlightPalette("#2563eb", "#ffffff", "#cbd5e1");
  assert.equal(lightPalette.accentColor, "#2563eb");
  assert.notEqual(lightPalette.tintFill, "#ffffff");

  const darkPalette = resolveTableHighlightPalette("#112240", "#112240", "#334155");
  assert.notEqual(darkPalette.tintFill, "#112240");
  assert.notEqual(darkPalette.accentColor, "#112240");

  assert.equal(resolveHighlightIndex(1, 3), 1);
  assert.equal(resolveHighlightIndex(3, 3), null);
  assert.equal(resolveHighlightIndex(-1, 3), null);
  assert.equal(resolveHighlightIndex(undefined, 3), null);

  const table = layer("graphic", "Planes", {
    style: "table",
    width: 600,
    height: 240,
    color: "#1e3a8a",
    design: {
      endColor: "#112240",
      trackColor: "#334155",
      tableData: {
        headers: ["Concepto", "Piso", "Recomendado"],
        rows: [["Precio", "$20k", "$35k"], ["Soporte", "Básico", "Prioritario"]],
        highlightColumn: 2,
        highlightRow: 0,
      },
    },
  });
  const doc = blank("Tabla destacada", 800, 600);
  doc.layers.push(table);
  assert.equal(documentSchema.safeParse(doc).success, true);

  const geo = tableGeometry(table);
  assert.equal(geo.highlightColumn, 2);
  assert.equal(geo.highlightRow, 0);
  assert.ok(geo.highlightPalette);
  // Sin `chartLabelColor` explícito, el texto del cuerpo se adapta al fondo oscuro (#112240 → #ffffff).
  assert.equal(geo.textColor, "#ffffff");

  // En tabla clara sin `chartLabelColor`, el texto del cuerpo usa tinta oscura (#0f172a).
  const lightTable = { ...table, design: { ...table.design, endColor: "#ffffff" } };
  assert.equal(tableGeometry(lightTable).textColor, "#0f172a");

  // Si el usuario fija `chartLabelColor`, se respeta tal cual.
  const customInkTable = { ...table, design: { ...table.design, chartLabelColor: "#fef3c7" } };
  assert.equal(tableGeometry(customInkTable).textColor, "#fef3c7");

  // Índices negativos deben rechazarse por contrato v1.
  const invalidDoc = structuredClone(doc);
  invalidDoc.layers[1].design!.tableData!.highlightColumn = -1;
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);
});

test("barChartGridPositions calcula guías 25/50/75/100 % y chartShowGrid se valida y pliega en recetas", () => {
  assert.deepEqual(barChartGridPositions(20, 200, "vertical"), [170, 120, 70, 20]);
  assert.deepEqual(barChartGridPositions(100, 400, "horizontal"), [200, 300, 400, 500]);
  assert.deepEqual(barChartGridPositions(0, 0, "vertical"), []);

  assert.equal(extendedChartFieldError("barChart", { chartShowGrid: true }), null);
  assert.ok(extendedChartFieldError("donutChart", { chartShowGrid: true }));
  assert.ok(extendedChartFieldError("sparkline", { chartShowGrid: true }));

  const stripped = stripChartDesignFields({ chartShowGrid: true, cornerRadius: 12 });
  assert.equal("chartShowGrid" in stripped, false);
  assert.equal(stripped.cornerRadius, 12);

  const rawSet: Record<string, unknown> = { style: "barChart", chartShowGrid: true };
  foldDesignFields(rawSet);
  assert.equal((rawSet.design as Record<string, unknown>).chartShowGrid, true);
  assert.equal("chartShowGrid" in rawSet, false);
});
