import assert from "node:assert/strict";
import test from "node:test";
import { compactStyleNote } from "../../src/editor/compactCatalog";
import { blank, layer, paletteFontLimits, paletteSchema } from "../../src/editor/model";
import { paletteWarnings } from "../../src/editor/paletteAgreement";
import { shapeNotes } from "../../src/editor/shapeNotes";
import { timelineGeometry, timelineWarnings } from "../../src/editor/timelineGeometry";

test("Paquete 2 · timeline escala titleFontSize, detailFontSize y nodeRadius cuando chartFontSize es explícito", () => {
  const verticalExplicit = layer("graphic", "Pasos", {
    style: "timeline",
    x: 80,
    y: 380,
    width: 860,
    height: 570,
    design: {
      timelineOrientation: "vertical",
      timelineNumbered: true,
      chartFontSize: 28,
      timelineItems: [
        { date: "PASO 1", title: "Nota cuándo te disfrazas", detail: "¿Lo quiero yo o para encajar?" },
        { date: "PASO 2", title: "Baja el volumen a las redes", detail: "Silencia lo que te compara." },
        { date: "PASO 3", title: "Busca quien te deja ser", detail: "Tu yo real importa." },
      ],
    },
  });

  const geoVertical = timelineGeometry(verticalExplicit);
  // Sin el techo duro anterior de 24/19 px, el título y detalle responden al chartFontSize elegido.
  assert.equal(geoVertical.nodes[0].dateFontSize, 28);
  assert.ok(geoVertical.nodes[0].titleFontSize > 28, "El título debe tener mayor jerarquía que la fecha/paso");
  assert.ok(geoVertical.nodes[0].detailFontSize >= 24, "El detalle debe escalar proporcionalmente sin quedar capado en 19 px");
  assert.ok(geoVertical.nodeRadius >= 20, "El nodo numerado debe acompañar el tamaño grande del texto");

  // En horizontal (single y alternate) también respeta chartFontSize explícito sin capar en 21/17 o 22/18.
  const horizontalExplicit = layer("graphic", "Ruta", {
    style: "timeline",
    x: 80,
    y: 200,
    width: 1400,
    height: 360,
    design: {
      timelineOrientation: "horizontal",
      timelineLayout: "alternate",
      chartFontSize: 28,
      timelineItems: [
        { date: "T1", title: "Inicio", detail: "Base" },
        { date: "T2", title: "Avance", detail: "Escala" },
        { date: "T3", title: "Cierre", detail: "Entrega" },
      ],
    },
  });
  const geoHorizontal = timelineGeometry(horizontalExplicit);
  assert.equal(geoHorizontal.nodes[0].dateFontSize, 28);
  assert.ok(geoHorizontal.nodes[0].titleFontSize >= 27);
  assert.ok(geoHorizontal.nodes[0].detailFontSize >= 23);

  // En modo automático (sin chartFontSize), mantiene límites conservadores para no alterar plantillas previas.
  const verticalAuto = layer("graphic", "Auto", {
    style: "timeline",
    width: 860,
    height: 570,
    design: {
      timelineOrientation: "vertical",
      timelineItems: [
        { date: "2024", title: "A", detail: "Uno" },
        { date: "2025", title: "B", detail: "Dos" },
      ],
    },
  });
  const geoAuto = timelineGeometry(verticalAuto);
  assert.ok(geoAuto.nodes[0].dateFontSize <= 20);
  assert.ok(geoAuto.nodes[0].titleFontSize <= 24);
  assert.ok(geoAuto.nodes[0].detailFontSize <= 19);

  // Si chartFontSize crece demasiado para el alto de la caja vertical, TIMELINE_TIGHT avisa en lugar de encimar hitos.
  const tightDoc = blank("Timeline apretada", 1080, 1350, "#ffffff");
  tightDoc.layers.push(
    layer("graphic", "Pasos apretados", {
      style: "timeline",
      x: 80,
      y: 200,
      width: 860,
      height: 360,
      design: {
        timelineOrientation: "vertical",
        chartFontSize: 40,
        timelineItems: [
          { date: "PASO 1", title: "Uno", detail: "Detalle 1" },
          { date: "PASO 2", title: "Dos", detail: "Detalle 2" },
          { date: "PASO 3", title: "Tres", detail: "Detalle 3" },
          { date: "PASO 4", title: "Cuatro", detail: "Detalle 4" },
        ],
      },
    }),
  );
  const tightWarnings = timelineWarnings(tightDoc);
  assert.equal(tightWarnings.length, 1);
  assert.equal(tightWarnings[0].code, "TIMELINE_TIGHT");
  assert.match(tightWarnings[0].hint, /chartFontSize/);
});

test("Paquete 2 · notas compactas de globos exponen bubbleTailSide/Offset en la primera oración", () => {
  for (const style of ["speechBubble", "thoughtBubble", "shoutBubble"] as const) {
    const compact = compactStyleNote(shapeNotes[style]);
    assert.match(compact, /bubbleTailSide/i, `La nota compacta de ${style} debe mencionar bubbleTailSide`);
  }
});

test("Paquete 2 · acuerdo de paleta admite hasta 4 fuentes (display + subtítulo + cuerpo + acento) y rechaza 5", () => {
  assert.equal(paletteFontLimits.max, 4);
  assert.equal(
    paletteSchema.safeParse({
      colors: ["#f5eee1", "#16121a"],
      fonts: ["Anton", "Bricolage Grotesque", "Inter Variable", "Caveat"],
    }).success,
    true,
  );
  assert.equal(
    paletteSchema.safeParse({
      colors: ["#f5eee1", "#16121a"],
      fonts: ["Anton", "Bricolage Grotesque", "Inter Variable", "Caveat", "Arial"],
    }).success,
    false,
  );

  // Un documento con 4 fuentes acordadas (incluyendo Caveat para anotaciones) no dispara PALETTE_FONT.
  const doc = blank("Carrusel", 1080, 1350, "#f5eee1");
  doc.palette = {
    colors: ["#f5eee1", "#16121a"],
    fonts: ["Anton", "Bricolage Grotesque", "Inter Variable", "Caveat"],
  };
  doc.layers.push(
    layer("text", "Nota manuscrita", {
      x: 80,
      y: 80,
      width: 400,
      height: 80,
      text: "Respira",
      font: "Caveat",
      ink: "#16121a",
    }),
  );
  const warnings = paletteWarnings(doc);
  assert.equal(warnings.some((w) => w.code === "PALETTE_FONT"), false);
});
