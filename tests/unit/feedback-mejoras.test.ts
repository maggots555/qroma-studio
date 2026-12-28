import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { documentSchema, paletteSchema, type LayerData, type TemplateDocument } from "../../src/editor/model.ts";
import { bubbleTextEdgeWarnings, estimateFitFontSize } from "../../src/editor/bubbleTextEdgeWarning.ts";
import { cutoutContentOverflowWarnings } from "../../src/editor/cutoutOverflowWarning.ts";
import { shapeNotes } from "../../src/editor/shapeNotes.ts";
import {
  chartAffixMaxLength,
  chartDecimalsLimits,
  formatChartValue,
} from "../../src/editor/chartExtras.ts";
import { barChartGeometry, sparklineGeometry } from "../../src/editor/chartGeometry.ts";
import { estimateChartTextWidth } from "../../src/editor/chartRefLabel.ts";
import { chartInternalWarnings } from "../../src/editor/chartWarnings.ts";
import { compactCatalogSchema } from "../../src/editor/compactCatalog.ts";
import { isInfoWarning } from "../../src/editor/compactMeasurement.ts";
import { cutoutContentBounds, cutoutContentSpecOf, cutoutContentZones } from "../../src/editor/cutoutContentBox.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { subtleProximityWarnings } from "../../src/editor/proximityWarning.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import { layerContentBounds, layerContentZones } from "../../src/editor/shapeContentBox.ts";

/** Construye una capa mínima válida para las pruebas unitarias de las mejoras de feedback. */
function makeLayer(kind: LayerData["kind"], name: string, overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    kind,
    x: 40,
    y: 40,
    width: 300,
    height: 180,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#195e7c",
    ink: "#171c20",
    text: kind === "text" ? name : "",
    fontSize: 28,
    font: "Inter Variable",
    bold: false,
    align: "left",
    assetId: null,
    maskId: null,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    enhanced: false,
    reflection: false,
    editable: [],
    style: "plain",
    ...overrides,
  };
}

/** Envuelve una lista de capas en un documento v1 válido. */
function makeDoc(layers: LayerData[], width = 1080, height = 1350): TemplateDocument {
  return {
    schemaVersion: 1,
    id: "doc-feedback-mejoras",
    revision: 1,
    name: "Prueba mejoras feedback",
    width,
    height,
    type: "template",
    source: null,
    layers,
  };
}

test("Feedback 1: chartDecimals, chartPrefix y chartSuffix en formatChartValue, gráficas y validación", () => {
  // Decimales fijos y afijos científicos (incluyendo manejo limpio de signo con "+").
  assert.equal(formatChartValue(1.47, "number", { decimals: 2, prefix: "+", suffix: " °C" }), "+1.47 °C");
  assert.equal(formatChartValue(1.4, "number", { decimals: 2, prefix: "+" }), "+1.40");
  assert.equal(formatChartValue(-0.35, "number", { decimals: 2, prefix: "+", suffix: " °C" }), "-0.35 °C");
  assert.equal(formatChartValue(0, "number", { decimals: 1, prefix: "+", suffix: " °C" }), "0.0 °C");
  assert.equal(formatChartValue(84.4, "percent", { decimals: 1, prefix: "~" }), "~84.4%");
  assert.equal(formatChartValue(-15, "percent", { decimals: 0, prefix: "~" }), "~-15%");
  assert.equal(formatChartValue(1500, "currency", { decimals: 2 }), "$1.50k");
  assert.equal(formatChartValue(12500, "number", { decimals: 1 }), "12.5k");
  assert.equal(formatChartValue(Number.NaN, "number", { decimals: 2, prefix: "+", suffix: " °C" }), "0.00 °C");

  // Propagación en sparklineGeometry y barChartGeometry.
  const spark = makeLayer("graphic", "Tendencia térmica", {
    style: "sparkline",
    width: 600,
    height: 240,
    design: {
      chartValues: [0.45, 1.47],
      chartShowValues: true,
      chartDecimals: 2,
      chartPrefix: "+",
      chartSuffix: " °C",
    },
  });
  const sparkGeo = sparklineGeometry(spark);
  assert.equal(sparkGeo.points[0].valueText, "+0.45 °C");
  assert.equal(sparkGeo.points[1].valueText, "+1.47 °C");
  assert.equal(documentSchema.safeParse(makeDoc([spark])).success, true);

  // El margen lateral y la altura de etiqueta en pendientes se adaptan a prefijos/sufijos largos.
  const sparkPlain = makeLayer("graphic", "Tendencia simple", {
    style: "sparkline",
    width: 600,
    height: 240,
    design: { chartValues: [0.45, 1.47], chartShowValues: true },
  });
  assert.ok(sparkGeo.padX > sparklineGeometry(sparkPlain).padX, "padX debe crecer para centrar etiquetas extremas largas");
  const steepSpark = makeLayer("graphic", "Pendiente fuerte", {
    style: "sparkline",
    width: 800,
    height: 280,
    design: {
      chartValues: [0, 0.2, 1.5],
      chartShowValues: true,
      chartDecimals: 2,
      chartPrefix: "+",
      chartSuffix: " °C",
    },
  });
  const steepGeo = sparklineGeometry(steepSpark);
  const midGap = steepGeo.points[1].y - steepGeo.points[1].valueY;
  const endGap = steepGeo.points[2].y - steepGeo.points[2].valueY;
  assert.ok(midGap > endGap, "La etiqueta intermedia en subida debe elevarse para despejar la curva");

  const bars = makeLayer("graphic", "Barras precisas", {
    style: "barChart",
    width: 500,
    height: 240,
    design: {
      chartValues: [40.9, 34.3],
      chartShowValues: true,
      chartFormat: "percent",
      chartDecimals: 1,
    },
  });
  const barGeo = barChartGeometry(bars);
  assert.equal(barGeo.bars[0].valueText, "40.9%");
  assert.equal(barGeo.bars[1].valueText, "34.3%");
  assert.equal(documentSchema.safeParse(makeDoc([bars])).success, true);

  // Límites y rechazo en formas no gráficas.
  assert.equal(chartDecimalsLimits.min, 0);
  assert.equal(chartDecimalsLimits.max, 2);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeLayer("graphic", "Decimales fuera", { style: "barChart", design: { chartDecimals: 3 } }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeLayer("graphic", "Sufijo largo", {
      style: "barChart",
      design: { chartSuffix: "x".repeat(chartAffixMaxLength + 1) },
    }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeLayer("graphic", "Forma inválida", { style: "circle", design: { chartPrefix: "+" } }),
  ])).success, false);

  // Limpieza automática al cambiar de estilo y alias de texto en recetas.
  const cleaned = patchBadgeDesign(spark, { style: "circle" });
  assert.equal(cleaned?.chartDecimals, undefined);
  assert.equal(cleaned?.chartPrefix, undefined);
  assert.equal(cleaned?.chartSuffix, undefined);

  const normalized = normalizeRecipe({
    name: "Receta grafica precisa",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [{
      op: "add",
      kind: "graphic",
      name: "Curva",
      set: {
        style: "sparkline",
        chartValues: "0.45, 1.47",
        chartDecimals: "2",
        chartPrefix: "+",
        chartSuffix: " °C",
      },
    }],
  }) as {
    changes: Array<{
      op: string;
      set?: { design?: { chartDecimals?: number; chartPrefix?: string; chartSuffix?: string } };
    }>;
  };
  assert.equal(normalized.changes[0].op, "add");
  assert.equal(normalized.changes[0].set?.design?.chartDecimals, 2);
  assert.equal(normalized.changes[0].set?.design?.chartPrefix, "+");
  assert.equal(normalized.changes[0].set?.design?.chartSuffix, " °C");
});

test("Feedback 2: compactCatalogSchema extrae rangos numéricos reales de Zod en layerSet y operaciones", () => {
  const rawSchema = z.toJSONSchema(
    z.object({
      base: z.discriminatedUnion("type", [
        z.object({ type: z.literal("blank"), width: z.number().int().min(1).max(8192) }),
      ]),
      palette: z.object({ colors: z.array(z.string()), fonts: z.array(z.string()) }).nullable(),
      changes: z.array(
        z.discriminatedUnion("op", [
          z.object({
            op: z.literal("edit"),
            layer: z.string(),
            set: z.object({
              opacity: z.number().min(0).max(1).optional(),
              fontSize: z.number().positive().max(8192).optional(),
              design: z.object({
                density: z.number().int().min(1).max(60).optional(),
                tracking: z.number().min(0).max(30).optional(),
                leading: z.number().min(0.8).max(2.5).optional(),
                chartDecimals: z.number().int().min(0).max(2).optional(),
              }).optional(),
            }),
          }),
          z.object({
            op: z.literal("fit-container"),
            layer: z.string(),
            padding: z.number().min(0).max(400).optional(),
          }),
        ]),
      ),
    }),
  );

  const compact = compactCatalogSchema(rawSchema);
  // Los factores estándar 0..1 y cotas abiertas >0 se omiten para mantener ligero el catálogo compacto.
  assert.equal(compact.layerSet.ranges?.opacity, undefined);
  assert.equal(compact.layerSet.ranges?.fontSize, undefined);
  assert.equal(compact.layerSet.ranges?.density, "i:1..60");
  assert.equal(compact.layerSet.ranges?.tracking, "0..30");
  assert.equal(compact.layerSet.ranges?.leading, "0.8..2.5");
  assert.equal(compact.layerSet.ranges?.chartDecimals, "i:0..2");
  assert.equal(compact.operations["fit-container"]?.ranges?.padding, "0..400");
});

test("Feedback 3: CUTOUT_TEXT_PROXIMITY y DECORATION_OVERLAP detectan roces sutiles sin falsos positivos", () => {
  assert.equal(isInfoWarning({ code: "CUTOUT_TEXT_PROXIMITY" }), true);
  assert.equal(isInfoWarning({ code: "DECORATION_OVERLAP" }), true);

  // Caso real L7: pies de un garabato rozando una línea de fuentes debajo (2 px de cruce).
  const cutout = makeLayer("photo", "Garabato plantita", {
    assetId: "studio-garabato-monito-plantita",
    x: 76,
    y: 932,
    width: 238,
    height: 238,
  });
  const footerText = makeLayer("text", "Fuentes finales", {
    x: 72,
    y: 1168,
    width: 936,
    height: 34,
  });
  // Caso real de etiqueta intencional encima de una nota adhesiva (no debe avisar).
  const stickyNote = makeLayer("photo", "Nota amarilla", {
    assetId: "studio-nota-adhesiva",
    x: 600,
    y: 300,
    width: 300,
    height: 300,
  });
  const noteText = makeLayer("text", "Texto nota", {
    x: 640,
    y: 360,
    width: 220,
    height: 180,
  });
  // Caso real L2: flecha handArrow montada en el borde de dos tarjetas.
  const cardLeft = makeLayer("graphic", "Card antes", {
    style: "plain",
    x: 72,
    y: 890,
    width: 322,
    height: 252,
  });
  const cardRight = makeLayer("graphic", "Card ahora", {
    style: "plain",
    x: 418,
    y: 890,
    width: 322,
    height: 252,
  });
  const handArrow = makeLayer("graphic", "Flecha mano", {
    style: "handArrow",
    x: 384,
    y: 986,
    width: 44,
    height: 42,
  });
  // Flecha 100 % contenida dentro de una tarjeta (ícono interior, no debe avisar).
  const innerArrow = makeLayer("graphic", "Flecha interior", {
    style: "arrow",
    x: 120,
    y: 960,
    width: 40,
    height: 40,
  });

  const doc = makeDoc([cutout, footerText, stickyNote, noteText, cardLeft, cardRight, handArrow, innerArrow]);
  const measured = [
    { index: 0, name: cutout.name, kind: cutout.kind, bounds: { x: 76, y: 932, width: 238, height: 238 }, opaqueBounds: { x: 100, y: 950, width: 190, height: 220 } },
    { index: 1, name: footerText.name, kind: footerText.kind, bounds: { x: 72, y: 1168, width: 936, height: 34 }, text: { bounds: { x: 120, y: 1168, width: 840, height: 24 } } },
    { index: 2, name: stickyNote.name, kind: stickyNote.kind, bounds: { x: 600, y: 300, width: 300, height: 300 }, opaqueBounds: { x: 620, y: 320, width: 260, height: 260 } },
    { index: 3, name: noteText.name, kind: noteText.kind, bounds: { x: 640, y: 360, width: 220, height: 180 }, text: { bounds: { x: 660, y: 380, width: 180, height: 140 } } },
    { index: 4, name: cardLeft.name, kind: cardLeft.kind, bounds: { x: 72, y: 890, width: 322, height: 252 } },
    { index: 5, name: cardRight.name, kind: cardRight.kind, bounds: { x: 418, y: 890, width: 322, height: 252 } },
    { index: 6, name: handArrow.name, kind: handArrow.kind, bounds: { x: 384, y: 986, width: 44, height: 42 } },
    { index: 7, name: innerArrow.name, kind: innerArrow.kind, bounds: { x: 120, y: 960, width: 40, height: 40 } },
  ];

  const warnings = subtleProximityWarnings(doc, measured);
  const proximity = warnings.filter((w) => w.code === "CUTOUT_TEXT_PROXIMITY");
  assert.equal(proximity.length, 1);
  assert.equal(proximity[0].layer, "Fuentes finales");
  assert.equal(proximity[0].target, "Garabato plantita");
  assert.equal(proximity[0].axis, "vertical");
  assert.equal(proximity[0].gapPx, -2);
  assert.equal(proximity[0].suggestedShift.dy, 12);

  const decoWarns = warnings.filter((w) => w.code === "DECORATION_OVERLAP");
  assert.equal(decoWarns.length, 2);
  assert.equal(decoWarns.some((w) => w.target === "Card antes" && w.side === "right"), true);
  assert.equal(decoWarns.some((w) => w.target === "Card ahora" && w.side === "left"), true);
  assert.equal(decoWarns.some((w) => w.layer === "Flecha interior"), false);

  // Si TEXT_COVERED ya reportó el mismo par, no se duplica con CUTOUT_TEXT_PROXIMITY.
  const deduped = subtleProximityWarnings(doc, measured, [{ index: 1, coverIndex: 0 }]);
  assert.equal(deduped.some((w) => w.code === "CUTOUT_TEXT_PROXIMITY"), false);
});

test("Feedback 4: contentBox y contentZones en recortes con superficie escribible (respetando flip y zoom)", () => {
  // Fichas normalizadas presentes para los recortes principales.
  const signSpec = cutoutContentSpecOf("studio-garabato-alto-letrero");
  assert.ok(signSpec);
  const planSpec = cutoutContentSpecOf("studio-garabato-monito-plan");
  assert.ok(planSpec);
  const frameSpec = cutoutContentSpecOf("studio-marco-instantaneo");
  assert.ok(frameSpec?.contentZones?.window && frameSpec?.contentZones?.caption);

  const signLayer = makeLayer("photo", "Alto con letrero", {
    assetId: "studio-garabato-alto-letrero",
    x: 100,
    y: 200,
    width: 400,
    height: 400,
    fit: "contain",
    photoZoom: 1,
  });
  const signBox = cutoutContentBounds(signLayer);
  assert.ok(signBox);
  assert.ok(signBox.x > 220 && signBox.x < 245);
  assert.ok(signBox.y > 345 && signBox.y < 365);
  assert.ok(signBox.width > 125 && signBox.width < 145);
  assert.ok(layerContentBounds(signLayer), "layerContentBounds debe devolver el contentBox del recorte síncronamente");

  // Un flip horizontal en un marco instantáneo mantiene simetría y expone ambas zonas nombradas.
  const instantFrame = makeLayer("photo", "Marco instantáneo", {
    assetId: "studio-marco-instantaneo",
    x: 50,
    y: 50,
    width: 400,
    height: 400,
    fit: "contain",
    photoZoom: 1,
    design: { flip: true },
  });
  const zones = cutoutContentZones(instantFrame);
  assert.ok(zones?.window && zones?.caption);
  assert.ok(zones.caption.y > zones.window.y + zones.window.height);
  assert.ok(layerContentZones(instantFrame)?.caption);
});

test("Feedback 5: línea de referencia horizontal (chartRef*) y centrado exacto de etiquetas extremas en sparkline", () => {
  const spark = makeLayer("graphic", "Curva con umbral", {
    style: "sparkline",
    width: 800,
    height: 300,
    design: {
      chartValues: [0.45, 0.91, 1.47, 1.38],
      chartLabels: ["1980", "2010", "2024", "2025"],
      chartShowValues: true,
      chartDecimals: 2,
      chartPrefix: "+",
      chartSuffix: " °C",
      chartRefValue: 1.5,
      chartRefLabel: "Límite +1.5 °C",
      chartRefColor: "#dc2626",
    },
  });
  const sparkGeo = sparklineGeometry(spark);
  assert.ok(sparkGeo.refLine);
  assert.equal(sparkGeo.refLine.value, 1.5);
  assert.equal(sparkGeo.refLine.label, "Límite +1.5 °C");
  assert.equal(sparkGeo.refLine.color, "#dc2626");
  // Como refValue = 1.5 > max(values) = 1.47, la línea se dibuja exactamente en el techo de la escala (`padTop`).
  assert.ok(Math.abs(sparkGeo.refLine.y - sparkGeo.padTop) < 0.01);
  // Primera y última etiqueta quedan centradas exactamente sobre su nodo `pt.x`.
  const first = sparkGeo.points[0];
  const last = sparkGeo.points[sparkGeo.points.length - 1];
  assert.ok(Math.abs(first.textX + first.textWidth / 2 - first.x) < 0.01);
  assert.ok(Math.abs(last.textX + last.textWidth / 2 - last.x) < 0.01);
  assert.equal(documentSchema.safeParse(makeDoc([spark])).success, true);

  // barChart expande su escala vertical cuando chartRefValue supera el valor máximo de las barras.
  const bars = makeLayer("graphic", "Barras con meta", {
    style: "barChart",
    width: 500,
    height: 260,
    design: { chartValues: [20, 50], chartRefValue: 100, chartRefLabel: "Meta 100" },
  });
  const barGeo = barChartGeometry(bars);
  assert.ok(barGeo.refLine);
  assert.ok(barGeo.bars[1].height < barGeo.bars[1].trackHeight * 0.55, "50 contra meta 100 debe ocupar ~50 % del alto");
  assert.equal(documentSchema.safeParse(makeDoc([bars])).success, true);

  // Rechaza chartRef* en donutChart y lo limpia automáticamente al cambiar a otra forma.
  assert.equal(documentSchema.safeParse(makeDoc([
    makeLayer("graphic", "Dona inválida", { style: "donutChart", design: { chartRefValue: 10 } }),
  ])).success, false);
  const cleaned = patchBadgeDesign(spark, { style: "circle" });
  assert.equal(cleaned?.chartRefValue, undefined);
  assert.equal(cleaned?.chartRefLabel, undefined);
  assert.equal(cleaned?.chartRefColor, undefined);

  // Normaliza chartRefValue si llega como cadena numérica en una receta.
  const normalized = normalizeRecipe({
    name: "Umbral en receta",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [{
      op: "add",
      kind: "graphic",
      name: "Curva",
      set: { style: "sparkline", chartValues: "0.45, 1.47", chartRefValue: "1.5", chartRefLabel: "París" },
    }],
  }) as { changes: Array<{ set?: { design?: { chartRefValue?: number; chartRefLabel?: string } } }> };
  assert.equal(normalized.changes[0].set?.design?.chartRefValue, 1.5);
  assert.equal(normalized.changes[0].set?.design?.chartRefLabel, "París");

  // Caso real El Niño 2026: la pastilla no debe tapar "+0.94 °C" ni "+1.55 °C" y debe moverse al lado libre.
  const ninoSpark = makeLayer("graphic", "Aceleración Niño 3.4", {
    style: "sparkline",
    width: 856,
    height: 310,
    design: {
      chartValues: [0.03, 0.94, 1.55, 2.03, 2.52, 2.84, 3.25],
      chartLabels: ["Mar", "May", "Jun", "Jul", "Ago", "Sep", "Oct"],
      chartShowValues: true,
      chartDecimals: 2,
      chartPrefix: "+",
      chartSuffix: " °C",
      chartRefValue: 2.0,
      chartRefLabel: "Súper El Niño +2.0 °C",
      chartRefColor: "#f5c242",
    },
  });
  const ninoGeo = sparklineGeometry(ninoSpark);
  assert.ok(ninoGeo.refLine);
  const pill = ninoGeo.refLine;
  const valHeight = ninoGeo.valueFontSize * 1.2;
  for (const pt of ninoGeo.points) {
    const textW = Math.min(pt.textWidth, estimateChartTextWidth(pt.valueText, ninoGeo.valueFontSize, true));
    const valLeft = pt.x - textW / 2;
    const valRight = pt.x + textW / 2;
    const xOverlap = Math.min(pill.labelX + pill.pillWidth, valRight) - Math.max(pill.labelX, valLeft);
    const yOverlap = Math.min(pill.labelY + pill.pillHeight, pt.valueY + valHeight) - Math.max(pill.labelY, pt.valueY);
    assert.ok(xOverlap <= 0 || yOverlap <= 0, `La pastilla no debe tapar el valor "${pt.valueText}"`);
  }
  assert.deepEqual(chartInternalWarnings(makeDoc([ninoSpark])), []);
});

test("Pulido gráficas: ancho proporcional, despeje de valores en barChart y avisos internos de colisión", () => {
  // 1. El ancho estimado diferencia letras angostas y anchas en vez de usar un multiplicador fijo.
  assert.ok(estimateChartTextWidth("i l i .", 16) < estimateChartTextWidth("W M W %", 16));

  // 2. Caso real El Niño L4: `41%` sube sobre la línea del `50 %` y la pastilla elige el espacio libre derecho.
  const probBars = makeLayer("graphic", "Probabilidades El Niño", {
    style: "barChart",
    width: 856,
    height: 300,
    design: {
      chartValues: [100, 100, 100, 99, 85, 41, 16],
      chartLabels: ["NDJ", "DJF", "JFM", "FMA", "MAM", "AMJ", "MJJ"],
      chartShowValues: true,
      chartFormat: "percent",
      chartRefValue: 50,
      chartRefLabel: "Umbral 50 %",
      chartRefColor: "#0f2233",
    },
  });
  const probGeo = barChartGeometry(probBars);
  assert.ok(probGeo.refLine);
  const valH = probGeo.valueFontSize * 1.2;
  assert.ok(probGeo.bars[5].valueY + valH <= probGeo.refLine.y, "41% debe despejar la línea punteada del 50 %");
  assert.ok(probGeo.refLine.labelX > probBars.width * 0.5, "La pastilla debe aprovechar el hueco derecho sobre AMJ/MJJ");
  assert.ok(probGeo.refLine.labelY < probGeo.refLine.y, "La pastilla debe flotar sobre la línea en el espacio vacío");
  assert.deepEqual(chartInternalWarnings(makeDoc([probBars])), []);

  // 3. Clasificación de severidad de los nuevos códigos internos.
  assert.equal(isInfoWarning({ code: "CHART_REF_LABEL_OVERLAP" }), false);
  assert.equal(isInfoWarning({ code: "CHART_REF_LINE_VALUE_OVERLAP" }), true);
  assert.equal(isInfoWarning({ code: "CHART_VALUE_LABEL_OVERLAP" }), true);

  // 4. Gráfica intencionalmente apretada dispara CHART_VALUE_LABEL_OVERLAP; si además no hay altura libre, CHART_REF_LABEL_OVERLAP.
  const cramped = makeLayer("graphic", "Barras apretadas", {
    style: "barChart",
    width: 240,
    height: 150,
    design: {
      chartValues: [120, 120, 120, 120, 120],
      chartShowValues: true,
      chartFontSize: 28,
      chartPrefix: "+",
      chartSuffix: " °C",
      chartRefValue: 120,
      chartRefLabel: "Umbral máximo muy largo",
    },
  });
  const crampedWarns = chartInternalWarnings(makeDoc([cramped]));
  assert.equal(crampedWarns.some((w) => w.code === "CHART_VALUE_LABEL_OVERLAP" && w.severity === "info"), true);

  const noRoom = makeLayer("graphic", "Sin espacio pastilla", {
    style: "barChart",
    width: 240,
    height: 46,
    design: {
      chartValues: [100, 100, 100],
      chartShowValues: true,
      chartFontSize: 18,
      chartRefValue: 100,
      chartRefLabel: "Umbral máximo",
    },
  });
  const noRoomWarns = chartInternalWarnings(makeDoc([noRoom]));
  assert.equal(noRoomWarns.some((w) => w.code === "CHART_REF_LABEL_OVERLAP"), true);
});

test("Feedback 4: palette.fonts admite hasta 4 fuentes, connector documenta thickness y BUBBLE_TEXT_EDGE/CUTOUT sugieren fontSize", () => {
  // 1. Acuerdo de paleta acepta hasta 4 fuentes distintas (display + subtítulo + cuerpo + manuscrita/mono) y rechaza 5.
  assert.equal(
    paletteSchema.safeParse({
      colors: ["#f6efe2", "#161a1d"],
      fonts: ["Barlow Condensed", "Atkinson Hyperlegible Next", "IBM Plex Mono", "Caveat"],
    }).success,
    true,
  );
  assert.equal(
    paletteSchema.safeParse({
      colors: ["#f6efe2", "#161a1d"],
      fonts: ["Barlow Condensed", "Atkinson Hyperlegible Next", "IBM Plex Mono", "Caveat", "Arial"],
    }).success,
    false,
  );

  // 2. La nota del conector aclara thickness en píxeles en lugar de strokeWidth.
  assert.match(shapeNotes.connector, /thickness/i);
  assert.match(shapeNotes.connector, /no strokeWidth/i);

  // 3. BUBBLE_TEXT_EDGE detecta texto suelto fuera de contentBox en un globo sin marcar el que sí cabe.
  assert.equal(isInfoWarning({ code: "BUBBLE_TEXT_EDGE" }), true);
  const bubble = makeLayer("graphic", "Globo portada", {
    style: "speechBubble",
    x: 496,
    y: 808,
    width: 468,
    height: 230,
    design: { bubbleTailSide: "left", bubbleTailOffset: 52 },
  });
  const looseText = makeLayer("text", "Texto globo", {
    x: 548,
    y: 844,
    width: 392,
    height: 152,
    fontSize: 28,
    text: "Spoiler: no es un cerebro.",
  });
  const safeBox = { x: 564, y: 834, width: 374, height: 178 };
  const doc = makeDoc([bubble, looseText]);
  const edgeWarns = bubbleTextEdgeWarnings(doc, [
    { index: 0, name: bubble.name, kind: "graphic", bounds: { x: 496, y: 808, width: 468, height: 230 }, contentBox: safeBox },
    { index: 1, name: looseText.name, kind: "text", bounds: { x: 548, y: 844, width: 392, height: 152 }, text: { bounds: { x: 548, y: 844, width: 392, height: 152 }, fontSize: 28 } },
  ]);
  assert.equal(edgeWarns.length, 1);
  assert.equal(edgeWarns[0].code, "BUBBLE_TEXT_EDGE");
  assert.equal(edgeWarns[0].severity, "info");
  assert.equal(edgeWarns[0].target, bubble.name);
  assert.ok(edgeWarns[0].overflowPx.left >= 15);
  assert.equal(edgeWarns[0].recommendedFontSize, estimateFitFontSize({ x: 548, y: 844, width: 392, height: 152 }, 28, safeBox));

  // Texto correctamente contenido dentro de contentBox no emite BUBBLE_TEXT_EDGE.
  const okWarns = bubbleTextEdgeWarnings(doc, [
    { index: 0, name: bubble.name, kind: "graphic", bounds: { x: 496, y: 808, width: 468, height: 230 }, contentBox: safeBox },
    { index: 1, name: looseText.name, kind: "text", bounds: { x: 576, y: 850, width: 340, height: 130 }, text: { bounds: { x: 576, y: 850, width: 340, height: 130 }, fontSize: 24 } },
  ]);
  assert.equal(okWarns.length, 0);

  // 4. CUTOUT_CONTENT_OVERFLOW incluye recommendedFontSize para texto dentro de un recorte escribible.
  const planCutout = makeLayer("photo", "Garabato plan", {
    assetId: "studio-garabato-monito-plan",
    x: 656,
    y: 918,
    width: 360,
    height: 236,
  });
  const jsonText = makeLayer("text", "Texto JSON", {
    x: 750,
    y: 1020,
    width: 140,
    height: 44,
    fontSize: 22,
    text: "{ JSON }",
  });
  const cutoutSafe = { x: 787, y: 1036, width: 95, height: 35 };
  const cutoutWarns = cutoutContentOverflowWarnings(makeDoc([planCutout, jsonText]), [
    { index: 0, name: planCutout.name, kind: "photo", bounds: { x: 656, y: 918, width: 360, height: 236 }, contentBox: cutoutSafe, opaqueBounds: { x: 688, y: 972, width: 296, height: 128 } },
    { index: 1, name: jsonText.name, kind: "text", bounds: { x: 750, y: 1020, width: 140, height: 44 }, text: { bounds: { x: 750, y: 1020, width: 140, height: 44 }, fontSize: 22 } },
  ]);
  assert.equal(cutoutWarns.length, 1);
  assert.equal(cutoutWarns[0].code, "CUTOUT_CONTENT_OVERFLOW");
  assert.ok(cutoutWarns[0].recommendedFontSize !== undefined && cutoutWarns[0].recommendedFontSize < 22);
});
