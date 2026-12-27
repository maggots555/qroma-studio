import assert from "node:assert/strict";
import { test } from "node:test";
import { auroraBackgroundGeometry } from "../../src/editor/auroraBackground";
import {
  chartLabelMaxLength,
  parseChartLabelsInput,
  sanitizeChartLabel,
} from "../../src/editor/chartExtras";
import { acceptsCornerRadius } from "../../src/editor/cornerRadius";
import { shouldRepackDirectoryDeckOnPartialUpdate } from "../../src/editor/deckSourcePlan";
import { compactDesignSubSchemas, designSubSchemaOf } from "../../src/editor/designSubSchemas";
import { blank, documentSchema, layer } from "../../src/editor/model";

test("backgroundAurora documenta y cumple los cuadrantes horarios de endColor en 0°, 45°, 90°, 180° y 270°", () => {
  const size = { width: 1000, height: 1000, color: "#14181f" };
  const cx = size.width / 2;
  const cy = size.height / 2;

  // El halo índice 1 corresponde al foco principal `endColor` (opacidad 0.90).
  const endHalo = (angle: number) => auroraBackgroundGeometry({
    ...size,
    design: { middleColor: "#1f2633", endColor: "#38bdf8", angle, balance: 30 },
  }).halos[1];

  // 0°: abajo-derecha
  const h0 = endHalo(0);
  assert.ok(h0.x > cx && h0.y > cy, `0° debe caer abajo-derecha (${h0.x}, ${h0.y})`);

  // 45° (defecto): parte inferior cerca del eje central
  const h45 = endHalo(45);
  assert.ok(h45.y > cy + 300, `45° debe caer abajo (${h45.x}, ${h45.y})`);

  // 90°: abajo-izquierda
  const h90 = endHalo(90);
  assert.ok(h90.x < cx && h90.y > cy, `90° debe caer abajo-izquierda (${h90.x}, ${h90.y})`);

  // 180°: arriba-izquierda
  const h180 = endHalo(180);
  assert.ok(h180.x < cx && h180.y < cy, `180° debe caer arriba-izquierda (${h180.x}, ${h180.y})`);

  // 270°: arriba-derecha
  const h270 = endHalo(270);
  assert.ok(h270.x > cx && h270.y < cy, `270° debe caer arriba-derecha (${h270.x}, ${h270.y})`);

  // La ficha del catálogo expone los campos y la guía de dirección.
  const sub = designSubSchemaOf("backgroundAurora");
  assert.ok(sub, "backgroundAurora debe tener ficha en parametricDesignSubSchemas");
  assert.match(sub.fields.angle, /0° endColor abajo-derecha/);
  assert.match(sub.fields.angle, /90° abajo-izquierda/);
});

test("chartLabels admite hasta 36 caracteres en leyendas en español y rechaza textos más largos", () => {
  assert.equal(chartLabelMaxLength, 36);
  assert.equal(compactDesignSubSchemas().chartRules.labelMaxLength, 36);
  assert.match(designSubSchemaOf("donutChart")?.fields.chartLabels ?? "", /máx\. 36 car\./);

  const label29 = "Evaporada (sale de la cuenca)";
  const label36 = "a".repeat(36);
  const label37 = "a".repeat(37);

  assert.deepEqual(parseChartLabelsInput(`${label29}, Purga química`), {
    labels: [label29, "Purga química"],
  });
  assert.deepEqual(parseChartLabelsInput(label36), { labels: [label36] });
  const over = parseChartLabelsInput(label37);
  assert.ok("error" in over && over.error.includes("36"));
  assert.equal(sanitizeChartLabel(label37).length, 36);

  // Validación completa contra documentSchema v1.
  const base = blank("Dona español", 1080, 1350);
  const donutLayer = layer("graphic", "Dona agua", {
    style: "donutChart",
    x: 100,
    y: 200,
    width: 600,
    height: 400,
    color: "#0369a1",
    ink: "#14181f",
    design: {
      chartValues: [80, 20],
      chartLabels: [label29, "Purga química (blowdown)"],
      chartShowLegend: true,
    },
  });
  const validDoc = {
    ...base,
    layers: [...base.layers, donutLayer],
  };
  assert.equal(documentSchema.safeParse(validDoc).success, true);

  const invalidDoc = {
    ...validDoc,
    layers: [
      validDoc.layers[0],
      {
        ...donutLayer,
        design: {
          chartValues: [80, 20],
          chartLabels: [label37, "Corto"],
        },
      },
    ],
  };
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);
});

test("cornerRadius se acepta en plain, table y photoRounded pero se rechaza en badgeSquare", () => {
  assert.equal(acceptsCornerRadius({ kind: "graphic", style: "plain", assetId: null }), true);
  assert.equal(acceptsCornerRadius({ kind: "graphic", style: "table", assetId: null }), true);
  assert.equal(acceptsCornerRadius({ kind: "badge", style: "plain", assetId: null }), true);
  assert.equal(acceptsCornerRadius({ kind: "photo", style: "photoRounded", assetId: "foto-1" }), true);
  assert.equal(acceptsCornerRadius({ kind: "badge", style: "badgeSquare", assetId: null }), false);
});

test("shouldRepackDirectoryDeckOnPartialUpdate decide cuándo re-empaquetar toda la carpeta", () => {
  // Actualización parcial con formato en carpeta existente -> re-empaqueta todo el directorio.
  assert.equal(
    shouldRepackDirectoryDeckOnPartialUpdate({
      update: true,
      deckFormat: "pdf",
      selectedSlides: [3, 6, 7, 8],
      totalSlideCount: 8,
    }),
    true,
  );
  assert.equal(
    shouldRepackDirectoryDeckOnPartialUpdate({
      update: true,
      deckFormat: "ambos",
      selectedSlides: [2],
      totalSlideCount: 4,
    }),
    true,
  );

  // Carpeta nueva (update: false) -> solo empaqueta las láminas solicitadas.
  assert.equal(
    shouldRepackDirectoryDeckOnPartialUpdate({
      update: false,
      deckFormat: "pdf",
      selectedSlides: [2, 4],
      totalSlideCount: 8,
    }),
    false,
  );

  // Sin formato o sin filtro parcial -> no requiere re-empaquetado separado.
  assert.equal(
    shouldRepackDirectoryDeckOnPartialUpdate({
      update: true,
      deckFormat: undefined,
      selectedSlides: [3],
      totalSlideCount: 8,
    }),
    false,
  );
  assert.equal(
    shouldRepackDirectoryDeckOnPartialUpdate({
      update: true,
      deckFormat: "pdf",
      selectedSlides: undefined,
      totalSlideCount: 8,
    }),
    false,
  );
  // Si se re-renderizan todas las láminas de la serie, writeSeriesComposition ya empaqueta la serie completa.
  assert.equal(
    shouldRepackDirectoryDeckOnPartialUpdate({
      update: true,
      deckFormat: "pptx",
      selectedSlides: [1, 2, 3],
      totalSlideCount: 3,
    }),
    false,
  );
});
