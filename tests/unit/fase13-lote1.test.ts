import assert from "node:assert/strict";
import test from "node:test";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { evaluateLayerMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { planDocumentMotionStoryboard, planMotionStoryboardTimes } from "../../src/editor/motionStoryboardPlan";
import { paintedColors } from "../../src/editor/paletteAgreement";
import { acceptsPhotoWindowColor, photoWindowColor } from "../../src/editor/photoFramePaper";
import { decorativeFramePalette } from "../../src/editor/photoFrameTint";
import { foldDesignFields } from "../../src/editor/recipeDesignFields";

test("Fase 13 Lote 1 · storyboard captura el ~50 % visual de la salida exit según el carácter feel", () => {
  // En feel "suave" (easeInCubic), el punto medio visual (~50 % de opacidad/desplazamiento) ocurre cerca del 79 % de exitSpanMs.
  const base = blank("Storyboard exit", 1080, 1350);
  const title = layer("text", "Titular", {
    text: "Hola",
    motion: { entrance: "fadeUp", step: 0, exit: "fadeUp" },
  });
  const docSuave: TemplateDocument = {
    ...base,
    layers: [...base.layers, title],
    motion: { feel: "suave", holdSeconds: 2 },
  };
  const { summary: sumSuave, samples: samplesSuave } = planDocumentMotionStoryboard(docSuave);
  assert.equal(samplesSuave.length, 4);
  assert.match(samplesSuave[3].label, /Salida$/);
  const frameSuave = evaluateLayerMotion(title, samplesSuave[3].timeMs, docSuave.motion, sumSuave.totalDurationMs);
  assert.ok(
    frameSuave.opacityFactor >= 0.42 && frameSuave.opacityFactor <= 0.58,
    `se esperaba opacidad ~0.50 en salida suave, llegó ${frameSuave.opacityFactor}`,
  );

  // En feel "agil" (easeInQuad), el punto medio visual ocurre antes (~71 % de exitSpanMs) y también produce ~50 % visual.
  const docAgil: TemplateDocument = {
    ...docSuave,
    motion: { feel: "agil", holdSeconds: 2 },
  };
  const { summary: sumAgil, samples: samplesAgil } = planDocumentMotionStoryboard(docAgil);
  const frameAgil = evaluateLayerMotion(title, samplesAgil[3].timeMs, docAgil.motion, sumAgil.totalDurationMs);
  assert.ok(
    frameAgil.opacityFactor >= 0.42 && frameAgil.opacityFactor <= 0.58,
    `se esperaba opacidad ~0.50 en salida ágil, llegó ${frameAgil.opacityFactor}`,
  );

  // Verificar directamente que t4 en agil llega antes que en suave para el mismo resumen.
  const fakeSummary = { totalDurationMs: 4600, entranceEndMs: 1400, holdMs: 2600, loopable: false };
  const sSuave = planMotionStoryboardTimes(fakeSummary, "suave");
  const sAgil = planMotionStoryboardTimes(fakeSummary, "agil");
  assert.ok(sAgil[3].timeMs < sSuave[3].timeMs);
});

test("Fase 13 Lote 1 · photoWindowColor funciona en photoFilm/photoPolaroid, valida contrato v1, paleta, limpieza y receta", () => {
  const base = blank("Ventana foto", 1080, 1350);
  const film = layer("photo", "Película", {
    assetId: "studio-camara-fotografica",
    style: "photoFilm",
    design: { trackColor: "#141417", photoWindowColor: "#f7c92b", filmLabel: "35MM" },
  });
  const polaroid = layer("photo", "Polaroid", {
    assetId: "studio-cachorro-feliz",
    style: "photoPolaroid",
    design: { photoWindowColor: "#e0f2fe" },
  });
  const plain = layer("photo", "Plana", {
    assetId: "studio-laptop",
    style: "plain",
    design: { photoWindowColor: "#f7c92b" },
  });

  // 1. Reglas de aceptación y paleta decorativa.
  assert.equal(acceptsPhotoWindowColor(film), true);
  assert.equal(acceptsPhotoWindowColor(polaroid), true);
  assert.equal(acceptsPhotoWindowColor(plain), false);
  assert.equal(photoWindowColor(film), "#f7c92b");
  assert.equal(photoWindowColor(plain), null);

  const pal = decorativeFramePalette("photoFilm", "#141417", "#f7c92b");
  assert.equal(pal.windowBackdrop, "#f7c92b");
  assert.equal(pal.isDark, true);

  // 2. Validación Zod v1: acepta photoFilm y photoPolaroid, rechaza en plain.
  const okDoc = documentSchema.safeParse({ ...base, layers: [...base.layers, film, polaroid] });
  assert.equal(okDoc.success, true);

  const badDoc = documentSchema.safeParse({ ...base, layers: [...base.layers, plain] });
  assert.equal(badDoc.success, false);

  // 3. Acuerdo de paleta vigila tanto trackColor como photoWindowColor.
  const colors = paintedColors(film);
  assert.ok(colors.includes("#141417"));
  assert.ok(colors.includes("#f7c92b"));

  // 4. Al cambiar el estilo de photoFilm a photoRounded, limpia photoWindowColor y filmLabel automáticamente.
  const cleaned = patchBadgeDesign(film, { style: "photoRounded" });
  assert.equal(cleaned?.photoWindowColor, undefined);
  assert.equal(cleaned?.filmLabel, undefined);
  assert.equal(cleaned?.trackColor, "#141417");

  // 5. Receta mueve photoWindowColor desde la raíz de set hacia set.design.
  const rawSet: Record<string, unknown> = { style: "photoFilm", photoWindowColor: "#f6f1e7" };
  foldDesignFields(rawSet);
  assert.equal((rawSet.design as Record<string, unknown>)?.photoWindowColor, "#f6f1e7");
  assert.equal(rawSet.photoWindowColor, undefined);
});
