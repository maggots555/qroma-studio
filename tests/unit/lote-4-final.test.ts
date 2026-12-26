import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { niceLinearScale } from "../../src/editor/barChartGrid.ts";
import { resolvePptxAutoAdvanceSeconds } from "../../src/editor/deckSourcePlan.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { buildSlidesPptx } from "../../src/editor/exportPptx.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { multiLineGeometry } from "../../src/editor/multiSeriesChart.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition.ts";
import {
  formatTableCellStylesInput,
  parseTableCellStylesInput,
} from "../../src/editor/tableCellStyles.ts";
import { tableGeometry } from "../../src/editor/tableGeometry.ts";

// PNG mínimo válido de 1×1 píxel para probar `buildSlidesPptx`.
const tinyPng = Uint8Array.from(Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
));

/** Crea una capa gráfica mínima válida para probar `multiLine` y `table`. */
function makeGraphic(style: LayerData["style"], overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `g-${style}`,
    name: `Gráfica ${style}`,
    kind: "graphic",
    style,
    x: 80,
    y: 120,
    width: 720,
    height: 360,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 16,
    bold: false,
    align: "center",
    color: "#264c5e",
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

/** Envuelve capas en un documento v1 válido para validar con Zod. */
function makeDoc(layers: LayerData[], extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1 as const,
    id: "doc-lote-4",
    type: "template" as const,
    name: "Prueba Lote 4",
    source: null,
    revision: 1,
    updatedAt: "2026-12-26T00:00:00.000Z",
    width: 1280,
    height: 720,
    layers,
    ...extra,
  };
}

test("multiLine respeta chartMin exacto sin bajar los ticks por debajo del piso fijado", () => {
  const locked = niceLinearScale(50, 110, 4, true);
  assert.equal(locked.min, 50);
  assert.ok(locked.values.every((v) => v > 50));

  const geo = multiLineGeometry(makeGraphic("multiLine", {
    design: {
      chartSeries: [
        { label: "Hombres", values: [100, 102, 105, 108, 110], color: "#264c5e" },
        { label: "Mujeres", values: [100, 98, 72, 74, 78], color: "#b83a4b" },
      ],
      chartMin: 50,
      chartShowGrid: true,
      chartShowGridLabels: true,
    },
  }));
  assert.equal(geo.gridAxis.scaleMin, 50);
  assert.equal(geo.gridAxis.minLabel, "50");
  assert.ok(geo.gridAxis.ticks.every((t) => t.value > 50));
});

test("tableData.cellStyles parsea, aplica contraste automático, valida límites y entra en acuerdo de paleta", () => {
  const parsed = parseTableCellStylesInput("0.1: #fef3c7 #92400e bold\n1.0: #1e293b", 3, 3);
  assert.ok("cellStyles" in parsed);
  assert.deepEqual(parsed.cellStyles, [
    { row: 0, col: 1, color: "#fef3c7", ink: "#92400e", bold: true },
    { row: 1, col: 0, color: "#1e293b" },
  ]);
  assert.equal(
    formatTableCellStylesInput(parsed.cellStyles),
    "0.1: #fef3c7 #92400e bold\n1.0: #1e293b",
  );
  assert.ok("error" in parseTableCellStylesInput("5.0: #ffffff", 3, 3));
  assert.ok("error" in parseTableCellStylesInput("0.0: azul", 3, 3));
  assert.deepEqual(parseTableCellStylesInput("  \n ", 3, 3), { cellStyles: [] });

  const tableLayer = makeGraphic("table", {
    design: {
      endColor: "#ffffff",
      trackColor: "#cbd5e1",
      tableData: {
        headers: ["Rubro", "Valor", "Nota"],
        rows: [
          ["Salarios", "-22 %", "Brecha"],
          ["Cuidado", "39.7 h", "Diario"],
        ],
        cellStyles: parsed.cellStyles,
      },
    },
  });
  const geo = tableGeometry(tableLayer);
  assert.equal(geo.bodyRows[0].cells[1].fill, "#fef3c7");
  assert.equal(geo.bodyRows[0].cells[1].ink, "#92400e");
  assert.equal(geo.bodyRows[0].cells[1].bold, true);
  // Sin tinta explícita sobre fondo oscuro `#1e293b`, `autoTableInk` elige blanco.
  assert.equal(geo.bodyRows[1].cells[0].fill, "#1e293b");
  assert.equal(geo.bodyRows[1].cells[0].ink, "#ffffff");

  // Documento v1 acepta `cellStyles` válido y rechaza fila/columna fuera de rango.
  assert.equal(documentSchema.safeParse(makeDoc([tableLayer])).success, true);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("table", {
      design: {
        tableData: {
          headers: ["A", "B"],
          rows: [["1", "2"]],
          cellStyles: [{ row: 2, col: 0, color: "#fef3c7" }],
        },
      },
    }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("table", {
      design: {
        tableData: {
          headers: ["A", "B"],
          rows: [["1", "2"]],
          cellStyles: [{ row: 0, col: 3, bold: true }],
        },
      },
    }),
  ])).success, false);

  // `paintedColors` vigila tanto el fondo como la tinta personalizada de una celda.
  const colors = paintedColors(tableLayer);
  assert.ok(colors.includes("#fef3c7"));
  assert.ok(colors.includes("#92400e"));
  assert.ok(colors.includes("#1e293b"));
  assert.ok(designSubSchemaOf("table")?.fields.cellStyles);
});

test("series y exportPptx soportan transition y autoAdvanceSeconds por lámina en OOXML", () => {
  assert.equal(resolvePptxAutoAdvanceSeconds(undefined), undefined);
  assert.equal(resolvePptxAutoAdvanceSeconds(5.24), 5.2);
  assert.throws(() => resolvePptxAutoAdvanceSeconds(0.1), /0\.5 y 300/);
  assert.throws(() => resolvePptxAutoAdvanceSeconds(500), /0\.5 y 300/);

  const expanded = expandSeriesRecipe({
    name: "Demo ritmo",
    base: { type: "blank", width: 1280, height: 720, color: "#ffffff" },
    transition: "fade",
    autoAdvanceSeconds: 6,
    slides: [
      { name: "Portada", changes: [] },
      { name: "Cierre", transition: "wipe", autoAdvanceSeconds: 3.5, changes: [] },
    ],
  });
  assert.equal(expanded[0].series.transition, "fade");
  assert.equal(expanded[0].series.autoAdvanceSeconds, 6);
  assert.equal(expanded[1].series.transition, "wipe");
  assert.equal(expanded[1].series.autoAdvanceSeconds, 3.5);

  // Valida que los metadatos de serie con transición y avance pasen `documentSchema`.
  assert.equal(documentSchema.safeParse(makeDoc([], { series: expanded[1].series })).success, true);

  // Inspecciona el XML real generado en cada diapositiva `.pptx`.
  const pptx = buildSlidesPptx([
    { image: tinyPng, format: "png", width: 1280, height: 720, name: "Uno", transition: "fade", autoAdvanceSeconds: 5 },
    { image: tinyPng, format: "png", width: 1280, height: 720, name: "Dos", transition: "none", autoAdvanceSeconds: 3.5 },
    { image: tinyPng, format: "png", width: 1280, height: 720, name: "Tres", transition: "wipe" },
    { image: tinyPng, format: "png", width: 1280, height: 720, name: "Cuatro" },
  ], "Ritmo");
  const files = unzipSync(pptx);
  const s1 = strFromU8(files["ppt/slides/slide1.xml"]);
  const s2 = strFromU8(files["ppt/slides/slide2.xml"]);
  const s3 = strFromU8(files["ppt/slides/slide3.xml"]);
  const s4 = strFromU8(files["ppt/slides/slide4.xml"]);

  assert.ok(s1.includes(`<p:transition spd="med" advTm="5000"><p:fade/></p:transition>`));
  assert.ok(s2.includes(`<p:transition advTm="3500"/>`));
  assert.ok(s3.includes(`<p:transition spd="med"><p:wipe dir="r"/></p:transition>`));
  assert.ok(!s4.includes(`<p:transition`));
});
