import test from "node:test";
import assert from "node:assert/strict";
import { loadSmartBgModelBytes, type SmartBgDownloadProgress } from "../../src/editor/smartBgCache.ts";
import { smartBgModels } from "../../src/editor/smartBgProfile.ts";

/** Construye una respuesta HTTP por fragmentos para verificar lectura en streaming y cancelación. */
function makeStreamResponse(chunks: Uint8Array[], contentLength?: number): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const headers = new Headers();
  if (contentLength !== undefined) headers.set("content-length", String(contentLength));
  return new Response(stream, { status: 200, headers });
}

test("Fase 14 Lote 2: loadSmartBgModelBytes descarga por streaming, reporta progreso y concatena bytes exactos", async () => {
  const part1 = new Uint8Array([1, 2, 3, 4]);
  const part2 = new Uint8Array([5, 6, 7, 8, 9, 10]);
  const events: SmartBgDownloadProgress[] = [];

  const loaded = await loadSmartBgModelBytes(smartBgModels.compact, {
    overrideBaseUrl: "https://qroma.test/models",
    onProgress: (event) => events.push(event),
    fetchImpl: async (url) => {
      assert.equal(url, "https://qroma.test/models/ormbg-quantized.onnx");
      return makeStreamResponse([part1, part2], 10);
    },
  });

  assert.equal(loaded.fromCache, false);
  assert.deepEqual(Array.from(loaded.bytes), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(events[0]?.percent, 0);
  assert.equal(events.at(-1)?.percent, 100);
  assert.equal(events.at(-1)?.loadedBytes, 10);
});

test("Fase 14 Lote 2: loadSmartBgModelBytes rechaza errores HTTP y respeta AbortSignal", async () => {
  await assert.rejects(
    () => loadSmartBgModelBytes(smartBgModels.compact, {
      fetchImpl: async () => new Response("no encontrado", { status: 404, statusText: "Not Found" }),
    }),
    /404/,
  );

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => loadSmartBgModelBytes(smartBgModels.compact, {
      signal: controller.signal,
      fetchImpl: async () => makeStreamResponse([new Uint8Array([1])]),
    }),
    (error: unknown) => error instanceof DOMException && error.name === "AbortError",
  );
});
