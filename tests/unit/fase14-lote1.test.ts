import test from "node:test";
import assert from "node:assert/strict";
import {
  DESKTOP_RETOUCH_MAX_SIDE,
  MOBILE_RETOUCH_MAX_SIDE,
  formatMegabytes,
  resolveOrtWasmBaseUrl,
  resolveSmartBgModelUrl,
  retouchMaxSideForDevice,
  selectSmartBgProfile,
  smartBgModels,
  type DeviceCapabilities,
} from "../../src/editor/smartBgProfile.ts";
import {
  applyAlphaToMaskPixels,
  evaluateCutoutQuality,
  matteTensorToAlpha,
  needsSigmoidActivation,
  rgbaToModelTensor,
  sigmoid,
} from "../../src/editor/smartBgTensor.ts";

const desktopWebGpu: DeviceCapabilities = {
  hasWebGpu: true,
  isMobile: false,
  deviceMemoryGb: 8,
  hardwareConcurrency: 8,
  crossOriginIsolated: false,
};

const desktopWasmOnly: DeviceCapabilities = {
  hasWebGpu: false,
  isMobile: false,
  deviceMemoryGb: 8,
  hardwareConcurrency: 8,
  crossOriginIsolated: true,
};

const mobileDevice: DeviceCapabilities = {
  hasWebGpu: true,
  isMobile: true,
  deviceMemoryGb: 4,
  hardwareConcurrency: 4,
  crossOriginIsolated: false,
};

test("Fase 14 Lote 1: selectSmartBgProfile adapta modelo, hilos y resolución según dispositivo", () => {
  // Escritorio con WebGPU y >= 6 GB elige alta precisión con respaldo al compacto.
  const desktopPlan = selectSmartBgProfile("auto", desktopWebGpu);
  assert.equal(desktopPlan.profileId, "high");
  assert.equal(desktopPlan.fallbackProfileId, "compact");
  assert.deepEqual(desktopPlan.providers, ["webgpu", "wasm"]);
  assert.equal(desktopPlan.wasmThreads, 1);
  assert.equal(desktopPlan.maxMaskSide, DESKTOP_RETOUCH_MAX_SIDE);

  // Móvil elige compacto y reduce el lado máximo de la máscara a 1024 px para ahorrar RAM.
  const mobilePlan = selectSmartBgProfile("auto", mobileDevice);
  assert.equal(mobilePlan.profileId, "compact");
  assert.equal(mobilePlan.fallbackProfileId, null);
  assert.equal(mobilePlan.maxMaskSide, MOBILE_RETOUCH_MAX_SIDE);

  // Escritorio sin WebGPU elige compacto en modo automático y aprovecha hilos WASM con aislamiento COOP/COEP.
  const wasmPlan = selectSmartBgProfile("auto", desktopWasmOnly);
  assert.equal(wasmPlan.profileId, "compact");
  assert.deepEqual(wasmPlan.providers, ["wasm"]);
  assert.equal(wasmPlan.wasmThreads, 4);

  // Las preferencias explícitas fast/high se respetan cuando hay WebGPU; sin WebGPU high baja a compacto por seguridad WASM.
  assert.equal(selectSmartBgProfile("fast", desktopWebGpu).profileId, "compact");
  assert.equal(selectSmartBgProfile("high", mobileDevice).profileId, "high");
  const highNoGpu = selectSmartBgProfile("high", desktopWasmOnly);
  assert.equal(highNoGpu.profileId, "compact");
  assert.equal(highNoGpu.downgradedWithoutWebGpu, true);

  // Equipo con <= 4 GB de RAM limita la máscara a 1024 px aunque no sea móvil.
  assert.equal(retouchMaxSideForDevice({ ...desktopWebGpu, deviceMemoryGb: 4 }), MOBILE_RETOUCH_MAX_SIDE);
  assert.equal(retouchMaxSideForDevice(desktopWebGpu), DESKTOP_RETOUCH_MAX_SIDE);
});

test("Fase 14 Lote 1: catálogo de modelos mantiene licencia MIT-compatible y rutas configurables", () => {
  assert.equal(smartBgModels.compact.license, "Apache-2.0");
  assert.equal(smartBgModels.high.license, "Apache-2.0");
  assert.equal(smartBgModels.compact.inputName, "pixel_values");
  assert.equal(smartBgModels.compact.outputName, "alphas");
  assert.equal(smartBgModels.high.inputName, "pixel_values");
  assert.equal(smartBgModels.high.outputName, "alphas");

  assert.equal(
    resolveSmartBgModelUrl(smartBgModels.compact, "https://qroma.local/models/"),
    "https://qroma.local/models/ormbg-quantized.onnx",
  );
  assert.equal(resolveOrtWasmBaseUrl("https://qroma.local/ort"), "https://qroma.local/ort/");
  assert.equal(formatMegabytes(44_315_205), "42 MB");
  assert.equal(formatMegabytes(4_500_000), "4.3 MB");
});

test("Fase 14 Lote 1: rgbaToModelTensor arma planos NCHW escalados y protege píxeles transparentes", () => {
  // Imagen 2x1: rojo sólido a la izquierda, totalmente transparente (RGB negro) a la derecha.
  const rgba = new Uint8ClampedArray([
    255, 0, 0, 255,
    0, 0, 0, 0,
  ]);
  const tensor = rgbaToModelTensor(rgba, 2, 1, 2);
  assert.equal(tensor.length, 3 * 2 * 2);
  const plane = 4;

  // Píxel izquierdo (x=0, y=0): R=1, G=0, B=0.
  assert.ok(Math.abs(tensor[0]! - 1) < 1e-5);
  assert.ok(Math.abs(tensor[plane + 0]! - 0) < 1e-5);
  assert.ok(Math.abs(tensor[plane * 2 + 0]! - 0) < 1e-5);

  // Píxel derecho transparente (x=1, y=0): mezclado con gris neutro (128 / 255).
  const expectedGray = 128 / 255;
  assert.ok(Math.abs(tensor[1]! - expectedGray) < 1e-5);
  assert.ok(Math.abs(tensor[plane + 1]! - expectedGray) < 1e-5);
  assert.ok(Math.abs(tensor[plane * 2 + 1]! - expectedGray) < 1e-5);
});

test("Fase 14 Lote 1: matteTensorToAlpha detecta logits/probabilidades, limpia halos y reescala proporción", () => {
  assert.equal(needsSigmoidActivation([0, 0.25, 0.8, 1]), false);
  assert.equal(needsSigmoidActivation([-4.2, 0.1, 3.8]), true);
  assert.ok(Math.abs(sigmoid(0) - 0.5) < 1e-6);

  // Mapa 2x2 de probabilidades: izquierda fondo casi cero (0.01), derecha sujeto casi sólido (0.99).
  const matte = new Float32Array([
    0.01, 0.99,
    0.01, 0.99,
  ]);
  const alpha = matteTensorToAlpha(matte, 2, 2, 4, 2);
  assert.equal(alpha.length, 8);
  // Borde izquierdo se limpia a 0 exacto (sin halo) y derecho a 255 exacto.
  assert.equal(alpha[0], 0);
  assert.equal(alpha[3], 255);
  assert.equal(alpha[4], 0);
  assert.equal(alpha[7], 255);

  // Con logits extremos (-8 y +8) activa sigmoide automáticamente y produce el mismo recorte limpio.
  const logitAlpha = matteTensorToAlpha(new Float32Array([-8, 8, -8, 8]), 2, 2, 2, 2);
  assert.equal(logitAlpha[0], 0);
  assert.equal(logitAlpha[1], 255);
});

test("Fase 14 Lote 1: applyAlphaToMaskPixels respeta transparencia previa y evaluateCutoutQuality detecta extremos", () => {
  const maskRgba = new Uint8ClampedArray(16);
  const alpha = new Uint8ClampedArray([0, 255, 255, 128]);
  const sourceRgba = new Uint8ClampedArray([
    10, 20, 30, 255,
    40, 50, 60, 255,
    70, 80, 90, 0,   // Píxel ya transparente en la foto original
    90, 90, 90, 255,
  ]);
  applyAlphaToMaskPixels(maskRgba, alpha, sourceRgba);

  assert.equal(maskRgba[3], 0);
  assert.equal(maskRgba[4], 255);
  assert.equal(maskRgba[7], 255);
  // El tercer píxel conserva su transparencia original aunque la IA haya predicho 255.
  assert.equal(maskRgba[11], 0);
  assert.equal(maskRgba[15], 128);

  assert.equal(evaluateCutoutQuality(new Uint8ClampedArray([0, 0, 0, 0])).isEmpty, true);
  assert.equal(evaluateCutoutQuality(new Uint8ClampedArray([255, 255, 255, 255])).isFull, true);
  const balanced = evaluateCutoutQuality(new Uint8ClampedArray([0, 255, 0, 255]));
  assert.equal(balanced.isEmpty, false);
  assert.equal(balanced.isFull, false);
  assert.equal(balanced.foregroundRatio, 0.5);
});
