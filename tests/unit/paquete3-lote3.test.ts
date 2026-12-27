import assert from "node:assert/strict";
import test from "node:test";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { progressRingGeometry } from "../../src/editor/progressRingGeometry.ts";
import { waffleChartGeometry } from "../../src/editor/waffleChartGeometry.ts";

/** Crea una capa gráfica mínima válida para probar `progressRing` y `waffleChart`. */
function makeGraphic(style: LayerData["style"], overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `g-${style}`,
    name: `Gráfica ${style}`,
    kind: "graphic",
    style,
    x: 80,
    y: 120,
    width: 320,
    height: 320,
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
function makeDoc(layers: LayerData[]) {
  return {
    schemaVersion: 1 as const,
    id: "doc-p3-l3",
    type: "template" as const,
    name: "Prueba Paquete 3 Lote 3",
    source: null,
    revision: 1,
    updatedAt: "2026-12-26T00:00:00.000Z",
    width: 1280,
    height: 720,
    layers,
  };
}

test("progressRingGeometry calcula arco, porcentaje formateado, 0 %, 100 % y texto central", () => {
  const def = progressRingGeometry(makeGraphic("progressRing"));
  assert.equal(def.progress, 68.5);
  assert.equal(def.centerText, "68.5%");
  assert.ok(def.activePath.startsWith("M"));

  const custom = progressRingGeometry(makeGraphic("progressRing", {
    design: {
      progress: 85.5,
      chartDecimals: 1,
      chartPercentSpace: true,
      chartCenterSubtext: "brecha cerrada",
      arcThickness: 30,
      angle: 90,
      trackColor: "#e5dccd",
    },
  }));
  assert.equal(custom.centerText, "85.5\u00a0%");
  assert.equal(custom.centerSubtext, "brecha cerrada");
  assert.equal(custom.trackColor, "#e5dccd");

  assert.equal(progressRingGeometry(makeGraphic("progressRing", { design: { progress: 0 } })).activePath, "");
  const fullPath = progressRingGeometry(makeGraphic("progressRing", { design: { progress: 100 } })).activePath;
  assert.equal((fullPath.match(/A/g) ?? []).length, 2);
});

test("waffleChartGeometry dibuja exactamente 100 celdas de abajo arriba y leyenda con decimales", () => {
  const geo = waffleChartGeometry(makeGraphic("waffleChart", {
    width: 360,
    height: 400,
    design: {
      chartValues: [64.2, 35.8],
      chartLabels: ["Reconocidos", "Pendientes"],
      chartColors: ["#264c5e", "#b83a4b"],
      chartShowValues: true,
      chartDecimals: 1,
      chartPercentSpace: true,
      frameCut: 25,
    },
  }));
  assert.equal(geo.tiles.length, 100);
  // Llena de abajo hacia arriba: celda 0 está más abajo que celda 99.
  assert.ok(geo.tiles[0].y > geo.tiles[99].y);
  const seg0Count = geo.tiles.filter((t) => t.segmentIndex === 0).length;
  const seg1Count = geo.tiles.filter((t) => t.segmentIndex === 1).length;
  assert.equal(seg0Count, 64);
  assert.equal(seg1Count, 36);
  assert.equal(geo.legendItems.length, 2);
  assert.equal(geo.legendItems[0].text, "Reconocidos (64.2\u00a0%)");
  assert.equal(geo.legendItems[1].text, "Pendientes (35.8\u00a0%)");
});

test("documentSchema, patchBadgeDesign, paintedColors y catálogo mantienen paridad para progressRing y waffleChart", () => {
  assert.ok(documentContract().styles.includes("progressRing"));
  assert.ok(documentContract().styles.includes("waffleChart"));
  assert.ok(designSubSchemaOf("progressRing")?.fields.progress);
  assert.ok(designSubSchemaOf("waffleChart")?.fields.chartValues);

  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("progressRing", {
      design: {
        progress: 68.5,
        arcThickness: 24,
        chartCenterText: "68.5 %",
        chartCenterSubtext: "paridad",
        trackColor: "#e2e8f0",
      },
    }),
    makeGraphic("waffleChart", {
      id: "g-wf",
      design: {
        chartValues: [85.5, 14.5],
        chartLabels: ["Mujeres", "Hombres"],
        chartShowValues: true,
        chartShowLegend: true,
        chartLegendColor: "#1f2937",
      },
    }),
  ])).success, true);

  // Restricciones cruzadas entre ambos estilos.
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("progressRing", { design: { progress: 50, chartShowLegend: true } }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("waffleChart", { design: { chartValues: [50, 50], chartCenterText: "No" } }),
  ])).success, false);

  const ringToWaffle = patchBadgeDesign(
    makeGraphic("progressRing", { design: { progress: 70, chartCenterText: "70 %" } }),
    { style: "waffleChart" },
  );
  assert.equal(ringToWaffle?.chartCenterText, undefined);

  assert.ok(paintedColors(makeGraphic("progressRing", {
    design: { progress: 50, trackColor: "#cbd5e1" },
  })).includes("#cbd5e1"));
  assert.ok(paintedColors(makeGraphic("waffleChart", {
    design: { chartValues: [50, 50], chartLegendColor: "#475569" },
  })).includes("#475569"));
});
