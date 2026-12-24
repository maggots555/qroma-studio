import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { blank, copyPiece, copyTemplate, documentSchema, layer, resizeCanvas } from "../../src/editor/model.ts";
import { badgeCornerRadius } from "../../src/editor/badgeLayout.ts";
import { acceptsCornerRadius, resolveCornerRadiusPx } from "../../src/editor/cornerRadius.ts";
import { buildSlidesPptx } from "../../src/editor/exportPptx.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { rectCornerRadius } from "../../src/editor/rectDesign.ts";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition.ts";
import { documentWithNotes, normalizeSpeakerNotes, rememberNotes, speakerNotesLimit } from "../../src/editor/speakerNotes.ts";

// JPEG mínimo válido (SOI + APP0 + EOI) suficiente para verificar el empaquetado OOXML del `.pptx`.
const minimalJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

test("cornerRadius aplica un radio fijo exacto en px en tarjetas, cápsulas y photoRounded y escala con el lienzo", () => {
  const shortCard = layer("graphic", "Corta", {
    style: "plain",
    width: 400,
    height: 120,
    design: { frameCut: 20, cornerRadius: 16 },
  });
  const tallCard = layer("graphic", "Alta", {
    style: "plain",
    width: 400,
    height: 500,
    design: { frameCut: 20, cornerRadius: 16 },
  });
  // Ambas tarjetas comparten exactamente 16 px aunque sus alturas difieran por más de 4×.
  assert.equal(rectCornerRadius(shortCard), 16);
  assert.equal(rectCornerRadius(tallCard), 16);

  // Si el radio pedido excede la mitad del lado más corto, se acota para no cruzar curvas.
  const narrowBadge = layer("badge", "Cápsula", {
    style: "plain",
    width: 200,
    height: 40,
    design: { cornerRadius: 100 },
  });
  assert.equal(badgeCornerRadius(narrowBadge), 20);

  // Sin cornerRadius conserva el comportamiento proporcional previo (`frameCut` %).
  const legacyCard = layer("graphic", "Clásica", {
    style: "plain",
    width: 400,
    height: 200,
    design: { frameCut: 10 },
  });
  assert.equal(rectCornerRadius(legacyCard), 20);

  // Fotos photoRounded sí aceptan cornerRadius; otros marcos y formas lo rechazan.
  assert.equal(acceptsCornerRadius(layer("photo", "Redondeada", { style: "photoRounded" })), true);
  assert.equal(acceptsCornerRadius(layer("photo", "Circular", { style: "photoRound" })), false);
  assert.equal(acceptsCornerRadius(layer("badge", "Cuadrada", { style: "badgeSquare" })), false);
  assert.equal(acceptsCornerRadius(layer("graphic", "Rect con imagen", { style: "plain", assetId: "foto-1" })), false);
  assert.equal(resolveCornerRadiusPx(layer("photo", "Circular", { style: "photoRound", design: { cornerRadius: 12 } }), 50), 50);

  // documentSchema rechaza cornerRadius en estilos incompatibles.
  const badDoc = blank("Inválida", 800, 600);
  badDoc.layers.push(layer("graphic", "Círculo", { style: "circle", design: { cornerRadius: 16 } }));
  assert.equal(documentSchema.safeParse(badDoc).success, false);

  // Cambiar a un estilo incompatible limpia cornerRadius automáticamente vía patchBadgeDesign.
  const cleaned = patchBadgeDesign(narrowBadge, { style: "badgeSquare" });
  assert.equal(cleaned?.cornerRadius, undefined);

  // Al redimensionar el lienzo a la mitad, cornerRadius se escala proporcionalmente (16 px → 8 px).
  const doc = blank("Escala", 1000, 1000);
  doc.layers.push(tallCard);
  const resized = resizeCanvas(doc, 500, 500);
  assert.equal(resized.layers[1].design?.cornerRadius, 8);
});

test("speakerNotes normaliza, valida, persiste en copias/series y se guarda en documentSchema v1", () => {
  assert.equal(normalizeSpeakerNotes("   \r\n  "), undefined);
  assert.equal(normalizeSpeakerNotes("Línea 1\r\nLínea 2"), "Línea 1\nLínea 2");

  const doc = blank("Portada SIGMA", 1920, 1080);
  const withNotes = documentWithNotes(doc, "Abrir con el reto operativo.\nDestacar 5 módulos.");
  assert.equal(withNotes.notes, "Abrir con el reto operativo.\nDestacar 5 módulos.");
  assert.equal(documentSchema.safeParse(withNotes).success, true);

  // Las copias independientes y piezas conservan las notas del orador.
  assert.equal(copyTemplate(withNotes).notes, withNotes.notes);
  assert.equal(copyPiece(withNotes).notes, withNotes.notes);

  // rememberNotes respeta undefined (conserva) y null (borra).
  rememberNotes(withNotes, undefined);
  assert.equal(withNotes.notes, "Abrir con el reto operativo.\nDestacar 5 módulos.");
  rememberNotes(withNotes, null);
  assert.equal("notes" in withNotes, false);

  // Exceder el límite máximo de caracteres se rechaza por Zod.
  const tooLong = { ...doc, notes: "a".repeat(speakerNotesLimit + 1) };
  assert.equal(documentSchema.safeParse(tooLong).success, false);

  // expandSeriesRecipe propaga `notes` a cada lámina individualmente.
  const expanded = expandSeriesRecipe({
    name: "Demo notas",
    base: { type: "blank", width: 1920, height: 1080 },
    slides: [
      { name: "01-inicio", notes: "Saludo inicial", changes: [] },
      { name: "02-fin", changes: [] },
    ],
  });
  assert.equal(expanded[0].recipe.notes, "Saludo inicial");
  assert.equal(expanded[1].recipe.notes, undefined);
});

test("buildSlidesPptx incrusta notesSlide OOXML válido solo en láminas con notas y escapa XML", () => {
  // Caso 1: sin notas no debe generar notesMaster ni notesSlides innecesarios.
  const plainZip = unzipSync(buildSlidesPptx([
    { image: minimalJpeg, format: "jpeg", width: 1920, height: 1080, name: "Lámina 1" },
  ], "Sin notas"));
  assert.equal(plainZip["ppt/notesMasters/notesMaster1.xml"], undefined);
  assert.equal(plainZip["ppt/notesSlides/notesSlide1.xml"], undefined);

  // Caso 2: notas en lámina 1 (con caracteres XML y salto de línea), sin notas en lámina 2.
  const pptxBytes = buildSlidesPptx([
    {
      image: minimalJpeg,
      format: "jpeg",
      width: 1920,
      height: 1080,
      name: "01 Portada",
      notes: "Explicar flujo Almacén <--> ST & margen \"real\"\nSegunda línea del guion",
    },
    {
      image: minimalJpeg,
      format: "jpeg",
      width: 1920,
      height: 1080,
      name: "02 Métricas",
      notes: "   ",
    },
  ], "SIGMA");
  const zip = unzipSync(pptxBytes);

  const contentTypes = strFromU8(zip["[Content_Types].xml"]);
  assert.match(contentTypes, /\/ppt\/notesMasters\/notesMaster1\.xml/);
  assert.match(contentTypes, /\/ppt\/notesSlides\/notesSlide1\.xml/);
  assert.doesNotMatch(contentTypes, /notesSlide2\.xml/);

  const presentation = strFromU8(zip["ppt/presentation.xml"]);
  assert.match(presentation, /<p:notesMasterIdLst><p:notesMasterId r:id="rId8"\/><\/p:notesMasterIdLst>/);

  const slide1Rels = strFromU8(zip["ppt/slides/_rels/slide1.xml.rels"]);
  assert.match(slide1Rels, /notesSlides\/notesSlide1\.xml/);
  const slide2Rels = strFromU8(zip["ppt/slides/_rels/slide2.xml.rels"]);
  assert.doesNotMatch(slide2Rels, /notesSlide/);

  const notes1 = strFromU8(zip["ppt/notesSlides/notesSlide1.xml"]);
  assert.match(notes1, /Almacén &lt;--&gt; ST &amp; margen &quot;real&quot;/);
  assert.match(notes1, /Segunda línea del guion/);
  assert.equal((notes1.match(/<a:p>/g) ?? []).length, 2);

  assert.ok(zip["ppt/notesMasters/_rels/notesMaster1.xml.rels"]);
  assert.ok(zip["ppt/notesSlides/_rels/notesSlide1.xml.rels"]);
});
