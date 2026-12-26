import assert from "node:assert/strict";
import test from "node:test";
import {
  formatChartCalloutsInput,
  layoutChartCallouts,
  parseChartCalloutsInput,
} from "../../src/editor/chartCallouts.ts";
import { designSubSchemaOf } from "../../src/editor/designSubSchemas.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { defaultFunnelChartValues, funnelChartGeometry } from "../../src/editor/funnelChartGeometry.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { documentSchema, type LayerData } from "../../src/editor/model.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";

/** Crea una capa gráfica mínima válida para probar `funnelChart` y `chartCallouts`. */
function makeGraphic(style: LayerData["style"], overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `g-${style}`,
    name: `Gráfica ${style}`,
    kind: "graphic",
    style,
    x: 80,
    y: 120,
    width: 640,
    height: 360,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    text: "",
    font: "Inter Variable",
    fontSize: 16,
    bold: false,
    align: "center",
    color: "#3f6e5c",
    ink: "#0f172a",
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
    assetId: null,
    maskId: null,
    enhanced: false,
    reflection: false,
    editable: [],
    ...overrides,
  };
}

/** Envuelve una o más capas en un documento v1 mínimo válido para validar con Zod. */
function makeDoc(layers: LayerData[]) {
  return {
    schemaVersion: 1 as const,
    id: "doc-lote-3",
    type: "template" as const,
    name: "Prueba Lote 3",
    source: null,
    revision: 1,
    updatedAt: "2026-12-26T00:00:00.000Z",
    width: 1280,
    height: 720,
    layers,
  };
}

test("funnelChartGeometry calcula trapecios, retención, decimales, espacio antes de % y escalas lineal/log", () => {
  // Sin valores explícitos usa la serie por defecto de embudo.
  const defaultGeo = funnelChartGeometry(makeGraphic("funnelChart"));
  assert.equal(defaultGeo.stages.length, defaultFunnelChartValues.length);
  assert.equal(defaultGeo.stages[0].value, 100);
  assert.equal(defaultGeo.stages[0].stepRateText, "");

  // Con valores, etiquetas, decimales y espacio inseparable antes de %.
  const linearItem = makeGraphic("funnelChart", {
    design: {
      chartValues: [1000, 250, 10],
      chartLabels: ["Visitas", "Registros", "Cierres"],
      chartShowValues: true,
      chartDecimals: 1,
      chartPercentSpace: true,
      chartColors: ["#112233", "#e2e8f0", "#b83a4b"],
      chartHighlightIndex: 1,
    },
  });
  const linear = funnelChartGeometry(linearItem);
  assert.equal(linear.stages[0].stepRateText, "");
  assert.equal(linear.stages[1].stepRateText, "↓ 25.0\u00a0%");
  assert.equal(linear.stages[2].stepRateText, "↓ 4.0\u00a0%");
  assert.equal(linear.stages[0].color, "#112233");
  assert.equal(linear.stages[0].insideTextColor, "#ffffff");
  assert.equal(linear.stages[1].color, "#e2e8f0");
  assert.equal(linear.stages[1].insideTextColor, "#0f172a");
  assert.ok(linear.stages[0].topWidth > linear.stages[1].topWidth);
  assert.ok(linear.stages[1].topWidth > linear.stages[2].topWidth);
  // El último trapecio es muy estrecho (1 % del máximo) en caja angosta -> el valor sale fuera.
  const narrow = funnelChartGeometry(makeGraphic("funnelChart", {
    width: 240,
    design: {
      chartValues: [1000, 1],
      chartShowValues: true,
      chartValueLabels: ["1,000 visitas", "1 cierre final"],
    },
  }));
  assert.equal(narrow.stages[1].valueFitsInside, false);

  // En escala logarítmica el paso intermedio pequeño mantiene mucha más anchura relativa.
  const log = funnelChartGeometry(makeGraphic("funnelChart", {
    design: {
      chartValues: [1000, 10, 1],
      chartScale: "log",
      chartShowValues: true,
    },
  }));
  const linCompare = funnelChartGeometry(makeGraphic("funnelChart", {
    design: {
      chartValues: [1000, 10, 1],
      chartScale: "linear",
      chartShowValues: true,
    },
  }));
  assert.ok(log.stages[1].topWidth > linCompare.stages[1].topWidth);

  // Highlight sin `chartColors` usa `endColor`.
  const highlighted = funnelChartGeometry(makeGraphic("funnelChart", {
    design: {
      chartValues: [100, 50, 20],
      chartHighlightIndex: 2,
      endColor: "#f59e0b",
    },
  }));
  assert.equal(highlighted.stages[2].color, "#f59e0b");
});

test("chartCallouts parsea, formatea, elige lado automático y mantiene la línea líder unida tras limitar bordes", () => {
  const simple = parseChartCalloutsInput("0: Inicio\n2: Hito clave", 4);
  assert.ok("callouts" in simple);
  assert.deepEqual(simple.callouts, [
    { index: 0, label: "Inicio" },
    { index: 2, label: "Hito clave" },
  ]);
  assert.equal(formatChartCalloutsInput(simple.callouts), "0: Inicio\n2: Hito clave");

  const multi = parseChartCalloutsInput("1.2: Primer hijo", 5, true);
  assert.ok("callouts" in multi);
  assert.deepEqual(multi.callouts, [{ index: 2, seriesIndex: 1, label: "Primer hijo" }]);
  assert.equal(formatChartCalloutsInput(multi.callouts), "1.2: Primer hijo");

  // Errores claros en español.
  assert.ok("error" in parseChartCalloutsInput("sin dos puntos", 3));
  assert.ok("error" in parseChartCalloutsInput("9: Fuera de rango", 3));
  assert.ok("error" in parseChartCalloutsInput("7.1: Serie inválida", 3, true));
  assert.deepEqual(parseChartCalloutsInput("   \n ", 3), { callouts: [] });

  const measure = (text: string, size: number) => text.length * size * 0.6;
  const laidOut = layoutChartCallouts(
    [
      // Punto muy pegado al techo -> `side: "auto"` debe bajar la pastilla.
      { callout: { index: 0, label: "Tope" }, x: 200, y: 12, defaultColor: "#b83a4b" },
      // Punto con espacio arriba -> `side: "auto"` debe subir la pastilla.
      { callout: { index: 1, label: "Centro" }, x: 200, y: 200, defaultColor: "#3f6e5c" },
      // Punto pegado al borde izquierdo con `side: "left"` -> gira automáticamente para no taparse a sí mismo.
      { callout: { index: 2, label: "Izquierda", side: "left" }, x: 18, y: 120, defaultColor: "#264c5e" },
      // Punto pegado al borde derecho con `side: "right"` -> gira automáticamente para no taparse a sí mismo.
      { callout: { index: 3, label: "Derecha", side: "right" }, x: 390, y: 120, defaultColor: "#c98a2c" },
    ],
    400,
    300,
    12,
    measure,
  );
  assert.ok(laidOut[0].pillY > laidOut[0].anchorY);
  assert.ok(laidOut[1].pillY + laidOut[1].pillHeight < laidOut[1].anchorY);
  // En bordes extremos la pastilla no debe encimarse sobre su propio punto ancla ni salirse del cuadro.
  assert.ok(laidOut[2].pillX >= 4 && laidOut[2].pillX > laidOut[2].anchorX);
  assert.ok(laidOut[3].pillX + laidOut[3].pillWidth <= 396 && laidOut[3].pillX + laidOut[3].pillWidth < laidOut[3].anchorX);

  // Con `avoidBoxes` sobre el área de cifras a la derecha, el callout evita tapar la etiqueta `"85 %"`.
  const avoided = layoutChartCallouts(
    [{ callout: { index: 0, label: "Tope 85 %", side: "right" }, x: 260, y: 40, defaultColor: "#b83a4b" }],
    400,
    200,
    12,
    measure,
    { avoidBoxes: [{ x: 268, y: 28, width: 48, height: 24 }] },
  );
  const a = avoided[0];
  const hitsAvoid = !(a.pillX + a.pillWidth <= 268 || a.pillX >= 316 || a.pillY + a.pillHeight <= 28 || a.pillY >= 52);
  assert.equal(hitsAvoid, false);
});

test("documentSchema, patchBadgeDesign, paintedColors y subesquemas mantienen paridad para funnelChart y chartCallouts", () => {
  // Contrato v1 incluye el estilo `funnelChart` y el campo `chartCallouts`.
  assert.ok(documentContract().styles.includes("funnelChart"));
  assert.ok(documentContract().design.fields.includes("chartCallouts"));

  // Acepta `funnelChart` válido.
  const okFunnel = documentSchema.safeParse(makeDoc([
    makeGraphic("funnelChart", {
      design: {
        chartValues: [100, 62, 34, 18],
        chartLabels: ["Interés", "Postula", "Entrevista", "Oferta"],
        chartShowValues: true,
        chartScale: "log",
        chartDecimals: 1,
        chartPercentSpace: true,
      },
    }),
  ]));
  assert.equal(okFunnel.success, true);

  // Acepta `chartCallouts` en `barChart`, `sparkline` y `multiLine`.
  const okCallouts = documentSchema.safeParse(makeDoc([
    makeGraphic("barChart", {
      design: {
        chartValues: [10, 40, 25],
        chartCallouts: [{ index: 1, label: "Pico", color: "#b83a4b", side: "top" }],
      },
    }),
    makeGraphic("sparkline", {
      id: "g-sp",
      design: {
        chartValues: [5, 12, 9],
        chartCallouts: [{ index: 2, label: "Cierre" }],
      },
    }),
    makeGraphic("multiLine", {
      id: "g-ml",
      design: {
        chartSeries: [
          { label: "A", values: [1, 2, 3] },
          { label: "B", values: [3, 2, 4] },
        ],
        chartCallouts: [{ index: 2, seriesIndex: 1, label: "Repunte" }],
      },
    }),
  ]));
  assert.equal(okCallouts.success, true);

  // Rechaza `chartCallouts` en estilos no soportados (`donutChart` y `funnelChart`).
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("donutChart", {
      design: { chartValues: [60, 40], chartCallouts: [{ index: 0, label: "No" }] },
    }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("funnelChart", {
      design: { chartValues: [60, 40], chartCallouts: [{ index: 0, label: "No" }] },
    }),
  ])).success, false);

  // Rechaza índice y serie fuera de rango.
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("barChart", {
      design: { chartValues: [10, 20], chartCallouts: [{ index: 3, label: "Mal" }] },
    }),
  ])).success, false);
  assert.equal(documentSchema.safeParse(makeDoc([
    makeGraphic("multiLine", {
      design: {
        chartSeries: [{ label: "A", values: [1, 2] }, { label: "B", values: [2, 3] }],
        chartCallouts: [{ index: 1, seriesIndex: 2, label: "Mal" }],
      },
    }),
  ])).success, false);

  // `patchBadgeDesign` limpia `chartCallouts` al salir de barChart/sparkline/multiLine y conserva `chartScale` en funnelChart.
  const barWithCallout = makeGraphic("barChart", {
    design: {
      chartValues: [100, 50, 25],
      chartScale: "log",
      chartCallouts: [{ index: 1, label: "Nota" }],
    },
  });
  const toFunnel = patchBadgeDesign(barWithCallout, { style: "funnelChart" });
  assert.equal(toFunnel?.chartScale, "log");
  assert.equal(toFunnel?.chartCallouts, undefined);

  // `paintedColors` registra el color personalizado de un callout para el acuerdo de paleta.
  const colors = paintedColors(makeGraphic("barChart", {
    design: {
      chartValues: [10, 20],
      chartCallouts: [{ index: 1, label: "Alerta", color: "#dc2626" }],
    },
  }));
  assert.ok(colors.includes("#dc2626"));

  // Subesquemas de catálogo compactos exponen `funnelChart` y `chartCallouts`.
  assert.ok(designSubSchemaOf("funnelChart")?.fields.chartValues);
  assert.ok(designSubSchemaOf("funnelChart")?.fields.chartScale);
  assert.ok(designSubSchemaOf("barChart")?.fields.chartCallouts);
  assert.ok(designSubSchemaOf("sparkline")?.fields.chartCallouts);
  assert.ok(designSubSchemaOf("multiLine")?.fields.chartCallouts);
});
