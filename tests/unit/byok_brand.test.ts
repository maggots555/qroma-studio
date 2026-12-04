import assert from "node:assert/strict";
import { test } from "node:test";
import { safeAreaForDocument } from "../../src/editor/safeArea";
import {
  brandColorTargets, brandKitLayer, createDefaultBrandKit, normalizeHex,
} from "../../src/editor/brandKit";
import {
  aiProviderSummary, defaultAiSettings, isAiConfigured, isLocalEndpoint,
} from "../../src/editor/aiSettings";
import {
  buildGeminiRequest, buildOpenAiRequest, sanitizeSchemaForGemini,
} from "../../src/editor/aiProviders";
import { parseGeminiModels, parseOpenAiModels } from "../../src/editor/aiModels";
import { parseOpenAiSseText } from "../../src/editor/aiStream";
import { blank, layer } from "../../src/editor/model";

test("safeAreaForDocument calcula márgenes en formatos estándar y personalizados", () => {
  assert.deepEqual(safeAreaForDocument({ width: 480, height: 1200 }), { x: 20, y: 48, width: 440, height: 1104 });
  assert.deepEqual(safeAreaForDocument({ width: 1080, height: 1080 }), { x: 48, y: 48, width: 984, height: 984 });
  assert.deepEqual(safeAreaForDocument({ width: 1600, height: 900 }), { x: 64, y: 48, width: 1472, height: 804 });
  assert.deepEqual(safeAreaForDocument({ width: 1920, height: 1080 }), { x: 80, y: 54, width: 1760, height: 972 });
  // Tamaños personalizados de al menos 640x450 reciben un margen proporcional de ~5 % por eje.
  assert.deepEqual(safeAreaForDocument({ width: 777, height: 555 }), { x: 39, y: 28, width: 699, height: 499 });
  // Lienzos compactos o miniaturas fuera de catálogo no imponen zona segura automática.
  assert.equal(safeAreaForDocument({ width: 323, height: 584 }), undefined);
  assert.equal(safeAreaForDocument({ width: 160, height: 160 }), undefined);
});

test("brandKit normaliza colores hex y genera capas proporcionales dentro del área segura", () => {
  assert.equal(normalizeHex("2563EB"), "#2563eb");
  assert.equal(normalizeHex("#0f172a"), "#0f172a");
  assert.equal(normalizeHex("rojo"), null);

  const doc = blank("Prueba", 1080, 1080);
  const textLayer = layer("text", "Título", { text: "Hola" });
  assert.deepEqual(
    brandColorTargets(textLayer).map(({ id }) => id),
    ["ink", "background"],
  );

  const kit = createDefaultBrandKit();
  const logo = brandKitLayer({
    kind: "logo",
    asset: { id: "mi-logo", label: "Logo Principal", kind: "logo", width: 400, height: 200 },
  }, doc, kit);
  assert.equal(logo.kind, "logo");
  assert.equal(logo.assetId, "mi-logo");
  // Conserva la proporción 2:1 del logo original.
  assert.ok(Math.abs(logo.width / logo.height - 2) < 0.05);

  const snippet = brandKitLayer({
    kind: "snippet",
    snippet: { id: "s1", label: "CTA", text: "Compra hoy" },
  }, doc, kit);
  assert.equal(snippet.kind, "badge");
  assert.equal(snippet.text, "Compra hoy");
});

test("aiSettings valida clave BYOK y permite servidores locales sin API Key", () => {
  const base = defaultAiSettings();
  assert.equal(isAiConfigured(base), false);
  assert.equal(aiProviderSummary(base), "Sin configurar");
  assert.equal(isAiConfigured({ ...base, apiKey: "AIza-demo" }), true);
  assert.equal(aiProviderSummary({ ...base, apiKey: "AIza-demo" }), "Gemini · gemini-2.5-flash");

  assert.equal(isLocalEndpoint("http://127.0.0.1:11434/v1"), true);
  assert.equal(isLocalEndpoint("https://api.openai.com/v1"), false);
  assert.equal(isAiConfigured({
    provider: "openai-compatible",
    apiKey: "",
    model: "qwen2.5:14b",
    baseUrl: "http://127.0.0.1:11434/v1",
    sessionOnly: false,
  }), true);
});

test("aiProviders limpia esquemas para Gemini (sin números en enum) y adjunta miniaturas PNG", () => {
  const cleaned = sanitizeSchemaForGemini({
    type: "object",
    additionalProperties: false,
    properties: {
      side: { type: "string", enum: ["left", "right"] },
      fraction: { type: "number", enum: [0, 0.5, 1], description: "0, 0.5 o 1" },
    },
    required: ["side"],
  });
  const props = cleaned.properties as Record<string, Record<string, unknown>>;
  assert.equal(cleaned.type, "OBJECT");
  assert.equal("additionalProperties" in cleaned, false);
  assert.deepEqual(props.side.enum, ["left", "right"]);
  assert.equal("enum" in props.fraction, false);

  const geminiSettings = { ...defaultAiSettings(), apiKey: "AIza-test", model: "gemini-2.5-flash" };
  const geminiReq = buildGeminiRequest(
    geminiSettings,
    "Instrucciones",
    [
      { role: "user", text: "Crea un banner" },
      { role: "assistant", text: "", toolCalls: [{ id: "c1", name: "qroma_medir", args: { receta: {} }, thoughtSignature: "sig-1" }] },
      { role: "tool", results: [{ callId: "c1", name: "qroma_medir", output: { warnings: [] }, previewBase64: "iVBORw==" }] },
    ],
    [],
  );
  assert.match(geminiReq.url, /gemini-2\.5-flash:generateContent$/);
  const contents = geminiReq.body.contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
  assert.equal(contents[1].parts[0].thoughtSignature, "sig-1");
  assert.ok(contents[2].parts.some((part) => "inlineData" in part));

  const openAiReq = buildOpenAiRequest(
    { provider: "openai-compatible", apiKey: "sk-test", model: "gpt-4.1-mini", baseUrl: "https://api.openai.com/v1/", sessionOnly: false },
    "Instrucciones",
    [
      { role: "user", text: "Crea un banner" },
      { role: "assistant", text: "", toolCalls: [{ id: "call_1", name: "qroma_medir", args: {} }] },
      { role: "tool", results: [{ callId: "call_1", name: "qroma_medir", output: { ok: true }, previewBase64: "iVBORw==" }] },
    ],
    [],
  );
  assert.equal(openAiReq.url, "https://api.openai.com/v1/chat/completions");
  const messages = openAiReq.body.messages as Array<Record<string, unknown>>;
  assert.equal(messages.some((m) => m.role === "tool" && m.tool_call_id === "call_1"), true);
  assert.equal(messages.at(-1)?.role, "user");
});

test("buildGeminiRequest fusiona turnos consecutivos del mismo rol tras un reintento fallido", () => {
  const geminiSettings = { ...defaultAiSettings(), apiKey: "AIza-test", model: "gemini-2.5-flash" };
  const req = buildGeminiRequest(
    geminiSettings,
    "Instrucciones",
    [
      { role: "assistant", text: "Huérfano inicial", toolCalls: [] },
      { role: "user", text: "Primer intento fallido" },
      { role: "user", text: "Segundo intento tras corregir clave" },
      { role: "assistant", text: "Respuesta", toolCalls: [] },
    ],
    [],
  );
  const contents = req.body.contents as Array<{ role: string; parts: Array<{ text?: string }> }>;
  assert.deepEqual(contents.map((item) => item.role), ["user", "model"]);
  assert.equal(contents[0].parts.length, 2);
});

test("aiModels filtra y ordena modelos compatibles de Gemini y servidores OpenAI-compatible", () => {
  const gemini = parseGeminiModels({
    models: [
      { name: "models/embedding-001", displayName: "Embedding", supportedGenerationMethods: ["embedContent"] },
      { name: "models/imagen-3.0", displayName: "Imagen", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-2.0-flash", displayName: "Gemini 2.0 Flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-2.5-pro", displayName: "Gemini 2.5 Pro", supportedGenerationMethods: ["generateContent"] },
    ],
  });
  assert.deepEqual(gemini.map((m) => m.id), ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"]);
  assert.equal(gemini[0].label, "Gemini 2.5 Flash (gemini-2.5-flash)");

  const openAi = parseOpenAiModels({
    data: [
      { id: "text-embedding-3-small" },
      { id: "whisper-1" },
      { id: "qwen2.5:14b" },
      { id: "gpt-4.1-mini" },
    ],
  });
  assert.deepEqual(openAi.map((m) => m.id), ["gpt-4.1-mini", "qwen2.5:14b"]);
});

test("aiStream ensambla respuestas SSE con texto, razonamiento y tool_calls fragmentados", () => {
  const sse = [
    'data: {"choices":[{"delta":{"reasoning_content":"pensando"}}]}',
    'data: {"choices":[{"delta":{"content":"Voy a "}}]}',
    'data: {"choices":[{"delta":{"content":"medir el anuncio."}}]}',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_local_1","function":{"name":"qroma_"}}]}}]}',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"medir","arguments":"{\\"receta\\":"}}]}}]}',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"name\\":\\"Demo\\"}}"}}]}}]}',
    "data: [DONE]",
  ].join("\n");

  const parsed = parseOpenAiSseText(sse);
  assert.equal(parsed.content, "Voy a medir el anuncio.");
  assert.equal(parsed.toolCalls.length, 1);
  assert.equal(parsed.toolCalls[0].id, "call_local_1");
  assert.equal(parsed.toolCalls[0].function?.name, "qroma_medir");
  assert.equal(parsed.toolCalls[0].function?.arguments, '{"receta":{"name":"Demo"}}');

  // Modo solo texto sustituye image_url por guía textual para modelos locales sin visión.
  const localReq = buildOpenAiRequest(
    { provider: "openai-compatible", apiKey: "", model: "qwen2.5:7b", baseUrl: "http://127.0.0.1:11434/v1", sessionOnly: false },
    "Instrucciones",
    [
      { role: "user", text: "Crea un banner" },
      { role: "assistant", text: "", toolCalls: [{ id: "call_1", name: "qroma_medir", args: {} }] },
      { role: "tool", results: [{ callId: "call_1", name: "qroma_medir", output: { ok: true }, previewBase64: "iVBORw==" }] },
    ],
    [],
    { stream: true, includeImages: false },
  );
  assert.equal(localReq.body.stream, true);
  const lastMsg = (localReq.body.messages as Array<{ role: string; content: unknown }>).at(-1);
  assert.equal(lastMsg?.role, "user");
  assert.equal(typeof lastMsg?.content, "string");
});
