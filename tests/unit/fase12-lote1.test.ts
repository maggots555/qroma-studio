import assert from "node:assert/strict";
import test from "node:test";
import { cutoutContentOverflowWarnings, type MeasuredCutoutLayer } from "../../src/editor/cutoutOverflowWarning";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { normalizeRecipe } from "../../src/editor/recipeShape";
import { layerContentBounds } from "../../src/editor/shapeContentBox";
import {
  acceptsDecorativeLayer,
  acceptsDecorativeText,
  decorativeTextPatch,
  isDecorativeLayer,
  isDecorativeText,
} from "../../src/editor/textDecorative";

/** Construye un documento temporal con las capas dadas para auditar validaciones del Lote 1. */
function makeDoc(layers: TemplateDocument["layers"]): TemplateDocument {
  const base = blank("Prueba Fase 12 Lote 1", 1080, 1350);
  return { ...base, layers };
}

test("Fase 12 Lote 1 · design.decorative funciona en texto y gráficos sin imagen, y sigue rechazando distintivos y fotos", () => {
  const textLayer = layer("text", "Marca", { text: "QROMA" });
  const graphicLayer = layer("graphic", "Sello", { style: "waxSeal" });
  const graphicWithAsset = layer("graphic", "Imagen gráfica", { style: "plain", assetId: "foto-1" });
  const badgeLayer = layer("badge", "Pastilla", { text: "NUEVO" });
  const photoLayer = layer("photo", "Foto", { assetId: "foto-1" });

  assert.equal(acceptsDecorativeText(textLayer), true);
  assert.equal(acceptsDecorativeText(graphicLayer), false);
  assert.equal(acceptsDecorativeLayer(textLayer), true);
  assert.equal(acceptsDecorativeLayer(graphicLayer), true);
  assert.equal(acceptsDecorativeLayer(graphicWithAsset), false);
  assert.equal(acceptsDecorativeLayer(badgeLayer), false);
  assert.equal(acceptsDecorativeLayer(photoLayer), false);

  const patched = { ...graphicLayer, ...decorativeTextPatch(graphicLayer, true) };
  assert.equal(isDecorativeLayer(patched), true);
  assert.equal(isDecorativeText(patched), false);
  assert.deepEqual(decorativeTextPatch(patched, false), { design: undefined });

  // Contrato Zod: acepta en gráfico sin imagen y rechaza en foto.
  assert.equal(documentSchema.safeParse(makeDoc([patched])).success, true);
  const badPhoto = { ...photoLayer, design: { decorative: true } };
  assert.equal(documentSchema.safeParse(makeDoc([badPhoto])).success, false);

  // normalizeRecipe sube decorative: true en capas graphic hacia set.design.decorative.
  const norm = normalizeRecipe({
    name: "Sello decorativo",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [{ op: "add", kind: "graphic", name: "Sello", set: { style: "waxSeal", decorative: true } }],
  }) as { changes: Array<{ set: { decorative?: boolean; design?: { decorative?: boolean } } }> };
  assert.equal(norm.changes[0].set.decorative, undefined);
  assert.equal(norm.changes[0].set.design?.decorative, true);
});

test("Fase 12 Lote 1 · CUTOUT_CONTENT_OVERFLOW respeta design.decorative: true en gráficos sobre un boleto", () => {
  const ticket = layer("graphic", "Boleto", {
    style: "ticket",
    x: 96,
    y: 1068,
    width: 888,
    height: 128,
  });
  const sealNormal = layer("graphic", "Sello normal", {
    style: "heart",
    x: 910,
    y: 1054,
    width: 64,
    height: 60,
  });
  const sealDecorative = layer("graphic", "Sello decorativo", {
    style: "heart",
    x: 910,
    y: 1054,
    width: 64,
    height: 60,
    design: { decorative: true },
  });

  const ticketBox = layerContentBounds(ticket);
  assert.ok(ticketBox, "El boleto debe exponer contentBox");

  const baseMeasured: MeasuredCutoutLayer[] = [
    { index: 0, name: ticket.name, kind: "graphic", bounds: { x: 96, y: 1068, width: 888, height: 128 }, contentBox: ticketBox },
    { index: 1, name: sealNormal.name, kind: "graphic", bounds: { x: 910, y: 1054, width: 64, height: 60 } },
  ];

  // Sin decorative: true sigue avisando y sugiriendo design.decorative: true.
  const warningsBefore = cutoutContentOverflowWarnings(makeDoc([ticket, sealNormal]), baseMeasured);
  assert.equal(warningsBefore.length, 1);
  assert.equal(warningsBefore[0].code, "CUTOUT_CONTENT_OVERFLOW");
  assert.match(warningsBefore[0].hint, /design\.decorative: true/);

  // Con design.decorative: true (aunque measured no precalcule decorative) queda silenciado limpiamente.
  const warningsAfter = cutoutContentOverflowWarnings(
    makeDoc([ticket, sealDecorative]),
    [
      baseMeasured[0],
      { index: 1, name: sealDecorative.name, kind: "graphic", bounds: { x: 910, y: 1054, width: 64, height: 60 } },
    ],
  );
  assert.equal(warningsAfter.length, 0);
});
