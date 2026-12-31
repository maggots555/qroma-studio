import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeSchemaForGemini } from "../../src/editor/aiProviders";
import {
  cleanLayerMotion,
  evaluateLayerMotion,
  layerMotionSchema,
  motionCameraIntensities,
  sanitizeInheritedMotion,
} from "../../src/editor/layerMotion";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { adaptMotionForLayer } from "../../src/editor/motionClipboard";
import { photoCameraKeepZoneWarnings } from "../../src/editor/photoCameraKeepZones";
import { applyPhotoCameraMotion, normalizeCameraIntensityValue } from "../../src/editor/photoCameraMotion";
import { projectPhotoKeepZones } from "../../src/editor/photoKeepZones";
import { normalizeRecipe } from "../../src/editor/recipeShape";
import { z } from "zod";

/** Construye un documento temporal con las capas dadas para las pruebas del Lote 2. */
function makeDoc(layers: TemplateDocument["layers"]): TemplateDocument {
  const base = blank("Prueba Fase 12 Lote 2", 1080, 1350);
  return { ...base, layers };
}

test("Fase 12 Lote 2 · applyPhotoCameraMotion dosifica zoom y paneo según cameraIntensity (subtle, normal, strong)", () => {
  const photo = { kind: "photo", fit: "cover", photoZoom: 1, focusX: 0.5, focusY: 0.5 };

  // En zoomIn al final del recorrido (progress = 1): subtle = +5 %, normal = +10 %, strong = +16 %.
  assert.equal(applyPhotoCameraMotion(photo, "zoomIn", 1, "subtle").photoZoom, 1.05);
  assert.equal(applyPhotoCameraMotion(photo, "zoomIn", 1, "normal").photoZoom, 1.1);
  assert.equal(applyPhotoCameraMotion(photo, "zoomIn", 1, "strong").photoZoom, 1.16);
  // Sin cuarto parámetro conserva exactamente el comportamiento normal retrocompatible.
  assert.equal(applyPhotoCameraMotion(photo, "zoomIn", 1).photoZoom, 1.1);

  // En panUp al inicio (progress = 0): subtle desplaza ±0.07 (zoom 1.06), strong ±0.203 (zoom 1.18).
  const subtlePan = applyPhotoCameraMotion(photo, "panUp", 0, "subtle");
  const strongPan = applyPhotoCameraMotion(photo, "panUp", 0, "strong");
  assert.equal(subtlePan.photoZoom, 1.06);
  assert.equal(subtlePan.focusY, 0.57);
  assert.equal(strongPan.photoZoom, 1.18);
  assert.ok(strongPan.focusY > subtlePan.focusY);

  // En fit: contain sigue degradando paneos a zoomIn respetando la intensidad elegida.
  const containCutout = { kind: "photo", fit: "contain", photoZoom: 1, focusX: 0.5, focusY: 0.5 };
  assert.equal(applyPhotoCameraMotion(containCutout, "panLeft", 1, "subtle").photoZoom, 1.05);
});

test("Fase 12 Lote 2 · contrato v1, limpieza, portapapeles, normalización y esquema Gemini para cameraIntensity", () => {
  assert.deepEqual([...motionCameraIntensities], ["subtle", "normal", "strong"]);
  assert.equal(normalizeCameraIntensityValue("sutil"), "subtle");
  assert.equal(normalizeCameraIntensityValue("expresiva"), "strong");
  assert.equal(normalizeCameraIntensityValue("medio"), "normal");

  // cleanLayerMotion descarta "normal" (valor por defecto) y conserva "subtle"/"strong" solo si hay camera activa.
  assert.deepEqual(cleanLayerMotion({ camera: "zoomIn", cameraIntensity: "normal" }), { camera: "zoomIn" });
  assert.deepEqual(cleanLayerMotion({ camera: "zoomIn", cameraIntensity: "subtle" }), { camera: "zoomIn", cameraIntensity: "subtle" });
  assert.equal(cleanLayerMotion({ camera: "none", cameraIntensity: "subtle" }), undefined);

  // Contrato Zod: acepta en photo con camera activa, rechaza sin camera y rechaza en text.
  const validPhoto = layer("photo", "Retrato", {
    assetId: "foto-1",
    motion: { camera: "zoomIn", cameraIntensity: "subtle" },
  });
  assert.equal(documentSchema.safeParse(makeDoc([validPhoto])).success, true);

  const orphanIntensity = layer("photo", "Retrato sin cámara", {
    assetId: "foto-1",
    motion: { entrance: "fade", cameraIntensity: "subtle" },
  });
  assert.equal(documentSchema.safeParse(makeDoc([orphanIntensity])).success, false);

  const badText = layer("text", "Título", {
    text: "Hola",
    motion: { entrance: "fade", cameraIntensity: "subtle" },
  });
  assert.equal(documentSchema.safeParse(makeDoc([badText])).success, false);

  // evaluateLayerMotion propaga cameraIntensity en el frame evaluado.
  const frame = evaluateLayerMotion(validPhoto, 500, undefined, 3000);
  assert.equal(frame.cameraMode, "zoomIn");
  assert.equal(frame.cameraIntensity, "subtle");

  // Portapapeles y sanitizeInheritedMotion retiran cameraIntensity al cambiar a texto.
  const adapted = adaptMotionForLayer({ entrance: "fade", camera: "zoomIn", cameraIntensity: "subtle" }, layer("text", "T", { text: "A" }));
  assert.deepEqual(adapted, { entrance: "fade" });
  const sanitized = sanitizeInheritedMotion(
    { kind: "text", style: "plain", assetId: null, motion: { entrance: "fade", camera: "zoomIn", cameraIntensity: "strong" } },
    undefined,
  );
  assert.deepEqual(sanitized, { entrance: "fade" });

  // normalizeRecipe traduce alias en español e inglés en raíz de set y dentro de motion.
  const norm = normalizeRecipe({
    name: "Cámara sutil",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [{
      op: "add",
      kind: "photo",
      name: "Foto",
      set: { assetId: "foto-1", camara: "acercar", intensidadCamara: "sutil" },
    }],
  }) as { changes: Array<{ set: { motion?: { camera?: string; cameraIntensity?: string } } }> };
  assert.deepEqual(norm.changes[0].set.motion, { camera: "zoomIn", cameraIntensity: "subtle" });

  // Esquema limpio para Gemini sin números en enum.
  const geminiSchema = sanitizeSchemaForGemini(z.toJSONSchema(layerMotionSchema));
  const props = (geminiSchema.properties ?? {}) as Record<string, { enum?: unknown[] }>;
  assert.deepEqual(props.cameraIntensity?.enum, ["subtle", "normal", "strong"]);
});

test("Fase 12 Lote 2 · photoCameraKeepZoneWarnings detecta recorte por cámara en borde superior y desaparece con cameraIntensity subtle", () => {
  // Simula una foto cuadrada 1000×1000 en un marco cuadrado 500×500 con un letrero pintado cerca del borde superior ("nuestra...").
  const imageSize = { width: 1000, height: 1000 };
  const keepZone = { label: "Letrero pared", x: 0.3, y: 0.03, width: 0.4, height: 0.07 };

  // Con focusY centrado (0.5) y zoomIn fuerte (+16 %), al acercarse se recorta la franja y=0.03..0.10.
  const photoStrong = layer("photo", "Foto nuestra pared", {
    x: 274,
    y: 170,
    width: 500,
    height: 500,
    assetId: "nuestra_pared",
    fit: "cover",
    focusX: 0.5,
    focusY: 0.5,
    design: { photoKeepZones: [keepZone] },
    motion: { camera: "zoomIn", cameraIntensity: "strong" },
  });
  const staticStrong = projectPhotoKeepZones(photoStrong, imageSize);
  assert.equal(staticStrong[0].visiblePercent, 100, "En reposo el letrero es 100 % visible");

  const warningsStrong = photoCameraKeepZoneWarnings(photoStrong, 1, imageSize, staticStrong);
  assert.equal(warningsStrong.length, 1);
  assert.equal(warningsStrong[0].code, "PHOTO_ZONE_CAMERA_CROP");
  assert.equal(warningsStrong[0].zoneLabel, "Letrero pared");
  assert.equal(warningsStrong[0].cameraIntensity, "strong");
  assert.ok(warningsStrong[0].minVisiblePercent < 85);
  assert.match(warningsStrong[0].hint, /cameraIntensity: "subtle"/);

  // Al bajar a cameraIntensity: "subtle" (+5 %) y anclar focusY cerca de arriba (0.1), el letrero permanece 100 % visible.
  const photoSafe = {
    ...photoStrong,
    focusY: 0.1,
    motion: { camera: "zoomIn" as const, cameraIntensity: "subtle" as const },
  };
  const staticSafe = projectPhotoKeepZones(photoSafe, imageSize);
  const warningsSafe = photoCameraKeepZoneWarnings(photoSafe, 1, imageSize, staticSafe);
  assert.equal(warningsSafe.length, 0);
});
