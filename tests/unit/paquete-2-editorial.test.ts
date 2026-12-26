import assert from "node:assert/strict";
import test from "node:test";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { editorialPatterns } from "../../src/editor/editorialPatterns.ts";
import { halftoneShadowDots, halftoneShadowLayout } from "../../src/editor/halftoneShadow.ts";
import { acceptsHandDrawn, handDrawnRectPath, handDrawnSeed } from "../../src/editor/handDrawnBorder.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { choosePictogramCols, distributeIconCounts, pictogramChartGeometry } from "../../src/editor/pictogramChartGeometry.ts";
import { shapeShadowProps } from "../../src/editor/shapeShadow.ts";
import { sparklineGeometry } from "../../src/editor/chartGeometry.ts";
import { hasValidSparklineXValues, parseSparklineXValuesInput, sparklineNormalizedXs } from "../../src/editor/sparklineScale.ts";
import { stackedBarGeometry } from "../../src/editor/stackedBarGeometry.ts";
import { timelineGeometry, timelineWarnings } from "../../src/editor/timelineGeometry.ts";

/**
 * Pruebas unitarias de los cálculos puros y validaciones de contrato del Paquete 2:
 * `patPaperFiber`, sombra `halftone`, borde `handDrawn`, `timeline`, `stackedBar`,
 * `pictogramChart`, leyenda en `donutChart` y eje X proporcional en `sparkline`.
 */

test("Paquete 2 · patPaperFiber está registrado y es discreto en paleta cuando su opacidad es sutil", () => {
  const fiber = editorialPatterns.find((p) => p.id === "patPaperFiber");
  assert.ok(fiber, "patPaperFiber debe estar en editorialPatterns");
  assert.equal(fiber.group, "Tramas");

  const subtle = layer("graphic", "Fibra sutil", { style: "patPaperFiber", ink: "#123456", opacity: 0.2 });
  assert.deepEqual(paintedColors(subtle), []);

  const strong = layer("graphic", "Fibra intensa", { style: "patPaperFiber", ink: "#123456", opacity: 0.6 });
  assert.deepEqual(paintedColors(strong), ["#123456"]);
});

test("Paquete 2 · sombra halftone está en contrato, hace fallback a dura fuera de placas y genera puntos escalonados", () => {
  assert.ok(documentContract().design.shadowStyle.includes("halftone"));
  const fallback = shapeShadowProps(0.8, 300, 120, { x: 1, y: 1 }, "#141413", "halftone");
  assert.equal(fallback.shadowBlur, 0);
  assert.ok((fallback.shadowOffsetX ?? 0) > 0 && (fallback.shadowOffsetY ?? 0) > 0);
  assert.equal(fallback.shadowColor, "#141413");

  const layout = halftoneShadowLayout(0.7, 300, 120);
  assert.ok(layout !== null);
  assert.ok(layout.offsetX > 0 && layout.offsetY > 0 && layout.dotRadius > 0);
  const dots = halftoneShadowDots(300, 120, layout);
  assert.ok(dots.length > 20);
  // Verifica que todos los puntos sean deterministas y con coordenadas finitas.
  assert.deepEqual(dots, halftoneShadowDots(300, 120, layout));
  assert.ok(dots.every((dot) => Number.isFinite(dot.x) && Number.isFinite(dot.y)));

  // Densidad equilibrada entre chips pequeños (40 px) y tarjetas grandes (420 px).
  const chip = halftoneShadowLayout(0.6, 114, 40);
  const bigCard = halftoneShadowLayout(0.6, 968, 420);
  assert.ok(chip && bigCard);
  assert.ok(bigCard.step - chip.step <= 3, "La escala halftone debe ser armónica entre chips y tarjetas grandes");
});

test("Paquete 2 · borde handDrawn solo aplica a rectángulos/distintivos y es determinista por id", () => {
  assert.equal(acceptsHandDrawn({ kind: "graphic", style: "plain", assetId: null }), true);
  assert.equal(acceptsHandDrawn({ kind: "badge", style: "plain", assetId: null }), true);
  assert.equal(acceptsHandDrawn({ kind: "badge", style: "badgeSquare", assetId: null }), true);
  assert.equal(acceptsHandDrawn({ kind: "badge", style: "badgeOutline", assetId: null }), false);
  assert.equal(acceptsHandDrawn({ kind: "graphic", style: "circle", assetId: null }), false);

  assert.equal(handDrawnSeed("capa-a"), handDrawnSeed("capa-a"));
  assert.notEqual(handDrawnSeed("capa-a"), handDrawnSeed("capa-b"));

  const p1 = handDrawnRectPath(320, 120, 18, "card-1");
  const p2 = handDrawnRectPath(320, 120, 18, "card-1");
  const p3 = handDrawnRectPath(320, 120, 18, "card-2");
  assert.equal(p1, p2);
  assert.notEqual(p1, p3);
  assert.ok(p1.startsWith("M") && p1.endsWith("Z"));
});

test("Paquete 2 · sparklineNormalizedXs y sparklineGeometry respetan eje X proporcional", () => {
  const ys = [10, 40, 90];
  const xs = [2004, 2012, 2026];
  assert.equal(hasValidSparklineXValues(ys, xs), true);
  assert.equal(hasValidSparklineXValues(ys, [2004, 2004, 2026]), false);
  assert.equal(hasValidSparklineXValues(ys, [2004, 2012]), false);

  const norm = sparklineNormalizedXs(ys, xs);
  assert.equal(norm[0], 0);
  assert.ok(Math.abs(norm[1] - (8 / 22)) < 1e-6);
  assert.equal(norm[2], 1);

  assert.deepEqual(parseSparklineXValuesInput("2004, 2012, 2026", 3), { xValues: [2004, 2012, 2026] });
  assert.ok("error" in parseSparklineXValuesInput("2026, 2012, 2004", 3));
  assert.ok("error" in parseSparklineXValuesInput("2004, 2012", 3));

  const spark = layer("graphic", "Tendencia", {
    style: "sparkline",
    width: 400,
    height: 200,
    design: { chartValues: ys, chartXValues: xs, chartShowValues: true },
  });
  const geo = sparklineGeometry(spark);
  const ratio = (geo.points[1].x - geo.points[0].x) / (geo.points[2].x - geo.points[0].x);
  assert.ok(Math.abs(ratio - (8 / 22)) < 1e-3);
});

test("Paquete 2 · donutChart con chartShowLegend calcula leyenda y ajusta el anillo", () => {
  const withoutLegend = donutChartGeometry(layer("graphic", "Dona A", {
    style: "donutChart",
    width: 360,
    height: 360,
    design: { chartValues: [50, 30, 20], chartLabels: ["A", "B", "C"], chartShowValues: true },
  }));
  const withLegend = donutChartGeometry(layer("graphic", "Dona B", {
    style: "donutChart",
    width: 360,
    height: 360,
    design: {
      chartValues: [50, 30, 20],
      chartLabels: ["A", "B", "C"],
      chartShowValues: true,
      chartShowLegend: true,
      chartPercentSpace: true,
    },
  }));
  assert.equal(withoutLegend.legendItems.length, 0);
  assert.equal(withLegend.legendItems.length, 3);
  assert.ok(withLegend.legendItems[0].text.includes("50\u00a0%"));
  // La leyenda reemplaza etiquetas radiales externas (evita duplicados) y cabe bajo el anillo.
  assert.ok(withLegend.slices.every((slice) => slice.outsideText === ""));
  assert.ok(withLegend.cy < withoutLegend.cy);
  assert.ok(withLegend.legendItems[0].y > withLegend.cy + withLegend.outerRadius);
});

test("Paquete 2 · timeline calcula orientaciones, valida contrato y emite TIMELINE_TIGHT", () => {
  const doc = blank("Timeline", 1080, 1080, "#ffffff");
  const hTimeline = layer("graphic", "Cronologia", {
    style: "timeline",
    width: 900,
    height: 220,
    color: "#1b8a7e",
    design: {
      timelineOrientation: "horizontal",
      timelineItems: [
        { date: "2024", title: "Inicio", detail: "Idea", color: "#1b8a7e" },
        { date: "2025", title: "Piloto", color: "#f4b92e" },
        { date: "2026", title: "Publicación", color: "#e8453c" },
      ],
      chartFontSize: 16,
      chartLabelColor: "#1e293b",
    },
  });
  doc.layers.push(hTimeline);
  assert.equal(documentSchema.safeParse(doc).success, true);

  const geoH = timelineGeometry(hTimeline);
  assert.equal(geoH.nodes.length, 3);
  assert.equal(geoH.nodes[0].nodeY, geoH.nodes[1].nodeY);
  assert.equal(timelineWarnings(doc).length, 0);

  const tightDoc = blank("Timeline apretada", 1080, 1080, "#ffffff");
  tightDoc.layers.push(layer("graphic", "Apretada", {
    style: "timeline",
    width: 300,
    height: 180,
    design: {
      timelineOrientation: "horizontal",
      timelineItems: [
        { date: "1", title: "A" },
        { date: "2", title: "B" },
        { date: "3", title: "C" },
        { date: "4", title: "D" },
      ],
    },
  }));
  const warnings = timelineWarnings(tightDoc);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "TIMELINE_TIGHT");

  // Rechaza timelineItems en una forma distinta a timeline.
  const invalidDoc = blank("Invalida", 1080, 1080, "#ffffff");
  invalidDoc.layers.push(layer("graphic", "Rect", {
    style: "plain",
    design: { timelineItems: [{ date: "2024", title: "A" }, { date: "2025", title: "B" }] },
  }));
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);
});

test("Paquete 2 · stackedBar suma 100 %, soporta orientaciones y pictogramChart reparte íconos exactos", () => {
  const sbH = stackedBarGeometry(layer("graphic", "Barra apilada", {
    style: "stackedBar",
    width: 500,
    height: 100,
    color: "#1b8a7e",
    design: { chartValues: [3, 2, 1], chartLabels: ["A", "B", "C"], chartShowValues: true, chartPercentSpace: true },
  }));
  assert.equal(sbH.segments.reduce((s, seg) => s + seg.percent, 0), 100);
  assert.ok(Math.abs(sbH.segments.reduce((s, seg) => s + seg.width, 0) - 500) < 0.01);
  assert.equal(sbH.legendItems.length, 3);
  assert.ok(sbH.segments[0].percentText.includes("\u00a0%"));

  const sbV = stackedBarGeometry(layer("graphic", "Barra vertical", {
    style: "stackedBar",
    width: 120,
    height: 320,
    color: "#1b8a7e",
    design: { chartValues: [60, 40], chartOrientation: "vertical", chartShowValues: true },
  }));
  assert.equal(sbV.segments.reduce((s, seg) => s + seg.percent, 0), 100);
  assert.ok(Math.abs(sbV.segments.reduce((s, seg) => s + seg.height, 0) - 320) < 0.01);

  assert.deepEqual(distributeIconCounts([1, 1, 1], 10), [4, 3, 3]);
  const pic = pictogramChartGeometry(layer("graphic", "Pictograma", {
    style: "pictogramChart",
    width: 440,
    height: 220,
    color: "#e8453c",
    design: {
      chartValues: [70, 30],
      chartLabels: ["Sí", "No"],
      chartShowValues: true,
      density: 20,
      pictogramShape: "person",
    },
  }));
  assert.equal(pic.cells.length, 20);
  assert.deepEqual(pic.counts, [14, 6]);
  assert.equal(pic.legendItems.length, 2);

  // Contrato v1 rechaza chartXValues fuera de sparkline y pictogramShape fuera de pictogramChart.
  const badSpark = blank("Bad spark", 800, 800, "#ffffff");
  badSpark.layers.push(layer("graphic", "Bar", {
    style: "barChart",
    design: { chartValues: [10, 20], chartXValues: [1, 2] },
  }));
  assert.equal(documentSchema.safeParse(badSpark).success, false);

  const badPic = blank("Bad pic", 800, 800, "#ffffff");
  badPic.layers.push(layer("graphic", "Bar", {
    style: "barChart",
    design: { chartValues: [10, 20], pictogramShape: "star" },
  }));
  assert.equal(documentSchema.safeParse(badPic).success, false);

  // Huecos cerrados: chartXValues decreciente o de distinta longitud se rechazan en documentSchema.
  const decreasingX = blank("Dec X", 800, 800, "#ffffff");
  decreasingX.layers.push(layer("graphic", "Spark", {
    style: "sparkline",
    design: { chartValues: [10, 20, 30], chartXValues: [2026, 2012, 2004] },
  }));
  assert.equal(documentSchema.safeParse(decreasingX).success, false);

  const mismatchX = blank("Mismatch X", 800, 800, "#ffffff");
  mismatchX.layers.push(layer("graphic", "Spark", {
    style: "sparkline",
    design: { chartValues: [10, 20, 30], chartXValues: [2004, 2026] },
  }));
  assert.equal(documentSchema.safeParse(mismatchX).success, false);

  // handDrawn solo se acepta en rectángulos/distintivos compatibles.
  const badHand = blank("Bad hand", 800, 800, "#ffffff");
  badHand.layers.push(layer("graphic", "Circle", {
    style: "circle",
    design: { handDrawn: true },
  }));
  assert.equal(documentSchema.safeParse(badHand).success, false);

  // pictogramChart evita filas huérfanas (10x5 para 50, 5x2 para 10).
  assert.equal(choosePictogramCols(50, 380 / 216), 10);
  assert.equal(choosePictogramCols(10, 112 / 64), 5);

  // stackedBar vertical estrecha divide la leyenda en múltiples filas sin truncar.
  const narrowSb = stackedBarGeometry(layer("graphic", "Estrecha", {
    style: "stackedBar",
    width: 220,
    height: 300,
    color: "#1b8a7e",
    design: { chartValues: [50, 30, 20], chartLabels: ["Sector A", "Sector B", "Sector C"], chartOrientation: "vertical", chartShowValues: true },
  }));
  const distinctYs = new Set(narrowSb.legendItems.map((entry) => entry.y));
  assert.ok(distinctYs.size >= 2);
});
