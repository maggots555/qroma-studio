import assert from "node:assert/strict";
import test from "node:test";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { readFileSync } from "node:fs";
import { dumbbellChartGeometry } from "../../src/editor/dumbbellChartGeometry.ts";
import { parseChartSeriesInput } from "../../src/editor/multiSeriesChart.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";

/** Crea una capa gráfica mínima válida para probar `dumbbellChart`. */
function makeGraphic(style: LayerData["style"], overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `g-${style}`,
    name: `Gráfica ${style}`,
    kind: "graphic",
    style,
    x: 80,
    y: 120,
    width: 760,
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
    color: "#b83a4b",
    ink: "#1f2937",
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
function makeDoc(layers: LayerData[]) {
  return {
    schemaVersion: 1 as const,
    id: "doc-p3-l4",
    type: "template" as const,
    name: "Prueba Paquete 3 Lote 4",
    source: null,
    revision: 1,
    updatedAt: "2026-12-26T00:00:00.000Z",
    width: 1280,
    height: 720,
    layers,
  };
}

test("dumbbellChartGeometry calcula puentes, orientación de puntos, delta Δ y ticks con chartMin/chartTickStep", () => {
  const geo = dumbbellChartGeometry(makeGraphic("dumbbellChart", {
    design: {
      chartSeries: [
        { label: "Mujeres", values: [22.5, 60.5, 96.0], color: "#b83a4b" },
        { label: "Hombres", values: [77.5, 81.2, 95.0], color: "#264c5e" },
      ],
      chartLabels: ["Política", "Economía", "Salud"],
      chartShowValues: true,
      chartShowGrid: true,
      chartShowGridLabels: true,
      chartMin: 0,
      chartTickStep: 25,
      chartDecimals: 1,
      chartSuffix: " %",
    },
  }));
  assert.equal(geo.rows.length, 3);
  // En Política, Mujeres (22.5) está a la izquierda de Hombres (77.5) y la brecha Δ es 55.0 %.
  assert.equal(geo.rows[0].s0IsLeft, true);
  assert.ok(geo.rows[0].x0 < geo.rows[0].x1);
  assert.equal(geo.rows[0].deltaText, "Δ 55.0 %");
  assert.equal(geo.rows[0].showDelta, true);
  // En Salud, Mujeres (96.0) supera a Hombres (95.0), invirtiendo el lado.
  assert.equal(geo.rows[2].s0IsLeft, false);
  assert.equal(geo.rows[2].showDelta, false);
  // Ticks exactos con paso manual de 25 dentro del rango real 0..96.
  assert.deepEqual(geo.gridAxis.ticks.map((t) => t.value), [25, 50, 75]);
  assert.equal(geo.legendItems.length, 2);
});

test("dumbbellChart cumple contrato v1, rechaza 3 series, entra en paleta y foldDesignFields sigue intacto", () => {
  assert.ok(documentContract().styles.includes("dumbbellChart"));
  assert.ok(designSubSchemaOf("dumbbellChart")?.fields.chartSeries);

  const valid = makeGraphic("dumbbellChart", {
    design: {
      chartSeries: [
        { label: "1972", values: [85, 42], color: "#264c5e" },
        { label: "2023", values: [55, 78], color: "#b83a4b" },
      ],
      chartLabels: ["Proveedor", "Paridad"],
      chartShowValues: true,
      chartLegendColor: "#1f2937",
    },
  });
  assert.equal(documentSchema.safeParse(makeDoc([valid])).success, true);

  // Rechaza más de 2 series en `dumbbellChart`.
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("dumbbellChart", {
      design: {
        chartSeries: [
          { label: "A", values: [10, 20] },
          { label: "B", values: [20, 30] },
          { label: "C", values: [30, 40] },
        ],
      },
    }),
  ])).success, false);

  const colors = paintedColors(valid);
  assert.ok(colors.includes("#264c5e"));
  assert.ok(colors.includes("#b83a4b"));
  assert.ok(colors.includes("#1f2937"));

  // `patchBadgeDesign` limpia `chartSeries` al cambiar a `barChart`.
  const cleared = patchBadgeDesign(valid, { style: "barChart" });
  assert.equal(cleared?.chartSeries, undefined);

  // Verifica que el plegado extraído a `recipeDesignAliases.ts` conserva comportamiento idéntico.
  const set: Record<string, unknown> = { colorB: "#e6b355", chartCompact: false, chartTickStep: 25 };
  foldDesignFields(set);
  const design = set.design as Record<string, unknown>;
  assert.equal(design.endColor, "#e6b355");
  assert.equal(design.chartCompact, false);
  assert.equal(design.chartTickStep, 25);
});

test("regresiones de auditoría MCP: chartMin sobre chartSeries, dispatch en GraphicArtwork, inspector exacto y fuentes", () => {
  // 1) `chartMin` se valida contra el mínimo real de `chartSeries` (1250), no contra la serie simple por defecto (38).
  const salaryOk = makeGraphic("dumbbellChart", {
    design: {
      chartSeries: [
        { label: "2022", values: [1250, 2800, 5400, 8900] },
        { label: "2026", values: [1850, 3900, 7600, 12500] },
      ],
      chartMin: 1000,
      chartTickStep: 2500,
      chartCompact: false,
      chartPrefix: "$",
      chartDecimals: 2,
      chartShowValues: true,
      chartFontSize: 24,
    },
  });
  assert.equal(documentSchema.safeParse(makeDoc([salaryOk])).success, true);

  const salaryTooHigh = makeGraphic("dumbbellChart", {
    design: {
      chartSeries: [
        { label: "2022", values: [1250, 2800] },
        { label: "2026", values: [1850, 3900] },
      ],
      chartMin: 2000,
    },
  });
  const parsedHigh = documentSchema.safeParse(makeDoc([salaryTooHigh]));
  assert.equal(parsedHigh.success, false);
  assert.match(parsedHigh.error.issues[0]?.message ?? "", /\(1250\)/);

  // 2) `valueTextWidth` crece con el texto formateado en vez de recortar a 80 px fijos.
  const salaryGeo = dumbbellChartGeometry(salaryOk);
  assert.ok(salaryGeo.valueTextWidth > 84, `valueTextWidth esperado > 84, obtuvo ${salaryGeo.valueTextWidth}`);
  assert.equal(salaryGeo.gridAxis.scaleMin, 1000);

  // 3) Sin `chartSeries`, la serie 0 hereda `item.color` para la vista previa del catálogo e inspector.
  const previewGeo = dumbbellChartGeometry(makeGraphic("dumbbellChart", { width: 120, height: 76, color: "#0b57d0" }));
  assert.equal(previewGeo.rows[0].color0, "#0b57d0");
  assert.ok(previewGeo.dotRadius <= 5);

  // 4) El parser del inspector exige exactamente 2 series cuando se solicita `exactSeries = 2`.
  assert.ok("error" in parseChartSeriesInput("A: 10, 20\nB: 20, 30\nC: 30, 40", undefined, 2));
  assert.ok("series" in parseChartSeriesInput("A: 10, 20\nB: 20, 30", undefined, 2));

  // 5) `GraphicArtwork.tsx` debe despachar `isDumbbellChartStyle` ANTES de `isMultiSeriesStyle`.
  const artworkSrc = readFileSync(new URL("../../src/editor/GraphicArtwork.tsx", import.meta.url), "utf8");
  const dbPos = artworkSrc.indexOf("if (isDumbbellChartStyle(style))");
  const msPos = artworkSrc.indexOf("if (isMultiSeriesStyle(style))");
  assert.ok(dbPos > 0 && msPos > 0 && dbPos < msPos, "isDumbbellChartStyle debe ir antes de isMultiSeriesStyle");

  // 6) `fonts.ts` debe incluir las 4 gráficas nuevas para precargar su fuente antes del PNG.
  const fontsSrc = readFileSync(new URL("../../src/editor/fonts.ts", import.meta.url), "utf8");
  for (const name of ["dumbbellChart", "funnelChart", "progressRing", "waffleChart"]) {
    assert.ok(fontsSrc.includes(`"${name}"`), `Falta ${name} en chartStyleNames de fonts.ts`);
  }
});
