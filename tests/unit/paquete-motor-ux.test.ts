import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { filterCatalogStylesByGroups, validateCatalogQueryFilters } from "../../src/editor/catalogFilters";
import { compactCatalogStyles } from "../../src/editor/compactCatalog";
import { cutoutContentOverflowWarnings, type MeasuredCutoutLayer } from "../../src/editor/cutoutOverflowWarning";
import { layer, type TemplateDocument } from "../../src/editor/model";
import { recipeValidationHint } from "../../src/editor/recipeValidationHints";
import { layerContentBounds } from "../../src/editor/shapeContentBox";

/**
 * Crea un documento mínimo con las capas indicadas para probar auditorías puras sin navegador.
 */
function docWithLayers(layers: TemplateDocument["layers"]): Pick<TemplateDocument, "layers" | "width" | "height"> {
  return { width: 1080, height: 1350, layers };
}

test("Paquete 1 · recipeValidationHint orienta cuando se intercambian claves entre set, set.design y set.connector", () => {
  // 1. Campo base de capa (`opacity`) colocado por error dentro de `set.design`.
  const opacityInDesign = recipeValidationHint([
    { code: "unrecognized_keys", path: ["changes", 0, "set", "design"], keys: ["opacity"] },
  ]);
  assert.match(opacityInDesign, /opacity va directamente en set, no dentro de set\.design/);

  // 2. Varios campos de capa (`opacity`, `rotation`) dentro de `set.design`.
  const multipleInDesign = recipeValidationHint([
    { code: "unrecognized_keys", path: ["changes", 0, "set", "design"], keys: ["opacity", "rotation"] },
  ]);
  assert.match(multipleInDesign, /opacity y rotation van directamente en set/);

  // 3. Campo de diseño (`textBalance`) colocado por error directamente en `set`.
  const designInSet = recipeValidationHint([
    { code: "unrecognized_keys", path: ["changes", 0, "set"], keys: ["textBalance"] },
  ]);
  assert.match(designInSet, /textBalance va dentro de set\.design, no directamente en set/);

  // 4. `strokeWidth` o claves de `connect` colocadas dentro de `set.connector`.
  const wrongConnectorWidth = recipeValidationHint([
    { code: "unrecognized_keys", path: ["changes", 0, "set", "connector"], keys: ["strokeWidth"] },
  ]);
  assert.match(wrongConnectorWidth, /thickness/);

  const connectKeyInConnector = recipeValidationHint([
    { code: "unrecognized_keys", path: ["changes", 0, "set", "connector"], keys: ["to", "side"] },
  ]);
  assert.match(connectKeyInConnector, /operación connect/);
});

test("Paquete 1 · CUTOUT_CONTENT_OVERFLOW ignora flechas, cintas y destellos pero audita gráficos de contenido", () => {
  const circle = layer("graphic", "Disco crema", {
    style: "circle",
    x: 200,
    y: 400,
    width: 600,
    height: 600,
  });
  const handArrow = layer("graphic", "Flecha derecha", {
    style: "handArrow",
    x: 640,
    y: 780,
    width: 220,
    height: 60,
  });
  const blobWave = layer("graphic", "Mancha rosa", {
    style: "blobWave",
    x: 260,
    y: 860,
    width: 480,
    height: 140,
  });
  const washiTape = layer("graphic", "Cinta superior", {
    style: "washiTape",
    x: 420,
    y: 380,
    width: 220,
    height: 54,
  });
  const sparkle = layer("graphic", "Destello", {
    style: "sparkle",
    x: 220,
    y: 440,
    width: 110,
    height: 110,
  });
  // Una tarjeta de contenido colocada encima del círculo sí debe seguir auditándose.
  const contentCard = layer("graphic", "Tarjeta interior", {
    style: "plain",
    x: 230,
    y: 520,
    width: 540,
    height: 360,
  });

  const doc = docWithLayers([circle, handArrow, blobWave, washiTape, sparkle, contentCard]);
  const circleContentBox = layerContentBounds(circle);
  assert.ok(circleContentBox, "El círculo debe exponer su contentBox");

  const measured: MeasuredCutoutLayer[] = [
    { index: 0, name: circle.name, kind: "graphic", bounds: { x: 200, y: 400, width: 600, height: 600 }, contentBox: circleContentBox },
    { index: 1, name: handArrow.name, kind: "graphic", bounds: { x: 640, y: 780, width: 220, height: 60 } },
    { index: 2, name: blobWave.name, kind: "graphic", bounds: { x: 260, y: 860, width: 480, height: 140 } },
    { index: 3, name: washiTape.name, kind: "graphic", bounds: { x: 420, y: 380, width: 220, height: 54 } },
    { index: 4, name: sparkle.name, kind: "graphic", bounds: { x: 220, y: 440, width: 110, height: 110 } },
    { index: 5, name: contentCard.name, kind: "graphic", bounds: { x: 230, y: 520, width: 540, height: 360 } },
  ];

  const warnings = cutoutContentOverflowWarnings(doc, measured);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, "Tarjeta interior");
  assert.match(warnings[0].hint, /design\.decorative: true/);
});

test("Paquete 1 · filtro grupos de formas valida secciones y recorta catálogo compacto y completo", () => {
  // 1. Validación de combinaciones inválidas.
  assert.throws(() => validateCatalogQueryFilters({ part: "fotos", groups: ["Infografía"] }), /sección formas/);
  assert.throws(() => validateCatalogQueryFilters({ resource: "arrow", groups: ["Gráficos"] }), /sección formas/);
  assert.throws(() => validateCatalogQueryFilters({ part: "formas", groups: [] }), /de 1 a 12/);

  const valid = validateCatalogQueryFilters({ part: "formas", groups: ["infografia", "Pinceladas", "infografia"] });
  assert.deepEqual(valid.groups, ["infografia", "Pinceladas"]);

  // 2. Filtrado en modo compacto (sin distinción de acentos/mayúsculas) recorta graphic, paintByGroup y notes.
  const sampleStyles = {
    background: [{ id: "plain", label: "Sólido" }],
    photo: [{ id: "plain", label: "Normal" }],
    badge: [{ id: "plain", label: "Cápsula", note: "Admite degradado." }],
    logo: [{ id: "plain", label: "Imagen" }],
    text: [{ id: "plain", label: "Texto" }],
    graphic: [
      { id: "speechBubble", label: "Globo", group: "Gráficos", note: "Globo editable." },
      { id: "barChart", label: "Barras", group: "Infografía", note: "Barras paramétricas." },
      { id: "handArrow", label: "Flecha manual", group: "Pinceladas", note: "Derecha." },
      { id: "qrCode", label: "QR", group: "Venta y servicio", note: "QR vectorial." },
      { id: "diagonalFine", label: "Bandas finas" },
    ],
  };
  const compact = compactCatalogStyles(sampleStyles);
  const filteredCompact = filterCatalogStylesByGroups(compact, ["infografia", "pinceladas"], true);
  assert.deepEqual(Object.keys(filteredCompact.graphic).sort(), ["Infografía", "Pinceladas"]);
  assert.deepEqual(Object.keys(filteredCompact.paintByGroup).sort(), ["Infografía", "Pinceladas"]);
  // Conserva notas de Infografía/Pinceladas y omite notas de otros grupos gráficos como `speechBubble` o `qrCode`.
  assert.ok("barChart" in filteredCompact.notes);
  assert.ok("handArrow" in filteredCompact.notes);
  assert.ok(!("speechBubble" in filteredCompact.notes));
  assert.ok(!("qrCode" in filteredCompact.notes));

  // 3. Filtrado en modo completo incluye Diagonales correctamente y rechaza grupos inexistentes.
  const filteredFull = filterCatalogStylesByGroups(sampleStyles, ["diagonales"], false);
  assert.deepEqual(filteredFull.graphic.map((entry) => entry.id), ["diagonalFine"]);
  assert.throws(() => filterCatalogStylesByGroups(compact, ["inexistente"], true), /Grupo de formas desconocido/);
});

test("Paquete 1 · scripts/qroma-render.mjs y recipeErrorContext.ts cargan en Node puro sin loader de pruebas", () => {
  // Protege el arranque real del servidor MCP y la CLI contra imports `.ts` sin extensión en `recipeErrorContext.ts`.
  const stdout = execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "-e",
      "await import('./scripts/qroma-render.mjs'); await import('./src/editor/recipeErrorContext.ts'); console.log('OK');",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  assert.equal(stdout.trim(), "OK");
});
