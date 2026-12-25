import assert from "node:assert/strict";
import test from "node:test";
import { layer } from "../../src/editor/model.ts";
import {
  countWarningsBySeverity, filterPaletteWarnings, isInfoWarning, isPaletteWarning,
} from "../../src/editor/compactMeasurement.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { defaultQrText } from "../../src/editor/qrCodeGeometry.ts";
import { measureQrCode } from "../../src/editor/qrCodeWarnings.ts";

/**
 * Pruebas unitarias de las mejoras de calidad para presentaciones y medición:
 * contraste interno automático en `donutChart`, aviso informativo `QR_DEFAULT_TEXT`
 * en `qrCode` y filtrado opcional de avisos de paleta (`sinPaleta`).
 */

test("donutChart mantiene contraste automático dentro de los sectores aunque exista chartLabelColor oscuro", () => {
  const donut = layer("graphic", "Dona ML", {
    style: "donutChart",
    width: 408,
    height: 250,
    color: "#2563eb",
    design: {
      chartValues: [6, 8],
      chartLabels: ["Numéricas", "Categóricas"],
      chartColors: ["#2563eb", "#f8fafc"],
      chartShowValues: true,
      chartShowLegend: true,
      chartLabelColor: "#0f172a",
      arcThickness: 34,
      chartCenterText: "14",
    },
  });

  const geo = donutChartGeometry(donut);
  // El sector azul oscuro debe usar tinta blanca para no perder legibilidad bajo #0f172a.
  assert.equal(geo.slices[0].insideColor, "#ffffff");
  // El sector claro debe usar tinta oscura para mantener alto contraste.
  assert.equal(geo.slices[1].insideColor, "#0f172a");
  // La leyenda y el texto central conservan el color explícito elegido para el fondo de la tarjeta.
  assert.equal(geo.textColor, "#0f172a");
  assert.equal(geo.centerText?.color, "#0f172a");
});

test("measureQrCode emite QR_DEFAULT_TEXT solo cuando text está vacío y sin marcar scannable en false", () => {
  const emptyQr = layer("graphic", "QR sin enlace", {
    style: "qrCode",
    width: 240,
    height: 240,
    color: "#081120",
    text: "   ",
    design: { trackColor: "#ffffff" },
  });
  const emptyAudit = measureQrCode(emptyQr, 1)!;
  const defaultWarning = emptyAudit.warnings.find((w) => w.code === "QR_DEFAULT_TEXT");
  assert.ok(defaultWarning, "Debe advertir cuando el QR usa el enlace de ejemplo por omisión");
  assert.equal(defaultWarning.severity, "info");
  assert.equal(defaultWarning.defaultText, defaultQrText);
  assert.equal(emptyAudit.qr.scannable, true, "QR_DEFAULT_TEXT es informativo y no invalida la lectura óptica");
  assert.equal(isInfoWarning({ code: "QR_DEFAULT_TEXT" }), true);

  // Si la persona escribe explícitamente el mismo texto de ejemplo, se respeta sin falso positivo.
  const explicitDefaultQr = { ...emptyQr, text: defaultQrText };
  const explicitAudit = measureQrCode(explicitDefaultQr, 1)!;
  assert.equal(explicitAudit.warnings.some((w) => w.code === "QR_DEFAULT_TEXT"), false);
  assert.equal(explicitAudit.qr.scannable, true);

  // Un error óptico real combinado con texto vacío sí marca scannable en false.
  const badEmptyQr = { ...emptyQr, color: "#ffffff", design: { trackColor: "#111827" } };
  const badAudit = measureQrCode(badEmptyQr, 1)!;
  assert.equal(badAudit.qr.scannable, false);
  assert.ok(badAudit.warnings.some((w) => w.code === "QR_LOW_CONTRAST"));
  assert.ok(badAudit.warnings.some((w) => w.code === "QR_DEFAULT_TEXT"));
});

test("filterPaletteWarnings oculta solo PALETTE_COLOR y PALETTE_FONT sin mutar ni perder otros avisos", () => {
  const warnings = [
    { code: "LOW_CONTRAST", layer: "Título", index: 1 },
    { code: "PALETTE_COLOR", severity: "info" as const, layer: "Chip", index: 2, value: "#60a5fa" },
    { code: "TABLE_TIGHT", severity: "info" as const, layer: "Tabla", index: 3 },
    { code: "PALETTE_FONT", severity: "info" as const, layer: "Tabla", index: 3, value: "Arial" },
    { code: "QR_DEFAULT_TEXT", severity: "info" as const, layer: "QR", index: 4 },
  ];

  const filtered = filterPaletteWarnings(warnings);
  assert.deepEqual(
    filtered.map((w) => w.code),
    ["LOW_CONTRAST", "TABLE_TIGHT", "QR_DEFAULT_TEXT"],
  );
  // Verifica que el arreglo original no se modifique y que los contadores reflejen exactamente el filtro.
  assert.equal(warnings.length, 5);
  assert.equal(isPaletteWarning(warnings[1]), true);
  assert.equal(isPaletteWarning(warnings[2]), false);
  assert.deepEqual(countWarningsBySeverity(filtered), { total: 3, issueCount: 1, infoCount: 2 });
});
