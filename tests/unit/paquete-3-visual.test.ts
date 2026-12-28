import assert from "node:assert/strict";
import test from "node:test";
import { acceptsChartFootnote, chartFootnoteLayout } from "../../src/editor/chartFootnote";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { acceptsHandDrawn, handDrawnRectPath } from "../../src/editor/handDrawnBorder";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { timelineGeometry, timelineWarnings } from "../../src/editor/timelineGeometry";

test("Paquete 3 · timeline desplaza detailY en títulos multi-renglón y refleja la altura en TIMELINE_TIGHT", () => {
  const shortItem = layer("graphic", "Timeline corto", {
    style: "timeline",
    x: 80,
    y: 120,
    width: 420,
    height: 460,
    design: {
      timelineOrientation: "vertical",
      chartFontSize: 22,
      timelineItems: [
        { date: "PASO 1", title: "Inicio", detail: "Detalle breve" },
        { date: "PASO 2", title: "Cierre", detail: "Detalle final" },
      ],
    },
  });
  const longItem = layer("graphic", "Timeline largo", {
    style: "timeline",
    x: 80,
    y: 120,
    width: 420,
    height: 460,
    design: {
      timelineOrientation: "vertical",
      chartFontSize: 22,
      timelineItems: [
        { date: "PASO 1", title: "Nota cuándo te pones el disfraz delante de otros", detail: "Detalle breve" },
        { date: "PASO 2", title: "Cierre", detail: "Detalle final" },
      ],
    },
  });

  const geoShort = timelineGeometry(shortItem);
  const geoLong = timelineGeometry(longItem);
  // El título largo salta a 2+ renglones, por lo que detailY y blockHeight crecen para no encimar el detalle.
  assert.ok(geoLong.nodes[0].detailY > geoShort.nodes[0].detailY + 18);
  assert.ok(geoLong.nodes[0].blockHeight > geoShort.nodes[0].blockHeight + 18);

  // En una caja más apretada, el título multi-renglón dispara TIMELINE_TIGHT con la altura requerida real.
  const tightDoc = blank("Timeline multi-renglón", 1080, 1350, "#ffffff");
  tightDoc.layers.push(
    layer("graphic", "Pasos largos", {
      style: "timeline",
      x: 80,
      y: 200,
      width: 320,
      height: 240,
      design: {
        timelineOrientation: "vertical",
        chartFontSize: 20,
        timelineItems: [
          { date: "PASO 1", title: "Un título suficientemente largo para saltar a dos renglones", detail: "Explicación adicional" },
          { date: "PASO 2", title: "Otro título también largo para probar altura", detail: "Otra explicación" },
        ],
      },
    }),
  );
  const warnings = timelineWarnings(tightDoc);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "TIMELINE_TIGHT");
});

test("Paquete 3 · handDrawn es válido en tablas table sin imagen y mantiene trazo determinista", () => {
  const tableLayer = layer("graphic", "Tabla comparativa", {
    style: "table",
    x: 80,
    y: 360,
    width: 920,
    height: 460,
    color: "#16121a",
    design: {
      handDrawn: true,
      cornerRadius: 24,
      badgeBorderWidth: 4,
      badgeBorderColor: "#16121a",
      tableData: {
        headers: ["Tu perfil", "Tu realidad"],
        rows: [["Siempre feliz", "Días sin ganas"]],
      },
    },
  });
  assert.equal(acceptsHandDrawn(tableLayer), true);
  assert.equal(acceptsHandDrawn(layer("graphic", "Círculo", { style: "circle" })), false);

  const validDoc = blank("Tabla handDrawn", 1080, 1350, "#f5eee1");
  validDoc.layers.push(tableLayer);
  assert.equal(documentSchema.safeParse(validDoc).success, true);

  const pathA = handDrawnRectPath(920, 460, 24, "tabla-1");
  const pathB = handDrawnRectPath(920, 460, 24, "tabla-1");
  assert.equal(pathA, pathB);
});

test("Paquete 3 · chartFootnote reserva franja inferior, cumple contrato v1 y se limpia al cambiar de estilo", () => {
  const donut = layer("graphic", "Dona energía", {
    style: "donutChart",
    x: 80,
    y: 400,
    width: 860,
    height: 550,
    ink: "#16121a",
    design: {
      chartValues: [38, 27, 20, 15],
      chartFootnote: "* Gráfica ilustrativa, no es un estudio.",
    },
  });
  assert.equal(acceptsChartFootnote(donut), true);
  assert.equal(acceptsChartFootnote(layer("graphic", "Tabla", { style: "table" })), false);
  assert.equal(acceptsChartFootnote(layer("graphic", "Tarjeta", { style: "plain" })), false);

  const layout = chartFootnoteLayout(donut);
  assert.ok(layout, "Debe reservar espacio para la nota al pie");
  assert.equal(layout.text, "* Gráfica ilustrativa, no es un estudio.");
  assert.ok(layout.innerHeight < donut.height && layout.y >= layout.innerHeight);

  // En cajas muy bajas (< 80 px) omite la nota para no aplastar la gráfica.
  assert.equal(chartFootnoteLayout({ ...donut, height: 60 }), null);

  // Contrato v1: acepta chartFootnote en gráficas y lo rechaza en rectángulos plain.
  const validDoc = blank("Gráfica con fuente", 1080, 1350, "#f5eee1");
  validDoc.layers.push(donut);
  assert.equal(documentSchema.safeParse(validDoc).success, true);

  const invalidDoc = blank("Rectángulo con fuente", 1080, 1350, "#f5eee1");
  invalidDoc.layers.push(
    layer("graphic", "Tarjeta", {
      style: "plain",
      design: { chartFootnote: "Fuente inválida" },
    }),
  );
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);

  // Al cambiar de estilo en el inspector (`donutChart` -> `plain`), limpia `chartFootnote`.
  const switched = patchBadgeDesign(donut, { style: "plain" });
  assert.equal(switched?.chartFootnote, undefined);
});
