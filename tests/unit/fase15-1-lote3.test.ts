import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { SMART_BG_HF_REVISION, smartBgModels, type SmartBgModelSpec } from "../../src/editor/smartBgProfile.ts";
import { computeSha256Hex, loadSmartBgModelBytes } from "../../src/editor/smartBgCache.ts";
import { ensureCachedOnnxModel } from "../../scripts/qroma-onnx-cache.mjs";

test("Fase 15.1 Lote 3 · smartBgModels fija commit SHA inmutable (sin /resolve/main/) y declara SHA-256 de 64 hex", () => {
  assert.match(SMART_BG_HF_REVISION, /^[0-9a-f]{40}$/);
  for (const spec of Object.values(smartBgModels)) {
    assert.doesNotMatch(spec.url, /\/resolve\/main\//);
    assert.ok(spec.url.includes(`/resolve/${SMART_BG_HF_REVISION}/`));
    assert.match(spec.sha256, /^[0-9a-f]{64}$/);
  }
});

test("Fase 15.1 Lote 3 · loadSmartBgModelBytes valida SHA-256 en descargas oficiales y rechaza payloads manipulados", async () => {
  const validPayload = new Uint8Array([10, 20, 30, 40, 50, 60]);
  const expectedSha256 = createHash("sha256").update(validPayload).digest("hex");
  assert.equal(await computeSha256Hex(validPayload), expectedSha256);

  const testSpec: SmartBgModelSpec = {
    ...smartBgModels.compact,
    url: "https://huggingface.co/onnx-community/ormbg-ONNX/resolve/test/model.onnx",
    sha256: expectedSha256,
  };

  // Descarga íntegra: pasa verificación SHA-256 y devuelve los bytes.
  const loaded = await loadSmartBgModelBytes(testSpec, {
    fetchImpl: async () => new Response(validPayload, { status: 200 }),
  });
  assert.deepEqual([...loaded.bytes], [...validPayload]);

  // Descarga alterada (1 bit cambiado): rechazada antes de guardarse en caché.
  const tampered = new Uint8Array([10, 20, 30, 40, 50, 61]);
  await assert.rejects(
    () => loadSmartBgModelBytes(testSpec, {
      fetchImpl: async () => new Response(tampered, { status: 200 }),
    }),
    /SHA-256/i,
  );
});

test("Fase 15.1 Lote 3 · ensureCachedOnnxModel rechaza descargas con SHA-256 alterado y limpia archivos temporales", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "qroma-onnx-sha-"));
  const previousCacheDir = process.env.QROMA_MODEL_CACHE_DIR;
  const previousFetch = globalThis.fetch;
  process.env.QROMA_MODEL_CACHE_DIR = tempDir;

  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
        controller.close();
      },
    }),
  })) as unknown as typeof fetch;

  try {
    await assert.rejects(
      () => ensureCachedOnnxModel("ormbg-quantized.onnx"),
      /SHA-256/i,
    );
    // No debe quedar ni el archivo destino ni archivos temporales `.tmp` tras un fallo de integridad.
    const entries = await readdir(tempDir);
    assert.deepEqual(entries, []);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCacheDir === undefined) delete process.env.QROMA_MODEL_CACHE_DIR;
    else process.env.QROMA_MODEL_CACHE_DIR = previousCacheDir;
    await rm(tempDir, { recursive: true, force: true });
  }
});
