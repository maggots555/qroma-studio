import assert from "node:assert/strict";
import test from "node:test";
import { connectorLabelGeometry } from "../../src/editor/connectorLabel.ts";
import { connectorPathPoints, connectorReportPath, connectorSettings, scaledConnector } from "../../src/editor/connectors.ts";
import { designSubSchemaOf, compactDesignSubSchemas } from "../../src/editor/designSubSchemas.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { foldDesignFields } from "../../src/editor/recipeDesignFields.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import { expandSeriesRecipe, resolveSeriesPanoramicPalettes } from "../../src/editor/seriesComposition.ts";
import { textShrinkSubpixelTolerancePx } from "../../src/editor/textFit.ts";

/** Crea un conector mínimo válido para probar la ruta en grapa (`route: "bracket"`). */
function makeConnector(overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: "c-bracket",
    name: "Retorno",
    kind: "graphic",
    style: "connector",
    x: 0,
    y: 0,
    width: 1000,
    height: 100,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "IBM Plex Mono",
    fontSize: 14,
    bold: false,
    align: "center",
    color: "#e6b355",
    ink: "#16141a",
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    assetId: null,
    maskId: null,
    enhanced: false,
    reflection: false,
    editable: [],
    connector: {
      start: { x: 1, y: 0.5 },
      end: { x: 0, y: 0.5 },
      route: "bracket",
      bracketOffset: 64,
      thickness: 3,
      dash: "dashed",
      endCap: "arrow",
    },
    ...overrides,
  };
}

test("connector route bracket arma lazos en U horizontales y verticales respetando el borde más exterior", () => {
  // Horizontal de derecha a izquierda con extremos desfasados en Y: baja 64 px debajo del más bajo (y=120 -> rail=184).
  const horizDown = connectorPathPoints(
    makeConnector({ connector: { route: "bracket", bracketOffset: 64 } }),
    { start: { x: 1000, y: 80 }, end: { x: 200, y: 120 } },
  );
  assert.deepEqual(horizDown, [
    { x: 1000, y: 80 },
    { x: 1000, y: 184 },
    { x: 200, y: 184 },
    { x: 200, y: 120 },
  ]);

  // Horizontal negativo: sube 50 px arriba del más alto (y=80 -> rail=30).
  const horizUp = connectorPathPoints(
    makeConnector({ connector: { route: "bracket", bracketOffset: -50 } }),
    { start: { x: 1000, y: 80 }, end: { x: 200, y: 120 } },
  );
  assert.deepEqual(horizUp, [
    { x: 1000, y: 80 },
    { x: 1000, y: 30 },
    { x: 200, y: 30 },
    { x: 200, y: 120 },
  ]);

  // Vertical positivo: abre 80 px a la derecha del extremo más a la derecha (x=150 -> rail=230).
  const vertRight = connectorPathPoints(
    makeConnector({ connector: { route: "bracket", bracketOffset: 80 } }),
    { start: { x: 100, y: 400 }, end: { x: 150, y: 100 } },
  );
  assert.deepEqual(vertRight, [
    { x: 100, y: 400 },
    { x: 230, y: 400 },
    { x: 230, y: 100 },
    { x: 150, y: 100 },
  ]);

  // La etiqueta integrada se centra exactamente en el medio del riel horizontal de retorno.
  const labelGeo = connectorLabelGeometry(
    makeConnector({ text: "Ciclo vicioso", connector: { route: "bracket", bracketOffset: 64 } }),
    { start: { x: 1000, y: 100 }, end: { x: 200, y: 100 } },
  );
  assert.ok(labelGeo);
  assert.equal(labelGeo.center.x, 600);
  assert.equal(labelGeo.center.y, 164);

  // `connectorReportPath` expone los 4 vértices exactos para auditoría.
  const report = connectorReportPath(
    makeConnector({ connector: { route: "bracket", bracketOffset: 64 } }),
    { start: { x: 1000, y: 100 }, end: { x: 200, y: 100 } },
  );
  assert.equal(report.points.length, 4);
});

test("bracket se valida en contrato, escala con scaledConnector y traduce alias en recetas", () => {
  assert.ok(documentContract().connector.routes.includes("bracket"));
  assert.equal(connectorSettings(makeConnector({ connector: { route: "bracket" } })).bracketOffset, 64);

  const scaled = scaledConnector(makeConnector(), 0.5);
  assert.equal(scaled?.bracketOffset, 32);

  // Valida límites de documento v1 (-400..400).
  const okDoc = {
    schemaVersion: 1 as const,
    id: "d-brk",
    revision: 0,
    name: "Bracket OK",
    width: 1200,
    height: 800,
    type: "template" as const,
    source: null,
    createdAt: "2026-12-26T00:00:00.000Z",
    layers: [makeConnector()],
  };
  assert.equal(documentSchema.safeParse(okDoc).success, true);
  assert.equal(documentSchema.safeParse({
    ...okDoc,
    layers: [makeConnector({ connector: { route: "bracket", bracketOffset: 900 } })],
  }).success, false);

  // Normaliza alias "grapa" y unidad "px" en bracketOffset.
  const normalized = normalizeRecipe({
    name: "Alias grapa",
    base: { type: "blank", width: 1000, height: 600 },
    changes: [
      {
        op: "add",
        kind: "graphic",
        name: "Lazo",
        set: { style: "connector", x: 100, y: 100, width: 500, height: 60, connector: { route: "grapa", bracketOffset: "80px" } },
      },
    ],
  }) as { changes: Array<{ set: { connector?: { route?: string; bracketOffset?: number } } }> };
  assert.equal(normalized.changes[0].set.connector?.route, "bracket");
  assert.equal(normalized.changes[0].set.connector?.bracketOffset, 80);

  // Evita regresiones: foldDesignFields exportado sigue operativo.
  assert.equal(typeof foldDesignFields, "function");
});

test("themePalettes aplica precedencia slide.palette > themePalettes[theme] > palette en series", () => {
  const series = {
    name: "Prueba Temas",
    base: { type: "blank", width: 1080, height: 1080 },
    palette: { colors: ["#f6f0e6", "#16141a"], fonts: ["Fraunces"] },
    themePalettes: {
      dark: { colors: ["#16141a", "#f6f0e6", "#7ab0c7", "#74b89c"], fonts: ["Fraunces", "Inter Variable"] },
      light: { colors: ["#f6f0e6", "#16141a", "#b83a4b"], fonts: ["Fraunces", "Inter Variable"] },
    },
    panoramic: [
      { op: "add", kind: "graphic", name: "Linea puente", set: { x: 900, y: 500, width: 400, height: 8, style: "ruleLine", color: "#b83a4b" } },
    ],
    slides: [
      { name: "Portada", theme: "dark", changes: [] },
      { name: "Contenido", theme: "light", changes: [] },
      { name: "Custom", theme: "dark", palette: { colors: ["#000000", "#ffffff"], fonts: ["Inter Variable"] }, changes: [] },
      { name: "Sin tema", changes: [] },
    ],
  };

  const expanded = expandSeriesRecipe(series);
  assert.deepEqual((expanded[0].recipe.palette as { colors: string[] }).colors, ["#16141a", "#f6f0e6", "#7ab0c7", "#74b89c"]);
  assert.deepEqual((expanded[1].recipe.palette as { colors: string[] }).colors, ["#f6f0e6", "#16141a", "#b83a4b"]);
  assert.deepEqual((expanded[2].recipe.palette as { colors: string[] }).colors, ["#000000", "#ffffff"]);
  assert.deepEqual((expanded[3].recipe.palette as { colors: string[] }).colors, ["#f6f0e6", "#16141a"]);

  // La unión panorámica entre lámina 0 (dark) y lámina 1 (light) incluye colores de ambos themePalettes.
  const pan = resolveSeriesPanoramicPalettes(series);
  const bridge = pan.get(0)?.get("Linea puente");
  assert.ok(bridge?.colors.includes("#7ab0c7"));
  assert.ok(bridge?.colors.includes("#b83a4b"));
});

test("textShrinkSubpixelTolerancePx y compactDesignSubSchemas exponen guía práctica de altura", () => {
  assert.equal(textShrinkSubpixelTolerancePx, 0.6);
  assert.ok(compactDesignSubSchemas().textHeightHint.includes("fontSize"));
  assert.ok(designSubSchemaOf("barChart")?.fields.chartMax);
});
