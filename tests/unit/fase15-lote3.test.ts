import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import { blank, layer } from "../../src/editor/model.ts";
import { createLayerGroup } from "../../src/editor/layerGroups.ts";
import { describeCanvas } from "../../src/editor/aiWork.ts";
import { agentTools, systemInstructions } from "../../src/editor/aiAgentPrompt.ts";
import { buildGeminiRequest, buildOpenAiRequest, sanitizeSchemaForGemini } from "../../src/editor/aiProviders.ts";
import { compactDesignSubSchemas } from "../../src/editor/designSubSchemas.ts";
import type { AiSettings } from "../../src/editor/aiSettings.ts";

const execFileAsync = promisify(execFile);

const dummyGeminiSettings: AiSettings = {
  provider: "gemini",
  apiKey: "test-key",
  model: "gemini-2.5-flash",
  baseUrl: "",
  sessionOnly: false,
};

const dummyOpenAiSettings: AiSettings = {
  provider: "openai-compatible",
  apiKey: "test-key",
  model: "gpt-4o-mini",
  baseUrl: "https://api.example.com/v1",
  sessionOnly: false,
};

test("Fase 15 Lote 3 · describeCanvas incluye grupos y su group.motion para el agente BYOK", () => {
  const doc = blank("Con grupos", 1080, 1080);
  const badge = layer("badge", "Sello", { x: 80, y: 80, width: 200, height: 80, text: "TOP" });
  const title = layer("text", "Titular", { x: 80, y: 200, width: 700, height: 120, text: "Hola" });
  doc.layers.push(badge, title);
  const { document: grouped } = createLayerGroup(doc, [badge.id, title.id], "Cabecera", {
    entrance: "fadeUp",
    stagger: "agil",
  });

  const described = describeCanvas(grouped);
  assert.ok(Array.isArray(described.groups));
  assert.equal(described.groups!.length, 1);
  assert.equal(described.groups![0]!.name, "Cabecera");
  assert.deepEqual(described.groups![0]!.layers, ["Sello", "Titular"]);
  assert.equal(described.groups![0]!.motion?.stagger, "agil");
});

test("Fase 15 Lote 3 · agentTools expone vistaAnimacion en qroma_medir sin números en enum para Gemini", () => {
  const medir = agentTools.find((tool) => tool.name === "qroma_medir");
  assert.ok(medir);
  const props = medir.parameters.properties as Record<string, Record<string, unknown>>;
  assert.equal(props.vistaAnimacion?.type, "boolean");
  assert.match(medir.description, /MOTION_HOLD_TIGHT/);
  assert.match(medir.description, /PHOTO_ZONE_CAMERA_CROP/);
  assert.match(systemInstructions, /design\.decorative/);
  assert.match(systemInstructions, /vistaAnimacion/);

  // Verifica sanitización Gemini sobre todas las herramientas BYOK (ningún número en enum).
  for (const tool of agentTools) {
    const sanitized = sanitizeSchemaForGemini(tool.parameters);
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      const rec = node as Record<string, unknown>;
      if (Array.isArray(rec.enum)) {
        assert.ok(rec.enum.every((item) => typeof item === "string"), `Enum no-string en ${tool.name}`);
      }
      Object.values(rec).forEach(walk);
    };
    walk(sanitized);
  }
});

test("Fase 15 Lote 3 · buildGeminiRequest y buildOpenAiRequest adjuntan extraPreviews (storyboard) junto con previewBase64", () => {
  const turns = [
    { role: "user" as const, text: "Anima este anuncio" },
    { role: "assistant" as const, text: "", toolCalls: [{ id: "c1", name: "qroma_medir", args: { receta: {}, vistaPrevia: true, vistaAnimacion: true } }] },
    {
      role: "tool" as const,
      results: [{
        callId: "c1",
        name: "qroma_medir",
        output: { warnings: [] },
        previewBase64: "AAA=",
        extraPreviews: [{ label: "Storyboard PNG de animación", base64: "BBB=" }],
      }],
    },
  ];

  const gemini = buildGeminiRequest(dummyGeminiSettings, "sys", turns, agentTools);
  const toolTurn = (gemini.body.contents as Array<{ parts: Array<Record<string, unknown>> }>).at(-1)!;
  const inlineImages = toolTurn.parts.filter((part) => "inlineData" in part);
  assert.equal(inlineImages.length, 2);

  const openai = buildOpenAiRequest(dummyOpenAiSettings, "sys", turns, agentTools, { includeImages: true });
  const imgMessage = (openai.body.messages as Array<{ content: unknown }>).at(-1)!;
  assert.ok(Array.isArray(imgMessage.content));
  const imageUrls = (imgMessage.content as Array<{ type?: string }>).filter((item) => item.type === "image_url");
  assert.equal(imageUrls.length, 2);
});

test("Fase 15 Lote 3 · compactDesignSubSchemas publica groupMotion completo con stagger", () => {
  const sub = compactDesignSubSchemas();
  assert.ok(sub.groupMotion);
  assert.match(sub.groupMotion.stagger, /none \| agil \| suave/);
  assert.match(sub.groupMotion.entrance, /fadeUp/);
  assert.match(sub.groupMotion.note, /background/i);
});

test("Fase 15 Lote 3 · CLI qroma-arte valida --vista-animacion, --por-lamina y actualiza --help", async () => {
  const cli = new URL("../../scripts/qroma-arte.mjs", import.meta.url).pathname;
  const { stdout: helpOut } = await execFileAsync(process.execPath, [cli, "--help"]);
  assert.match(helpOut, /--vista-animacion/);
  assert.match(helpOut, /--calidad-video/);
  assert.match(helpOut, /--por-lamina/);
  assert.match(helpOut, /--sfx/);
  assert.match(helpOut, /romantico\|curioso\|rewind/);

  // --vista-animacion fuera de medir debe fallar.
  await assert.rejects(
    execFileAsync(process.execPath, [cli, "catalogo", "--vista-animacion"]),
  );
  // --por-lamina fuera de componer/presentar debe fallar.
  await assert.rejects(
    execFileAsync(process.execPath, [cli, "medir", "--por-lamina"]),
  );
});
