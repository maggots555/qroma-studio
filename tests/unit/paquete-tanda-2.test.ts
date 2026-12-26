import assert from "node:assert/strict";
import test from "node:test";
import { designSubSchemaOf, compactDesignSubSchemas } from "../../src/editor/designSubSchemas";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { documentSchema, type LayerData } from "../../src/editor/model";
import { stackedBarGeometry } from "../../src/editor/stackedBarGeometry";
import {
  formatStackedRowsInput,
  parseStackedRowsInput,
  stackedRowsValidationError,
} from "../../src/editor/stackedBarRows";
import { tableBadgePillY, tableBodyPadY, tableGeometry, tableWarnings } from "../../src/editor/tableGeometry";
import { computeAutoTableRowHeights, estimateWrappedLines } from "../../src/editor/tableWrapping";

/** Crea una capa gráfica mínima válida para pruebas unitarias de Tanda 2. */
function makeGraphicLayer(overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: "capa-1",
    name: "Gráfica",
    kind: "graphic",
    style: "stackedBar",
    x: 40,
    y: 40,
    width: 640,
    height: 220,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 20,
    bold: false,
    align: "left",
    color: "#1b8a7e",
    ink: "#0f172a",
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    assetId: null,
    maskId: null,
    enhanced: false,
    reflection: false,
    editable: [],
    ...overrides,
  };
}

/** Envuelve capas en un documento mínimo v1 válido para `documentSchema`. */
function makeDoc(layers: LayerData[]) {
  return {
    schemaVersion: 1 as const,
    id: "doc-tanda-2",
    name: "Prueba Tanda 2",
    type: "template" as const,
    source: null,
    revision: 1,
    width: 1280,
    height: 720,
    layers,
  };
}

test("stackedBarRows parsea, formatea y valida filas comparativas", () => {
  const parsed = parseStackedRowsInput("1800: 74, 10, 16\n1900: 39, 28, 33\n2020: 2, 12, 86");
  assert.ok("rows" in parsed);
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[0], { label: "1800", values: [74, 10, 16] });
  assert.equal(formatStackedRowsInput(parsed.rows), "1800: 74, 10, 16\n1900: 39, 28, 33\n2020: 2, 12, 86");

  // Vacío limpia el modo multi-fila.
  assert.deepEqual(parseStackedRowsInput("   "), { rows: [] });
  // Una sola fila se rechaza porque stackedRows es comparativo.
  assert.ok("error" in parseStackedRowsInput("1800: 74, 10, 16"));
  // Distinta cantidad de valores entre filas se rechaza.
  assert.ok("error" in parseStackedRowsInput("1800: 74, 10, 16\n1900: 50, 50"));
  // Validación cruzada contra estilo no permitido y filas desiguales.
  assert.ok(stackedRowsValidationError("barChart", parsed.rows));
  assert.ok(stackedRowsValidationError("stackedBar", [{ label: "A", values: [1, 2] }, { label: "B", values: [1, 2, 3] }]));
  assert.equal(stackedRowsValidationError("stackedBar", parsed.rows), null);
});

test("stackedBarGeometry respeta chartShowLegend: false y arma modo multi-fila con leyenda compartida", () => {
  const base = makeGraphicLayer({
    style: "stackedBar",
    design: {
      chartValues: [50, 30, 20],
      chartLabels: ["Agro", "Industria", "Servicios"],
      chartShowValues: true,
      chartShowLegend: false,
    },
  });
  const hiddenLegend = stackedBarGeometry(base);
  assert.equal(hiddenLegend.legendItems.length, 0);

  const multi = makeGraphicLayer({
    style: "stackedBar",
    width: 900,
    height: 260,
    design: {
      chartOrientation: "vertical",
      chartLabels: ["Agro", "Industria", "Servicios"],
      chartColors: ["#1b8a7e", "#f4b92e", "#172554"],
      chartShowValues: true,
      stackedRows: [
        { label: "1800", values: [74, 10, 16] },
        { label: "1900", values: [39, 28, 33] },
        { label: "2020", values: [2, 12, 86] },
      ],
    },
  });
  const geo = stackedBarGeometry(multi);
  assert.equal(geo.rows.length, 3);
  assert.deepEqual(geo.rows.map((r) => r.label), ["1800", "1900", "2020"]);
  // En modo multi-fila todas las barras son horizontales y comparten el mismo X inicial.
  assert.ok(geo.rows[0].barX > 0);
  assert.equal(geo.rows[0].barX, geo.rows[1].barX);
  assert.equal(geo.rows[1].barX, geo.rows[2].barX);
  // La leyenda inferior compartida muestra solo el nombre del sector (sin % de una fila concreta).
  assert.deepEqual(geo.legendItems.map((i) => i.text), ["Agro", "Industria", "Servicios"]);
  // Compatibilidad hacia atrás: propiedades raíz reflejan la primera fila.
  assert.equal(geo.barX, geo.rows[0].barX);
  assert.equal(geo.segments.length, 3);
});

test("tableWrapping respeta saltos de línea explícitos y reparte altura proporcionalmente", () => {
  const measure = (seg: string) => seg.length * 10;
  const wrapped = estimateWrappedLines("Línea 1\nLínea 2\nLínea 3", 500, measure);
  assert.equal(wrapped.lines, 3);
  assert.equal(wrapped.singleWordOverflow, false);

  const heights = computeAutoTableRowHeights(300, 1, [1, 4]);
  assert.ok(heights.rowHeights[1] > heights.rowHeights[0] * 2);
  assert.ok(Math.abs(heights.headerHeight + heights.rowHeights[0] + heights.rowHeights[1] - 300) < 0.01);
});

test("tableGeometry aplica autoRowHeight y verticalAlign y documentSchema acepta los campos de Tanda 2", () => {
  const tableLayer = makeGraphicLayer({
    id: "capa-tabla",
    name: "Comparativa",
    style: "table",
    width: 600,
    height: 300,
    design: {
      chartFontSize: 16,
      tableData: {
        headers: ["Época", "Descripción"],
        rows: [
          ["1760", "Corto"],
          ["2026", "Línea uno\nLínea dos\nLínea tres\nLínea cuatro"],
        ],
        autoRowHeight: true,
        verticalAlign: "top",
        columnWidths: [1, 3],
      },
    },
  });
  const geo = tableGeometry(tableLayer);
  assert.equal(geo.verticalAlign, "top");
  assert.ok(geo.bodyRows[1].height > geo.bodyRows[0].height * 1.8);
  assert.equal(geo.bodyRows[1].y, geo.bodyRows[0].y + geo.bodyRows[0].height);

  // tableWarnings evalúa la fila más baja (sin suponer filas iguales).
  const warnings = tableWarnings(makeDoc([tableLayer]));
  assert.ok(warnings.every((w) => w.rowHeight === Math.round(geo.bodyRows[0].height)));

  const stackedLayer = makeGraphicLayer({
    id: "capa-apilada",
    name: "Evolución",
    style: "stackedBar",
    design: {
      chartLabels: ["Agro", "Industria", "Servicios"],
      chartShowLegend: false,
      stackedRows: [
        { label: "1800", values: [74, 10, 16] },
        { label: "2020", values: [2, 12, 86] },
      ],
    },
  });
  const parsed = documentSchema.safeParse(makeDoc([tableLayer, stackedLayer]));
  assert.equal(parsed.success, true, parsed.success ? "" : parsed.error.message);

  // Al cambiar de stackedBar a barChart se limpian stackedRows y chartShowLegend.
  const cleaned = patchBadgeDesign(stackedLayer, { style: "barChart" });
  assert.equal(cleaned?.stackedRows, undefined);
  assert.equal(cleaned?.chartShowLegend, undefined);

  // Sub-esquemas reflejan Tanda 2.
  assert.ok(designSubSchemaOf("stackedBar")?.fields.stackedRows);
  assert.ok(designSubSchemaOf("stackedBar")?.fields.chartShowLegend);
  assert.ok(designSubSchemaOf("table")?.fields.autoRowHeight);
  assert.ok(designSubSchemaOf("table")?.fields.verticalAlign);
  assert.equal(compactDesignSubSchemas().chartRules.chartShowLegendOn, "donutChart | stackedBar | groupedBar | multiLine");
});

test("tableWarnings detecta recorte vertical por saltos \\n y tableBadgePillY sigue verticalAlign", () => {
  // Celda corta por ancho pero con 4 líneas explícitas en una fila donde solo caben 3.
  const tightMultiline = makeGraphicLayer({
    id: "capa-tabla-multilinea",
    name: "TablaApretada",
    style: "table",
    width: 706,
    height: 150,
    design: {
      chartFontSize: 18,
      tableData: {
        headers: ["Año", "Texto muy apretado"],
        rows: [
          ["1800", "Corto"],
          ["2026", "Uno\nDos\nTres\nCuatro"],
        ],
        autoRowHeight: true,
        verticalAlign: "top",
      },
    },
  });
  const warnings = tableWarnings(makeDoc([tightMultiline]), {
    measureText: ({ text, fontSize }) => text.length * fontSize * 0.55,
  });
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0].truncatedCells?.length, "Debe reportar la celda recortada verticalmente por \\n");
  const hit = warnings[0].truncatedCells![0];
  assert.equal(hit.row, 2);
  assert.equal(hit.col, 2);
  assert.equal(hit.lines, 4);
  assert.ok((hit.maxLines ?? 99) < 4);
  assert.match(warnings[0].hint, /renglones/);

  // La pastilla de insignia respeta top, middle y bottom usando el mismo margen vertical del cuerpo.
  const padTop = tableBodyPadY("top", 18, 120);
  assert.equal(tableBadgePillY(100, 120, 28, "top", 18), 100 + padTop);
  assert.equal(tableBadgePillY(100, 120, 28, "middle", 18), 100 + (120 - 28) / 2);
  assert.equal(tableBadgePillY(100, 120, 28, "bottom", 18), 100 + 120 - 28 - padTop);
});
