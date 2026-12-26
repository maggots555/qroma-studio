import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { compactDesignSubSchemas, designSubSchemaOf } from "../../src/editor/designSubSchemas";
import { buildSlidesPptx } from "../../src/editor/exportPptx";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { documentSchema, type LayerData } from "../../src/editor/model";
import {
  chartSeriesValidationError,
  formatChartSeriesInput,
  groupedBarGeometry,
  multiLineGeometry,
  parseChartSeriesInput,
} from "../../src/editor/multiSeriesChart";

// JPEG mínimo válido (SOI + APP0 + EOI) para pruebas de PPTX.
const minimalJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

/** Crea una capa gráfica mínima válida para pruebas de Tanda 5. */
function makeGraphicLayer(overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: "g-t5",
    name: "Multi",
    kind: "graphic",
    style: "groupedBar",
    x: 60,
    y: 60,
    width: 720,
    height: 360,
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

test("buildSlidesPptx incrusta hipervínculos OOXML externos y bloquea esquemas peligrosos", () => {
  const bytes = buildSlidesPptx(
    [
      {
        image: minimalJpeg,
        format: "jpeg",
        width: 1600,
        height: 900,
        name: "Portada",
        notes: "Notas de prueba",
        links: [
          { x: 100, y: 100, width: 200, height: 200, url: "https://qroma.studio/docs" },
          { x: 0, y: 0, width: 100, height: 50, url: "javascript:alert(1)" },
          { x: 300, y: 700, width: 400, height: 50, url: "mailto:hola@qroma.studio" },
        ],
      },
      {
        image: minimalJpeg,
        format: "jpeg",
        width: 1600,
        height: 900,
        name: "Sin enlaces",
      },
    ],
    "Deck con enlaces",
  );
  const zip = unzipSync(bytes);
  const slide1 = strFromU8(zip["ppt/slides/slide1.xml"]);
  const slide1Rels = strFromU8(zip["ppt/slides/_rels/slide1.xml.rels"]);
  const slide2 = strFromU8(zip["ppt/slides/slide2.xml"]);
  const appXml = strFromU8(zip["docProps/app.xml"]);

  assert.match(slide1, /<a:hlinkClick r:id="rId4"\/>/);
  assert.match(slide1, /<a:hlinkClick r:id="rId5"\/>/);
  assert.doesNotMatch(slide1, /javascript:/i);
  assert.match(slide1Rels, /Id="rId3"[^>]+notesSlide1\.xml/);
  assert.match(slide1Rels, /Id="rId4"[^>]+Target="https:\/\/qroma\.studio\/docs" TargetMode="External"/);
  assert.match(slide1Rels, /Id="rId5"[^>]+Target="mailto:hola@qroma\.studio" TargetMode="External"/);
  assert.doesNotMatch(slide2, /hlinkClick/);
  assert.match(appXml, /<HyperlinksChanged>true<\/HyperlinksChanged>/);
});

test("multiSeriesChart parsea, formatea y valida series para groupedBar y multiLine", () => {
  const parsed = parseChartSeriesInput("2020: 32, 48, 41, 64\n2026: 45, 72, 68, 92");
  assert.ok("series" in parsed);
  assert.equal(parsed.series.length, 2);
  assert.equal(formatChartSeriesInput(parsed.series), "2020: 32, 48, 41, 64\n2026: 45, 72, 68, 92");

  // Conserva colores previos al editar valores.
  const withColors = parseChartSeriesInput("2020: 10, 20\n2026: 30, 40", [
    { label: "2020", values: [1, 2], color: "#123456" },
    { label: "2026", values: [3, 4] },
  ]);
  assert.ok("series" in withColors);
  assert.equal(withColors.series[0].color, "#123456");

  // Rechaza series únicas, longitudes distintas y estilos ajenos.
  assert.ok("error" in parseChartSeriesInput("2020: 10, 20"));
  assert.ok("error" in parseChartSeriesInput("2020: 10, 20\n2026: 10, 20, 30"));
  assert.ok(chartSeriesValidationError("barChart", parsed.series));
  assert.ok(chartSeriesValidationError("groupedBar", [{ label: "A", values: [1, 2] }, { label: "B", values: [1, 2, 3] }]));
  assert.equal(chartSeriesValidationError("multiLine", parsed.series), null);
});

test("groupedBarGeometry y multiLineGeometry respetan escala log, leyenda y contrato v1", () => {
  const series = [
    { label: "2020", values: [1, 10, 100, 1000], color: "#1b8a7e" },
    { label: "2026", values: [5, 50, 500, 5000], color: "#f4b92e" },
  ];
  const grouped = makeGraphicLayer({
    id: "gb-1",
    name: "BarrasAgrupadas",
    style: "groupedBar",
    design: {
      chartSeries: series,
      chartLabels: ["Q1", "Q2", "Q3", "Q4"],
      chartScale: "log",
      chartShowValues: true,
      chartShowGridLabels: true,
      chartRefValue: 100,
      chartRefLabel: "Meta 100",
      chartFontSize: 16,
    },
  });
  const gbGeo = groupedBarGeometry(grouped);
  assert.equal(gbGeo.groups.length, 4);
  assert.equal(gbGeo.legendItems.length, 2);
  assert.ok(gbGeo.refLine && gbGeo.refLine.pillWidth > 0 && gbGeo.refLine.pillHeight > 0);
  // En escala log, el valor 100 en [0..5000] mide bastante más de 30 % de la altura.
  assert.ok(gbGeo.groups[2].bars[0].height > gbGeo.plotH * 0.45);

  const multi = makeGraphicLayer({
    id: "ml-1",
    name: "LineasMultiples",
    style: "multiLine",
    design: {
      chartSeries: series,
      chartLabels: ["1900", "1950", "2000", "2026"],
      chartXValues: [1900, 1950, 2000, 2026],
      chartScale: "log",
      chartShowGridLabels: true,
      chartShowLegend: false,
      chartRefValue: 100,
      chartRefLabel: "Umbral 100",
      chartFontSize: 16,
    },
  });
  const mlGeo = multiLineGeometry(multi);
  assert.equal(mlGeo.lines.length, 2);
  assert.equal(mlGeo.legendItems.length, 0);
  assert.ok(mlGeo.refLine && mlGeo.refLine.pillWidth > 0 && mlGeo.refLine.pillHeight > 0);
  assert.ok(mlGeo.lines[1].points[3].y < mlGeo.lines[0].points[3].y);

  const docOk = documentSchema.safeParse({
    schemaVersion: 1,
    id: "doc-t5",
    name: "Tanda 5",
    type: "template",
    source: null,
    revision: 1,
    width: 1600,
    height: 900,
    layers: [grouped, multi],
  });
  assert.equal(docOk.success, true, docOk.success ? "" : docOk.error.message);

  // Al cambiar groupedBar a donutChart se limpia chartSeries y chartScale.
  const cleaned = patchBadgeDesign(grouped, { style: "donutChart" });
  assert.equal(cleaned?.chartSeries, undefined);
  assert.equal(cleaned?.chartScale, undefined);

  assert.ok(designSubSchemaOf("groupedBar")?.fields.chartSeries);
  assert.ok(designSubSchemaOf("multiLine")?.fields.chartSeries);
  assert.equal(compactDesignSubSchemas().chartRules.chartShowLegendOn, "donutChart | stackedBar | groupedBar | multiLine");
});
