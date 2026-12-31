import assert from "node:assert/strict";
import test from "node:test";
import { localAudioPresets } from "../../scripts/qroma-local-audio.mjs";
import {
  ambientAudioPresetMeta,
  ambientAudioPresets,
  ambientAudioProfiles,
} from "../../src/editor/ambientAudioProfiles";
import { isAmbientAudioPreset, synthesizeAmbientAudioPcm } from "../../src/editor/ambientAudioSynth";
import { blank, layer, type TemplateDocument } from "../../src/editor/model";
import { photoKeepZoneWarnings, projectPhotoKeepZones } from "../../src/editor/photoKeepZones";
import { hasExactPhotoFrameMask, pointInPhotoFrame, shapeFrameOverlapSize } from "../../src/editor/photoShapeGeometry";

test("Fase 12.1 · marcos vectoriales huecos (photoCorners, frame, ovalFrame) no disparan falsos PHOTO_ZONE_COVERED en su centro", () => {
  const imageSize = { width: 1000, height: 1000 };
  const photo = layer("photo", "Foto nuestra pared", {
    x: 274,
    y: 170,
    width: 532,
    height: 616,
    assetId: "nuestra_pared",
    fit: "cover",
    focusX: 0.5,
    focusY: 0.02,
    design: {
      photoKeepZones: [{ label: "Letrero nuestra...", x: 0.3, y: 0.02, width: 0.4, height: 0.08 }],
    },
  });
  // `photoCorners` dibujado *encima* de la foto abrazando las 4 esquinas exteriores: su centro superior es hueco.
  const corners = layer("graphic", "Esquineros cierre", {
    style: "photoCorners",
    x: 258,
    y: 154,
    width: 564,
    height: 648,
    color: "#f4e4d6",
    opacity: 0.55,
    design: { stroke: 45 },
  });
  const frame = layer("graphic", "Marco fino", {
    style: "frame",
    x: 258,
    y: 154,
    width: 564,
    height: 648,
    design: { stroke: 45 },
  });
  const oval = layer("graphic", "Marco oval", {
    style: "ovalFrame",
    x: 258,
    y: 154,
    width: 564,
    height: 648,
    design: { stroke: 45 },
  });

  assert.equal(hasExactPhotoFrameMask(corners), true);
  assert.equal(hasExactPhotoFrameMask(frame), true);
  assert.equal(hasExactPhotoFrameMask(oval), true);

  // El centro de todos los marcos huecos debe dar false, mientras el borde/escuadra da true.
  assert.equal(pointInPhotoFrame(corners, 540, 478), false);
  assert.equal(pointInPhotoFrame(corners, 264, 160), true);
  assert.equal(pointInPhotoFrame(frame, 540, 478), false);
  assert.equal(pointInPhotoFrame(frame, 262, 478), true);
  assert.equal(pointInPhotoFrame(oval, 540, 478), false);
  assert.equal(pointInPhotoFrame(oval, 540, 158), true);

  // Con photoCorners encima de la foto, el letrero centrado arriba NO debe disparar PHOTO_ZONE_COVERED.
  const keepZones = projectPhotoKeepZones(photo, imageSize);
  const doc: TemplateDocument = { ...blank("Hueco", 1080, 1350), layers: [photo, corners] };
  const warnings = photoKeepZoneWarnings(doc, 0, keepZones, [
    { index: 0, name: photo.name, bounds: { x: 274, y: 170, width: 532, height: 616 } },
    { index: 1, name: corners.name, bounds: { x: 258, y: 154, width: 564, height: 648 } },
  ]);
  assert.equal(warnings.length, 0);

  // En cambio, si una zona protegida cae directamente sobre la esquina superior izquierda de la escuadra, sí detecta cruce.
  const cornerOverlap = shapeFrameOverlapSize(
    corners,
    { x: 258, y: 154, width: 564, height: 648 },
    { x: 258, y: 154, width: 40, height: 40 },
  );
  assert.ok(cornerOverlap.width > 10 && cornerOverlap.height > 10);
});

test("Fase 12.1 · nuevos ambientes musicales (romantico, curioso, rewind) están sincronizados y sintetizan PCM limpio", () => {
  // Paridad exacta entre motor del navegador (`ambientAudioPresets`) y CLI/MCP (`localAudioPresets`).
  assert.deepEqual([...ambientAudioPresets], [...localAudioPresets]);
  for (const preset of ["romantico", "curioso", "rewind"] as const) {
    assert.equal(isAmbientAudioPreset(preset), true);
    assert.ok(ambientAudioPresetMeta[preset].label.length > 0);
    assert.ok(ambientAudioPresetMeta[preset].hint.length > 0);
    assert.equal(ambientAudioProfiles[preset].chords.length, 4);
    assert.equal(ambientAudioProfiles[preset].chordsB.length, 4);

    // Sintetiza 1.5 s para validar forma de onda estéreo determinista, sin NaN ni saturación dura.
    const pcm = synthesizeAmbientAudioPcm(preset, 1500, { volume: 0.75, fadeInSeconds: 0.2, fadeOutSeconds: 0.3 });
    assert.equal(pcm.numberOfChannels, 2);
    assert.equal(pcm.channels[0].length, pcm.totalFrames);
    let maxAbs = 0;
    for (let i = 0; i < pcm.channels[0].length; i += 12) {
      const l = pcm.channels[0][i];
      const r = pcm.channels[1][i];
      assert.ok(Number.isFinite(l) && Number.isFinite(r), `Muestra no finita en ${preset}`);
      maxAbs = Math.max(maxAbs, Math.abs(l), Math.abs(r));
    }
    assert.ok(maxAbs > 0.05 && maxAbs <= 1, `Amplitud fuera de rango en ${preset}: ${maxAbs}`);
  }
});
