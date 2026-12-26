import assert from "node:assert/strict";
import test from "node:test";
import { isInfoWarning, orderMeasurementReport } from "../../src/editor/compactMeasurement.ts";
import { connectorCrossingWarnings } from "../../src/editor/connectorClearance.ts";
import { buildConnectorObstacles } from "../../src/editor/connectorGeometryCheck.ts";
import { blank, layer, type LayerData } from "../../src/editor/model.ts";
import { paintedColors, paletteWarnings } from "../../src/editor/paletteAgreement.ts";
import { shapeNotes } from "../../src/editor/shapeNotes.ts";
import { unknownStyleWarnings } from "../../src/editor/styleKindWarning.ts";

/**
 * Pruebas unitarias del paquete de diagnóstico del motor surgido de la presentación de 12 láminas:
 * - aviso accionable `UNKNOWN_STYLE` (`graphic` vs. `logo`, typos, capas ocultas y orden de severidad);
 * - exclusión del contenedor padre común en `CONNECTOR_CROSSING` conservando obstáculos hermanos;
 * - omisión de la sombra negra neutra implícita (`#000000`) en `photoShadowColor` para paleta;
 * - aclaraciones prácticas en `shapeNotes` para globos, `stackedBar` y `table`.
 */

test("unknownStyleWarnings detecta estilos cruzados entre kind/style y sugiere expectedKind", () => {
  const doc = blank("Prueba UNKNOWN_STYLE", 1280, 720);
  doc.layers.push(
    layer("graphic", "Escudo mal puesto", { style: "brandShield", x: 100, y: 100, width: 80, height: 80 }),
    layer("graphic", "Enlace mal puesto", { style: "brandLink", x: 220, y: 100, width: 60, height: 60 }),
    layer("badge", "Polaroid mal puesto", { style: "photoPolaroid", x: 340, y: 100, width: 120, height: 140 }),
    layer("graphic", "Estilo inventado", { style: "noExisteForma" as LayerData["style"], x: 500, y: 100, width: 80, height: 80 }),
    // Casos válidos: no deben emitir avisos.
    layer("logo", "Escudo correcto", { style: "brandShield", x: 100, y: 260, width: 80, height: 80 }),
    layer("graphic", "Rectángulo simple", { style: "plain", x: 220, y: 260, width: 120, height: 80 }),
    // Capa oculta o transparente: tampoco debe avisar.
    layer("graphic", "Oculta mal puesta", { style: "brandBolt", visible: false, x: 380, y: 260, width: 60, height: 60 }),
    layer("graphic", "Invisible mal puesta", { style: "brandChip", opacity: 0, x: 460, y: 260, width: 60, height: 60 }),
  );

  const warnings = unknownStyleWarnings(doc);
  assert.equal(warnings.length, 4);

  assert.equal(warnings[0].code, "UNKNOWN_STYLE");
  assert.equal(warnings[0].layer, "Escudo mal puesto");
  assert.equal(warnings[0].kind, "graphic");
  assert.equal(warnings[0].style, "brandShield");
  assert.equal(warnings[0].expectedKind, "logo");
  assert.match(warnings[0].hint, /logo/);

  assert.equal(warnings[1].expectedKind, "logo");
  assert.equal(warnings[2].expectedKind, "photo");
  assert.equal(warnings[3].expectedKind, undefined);
  assert.match(warnings[3].hint, /qroma_catalogo/);

  // Es un aviso crítico accionable: nunca se clasifica como info y aparece antes de PALETTE_COLOR.
  assert.equal(isInfoWarning(warnings[0]), false);
  const ordered = orderMeasurementReport({
    warnings: [{ code: "PALETTE_COLOR", severity: "info", layer: "Rectángulo simple", index: 6, value: "#123456" }, warnings[0]],
  });
  assert.equal(ordered.warnings[0].code, "UNKNOWN_STYLE");
});

test("buildConnectorObstacles ignora el contenedor común de ambos extremos pero vigila hermanos intermedios", () => {
  const doc = blank("Diagrama anidado", 1920, 1080);
  const parentCard = layer("graphic", "Tarjeta padre", { id: "parent", style: "plain", x: 100, y: 200, width: 900, height: 400 });
  const stepA = layer("graphic", "Paso A", { id: "step-a", style: "plain", x: 140, y: 320, width: 180, height: 120 });
  const stepB = layer("graphic", "Paso B", { id: "step-b", style: "plain", x: 420, y: 320, width: 180, height: 120 });
  const siblingBlocker = layer("graphic", "Bloque intermedio", { id: "mid", style: "plain", x: 340, y: 310, width: 60, height: 140 });
  const arrowClean = layer("graphic", "Flecha limpia", {
    id: "conn-clean",
    style: "connector",
    x: 320,
    y: 360,
    width: 100,
    height: 40,
    connector: {
      start: { x: 1, y: 0.5, layerId: "step-a" },
      end: { x: 0, y: 0.5, layerId: "step-b" },
      route: "straight",
      thickness: 3,
    },
  });

  // Sin obstáculo intermedio: la tarjeta padre común no debe disparar CONNECTOR_CROSSING.
  doc.layers.push(parentCard, stepA, stepB, arrowClean);
  const obstaclesClean = buildConnectorObstacles(arrowClean, doc.layers, doc.width, doc.height);
  assert.equal(obstaclesClean.some((entry) => entry.id === "parent"), false);
  const measuredClean = doc.layers.map((item, index) => ({
    index,
    name: item.name,
    kind: item.kind,
    bounds: { x: item.x, y: item.y, width: item.width, height: item.height },
  }));
  assert.deepEqual(connectorCrossingWarnings(doc, measuredClean), []);

  // Con un hermano intermedio dentro de la misma tarjeta padre: sí debe detectarse el cruce.
  doc.layers.push(siblingBlocker);
  const measuredBlocked = doc.layers.map((item, index) => ({
    index,
    name: item.name,
    kind: item.kind,
    bounds: { x: item.x, y: item.y, width: item.width, height: item.height },
  }));
  const warnings = connectorCrossingWarnings(doc, measuredBlocked);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].crossed, "Bloque intermedio");
  assert.equal(warnings[0].relation, "obstacle");
});

test("paletteWarnings omite photoShadowColor neutro #000000 pero vigila sombras tintadas", () => {
  const doc = blank("Prueba sombras foto", 1080, 1080);
  doc.palette = { colors: ["#0b1c2c", "#ffffff"], fonts: ["Inter Variable"] };

  const neutralShadowPhoto = layer("photo", "Foto sombra negra", {
    assetId: "studio-laptop",
    x: 100,
    y: 100,
    width: 300,
    height: 200,
    design: { photoShadowOpacity: 0.3, photoShadowColor: "#000000" },
  });
  const tintedShadowPhoto = layer("photo", "Foto sombra coral", {
    assetId: "studio-laptop",
    x: 450,
    y: 100,
    width: 300,
    height: 200,
    design: { photoShadowOpacity: 0.3, photoShadowColor: "#e11d48" },
  });

  doc.layers.push(neutralShadowPhoto, tintedShadowPhoto);
  assert.deepEqual(paintedColors(neutralShadowPhoto), []);
  assert.deepEqual(paintedColors(tintedShadowPhoto), ["#e11d48"]);

  const warnings = paletteWarnings(doc);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, "Foto sombra coral");
  assert.equal(warnings[0].value, "#e11d48");
});

test("shapeNotes aclara cornerRadius en globos, leyenda exterior en stackedBar y font en table", () => {
  assert.match(shapeNotes.speechBubble, /cornerRadius/);
  assert.match(shapeNotes.thoughtBubble, /cornerRadius/);
  assert.match(shapeNotes.shoutBubble, /cornerRadius/);
  assert.match(shapeNotes.stackedBar, /leyenda exterior/);
  assert.match(shapeNotes.table, /palette\.fonts/);
});
