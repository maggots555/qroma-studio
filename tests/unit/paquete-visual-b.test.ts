import assert from "node:assert/strict";
import test from "node:test";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { cardAccentBarFillProps, cardAccentBarGeometry } from "../../src/editor/cardAccentBar.ts";
import { chartLegendTextColor, extendedChartFieldError } from "../../src/editor/chartExtras.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { pictogramChartGeometry } from "../../src/editor/pictogramChartGeometry.ts";
import { presentationCoverPreset, presentationDataPreset, presentationProcessPreset } from "../../src/editor/presentationPresets.ts";
import { presets } from "../../src/editor/presets.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { stackedBarGeometry } from "../../src/editor/stackedBarGeometry.ts";
import { timelineGeometry } from "../../src/editor/timelineGeometry.ts";

/**
 * Pruebas unitarias del paquete visual B:
 * - B.1: franja de acento con degradado lineal (`accentBarEndColor`) en tarjetas `plain`.
 * - B.2: nodos numerados en `timeline` (`timelineNumbered`) y color de leyenda independiente (`chartLegendColor`).
 * - B.3: tres plantillas panorámicas 16:9 (1920×1080) en el catálogo oficial.
 */

test("B.1 · accentBarEndColor genera degradado en el eje correcto, valida tipo y entra en paleta", () => {
  const topCard = layer("graphic", "Card top", {
    style: "plain",
    x: 0,
    y: 0,
    width: 400,
    height: 200,
    design: { accentBarSide: "top", accentBarWidth: 6, accentBarColor: "#2dd4bf", accentBarEndColor: "#1f6391" },
  });
  const topBar = cardAccentBarGeometry(topCard, 400, 200);
  assert.ok(topBar);
  assert.equal(topBar.endColor, "#1f6391");
  const topFill = cardAccentBarFillProps(topBar);
  assert.deepEqual(topFill.fillLinearGradientEndPoint, { x: 400, y: 0 });
  assert.deepEqual(topFill.fillLinearGradientColorStops, [0, "#2dd4bf", 1, "#1f6391"]);

  const leftCard = layer("graphic", "Card left", {
    style: "plain",
    x: 0,
    y: 0,
    width: 400,
    height: 200,
    design: { accentBarSide: "left", accentBarWidth: 6, accentBarColor: "#f59e0b", accentBarEndColor: "#e11d48" },
  });
  const leftBar = cardAccentBarGeometry(leftCard, 400, 200);
  assert.ok(leftBar);
  assert.deepEqual(cardAccentBarFillProps(leftBar).fillLinearGradientEndPoint, { x: 0, y: 200 });

  // El color final forma parte de paintedColors para respetar el acuerdo visual.
  assert.ok(paintedColors(topCard).includes("#1f6391"));

  // foldDesignFields mueve accentBarEndColor desde set plano hacia set.design en recetas.
  const recipeSet: Record<string, unknown> = { accentBarSide: "top", accentBarEndColor: "#1f6391" };
  foldDesignFields(recipeSet);
  assert.equal((recipeSet.design as Record<string, unknown>).accentBarEndColor, "#1f6391");

  // Al cambiar de plain a otro estilo, se limpia accentBarEndColor para mantener válido el documento.
  const cleaned = patchBadgeDesign(topCard, { style: "circle" });
  assert.equal(cleaned?.accentBarEndColor, undefined);

  // documentSchema rechaza accentBarEndColor fuera de un rectángulo gráfico plain.
  const invalidDoc = blank("Inválido", 800, 600);
  invalidDoc.layers.push(layer("graphic", "Círculo", { style: "circle", width: 100, height: 100, design: { accentBarEndColor: "#2dd4bf" } }));
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);
});

test("B.2a · timelineNumbered amplía nodos y calcula contraste automático en las 3 disposiciones", () => {
  const baseItems = [
    { date: "1", title: "Inicio", color: "#0b1c2c" },
    { date: "2", title: "Medio", color: "#f8fafc" },
    { date: "3", title: "Fin", color: "#1f6391" },
  ];
  for (const [orientation, layout] of [["horizontal", "single"], ["horizontal", "alternate"], ["vertical", "single"]] as const) {
    const plain = layer("graphic", "TL plain", {
      style: "timeline",
      width: 900,
      height: 260,
      design: { timelineOrientation: orientation, timelineLayout: layout, timelineItems: baseItems },
    });
    const numbered = layer("graphic", "TL num", {
      style: "timeline",
      width: 900,
      height: 260,
      design: { timelineOrientation: orientation, timelineLayout: layout, timelineNumbered: true, timelineItems: baseItems },
    });
    const gPlain = timelineGeometry(plain);
    const gNum = timelineGeometry(numbered);
    assert.equal(gNum.numbered, true);
    assert.ok(gNum.nodeRadius > gPlain.nodeRadius);
    assert.ok(gNum.numberFontSize >= 10);
    // Nodo oscuro (#0b1c2c) lleva número blanco; nodo claro (#f8fafc) lleva número oscuro.
    assert.equal(gNum.nodes[0].numberColor, "#ffffff");
    assert.equal(gNum.nodes[1].numberColor, "#0f172a");
  }

  // documentSchema rechaza timelineNumbered en una forma distinta de timeline.
  const invalidDoc = blank("TL inválido", 800, 600);
  invalidDoc.layers.push(layer("graphic", "Barra", { style: "plain", width: 200, height: 80, design: { timelineNumbered: true } }));
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);
});

test("B.2b · chartLegendColor controla la leyenda exterior en donut, stackedBar y pictogramChart", () => {
  const stacked = layer("graphic", "Apilada", {
    style: "stackedBar",
    width: 600,
    height: 110,
    color: "#1f6391",
    design: {
      chartValues: [40, 60],
      chartLabels: ["A", "B"],
      chartShowValues: true,
      chartLabelColor: "#ffffff",
      chartLegendColor: "#0b1c2c",
    },
  });
  assert.equal(chartLegendTextColor(stacked), "#0b1c2c");
  const gStacked = stackedBarGeometry(stacked);
  assert.equal(gStacked.textColor, "#ffffff");
  assert.equal(gStacked.legendTextColor, "#0b1c2c");
  assert.ok(paintedColors(stacked).includes("#0b1c2c"));

  const donut = layer("graphic", "Dona", {
    style: "donutChart",
    width: 400,
    height: 400,
    color: "#1f6391",
    design: { chartValues: [50, 50], chartLabels: ["X", "Y"], chartShowLegend: true, chartLabelColor: "#111111", chartLegendColor: "#cbd5e1" },
  });
  const gDonut = donutChartGeometry(donut);
  assert.equal(gDonut.textColor, "#111111");
  assert.equal(gDonut.legendTextColor, "#cbd5e1");

  const pic = layer("graphic", "Pictograma", {
    style: "pictogramChart",
    width: 400,
    height: 240,
    color: "#1f6391",
    design: { chartValues: [30, 70], chartLabels: ["Sí", "No"], chartLabelColor: "#111111", chartLegendColor: "#e2e8f0" },
  });
  const gPic = pictogramChartGeometry(pic);
  assert.equal(gPic.legendTextColor, "#e2e8f0");

  // Sin chartLegendColor, hereda exactamente chartLabelColor.
  const inherited = layer("graphic", "Heredado", {
    style: "stackedBar",
    width: 400,
    height: 90,
    design: { chartValues: [50, 50], chartLabelColor: "#334155" },
  });
  assert.equal(chartLegendTextColor(inherited), "#334155");

  // Rechaza chartLegendColor en gráficas sin leyenda exterior.
  assert.ok(extendedChartFieldError("barChart", { chartLegendColor: "#0b1c2c" }));
  assert.ok(extendedChartFieldError("sparkline", { chartLegendColor: "#0b1c2c" }));
  assert.equal(extendedChartFieldError("donutChart", { chartLegendColor: "#0b1c2c" }), null);

  // Limpia chartLegendColor al cambiar de stackedBar a barChart.
  const cleaned = patchBadgeDesign(stacked, { style: "barChart" });
  assert.equal(cleaned?.chartLegendColor, undefined);
});

test("B.3 · las 3 plantillas widescreen 16:9 son válidas en documentSchema y están registradas en presets()", () => {
  const created = [
    presentationCoverPreset(),
    presentationDataPreset(),
    presentationProcessPreset(),
  ];
  const catalog = presets();
  for (const tpl of created) {
    assert.equal(tpl.width, 1920);
    assert.equal(tpl.height, 1080);
    const parsed = documentSchema.safeParse(tpl);
    assert.equal(parsed.success, true, `Plantilla ${tpl.id} inválida: ${parsed.success ? "" : JSON.stringify(parsed.error.issues)}`);
    assert.ok(catalog.some((entry) => entry.id === tpl.id), `Falta ${tpl.id} en presets()`);
  }
  assert.equal(new Set(catalog.map((entry) => entry.id)).size, catalog.length);
});
