import assert from "node:assert/strict";
import test from "node:test";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { acceptsCardAccentBar, cardAccentBarGeometry } from "../../src/editor/cardAccentBar.ts";
import { barChartGridAxisReserve, barChartGridTicks } from "../../src/editor/barChartGrid.ts";
import { barChartGeometry } from "../../src/editor/chartGeometry.ts";
import { horizontalBarChartGeometry } from "../../src/editor/horizontalBarChart.ts";
import { roundPolylinePoints } from "../../src/editor/connectorCorners.ts";
import { connectorLabelTightWarnings } from "../../src/editor/connectorLabelWarning.ts";
import { scaledConnector } from "../../src/editor/connectors.ts";
import { parametricGraphicFontRequests } from "../../src/editor/fonts.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { timelineGeometry } from "../../src/editor/timelineGeometry.ts";

/**
 * Pruebas unitarias de las 4 mejoras sutiles de acabado:
 * codos suavizados en `connector`, aviso `CONNECTOR_LABEL_TIGHT`, franja de acento en tarjetas `plain`
 * y `timeline` horizontal alternado.
 */

test("roundPolylinePoints suaviza vértices de elbow/chamfer y acota radio en tramos cortos", () => {
  const straight = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  assert.deepEqual(roundPolylinePoints(straight, 16), straight);

  const lShape = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  const sharp = roundPolylinePoints(lShape, 0);
  assert.deepEqual(sharp, lShape);

  const rounded = roundPolylinePoints(lShape, 24, 4);
  assert.ok(rounded.length > lShape.length, "Debe interpolar el vértice del codo");
  // Conserva los extremos exactos y recorta hacia adentro el vértice vivo (100, 0).
  assert.deepEqual(rounded[0], { x: 0, y: 0 });
  assert.deepEqual(rounded[rounded.length - 1], { x: 100, y: 100 });
  assert.equal(rounded.some((p) => p.x === 100 && p.y === 0), false);

  // Radio exagerado no debe salirse de la caja del codo (acotado al 45 % del tramo corto).
  const clamped = roundPolylinePoints(lShape, 200, 4);
  assert.ok(clamped.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100));

  // scaledConnector escala cornerRadius proporcionalmente.
  const conn = layer("graphic", "Codo", {
    style: "connector",
    connector: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, route: "elbow", cornerRadius: 12 },
  });
  assert.equal(scaledConnector(conn, 2)?.cornerRadius, 24);
});

test("connectorLabelTightWarnings detecta etiquetas que invaden extremos u obstáculos sin falsos positivos", () => {
  const doc = blank("Diagrama", 800, 400);
  const left = layer("graphic", "Redis", { x: 100, y: 100, width: 120, height: 80, style: "plain", color: "#0f172a" });
  const right = layer("graphic", "Celery", { x: 260, y: 100, width: 120, height: 80, style: "plain", color: "#0f766e" });
  const techBg = layer("graphic", "Grid", { x: 0, y: 0, width: 800, height: 400, style: "techGrid", ink: "#38bdf8", opacity: 0.1 });
  const conn = layer("graphic", "Flecha", {
    style: "connector",
    text: "QROMA_RENDER",
    connector: { start: { x: 1, y: 0.5, layerId: left.id }, end: { x: 0, y: 0.5, layerId: right.id } },
  });
  doc.layers.push(left, right, techBg, conn);

  const tightMeasured = [
    { index: 0, name: "Fondo", kind: "background" as const, bounds: { x: 0, y: 0, width: 800, height: 400 } },
    { index: 1, name: "Redis", kind: "graphic" as const, bounds: { x: 100, y: 100, width: 120, height: 80 } },
    { index: 2, name: "Celery", kind: "graphic" as const, bounds: { x: 260, y: 100, width: 120, height: 80 } },
    { index: 3, name: "Grid", kind: "graphic" as const, bounds: { x: 0, y: 0, width: 800, height: 400 } },
    {
      index: 4,
      name: "Flecha",
      kind: "graphic" as const,
      bounds: { x: 220, y: 128, width: 40, height: 24 },
      connector: { label: { text: "QROMA_RENDER", bounds: { x: 195, y: 128, width: 90, height: 24 } } },
    },
  ];
  const warnings = connectorLabelTightWarnings(doc, tightMeasured);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((w) => w.code === "CONNECTOR_LABEL_TIGHT" && w.severity === "info" && w.relation === "endpoint"));

  // Con una pastilla compacta que cabe en el hueco libre (220..260), no hay falsos positivos.
  const okMeasured = tightMeasured.map((entry) =>
    entry.index === 4
      ? { ...entry, connector: { label: { text: "OK", bounds: { x: 228, y: 128, width: 24, height: 24 } } } }
      : entry,
  );
  assert.deepEqual(connectorLabelTightWarnings(doc, okMeasured), []);
});

test("cardAccentBarGeometry calcula la franja en un solo borde y respeta contrato y paleta", () => {
  const card = layer("graphic", "Tarjeta", {
    style: "plain",
    width: 300,
    height: 160,
    color: "#ffffff",
    design: { accentBarSide: "left", accentBarWidth: 6, accentBarColor: "#2563eb", cornerRadius: 16 },
  });
  assert.equal(acceptsCardAccentBar(card), true);
  assert.deepEqual(cardAccentBarGeometry(card, 300, 160, 0), {
    side: "left",
    x: 0,
    y: 0,
    width: 6,
    height: 160,
    color: "#2563eb",
  });
  assert.ok(paintedColors(card).includes("#2563eb"));

  // No aplica en formas distintas de `plain`.
  const circle = { ...card, style: "circle" as const };
  assert.equal(acceptsCardAccentBar(circle), false);
  assert.equal(cardAccentBarGeometry(circle, 300, 160), null);

  // `foldDesignFields` pliega los 3 campos desde `set` hacia `set.design`.
  const rawSet: Record<string, unknown> = { style: "plain", accentBarSide: "top", accentBarWidth: 5, accentBarColor: "#0f766e" };
  foldDesignFields(rawSet);
  const folded = rawSet.design as Record<string, unknown>;
  assert.equal(folded.accentBarSide, "top");
  assert.equal(folded.accentBarWidth, 5);
  assert.equal(folded.accentBarColor, "#0f766e");
});

test("timeline horizontal alternado separa hitos arriba y abajo y amplia slotSize", () => {
  const items = [
    { date: "F0", title: "Origen" },
    { date: "F1", title: "Ingreso" },
    { date: "F2", title: "Cotización" },
    { date: "F3", title: "Piezas" },
    { date: "F4", title: "Reparación" },
    { date: "F5", title: "Entrega" },
  ];
  const single = timelineGeometry(layer("graphic", "TL", {
    style: "timeline", width: 960, height: 260, color: "#2563eb",
    design: { timelineItems: items, timelineOrientation: "horizontal" },
  }));
  const alt = timelineGeometry(layer("graphic", "TL Alt", {
    style: "timeline", width: 960, height: 260, color: "#2563eb",
    design: { timelineItems: items, timelineOrientation: "horizontal", timelineLayout: "alternate" },
  }));
  assert.equal(alt.layout, "alternate");
  assert.ok(alt.slotSize > single.slotSize * 1.35);
  assert.equal(alt.nodes[0].side, "above");
  assert.equal(alt.nodes[1].side, "below");
  assert.ok(alt.nodes[0].textY < alt.nodes[0].nodeY);
  assert.ok(alt.nodes[1].textY > alt.nodes[1].nodeY);
  assert.ok(alt.nodes.every((n) => n.tickPoints !== undefined));
  // Cada bloque de texto debe quedar centrado sobre su punto/guía vertical sin desbordar ni chocar en su mismo lado.
  assert.ok(alt.nodes.every((n) => Math.abs(n.textX + n.textWidth / 2 - n.nodeX) < 0.5));
  for (let i = 0; i + 2 < alt.nodes.length; i += 1) {
    assert.ok(alt.nodes[i + 2].textX >= alt.nodes[i].textX + alt.nodes[i].textWidth);
  }

  // Rechaza `timelineLayout` fuera de `style: "timeline"`.
  const bad = blank("Malo", 800, 600);
  bad.layers.push(layer("graphic", "No timeline", { style: "plain", design: { timelineLayout: "alternate" } }));
  assert.equal(documentSchema.safeParse(bad).success, false);
});

test("parametricGraphicFontRequests incluye timeline, connector, dimensionLine y gráficas con texto", () => {
  const doc = blank("Fuentes paramétricas", 1200, 700);
  const tl = layer("graphic", "TL", {
    style: "timeline",
    font: "Inter Variable",
    design: { timelineItems: [{ date: "F1", title: "Inicio" }, { date: "F2", title: "Fin" }] },
  });
  const connLabeled = layer("graphic", "Conn L", {
    style: "connector",
    font: "IBM Plex Mono",
    text: "TLS",
    bold: true,
    connector: { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } },
  });
  const connEmpty = layer("graphic", "Conn E", {
    style: "connector",
    font: "Fraunces",
    text: "   ",
    connector: { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } },
  });
  const dimLabeled = layer("graphic", "Dim L", {
    style: "dimensionLine",
    font: "Barlow Condensed",
    text: "145 mm",
    bold: false,
  });
  const chartValues = layer("graphic", "Bar", {
    style: "barChart",
    font: "Montserrat",
    design: { chartValues: [10, 20, 30], chartShowValues: true },
  });
  const sparkRefOnly = layer("graphic", "Spark", {
    style: "sparkline",
    font: "Lora",
    design: { chartValues: [1, 3, 2], chartRefValue: 2, chartRefLabel: "Meta" },
  });
  const hiddenTl = layer("graphic", "Hidden TL", {
    style: "timeline",
    font: "Caveat",
    visible: false,
    design: { timelineItems: [{ date: "A", title: "X" }, { date: "B", title: "Y" }] },
  });
  doc.layers.push(tl, connLabeled, connEmpty, dimLabeled, chartValues, sparkRefOnly, hiddenTl);

  const reqs = parametricGraphicFontRequests(doc);
  const families = new Set(reqs.map((r) => r.font));
  assert.ok(families.has("Inter Variable"), "Debe cargar la fuente del timeline");
  assert.ok(families.has("IBM Plex Mono"), "Debe cargar la fuente de la etiqueta del conector");
  assert.ok(families.has("Barlow Condensed"), "Debe cargar la fuente de la cota dimensionLine");
  assert.ok(families.has("Montserrat"), "Debe cargar la fuente de barChart con valores");
  assert.ok(families.has("Lora"), "Debe cargar la fuente de sparkline con chartRefLabel");
  assert.equal(families.has("Fraunces"), false, "No debe cargar conector sin etiqueta");
  assert.equal(families.has("Caveat"), false, "No debe cargar capas ocultas");

  const connReq = reqs.find((r) => r.font === "IBM Plex Mono");
  assert.equal(connReq?.bold, true);
  assert.equal(reqs.filter((r) => r.font === "Inter Variable").length, 2, "Timeline requiere regular y negrita");
});

test("validateCardAccentBar rechaza accentBar* fuera de plain sin imagen y patchBadgeDesign los limpia al cambiar estilo", () => {
  const valid = blank("Valido", 800, 600);
  valid.layers.push(layer("graphic", "Card", {
    style: "plain",
    design: { accentBarSide: "left", accentBarWidth: 6, accentBarColor: "#2563eb" },
  }));
  assert.equal(documentSchema.safeParse(valid).success, true);

  for (const design of [
    { accentBarSide: "left" as const },
    { accentBarWidth: 6 },
    { accentBarColor: "#2563eb" },
  ]) {
    const circle = blank("Circle", 800, 600);
    circle.layers.push(layer("graphic", "No plain", { style: "circle", design }));
    assert.equal(documentSchema.safeParse(circle).success, false, `Debe rechazar ${Object.keys(design)[0]} en circle`);
  }

  const withAsset = blank("WithAsset", 800, 600);
  withAsset.layers.push(layer("graphic", "Img", {
    style: "plain",
    assetId: "asset-123",
    design: { accentBarSide: "top" },
  }));
  assert.equal(documentSchema.safeParse(withAsset).success, false, "Debe rechazar accentBarSide con imagen");

  // Al cambiar una tarjeta `plain` con franja a `circle`, patchBadgeDesign limpia los tres campos.
  const card = valid.layers[1];
  const cleaned = patchBadgeDesign(card, { style: "circle" });
  assert.equal(cleaned?.accentBarSide, undefined);
  assert.equal(cleaned?.accentBarWidth, undefined);
  assert.equal(cleaned?.accentBarColor, undefined);
});

test("chartShowGridLabels calcula marcas formateadas, reserva márgenes sin solape y valida contrato", () => {
  // Respeta formato numérico, moneda, porcentaje y espacio editorial.
  const currencyTicks = barChartGridTicks(1000, "currency", { decimals: 0 });
  assert.deepEqual(currencyTicks.map((t) => t.label), ["$250", "$500", "$750", "$1k"]);
  const pctTicks = barChartGridTicks(100, "percent", { percentSpace: true });
  assert.deepEqual(pctTicks.map((t) => t.label), ["25\u00a0%", "50\u00a0%", "75\u00a0%", "100\u00a0%"]);

  const offAxis = barChartGridAxisReserve({
    showLabels: false, scaleMax: 100, format: "number", orientation: "vertical",
    width: 500, height: 260, measureWidth: (t, s) => t.length * s * 0.6,
  });
  assert.equal(offAxis.leftPad, 0);
  assert.equal(offAxis.bottomBand, 0);

  // En vertical reserva carril izquierdo y mantiene todas las barras dentro de [plotX, width].
  const baseV = layer("graphic", "V", {
    style: "barChart", width: 600, height: 260, font: "Montserrat",
    design: { chartValues: [20, 50, 80], chartShowGrid: true },
  });
  const labeledV = layer("graphic", "VL", {
    style: "barChart", width: 600, height: 260, font: "Montserrat",
    design: { chartValues: [20, 50, 80], chartShowGrid: true, chartShowGridLabels: true, chartFormat: "currency" },
  });
  const geoBaseV = barChartGeometry(baseV);
  const geoLabeledV = barChartGeometry(labeledV);
  assert.equal(geoBaseV.plotX, 0);
  assert.ok(geoLabeledV.plotX >= 24);
  assert.ok(geoLabeledV.plotWidth < geoBaseV.plotWidth);
  assert.ok(geoLabeledV.bars.every((bar) => bar.x >= geoLabeledV.plotX && bar.x + bar.width <= 600.01));

  // En horizontal reserva banda inferior sin solapar filas.
  const baseH = layer("graphic", "H", {
    style: "barChart", width: 600, height: 260, font: "Inter Variable",
    design: { chartValues: [20, 50, 80], chartOrientation: "horizontal", chartShowGrid: true },
  });
  const labeledH = layer("graphic", "HL", {
    style: "barChart", width: 600, height: 260, font: "Inter Variable",
    design: { chartValues: [20, 50, 80], chartOrientation: "horizontal", chartShowGrid: true, chartShowGridLabels: true },
  });
  const geoBaseH = horizontalBarChartGeometry(baseH);
  const geoLabeledH = horizontalBarChartGeometry(labeledH);
  assert.ok(geoLabeledH.bottomPad > geoBaseH.bottomPad);
  assert.ok(geoLabeledH.plotHeight < geoBaseH.plotHeight);

  // Carga fuente real aunque la gráfica no tenga chartLabels ni chartShowValues.
  const fontDoc = blank("Solo escala", 800, 400);
  fontDoc.layers.push(layer("graphic", "SoloScale", {
    style: "barChart", font: "Montserrat",
    design: { chartValues: [10, 40, 80], chartShowGridLabels: true },
  }));
  assert.ok(parametricGraphicFontRequests(fontDoc).some((r) => r.font === "Montserrat"));

  // Rechaza chartShowGridLabels fuera de barChart.
  const badSpark = blank("BadSpark", 800, 400);
  badSpark.layers.push(layer("graphic", "Spark", {
    style: "sparkline", design: { chartValues: [1, 2, 3], chartShowGridLabels: true },
  }));
  assert.equal(documentSchema.safeParse(badSpark).success, false);

  // foldDesignFields pliega chartShowGridLabels desde set hacia set.design.
  const rawSet: Record<string, unknown> = { style: "barChart", chartShowGridLabels: true };
  foldDesignFields(rawSet);
  assert.equal((rawSet.design as Record<string, unknown>).chartShowGridLabels, true);
});
