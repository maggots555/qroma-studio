import assert from "node:assert/strict";
import test from "node:test";
import { acceptsChartAxisTitles, chartAxisTitlesLayout } from "../../src/editor/chartAxisTitles";
import { chartItemWithoutFootnote } from "../../src/editor/chartFootnote";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { acceptsHandDrawn, handDrawnSpeechBubblePath } from "../../src/editor/handDrawnBorder";
import { arrangeLayerPositions } from "../../src/editor/layerLayout";
import { blank, documentSchema, layer } from "../../src/editor/model";

test("Paquete 5 · chartXTitle y chartYTitle reservan espacio, validan contrato v1 y se sincronizan con medición", () => {
  const spark = layer("graphic", "Curva caída", {
    style: "sparkline",
    x: 80,
    y: 420,
    width: 860,
    height: 460,
    ink: "#16121a",
    design: {
      chartValues: [15, 45, 100, 18],
      chartXTitle: "el peso de la máscara →",
      chartYTitle: "Desgaste (%)",
      chartFootnote: "* Gráfica ilustrativa.",
    },
  });
  assert.equal(acceptsChartAxisTitles(spark), true);
  assert.equal(acceptsChartAxisTitles(layer("graphic", "Dona", { style: "donutChart" })), false);

  const axis = chartAxisTitlesLayout(spark, 420);
  assert.ok(axis && axis.xTitle && axis.yTitle);
  assert.ok(axis.offsetX > 0 && axis.innerWidth < spark.width && axis.innerHeight < 420);

  // El helper compartido con las auditorías reduce tanto ancho como alto cuando hay títulos de eje + nota al pie.
  const innerItem = chartItemWithoutFootnote(spark);
  assert.ok(innerItem.width < spark.width);
  assert.ok(innerItem.height < spark.height);

  // Contrato v1: acepta en sparkline y rechaza en donutChart.
  const validDoc = blank("Ejes válidos", 1080, 1350, "#f5eee1");
  validDoc.layers.push(spark);
  assert.equal(documentSchema.safeParse(validDoc).success, true);

  const invalidDoc = blank("Ejes inválidos", 1080, 1350, "#f5eee1");
  invalidDoc.layers.push(layer("graphic", "Dona", { style: "donutChart", design: { chartXTitle: "No aplica" } }));
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);

  // Cambiar de sparkline a donutChart limpia chartXTitle y chartYTitle.
  const switched = patchBadgeDesign(spark, { style: "donutChart" });
  assert.equal(switched?.chartXTitle, undefined);
  assert.equal(switched?.chartYTitle, undefined);
});

test("Paquete 5 · handDrawn funciona en speechBubble respetando los 5 lados de cola de forma determinista", () => {
  const bubble = layer("graphic", "Globo cómic", {
    style: "speechBubble",
    x: 410,
    y: 920,
    width: 600,
    height: 230,
    design: {
      handDrawn: true,
      bubbleTailSide: "left",
      bubbleTailOffset: 52,
      badgeBorderWidth: 4,
      badgeBorderColor: "#16121a",
    },
  });
  assert.equal(acceptsHandDrawn(bubble), true);

  const validDoc = blank("Globo handDrawn", 1080, 1350, "#4361ee");
  validDoc.layers.push(bubble);
  assert.equal(documentSchema.safeParse(validDoc).success, true);

  for (const side of ["bottom", "top", "left", "right", "none"] as const) {
    const p1 = handDrawnSpeechBubblePath(600, 230, { bubbleTailSide: side, bubbleTailOffset: 50 }, 2, "globo-1");
    const p2 = handDrawnSpeechBubblePath(600, 230, { bubbleTailSide: side, bubbleTailOffset: 50 }, 2, "globo-1");
    assert.equal(p1, p2, `El trazo handDrawn debe ser determinista para side=${side}`);
    assert.ok(p1.startsWith("M") && p1.endsWith("Z"));
  }
});

test("Paquete 5 · stack apila capas en orden con gap fijo y alineación perpendicular", () => {
  const a = layer("graphic", "Bloque A", { x: 100, y: 120, width: 400, height: 80 });
  const b = layer("graphic", "Bloque B", { x: 250, y: 40, width: 200, height: 100 });
  const c = layer("graphic", "Bloque C", { x: 50, y: 500, width: 300, height: 60 });

  // Apilado vertical con gap=24 y alineación centrada (0.5) respecto a la primera capa A (centro X = 300).
  const stackedY = arrangeLayerPositions([a, b, c], { kind: "stack", axis: "y", gap: 24, align: 0.5 });
  assert.deepEqual(stackedY, [
    { id: a.id, x: 100, y: 120 },
    { id: b.id, x: 200, y: 224 }, // 120 + 80 + 24; centro X = 300 -> x = 300 - 100 = 200
    { id: c.id, x: 150, y: 348 }, // 224 + 100 + 24; centro X = 300 -> x = 300 - 150 = 150
  ]);

  // Apilado horizontal con gap=20 y alineación al inicio (0) respecto a A (y = 120).
  const stackedX = arrangeLayerPositions([a, b], { kind: "stack", axis: "x", gap: 20, align: 0 });
  assert.deepEqual(stackedX, [
    { id: a.id, x: 100, y: 120 },
    { id: b.id, x: 520, y: 120 }, // 100 + 400 + 20
  ]);
});
