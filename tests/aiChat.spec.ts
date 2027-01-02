import { expect, test, type Page } from "@playwright/test";
import { openCurrentEditor } from "./navigation";

/** Abre el editor local y activa el panel de Diseño asistido (IA). */
async function openAiPanel(page: Page) {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await openCurrentEditor(page);
  await page.getByRole("button", { name: /^IA$/ }).click();
  await expect(page.getByRole("complementary", { name: "Chat de diseño" })).toBeVisible();
}

test("configura la API Key de Gemini y ejecuta el bucle local catalogo -> medir -> componer", async ({ page }) => {
  let turn = 0;
  let capturedKey = "";
  let sawPreviewImage = false;

  await page.route("https://generativelanguage.googleapis.com/**", async (route) => {
    capturedKey = route.request().headers()["x-goog-api-key"] ?? "";
    const body = route.request().postDataJSON() as {
      contents?: Array<{ parts?: Array<{ inlineData?: { mimeType?: string } }> }>;
    };
    const hasInlinePng = body.contents?.some((content) =>
      content.parts?.some((part) => part.inlineData?.mimeType === "image/png"),
    );
    if (hasInlinePng) sawPreviewImage = true;

    turn += 1;
    const recipe = {
      name: "Promo BYOK",
      base: { type: "blank", width: 1080, height: 1080 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#0f172a" } },
        {
          op: "add",
          kind: "text",
          name: "Titular BYOK",
          set: { text: "OFERTA LOCAL", x: 90, y: 120, width: 900, height: 140, fontSize: 96, ink: "#ffffff", bold: true },
        },
      ],
    };

    if (turn === 1) {
      return route.fulfill({
        json: {
          candidates: [{
            content: {
              parts: [{ functionCall: { name: "qroma_catalogo", args: { partes: ["plantillas", "fuentes"] } } }],
            },
          }],
        },
      });
    }
    if (turn === 2) {
      return route.fulfill({
        json: {
          candidates: [{
            content: {
              parts: [{ functionCall: { name: "qroma_medir", args: { receta: recipe, vistaPrevia: true } } }],
            },
          }],
        },
      });
    }
    if (turn === 3) {
      return route.fulfill({
        json: {
          candidates: [{
            content: {
              parts: [{ functionCall: { name: "qroma_componer", args: { receta: recipe } } }],
            },
          }],
        },
      });
    }
    return route.fulfill({
      json: {
        candidates: [{
          content: {
            parts: [{ text: "Listo, diseñé la promoción con tu clave local." }],
          },
        }],
      },
    });
  });

  await openAiPanel(page);
  await expect(page.getByRole("button", { name: "Configurar API Key" })).toBeVisible();
  await page.getByRole("button", { name: "Configurar API Key" }).click();

  const dialog = page.getByRole("dialog", { name: "Configurar IA (BYOK)" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("API Key").fill("AIza-clave-prueba");
  await dialog.getByRole("button", { name: "Guardar configuración" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("textbox", { name: "Encargo" }).fill("Crea una promoción oscura de ejemplo");
  await page.getByRole("button", { name: /Enviar/i }).click();

  await expect(page.getByText("Listo, diseñé la promoción con tu clave local.")).toBeVisible({ timeout: 20000 });
  expect(capturedKey).toBe("AIza-clave-prueba");
  expect(sawPreviewImage).toBe(true);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Promo BYOK");
});

test("muestra un error claro cuando el proveedor OpenAI-compatible rechaza la API Key (HTTP 401)", async ({ page }) => {
  await page.route("https://api.openai.com/v1/chat/completions", async (route) => {
    return route.fulfill({
      status: 401,
      json: { error: { message: "Incorrect API key provided" } },
    });
  });

  await openAiPanel(page);
  await page.getByRole("button", { name: "Configurar API Key" }).click();

  const dialog = page.getByRole("dialog", { name: "Configurar IA (BYOK)" });
  await dialog.getByRole("button", { name: "OpenAI-compatible" }).click();
  await dialog.getByLabel("API Key").fill("sk-invalida");
  await dialog.getByRole("button", { name: "Guardar configuración" }).click();

  const prompt = "Cambia el fondo a azul marino";
  await page.getByRole("textbox", { name: "Encargo" }).fill(prompt);
  await page.getByRole("button", { name: /Enviar/i }).click();

  await expect(page.getByText(/La API Key fue rechazada por el proveedor \(HTTP 401\)/)).toBeVisible();
  // Conserva el texto del encargo en el cuadro para que la persona pueda reintentar tras corregir la clave.
  await expect(page.getByRole("textbox", { name: "Encargo" })).toHaveValue(prompt);
});

test("carga y selecciona automáticamente los modelos disponibles al ingresar la API Key de Gemini", async ({ page }) => {
  let receivedKey = "";
  await page.route("https://generativelanguage.googleapis.com/v1beta/models*", async (route) => {
    receivedKey = route.request().headers()["x-goog-api-key"] ?? "";
    return route.fulfill({
      json: {
        models: [
          { name: "models/text-embedding-004", displayName: "Embedding", supportedGenerationMethods: ["embedContent"] },
          { name: "models/gemini-2.5-pro", displayName: "Gemini 2.5 Pro", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent"] },
        ],
      },
    });
  });

  await openAiPanel(page);
  await page.getByRole("button", { name: "Configurar API Key" }).click();
  const dialog = page.getByRole("dialog", { name: "Configurar IA (BYOK)" });
  await dialog.getByLabel("API Key").fill("AIza-clave-modelos");

  // Espera la carga automática al escribir una clave válida y comprueba que aparece el selector con los modelos compatibles.
  await expect(dialog.getByText("2 modelos disponibles con esta clave.")).toBeVisible();
  expect(receivedKey).toBe("AIza-clave-modelos");
  const select = dialog.getByLabel("Modelo");
  await expect(select).toHaveValue("gemini-2.5-flash");
  await select.selectOption("gemini-2.5-pro");
  await dialog.getByRole("button", { name: "Guardar configuración" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Configurar IA (Gemini · gemini-2.5-pro)" })).toBeVisible();
  // Tras configurar la API Key desaparece el botón de configuración y aparecen las ideas de diseño de la bienvenida.
  const welcome = page.locator(".ai-welcome");
  await expect(welcome.getByRole("heading", { name: "¿Qué vamos a crear?", exact: true })).toBeVisible();
  await expect(welcome.locator(".ai-welcome-logo")).toBeVisible();
  await expect(welcome.locator(".ai-welcome-light")).toBeAttached();
  await expect(welcome.getByRole("button", { name: "Configurar API Key" })).toHaveCount(0);
  await expect(welcome.getByRole("group", { name: "Ideas de diseño" }).getByRole("button")).toHaveCount(6);
});

test("usa streaming SSE en Ollama local y reintenta sin imagen si el modelo no soporta visión", async ({ page }) => {
  let sawStreamFlag = false;
  let rejectedVisionOnce = false;
  let step = 0;

  await page.route("http://127.0.0.1:11434/v1/models", async (route) =>
    route.fulfill({ json: { data: [{ id: "qwen2.5:7b" }] } }),
  );

  await page.route("http://127.0.0.1:11434/v1/chat/completions", async (route) => {
    const body = route.request().postDataJSON() as {
      stream?: boolean;
      messages?: Array<{ content?: unknown }>;
    };
    if (body.stream) sawStreamFlag = true;

    const hasImage = body.messages?.some(
      (msg) => Array.isArray(msg.content) && msg.content.some((part: { type?: string }) => part.type === "image_url"),
    );

    // Simula un modelo local solo-texto (ej. qwen2.5:7b) que devuelve HTTP 400 al recibir image_url.
    if (hasImage) {
      rejectedVisionOnce = true;
      return route.fulfill({
        status: 400,
        json: { error: { message: "model does not support vision" } },
      });
    }

    step += 1;
    const recipe = {
      name: "Promo Ollama",
      base: { type: "blank", width: 1080, height: 1080 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#111827" } },
        {
          op: "add",
          kind: "text",
          name: "Titular Local",
          set: { text: "LISTO EN LOCAL", x: 90, y: 120, width: 900, height: 140, fontSize: 92, ink: "#ffffff", bold: true },
        },
      ],
    };

    const sse = (chunks: unknown[]) =>
      chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";

    if (step === 1) {
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        body: sse([
          { choices: [{ delta: { reasoning_content: "analizando" } }] },
          {
            choices: [{
              delta: {
                tool_calls: [{
                  index: 0,
                  id: "ol_1",
                  function: { name: "qroma_medir", arguments: JSON.stringify({ receta: recipe, vistaPrevia: true }) },
                }],
              },
            }],
          },
        ]),
      });
    }

    if (step === 2) {
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        body: sse([
          {
            choices: [{
              delta: {
                tool_calls: [{
                  index: 0,
                  id: "ol_2",
                  function: { name: "qroma_componer", arguments: JSON.stringify({ receta: recipe }) },
                }],
              },
            }],
          },
        ]),
      });
    }

    return route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream; charset=utf-8" },
      body: sse([
        { choices: [{ delta: { content: "Listo con " } }] },
        { choices: [{ delta: { content: "Ollama local en streaming." } }] },
      ]),
    });
  });

  await openAiPanel(page);
  await page.getByRole("button", { name: "Configurar API Key" }).click();
  const dialog = page.getByRole("dialog", { name: "Configurar IA (BYOK)" });
  await dialog.getByRole("button", { name: "OpenAI-compatible" }).click();
  await dialog.getByRole("button", { name: "Ollama local" }).click();
  await dialog.getByRole("button", { name: "Guardar configuración" }).click();

  await page.getByRole("textbox", { name: "Encargo" }).fill("Crea una promo local de prueba");
  await page.getByRole("button", { name: /Enviar/i }).click();

  await expect(page.getByText("Listo con Ollama local en streaming.")).toBeVisible({ timeout: 20000 });
  expect(sawStreamFlag).toBe(true);
  expect(rejectedVisionOnce).toBe(true);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Promo Ollama");
});

test("Fase 15: el chat BYOK adjunta storyboard vistaAnimacion junto con vistaPrevia y aplica group-motion", async ({ page }) => {
  let turn = 0;
  let maxImagesInToolTurn = 0;

  await page.route("https://generativelanguage.googleapis.com/**", async (route) => {
    const body = route.request().postDataJSON() as {
      contents?: Array<{ parts?: Array<{ inlineData?: { mimeType?: string } }> }>;
    };
    for (const content of body.contents ?? []) {
      const pngCount = (content.parts ?? []).filter((part) => part.inlineData?.mimeType === "image/png").length;
      if (pngCount > maxImagesInToolTurn) maxImagesInToolTurn = pngCount;
    }

    turn += 1;
    const recipe = {
      name: "Promo Animada BYOK",
      base: { type: "blank", width: 1080, height: 1080, color: "#0f172a" },
      motion: { feel: "agil", holdSeconds: 2.5 },
      changes: [
        {
          op: "add",
          kind: "text",
          name: "Titular",
          set: {
            text: "LANZAMIENTO", x: 90, y: 120, width: 900, height: 120, fontSize: 80, ink: "#ffffff", bold: true,
            motion: { entrance: "fadeUp", emphasis: "pulse", emphasisStep: 1 },
          },
        },
        {
          op: "add",
          kind: "badge",
          name: "Etiqueta",
          set: { text: "HOY", x: 90, y: 280, width: 220, height: 70, fontSize: 28, color: "#7c3aed", ink: "#ffffff" },
        },
        {
          op: "group",
          name: "Bloque principal",
          layers: ["Titular", "Etiqueta"],
          motion: { entrance: "fadeUp", stagger: "agil", step: 0 },
        },
      ],
    };

    if (turn === 1) {
      return route.fulfill({
        json: {
          candidates: [{
            content: {
              parts: [{
                functionCall: {
                  name: "qroma_medir",
                  args: { receta: recipe, vistaPrevia: true, vistaAnimacion: true },
                },
              }],
            },
          }],
        },
      });
    }
    if (turn === 2) {
      return route.fulfill({
        json: {
          candidates: [{
            content: {
              parts: [{ functionCall: { name: "qroma_componer", args: { receta: recipe } } }],
            },
          }],
        },
      });
    }
    return route.fulfill({
      json: {
        candidates: [{
          content: {
            parts: [{ text: "Listo, animé el anuncio con storyboard revisado." }],
          },
        }],
      },
    });
  });

  await openAiPanel(page);
  await page.getByRole("button", { name: "Configurar API Key" }).click();
  const dialog = page.getByRole("dialog", { name: "Configurar IA (BYOK)" });
  await dialog.getByLabel("API Key").fill("AIza-test-fase15");
  await dialog.getByRole("button", { name: "Guardar configuración" }).click();

  await page.getByRole("textbox", { name: "Encargo" }).fill("Crea un anuncio animado y revisa el storyboard");
  await page.getByRole("button", { name: /Enviar/i }).click();

  await expect(page.getByText("Listo, animé el anuncio con storyboard revisado.")).toBeVisible({ timeout: 25000 });
  // Confirma que Gemini recibió tanto la miniatura PNG como el storyboard PNG de 4 cuadros en la misma respuesta.
  expect(maxImagesInToolTurn).toBe(2);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Promo Animada BYOK");
});

