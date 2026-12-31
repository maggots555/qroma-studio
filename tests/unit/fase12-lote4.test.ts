import assert from "node:assert/strict";
import test from "node:test";
import { isInfoWarning, warningsOnlyMeasurementReport } from "../../src/editor/compactMeasurement";
import { blank, layer, type TemplateDocument } from "../../src/editor/model";
import {
  formatStoryboardSecond,
  planDocumentMotionStoryboard,
  planMotionStoryboardTimes,
} from "../../src/editor/motionStoryboardPlan";

test("Fase 12 Lote 4 · planMotionStoryboardTimes calcula 4 instantes clave en diseños animados, con salida y cíclicos", () => {
  // 1. Diseño estático -> arreglo vacío.
  assert.deepEqual(
    planMotionStoryboardTimes({ totalDurationMs: 0, entranceEndMs: 0, holdMs: 0, loopable: false }),
    [],
  );

  // 2. Diseño animado con entradas + pausa de lectura (sin salida).
  const normal = planMotionStoryboardTimes({ totalDurationMs: 4200, entranceEndMs: 1400, holdMs: 2800, loopable: false });
  assert.equal(normal.length, 4);
  assert.ok(normal[0].timeMs > 0 && normal[0].timeMs < normal[1].timeMs);
  assert.ok(normal[1].timeMs < normal[2].timeMs && normal[2].timeMs < normal[3].timeMs);
  assert.equal(normal[3].timeMs, 4200);
  assert.match(normal[0].label, /Inicio$/);
  assert.match(normal[3].label, /Final$/);

  // 3. Diseño con salida `exit` al cierre -> el 4.º cuadro captura la fase de salida.
  const withExit = planMotionStoryboardTimes({ totalDurationMs: 4600, entranceEndMs: 1400, holdMs: 2600, loopable: false });
  assert.equal(withExit.length, 4);
  assert.match(withExit[3].label, /Salida$/);
  assert.ok(withExit[3].timeMs > 4000 && withExit[3].timeMs < 4600);

  // 4. Diseño cíclico puro (`loopable: true`) -> 0 %, 25 %, 50 %, 75 %.
  const loop = planMotionStoryboardTimes({ totalDurationMs: 4000, entranceEndMs: 0, holdMs: 4000, loopable: true });
  assert.deepEqual(loop.map((s) => s.timeMs), [0, 1000, 2000, 3000]);
  assert.equal(formatStoryboardSecond(1540), "1.5 s");
});

test("Fase 12 Lote 4 · planDocumentMotionStoryboard soporta grupos animados y warningsOnly conserva motionStoryboard", () => {
  const base = blank("Storyboard grupo", 1080, 1350);
  const seal = layer("graphic", "Sello", { id: "s1", style: "waxSeal" });
  const heart = layer("graphic", "Corazón", { id: "h1", style: "heart" });
  const doc: TemplateDocument = {
    ...base,
    layers: [...base.layers, seal, heart],
    groups: [{ id: "g1", name: "Sello completo", layerIds: ["s1", "h1"], motion: { entrance: "bounceIn", step: 1 } }],
  };

  const { summary, samples } = planDocumentMotionStoryboard(doc);
  assert.equal(summary.animatedGroups, 1);
  assert.equal(samples.length, 4);

  // PHOTO_ZONE_CAMERA_CROP se clasifica como aviso informativo y warningsOnlyMeasurementReport conserva motionStoryboard.
  assert.equal(isInfoWarning({ code: "PHOTO_ZONE_CAMERA_CROP" }), true);
  const compact = warningsOnlyMeasurementReport({
    name: "Demo",
    width: 1080,
    height: 1350,
    safeArea: null,
    layers: doc.layers,
    warnings: [],
    motionStoryboard: "BASE64_STORYBOARD",
  });
  assert.equal(compact.motionStoryboard, "BASE64_STORYBOARD");
});
