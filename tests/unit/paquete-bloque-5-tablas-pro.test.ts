import assert from "node:assert/strict";
import test from "node:test";
// Importa model.ts primero para evitar errores de orden de inicialización circular en bubbleGeometry.ts.
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { paletteWarnings } from "../../src/editor/paletteAgreement.ts";
import {
  autoTableInk,
  matchTableBadge,
  tableFontNames,
  tableGeometry,
  tableWarnings,
} from "../../src/editor/tableGeometry.ts";

/** Crea una capa de tabla nativa lista para probar características avanzadas del Bloque 5. */
function makeProTable(overrides: Partial<ReturnType<typeof layer>> = {}) {
  return {
    ...layer("graphic", "Tabla pro", { style: "table" }),
    x: 80,
    y: 120,
    width: 900,
    height: 360,
    color: "#0c192c",
    font: "Inter Variable" as const,
    ...overrides,
  };
}

test("Bloque 5 · columnBold, columnFonts, insignias de estado y hasExplicitBorder en tableGeometry", () => {
  const item = makeProTable({
    design: {
      endColor: "#ffffff",
      trackColor: "#d8e1ec",
      chartFontSize: 18,
      tableData: {
        headers: ["Subdominio", "Detalle", "Estado"],
        rows: [
          ["mexico.sigmasystem.work", "BD principal", "Producción"],
          ["chile.sigmasystem.work", "BD aislada", "Tenant BD"],
        ],
        columnBold: [true, false, false],
        columnFonts: ["IBM Plex Mono", "Inter Variable", "Inter Variable"],
        badges: [
          { match: "producción", color: "#059669" },
          { match: "Tenant BD", color: "#f59e0b" },
        ],
      },
    },
  });

  const geo = tableGeometry(item);
  assert.equal(geo.hasExplicitBorder, false);
  assert.equal(geo.bodyRows[0].cells[0].bold, true);
  assert.equal(geo.bodyRows[0].cells[0].font, "IBM Plex Mono");
  assert.equal(geo.bodyRows[0].cells[1].bold, false);
  assert.equal(geo.bodyRows[0].cells[1].font, "Inter Variable");

  // Pastillas semánticas resuelven coincidencia insensible a mayúsculas y calculan tinta legible.
  assert.deepEqual(geo.bodyRows[0].cells[2].badge, { color: "#059669", ink: autoTableInk("#059669") });
  assert.deepEqual(geo.bodyRows[1].cells[2].badge, { color: "#f59e0b", ink: "#0f172a" });
  assert.equal(matchTableBadge("  PRODUCCIÓN ", item.design?.tableData?.badges)?.color, "#059669");
  assert.equal(matchTableBadge("Inactivo", item.design?.tableData?.badges), undefined);

  // Cuando el usuario especifica `badgeBorderWidth`, `hasExplicitBorder` se activa.
  const explicit = tableGeometry(makeProTable({ design: { badgeBorderWidth: 2, badgeBorderColor: "#0ea5e9" } }));
  assert.equal(explicit.hasExplicitBorder, true);
  assert.equal(explicit.borderWidth, 2);

  // tableFontNames reúne base + columnas sin duplicados.
  assert.deepEqual(tableFontNames(item), ["Inter Variable", "IBM Plex Mono"]);
});

test("Bloque 5 · validateTableDesign valida longitud de columnBold/columnFonts y nombres de fuente del catálogo", () => {
  const doc = blank("Prueba validación Bloque 5", 1280, 720);

  const valid = makeProTable({
    design: {
      tableData: {
        headers: ["A", "B"],
        rows: [["1", "2"]],
        columnBold: [true, false],
        columnFonts: ["IBM Plex Mono", "Inter Variable"],
        badges: [{ match: "1", color: "#10b981", ink: "#0f172a" }],
      },
    },
  });
  assert.equal(documentSchema.safeParse({ ...doc, layers: [doc.layers[0], valid] }).success, true);

  const badBold = makeProTable({
    design: {
      tableData: {
        headers: ["A", "B", "C"],
        rows: [["1", "2", "3"]],
        columnBold: [true, false],
      },
    },
  });
  const badBoldRes = documentSchema.safeParse({ ...doc, layers: [doc.layers[0], badBold] });
  assert.equal(badBoldRes.success, false);
  assert.match(badBoldRes.error.issues[0].message, /columnBold/);

  const badFontLen = makeProTable({
    design: {
      tableData: {
        headers: ["A", "B", "C"],
        rows: [["1", "2", "3"]],
        columnFonts: ["IBM Plex Mono", "Inter Variable"],
      },
    },
  });
  const badFontLenRes = documentSchema.safeParse({ ...doc, layers: [doc.layers[0], badFontLen] });
  assert.equal(badFontLenRes.success, false);
  assert.match(badFontLenRes.error.issues[0].message, /columnFonts/);

  const unknownFont = makeProTable({
    design: {
      tableData: {
        headers: ["A", "B"],
        rows: [["1", "2"]],
        columnFonts: ["Comic Sans Inventada", "Inter Variable"],
      },
    },
  });
  const unknownFontRes = documentSchema.safeParse({ ...doc, layers: [doc.layers[0], unknownFont] });
  assert.equal(unknownFontRes.success, false);
  assert.match(unknownFontRes.error.issues[0].message, /Fuente desconocida/);
});

test("Bloque 5 · tableWarnings con measureText detecta celdas truncadas por palabra larga o exceso de renglones", () => {
  const doc = blank("Prueba truncamiento tabla", 1280, 720);
  const tightCellTable = makeProTable({
    name: "Tabla texto largo",
    width: 480,
    height: 220,
    design: {
      chartFontSize: 18,
      tableData: {
        headers: ["Clave", "Descripción"],
        rows: [
          ["inventario_argentina_produccion", "Activo"],
          ["mexico", "OK"],
        ],
        columnFonts: ["IBM Plex Mono", "Inter Variable"],
      },
    },
  });
  const roomyTable = makeProTable({
    name: "Tabla holgada",
    width: 1000,
    height: 300,
    design: {
      chartFontSize: 18,
      tableData: {
        headers: ["Clave", "Descripción"],
        rows: [
          ["MX", "Activo"],
          ["AR", "Activo"],
        ],
      },
    },
  });

  // Medidor determinista (~12 px por carácter en mono / ~9 px en sans).
  const measureText = ({ text, font, fontSize }: { text: string; font: string; bold: boolean; fontSize: number }) =>
    text.length * fontSize * (font === "IBM Plex Mono" ? 0.65 : 0.5);

  const warnings = tableWarnings({ ...doc, layers: [doc.layers[0], tightCellTable, roomyTable] }, { measureText });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, "Tabla texto largo");
  assert.ok(warnings[0].truncatedCells && warnings[0].truncatedCells.length >= 1);
  assert.equal(warnings[0].truncatedCells[0].row, 1);
  assert.equal(warnings[0].truncatedCells[0].col, 1);
  assert.match(warnings[0].hint, /Fila 1 col 1/);
});

test("Bloque 5 · paletteWarnings revisa colores de insignias y fuentes por columna", () => {
  const doc = blank("Prueba paleta Bloque 5", 1280, 720);
  doc.palette = {
    colors: ["#0c192c", "#ffffff", "#d8e1ec"],
    fonts: ["Inter Variable"],
  };
  const item = makeProTable({
    color: "#0c192c",
    font: "Inter Variable",
    design: {
      endColor: "#ffffff",
      trackColor: "#d8e1ec",
      chartLabelColor: "#0c192c",
      tableData: {
        headers: ["Col A", "Col B"],
        rows: [["Uno", "Alerta"]],
        columnFonts: ["IBM Plex Mono", "Inter Variable"],
        badges: [{ match: "Alerta", color: "#ff00ff" }],
      },
    },
  });

  const warnings = paletteWarnings({ ...doc, layers: [doc.layers[0], item] });
  assert.equal(warnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#ff00ff"), true);
  assert.equal(warnings.some((w) => w.code === "PALETTE_FONT" && w.value === "IBM Plex Mono"), true);
});
