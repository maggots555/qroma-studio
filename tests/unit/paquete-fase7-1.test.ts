import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { evaluateAmbientBackground } from "../../src/editor/ambientBackgroundMotion";
import { pptxTransitions, resolvePptxTransition } from "../../src/editor/deckSourcePlan";
import { cleanDocumentMotion, documentMotionSchema } from "../../src/editor/documentMotion";
import { buildSlidesPptx } from "../../src/editor/exportPptx";
import { evaluateLayerMotion, summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { layer } from "../../src/editor/model";
import { buildChoreographyPatches } from "../../src/editor/motionChoreography";
import { composeLayerClipFunc, motionGroupTransform } from "../../src/editor/motionGeometry";
import {
  layerMotionSchema,
  motionCameras,
  motionEntrances,
  motionExits,
  motionIdles,
  motionTextReveals,
} from "../../src/editor/motionRules";
import { computeTransitionGeometry } from "../../src/editor/motionTransitions";
import { applyPhotoCameraMotion } from "../../src/editor/photoCameraMotion";
import { foldDocumentMotion, foldMotionFields } from "../../src/editor/recipeMotionFields";
import { maskUpLineState, typewriterCharCount } from "../../src/editor/wordTextReveal";

test("Fase 7.1 Lote 1: contratos Zod aceptan todas las nuevas variantes sin romper compatibilidad v1", () => {
  for (const entrance of ["bounceIn", "tiltIn", "wipeLeft", "wipeRight"] as const) {
    assert.ok(motionEntrances.includes(entrance));
    assert.equal(layerMotionSchema.parse({ entrance }).entrance, entrance);
  }
  for (const exit of ["tiltOut", "zoomOut"] as const) {
    assert.ok(motionExits.includes(exit));
    assert.equal(layerMotionSchema.parse({ exit }).exit, exit);
  }
  for (const idle of ["sway", "spinSlow", "shimmer"] as const) {
    assert.ok(motionIdles.includes(idle));
    assert.equal(layerMotionSchema.parse({ idle }).idle, idle);
  }
  for (const textReveal of ["maskUp", "typewriter"] as const) {
    assert.ok(motionTextReveals.includes(textReveal));
    assert.equal(layerMotionSchema.parse({ textReveal }).textReveal, textReveal);
  }
  for (const camera of ["panUp", "panDown", "zoomPan"] as const) {
    assert.ok(motionCameras.includes(camera));
    assert.equal(layerMotionSchema.parse({ camera }).camera, camera);
  }
  assert.equal(documentMotionSchema.parse({ ambientBackground: "flow" }).ambientBackground, "flow");
  assert.deepEqual(cleanDocumentMotion({ ambientBackground: "flow" }), { ambientBackground: "flow" });

  for (const tr of ["slideDown", "zoomOut", "fadeBlack"] as const) {
    assert.ok(pptxTransitions.includes(tr));
    assert.equal(resolvePptxTransition(tr), tr);
  }
});

test("Fase 7.1 Lote 1: entradas bounceIn, tiltIn, wipeLeft y wipeRight asientan limpias al finalizar", () => {
  const baseLayer = { kind: "badge", style: "plain", assetId: null };

  // bounceIn parte por debajo de 1 y asienta exactamente en 1.
  const bStart = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "bounceIn" } }, 0);
  const bMid = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "bounceIn" } }, 260);
  const bEnd = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "bounceIn" } }, 600);
  assert.equal(bStart.scale, 0.84);
  assert.ok(bMid.scale > 0.84 && bMid.scale <= 1.01);
  assert.equal(bEnd.scale, 1);
  assert.equal(bEnd.opacityFactor, 1);

  // tiltIn arranca en -6° y termina en 0°.
  const tStart = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "tiltIn" } }, 0);
  const tEnd = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "tiltIn" } }, 600);
  assert.equal(tStart.rotationOffset, -6);
  assert.equal(tEnd.rotationOffset, 0);

  // wipeLeft y wipeRight recortan durante la entrada y liberan clipReveal = null al terminar.
  const wMid = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "wipeLeft" } }, 200);
  const wEnd = evaluateLayerMotion({ ...baseLayer, motion: { entrance: "wipeLeft" } }, 600);
  assert.equal(wMid.clipReveal?.direction, "left");
  assert.ok((wMid.clipReveal?.progress ?? 0) > 0 && (wMid.clipReveal?.progress ?? 1) < 1);
  assert.equal(wEnd.clipReveal, null);
});

test("Fase 7.1 Lote 1: idles sway, spinSlow, shimmer y salidas tiltOut y zoomOut", () => {
  const baseLayer = { kind: "graphic", style: "waxSeal", assetId: null };

  // spinSlow da exactamente 360° en 10000 ms (ciclo loopable).
  const spinHalf = evaluateLayerMotion({ ...baseLayer, motion: { idle: "spinSlow" } }, 5000);
  const spinFull = evaluateLayerMotion({ ...baseLayer, motion: { idle: "spinSlow" } }, 10000);
  assert.equal(Math.round(spinHalf.rotationOffset), 180);
  assert.equal(Math.round(spinFull.rotationOffset), 360);
  const spinSummary = summarizeDocumentMotion({ layers: [{ ...baseLayer, motion: { idle: "spinSlow" } }] });
  assert.equal(spinSummary.loopable, true);
  assert.equal(spinSummary.totalDurationMs, 10000);

  // sway oscila dentro de [-2.5°, +2.5°].
  const swayPeak = evaluateLayerMotion({ ...baseLayer, motion: { idle: "sway" } }, 770);
  assert.ok(swayPeak.rotationOffset > 2.4 && swayPeak.rotationOffset <= 2.51);

  // shimmer nunca cae por debajo de 0.86.
  const shimMid = evaluateLayerMotion({ ...baseLayer, motion: { idle: "shimmer" } }, 1540);
  assert.ok(shimMid.opacityFactor >= 0.859 && shimMid.opacityFactor <= 0.87);

  // Salidas tiltOut y zoomOut al cierre del clip (clipDurationMs = 2400).
  const tiltExit = evaluateLayerMotion({ ...baseLayer, motion: { exit: "tiltOut" } }, 2400, undefined, 2400);
  assert.equal(tiltExit.opacityFactor, 0);
  assert.equal(tiltExit.rotationOffset, 6);

  const zoomExit = evaluateLayerMotion({ ...baseLayer, motion: { exit: "zoomOut" } }, 2400, undefined, 2400);
  assert.equal(zoomExit.opacityFactor, 0);
  assert.ok(Math.abs(zoomExit.scale - 0.9) < 1e-6);
});

test("Fase 7.1 Lote 1: wordTextReveal (maskUp y typewriter), photoCameraMotion (panUp/panDown/zoomPan) y ambient flow", () => {
  // maskUp: sube desde lineHeight hasta 0 por renglón.
  const m0 = maskUpLineState(0, 3, 0, 60);
  const mMid = maskUpLineState(1, 3, 0.5, 60);
  const m1 = maskUpLineState(2, 3, 1, 60);
  assert.equal(m0.visible, false);
  assert.equal(m0.offsetY, 60);
  assert.ok(mMid.visible && mMid.offsetY > 0 && mMid.offsetY < 60);
  assert.equal(m1.offsetY, 0);

  // typewriter: conteo monotónico de caracteres.
  assert.equal(typewriterCharCount(20, 0), 0);
  assert.equal(typewriterCharCount(20, 0.5), 10);
  assert.equal(typewriterCharCount(20, 1), 20);

  // Cámara vertical y diagonal.
  const photo = { kind: "photo", photoZoom: 1, focusX: 0.5, focusY: 0.5 };
  const upStart = applyPhotoCameraMotion(photo, "panUp", 0);
  const upEnd = applyPhotoCameraMotion(photo, "panUp", 1);
  assert.ok(upStart.focusY > upEnd.focusY && (upStart.photoZoom ?? 1) >= 1.12);

  const downStart = applyPhotoCameraMotion(photo, "panDown", 0);
  const downEnd = applyPhotoCameraMotion(photo, "panDown", 1);
  assert.ok(downStart.focusY < downEnd.focusY);

  const zpStart = applyPhotoCameraMotion(photo, "zoomPan", 0);
  const zpEnd = applyPhotoCameraMotion(photo, "zoomPan", 1);
  assert.ok((zpEnd.photoZoom ?? 1) > (zpStart.photoZoom ?? 1));
  assert.ok(zpEnd.focusX > zpStart.focusX && zpEnd.focusY < zpStart.focusY);

  // Fondo vivo `flow`: avanza 180° a la mitad del ciclo de 12000 ms.
  const bg = { kind: "background", style: "backgroundAurora", assetId: null, design: { angle: 45 } };
  const flowHalf = evaluateAmbientBackground(bg, "flow", 6000);
  assert.equal(flowHalf.layer.design?.angle, 225);
  const flowSummary = summarizeDocumentMotion({
    layers: [{ kind: "background", style: "backgroundAurora", assetId: null }],
    motion: { ambientBackground: "flow" },
  });
  assert.equal(flowSummary.loopable, true);
  assert.equal(flowSummary.totalDurationMs, 12000);
});

test("Fase 7.1 Lote 1: transiciones slideDown, zoomOut y fadeBlack + pivote centrado y composición de clipFunc", () => {
  const down = computeTransitionGeometry("slideDown", 0.5, 1080, 1350);
  assert.ok(down.prevY > 0 && down.nextY < 0);

  const zOut = computeTransitionGeometry("zoomOut", 0.5, 1080, 1350);
  assert.ok(zOut.prevScale < 1 && zOut.nextScale > 1 && zOut.nextAlpha > 0);

  const fbEarly = computeTransitionGeometry("fadeBlack", 0.25, 1080, 1350);
  const fbMid = computeTransitionGeometry("fadeBlack", 0.5, 1080, 1350);
  const fbLate = computeTransitionGeometry("fadeBlack", 0.75, 1080, 1350);
  const fbEnd = computeTransitionGeometry("fadeBlack", 1, 1080, 1350);
  assert.equal(fbEarly.nextAlpha, 0);
  assert.ok(fbEarly.blackOverlayAlpha > 0 && fbEarly.blackOverlayAlpha < 1);
  assert.equal(fbMid.blackOverlayAlpha, 1);
  assert.equal(fbLate.nextAlpha, 1);
  assert.ok(fbLate.blackOverlayAlpha > 0 && fbLate.blackOverlayAlpha < 1);
  assert.equal(fbEnd.blackOverlayAlpha, 0);

  // Pivote centrado para rotationOffset.
  const tr = motionGroupTransform(
    { x: 100, y: 200, width: 80, height: 40, rotation: 0, opacity: 1 },
    { opacityFactor: 1, offsetX: 0, offsetY: 0, scale: 1, rotationOffset: 15 },
    true,
    false,
  );
  assert.equal(tr.x, 140);
  assert.equal(tr.y, 220);
  assert.equal(tr.offsetX, 40);
  assert.equal(tr.offsetY, 20);
  assert.equal(tr.rotation, 15);

  // Composición de clipFunc: intersecta baseClip + rect de cortina.
  const calls: string[] = [];
  const baseClip = () => { calls.push("base"); };
  const composed = composeLayerClipFunc(baseClip, 200, 100, { direction: "left", progress: 0.5 });
  assert.ok(composed);
  composed!(
    {
      beginPath: () => calls.push("beginPath"),
      rect: () => calls.push("rect"),
      clip: () => calls.push("clip"),
    },
    null,
  );
  assert.deepEqual(calls, ["base", "clip", "beginPath", "rect"]);
});

test("Fase 7.1 Lote 1: alias en español/inglés de recipeMotionFields", () => {
  const layerSet: Record<string, unknown> = {
    motion: {
      entrance: "rebote",
      exit: "alejar",
      idle: "giro-lento",
      textReveal: "maquina",
      camera: "paneo-arriba",
    },
  };
  foldMotionFields(layerSet);
  assert.deepEqual(layerSet.motion, {
    entrance: "bounceIn",
    exit: "zoomOut",
    idle: "spinSlow",
    textReveal: "typewriter",
    camera: "panUp",
  });

  const recipe: Record<string, unknown> = { motion: { ambientBackground: "flujo" } };
  foldDocumentMotion(recipe);
  assert.deepEqual(recipe.motion, { ambientBackground: "flow" });
});

test("Fase 7.1 Lote 2: exportPptx emite OOXML oficial para slideDown, zoomOut y fadeBlack", () => {
  const minimalJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const zip = unzipSync(buildSlidesPptx([
    { image: minimalJpeg, format: "jpeg", width: 1080, height: 1350, name: "S1", transition: "slideDown" },
    { image: minimalJpeg, format: "jpeg", width: 1080, height: 1350, name: "S2", transition: "zoomOut" },
    { image: minimalJpeg, format: "jpeg", width: 1080, height: 1350, name: "S3", transition: "fadeBlack" },
  ], "Fase 7.1"));

  assert.match(strFromU8(zip["ppt/slides/slide1.xml"]), /<p:transition spd="med"><p:push dir="d"\/><\/p:transition>/);
  assert.match(strFromU8(zip["ppt/slides/slide2.xml"]), /<p:transition spd="med"><p:zoom dir="out"\/><\/p:transition>/);
  assert.match(strFromU8(zip["ppt/slides/slide3.xml"]), /<p:transition spd="med"><p:fade thruBlk="1"\/><\/p:transition>/);
});

test("Fase 7.1 Lote 2: choreograph integra maskUp, panUp/zoomPan, tiltIn+spinSlow/sway, bounceIn y wipeRight", () => {
  const headline = layer("text", "Titular", { x: 80, y: 120, width: 900, height: 180, fontSize: 64, text: "Línea uno\nLínea dos" });
  const tallPhoto = layer("photo", "Retrato", { x: 80, y: 340, width: 400, height: 640, fit: "cover", assetId: "foto-1" });
  const seal = layer("graphic", "Sello", { x: 760, y: 340, width: 180, height: 180, style: "waxSeal" });
  const tape = layer("graphic", "Cinta", { x: 520, y: 340, width: 180, height: 50, style: "washiTape" });
  const cta = layer("badge", "CTA", { x: 80, y: 1040, width: 320, height: 72, text: "Ver más" });
  const bar = layer("graphic", "Barra", { x: 80, y: 300, width: 420, height: 16, style: "plain" });

  const editorial = new Map(buildChoreographyPatches([headline, tallPhoto], { preset: "editorial" }).map((p) => [p.id, p.patch.motion]));
  assert.equal(editorial.get(headline.id)?.textReveal, "maskUp");
  assert.equal(editorial.get(tallPhoto.id)?.camera, "panUp");

  const dinamico = new Map(buildChoreographyPatches([seal, tape, cta], { preset: "dinamico" }).map((p) => [p.id, p.patch.motion]));
  assert.equal(dinamico.get(seal.id)?.entrance, "tiltIn");
  assert.equal(dinamico.get(seal.id)?.idle, "spinSlow");
  assert.equal(dinamico.get(tape.id)?.entrance, "tiltIn");
  assert.equal(dinamico.get(tape.id)?.idle, "sway");
  assert.equal(dinamico.get(cta.id)?.entrance, "bounceIn");

  const datos = new Map(buildChoreographyPatches([bar], { preset: "datos" }).map((p) => [p.id, p.patch.motion]));
  assert.equal(datos.get(bar.id)?.entrance, "wipeRight");
});
