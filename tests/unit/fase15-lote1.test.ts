import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { blank, documentSchema, layer } from "../../src/editor/model.ts";
import { createLayerGroup } from "../../src/editor/layerGroups.ts";
import { groupIncludesBackground, setLayerGroupMotion } from "../../src/editor/groupMotion.ts";
import { isSmartBgAbortError } from "../../src/editor/smartBgEngine.ts";
import { resolveEffectiveSmartBgProviders } from "../../src/editor/smartBgRuntime.ts";
import { ensureCachedOnnxModel } from "../../scripts/qroma-onnx-cache.mjs";
import { createRendererRouteHandler, rendererOrigin } from "../../scripts/qroma-render-routes.mjs";

test("Fase 15 Lote 1 · setLayerGroupMotion bloquea animar un grupo que contiene la capa de fondo pero permite limpiar", () => {
  const doc = blank("Grupo con fondo", 1080, 1080, "#0f172a");
  const title = layer("text", "Titular", { x: 80, y: 120, width: 600, height: 120, text: "Hola" });
  doc.layers.push(title);
  const { document: withGroup, group } = createLayerGroup(doc, [doc.layers[0]!.id, title.id], "Fondo y texto");

  assert.equal(groupIncludesBackground(withGroup.layers, group), true);
  assert.throws(
    () => setLayerGroupMotion(withGroup, group, { entrance: "fadeUp" }),
    /capa de fondo/i,
  );
  // Si un documento previo trajera animación en un grupo con fondo, limpiarla con null sí está permitido.
  const tainted = {
    ...withGroup,
    groups: withGroup.groups!.map((entry) => ({ ...entry, motion: { entrance: "fadeUp" as const } })),
  };
  const cleaned = setLayerGroupMotion(tainted, group, null);
  assert.equal(cleaned.groups![0]!.motion, undefined);
  assert.equal(documentSchema.safeParse(cleaned).success, true);
});

test("Fase 15 Lote 1 · public/sw.js preserva la caché de modelos ONNX y permite cachear /ort/ offline", async () => {
  const swSource = await readFile(new URL("../../public/sw.js", import.meta.url), "utf8");
  assert.match(swSource, /qroma-smart-bg-/);
  assert.match(swSource, /rel\.startsWith\(["']ort\/["']\)/);
});

test("Fase 15 Lote 1 · resolveEffectiveSmartBgProviders no cae a WASM cuando solo se pidió WebGPU (perfil high)", () => {
  assert.deepEqual(resolveEffectiveSmartBgProviders(["webgpu"], false), ["webgpu"]);
  assert.deepEqual(resolveEffectiveSmartBgProviders(["webgpu"], true), []);
  assert.deepEqual(resolveEffectiveSmartBgProviders(["webgpu", "wasm"], true), ["wasm"]);
  assert.deepEqual(resolveEffectiveSmartBgProviders(["wasm"], true), ["wasm"]);
});

test("Fase 15 Lote 1 · isSmartBgAbortError reconoce DOMException, Error AbortError y señales abortadas personalizadas", () => {
  assert.equal(isSmartBgAbortError(new DOMException("cancelado", "AbortError")), true);
  const customAbort = Error("cancelado");
  customAbort.name = "AbortError";
  assert.equal(isSmartBgAbortError(customAbort), true);
  const controller = new AbortController();
  controller.abort(Error("detenido por usuario"));
  assert.equal(isSmartBgAbortError(Error("cualquiera"), controller.signal), true);
  assert.equal(isSmartBgAbortError(Error("fallo gpu")), false);
});

test("Fase 15 Lote 1 · createRendererRouteHandler captura errores internos de ONNX y responde 502 o abort sin rechazo no manejado", async () => {
  const responses: Array<{ kind: "fulfill" | "abort"; payload?: unknown }> = [];
  const handler = createRendererRouteHandler({
    root: "/tmp",
    files: new Map(),
    localArchivePaths: new Map(),
    localImages: new Map(),
    onSmartBgRoute: async () => {
      throw Error("Sin conexión al descargar modelo ONNX");
    },
  });
  await handler({
    request: () => ({ url: `${rendererOrigin}/models/ormbg-quantized.onnx`, method: "GET" }),
    fulfill: async (payload: unknown) => { responses.push({ kind: "fulfill", payload }); },
    abort: async () => { responses.push({ kind: "abort" }); },
  });
  assert.equal(responses.length, 1);
  assert.equal(responses[0]!.kind, "fulfill");
  assert.equal((responses[0]!.payload as { status: number }).status, 502);

  // Con señal abortada, responde abort limpio en lugar de 502.
  const abortController = new AbortController();
  abortController.abort();
  const abortResponses: string[] = [];
  const abortHandler = createRendererRouteHandler({
    root: "/tmp",
    files: new Map(),
    localArchivePaths: new Map(),
    localImages: new Map(),
    signal: abortController.signal,
    onSmartBgRoute: async () => {
      const err = Error("abortado");
      err.name = "AbortError";
      throw err;
    },
  });
  await abortHandler({
    request: () => ({ url: `${rendererOrigin}/models/ormbg-quantized.onnx`, method: "GET" }),
    fulfill: async () => { abortResponses.push("fulfill"); },
    abort: async () => { abortResponses.push("abort"); },
  });
  assert.deepEqual(abortResponses, ["abort"]);
});

test("Fase 15 Lote 1 · ensureCachedOnnxModel aísla el AbortSignal entre descargas concurrentes del mismo modelo", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "qroma-onnx-concurrent-"));
  const previousCacheDir = process.env.QROMA_MODEL_CACHE_DIR;
  const previousFetch = globalThis.fetch;
  process.env.QROMA_MODEL_CACHE_DIR = tempDir;

  let fetchCalls = 0;
  let fetchAborted = false;
  let releaseDownload!: () => void;
  const downloadGate = new Promise<void>((resolve) => { releaseDownload = resolve; });

  globalThis.fetch = (async (_url: unknown, init?: { signal?: AbortSignal }) => {
    fetchCalls += 1;
    init?.signal?.addEventListener("abort", () => { fetchAborted = true; });
    await downloadGate;
    const payload = new Uint8Array([1, 2, 3, 4]);
    return {
      ok: true,
      status: 200,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(payload);
          controller.close();
        },
      }),
    } as unknown as Response;
  }) as typeof fetch;

  try {
    const c1 = new AbortController();
    const c2 = new AbortController();
    const p1 = ensureCachedOnnxModel("ormbg-quantized.onnx", c1.signal, { verifyIntegrity: false });
    const p2 = ensureCachedOnnxModel("ormbg-quantized.onnx", c2.signal, { verifyIntegrity: false });

    // Abortar la primera solicitud solo cancela p1; la descarga compartida continúa para p2.
    c1.abort();
    await assert.rejects(p1, (err: Error) => err.name === "AbortError");
    assert.equal(fetchAborted, false);

    releaseDownload();
    const path = await p2;
    assert.equal(fetchCalls, 1);
    assert.equal(path, join(tempDir, "ormbg-quantized.onnx"));
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCacheDir === undefined) delete process.env.QROMA_MODEL_CACHE_DIR;
    else process.env.QROMA_MODEL_CACHE_DIR = previousCacheDir;
    await rm(tempDir, { recursive: true, force: true });
  }
});
