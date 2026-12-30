import assert from "node:assert/strict";
import test from "node:test";
import { renderLoopedChannelWithCrossfade } from "../../src/editor/audioTrack";
import {
  acceptsMarqueeMotion,
  evaluateLayerMotion,
  summarizeDocumentMotion,
} from "../../src/editor/layerMotion";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { buildChoreographyPatches } from "../../src/editor/motionChoreography";
import { composeLayerClipFunc } from "../../src/editor/motionGeometry";
import { layerMotionSchema } from "../../src/editor/motionRules";
import { foldMotionFields } from "../../src/editor/recipeMotionFields";

test("Fase 7.2 Lote 1: contratos Zod y regla semántica exclusiva de idle: marquee en textMarquee", () => {
  for (const entrance of ["zoomIn", "wipeUp", "wipeDown", "blurIn"] as const) {
    assert.equal(layerMotionSchema.parse({ entrance }).entrance, entrance);
  }
  assert.equal(layerMotionSchema.parse({ exit: "blurOut" }).exit, "blurOut");
  for (const idle of ["nudge", "marquee"] as const) {
    assert.equal(layerMotionSchema.parse({ idle }).idle, idle);
  }

  const marqueeLayer = layer("text", "Cinta", { style: "textMarquee", text: "QROMA · LIVE", motion: { idle: "marquee" } });
  const plainText = layer("text", "Normal", { text: "Hola", motion: { idle: "marquee" } });
  assert.equal(acceptsMarqueeMotion(marqueeLayer), true);
  assert.equal(acceptsMarqueeMotion(plainText), false);

  const okDoc = { ...blank("Marquee ok", 640, 640), layers: [blank("Marquee ok", 640, 640).layers[0], marqueeLayer] };
  const badDoc = { ...blank("Marquee bad", 640, 640), layers: [blank("Marquee bad", 640, 640).layers[0], plainText] };
  assert.equal(documentSchema.safeParse(okDoc).success, true);
  assert.equal(documentSchema.safeParse(badDoc).success, false);
});

test("Fase 7.2 Lote 1: zoomIn limpio, wipeUp/wipeDown, blurIn/blurOut, nudge periódico y marquee cíclico", () => {
  const card = { kind: "badge", style: "plain", assetId: null };

  // zoomIn limpio (0.88 -> 1.0 sin rebasar 1.0).
  const z0 = evaluateLayerMotion({ ...card, motion: { entrance: "zoomIn" } }, 0);
  const zMid = evaluateLayerMotion({ ...card, motion: { entrance: "zoomIn" } }, 264);
  const z1 = evaluateLayerMotion({ ...card, motion: { entrance: "zoomIn" } }, 600);
  assert.equal(z0.scale, 0.88);
  assert.ok(zMid.scale > 0.88 && zMid.scale < 1);
  assert.equal(z1.scale, 1);

  // wipeUp y wipeDown recortan verticalmente y liberan clipReveal al completar.
  const wuMid = evaluateLayerMotion({ ...card, motion: { entrance: "wipeUp" } }, 200);
  const wdMid = evaluateLayerMotion({ ...card, motion: { entrance: "wipeDown" } }, 200);
  assert.equal(wuMid.clipReveal?.direction, "up");
  assert.equal(wdMid.clipReveal?.direction, "down");

  const rectCalls: Array<[number, number, number, number]> = [];
  const upClip = composeLayerClipFunc(undefined, 200, 100, { direction: "up", progress: 0.5 });
  assert.ok(upClip);
  upClip!({ beginPath: () => {}, clip: () => {}, rect: (x, y, w, h) => rectCalls.push([x, y, w, h]) }, null);
  assert.equal(rectCalls[0]![1], 50); // emerge desde abajo: y = 100 - 50 = 50

  // blurIn (12 -> 0) y blurOut (0 -> 12).
  const bIn0 = evaluateLayerMotion({ ...card, motion: { entrance: "blurIn" } }, 0);
  const bIn1 = evaluateLayerMotion({ ...card, motion: { entrance: "blurIn" } }, 600);
  assert.equal(bIn0.blurPx, 12);
  assert.equal(bIn1.blurPx, 0);
  const bOutEnd = evaluateLayerMotion({ ...card, motion: { exit: "blurOut" } }, 2400, undefined, 2400);
  assert.equal(bOutEnd.blurPx, 12);
  assert.equal(bOutEnd.opacityFactor, 0);

  // nudge: activo en el primer 25 % del ciclo (2800 ms) y quieto en el 75 % restante.
  const nudgeActive = evaluateLayerMotion({ ...card, motion: { idle: "nudge" } }, 350);
  const nudgeRest = evaluateLayerMotion({ ...card, motion: { idle: "nudge" } }, 1400);
  assert.ok(nudgeActive.scale > 1.01);
  assert.equal(nudgeRest.scale, 1);
  assert.equal(nudgeRest.rotationOffset, 0);

  // marquee: progreso cíclico 0..1 en textMarquee y resumen loopable de 4200 ms.
  const mq = { kind: "text", style: "textMarquee", assetId: null, motion: { idle: "marquee" as const } };
  const mqHalf = evaluateLayerMotion(mq, 2100);
  assert.ok(Math.abs(mqHalf.marqueeProgress - 0.5) < 1e-6);
  const mqSum = summarizeDocumentMotion({ layers: [mq] });
  assert.equal(mqSum.loopable, true);
  assert.equal(mqSum.totalDurationMs, 4200);
});

test("Fase 7.2 Lote 1: renderLoopedChannelWithCrossfade mezcla costuras sin clics y respeta loop: false", () => {
  const sr = 1000;
  // Señal de 1 segundo (1000 muestras): primera mitad = 1.0, segunda mitad = -1.0 (salto máximo si no hubiera crossfade).
  const src = new Float32Array(1000);
  src.fill(1, 0, 500);
  src.fill(-1, 500, 1000);

  // Con loop = true y crossfade 0.2 s (200 muestras), la costura en stride=800 promedia suavemente de -1 a +1.
  const looped = renderLoopedChannelWithCrossfade(src, sr, 2000, 0, true, 0.2);
  assert.equal(looped.length, 2000);
  assert.ok(Math.abs(looped[800]! - -1) < 1e-4);
  assert.ok(Math.abs(looped[900]! - 0) < 0.02); // punto medio exacto del crossfade
  assert.ok(Math.abs(looped[999]! - 1) < 0.02);

  // Con loop = false, tras agotar las 1000 muestras originales queda en silencio (0).
  const once = renderLoopedChannelWithCrossfade(src, sr, 1500, 0, false, 0.2);
  assert.equal(once[999], -1);
  assert.equal(once[1000], 0);
  assert.equal(once[1499], 0);
});

test("Fase 7.2 Lote 1: alias de recipeMotionFields traducen zoomIn, wipeUp/Down, blurIn/Out, nudge y marquee", () => {
  const set: Record<string, unknown> = {
    motion: { entrance: "enfoque", exit: "desenfoque", idle: "guiño" },
  };
  foldMotionFields(set);
  assert.deepEqual(set.motion, { entrance: "blurIn", exit: "blurOut", idle: "nudge" });

  const set2: Record<string, unknown> = {
    motion: { entrance: "cortina-arriba", idle: "marquesina" },
  };
  foldMotionFields(set2);
  assert.deepEqual(set2.motion, { entrance: "wipeUp", idle: "marquee" });
});

test("Fase 7.2 Lote 2: choreograph asigna idle: marquee a textMarquee y idle: nudge a distintivos en dinamico", () => {
  const ticker = layer("text", "Banda", { style: "textMarquee", text: "EN VIVO", x: 0, y: 20, width: 1080, height: 60 });
  const cta = layer("badge", "CTA", { x: 200, y: 900, width: 400, height: 80, text: "Comprar" });
  const din = new Map(buildChoreographyPatches([ticker, cta], { preset: "dinamico" }).map((p) => [p.id, p.patch.motion]));
  assert.equal(din.get(ticker.id)?.idle, "marquee");
  assert.equal(din.get(cta.id)?.idle, "nudge");
});
