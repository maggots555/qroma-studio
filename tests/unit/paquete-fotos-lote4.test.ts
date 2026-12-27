import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptsBadgeBorder } from "../../src/editor/badgeBorder.ts";
import { collageGraphicStyles, isCollageGraphicStyle } from "../../src/editor/collageGraphics.ts";
import { cutoutContentOverflowWarnings } from "../../src/editor/cutoutOverflowWarning.ts";
import { decorationBehindTextWarnings } from "../../src/editor/decorationBehindTextWarning.ts";
import { graphics } from "../../src/editor/graphics.ts";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { hasShapeContentBox, layerContentBounds } from "../../src/editor/shapeContentBox.ts";
import { shapeNotes } from "../../src/editor/shapeNotes.ts";

test("las 4 formas nativas de collage están registradas, aceptan borde y validan en documentSchema", () => {
  assert.deepEqual([...collageGraphicStyles], ["waxSeal", "washiTape", "handHeart", "handUnderline"]);

  const doc = blank("Collage nativo", 1080, 1350);
  for (const style of collageGraphicStyles) {
    assert.equal(isCollageGraphicStyle(style), true);
    const meta = graphics[style];
    assert.ok(meta, `${style} debe existir en graphics`);
    assert.ok(meta.path.length > 10, `${style} debe tener un contorno SVG`);
    assert.ok(shapeNotes[style]?.length, `${style} debe tener nota en shapeNotes`);

    const item = layer("graphic", meta.name, {
      style,
      x: 100,
      y: 100,
      width: meta.width * 2,
      height: meta.height * 2,
      color: "#c93843",
      design: { badgeBorderWidth: 2, badgeBorderColor: "#2a2124" },
    });
    assert.equal(acceptsBadgeBorder(item), true, `${style} debe admitir borde`);
    doc.layers.push(item);
  }
  assert.equal(documentSchema.safeParse(doc).success, true);

  // waxSeal y washiTape exponen contentBox seguro para anclar iniciales, ♥ o notas.
  const seal = layer("graphic", "Lacre", { style: "waxSeal", x: 200, y: 200, width: 140, height: 140, color: "#8f6a99" });
  const tape = layer("graphic", "Washi", { style: "washiTape", x: 200, y: 400, width: 200, height: 48, color: "#f4d8d6" });
  assert.equal(hasShapeContentBox(seal), true);
  assert.equal(hasShapeContentBox(tape), true);
  const sealBox = layerContentBounds(seal)!;
  const tapeBox = layerContentBounds(tape)!;
  assert.ok(sealBox.width > 50 && sealBox.width < 100);
  assert.ok(tapeBox.width > 140 && tapeBox.height > 20);
});

test("CUTOUT_CONTENT_OVERFLOW audita formas vectoriales contenedor (waxSeal, washiTape) sin falsos positivos", () => {
  const doc = blank("Overflow formas vectoriales", 1080, 1350);
  const seal = layer("graphic", "SelloFondo", { style: "waxSeal", x: 380, y: 400, width: 260, height: 260, color: "#c96175" });
  const sealOverflow = layer("text", "TextoSobreLacre", { x: 300, y: 490, width: 420, height: 80, fontSize: 48, text: "TE QUIERO" });
  const sealHeart = layer("text", "InicialLacre", { x: 470, y: 495, width: 80, height: 50, fontSize: 36, text: "♥" });
  const tape = layer("graphic", "WashiDer", { style: "washiTape", x: 650, y: 200, width: 220, height: 54, color: "#f2d5c4" });
  const tapeTextOk = layer("text", "NotaWashi", { x: 690, y: 212, width: 140, height: 30, fontSize: 20, text: "JUNIO 2026" });
  const polaroid = layer("graphic", "MarcoPolaroid", { style: "polaroidFrame", x: 80, y: 120, width: 320, height: 370, color: "#ffffff" });
  const textOnPolaroid = layer("text", "TextoPolaroid", { x: 110, y: 430, width: 260, height: 40, fontSize: 24, text: "Verano" });
  const giantCircle = layer("graphic", "FondoCirculo", { style: "circle", x: 0, y: 0, width: 1080, height: 1350, color: "#f5ece4" });
  const faintCircle = layer("graphic", "MarcaAgua", { style: "circle", x: 100, y: 800, width: 240, height: 240, opacity: 0.15, color: "#d6a9a5" });
  const textOnFaint = layer("text", "TextoMarca", { x: 110, y: 890, width: 220, height: 50, fontSize: 32, text: "Hola mundo" });
  const blurredHalo = layer("graphic", "HaloCalma", { style: "circle", x: 160, y: 240, width: 760, height: 760, opacity: 0.65, color: "#d6d9f0", design: { blur: 100 } });
  const textOnHalo = layer("text", "TituloCalma", { x: 200, y: 192, width: 680, height: 90, fontSize: 64, text: "Tu calma" });

  doc.layers.push(giantCircle, blurredHalo, seal, sealOverflow, sealHeart, tape, tapeTextOk, polaroid, textOnPolaroid, faintCircle, textOnFaint, textOnHalo);

  const sealBox = layerContentBounds(seal)!;
  const tapeBox = layerContentBounds(tape)!;
  const measured = [
    { index: 1, name: giantCircle.name, kind: "graphic" as const, bounds: { x: 0, y: 0, width: 1080, height: 1350 }, contentBox: layerContentBounds(giantCircle)! },
    { index: 2, name: blurredHalo.name, kind: "graphic" as const, bounds: { x: 160, y: 240, width: 760, height: 760 }, contentBox: layerContentBounds(blurredHalo)! },
    { index: 3, name: seal.name, kind: "graphic" as const, bounds: { x: 380, y: 400, width: 260, height: 260 }, contentBox: sealBox },
    { index: 4, name: sealOverflow.name, kind: "text" as const, bounds: { x: 300, y: 490, width: 420, height: 80 }, text: { bounds: { x: 363.7, y: 490, width: 292.6, height: 49.9 }, fontSize: 48 } },
    { index: 5, name: sealHeart.name, kind: "text" as const, bounds: { x: 470, y: 495, width: 80, height: 50 }, text: { bounds: { x: 492, y: 505, width: 35, height: 45 }, fontSize: 36 } },
    { index: 6, name: tape.name, kind: "graphic" as const, bounds: { x: 650, y: 200, width: 220, height: 54 }, contentBox: tapeBox },
    { index: 7, name: tapeTextOk.name, kind: "text" as const, bounds: { x: 690, y: 212, width: 140, height: 30 }, text: { bounds: { x: 700, y: 215, width: 120, height: 24 }, fontSize: 20 } },
    { index: 8, name: polaroid.name, kind: "graphic" as const, bounds: { x: 80, y: 120, width: 320, height: 370 }, contentBox: layerContentBounds(polaroid)! },
    { index: 9, name: textOnPolaroid.name, kind: "text" as const, bounds: { x: 110, y: 430, width: 260, height: 40 }, text: { bounds: { x: 120, y: 435, width: 240, height: 30 }, fontSize: 24 } },
    { index: 10, name: faintCircle.name, kind: "graphic" as const, bounds: { x: 100, y: 800, width: 240, height: 240 }, contentBox: layerContentBounds(faintCircle)! },
    { index: 11, name: textOnFaint.name, kind: "text" as const, bounds: { x: 110, y: 890, width: 220, height: 50 }, text: { bounds: { x: 110, y: 895, width: 220, height: 40 }, fontSize: 32 } },
    { index: 12, name: textOnHalo.name, kind: "text" as const, bounds: { x: 200, y: 192, width: 680, height: 90 }, text: { bounds: { x: 200, y: 200, width: 680, height: 64 }, fontSize: 64 } },
  ];

  const warnings = cutoutContentOverflowWarnings(doc, measured);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "CUTOUT_CONTENT_OVERFLOW");
  assert.equal(warnings[0].layer, "TextoSobreLacre");
  assert.equal(warnings[0].target, "SelloFondo");
  assert.ok(warnings[0].overflowPx.left > 80);
  assert.ok(warnings[0].overflowPx.right > 80);
  assert.ok(warnings[0].recommendedFontSize !== undefined && warnings[0].recommendedFontSize < 48);
});

test("DECORATION_BEHIND_TEXT detecta adornos vectoriales ruidosos y omite subrayados, tramas y contenedores", () => {
  const doc = blank("Adornos vectoriales detrás de texto", 1080, 1350);
  const heart = layer("graphic", "CorazonDetrasTexto", { style: "handHeart", x: 400, y: 760, width: 220, height: 220, opacity: 0.35, color: "#d46a6a" });
  const underline = layer("graphic", "Subrayado", { style: "handUnderline", x: 300, y: 830, width: 420, height: 26, color: "#c96175" });
  const paper = layer("graphic", "PapelFibra", { style: "patPaperFiber", x: 0, y: 0, width: 1080, height: 1350, opacity: 0.12, ink: "#8a7568" });
  const marker = layer("graphic", "Resaltador", { style: "highlighter", x: 300, y: 825, width: 420, height: 60, color: "#f3e5ab" });
  const seal = layer("graphic", "Lacre", { style: "waxSeal", x: 380, y: 400, width: 260, height: 260, color: "#c96175" });
  const textOnHeart = layer("text", "Siempre juntos", { x: 300, y: 835, width: 420, height: 70, fontSize: 40, text: "Siempre juntos" });
  const textOnSeal = layer("text", "TE QUIERO", { x: 300, y: 490, width: 420, height: 80, fontSize: 48, text: "TE QUIERO" });
  const diagonal = layer("graphic", "Diagonal", { style: "diagonalFine", x: 250, y: 800, width: 500, height: 140, color: "#e8d5d5" });

  doc.layers.push(paper, seal, heart, underline, marker, diagonal, textOnSeal, textOnHeart);

  const measured = [
    { index: 1, name: paper.name, kind: "graphic" as const, bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    { index: 2, name: seal.name, kind: "graphic" as const, bounds: { x: 380, y: 400, width: 260, height: 260 }, contentBox: layerContentBounds(seal)! },
    { index: 3, name: heart.name, kind: "graphic" as const, bounds: { x: 400, y: 760, width: 220, height: 220 } },
    { index: 4, name: underline.name, kind: "graphic" as const, bounds: { x: 300, y: 830, width: 420, height: 26 } },
    { index: 5, name: marker.name, kind: "graphic" as const, bounds: { x: 300, y: 825, width: 420, height: 60 } },
    { index: 6, name: diagonal.name, kind: "graphic" as const, bounds: { x: 250, y: 800, width: 500, height: 140 } },
    { index: 7, name: textOnSeal.name, kind: "text" as const, bounds: { x: 300, y: 490, width: 420, height: 80 }, text: { bounds: { x: 363.7, y: 490, width: 292.6, height: 49.9 } } },
    { index: 8, name: textOnHeart.name, kind: "text" as const, bounds: { x: 300, y: 835, width: 420, height: 70 }, text: { bounds: { x: 353, y: 835, width: 314, height: 41.6 } } },
  ];

  const warnings = decorationBehindTextWarnings(doc, measured);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "DECORATION_BEHIND_TEXT");
  assert.equal(warnings[0].layer, "Siempre juntos");
  assert.equal(warnings[0].target, "CorazonDetrasTexto");
  assert.equal(warnings[0].severity, "info");
  assert.match(warnings[0].hint, /El adorno/);
});
