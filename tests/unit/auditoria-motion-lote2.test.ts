import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { describeCanvas } from "../../src/editor/aiWork";
import { applyAudioEnvelope } from "../../src/editor/audioTrack";
import { compactCatalogSchema } from "../../src/editor/compactCatalog";
import { documentMotionSchema } from "../../src/editor/documentMotion";
import { blank, layer } from "../../src/editor/model";
import { choreographChangeSchema } from "../../src/editor/motionChoreography";
import { layerMotionSchema, motionEntrances } from "../../src/editor/motionRules";
import { compositeSlideTransition } from "../../src/editor/motionTransitions";
import { applyPhotoCameraMotion } from "../../src/editor/photoCameraMotion";
import { duplicateAsNextSlide, planDuplicateSlideSeries } from "../../src/editor/seriesPlan";

test("Lote 2 · compactCatalogSchema incluye todos los 16 motion.entrance, doc.motion en raíz y speed de choreograph", () => {
  const realSubsetSchema = z.object({
    name: z.string(),
    base: z.discriminatedUnion("type", [
      z.object({ type: z.literal("blank"), width: z.number().int().min(1).max(8192) }),
    ]),
    motion: documentMotionSchema.nullable().optional(),
    changes: z.array(
      z.discriminatedUnion("op", [
        z.object({
          op: z.literal("edit"),
          layer: z.string(),
          set: z.object({ motion: layerMotionSchema.nullable().optional() }),
        }),
        choreographChangeSchema(z.string()),
      ]),
    ),
  });
  const jsonSchema = z.toJSONSchema(realSubsetSchema) as Record<string, unknown>;
  const compact = compactCatalogSchema(jsonSchema) as {
    motion?: { fields: string[]; values: Record<string, unknown>; ranges: Record<string, string>; nullable: boolean };
    operations: Record<string, { ranges?: Record<string, string> }>;
    layerSet: { values?: Record<string, unknown> };
  };

  assert.deepEqual(compact.layerSet.values?.["motion.entrance"], [...motionEntrances]);
  assert.ok(compact.motion, "Debe publicar el resumen de doc.motion en raíz");
  assert.ok(compact.motion.fields.includes("ambientBackground"));
  assert.deepEqual(compact.motion.values.ambientBackground, ["none", "breathe", "drift", "flow"]);
  assert.ok(compact.motion.ranges.speed);
  assert.ok(compact.operations.choreograph?.ranges?.speed);
});

test("Lote 2 · describeCanvas expone doc.motion y layer.motion para paridad del agente BYOK", () => {
  const doc = {
    ...blank("Animado BYOK", 1080, 1080),
    motion: { speed: 1.2, holdSeconds: 2.5, ambientBackground: "breathe" as const },
  };
  doc.layers.push(
    layer("text", "Titular", { text: "Hola", motion: { entrance: "fadeUp", textReveal: "maskUp", step: 1 } }),
    layer("text", "Estático", { text: "Sin motion" }),
  );
  const snapshot = describeCanvas(doc);
  assert.deepEqual(snapshot.motion, { speed: 1.2, holdSeconds: 2.5, ambientBackground: "breathe" });
  const animated = snapshot.layers.find((l) => l.name === "Titular");
  const staticLayer = snapshot.layers.find((l) => l.name === "Estático");
  assert.deepEqual(animated?.motion, { entrance: "fadeUp", textReveal: "maskUp", step: 1 });
  assert.equal("motion" in (staticLayer ?? {}), false);
});

test("Lote 2 · planDuplicateSlideSeries y duplicateAsNextSlide conservan transition y autoAdvanceSeconds", () => {
  const base = {
    ...blank("Lámina 01", 1080, 1350),
    revision: 2,
    series: {
      id: "serie-prueba",
      name: "Mi Serie",
      order: 1,
      transition: "fadeBlack" as const,
      autoAdvanceSeconds: 5.5,
    },
  };
  const plan = planDuplicateSlideSeries(base, [base]);
  assert.deepEqual(plan.copySeries, {
    id: "serie-prueba",
    name: "Mi Serie",
    order: 2,
    transition: "fadeBlack",
    autoAdvanceSeconds: 5.5,
  });

  const copy = duplicateAsNextSlide(base, [base]);
  assert.equal(copy.name, "Lámina 02");
  assert.equal(copy.series?.transition, "fadeBlack");
  assert.equal(copy.series?.autoAdvanceSeconds, 5.5);
});

test("Lote 2 · applyAudioEnvelope con audibleFrames desvanece el final real de la pista cuando loop es false", () => {
  const sampleRate = 1000;
  // Video de 4 s (4000 muestras), pista audible solo en los primeros 2 s (2000 muestras) y silencio después.
  const samples = new Float32Array(4000);
  samples.fill(1, 0, 2000);
  const enveloped = applyAudioEnvelope(
    samples,
    sampleRate,
    { volume: 1, fadeInSeconds: 0.2, fadeOutSeconds: 0.5 },
    2000,
  );
  // Mitad de la pista audible conserva volumen pleno (~1).
  assert.ok(enveloped[1000]! > 0.98);
  // Última muestra audible (índice 1999) llega a 0 suave (sin corte seco).
  assert.equal(enveloped[1999], 0);
  // Mitad del fadeOut (índice 1750) está cerca de 0.5.
  assert.ok(enveloped[1750]! > 0.45 && enveloped[1750]! < 0.55);
  // Tramo de silencio posterior sigue exactamente en 0.
  assert.equal(enveloped[2500], 0);
});

test("Lote 2 · zoomOut dibuja nextCanvas detrás a escala >= 1 sin dejar bordes blancos en láminas oscuras", () => {
  const calls: Array<{ img: unknown; alpha: number; w: number; h: number }> = [];
  let alpha = 1;
  const fakeCtx = {
    save() {},
    restore() {},
    fillRect() {},
    set fillStyle(_v: string) {},
    get globalAlpha() { return alpha; },
    set globalAlpha(v: number) { alpha = v; },
    drawImage(img: unknown, _x: number, _y: number, w: number, h: number) {
      calls.push({ img, alpha, w, h });
    },
  } as unknown as CanvasRenderingContext2D;

  const prev = { tag: "prev" } as unknown as CanvasImageSource;
  const next = { tag: "next" } as unknown as CanvasImageSource;
  compositeSlideTransition(fakeCtx, prev, next, { kind: "zoomOut", progress: 0.5 }, 1000, 1000);

  assert.equal(calls.length, 2);
  // Primero se dibuja `next` escalado >= 100 % a alfa 1 (cubre todo el borde), y encima `prev` encogiéndose y desvaneciendo.
  assert.equal(calls[0]!.img, next);
  assert.equal(calls[0]!.alpha, 1);
  assert.ok(calls[0]!.w >= 1000 && calls[0]!.h >= 1000);
  assert.equal(calls[1]!.img, prev);
  assert.ok(calls[1]!.alpha > 0.45 && calls[1]!.alpha < 0.55);
  assert.ok(calls[1]!.w < 1000);
});

test("Lote 2 · applyPhotoCameraMotion en fit: contain convierte paneos a zoomIn sin invertir dirección", () => {
  const cutout = { kind: "photo", fit: "contain", photoZoom: 1, focusX: 0.5, focusY: 0.5 };
  const panned = applyPhotoCameraMotion(cutout, "panLeft", 0.5);
  assert.equal(panned.focusX, 0.5);
  assert.equal(panned.focusY, 0.5);
  assert.ok((panned.photoZoom ?? 1) > 1);

  // En `fit: "cover"` conserva intacto el paneo direccional sobre `focusX`.
  const cover = { kind: "photo", fit: "cover", photoZoom: 1, focusX: 0.5, focusY: 0.5 };
  const coverPan = applyPhotoCameraMotion(cover, "panLeft", 0);
  assert.notEqual(coverPan.focusX, 0.5);
});
