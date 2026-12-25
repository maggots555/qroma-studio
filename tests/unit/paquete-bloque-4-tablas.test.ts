import assert from "node:assert/strict";
import test from "node:test";
// Importa model.ts primero para evitar errores de orden de inicialización circular en bubbleGeometry.ts.
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { acceptsCornerRadius } from "../../src/editor/cornerRadius.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { acceptsBadgeGradient, patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { paletteWarnings } from "../../src/editor/paletteAgreement.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { defaultTableData, tableGeometry, tableWarnings } from "../../src/editor/tableGeometry.ts";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";

/** Construye una capa gráfica `table` lista para probar geometría, validación y avisos. */
function makeTableLayer(overrides: Partial<ReturnType<typeof layer>> = {}) {
  return {
    ...layer("graphic", "Tabla resumen", { style: "table" }),
    x: 80,
    y: 120,
    width: 900,
    height: 360,
    color: "#0f172a",
    ...overrides,
  };
}

test("Bloque 4 · tableGeometry reparte columnas por peso, aplica alineación, zebra, auto-contraste y cornerRadius", () => {
  const darkHeader = makeTableLayer({
    color: "#0f172a",
    design: {
      endColor: "#ffffff",
      trackColor: "#cbd5e1",
      cornerRadius: 20,
      tableData: {
        headers: ["Módulo", "Modelos", "Estado"],
        rows: [
          ["Taller", "33", "Activo"],
          ["Almacén", "21", "Activo"],
        ],
        columnWidths: [2, 1, 1],
        columnAligns: ["left", "center", "right"],
        zebra: true,
      },
    },
  });
  const geo = tableGeometry(darkHeader);
  assert.equal(geo.colWidths.length, 3);
  assert.equal(Math.round(geo.colWidths[0]), 450);
  assert.equal(Math.round(geo.colWidths[1]), 225);
  assert.equal(Math.round(geo.colWidths[2]), 225);
  assert.equal(geo.headerInk, "#ffffff");
  assert.equal(geo.radius, 20);
  assert.equal(geo.headerRow.cells[0].align, "left");
  assert.equal(geo.headerRow.cells[1].align, "center");
  assert.equal(geo.headerRow.cells[2].align, "right");
  assert.notEqual(geo.bodyRows[0].fill, geo.bodyRows[1].fill);

  // Encabezado claro cambia automáticamente la tinta del encabezado a color oscuro legible.
  const lightHeader = makeTableLayer({
    color: "#f8fafc",
    design: {
      tableData: { ...defaultTableData, zebra: false },
    },
  });
  const lightGeo = tableGeometry(lightHeader);
  assert.equal(lightGeo.headerInk, "#0f172a");
  assert.equal(lightGeo.bodyRows[0].fill, lightGeo.bodyRows[1].fill);

  // Un cornerRadius demasiado grande se acota a la mitad del lado más corto.
  const clamped = tableGeometry(makeTableLayer({ width: 400, height: 100, design: { cornerRadius: 250 } }));
  assert.equal(clamped.radius, 50);

  // Sin tableData explícito usa los datos de muestra para la galería y capas nuevas.
  const fallback = tableGeometry(makeTableLayer({ design: undefined }));
  assert.deepEqual(fallback.headerRow.cells.map((c) => c.text), defaultTableData.headers);
  assert.equal(fallback.bodyRows.length, defaultTableData.rows.length);
});

test("Bloque 4 · documentSchema valida tableData, cornerRadius y chartFontSize/chartLabelColor en tablas", () => {
  const doc = blank("Prueba tabla", 1920, 1080);
  const validTable = makeTableLayer({
    design: {
      endColor: "#f8fafc",
      trackColor: "#cbd5e1",
      chartFontSize: 20,
      chartLabelColor: "#1e293b",
      cornerRadius: 16,
      tableData: {
        headers: ["Capa", "Detalle"],
        rows: [
          ["Backend", "Django 5.2"],
          ["Base de datos", "PostgreSQL"],
        ],
        columnWidths: [1, 2],
        columnAligns: ["left", "left"],
        zebra: true,
        headerInk: "#f8fafc",
      },
    },
  });
  assert.equal(documentSchema.safeParse({ ...doc, layers: [doc.layers[0], validTable] }).success, true);

  // Rechaza filas con distinta cantidad de columnas que headers.
  const badRow = makeTableLayer({
    design: {
      tableData: {
        headers: ["A", "B", "C"],
        rows: [["Uno", "Dos"]],
      },
    },
  });
  const badRowResult = documentSchema.safeParse({ ...doc, layers: [doc.layers[0], badRow] });
  assert.equal(badRowResult.success, false);
  assert.match(badRowResult.error.issues[0].message, /celdas/);

  // Rechaza columnWidths y columnAligns desalineados respecto a headers.
  const badWidths = makeTableLayer({
    design: {
      tableData: {
        headers: ["A", "B", "C"],
        rows: [["1", "2", "3"]],
        columnWidths: [1, 2],
      },
    },
  });
  assert.equal(documentSchema.safeParse({ ...doc, layers: [doc.layers[0], badWidths] }).success, false);

  const badAligns = makeTableLayer({
    design: {
      tableData: {
        headers: ["A", "B", "C"],
        rows: [["1", "2", "3"]],
        columnAligns: ["left", "right"],
      },
    },
  });
  assert.equal(documentSchema.safeParse({ ...doc, layers: [doc.layers[0], badAligns] }).success, false);

  // Rechaza tableData fuera de un gráfico style "table".
  const wrongStyle = {
    ...layer("graphic", "Círculo", { style: "circle" }),
    design: { tableData: defaultTableData },
  };
  assert.equal(documentSchema.safeParse({ ...doc, layers: [doc.layers[0], wrongStyle] }).success, false);

  // Permite chartFontSize/chartLabelColor en tabla, pero rechaza chartValues.
  const badChartField = makeTableLayer({
    design: { chartValues: [10, 20], chartFontSize: 18 },
  });
  assert.equal(documentSchema.safeParse({ ...doc, layers: [doc.layers[0], badChartField] }).success, false);

  // Confirma reglas de cornerRadius y degradado.
  assert.equal(acceptsCornerRadius({ kind: "graphic", style: "table", assetId: null }), true);
  assert.equal(acceptsBadgeGradient({ kind: "graphic", style: "table", assetId: null }), false);
});

test("Bloque 4 · patchBadgeDesign limpia tableData al cambiar a otro estilo gráfico y foldDesignFields mueve tableData", () => {
  const tableLayer = makeTableLayer({
    design: {
      endColor: "#ffffff",
      cornerRadius: 16,
      tableData: defaultTableData,
    },
  });
  const nextCircle = patchBadgeDesign(tableLayer, { style: "circle" });
  assert.equal(nextCircle?.tableData, undefined);
  assert.equal(nextCircle?.cornerRadius, undefined);

  // `foldDesignFields` acepta `tableData` tanto en `set` directo como dentro de `set.design`.
  const recipeSet: Record<string, unknown> = { style: "table", tableData: defaultTableData };
  foldDesignFields(recipeSet);
  assert.equal(recipeSet.tableData, undefined);
  assert.deepEqual((recipeSet.design as Record<string, unknown>).tableData, defaultTableData);
});

test("Bloque 4 · tableWarnings emite TABLE_TIGHT [info] solo cuando la tabla queda apretada", () => {
  const doc = blank("Prueba avisos tabla", 1920, 1080);
  const tightTable = makeTableLayer({
    name: "Tabla apretada",
    width: 300,
    height: 110,
    design: {
      chartFontSize: 20,
      tableData: {
        headers: ["Col A", "Col B", "Col C", "Col D"],
        rows: [
          ["1", "2", "3", "4"],
          ["5", "6", "7", "8"],
          ["9", "10", "11", "12"],
          ["13", "14", "15", "16"],
        ],
      },
    },
  });
  const roomyTable = makeTableLayer({
    name: "Tabla amplia",
    width: 1200,
    height: 440,
    design: {
      chartFontSize: 20,
      tableData: {
        headers: ["Módulo", "Responsable", "Estado"],
        rows: [
          ["Taller", "Operación", "Activo"],
          ["Almacén", "Logística", "Activo"],
        ],
      },
    },
  });

  const warnings = tableWarnings({ ...doc, layers: [doc.layers[0], tightTable, roomyTable] });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "TABLE_TIGHT");
  assert.equal(warnings[0].layer, "Tabla apretada");
  assert.equal(warnings[0].severity, "info");
  assert.equal(isInfoWarning(warnings[0]), true);
});

test("Bloque 4 · paletteWarnings y documentContract contemplan los colores y estructura de tableData", () => {
  const doc = blank("Prueba paleta tabla", 1920, 1080);
  doc.palette = {
    colors: ["#0f172a", "#f8fafc", "#cbd5e1"],
    fonts: ["Inter Variable"],
  };
  const tableWithOffPalette = makeTableLayer({
    color: "#0f172a",
    design: {
      endColor: "#f8fafc",
      trackColor: "#cbd5e1",
      chartLabelColor: "#0f172a",
      tableData: {
        headers: ["A", "B"],
        rows: [["1", "2"]],
        headerInk: "#ff00ff",
      },
    },
  });
  const warnings = paletteWarnings({ ...doc, layers: [doc.layers[0], tableWithOffPalette] });
  assert.equal(warnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#ff00ff"), true);

  // documentContract clasifica `tableData` dentro de `design.objects`.
  const contract = documentContract();
  assert.ok(contract.styles.includes("table"));
  assert.ok(contract.design.objects && "tableData" in contract.design.objects);
});
