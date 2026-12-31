import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { compactCatalogSchema } from "../../src/editor/compactCatalog.ts";
import { retouchActionSchema } from "../../src/editor/recipeRetouchSchema.ts";
import { ensureCachedOnnxModel, resolveModelCacheDir, resolveOrtDistFile } from "../../scripts/qroma-onnx-cache.mjs";

test("Fase 14 Lote 4: retouchActionSchema valida remove-bg y compactCatalogSchema lo publica en el catálogo", () => {
  assert.deepEqual(retouchActionSchema.parse({ op: "remove-bg" }), { op: "remove-bg" });
  assert.deepEqual(retouchActionSchema.parse({ op: "remove-bg", quality: "fast" }), { op: "remove-bg", quality: "fast" });
  assert.deepEqual(retouchActionSchema.parse({ op: "remove-bg", quality: "high" }), { op: "remove-bg", quality: "high" });
  assert.throws(() => retouchActionSchema.parse({ op: "remove-bg", quality: "ultra" }));
  assert.throws(() => retouchActionSchema.parse({ op: "remove-bg", extra: true }));

  const subsetSchema = z.object({
    name: z.string(),
    base: z.discriminatedUnion("type", [
      z.object({ type: z.literal("blank"), width: z.number().int().min(1) }),
    ]),
    changes: z.array(
      z.discriminatedUnion("op", [
        z.strictObject({ op: z.literal("retouch"), layer: z.string(), actions: z.array(retouchActionSchema).min(1) }),
      ]),
    ),
  });
  const compact = compactCatalogSchema(z.toJSONSchema(subsetSchema));
  const shapes = compact.operations.retouch?.actionShapes;
  assert.ok(shapes?.["remove-bg"], "remove-bg debe aparecer en operations.retouch.actionShapes");
  assert.deepEqual(shapes["remove-bg"].required, []);
  assert.deepEqual(shapes["remove-bg"].optional, ["quality"]);
  assert.deepEqual(shapes["remove-bg"].values?.quality, ["auto", "fast", "high"]);
  // Las acciones previas siguen intactas.
  assert.ok(shapes["clear-light"]);
  assert.ok(shapes.brush);
});

test("Fase 14 Lote 4: qroma-onnx-cache sirve runtimes WASM de lista blanca y respeta QROMA_MODEL_CACHE_DIR", async () => {
  assert.ok(resolveOrtDistFile("ort-wasm-simd-threaded.jsep.wasm"));
  assert.ok(resolveOrtDistFile("ort-wasm-simd-threaded.wasm"));
  assert.equal(resolveOrtDistFile("../package.json"), null);

  const prev = process.env.QROMA_MODEL_CACHE_DIR;
  const dir = await mkdtemp(join(tmpdir(), "qroma-onnx-test-"));
  try {
    process.env.QROMA_MODEL_CACHE_DIR = dir;
    assert.equal(resolveModelCacheDir(), dir);

    // Un archivo ya presente en la caché local se devuelve sin salir a red.
    const fakeModel = join(dir, "ormbg-quantized.onnx");
    await writeFile(fakeModel, new Uint8Array([1, 2, 3, 4]));
    assert.equal(await ensureCachedOnnxModel("ormbg-quantized.onnx"), fakeModel);

    // Cualquier nombre fuera de la lista blanca o con salto de carpeta se rechaza.
    await assert.rejects(() => ensureCachedOnnxModel("../secreto.onnx"), /no permitido/);
    await assert.rejects(() => ensureCachedOnnxModel("otro.onnx"), /no permitido/);
  } finally {
    if (prev === undefined) delete process.env.QROMA_MODEL_CACHE_DIR;
    else process.env.QROMA_MODEL_CACHE_DIR = prev;
    await rm(dir, { recursive: true, force: true });
  }
});
