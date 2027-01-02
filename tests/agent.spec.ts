import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { z } from "zod";
import { missingLayerError } from "../src/editor/missingLayer";
import { blank, copyTemplate, documentSchema, layer, type TemplateDocument } from "../src/editor/model";
import { connectorPoints } from "../src/editor/connectors";
import { captureLayerGroup, createLayerGroup, groupAsTemplate } from "../src/editor/layerGroups";
import { qrCodeGeometry } from "../src/editor/qrCodeGeometry";
import { normalizeRecipe } from "../src/editor/recipeShape";
import { decodeQrMatrix } from "./unit/qrDecoder";
import { buildSyntheticSmartBgOnnx } from "./onnxTestModel";
import { equipmentSaleRecipe } from "../src/editor/equipmentSale";
import { archiveChangedDuringRead, measureTextPhrase, writeComposition } from "../scripts/qroma-render.mjs";

const program = fileURLToPath(new URL("../scripts/qroma-arte.mjs", import.meta.url));
const serverProgram = fileURLToPath(new URL("../scripts/qroma-mcp.mjs", import.meta.url));
const diagnosticProgram = fileURLToPath(new URL("../scripts/qroma-mcp-diagnostico.mjs", import.meta.url));
const example = fileURLToPath(new URL("../scripts/ejemplos/audifonos.json", import.meta.url));
const run = promisify(execFile);
// Las herramientas de Qroma devuelven un objeto JSON. El cliente MCP recibe contenido estructurado de cualquier tipo.
const toolDataSchema = z.record(z.string(), z.json());

/** Un edit con un nombre inventado debe devolver el fondo real para que el siguiente intento lo use. */
test("un edit rechazado nombra las capas que sí existen", () => {
  const layers = [
    { id: "fondo", name: "Fondo", kind: "background" as const },
    { id: "titulo", name: "Titular", kind: "text" as const },
  ];
  expect(missingLayerError(layers, "«Fondo crema»")).toBe(
    "No existe la capa «Fondo crema». Las capas que sí existen son: «Fondo» (background), «Titular» (text). edit no crea capas; para una capa nueva usa add.",
  );
  expect(missingLayerError(layers, "con id «no-existe»")).toContain(
    "No existe la capa con id «no-existe». Las capas que sí existen son: «Fondo» (background), «Titular» (text).",
  );
  const many = [
    { id: "fondo", name: "Fondo", kind: "background" as const },
    ...Array.from({ length: 24 }, (_, index) => ({ id: `nota-${index}`, name: `Nota ${index + 1}`, kind: "text" as const })),
  ];
  const listed = missingLayerError(many, "«Fondo crema»");
  expect(listed.startsWith("No existe la capa «Fondo crema». Las capas que sí existen son: «Fondo» (background)")).toBe(true);
  expect(listed).toContain("y 1 más");
  expect(listed.endsWith("edit no crea capas; para una capa nueva usa add.")).toBe(true);
  // Dos capas con el mismo nombre se distinguen por el id que la receta ya sabe usar.
  const repeated = missingLayerError([
    { id: "foto-a", name: "Foto", kind: "photo" },
    { id: "foto-b", name: "Foto", kind: "photo" },
  ], "«Otra»");
  expect(repeated).toContain("«Foto» (photo {\"id\":\"foto-a\"})");
  expect(repeated).toContain("«Foto» (photo {\"id\":\"foto-b\"})");
});

/** El dibujante escribe el origen dentro del paquete que se guarda en el historial y en la biblioteca. */
test("el dibujante conserva el origen de IA dentro del paquete editable", async () => {
  const recipe = { name: "Prueba de origen", base: { type: "blank", width: 320, height: 240 }, size: { width: 480, height: 1200 }, changes: [] };
  const result = await writeComposition(recipe, { generatedWithAi: true });
  try {
    const files = unzipSync(await readFile(result.qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    expect(doc.origin).toBe("ai");
    expect(doc.type).toBe("template");
    expect(doc).toMatchObject({ width: 480, height: 1200, layers: [expect.objectContaining({ kind: "background", width: 480, height: 1200 })] });
  } finally {
    await rm(dirname(result.qroma), { recursive: true, force: true });
  }
});

/** Comprueba que la respuesta tenga un objeto JSON para que la prueba pueda consultar sus campos. */
function toolData(result: Awaited<ReturnType<Client["callTool"]>>) {
  return toolDataSchema.parse(result.structuredContent);
}

/** Configura el proceso real. Una prueba puede capturar stderr o darle su propia carpeta temporal. */
function qromaTransport(options: { stderr?: "pipe"; env?: Record<string, string> } = {}) {
  return new StdioClientTransport({
    command: process.execPath,
    args: [serverProgram],
    stderr: options.stderr,
    env: { ...(process.env.QROMA_CHROMIUM ? { QROMA_CHROMIUM: process.env.QROMA_CHROMIUM } : {}), ...options.env },
  });
}

/** Abre el MCP real de Qroma para probarlo por el mismo protocolo que usa un cliente. */
async function connectQroma(transport = qromaTransport()) {
  const client = new Client({ name: "prueba-qroma", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

/** Verifica que la misma foto local se dibuje al medir, componer y reabrir el paquete por sí solo. */
test("el MCP importa imágenes locales, conserva su retoque y permite reemplazarlas", async ({ page }, info) => {
  const dir = info.outputPath("imagenes-locales");
  await mkdir(dir, { recursive: true });
  const pngPath = join(dir, "Foto del taller.png");
  const jpegPath = join(dir, "Producto.jpg");
  const [pngData, jpegData] = await page.evaluate(() => {
    // Una foto opaca y otra de color distinto permiten revisar el recorte y el reemplazo.
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#125ca6";
    ctx.fillRect(0, 0, 32, 32);
    const png = canvas.toDataURL("image/png").split(",")[1];
    ctx.fillStyle = "#a02a18";
    ctx.fillRect(0, 0, 32, 32);
    return [png, canvas.toDataURL("image/jpeg").split(",")[1]];
  });
  const png = Buffer.from(pngData, "base64");
  const jpeg = Buffer.from(jpegData, "base64");
  await Promise.all([writeFile(pngPath, png), writeFile(jpegPath, jpeg)]);
  const client = await connectQroma();
  try {
    const imagenes = [{ id: "foto-taller", ruta: relative(process.cwd(), pngPath) }, { id: "producto", ruta: jpegPath }];
    const receta = {
      name: "Taller en Qroma", base: { type: "blank", width: 128, height: 128 }, changes: [
        { op: "add", kind: "photo", name: "Foto del taller", set: {
          assetId: "foto-taller", width: 128, height: 128, fit: "cover", photoZoom: 1.25,
        } },
        { op: "retouch", layer: "Foto del taller", actions: [
          { op: "brush", mode: "erase", diameter: 12, points: [{ x: 0.5, y: 0.5 }] },
        ] },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, imagenes, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const preview = measured.content.find(({ type }) => type === "image");
    expect(preview).toBeDefined();
    expect((await readdir(dir)).sort()).toEqual(["Foto del taller.png", "Producto.jpg"]);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta, imagenes, directorio: dir } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed);
    if (typeof qroma !== "string") throw Error("El MCP no devolvió el archivo editable.");
    const originalFiles = unzipSync(await readFile(qroma));
    const original = documentSchema.parse(JSON.parse(strFromU8(originalFiles["template.json"])));
    const photo = original.layers.find(({ name }) => name === "Foto del taller");
    expect(photo).toMatchObject({ assetId: "foto-taller", photoZoom: 1.25, maskId: expect.any(String) });
    expect(Buffer.from(originalFiles["assets/foto-taller"])).toEqual(png);
    expect(originalFiles[`assets/${photo?.maskId}`]).toBeDefined();
    expect(originalFiles["assets/producto"]).toBeUndefined();
    expect(strFromU8(originalFiles["template.json"])).not.toContain(pngPath);

    // El ZIP tiene la foto y la máscara, así que la vista coincide después de mover el archivo fuente.
    await rename(pngPath, join(dir, "Foto movida.png"));
    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: qroma, vistaPrevia: true } });
    expect(opened.isError, JSON.stringify(opened.content)).not.toBe(true);
    expect(opened.content.find(({ type }) => type === "image")).toEqual(preview);

    const expectedBase = toolData(opened).base;
    const replacement = await client.callTool({ name: "qroma_componer", arguments: {
      directorio: dir, imagenes: [imagenes[1]], receta: {
        name: "Taller con otra foto", base: expectedBase,
        changes: [{ op: "edit", layer: "Foto del taller", set: { assetId: "producto" } }],
      },
    } });
    expect(replacement.isError, JSON.stringify(replacement.content)).not.toBe(true);
    const revised = toolData(replacement).qroma;
    if (typeof revised !== "string") throw Error("El MCP no devolvió el archivo revisado.");
    const revisedFiles = unzipSync(await readFile(revised));
    const revisedDoc = documentSchema.parse(JSON.parse(strFromU8(revisedFiles["template.json"])));
    expect(revisedDoc.layers.find(({ name }) => name === "Foto del taller")).toMatchObject({ assetId: "producto", maskId: null });
    expect(Buffer.from(revisedFiles["assets/producto"])).toEqual(jpeg);
    expect(revisedFiles["assets/foto-taller"]).toBeUndefined();

    const collision = await client.callTool({ name: "qroma_medir", arguments: {
      imagenes: [{ id: "foto-taller", ruta: jpegPath }], receta: { ...receta, base: expectedBase },
    } });
    expect(collision.isError).toBe(true);
    expect(JSON.stringify(collision.content)).toContain("La clave de imagen «foto-taller» ya existe");
  } finally {
    await client.close();
  }
});

/** Rechaza entradas inválidas con un motivo útil y sin dejar una exportación a medias. */
test("el MCP rechaza imágenes locales ausentes, inválidas o con claves reservadas", async ({}, info) => {
  const dir = info.outputPath("entradas-invalidas");
  await mkdir(dir, { recursive: true });
  const malformed = join(dir, "Archivo roto.png");
  const oversized = join(dir, "Archivo grande.png");
  // La firma de PNG es válida. La comprobación compartida con el editor exige que el archivo se pueda abrir.
  await Promise.all([writeFile(malformed, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), writeFile(oversized, "")]);
  await truncate(oversized, 24_000_001);
  const webp = fileURLToPath(new URL("../public/assets/headphones.webp", import.meta.url));
  const receta = { name: "Foto rechazada", base: { type: "blank", width: 100, height: 100 }, changes: [] };
  const client = await connectQroma();
  try {
    const cases = [
      { imagenes: [{ id: "ausente", ruta: join(dir, "ausente.png") }], reason: "No se encontró el archivo indicado" },
      { imagenes: [{ id: "formato", ruta: example }], reason: "Elige un archivo JPG, PNG o WebP válido" },
      { imagenes: [{ id: "rota", ruta: malformed }], reason: "No se pudo leer la imagen" },
      { imagenes: [{ id: "grande", ruta: oversized }], reason: "La imagen supera los 24 MB" },
      { imagenes: [{ id: "studio-laptop", ruta: webp }], reason: "La clave de imagen «studio-laptop» ya existe" },
      { imagenes: [{ id: "doble", ruta: webp }, { id: "doble", ruta: webp }], reason: "El identificador de imagen «doble» está repetido" },
    ];
    for (const { imagenes, reason } of cases) {
      const result = await client.callTool({ name: "qroma_componer", arguments: { receta, imagenes, directorio: dir } });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toContain(reason);
    }
    expect((await readdir(dir)).sort()).toEqual(["Archivo grande.png", "Archivo roto.png"]);

    const phrase = await client.callTool({ name: "qroma_medir", arguments: {
      frase: { text: "Hola", font: "Arial", fontSize: 20, bold: false }, imagenes: [{ id: "local", ruta: webp }],
    } });
    expect(phrase.isError).toBe(true);
    expect(JSON.stringify(phrase.content)).toContain("Usa imagenes junto con receta");
  } finally {
    await client.close();
  }
});

/** Reproduce texto y distintivos del banner como capas nativas y verifica sus píxeles y el paquete. */
test("el MCP mide, exporta y reabre cursiva y degradados editables", async ({ page }, info) => {
  test.slow();
  const directory = info.outputPath("apariencia");
  await mkdir(directory, { recursive: true });
  const receta = {
    name: "Mantenimiento con estilos editables",
    base: { type: "blank", width: 320, height: 280 },
    changes: [
      { op: "add", kind: "text", name: "Descuento", set: {
        x: 22, y: 18, width: 276, height: 58, text: "35% DE DESCUENTO",
        font: "Inter Variable", fontSize: 25, bold: true, italic: true, ink: "#07114e",
      } },
      { op: "style-word", layer: "Descuento", index: 0, set: { italic: false } },
      { op: "style-word", layer: "Descuento", index: 0, set: { italic: null } },
      { op: "style-word", layer: "Descuento", index: 1, set: { italic: false } },
      { op: "style-word", layer: "Descuento", index: 2, set: { italic: false } },
      { op: "style-word", layer: "Descuento", index: 2, set: null },
      { op: "style-word", layer: "Descuento", index: 2, set: { italic: true } },
      { op: "add", kind: "badge", name: "Agenda tu mantenimiento", set: {
        x: 20, y: 100, width: 280, height: 60, style: "plain", text: "AGENDA TU MANTENIMIENTO",
        color: "#fb263a", ink: "#ffffff", font: "Arial", fontSize: 14, bold: true, align: "center",
        colorB: "#951323", design: { angle: 90 },
      } },
      { op: "edit", layer: "Agenda tu mantenimiento", set: { colorB: "#851323" } },
      { op: "add", kind: "badge", name: "Kit de limpieza", set: {
        x: 20, y: 180, width: 280, height: 70, style: "badgeSquare", text: "GRATIS",
        color: "#121924", ink: "#ffffff", font: "Barlow Condensed", fontSize: 30, bold: true, italic: true, align: "right",
        design: { gradientFill: true, endColor: "#eeeeee", angle: 0 },
      } },
      { op: "edit", layer: "Kit de limpieza", set: { gradient: { to: "#ffffff" } } },
    ],
  };
  const client = await connectQroma();
  try {
    const catalog = toolData(await client.callTool({ name: "qroma_catalogo", arguments: { parte: "fuentes" } }));
    expect(catalog.italicFonts).toEqual(["Arial", "Inter Variable", "Barlow Condensed"]);
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    expect(report.layers).toEqual(expect.arrayContaining([expect.objectContaining({
      name: "Descuento", text: expect.objectContaining({
        italic: true, words: [
          expect.objectContaining({ text: "35%", italic: true, bold: true }),
          expect.not.objectContaining({ italic: true }),
          expect.objectContaining({ text: "DESCUENTO", italic: true }),
        ],
      }),
    })]));
    // El texto del kit cae sobre el extremo claro. Su color inicial oscuro por sí solo pasaría la prueba.
    expect(report.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ layer: "Kit de limpieza", code: "LOW_CONTRAST" })]));

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta, directorio: directory } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("El MCP no devolvió las rutas del banner.");
    const packageBytes = unzipSync(await readFile(qroma));
    const doc = documentSchema.parse(JSON.parse(strFromU8(packageBytes["template.json"])));
    expect(doc.layers.find(({ name }) => name === "Descuento")).toMatchObject({
      italic: true, bold: true, wordStyles: { words: [{ index: 1, italic: false }, { index: 2, italic: true }] },
    });
    const badges = doc.layers.filter(({ kind }) => kind === "badge");
    // Cambiar el color con un alias conserva la forma y el resto de los ajustes del relleno.
    expect(badges.map(({ style, design, assetId }) => [style, design, assetId])).toEqual([
      ["plain", { gradientFill: true, endColor: "#851323", angle: 90 }, null],
      ["badgeSquare", { gradientFill: true, endColor: "#ffffff", angle: 0 }, null],
    ]);
    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: qroma, vistaPrevia: true } });
    const preview = measured.content.find(({ type }) => type === "image");
    expect(preview).toBeDefined();
    expect(opened.content.find(({ type }) => type === "image")).toEqual(preview);
    expect(composed.content.find(({ type }) => type === "image")).toEqual(preview);

    const pixels = await page.evaluate(async (data) => {
      const source = new Image();
      source.src = "data:image/png;base64," + data;
      await source.decode();
      const canvas = document.createElement("canvas");
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(source, 0, 0);
      // Muestrea lejos del texto para comprobar los colores y que solo la cápsula recorte su esquina.
      return [[20, 100], [65, 108], [65, 151], [21, 181], [290, 184]].map(([x, y]) =>
        Array.from(context.getImageData(x, y, 1, 1).data));
    }, (await readFile(png)).toString("base64"));
    expect(pixels[0]).toEqual([255, 255, 255, 255]);
    expect(pixels[1][0]).toBeGreaterThan(pixels[2][0] + 60);
    expect(pixels[3][0]).toBeLessThan(40);
    expect(pixels[4][0]).toBeGreaterThan(220);

    const frase = { text: "¡35% de descuento!", font: "Inter Variable", fontSize: 42, bold: true };
    const upright = toolData(await client.callTool({ name: "qroma_medir", arguments: { frase } }));
    const italic = toolData(await client.callTool({ name: "qroma_medir", arguments: { frase: { ...frase, italic: true } } }));
    expect(italic).toMatchObject({ italic: true, bold: true });
    expect(italic.width).not.toEqual(upright.width);
    // El renderizador compartido también recibe la frase sin pasar por el esquema de entrada del MCP.
    await expect(measureTextPhrase({ ...frase, italic: "false" })).rejects.toThrow("Para italic usa true o false");

    const rejected = await client.callTool({ name: "qroma_medir", arguments: { receta: { ...receta, changes: [
      ...receta.changes, { op: "edit", layer: "Descuento", set: { font: "Oxanium", italic: true } },
    ] } } });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("no puede usar cursiva con la fuente «Oxanium»");
  } finally {
    await client.close();
  }
});

test("el script compone un anuncio que el editor importa y dibuja igual", async ({ page }, info) => {
  await mkdir(info.outputDir, { recursive: true });
  const { stdout } = await run(process.execPath, [program, "componer", example, info.outputDir]);
  const { qroma, png } = JSON.parse(stdout);
  const [packageBytes, pngBytes] = await Promise.all([readFile(qroma), readFile(png)]);
  const packed = unzipSync(packageBytes);
  const doc: TemplateDocument = JSON.parse(strFromU8(packed["template.json"]));
  // El diseño pertenece a una copia con capas editables y conserva la foto original de la biblioteca.
  expect(doc.id).not.toBe("frecuencia-studio");
  expect(doc.layers.find(({ name }) => name === "Llamada a la acción")?.text).toBe("ESCÚCHALOS HOY");
  expect(packed["assets/studio-headphones"]).toBeDefined();
  expect([pngBytes.readUInt32BE(16), pngBytes.readUInt32BE(20)]).toEqual([1080, 1080]);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles(qroma);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Volumen Total");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar PNG" }).click(),
  ]);
  expect(pngBytes.equals(await readFile(await download.path()))).toBe(true);
});

/** Comprueba que el MCP pueda medir y exportar la misma receta de venta que arma el formulario. */
test("el MCP compone Venta de equipos y conserva la ficha editable", async ({}, info) => {
  const client = await connectQroma();
  try {
    const catalog = toolData(await client.callTool({ name: "qroma_catalogo", arguments: { id: "venta-equipos" } }));
    expect(catalog).toMatchObject({ width: 323, height: 584 });
    // Armar una venta requiere una foto indicada, aunque la muestra ya tenga una ilustración.
    expect(() => equipmentSaleRecipe({ modelo: "Dell Latitude 5420", precio: "$9,366.00", foto: "desconocida" }))
      .toThrow("Elige una foto para el anuncio.");
    const receta = equipmentSaleRecipe({
      modelo: "Dell Latitude 5420", precio: "$9,366.00", procesador: "Intel Core i7-1165G7",
      pantalla: "Pantalla 14″ FHD", memoria: "16 GB RAM", almacenamiento: "256 GB SSD",
      sistema: "Windows 11 Pro", color: "Color plata", accesorios: "Incluye cargador", foto: "studio-laptop",
    });
    const measured = toolData(await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } }));
    expect(measured).toMatchObject({ width: 323, height: 584, warnings: [] });
    const output = info.outputPath("venta-de-equipos");
    await mkdir(output, { recursive: true });
    const result = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta, directorio: output } }));
    const doc = JSON.parse(strFromU8(unzipSync(await readFile(z.string().parse(result.qroma)))["template.json"]));
    // La ficha y la foto se pueden actualizar desde el editor. Los datos omitidos salen de la ficha.
    expect(doc.layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Precio", text: "$9,366.00", editable: ["text"] }),
      expect.objectContaining({ name: "Foto del equipo", assetId: "studio-laptop", editable: ["asset", "crop"] }),
      expect.objectContaining({ name: "Sistema operativo", x: 22, text: "Windows 11 Pro" }),
    ]));
    expect(doc.layers).not.toContainEqual(expect.objectContaining({ name: "Gráficos" }));
  } finally {
    await client.close();
  }
});

/** Usa una foto incluida en el origen del trabajo al dibujar la plantilla del catálogo. */
test("Venta de equipos conserva la foto propia que viaja en el encargo", async ({}, info) => {
  const photoId = "foto-propia-venta";
  const source = blank("Origen del trabajo", 323, 584);
  source.layers.push(layer("photo", "Foto adjunta", { assetId: photoId, visible: false }));
  const photo = await readFile(new URL("../public/assets/laptop.webp", import.meta.url));
  const bytes = Buffer.from(zipSync({
    "template.json": strToU8(JSON.stringify(source)),
    "assets.json": strToU8(JSON.stringify({ [photoId]: "image/webp" })),
    ["assets/" + photoId]: photo,
  }));
  const output = info.outputPath("venta-con-foto");
  await mkdir(output, { recursive: true });
  const result = await writeComposition(equipmentSaleRecipe({ modelo: "Dell Latitude 5420", precio: "$9,366.00" }, photoId), {
    output, archive: { path: "origen.qroma", bytes }, includePreview: true,
  });
  const packed = unzipSync(await readFile(result.qroma));
  const doc = documentSchema.parse(JSON.parse(strFromU8(packed["template.json"])));
  expect(doc.layers.find(({ kind }) => kind === "photo")).toMatchObject({ name: "Foto del equipo", assetId: photoId });
  expect(Buffer.from(packed["assets/" + photoId])).toEqual(photo);
  expect(packed["assets/studio-laptop"]).toBeUndefined();
});

/** Prueba que el MCP mida y exporte una foto con el encuadre del catálogo y los retoques. */
test("el MCP enumera recursos, acerca y retoca una foto y devuelve los archivos y una miniatura", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let output: string | undefined;
  try {
    // El servidor expone metadatos legibles y cada herramienta declara título, hints explícitos y esquema sin $ref recursivos.
    expect(client.getServerVersion()).toMatchObject({ name: "qroma", title: "Qroma Studio", description: expect.any(String) });
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name).sort()).toEqual(["qroma_abrir", "qroma_catalogo", "qroma_comparar", "qroma_componer", "qroma_medir", "qroma_presentar"]);
    for (const tool of tools) {
      expect(typeof tool.title === "string" && tool.title.trim().length > 0).toBe(true);
      expect(tool.inputSchema).not.toHaveProperty("$defs");
    }
    const annotationsByTool = Object.fromEntries(tools.map(({ name, annotations }) => [name, annotations]));
    const readOnlyHints = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
    const writeHints = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
    expect(annotationsByTool).toEqual({
      qroma_catalogo: readOnlyHints,
      qroma_abrir: readOnlyHints,
      qroma_comparar: readOnlyHints,
      qroma_medir: readOnlyHints,
      qroma_componer: writeHints,
      qroma_presentar: writeHints,
    });
    const catalog = await client.callTool({ name: "qroma_catalogo", arguments: {} });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    expect(toolData(catalog).images).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "studio-laptop", background: "transparent", crop: expect.objectContaining({ photoZoom: expect.any(Number) }) }),
      expect.objectContaining({ id: "studio-monitor", kind: "photo" }),
      expect.objectContaining({ id: "studio-headphones", kind: "photo" }),
    ]));

    // Reproduce los campos que Gemini dejó junto a op. El foco explícito dentro de set gana.
    const receta = {
      name: "Retoque desde MCP",
      base: { type: "blank", width: 760, height: 360 },
      changes: [
        { op: "add", kind: "photo", name: "Equipo", set: {
          assetId: "studio-laptop", width: 500, height: 320, crop: { focusX: 0.5, focusY: 0.4, photoZoom: 2 },
        } },
        { op: "edit", layer: "Equipo", crop: { photoZoom: 3.75, focusX: 0.5 }, contactShadow: 0.4,
          focusX: 0.6, focusY: 0.4, set: { fit: "cover", focusX: 0.25 } },
        { op: "retouch", layer: "Equipo", actions: [
          { op: "clear-light", tolerance: 42 },
          { op: "brush", mode: "erase", diameter: 20, points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }] },
        ] },
        { op: "add", kind: "text", name: "Título", set: { text: "Listo para trabajar", x: 480, y: 80 } },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const result = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
    const { qroma, png } = toolData(result);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("El MCP no devolvió las rutas de los archivos.");
    output = dirname(qroma);
    const files = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    const photo = doc.layers.find(({ kind }) => kind === "photo");
    expect(photo).toMatchObject({ assetId: "studio-laptop", fit: "cover", photoZoom: 3.75, focusX: 0.25, focusY: 0.4, contactShadow: 0.4 });
    expect(photo).not.toHaveProperty("crop");
    expect(files[`assets/${photo?.maskId}`]).toBeDefined();
    const pngBytes = await readFile(png);
    expect([pngBytes.readUInt32BE(16), pngBytes.readUInt32BE(20)]).toEqual([760, 360]);
    const preview = result.content.find((content) => content.type === "image");
    expect(preview?.mimeType).toBe("image/png");
    expect(Buffer.from(preview?.data ?? "", "base64").readUInt32BE(16)).toBe(760);

    // Una clave con forma válida sigue requiriendo que Qroma tenga ese recurso instalado.
    const rejected = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: { ...receta, changes: [
        { op: "add", kind: "photo", name: "Ajena", set: { assetId: "imagen-externa" } },
      ] } },
    });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("no pertenece a la biblioteca de Qroma");

    // Retocar cambia la máscara. Un ajuste de encuadre en ese paso debe explicar cómo separarlo.
    const misplaced = await client.callTool({
      name: "qroma_medir",
      arguments: { receta: { ...receta, changes: [receta.changes[0], {
        op: "retouch", layer: "Equipo", actions: [{ op: "clear-light", tolerance: 40 }], crop: { focusX: 0.5 },
      }] } },
    });
    expect(misplaced.isError).toBe(true);
    expect(JSON.stringify(misplaced.content)).toContain("Para retouch usa actions.");
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba el informe de medición por MCP y por consola con una misma receta de banner. */
test("el MCP y la consola miden el texto, el giro y los márgenes de seguridad sin exportar", async ({}, info) => {
  const receta = {
    name: "Diagnóstico general",
    base: { type: "blank", width: 1360, height: 200 },
    changes: [
      { op: "add", kind: "text", name: "Titular", set: {
        x: 70, y: 30, width: 205, height: 30, fontSize: 48, font: "Montserrat",
        bold: true, text: "Consulta equipos certificados",
      }},
      { op: "add", kind: "text", name: "Texto centrado", set: {
        x: 20, y: 74, width: 400, height: 28, align: "center", fontSize: 20, text: "Pro\nMax",
      }},
      { op: "add", kind: "graphic", name: "Diagonal al borde", set: {
        x: 0, y: 0, width: 60, height: 20, rotation: 90,
      }},
      { op: "add", kind: "badge", name: "Distintivo", set: {
        x: 1270, y: 92, width: 80, height: 32, style: "badgeTag", fontSize: 13, text: "Revisado",
      }},
      { op: "add", kind: "text", name: "Texto girado", set: {
        x: 60, y: 126, width: 70, height: 24, rotation: 90, fontSize: 20, text: "Pro",
      }},
      { op: "add", kind: "logo", name: "Trazo corto", set: {
        x: 100, y: 134, width: 32, height: 20, style: "wordmark",
        text: "Centro especializado en equipos certificados",
      }},
      { op: "add", kind: "text", name: "Borrador oculto", set: { text: "Oculto", visible: false } },
    ],
  };
  // Usa la misma receta en ambas entradas para detectar diferencias en los campos o las unidades.
  const recipePath = join(info.outputDir, "medicion.json");
  await mkdir(info.outputDir, { recursive: true });
  await writeFile(recipePath, JSON.stringify(receta));
  const client = await connectQroma();
  try {
    const [result, { stdout }] = await Promise.all([
      client.callTool({ name: "qroma_medir", arguments: { receta } }),
      run(process.execPath, [program, "medir", recipePath]),
    ]);
    expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
    // La herramienta entrega solo el informe. Las medidas son independientes de la escala del lienzo de prueba.
    expect(result.content.map(({ type }) => type)).toEqual(["text"]);
    const report = toolData(result);
    expect(JSON.parse(stdout)).toEqual(report);
    expect(report).toMatchObject({
      name: "Diagnóstico general", width: 1360, height: 200, units: "px",
      safeArea: { x: 56, y: 24, width: 1248, height: 152 },
    });
    expect(report).not.toHaveProperty("qroma");
    expect(report).not.toHaveProperty("png");
    expect(report.layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Titular", text: expect.objectContaining({
        fontFamily: "Qroma Montserrat", requestedFontSize: 48, clipped: false,
      }) }),
      expect.objectContaining({ name: "Texto centrado", safeAreaClearancePx: expect.objectContaining({
        left: expect.any(Number),
      }), text: expect.objectContaining({
        clipped: false, lines: [expect.objectContaining({ text: "Pro" }), expect.objectContaining({ text: "Max" })],
      }) }),
      expect.objectContaining({ name: "Diagonal al borde", bounds: {
        x: -20, y: 0, width: expect.closeTo(20), height: expect.closeTo(60),
      } }),
      expect.objectContaining({ name: "Distintivo", text: expect.objectContaining({
        // Los distintivos nacen centrados por defecto dentro de la zona útil de la etiqueta badgeTag.
        bounds: expect.objectContaining({ x: expect.closeTo(1287.22) }),
      }) }),
    ]));
    // El texto centrado queda dentro del margen aunque su caja cruce el borde. El fondo y la diagonal admiten ese cruce.
    // El texto blanco sobre el lienzo blanco no se lee. Ese aviso se prueba aparte y no cambia estos márgenes.
    const listed = (report.warnings ?? []) as { code?: string }[];
    expect(listed.filter((warning) => warning.code !== "LOW_CONTRAST")).toEqual([
      expect.objectContaining({
        layer: "Titular", index: 1, code: "TEXT_SHRUNK", reductionPx: expect.any(Number),
        cause: expect.stringMatching(/^(height|width|wrap)$/),
        drawnLines: expect.any(Number), requestedLines: expect.any(Number),
        recommendedFontSize: expect.any(Number),
        recommendedBox: { width: 205, height: expect.any(Number) },
      }),
      expect.objectContaining({
        layer: "Texto centrado", index: 2, code: "TEXT_SHRUNK", reductionPx: expect.any(Number),
        cause: "height", drawnLines: 2, requestedLines: 2,
        recommendedFontSize: expect.any(Number),
        recommendedBox: { width: 400, height: 42 },
      }),
      { layer: "Distintivo", index: 4, code: "OUTSIDE_SAFE_AREA", overflowPx: { left: 0, top: 0, right: 46, bottom: 0 }, suggestedX: 1224 },
      { layer: "Texto girado", index: 5, code: "OUTSIDE_SAFE_AREA", overflowPx: { left: 16.8, top: 0, right: 0, bottom: 0 }, suggestedX: 77 },
      { layer: "Trazo corto", index: 6, code: "TEXT_CLIPPED" },
      { layer: "Trazo corto", index: 6, code: "WORD_BROKEN", word: 0, text: "Centro", parts: ["Cent", "ro"] },
    ]);
    expect(report.layers).not.toEqual(expect.arrayContaining([expect.objectContaining({ name: "Borrador oculto" })]));
  } finally {
    await client.close();
  }
});

/** Aplica las cajas sugeridas y vuelve a medir para comprobar los tamaños solicitados en la receta. */
test("el MCP recomienda cajas que conservan la letra normal y los estilos por palabra", async () => {
  const client = await connectQroma();
  try {
    const receta = {
      name: "Cajas de texto", base: { type: "blank", width: 640, height: 420 },
      changes: [
        { op: "add", kind: "text", name: "Dos renglones", set: {
          x: 24, y: 30, width: 400, height: 65, fontSize: 48, text: "Primera línea\nSegunda línea", ink: "#14203a",
        } },
        { op: "add", kind: "text", name: "Caja angosta", set: {
          x: 24, y: 170, width: 9, height: 70, fontSize: 28, text: "WW", ink: "#14203a",
        } },
        { op: "add", kind: "text", name: "Palabra resaltada", set: {
          x: 170, y: 170, width: 90, height: 40, fontSize: 28, text: "Hola ancho", ink: "#14203a",
        } },
        { op: "style-word", layer: "Palabra resaltada", index: 1, set: { fontSize: 72, bold: true } },
      ],
    };
    const first = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(first.isError, JSON.stringify(first.content)).not.toBe(true);
    const warnings = z.array(z.object({ code: z.string(), layer: z.string(),
      recommendedBox: z.object({ width: z.number(), height: z.number() }).optional(),
    })).parse(toolData(first).warnings).filter(({ code }) => code === "TEXT_SHRUNK");
    expect(warnings).toMatchObject([
      { layer: "Dos renglones", recommendedBox: { width: 400, height: 100 } },
      { layer: "Caja angosta", recommendedBox: { width: expect.any(Number), height: expect.any(Number) } },
      { layer: "Palabra resaltada", recommendedBox: { width: expect.any(Number), height: expect.any(Number) } },
    ]);
    expect(warnings[1]?.recommendedBox?.width).toBeGreaterThan(9);
    expect(warnings[2]?.recommendedBox?.width).toBeGreaterThan(90);
    // El mismo cambio que recibiría Gemini comprueba la sugerencia con el renderizador completo.
    const corrected = { ...receta, changes: [...receta.changes, ...warnings.map(({ layer, recommendedBox }) => ({
      op: "edit", layer, set: recommendedBox,
    }))] };
    const second = await client.callTool({ name: "qroma_medir", arguments: { receta: corrected } });
    expect(second.isError, JSON.stringify(second.content)).not.toBe(true);
    const report = toolData(second);
    expect(report.warnings).not.toEqual(expect.arrayContaining([expect.objectContaining({ code: "TEXT_SHRUNK" })]));
    expect(report.warnings).not.toEqual(expect.arrayContaining([expect.objectContaining({ code: "TEXT_CLIPPED" })]));
    expect(report.layers).toMatchObject([
      { kind: "background" },
      { name: "Dos renglones", text: { fontSize: 48, clipped: false } },
      { name: "Caja angosta", text: { fontSize: 28, clipped: false } },
      { name: "Palabra resaltada", text: { fontSize: 28, clipped: false,
        words: expect.arrayContaining([expect.objectContaining({ text: "ancho", fontSize: 72 })]) } },
    ]);
  } finally {
    await client.close();
  }
});

/** Revisa que un agente pueda transformar, duplicar e insertar grupos sin perder sus capas. */
test("el MCP compone y mide grupos editables y reutiliza un grupo del catálogo", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Oferta con grupos",
      base: { type: "blank", width: 1360, height: 400 },
      changes: [
        { op: "add", kind: "text", name: "Título", set: { x: 40, y: 40, width: 280, height: 48, text: "Oferta" } },
        { op: "add", kind: "text", name: "Subtítulo", set: { x: 40, y: 96, width: 280, height: 32, text: "Detalle" } },
        { op: "group", name: "Encabezado", layers: ["Título", "Subtítulo"] },
        { op: "rename-group", group: "Encabezado", name: "Oferta" },
        { op: "transform-group", group: "Oferta", x: 250, y: 35, scale: 0.5 },
        { op: "duplicate-group", group: "Oferta", name: "Oferta pequeña", x: 560 },
        { op: "ungroup", group: "Oferta pequeña" },
        { op: "insert-group", template: "recursos-servicios", group: "Anticipo",
          name: "Ficha de servicio", x: 750, y: 60, scale: 0.5 },
        { op: "group", name: "Reagrupado", layers: ["Título · 2", "Subtítulo · 2"] },
        { op: "remove", layer: "Subtítulo · 2" },
        // Un estilo de galería aporta geometría, pero el grupo se refiere al nombre que se pidió en add.
        { op: "add", kind: "graphic", name: "Sombra · Base difusa", set: { style: "circle" } },
        { op: "add", kind: "graphic", name: "Órbitas del producto", set: { style: "rings" } },
        { op: "group", name: "Recursos del producto", layers: ["Sombra · Base difusa", "Órbitas del producto"] },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    expect(toolData(measured).groups).toEqual([
      { name: "Oferta", layers: ["Título", "Subtítulo"], bounds: expect.objectContaining({ x: 250, y: 35 }) },
      { name: "Ficha de servicio", layers: expect.arrayContaining(["Anticipo · fondo", "Anticipo · título"]), bounds: expect.objectContaining({ x: 750, y: 60 }) },
      { name: "Recursos del producto", layers: ["Sombra · Base difusa", "Órbitas del producto"], bounds: expect.any(Object) },
    ]);
    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed);
    if (typeof qroma !== "string") throw Error("El MCP no devolvió el documento agrupado.");
    output = dirname(qroma);
    const doc = JSON.parse(strFromU8(unzipSync(await readFile(qroma))["template.json"])) as TemplateDocument;
    // Los grupos usan identificadores vigentes de la copia y preservan la capa duplicada al disolverse.
    for (const group of doc.groups ?? []) {
      expect(group.layerIds.length).toBeGreaterThanOrEqual(2);
      expect(group.layerIds.every((id) => doc.layers.some((item) => item.id === id))).toBe(true);
    }
    expect(doc.layers.find(({ name }) => name === "Título · 2")?.x).toBe(560);
    expect(doc.layers.some(({ name }) => name === "Subtítulo · 2")).toBe(false);
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Abre un archivo real con dos capas homónimas, un grupo y una foto con una máscara incrustada. */
test("el MCP abre un .qroma existente, mide su edición y exporta una copia con sus recursos", async ({ page }, info) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const source = blank("Plantilla compartida", 480, 1200);
  source.layers.push(
    layer("text", "Texto", { id: "texto-primero", text: "Mantener texto", x: 36, y: 64, ink: "#07114e" }),
    layer("text", "Texto", { id: "texto-segundo", text: "Cambiar texto", x: 38, y: 152, ink: "#07114e" }),
    layer("photo", "Kit", { id: "foto-kit", assetId: "studio-laptop", maskId: "mascara-propia",
      x: 40, y: 250, width: 250, height: 360 }),
  );
  source.groups = [{ id: "producto", name: "Producto", layerIds: ["texto-segundo", "foto-kit"] }];
  // Recorta una esquina de la máscara. Simula una versión anterior de una foto de catálogo con otros bytes.
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(3, 0, 29, 32);
    return canvas.toDataURL("image/png");
  });
  const mask = Buffer.from(dataUrl.split(",")[1], "base64");
  const photo = await readFile(new URL("../public/assets/monitor.webp", import.meta.url));
  const embeddedPhotoId = "archivo-studio-laptop-1";
  const original = zipSync({
    "template.json": strToU8(JSON.stringify(source)),
    "assets.json": strToU8(JSON.stringify({ "studio-laptop": "image/webp", "mascara-propia": "image/png" })),
    "assets/studio-laptop": photo,
    "assets/mascara-propia": mask,
  });
  const ruta = join(info.outputDir, "Diseño enviado.qroma");
  await mkdir(info.outputDir, { recursive: true });
  await writeFile(ruta, original);
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const [opened, { stdout }] = await Promise.all([
      client.callTool({ name: "qroma_abrir", arguments: { ruta, vistaPrevia: true } }),
      run(process.execPath, [program, "abrir", ruta]),
    ]);
    expect(opened.isError, JSON.stringify(opened.content)).not.toBe(true);
    const openedData = toolData(opened);
    expect(JSON.parse(stdout)).toEqual(openedData);
    expect(openedData).toMatchObject({
      name: source.name, width: 480, height: 1200, groups: source.groups,
      base: { type: "qroma", path: ruta }, embeddedAssetIds: [embeddedPhotoId, "mascara-propia"],
    });
    expect(opened.content.map(({ type }) => type)).toEqual(["text", "image"]);
    const receta = {
      name: "Una nueva versión",
      base: openedData.base,
      changes: [
        { op: "edit", layer: { id: "texto-segundo" }, set: { text: "Texto actualizado" } },
        { op: "transform-group", group: "Producto", x: 56 },
      ],
    };
    const report = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(report.isError, JSON.stringify(report.content)).not.toBe(true);
    expect(toolData(report).groups).toMatchObject([{ name: "Producto", bounds: { x: 56 } }]);
    expect(toolData(report).layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "texto-primero" }),
      expect.objectContaining({ id: "texto-segundo" }),
    ]));
    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("No se recibió la copia exportada.");
    output = dirname(qroma);
    const packed = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(packed["template.json"]));
    // Las claves internas conservan la selección por id. La plantilla y su archivo de origen son independientes.
    expect(doc.id).not.toBe(source.id);
    expect(doc.groups).toEqual(source.groups);
    expect(doc.layers.find(({ id }) => id === "texto-primero")?.text).toBe("Mantener texto");
    expect(doc.layers.find(({ id }) => id === "texto-segundo")).toMatchObject({ text: "Texto actualizado", x: 56 });
    expect(doc.layers.find(({ id }) => id === "foto-kit")?.assetId).toBe(embeddedPhotoId);
    expect(Buffer.from(packed["assets/" + embeddedPhotoId])).toEqual(photo);
    expect(Buffer.from(packed["assets/mascara-propia"])).toEqual(mask);
    expect(await readFile(ruta)).toEqual(Buffer.from(original));
    // Las rutas ajenas al formato se rechazan antes de intentar interpretar su contenido.
    const rejected = await client.callTool({ name: "qroma_abrir", arguments: { ruta: example } });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("Indica la ruta local de un archivo .qroma.");

    await page.locator('input[accept=".qroma"]').setInputFiles(qroma);
    await expect(page.getByLabel("Nombre del documento")).toHaveValue(receta.name);
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Exportar PNG" }).click(),
    ]);
    expect(await readFile(await download.path())).toEqual(await readFile(png));
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Compara recursos incrustados que comparten una clave y verifica tanto las medidas como el color de la miniatura. */
test("el MCP compara dos revisiones a escala real y marca sus zonas cambiadas", async ({ page }, info) => {
  const original = blank("Original", 80, 60);
  original.layers.push(layer("graphic", "Botón", { x: 10, y: 15, width: 12, height: 8, color: "#123456" }));
  original.layers.push(layer("photo", "Foto", { x: 2, y: 2, width: 4, height: 3, fit: "cover", assetId: "foto-compartida" }));
  const revision = structuredClone(original);
  revision.name = "Revisión";
  revision.layers[1].x = 40;
  const expanded = { ...original, width: 82 };
  // Ambos paquetes usan el mismo ID para fotos distintas. El navegador debe dibujar los bytes de cada uno.
  const photos = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 4;
    const context = canvas.getContext("2d")!;
    return ["#ff0000", "#00ff00"].map((color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 4, 4);
      return canvas.toDataURL().split(",")[1];
    });
  });
  await mkdir(info.outputDir, { recursive: true });

  /** Guarda un paquete de prueba con la foto incluida y devuelve su ruta. */
  async function saveArchive(file: string, doc: TemplateDocument, photo?: string) {
    const path = join(info.outputDir, file);
    await writeFile(path, zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify(photo ? { "foto-compartida": "image/png" } : {})),
      ...(photo && { "assets/foto-compartida": Buffer.from(photo, "base64") }),
    }));
    return path;
  }

  const before = await saveArchive("original.qroma", original, photos[0]);
  const after = await saveArchive("revision.qroma", revision, photos[1]);
  const larger = await saveArchive("ampliada.qroma", expanded, photos[0]);
  const beforeBytes = await readFile(before);
  const afterBytes = await readFile(after);
  const client = await connectQroma();
  try {
    /** Pide comparar el original con un archivo de revisión sin modificar ninguno. */
    const compare = (path: string) => client.callTool({ name: "qroma_comparar", arguments: { original: before, revision: path } });
    const result = await compare(after);
    expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
    // Cambian 12 píxeles de la foto y dos rectángulos de 12 × 8 por el movimiento del botón.
    expect(toolData(result)).toEqual({
      original: { name: "Original", width: 80, height: 60 },
      revision: { name: "Revisión", width: 80, height: 60 },
      width: 80, height: 60, changedPixels: 204,
      bounds: { x: 2, y: 2, width: 50, height: 21 },
    });
    const preview = result.content.find((content) => content.type === "image");
    if (preview?.type !== "image") throw Error("El MCP no devolvió el mapa visual.");
    expect(preview.mimeType).toBe("image/png");
    const pixels = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = "data:image/png;base64," + base64;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return [[3, 3], [11, 16], [41, 16], [40, 10]].map(([x, y]) =>
        Array.from(context.getImageData(x, y, 1, 1).data),
      );
    }, preview.data);
    const pink = [255, 65, 119, 255];
    expect(pixels.slice(0, 3)).toEqual([pink, pink, pink]);
    expect(pixels[3]).not.toEqual(pink);
    expect(toolData(await compare(before))).toMatchObject({ changedPixels: 0, bounds: null });
    expect(toolData(await compare(larger))).toMatchObject({
      width: 82, height: 60, changedPixels: 120, bounds: { x: 80, y: 0, width: 2, height: 60 },
    });

    // El tamaño máximo queda repartido en franjas. Un solo píxel cerca del borde también se detecta.
    const large = blank("Original grande", 8192, 8192);
    const largeRevision = structuredClone(large);
    largeRevision.layers.push(layer("graphic", "Un píxel", { x: 8179, y: 8181, width: 1, height: 1, color: "#07114e" }));
    const largeOriginal = await saveArchive("original-grande.qroma", large);
    const largeAfter = await saveArchive("revision-grande.qroma", largeRevision);
    const largeResult = await client.callTool({ name: "qroma_comparar", arguments: { original: largeOriginal, revision: largeAfter } });
    expect(largeResult.isError, JSON.stringify(largeResult.content)).not.toBe(true);
    expect(toolData(largeResult)).toMatchObject({
      width: 8192, height: 8192, changedPixels: 1, bounds: { x: 8179, y: 8181, width: 1, height: 1 },
    });

    const rejected = await compare(join(info.outputDir, "ausente.qroma"));
    expect(rejected.isError).toBe(true);
    expect(rejected.content).toEqual([expect.objectContaining({ text: expect.stringContaining("Etapa «leer archivo de revisión»") })]);
    expect(await readFile(before)).toEqual(beforeBytes);
    expect(await readFile(after)).toEqual(afterBytes);
  } finally {
    await client.close();
  }
});

/** Cancela una exportación real tras abrir Chromium y comprueba que otra llamada pueda terminar. */
test("el MCP limpia una composición cancelada sin interrumpir otra llamada", async () => {
  // Chromium también usa TMPDIR para sus sockets. Una ruta corta evita exceder el límite del sistema.
  const temp = await mkdtemp(join(tmpdir(), "qroma-cancel-"));
  const cancellation = new AbortController();
  const transport = qromaTransport({ stderr: "pipe", env: { TMPDIR: temp } });
  let log = "";
  transport.stderr?.on("data", (bytes: Buffer) => {
    log += bytes.toString("utf8");
    // La señal se envía cuando la composición ya tiene navegador y carpeta de salida.
    if (!cancellation.signal.aborted && log.includes("[qroma_componer] preparar página de Qroma")) {
      cancellation.abort(new Error("Cancelar exportación de prueba"));
    }
  });
  let client: Client | undefined;
  try {
    client = await connectQroma(transport);
    const exporting = client.callTool({
      name: "qroma_componer",
      arguments: { receta: { name: "Exportación cancelada", base: { type: "blank", width: 480, height: 1200 }, changes: [] } },
    }, { signal: cancellation.signal });
    const [catalog] = await Promise.all([
      client.callTool({ name: "qroma_catalogo", arguments: {} }),
      expect(exporting).rejects.toThrow("Cancelar exportación de prueba"),
    ]);
    expect(catalog.isError).not.toBe(true);
    await expect.poll(() => log).toMatch(/\[qroma_componer\] Solicitud cancelada durante/);
    expect((await readdir(temp)).filter((name) => name.startsWith("qroma-arte-"))).toEqual([]);
  } finally {
    try {
      await client?.close();
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
});

/** Comprueba un cierre sin saludo y un fallo real de Chromium usando las tuberías del MCP. */
test("el diagnóstico del MCP distingue la inicialización y un fallo al iniciar Chromium", async ({}, info) => {
  // Cierra stdin antes de enviar un saludo. El servidor explica el cierre en stderr y conserva stdout limpio.
  const earlyClose = run(process.execPath, [serverProgram]);
  earlyClose.child.stdin?.end();
  const { stdout, stderr } = await earlyClose;
  expect(stdout).toBe("");
  expect(stderr).toContain("El transporte se cerró antes de completar la inicialización MCP");

  const failed = run(process.execPath, [diagnosticProgram], {
    env: { ...process.env, QROMA_CHROMIUM: join(info.outputDir, "chromium-ausente") },
  });
  await expect(failed).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringMatching(/Cliente MCP inicializado[\s\S]*Etapa «iniciar Chromium»[\s\S]*QROMA_CHROMIUM/),
  });

  // Node arranca pero rechaza las opciones de Chromium. La causa solo aparece en el stderr del proceso.
  const crashed = run(process.execPath, [diagnosticProgram], {
    env: { ...process.env, QROMA_CHROMIUM: process.execPath },
  });
  await expect(crashed).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringMatching(/Etapa «iniciar Chromium»[\s\S]*bad option:/),
  });
});

/** Comprueba que los arcos y anillos del MCP se dibujen y se puedan volver a editar desde la galería. */
test("el editor y el MCP comparten los arcos y anillos editables", async ({ page }) => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const catalog = await client.callTool({ name: "qroma_catalogo", arguments: {} });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    expect(toolData(catalog).styles).toMatchObject({
      graphic: expect.arrayContaining([
        expect.objectContaining({ id: "arc", designDefaults: expect.objectContaining({ arcSweep: 270 }) }),
        expect.objectContaining({ id: "ring", designDefaults: { arcThickness: 22 } }),
      ]),
    });
    const receta = {
      name: "Formas circulares",
      base: { type: "blank", width: 420, height: 240 },
      changes: [
        { op: "add", kind: "graphic", name: "Anillo del MCP", set: {
          style: "ring", x: 20, y: 20, width: 160, height: 120, color: "#0132d4", design: { arcThickness: 35 },
        }},
        { op: "add", kind: "graphic", name: "Arco del MCP", set: {
          style: "arc", x: 220, y: 20, width: 160, height: 160, color: "#f36b0d",
          design: { arcStart: 0, arcSweep: 90, arcThickness: 25, arcArrowheads: "both" },
        }},
      ],
    };
    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("El MCP no devolvió las formas editables.");
    output = dirname(qroma);
    const pixels = await readFile(png);

    await page.goto("/editor/");
    await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
    // Muestrea el hueco, el borde del anillo y los cuadrantes abierto y cerrado del arco.
    const colors = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return [[100, 80], [100, 27], [343, 57], [257, 57]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
    }, pixels.toString("base64"));
    expect(colors).toEqual([
      [255, 255, 255, 255], [1, 50, 212, 255], [243, 107, 13, 255], [255, 255, 255, 255],
    ]);

    await page.locator('input[accept=".qroma"]').setInputFiles(qroma);
    await expect(page.getByLabel("Nombre del documento")).toHaveValue(receta.name);
    const [exported] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Exportar PNG" }).click(),
    ]);
    expect(await readFile(await exported.path())).toEqual(pixels);

    const gallery = page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true });
    const dialog = page.getByRole("dialog", { name: "Insertar forma" });
    const inspector = page.getByRole("complementary", { name: "Propiedades" });
    const design = inspector.getByRole("combobox", { name: "Diseño", exact: true });
    const thickness = inspector.getByLabel("Grosor de la forma");
    await gallery.click();
    await dialog.getByRole("button", { name: "Anillo editable", exact: true }).click();
    await expect(design).toHaveValue("ring");
    await thickness.press("End");
    await expect(thickness).toHaveValue("80");
    await expect(inspector.getByLabel("Inicio del arco")).toHaveCount(0);

    await gallery.click();
    await dialog.getByRole("button", { name: "Arco editable", exact: true }).click();
    await expect(design).toHaveValue("arc");
    const sweep = inspector.getByLabel("Apertura del arco");
    const heads = inspector.getByLabel("Puntas de flecha");
    await inspector.getByLabel("Inicio del arco").press("Home");
    await sweep.press("End");
    await expect(heads).toBeDisabled();
    await sweep.press("ArrowLeft");
    await heads.selectOption("both");
    await thickness.press("Home");
    // El cambio entre arco y anillo conserva los ajustes de la forma para volver a usarlos.
    await design.selectOption("ring");
    await design.selectOption("arc");
    await expect(sweep).toHaveValue("359");
    await expect(heads).toHaveValue("both");
    await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
    const [shared] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
    ]);
    const doc = JSON.parse(strFromU8(unzipSync(await readFile(await shared.path()))["template.json"])) as TemplateDocument;
    expect(doc.layers.find(({ name }) => name === "Anillo editable")?.design).toEqual({ arcThickness: 80 });
    expect(doc.layers.find(({ name }) => name === "Arco editable")?.design).toEqual({
      arcStart: 0, arcSweep: 359, arcThickness: 2, arcArrowheads: "both",
    });
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba la composición de un titular completo y el formato de una palabra en ambos puntos de entrada. */
test("el editor y el MCP miden y reescriben estilos por palabra en una sola capa", async ({ page }) => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Titular con estilos",
      base: { type: "blank", width: 480, height: 240 },
      changes: [
        { op: "add", kind: "text", name: "Titular", set: {
          text: "Segunda vida.", x: 24, y: 35, width: 360, height: 178,
          font: "Bricolage Grotesque", fontSize: 48, ink: "#07114e", editable: ["text"],
        }},
        { op: "style-word", layer: "Titular", index: 1, set: { ink: "#f36b0d", bold: true, fontSize: 80 } },
        { op: "edit", layer: "Titular", set: { text: "Una segunda vida." } },
      ],
    };
    const [measured, composed] = await Promise.all([
      client.callTool({ name: "qroma_medir", arguments: { receta } }),
      client.callTool({ name: "qroma_componer", arguments: { receta } }),
    ]);
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    // Inspecciona los dos renglones dentro de una sola capa. La palabra final conserva su formato al insertar otra.
    expect(toolData(measured).layers).toMatchObject([
      { kind: "background" },
      { name: "Titular", text: {
        clipped: false, fontSize: 48, lines: [{ text: "Una segunda" }, { text: "vida." }],
        words: [{ text: "Una", fontSize: 48 }, { text: "segunda", fontSize: 48 },
          { index: 2, line: 1, text: "vida.", ink: "#f36b0d", bold: true, fontSize: 80 }],
      } },
    ]);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("El MCP no devolvió el titular editable.");
    output = dirname(qroma);
    const pngBytes = await readFile(png);
    const smaller = { ...receta, changes: [...receta.changes, { op: "edit", layer: "Titular", set: { height: 70 } }] };
    const reduced = await client.callTool({ name: "qroma_medir", arguments: { receta: smaller } });
    expect(reduced.isError, JSON.stringify(reduced.content)).not.toBe(true);
    expect(toolData(reduced).warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ layer: "Titular", code: "TEXT_SHRUNK", reductionPx: expect.any(Number) }),
    ]));

    await page.goto("/editor/");
    await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
    // Confirma que ambas tintas están en el PNG, además de leer sus valores en el informe.
    const inks = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, img.width, img.height).data;
      const colors = new Set<string>();
      for (let index = 0; index < pixels.length; index += 4) {
        colors.add([pixels[index], pixels[index + 1], pixels[index + 2]].join(","));
      }
      return ["7,17,78", "243,107,13"].every((color) => colors.has(color));
    }, pngBytes.toString("base64"));
    expect(inks).toBe(true);

    await page.locator('input[accept=".qroma"]').setInputFiles(qroma);
    await expect(page.getByLabel("Nombre del documento")).toHaveValue(receta.name);
    const [exported] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Exportar PNG" }).click(),
    ]);
    expect(await readFile(await exported.path())).toEqual(pngBytes);

    await page.getByText("Estilo por palabra", { exact: true }).click();
    await page.getByLabel("Palabra del texto").selectOption("2");
    await expect(page.getByLabel("Color de la palabra")).toHaveValue("#f36b0d");
    await page.getByLabel("Color de la palabra").fill("#0132d4");
    await page.getByLabel("Peso de la palabra").selectOption("regular");
    const size = page.getByLabel("Tamaño de la palabra");
    await size.fill("68");
    await size.press("Enter");

    const canvas = page.locator(".sheet-canvas canvas").first();
    const box = await canvas.boundingBox();
    if (!box) throw Error("No se encontró el lienzo del titular.");
    const scale = box.width / 480;
    // El doble clic abre un solo campo, y reescribirlo conserva el estilo de la palabra final.
    await canvas.dblclick({ position: { x: 60 * scale, y: 65 * scale } });
    const draft = page.getByRole("textbox", { name: "Editar Titular en el lienzo" });
    await expect(draft).toHaveValue("Una segunda vida.");
    await draft.fill("Otra gran vida.");
    await draft.press("Enter");
    await expect(page.getByLabel("Contenido", { exact: true })).toHaveValue("Otra gran vida.");
    await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
    const [shared] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
    ]);
    const doc = JSON.parse(strFromU8(unzipSync(await readFile(await shared.path()))["template.json"])) as TemplateDocument;
    expect(doc.layers.filter(({ kind }) => kind === "text")).toMatchObject([
      { text: "Otra gran vida.", wordStyles: {
        text: "Una segunda vida.", words: [{ index: 2, ink: "#0132d4", bold: false, fontSize: 68 }],
      } },
    ]);
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Verifica que dos palabras iguales con formatos distintos conserven su posición relativa al reescribir ambos extremos. */
test("el MCP conserva el estilo de palabras repetidas al reescribir y cambiar de renglón", async () => {
  const client = await connectQroma();
  try {
    const receta = {
      name: "Dos palabras iguales",
      base: { type: "blank", width: 480, height: 260 },
      changes: [
        { op: "add", kind: "text", name: "Titular", set: {
          text: "Antes vida. vida. para todos", x: 24, y: 20, width: 420, height: 220, fontSize: 32, ink: "#07114e",
        } },
        { op: "style-word", layer: "Titular", index: 1, set: { ink: "#0132d4" } },
        { op: "style-word", layer: "Titular", index: 2, set: { bold: true, fontSize: 60 } },
        { op: "edit", layer: "Titular", set: { text: "Ahora con vida.\nvida. contigo" } },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    // La palabra insertada conserva el color general. Cada aparición de «vida.» mantiene su propio formato.
    expect(toolData(measured).layers).toMatchObject([
      { kind: "background" },
      { name: "Titular", text: {
        clipped: false,
        lines: [{ text: "Ahora con vida." }, { text: "vida. contigo" }],
        words: [
          { index: 0, line: 0, text: "Ahora", ink: "#07114e" },
          { index: 1, line: 0, text: "con", ink: "#07114e" },
          { index: 2, line: 0, text: "vida.", ink: "#0132d4", fontSize: 32 },
          { index: 3, line: 1, text: "vida.", ink: "#07114e", bold: true, fontSize: 60 },
          { index: 4, line: 1, text: "contigo", ink: "#07114e" },
        ],
      } },
    ]);
  } finally {
    await client.close();
  }
});

/** Acepta un color en mayúsculas y, si sobra un campo, nombra el campo en vez de decir solo ZodError. */
test("el MCP explica una receta inválida y acepta un color en mayúsculas", async () => {
  const client = await connectQroma();
  try {
    const accepted = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          name: "Color en mayúsculas",
          base: { type: "blank", width: 480.0, height: 320.0 },
          changes: [
            { op: "add", kind: "text", name: "Titular", set: { text: "RAM", x: 24, y: 24, ink: "#F36B0D" } },
          ],
        },
      },
    });
    expect(accepted.isError, JSON.stringify(accepted.content)).not.toBe(true);

    const rejected = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          name: "Campo de más",
          base: { type: "blank", width: 480, height: 320 },
          changes: [
            { op: "add", kind: "text", name: "Titular", set: { text: "RAM", sombra: true } },
          ],
        },
      },
    });
    expect(rejected.isError).toBe(true);
    const text = JSON.stringify(rejected.content);
    expect(text).not.toContain("ZodError");
    expect(text).toContain("sombra");
  } finally {
    await client.close();
  }
});

/** Reproduce el distintivo del chat con fill dentro de design y comprueba los colores del .qroma. */
test("el MCP mide y compone distintivos con fill en design", async ({}, info) => {
  const receta = {
    name: "Distintivos",
    base: { type: "blank", width: 480, height: 320 },
    changes: [
      {
        op: "add", kind: "badge", name: "Oferta",
        set: { text: "OFERTA", x: 24, y: 24, ink: "#ffffff", design: { fill: "#F36B0D" } },
      },
      {
        op: "add", kind: "badge", name: "Vigencia",
        set: { text: "HOY", x: 24, y: 120, design: { fill: "#163869" } },
      },
      {
        op: "edit", layer: "Vigencia",
        set: { color: "#205060", design: { fill: "#113355", leading: 1.1 } },
      },
    ],
  };
  await mkdir(info.outputDir, { recursive: true });
  const client = await connectQroma();
  try {
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: { receta, directorio: info.outputDir },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed);
    if (typeof qroma !== "string") throw Error("El MCP no devolvió el archivo editable.");
    const files = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    // El relleno se guarda en color y el texto conserva su tinta. Un color explícito gana al alias.
    expect(doc.layers.filter(({ kind }) => kind === "badge")).toMatchObject([
      { name: "Oferta", color: "#f36b0d", ink: "#ffffff" },
      { name: "Vigencia", color: "#205060", design: { leading: 1.1 } },
    ]);
    expect(doc.layers.find(({ name }) => name === "Oferta")?.design ?? {}).not.toHaveProperty("fill");
    expect(doc.layers.find(({ name }) => name === "Vigencia")?.design).toEqual({ leading: 1.1 });
  } finally {
    await client.close();
  }
});

/** colorB es el color final del degradado. Un campo inventado que no es un color sigue rechazándose. */
test("colorB se guarda como el color final del degradado al editar el fondo nuevo", async () => {
  const recipe = normalizeRecipe({
    name: "Degradado",
    base: { type: "blank", width: 480, height: 640 },
    changes: [
      { op: "edit", layer: "Fondo", set: { color: "#101c42", colorB: "#5878f2" } },
      {
        op: "add", kind: "background", name: "Corte",
        set: { style: "gradientTrio", color: "#101c42", colorB: "#5878F2", colorC: "#f36b0d" },
      },
      {
        op: "add", kind: "badge", name: "Placa",
        set: { style: "badgeSquare", color: "#101c42", colorB: "#5878f2" },
      },
    ],
  }) as { changes: Array<{ set: Record<string, unknown> }> };
  const edited = recipe.changes[0].set;
  expect(edited.colorB).toBeUndefined();
  expect(edited.style).toBe("gradientLinear");
  expect(edited.design).toEqual({ endColor: "#5878f2" });
  const added = recipe.changes[1].set;
  expect(added.colorB).toBeUndefined();
  expect(added.colorC).toBeUndefined();
  expect(added.style).toBe("gradientTrio");
  expect(added.design).toEqual({ endColor: "#5878F2", middleColor: "#f36b0d" });
  expect(recipe.changes[2].set).toMatchObject({
    style: "badgeSquare", design: { gradientFill: true, endColor: "#5878f2" },
  });

  const client = await connectQroma();
  try {
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Degradado",
          base: { type: "blank", width: 480, height: 640 },
          changes: [
            { op: "edit", layer: "Fondo", set: { color: "#101c42", colorB: "#5878f2" } },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
  } finally {
    await client.close();
  }
});

/** Pasa la tipografía que suele pedir Gemini al formato editable y comprueba la composición en Chromium. */
test("el MCP adapta la tipografía de Gemini en altas y ediciones", async ({}, info) => {
  const receta = {
    name: "RAM con tipografía editable",
    base: { type: "blank", width: 480, height: 720 },
    changes: [
      { op: "add", kind: "text", name: "Titular", set: { text: "MÁS RAM", x: 24, y: 24 } },
      { op: "edit", layer: "Titular", set: { fontFamily: "Montserrat", fontSize: 40, fontWeight: "700", lineHeight: "120%" } },
      { op: "add", kind: "text", name: "Detalle", set: {
        text: "Instalación incluida", x: 24, y: 126, fontFamily: "Inter", fontSize: 32, fontWeight: 600,
        design: { leading: 40, tracking: 1 },
      } },
      { op: "add", kind: "text", name: "Vigencia", set: {
        text: "Hasta agotar existencias", x: 24, y: 228, font: "Arial", fontWeight: "regular", design: { leading: 3 },
      } },
      { op: "edit", layer: "Vigencia", set: { font: "Arial", fontFamily: "Georgia", bold: false, fontWeight: 700 } },
    ],
  };
  await mkdir(info.outputDir, { recursive: true });
  const client = await connectQroma();
  try {
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta, directorio: info.outputDir } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed);
    if (typeof qroma !== "string") throw Error("El MCP no devolvió el archivo editable.");
    const doc: TemplateDocument = JSON.parse(strFromU8(unzipSync(await readFile(qroma))["template.json"]));
    // 40 px sobre una letra de 32 px son 1.25. Un factor de 3 queda en el máximo del inspector.
    expect(doc.layers.filter(({ kind }) => kind === "text")).toMatchObject([
      { name: "Titular", font: "Montserrat", bold: true, design: { leading: 1.2 } },
      { name: "Detalle", font: "Inter Variable", bold: true, design: { leading: 1.25, tracking: 1 } },
      { name: "Vigencia", font: "Arial", bold: false, design: { leading: 2.5 } },
    ]);
  } finally {
    await client.close();
  }
});

/** La lectura puede cambiar ctime. Eso no significa que otro proceso haya reescrito el archivo. */
test("la fecha de acceso no invalida la lectura del .qroma", () => {
  const before = { size: 100, ino: 7, mtimeMs: 10 };
  expect(archiveChangedDuringRead(before, { ...before, ctimeMs: before.mtimeMs + 1 }, 100)).toBe(false);
  expect(archiveChangedDuringRead(before, { ...before, mtimeMs: 11 }, 100)).toBe(true);
  expect(archiveChangedDuringRead(before, { ...before, ino: 8 }, 100)).toBe(true);
  expect(archiveChangedDuringRead(before, before, 101)).toBe(true);
});

/** kind identifica una capa nueva. En un edit sobra y no debe rechazar el ajuste. */
test("un edit con kind se acepta sin cambiar el tipo de la capa", () => {
  const recipe = normalizeRecipe({
    name: "Ajuste",
    base: { type: "current" },
    changes: [
      { op: "edit", kind: "background", layer: "Fondo", set: { color: "#07114e" } },
    ],
  }) as { changes: Array<{ op?: string; kind?: string; layer?: string; set?: { color?: string } }> };
  const change = recipe.changes[0];
  expect(change.op).toBe("edit");
  expect(change.kind).toBeUndefined();
  expect(change.layer).toBe("Fondo");
  expect(change.set?.color).toBe("#07114e");
});

/** Un ajuste usa layer, y el interlineado de CSS se guarda como leading. */
test("un edit con name y lineHeight se traduce al formato de la capa", () => {
  const recipe = normalizeRecipe({
    name: "Ajuste",
    base: { type: "blank", width: 480, height: 640 },
    changes: [
      { op: "edit", name: "Titular", set: { text: "MÁS RAM", lineHeight: 1.05, textAlign: "center" } },
    ],
  }) as { changes: Array<{ layer?: string; name?: string; set: Record<string, unknown> }> };
  const change = recipe.changes[0];
  expect(change.layer).toBe("Titular");
  expect(change.name).toBeUndefined();
  expect(change.set.lineHeight).toBeUndefined();
  expect(change.set.textAlign).toBeUndefined();
  expect(change.set.align).toBe("center");
  expect(change.set.design).toEqual({ leading: 1.05 });
});

/** photoId no existe en la capa. La foto se guarda con el assetId del catálogo. */
test("photoId se guarda como assetId", async () => {
  const recipe = normalizeRecipe({
    name: "Foto",
    base: { type: "blank", width: 480, height: 640 },
    changes: [
      { op: "add", kind: "photo", name: "Laptop", set: { photoId: "studio-laptop", x: 24, y: 24, width: 200, height: 160 } },
      { op: "edit", layer: "Laptop", set: { imageId: "studio-monitor" } },
    ],
  }) as { changes: Array<{ kind?: string; set: Record<string, unknown> }> };
  expect(recipe.changes[0].set.photoId).toBeUndefined();
  expect(recipe.changes[0].set.assetId).toBe("studio-laptop");
  expect(recipe.changes[0].kind).toBe("photo");
  expect(recipe.changes[1].set.imageId).toBeUndefined();
  expect(recipe.changes[1].set.assetId).toBe("studio-monitor");

  const client = await connectQroma();
  try {
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Foto",
          base: { type: "blank", width: 480, height: 640 },
          changes: [
            { op: "add", kind: "photo", name: "Laptop", set: { photoId: "studio-laptop", x: 24, y: 24, width: 200, height: 160 } },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const layers = toolData(measured).layers as Array<{ name: string; kind: string }>;
    expect(layers.some((item) => item.kind === "photo" && item.name === "Laptop")).toBe(true);
  } finally {
    await client.close();
  }
});

/** Acepta el add incompleto que manda el modelo: sin kind, con un estilo por kind y sin nombre. */
test("el MCP traduce un add incompleto al tipo y nombre de la capa", async () => {
  const client = await connectQroma();
  try {
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "RAM traducido",
          base: { type: "blank", width: 480, height: 640 },
          changes: [
            { op: "add", set: { text: "MÁS RAM", x: 24, y: 24, width: 400, height: 80, fontSize: 40, ink: "#ffffff" } },
            { op: "add", kind: "heading", set: { text: "HOY", x: 24, y: 120, width: 400, height: 60, fontSize: 28 } },
            { op: "add", kind: "ramIcon", x: 24, y: 200, width: 96, height: 96, ink: "#f36b0d" },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const layers = toolData(measured).layers as Array<{ name: string; kind: string }>;
    expect(layers.map((item) => `${item.kind}:${item.name}`)).toEqual([
      "background:Fondo",
      "text:MÁS RAM",
      "text:HOY",
      "graphic:Memoria RAM",
    ]);
  } finally {
    await client.close();
  }
});

/** Varias fichas salen en una llamada y coinciden con la ficha suelta, sin miniatura. */
test("el MCP agrupa fichas de recurso en una llamada", async () => {
  const client = await connectQroma();
  try {
    const batch = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recursos: ["studio-monitor", "studio-laptop", "clockIcon"] },
    });
    expect(batch.isError, JSON.stringify(batch.content)).not.toBe(true);
    const packed = toolData(batch);
    expect(Object.keys(packed)).toEqual(["recursos"]);
    const cards = packed.recursos as Record<string, { id: string }>;
    expect(Object.keys(cards)).toEqual(["studio-monitor", "studio-laptop", "clockIcon"]);
    expect(cards).toMatchObject({
      "studio-monitor": { id: "studio-monitor", kind: "photo" },
      "studio-laptop": { id: "studio-laptop", kind: "photo", background: "transparent" },
      clockIcon: { id: "clockIcon", kind: "style", width: 88, height: 88, paint: "color" },
    });
    expect(JSON.stringify(packed)).not.toContain("preview");
    const missing = await client.callTool({
      name: "qroma_catalogo", arguments: { recursos: ["studio-monitor", "no-existe"] },
    });
    expect(missing.isError).toBe(true);
    expect(JSON.stringify(missing.content)).toContain("no está en el catálogo");
    for (const args of [
      { recursos: ["clockIcon", "clockIcon"] },
      { recursos: ["studio-monitor", "studio-laptop"], parte: "formas" },
    ]) {
      const invalid = await client.callTool({ name: "qroma_catalogo", arguments: args });
      expect(invalid.isError, JSON.stringify(invalid.content)).toBe(true);
    }
    // Con vistaPrevia: true, recursos devuelve una sola hoja de contacto PNG etiquetada con cada id.
    const sheet = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recursos: ["studio-garabato-cafecito", "studio-garabato-susto", "circle", "star"], vistaPrevia: true },
    });
    expect(sheet.isError, JSON.stringify(sheet.content)).not.toBe(true);
    const sheetData = toolData(sheet);
    expect(Object.keys(sheetData)).toEqual(["recursos"]);
    expect(JSON.stringify(sheetData)).not.toContain("preview");
    const sheetImage = (sheet.content as Array<{ type: string; mimeType?: string; data?: string }>)
      .find((entry) => entry.type === "image");
    expect(sheetImage?.mimeType).toBe("image/png");
    expect((sheetImage?.data?.length ?? 0) > 1000).toBe(true);
  } finally {
    await client.close();
  }
});

/** Comprueba la ficha de foto, la miniatura de medir y la carpeta de salida del MCP. */
test("el MCP describe el fondo, muestra la medición y exporta en la carpeta pedida", async ({ page }, info) => {
  test.setTimeout(180000);
  const client = await connectQroma();
  await mkdir(info.outputDir, { recursive: true });
  const output = await mkdtemp(join(info.outputDir, "salida-"));
  try {
    const catalog = await client.callTool({ name: "qroma_catalogo", arguments: {} });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const images = toolData(catalog).images;
    if (!Array.isArray(images)) throw Error("El catálogo no devolvió las fotos.");
    const photos = images.filter((image) => image && typeof image === "object" && "kind" in image && image.kind === "photo");
    expect(photos.length).toBeGreaterThan(0);
    for (const photo of photos) {
      expect(photo).toEqual(expect.objectContaining({
        background: expect.stringMatching(/^(dark|light|transparent|mixed)$/),
        note: expect.any(String),
        crop: expect.objectContaining({
          focusX: expect.any(Number),
          focusY: expect.any(Number),
          photoZoom: expect.any(Number),
        }),
      }));
    }
    expect(photos).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "studio-laptop", background: "transparent" }),
    ]));

    const photo = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-laptop", vistaPrevia: true },
    });
    expect(photo.isError, JSON.stringify(photo.content)).not.toBe(true);
    const card = toolData(photo);
    expect(card).toMatchObject({ id: "studio-laptop", kind: "photo", background: "transparent" });
    expect(card).not.toHaveProperty("layers");
    expect(card).not.toHaveProperty("preview");
    const thumb = photo.content.find((content) => content.type === "image");
    expect(thumb?.mimeType).toBe("image/png");

    const monitor = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-monitor", vistaPrevia: true },
    });
    expect(monitor.isError, JSON.stringify(monitor.content)).not.toBe(true);
    const monitorCard = toolData(monitor);
    expect(monitorCard).toMatchObject({
      id: "studio-monitor", kind: "photo",
    });
    expect(monitorCard).not.toHaveProperty("preview");
    expect(monitorCard).not.toHaveProperty("layers");
    expect(monitor.content.find((content) => content.type === "image")?.mimeType).toBe("image/png");

    const icon = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "clockIcon", vistaPrevia: true },
    });
    expect(icon.isError, JSON.stringify(icon.content)).not.toBe(true);
    expect(toolData(icon)).toMatchObject({
      id: "clockIcon", kind: "style", width: 88, height: 88, paint: "color",
    });
    expect(icon.content.find((content) => content.type === "image")?.mimeType).toBe("image/png");

    const pattern = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "techCircuit" },
    });
    expect(pattern.isError, JSON.stringify(pattern.content)).not.toBe(true);
    const patternCard = toolData(pattern);
    expect(patternCard).toMatchObject({ id: "techCircuit", kind: "style", paint: "ink" });
    expect(patternCard).not.toHaveProperty("preview");

    const diagonal = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "diagonalWide" },
    });
    expect(diagonal.isError, JSON.stringify(diagonal.content)).not.toBe(true);
    expect(toolData(diagonal)).toMatchObject({
      id: "diagonalWide", kind: "style",
    });

    const missing = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "no-existe" },
    });
    expect(missing.isError).toBe(true);
    const missingText = JSON.stringify(missing.content);
    expect(missingText).toContain("no está en el catálogo");
    expect(missingText).not.toContain("no es una foto");

    const rejected = await client.callTool({
      name: "qroma_catalogo",
      arguments: { id: "frecuencia-studio", recurso: "studio-laptop" },
    });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("no las dos");

    // Las fotos de la biblioteca traen el borde transparente. Esta placa es opaca y oscura a propósito.
    await page.goto("/editor/");
    const dataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 48;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#111111";
      ctx.fillRect(0, 0, 48, 48);
      ctx.fillStyle = "#f4efe6";
      ctx.fillRect(16, 16, 16, 16);
      return canvas.toDataURL("image/png");
    });
    const darkPlate = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
    const source = blank("Placa oscura", 320, 240);
    source.layers.push(layer("photo", "Placa oscura", {
      assetId: "placa-oscura", x: 40, y: 30, width: 160, height: 160,
    }));
    const ruta = join(info.outputDir, "placa-oscura.qroma");
    await writeFile(ruta, zipSync({
      "template.json": strToU8(JSON.stringify(source)),
      "assets.json": strToU8(JSON.stringify({ "placa-oscura": "image/png" })),
      "assets/placa-oscura": darkPlate,
    }));
    const receta = {
      name: "Fondo oscuro",
      base: { type: "qroma", path: ruta },
      changes: [
        { op: "retouch", layer: "Placa oscura", actions: [{ op: "clear-light", tolerance: 42 }] },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    expect(report).not.toHaveProperty("png");
    expect(report).not.toHaveProperty("qroma");
    expect(report).not.toHaveProperty("preview");
    expect(report.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "CLEAR_LIGHT_ON_DARK", layer: "Placa oscura" }),
    ]));
    expect(measured.content.find((content) => content.type === "image")?.mimeType).toBe("image/png");

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta, directorio: output } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("El MCP no devolvió las rutas de los archivos.");
    expect(qroma.startsWith(output)).toBe(true);
    expect(png.startsWith(output)).toBe(true);
    expect(dirname(qroma)).toBe(dirname(png));
    expect(await readdir(dirname(qroma))).toEqual(expect.arrayContaining(["arte.qroma", "arte.png"]));
  } finally {
    await client.close();
    await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba que la sombra de apoyo se guarda con la misma fuerza y oscurece el piso bajo el producto. */
test("el MCP apoya la foto con una sombra y acepta el porcentaje del deslizador", async ({ page }) => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Sombra de apoyo",
      base: { type: "blank", width: 640, height: 480 },
      changes: [
        { op: "add", kind: "photo", name: "Equipo", set: {
          assetId: "studio-laptop", x: 80, y: 40, width: 480, height: 360, contactShadow: 0.55,
        }},
      ],
    };
    const plain = {
      ...receta,
      changes: receta.changes.map((change) => change.op === "add"
        ? { ...change, set: { ...change.set, contactShadow: 0 } }
        : change),
    };
    const [grounded, floating, percent] = await Promise.all([
      client.callTool({ name: "qroma_componer", arguments: { receta } }),
      client.callTool({ name: "qroma_componer", arguments: { receta: plain } }),
      client.callTool({ name: "qroma_componer", arguments: { receta: {
        ...receta,
        changes: receta.changes.map((change) => change.op === "add"
          ? { ...change, set: { ...change.set, contactShadow: 55 } }
          : change),
      } } }),
    ]);
    expect(grounded.isError, JSON.stringify(grounded.content)).not.toBe(true);
    expect(floating.isError, JSON.stringify(floating.content)).not.toBe(true);
    expect(percent.isError, JSON.stringify(percent.content)).not.toBe(true);
    const groundedFiles = toolData(grounded);
    const floatingFiles = toolData(floating);
    const percentFiles = toolData(percent);
    if (typeof groundedFiles.qroma !== "string" || typeof groundedFiles.png !== "string") {
      throw Error("El MCP no devolvió la foto con sombra.");
    }
    if (typeof floatingFiles.png !== "string" || typeof percentFiles.qroma !== "string") {
      throw Error("El MCP no devolvió la comparación de la sombra.");
    }
    output = dirname(groundedFiles.qroma);
    const saved = JSON.parse(strFromU8(unzipSync(await readFile(groundedFiles.qroma))["template.json"])) as TemplateDocument;
    expect(saved.layers.find((layer) => layer.name === "Equipo")).toMatchObject({ contactShadow: 0.55 });
    const fromPercent = JSON.parse(strFromU8(unzipSync(await readFile(percentFiles.qroma))["template.json"])) as TemplateDocument;
    expect(fromPercent.layers.find((layer) => layer.name === "Equipo")).toMatchObject({ contactShadow: 0.55 });

    const [withShadow, withoutShadow] = await Promise.all([
      readFile(groundedFiles.png), readFile(floatingFiles.png),
    ]);
    const delta = await page.evaluate(async ([groundedPng, floatingPng]) => {
      async function pixels(data: string) {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(80, 40, 480, 360).data;
      }
      const after = await pixels(groundedPng);
      const before = await pixels(floatingPng);
      let darker = 0;
      let lighter = 0;
      for (let index = 0; index < before.length; index += 4) {
        const change = (after[index] + after[index + 1] + after[index + 2])
          - (before[index] + before[index + 1] + before[index + 2]);
        if (change <= -12) darker += 1;
        else if (change >= 12) lighter += 1;
      }
      return { darker, lighter };
    }, [withShadow.toString("base64"), withoutShadow.toString("base64")]);
    expect(delta.darker).toBeGreaterThan(200);
    expect(delta.lighter).toBeLessThan(delta.darker / 10);

    const rejected = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: { ...receta, changes: [
        ...receta.changes,
        { op: "add", kind: "text", name: "Precio", set: { text: "$1", contactShadow: 0.4 } },
      ] } },
    });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("sombra de apoyo");
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba que la sombra corta se guarda en una placa, acepta el porcentaje y no se aplica a un texto. */
test("el MCP levanta una placa con una sombra corta", async ({ page }) => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Sombra corta",
      base: { type: "blank", width: 480, height: 280 },
      changes: [
        { op: "add", kind: "badge", name: "Placa", set: {
          x: 40, y: 36, width: 220, height: 72, color: "#0132d4", text: "", shapeShadow: 0.8,
        }},
        { op: "add", kind: "graphic", name: "Círculo", set: {
          style: "circle", x: 300, y: 40, width: 100, height: 100, color: "#f36b0d", shapeShadow: 40,
        }},
      ],
    };
    const plain = {
      ...receta,
      changes: receta.changes.map((change) => (
        { ...change, set: { ...change.set, shapeShadow: 0 } }
      )),
    };
    const [lifted, flat] = await Promise.all([
      client.callTool({ name: "qroma_componer", arguments: { receta } }),
      client.callTool({ name: "qroma_componer", arguments: { receta: plain } }),
    ]);
    expect(lifted.isError, JSON.stringify(lifted.content)).not.toBe(true);
    expect(flat.isError, JSON.stringify(flat.content)).not.toBe(true);
    const liftedFiles = toolData(lifted);
    const flatFiles = toolData(flat);
    if (typeof liftedFiles.qroma !== "string" || typeof liftedFiles.png !== "string" || typeof flatFiles.png !== "string") {
      throw Error("El MCP no devolvió la placa con sombra.");
    }
    output = dirname(liftedFiles.qroma);
    const saved = JSON.parse(strFromU8(unzipSync(await readFile(liftedFiles.qroma))["template.json"])) as TemplateDocument;
    expect(saved.layers.find((layer) => layer.name === "Placa")).toMatchObject({ shapeShadow: 0.8 });
    expect(saved.layers.find((layer) => layer.name === "Círculo")).toMatchObject({ shapeShadow: 0.4 });

    const delta = await page.evaluate(async ([withShadow, withoutShadow]) => {
      async function pixels(data: string) {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        // Franja justo debajo de la placa de 220×72 que empieza en y 36.
        return context.getImageData(70, 108, 160, 16).data;
      }
      const after = await pixels(withShadow);
      const before = await pixels(withoutShadow);
      let darker = 0;
      for (let index = 0; index < before.length; index += 4) {
        const change = (after[index] + after[index + 1] + after[index + 2])
          - (before[index] + before[index + 1] + before[index + 2]);
        if (change <= -8) darker += 1;
      }
      return darker;
    }, [(await readFile(liftedFiles.png)).toString("base64"), (await readFile(flatFiles.png)).toString("base64")]);
    expect(delta).toBeGreaterThan(20);

    const moved = await client.callTool({ name: "qroma_componer", arguments: { receta: {
      name: "Patrón sin sombra",
      base: { type: "blank", width: 320, height: 200 },
      changes: [
        { op: "add", kind: "graphic", name: "Forma", set: {
          style: "circle", x: 20, y: 20, width: 80, height: 80, shapeShadow: 0.4,
        }},
        { op: "edit", layer: "Forma", set: { style: "techGrid" } },
      ],
    } } });
    expect(moved.isError, JSON.stringify(moved.content)).not.toBe(true);
    const movedFile = toolData(moved).qroma;
    if (typeof movedFile !== "string") throw Error("El MCP no devolvió el patrón.");
    const pattern = JSON.parse(strFromU8(unzipSync(await readFile(movedFile))["template.json"])) as TemplateDocument;
    const grid = pattern.layers.find((layer) => layer.name === "Forma");
    expect(grid?.style).toBe("techGrid");
    expect(grid).not.toHaveProperty("shapeShadow");

    const rejected = await client.callTool({ name: "qroma_componer", arguments: { receta: {
      name: "Texto con sombra de placa",
      base: { type: "blank", width: 320, height: 200 },
      changes: [
        { op: "add", kind: "text", name: "Titular", set: { text: "Hola", shapeShadow: 0.4 } },
      ],
    } } });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("sombra corta");
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba que la mezcla, el contorno grueso y la sombra de color se guardan y se ven en el PNG. */
test("el MCP mezcla una capa y pinta la sombra del color pedido", async ({ page }) => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const mixed = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: {
        name: "Mezcla",
        base: { type: "blank", width: 200, height: 160 },
        changes: [
          { op: "add", kind: "graphic", name: "Rojo", set: {
            style: "plain", x: 20, y: 20, width: 80, height: 80, color: "#ff0000",
          }},
          { op: "add", kind: "graphic", name: "Azul", set: {
            style: "plain", x: 60, y: 40, width: 80, height: 80, color: "#0000ff", blend: "multiply",
          }},
          { op: "add", kind: "text", name: "Aviso", set: {
            text: "Hola", x: 20, y: 110, width: 160, height: 40, fontSize: 28, ink: "#ffffff",
            design: { textShadowOpacity: 1, textShadowColor: "#ff0000", textOutlineWidth: 64 },
          }},
          { op: "add", kind: "badge", name: "Placa", set: {
            text: "", x: 140, y: 20, width: 40, height: 28, color: "#0132d4", shapeShadow: 0.8,
            design: { shapeShadowColor: "#00aa44" },
          }},
        ],
      } },
    });
    expect(mixed.isError, JSON.stringify(mixed.content)).not.toBe(true);
    const files = toolData(mixed);
    if (typeof files.qroma !== "string" || typeof files.png !== "string") throw Error("El MCP no devolvió la mezcla.");
    output = dirname(files.qroma);
    const saved = JSON.parse(strFromU8(unzipSync(await readFile(files.qroma))["template.json"])) as TemplateDocument;
    expect(saved.layers.find((layer) => layer.name === "Azul")).toMatchObject({ blend: "multiply" });
    expect(saved.layers.find((layer) => layer.name === "Aviso")?.design).toMatchObject({
      textShadowColor: "#ff0000", textOutlineWidth: 64,
    });
    expect(saved.layers.find((layer) => layer.name === "Placa")?.design).toMatchObject({ shapeShadowColor: "#00aa44" });

    const pixels = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      // El cruce del rojo y el azul multiplicados queda oscuro. El azul solo, sobre blanco, sigue azul.
      const overlap = context.getImageData(70, 50, 1, 1).data;
      const blueOnly = context.getImageData(120, 50, 1, 1).data;
      return {
        overlap: [overlap[0], overlap[1], overlap[2]],
        blueOnly: [blueOnly[0], blueOnly[1], blueOnly[2]],
      };
    }, (await readFile(files.png)).toString("base64"));
    expect(pixels.overlap[0]).toBeLessThan(40);
    expect(pixels.overlap[2]).toBeLessThan(40);
    expect(pixels.blueOnly[2]).toBeGreaterThan(200);
    expect(pixels.blueOnly[0]).toBeLessThan(40);

    const rejected = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: {
        name: "Fondo mezclado",
        base: { type: "blank", width: 200, height: 120 },
        changes: [{ op: "edit", layer: "Fondo", set: { blend: "multiply" } }],
      } },
    });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("mezcla");
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba que el acuerdo viaja en la receta y la medición nombra el color que se sale. */
test("el MCP avisa cuando un color se sale del acuerdo", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { receta: {
        name: "Acuerdo",
        base: { type: "blank", width: 640, height: 480 },
        palette: { colors: ["#f6f1e7", "#1f2933"], fonts: ["Fraunces"] },
        changes: [
          { op: "edit", layer: "Fondo", set: { color: "#f6f1e7" } },
          { op: "add", kind: "text", name: "Cita", set: {
            text: "Hola", x: 40, y: 40, width: 400, height: 80, font: "Fraunces", fontSize: 48, ink: "#ff00aa",
          }},
        ],
      } },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const warnings = (toolData(measured).warnings ?? []) as { code?: string; layer?: string; value?: string }[];
    expect(warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "PALETTE_COLOR", layer: "Cita", value: "#ff00aa" }),
    ]));
    // Una paleta de 8 colores (principales + neutros/pasteles) es válida y no emite avisos; 9 colores se rechazan.
    const eightMeasured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        receta: {
          name: "Acuerdo ocho",
          base: { type: "blank", width: 640, height: 480, color: "#fff4dc" },
          palette: {
            colors: ["#fff4dc", "#1d1b2f", "#ff6b4a", "#ffc933", "#2a9d8f", "#ffffff", "#e8d9b5", "#ffd9cf"],
            fonts: ["Fraunces"],
          },
          changes: [
            { op: "add", kind: "text", name: "Cita", set: {
              text: "Hola", x: 40, y: 40, width: 400, height: 80, font: "Fraunces", fontSize: 48, ink: "#1d1b2f",
            }},
          ],
        },
      },
    });
    expect(eightMeasured.isError, JSON.stringify(eightMeasured.content)).not.toBe(true);
    expect(toolData(eightMeasured).warnings).toEqual([]);
    const nineRejected = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        receta: {
          name: "Acuerdo nueve",
          base: { type: "blank", width: 640, height: 480, color: "#fff4dc" },
          palette: {
            colors: ["#fff4dc", "#1d1b2f", "#ff6b4a", "#ffc933", "#2a9d8f", "#ffffff", "#e8d9b5", "#ffd9cf", "#bfeae4"],
            fonts: ["Fraunces"],
          },
          changes: [],
        },
      },
    });
    expect(nineRejected.isError).toBe(true);
    const fixed = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          name: "Cita acordada",
          base: { type: "template", id: "cita-voz-baja" },
          changes: [],
        },
      },
    });
    expect(fixed.isError, JSON.stringify(fixed.content)).not.toBe(true);
    const qroma = toolData(fixed).qroma;
    if (typeof qroma !== "string") throw Error("El MCP no devolvió la cita.");
    output = dirname(qroma);
    const saved = JSON.parse(strFromU8(unzipSync(await readFile(qroma))["template.json"])) as TemplateDocument;
    expect(saved.palette).toMatchObject({ fonts: ["Fraunces", "Bricolage Grotesque"] });
  } finally {
    await client.close();
    if (output) await rm(output, { recursive: true, force: true });
  }
});

/** Comprueba que la medición nombre la capa cuando el texto no se distingue del fondo. */
test("el MCP avisa cuando el texto no se lee y respeta un título grande o un contorno", async () => {
  const client = await connectQroma();
  try {
    const receta = {
      name: "Contraste",
      base: { type: "blank", width: 720, height: 420 },
      changes: [
        { op: "add", kind: "text", name: "Mixto", set: {
          text: "Precio nuevo", x: 24, y: 24, width: 360, height: 72,
          fontSize: 40, bold: true, ink: "#07114e",
        }},
        { op: "style-word", layer: "Mixto", index: 1, set: { ink: "#ffffff" } },
        { op: "add", kind: "text", name: "Claro", set: {
          text: "No se lee", x: 24, y: 120, width: 240, height: 64,
          fontSize: 36, bold: true, ink: "#ffffff",
        }},
        { op: "add", kind: "text", name: "Oscuro", set: {
          text: "Sí se lee", x: 300, y: 120, width: 240, height: 64,
          fontSize: 36, bold: true, ink: "#07114e",
        }},
        { op: "add", kind: "text", name: "Título gris", set: {
          text: "Grande", x: 24, y: 210, width: 220, height: 70,
          fontSize: 48, bold: true, ink: "#888888",
        }},
        { op: "add", kind: "text", name: "Nota gris", set: {
          text: "Chica", x: 280, y: 230, width: 140, height: 28,
          fontSize: 14, ink: "#888888",
        }},
        { op: "add", kind: "badge", name: "Legible", set: {
          text: "Listo", x: 24, y: 320, width: 160, height: 48,
          fontSize: 22, bold: true, ink: "#ffffff", color: "#07114e",
        }},
        { op: "add", kind: "badge", name: "Pálido", set: {
          text: "Suave", x: 210, y: 320, width: 160, height: 48,
          fontSize: 22, bold: true, ink: "#f4efe6", color: "#f7f1e6",
        }},
        { op: "add", kind: "text", name: "Contorno", set: {
          text: "Borde", x: 430, y: 24, width: 250, height: 72,
          fontSize: 48, bold: true, ink: "#ffffff",
          design: { textOutlineWidth: 6, textOutlineColor: "#07114e" },
        }},
        { op: "add", kind: "text", name: "Contorno fino", set: {
          text: "Fino", x: 430, y: 140, width: 250, height: 72,
          fontSize: 48, bold: true, ink: "#ffffff",
          design: { textOutlineWidth: 1, textOutlineColor: "#07114e" },
        }},
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const warnings = (toolData(measured).warnings ?? []) as { code?: string; layer?: string }[];
    expect(warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ layer: "Mixto", code: "LOW_CONTRAST", word: 1, ratio: 1, minimum: 3 }),
      expect.objectContaining({ layer: "Claro", code: "LOW_CONTRAST", ratio: 1, minimum: 3 }),
      expect.objectContaining({ layer: "Nota gris", code: "LOW_CONTRAST", minimum: 4.5 }),
      expect.objectContaining({ layer: "Pálido", code: "LOW_CONTRAST" }),
      expect.objectContaining({ layer: "Contorno fino", code: "LOW_CONTRAST", minimum: 3 }),
    ]));
    const names = warnings.filter((warning) => warning.code === "LOW_CONTRAST").map((warning) => warning.layer);
    expect(names).not.toEqual(expect.arrayContaining(["Oscuro", "Título gris", "Legible", "Contorno"]));
  } finally {
    await client.close();
  }
});

type MeasuredWord = { index: number; text: string; x: number; y: number; width: number; height: number };
type MeasuredLayer = {
  name: string;
  bounds: { x: number; y: number; width: number; height: number };
  text?: { words: MeasuredWord[] };
};

/** Lee las capas del informe. El JSON del MCP no trae ese tipo por sí solo. */
function measuredLayers(report: ReturnType<typeof toolData>) {
  return report.layers as MeasuredLayer[];
}

/** Agrupa las tres secciones del catálogo y detecta solo los píxeles del logo que tapa un adorno. */
test("el MCP agrupa el catálogo y detecta un logo cubierto por un adorno", async () => {
  const client = await connectQroma();
  try {
    const sections = ["fotos", "formas", "fuentes"];
    const batch = await client.callTool({ name: "qroma_catalogo", arguments: { partes: sections } });
    expect(batch.isError, JSON.stringify(batch.content)).not.toBe(true);
    const bundled = toolData(batch);
    expect(Object.keys(bundled)).toEqual(["partes"]);
    // Recorre los archivos de la colección para detectar si falta una ficha o se clasifica mal su fondo.
    const collection = (await readdir(new URL("../public/assets/coleccion/", import.meta.url)))
      .filter((file) => file.endsWith(".webp"))
      .map((file) => expect.objectContaining({ id: `studio-${file.slice(0, -5)}`, kind: "photo", background: "transparent" }));
    expect(collection).toHaveLength(129);
    expect(bundled.partes).toMatchObject({
      fotos: { parte: "fotos", images: expect.arrayContaining([
        expect.objectContaining({ id: "studio-laptop", crop: expect.any(Object) }),
        ...collection,
      ]) },
      formas: { parte: "formas", styles: expect.objectContaining({ graphic: expect.any(Array) }) },
      fuentes: { parte: "fuentes", fonts: expect.arrayContaining(["Arial"]),
        italicFonts: ["Arial", "Inter Variable", "Barlow Condensed"] },
    });
    for (const args of [{ partes: ["fotos", "fotos"] }, { partes: sections, parte: "formas" }]) {
      const invalid = await client.callTool({ name: "qroma_catalogo", arguments: args });
      expect(invalid.isError).toBe(true);
    }
    const recipe = { name: "Logo y diagonal", base: { type: "blank", width: 480, height: 1200 }, changes: [
      { op: "add", kind: "logo", name: "Marca cubierta", set: { x: 29, y: 49, width: 125, height: 50, style: "wordmark", text: "QROMA", ink: "#07114e" } },
      { op: "add", kind: "logo", name: "Marca visible", set: { x: 268, y: 42, width: 125, height: 50, style: "wordmark", text: "QROMA", ink: "#07114e" } },
      // El bloque cubre el extremo izquierdo del primer logo sin tocar el segundo.
      { op: "add", kind: "graphic", name: "Adorno superior", set: { x: 20, y: 40, width: 42, height: 68, style: "plain", color: "#0b63e5" } },
    ] };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta: recipe } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const warnings = (toolData(measured).warnings as { code: string; coveredPercent: number }[])
      .filter(({ code }) => code === "LOGO_COVERED");
    expect(warnings).toEqual([expect.objectContaining({ layer: "Marca cubierta", cover: "Adorno superior" })]);
    expect(warnings[0].coveredPercent).toBeGreaterThan(0);
  } finally {
    await client.close();
  }
});

/** Comprueba las cajas de palabra, el aviso de tapa, el anclaje, la frase suelta y el catálogo por partes. */
test("el MCP ancla un adorno a una palabra, avisa si la tapa y mide una frase", async () => {
  const client = await connectQroma();
  try {
    const base = { type: "blank", width: 480, height: 320 };
    const title = { op: "add", kind: "text", name: "Titular", set: {
      text: "Hola mundo", x: 24, y: 40, width: 400, height: 80,
      fontSize: 40, font: "Arial", bold: true, ink: "#07114e",
    } };
    const covered = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Tapa", base, changes: [
        title,
        { op: "add", kind: "graphic", name: "Destello", set: {
          style: "sparkle", x: 24, y: 40, width: 80, height: 40, color: "#f36b0d",
        } },
      ],
    } } });
    expect(covered.isError, JSON.stringify(covered.content)).not.toBe(true);
    const coveredReport = toolData(covered);
    const coveredWords = measuredLayers(coveredReport).find((layer) => layer.name === "Titular")?.text?.words ?? [];
    expect(coveredWords[0]).toMatchObject({ index: 0, text: "Hola", x: expect.any(Number), width: expect.any(Number) });
    expect(coveredReport.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "TEXT_COVERED", layer: "Titular", word: 0, cover: "Destello" }),
    ]));

    const behind = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Detrás", base, changes: [
        { op: "add", kind: "graphic", name: "Placa", set: { x: 20, y: 30, width: 220, height: 100, color: "#f6f1ea" } },
        title,
      ],
    } } });
    expect(behind.isError, JSON.stringify(behind.content)).not.toBe(true);
    const behindWarnings = ((toolData(behind).warnings ?? []) as { code?: string }[])
      .filter((warning) => warning.code === "TEXT_COVERED");
    expect(behindWarnings).toEqual([]);

    const anchored = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Ancla", base, changes: [
        title,
        { op: "add", kind: "graphic", name: "Destello", set: {
          style: "sparkle", x: 0, y: 0, width: 20, height: 20, color: "#f36b0d",
        } },
        { op: "anchor", layer: "Destello", to: "Titular", word: 1, side: "right", gap: 8 },
      ],
    } } });
    expect(anchored.isError, JSON.stringify(anchored.content)).not.toBe(true);
    const report = toolData(anchored);
    const word = measuredLayers(report).find((layer) => layer.name === "Titular")?.text?.words
      .find((entry) => entry.index === 1);
    const spark = measuredLayers(report).find((layer) => layer.name === "Destello");
    if (!word || !spark) throw Error("Faltan la palabra o el destello en la medición.");
    expect(spark.bounds.x).toBeCloseTo(word.x + word.width + 8, 0);
    expect(spark.bounds.y).toBeCloseTo(word.y + (word.height - spark.bounds.height) / 2, 0);
    expect(((report.warnings ?? []) as { code?: string }[]).filter((warning) => warning.code === "TEXT_COVERED")).toEqual([]);

    const inset = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Dentro", base, changes: [
        { op: "add", kind: "badge", name: "Placa", set: { x: 40, y: 50, width: 200, height: 100, color: "#07114e", text: "" } },
        { op: "add", kind: "graphic", name: "Icono", set: { style: "wrenchIcon", x: 0, y: 0, width: 40, height: 40, color: "#f36b0d" } },
        { op: "anchor", layer: "Icono", to: "Placa", place: "inside", side: "left", gap: 16 },
      ],
    } } });
    expect(inset.isError, JSON.stringify(inset.content)).not.toBe(true);
    const icon = measuredLayers(toolData(inset)).find((layer) => layer.name === "Icono");
    if (!icon) throw Error("Falta el ícono dentro de la placa.");
    expect(icon.bounds.x).toBeCloseTo(56, 0);
    expect(icon.bounds.y).toBeCloseTo(80, 0);

    const centered = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Centro", base, changes: [
        { op: "add", kind: "badge", name: "Placa", set: { x: 40, y: 50, width: 200, height: 100, color: "#07114e", text: "" } },
        { op: "add", kind: "graphic", name: "Icono", set: { style: "wrenchIcon", x: 0, y: 0, width: 40, height: 40, color: "#f36b0d" } },
        { op: "anchor", layer: "Icono", to: "Placa", place: "inside", side: "center", gap: 0 },
      ],
    } } });
    expect(centered.isError, JSON.stringify(centered.content)).not.toBe(true);
    const centeredIcon = measuredLayers(toolData(centered)).find((layer) => layer.name === "Icono");
    expect(centeredIcon?.bounds.x).toBeCloseTo(120, 0);
    expect(centeredIcon?.bounds.y).toBeCloseTo(80, 0);

    const rejected = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Centro por fuera", base, changes: [
        { op: "add", kind: "badge", name: "Placa", set: { x: 40, y: 50, width: 200, height: 100, color: "#07114e", text: "" } },
        { op: "add", kind: "graphic", name: "Icono", set: { style: "circle", x: 0, y: 0, width: 40, height: 40, color: "#f36b0d" } },
        { op: "anchor", layer: "Icono", to: "Placa", side: "center", gap: 0 },
      ],
    } } });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("place inside");

    const phrase = await client.callTool({ name: "qroma_medir", arguments: { frase: {
      text: "Hola", font: "Arial", fontSize: 20, bold: true,
    } } });
    expect(phrase.isError, JSON.stringify(phrase.content)).not.toBe(true);
    const measuredPhrase = toolData(phrase);
    expect(measuredPhrase.lines).toEqual([expect.objectContaining({ text: "Hola" })]);
    expect(measuredPhrase.width).toBeGreaterThan(10);
    expect(measuredPhrase).not.toHaveProperty("layers");

    const forms = await client.callTool({ name: "qroma_catalogo", arguments: { parte: "formas" } });
    expect(forms.isError, JSON.stringify(forms.content)).not.toBe(true);
    const catalog = toolData(forms);
    expect(catalog.parte).toBe("formas");
    expect(catalog).not.toHaveProperty("schema");
    expect(catalog).not.toHaveProperty("images");
    const graphic = (catalog.styles as { graphic: { id: string; note?: string }[] }).graphic;
    expect(graphic).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "arrow", note: expect.stringMatching(/derecha/i) }),
      expect.objectContaining({ id: "seal", note: expect.stringMatching(/texto/i) }),
    ]));
    const mixed = await client.callTool({
      name: "qroma_catalogo", arguments: { parte: "formas", id: "frecuencia-studio" },
    });
    expect(mixed.isError).toBe(true);
  } finally {
    await client.close();
  }
});

/** Comprueba que copiar una plantilla remapee el vínculo y que exportar solo el grupo enmarque ambos remates. */
test("la copia de un conector conserva el vínculo interno y el grupo aislado conserva sus remates", () => {
  const doc = blank("Detalle", 400, 220);
  const target = layer("graphic", "Referencia fuera del grupo", { x: 20, y: 90, width: 20, height: 20 });
  const plate = layer("graphic", "Placa", { x: 80, y: 100, width: 80, height: 60 });
  const line = layer("graphic", "Conector", {
    x: 80, y: 99.5, width: 160, height: 1, style: "connector",
    connector: { start: { x: 0.5, y: 0.5, layerId: target.id }, startCap: "dot", endCap: "arrow", thickness: 8 },
  });
  doc.layers.push(target, plate, line);
  const { document, group } = createLayerGroup(doc, [plate.id, line.id], "Llamada");

  // La copia completa contiene su propia referencia. El grupo separado deja libre el extremo que apuntaba fuera.
  const copied = documentSchema.parse(copyTemplate(document));
  const copiedTarget = copied.layers.find(({ name }) => name === target.name)!;
  expect(copiedTarget.id).not.toBe(target.id);
  expect(copied.layers.find(({ style }) => style === "connector")?.connector?.start?.layerId).toBe(copiedTarget.id);
  const exported = documentSchema.parse(groupAsTemplate(captureLayerGroup(document, group)));
  const connector = exported.layers.find(({ style }) => style === "connector")!;
  expect(connector.connector?.start?.layerId).toBeUndefined();

  // Antes el punto quedaba en (0, 0) y la punta en el borde derecho del grupo exportado.
  const { start, end } = connectorPoints(connector, new Map());
  expect(start.x).toBeCloseTo(10);
  expect(start.y).toBeGreaterThan(10);
  expect(end.x - start.x).toBeCloseTo(210);
  expect(exported.width - end.x).toBeGreaterThan(10);
});

/** Comprueba que el MCP mida, exporte y reabra los extremos fijos y libres con sus coordenadas efectivas. */
test("el MCP guarda y mide conectores fijos a capas giradas", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let directory: string | undefined;
  try {
    const catalog = await client.callTool({ name: "qroma_catalogo", arguments: { recurso: "connector" } });
    expect(catalog.isError).not.toBe(true);
    expect(toolData(catalog)).toMatchObject({ id: "connector", paint: "color", note: expect.stringContaining("connect") });
    const receta = {
      name: "Detalle con conector",
      base: { type: "blank", width: 680, height: 330 },
      changes: [
        { op: "add", kind: "graphic", name: "Placa", set: { x: 110, y: 65, width: 80, height: 100 } },
        { op: "add", kind: "text", name: "Rótulo", set: { x: 245, y: 103, width: 75, height: 40, text: "Detalle", fontSize: 20, ink: "#102440" } },
        { op: "add", kind: "graphic", name: "Llamada", set: { style: "connector", connector: { thickness: 8, startCap: "dot" } } },
        { op: "connect", layer: "Llamada", end: "start", to: "Placa", x: 0.25, y: 0.4 },
        { op: "connect", layer: "Llamada", end: "end", x: 310, y: 260 },
        { op: "edit", layer: "Placa", set: { x: 130, y: 80, rotation: 90 } },
        { op: "group", name: "Detalle", layers: ["Placa", "Llamada"] },
        { op: "duplicate-group", group: "Detalle", x: 350, y: 80 },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const geometry = { start: { x: 90, y: 100 }, end: { x: 310, y: 260 }, thickness: 8 };
    // El rótulo queda dentro del rectángulo del conector diagonal pero fuera de su trazo.
    expect(toolData(measured)).toMatchObject({
      layers: expect.arrayContaining([expect.objectContaining({ name: "Llamada", connector: geometry })]), warnings: [],
    });

    const exportResult = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(exportResult.isError, JSON.stringify(exportResult.content)).not.toBe(true);
    const { qroma, png } = toolData(exportResult);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("Faltan los archivos de la composición.");
    directory = dirname(qroma);
    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: qroma, vistaPrevia: true } });
    expect(opened.isError).not.toBe(true);
    const saved = toolData(opened) as unknown as TemplateDocument;
    /** Busca por nombre el gráfico de prueba dentro del documento que devolvió el MCP. */
    const find = (name: string) => saved.layers.find((item) => item.name === name)!;
    expect(find("Llamada").connector).toMatchObject({ start: { layerId: find("Placa").id }, startCap: "dot" });
    expect(find("Llamada · 2").connector).toMatchObject({ start: { layerId: find("Placa · 2").id } });
    // Volver a abrir conserva el mismo dibujo, incluidos los remates de ambos conectores.
    expect(opened.content.find(({ type }) => type === "image")).toEqual(exportResult.content.find(({ type }) => type === "image"));
    expect((await readFile(png)).readUInt32BE(16)).toBe(680);

    const update = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      name: "Extremo liberado", base: { type: "qroma", path: qroma },
      changes: [{ op: "remove", layer: { id: find("Placa").id } }],
    } } });
    expect(update.isError, JSON.stringify(update.content)).not.toBe(true);
    expect(toolData(update).layers).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Llamada", connector: geometry }),
    ]));
  } finally {
    await client.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

/** Comprueba por MCP el halo radial, borde en distintivo, grosor de marcos, reflejo, codo y zona segura 1600x900. */
test("el MCP compone y mide halo radial, borde, marco con grosor, reflejo ajustable, codo y zona segura", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let directory: string | undefined;
  try {
    const spotlightCard = await client.callTool({ name: "qroma_catalogo", arguments: { recurso: "spotlight" } });
    expect(spotlightCard.isError).not.toBe(true);
    expect(toolData(spotlightCard)).toMatchObject({ id: "spotlight", paint: "color", note: expect.stringContaining("balance") });

    const receta = {
      name: "Showcase completo",
      base: { type: "blank", width: 1600, height: 900 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#0b1220" } },
        { op: "add", kind: "graphic", name: "Halo", set: { style: "spotlight", color: "#38d9c0", opacity: 0.35, x: 760, y: 120, width: 540, height: 420, design: { balance: 45 } } },
        { op: "add", kind: "badge", name: "Precio", set: { style: "badgeCut", color: "#162336", ink: "#f8fafc", text: "$2,890 USD", fontSize: 18, bold: true, align: "center", x: 100, y: 700, width: 200, height: 58, design: { badgeBorderWidth: 2, badgeBorderColor: "#38d9c0" } } },
        { op: "add", kind: "photo", name: "Equipo", set: { assetId: "studio-laptop", x: 800, y: 160, width: 480, height: 340, reflection: true, design: { reflectionOpacity: 0.3, reflectionHeight: 0.2 } } },
        { op: "add", kind: "graphic", name: "Marco", set: { style: "photoCorners", color: "#38d9c0", x: 786, y: 146, width: 508, height: 368, design: { stroke: 35 } } },
        { op: "add", kind: "graphic", name: "Ruta", set: { style: "connector", color: "#38d9c0", connector: { thickness: 3, startCap: "dot", endCap: "dot", route: "chamfer", bend: 0.25 } } },
        { op: "connect", layer: "Ruta", end: "start", to: "Equipo", x: 0.4, y: 0.5 },
        { op: "connect", layer: "Ruta", end: "end", to: "Precio", x: 1, y: 0.5 },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    expect(report).toMatchObject({
      safeArea: { x: 64, y: 48, width: 1472, height: 804 },
      layers: expect.arrayContaining([
        expect.objectContaining({
          name: "Ruta",
          connector: expect.objectContaining({ route: "chamfer", points: expect.any(Array) }),
        }),
      ]),
    });
    // Solo se admite el aviso informativo de cruce del conector con el marco de borde.
    const reportWarnings = (report as { warnings: Array<{ severity?: string; code?: string }> }).warnings;
    expect(reportWarnings.filter((w) => w.severity !== "info")).toEqual([]);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("Faltan los archivos generados.");
    directory = dirname(qroma);

    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: qroma } });
    expect(opened.isError).not.toBe(true);
    const saved = toolData(opened) as unknown as TemplateDocument;
    expect(saved.layers.find((l) => l.name === "Halo")?.style).toBe("spotlight");
    expect(saved.layers.find((l) => l.name === "Precio")?.design).toMatchObject({ badgeBorderWidth: 2, badgeBorderColor: "#38d9c0" });
    expect(saved.layers.find((l) => l.name === "Equipo")?.design).toMatchObject({ reflectionOpacity: 0.3, reflectionHeight: 0.2 });
    expect(saved.layers.find((l) => l.name === "Marco")?.design).toMatchObject({ stroke: 35 });
    expect(saved.layers.find((l) => l.name === "Ruta")?.connector).toMatchObject({ route: "chamfer", bend: 0.25 });
    expect((await readFile(png)).readUInt32BE(16)).toBe(1600);
  } finally {
    await client.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

/** Comprueba por MCP las nuevas plantillas, formas editoriales/eventos, tramas y zona segura flyer 1080×1520. */
test("el MCP expone y compone formas editoriales, iconos de evento, tramas y formato flyer con acuerdo visual", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let directory: string | undefined;
  try {
    const catalog = await client.callTool({ name: "qroma_catalogo", arguments: { partes: ["plantillas", "formas"] } });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const data = toolData(catalog) as {
      partes: {
        plantillas: { templates: Array<{ id: string }> };
        formas: { styles: { graphic: Array<{ id: string }> } };
      };
    };
    const templateIds = data.partes.plantillas.templates.map(({ id }) => id);
    expect(templateIds).toEqual(expect.arrayContaining(["invitacion-evento", "cartel-evento", "historia-evento"]));
    const graphicIds = data.partes.formas.styles.graphic.map(({ id }) => id);
    expect(graphicIds).toEqual(expect.arrayContaining(["quoteMarks", "calendarIcon", "polaroidFrame", "patPolka", "patNotebook", "patStripes"]));

    const receta = {
      name: "Flyer cultural",
      base: { type: "blank", width: 1080, height: 1520 },
      palette: {
        colors: ["#f6f1e7", "#1f2933", "#c45c26"],
        fonts: ["Fraunces", "Montserrat"],
      },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#f6f1e7" } },
        { op: "add", kind: "graphic", name: "Trama", set: { style: "patNotebook", x: 0, y: 0, width: 1080, height: 1520, ink: "#c45c26", opacity: 0.12 } },
        { op: "add", kind: "graphic", name: "Estrella", set: { style: "star4", x: 500, y: 120, width: 80, height: 80, color: "#c45c26" } },
        { op: "add", kind: "text", name: "Título", set: { text: "Ciclo de Cine", x: 100, y: 260, width: 880, height: 140, font: "Fraunces", fontSize: 96, bold: true, align: "center", ink: "#1f2933" } },
        { op: "add", kind: "graphic", name: "Calendario", set: { style: "calendarIcon", x: 240, y: 470, width: 48, height: 50, color: "#c45c26" } },
        { op: "add", kind: "text", name: "Fecha", set: { text: "VIERNES 20:00 H", x: 310, y: 475, width: 520, height: 48, font: "Montserrat", fontSize: 32, bold: true, ink: "#1f2933" } },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    expect(toolData(measured)).toMatchObject({
      safeArea: { x: 54, y: 68, width: 972, height: 1384 },
      warnings: [],
    });

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("Faltan archivos generados del flyer.");
    directory = dirname(qroma);
    expect((await readFile(png)).readUInt32BE(16)).toBe(1080);
  } finally {
    await client.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

/** Comprueba por MCP el velo y filtro en foto, alineación vertical real en la medición y rectángulo redondeado con borde. */
test("el MCP compone y mide velo y filtro en foto, texto alineado abajo y rectángulo redondeado con borde", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let directory: string | undefined;
  try {
    const receta = {
      name: "Cartel fase 3",
      base: { type: "blank", width: 800, height: 800 },
      changes: [
        { op: "add", kind: "photo", name: "Foto", set: {
          assetId: "studio-laptop", x: 0, y: 0, width: 800, height: 800, fit: "cover",
          design: { photoFilter: "warm", photoOverlayColor: "#0f172a", photoOverlayOpacity: 0.6 },
        } },
        { op: "add", kind: "graphic", name: "Tarjeta", set: {
          style: "plain", x: 80, y: 460, width: 640, height: 240, color: "#0f172a", opacity: 0.85,
          design: { frameCut: 18, badgeBorderWidth: 3, badgeBorderColor: "#f8fafc" },
        } },
        { op: "add", kind: "text", name: "Pie", set: {
          text: "SÁBADO 20:00 H", x: 110, y: 490, width: 580, height: 180, font: "Montserrat",
          fontSize: 40, bold: true, align: "center", ink: "#f8fafc",
          design: { verticalAlign: "bottom" },
        } },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as { warnings: Array<{ severity?: string }>; layers: Array<{ name: string; text?: { bounds: { y: number } } }> };
    // Solo permite avisos informativos (p. ej. espacio vacío de la tarjeta decorativa).
    expect(report.warnings.filter((w) => w.severity !== "info")).toEqual([]);
    const pie = report.layers.find(({ name }) => name === "Pie");
    // La caja de Pie empieza en y=490 con alto 180 (hasta 670); alineado abajo, su renglón queda en la mitad inferior (> 590).
    expect(pie?.text?.bounds.y).toBeGreaterThan(590);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("Faltan archivos generados de fase 3.");
    directory = dirname(qroma);
    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: qroma } });
    const saved = toolData(opened) as unknown as TemplateDocument;
    expect(saved.layers.find((l) => l.name === "Foto")?.design).toMatchObject({ photoFilter: "warm", photoOverlayColor: "#0f172a", photoOverlayOpacity: 0.6 });
    expect(saved.layers.find((l) => l.name === "Tarjeta")?.design).toMatchObject({ frameCut: 18, badgeBorderWidth: 3, badgeBorderColor: "#f8fafc" });
    expect(saved.layers.find((l) => l.name === "Pie")?.design).toMatchObject({ verticalAlign: "bottom" });
    expect((await readFile(png)).readUInt32BE(16)).toBe(800);
  } finally {
    await client.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

/** Comprueba por MCP el velo con respeto alfa, borde sticker, Anton/Bangers, resaltado por renglón, globos y reacciones. */
test("el MCP compone y mide velo alfa, borde sticker, Anton/Bangers, resaltado por renglón, globos y reacciones", async ({ page }) => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let directory: string | undefined;
  try {
    const receta = {
      name: "Meme mejoras motor",
      base: { type: "blank", width: 800, height: 800 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#0b1020" } },
        { op: "add", kind: "photo", name: "Batería", set: {
          assetId: "studio-bateria-hinchada", x: 40, y: 220, width: 320, height: 260, fit: "contain",
          design: {
            photoOverlayColor: "#ef4444", photoOverlayOpacity: 0.45,
            photoStickerWidth: 10, photoStickerColor: "#ffffff",
          },
        } },
        { op: "add", kind: "text", name: "Titular", set: {
          text: "MODO COJÍN ACTIVADO", x: 50, y: 50, width: 700, height: 96,
          font: "Anton", fontSize: 58, align: "center", ink: "#0b1020",
          design: { textHighlightColor: "#facc15", textHighlightOpacity: 1 },
        } },
        { op: "add", kind: "graphic", name: "Globo grito", set: {
          style: "shoutBubble", x: 390, y: 210, width: 360, height: 210, color: "#ffffff",
          design: { bubbleTailSide: "left", bubbleTailOffset: 45, badgeBorderWidth: 4, badgeBorderColor: "#0b1020" },
        } },
        { op: "add", kind: "text", name: "Exclamación", set: {
          text: "¡AGUANTA!", x: 501, y: 262, width: 179, height: 106,
          font: "Bangers", fontSize: 44, align: "center", ink: "#0b1020",
        } },
        { op: "add", kind: "graphic", name: "Fuego", set: {
          style: "fireIcon", x: 640, y: 540, width: 100, height: 120, color: "#f97316",
        } },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as { warnings: unknown[] };
    // El contraste de Titular (#0b1020 sobre fondo #0b1020) pasa sin avisos gracias al resaltado amarillo por renglón.
    expect(report.warnings).toEqual([]);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed);
    if (typeof qroma !== "string" || typeof png !== "string") throw Error("Faltan archivos generados del meme.");
    directory = dirname(qroma);

    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: qroma } });
    const saved = toolData(opened) as unknown as TemplateDocument;
    expect(saved.layers.find((l) => l.name === "Batería")?.design).toMatchObject({
      photoOverlayColor: "#ef4444", photoOverlayOpacity: 0.45,
      photoStickerWidth: 10, photoStickerColor: "#ffffff",
    });
    expect(saved.layers.find((l) => l.name === "Titular")).toMatchObject({
      font: "Anton",
      design: { textHighlightColor: "#facc15", textHighlightOpacity: 1 },
    });
    expect(saved.layers.find((l) => l.name === "Globo grito")?.design).toMatchObject({
      bubbleTailSide: "left", bubbleTailOffset: 45, badgeBorderWidth: 4, badgeBorderColor: "#0b1020",
    });
    expect(saved.layers.find((l) => l.name === "Fuego")?.style).toBe("fireIcon");

    // Comprueba que la esquina transparente de la caja de la foto conserva el fondo #0b1020 (sin cuadro rojo fantasma).
    const pngBase64 = (await readFile(png)).toString("base64");
    const cornerRgb = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const [r, g, b] = ctx.getImageData(46, 226, 1, 1).data;
      return [r, g, b];
    }, pngBase64);
    expect(cornerRgb).toEqual([11, 16, 32]);
  } finally {
    await client.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

/** Comprueba por MCP contentBox en globos, anclaje interior sin cola, espejo horizontal en foto y borde en stickers. */
test("el MCP reporta contentBox en globos, ancla al centro útil, espeja fotos y pinta borde en stickers de reacción", async ({ page }) => {
  test.setTimeout(120000);
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const baseRecipe = (flip: boolean) => ({
      name: flip ? "Meme espejado" : "Meme normal",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#fefce8" } },
        // Perrito mirando a la derecha; al espejar cambia la distribución de píxeles entre izquierda y derecha.
        { op: "add", kind: "photo", name: "Perrito", set: {
          assetId: "studio-perrito-mirada-lateral", x: 40, y: 120, width: 280, height: 280, fit: "contain",
          design: { flip },
        } },
        { op: "add", kind: "graphic", name: "Globo nube", set: {
          style: "thoughtBubble", x: 350, y: 60, width: 400, height: 220, color: "#ffffff",
          design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 5, badgeBorderColor: "#18181b" },
        } },
        { op: "add", kind: "text", name: "Pensamiento", set: {
          text: "HM...", x: 0, y: 0, width: 180, height: 60,
          font: "Bangers", fontSize: 40, align: "center", ink: "#18181b",
          design: { verticalAlign: "middle" },
        } },
        { op: "anchor", layer: "Pensamiento", to: "Globo nube", side: "center", place: "inside", gap: 0 },
        { op: "add", kind: "graphic", name: "Rayo", set: {
          style: "boltComic", x: 520, y: 340, width: 120, height: 160, color: "#facc15",
          design: { badgeBorderWidth: 8, badgeBorderColor: "#18181b" },
        } },
      ],
    });

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta: baseRecipe(true) } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: unknown[];
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number }; contentBox?: { x: number; y: number; width: number; height: number } }>;
    };
    expect(report.warnings).toEqual([]);
    const bubble = report.layers.find((entry) => entry.name === "Globo nube");
    const thought = report.layers.find((entry) => entry.name === "Pensamiento");
    expect(bubble?.contentBox).toBeTruthy();
    // El texto anclado al centro interior debe coincidir con el centro de contentBox (por encima del centro bruto 170).
    const contentCenterY = bubble!.contentBox!.y + bubble!.contentBox!.height / 2;
    const textCenterY = thought!.bounds.y + thought!.bounds.height / 2;
    expect(Math.abs(textCenterY - contentCenterY)).toBeLessThan(1.5);
    expect(contentCenterY).toBeLessThan(60 + 220 / 2 - 12);

    const normal = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta: baseRecipe(false) } }));
    const flipped = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta: baseRecipe(true) } }));
    if (typeof normal.png !== "string" || typeof flipped.png !== "string" || typeof flipped.qroma !== "string") {
      throw Error("Faltan archivos generados para verificar flip y borde.");
    }
    dirs.push(dirname(normal.png), dirname(flipped.png));

    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: flipped.qroma } })) as unknown as TemplateDocument;
    expect(opened.layers.find((l) => l.name === "Perrito")?.design?.flip).toBe(true);
    expect(opened.layers.find((l) => l.name === "Rayo")?.design).toMatchObject({
      badgeBorderWidth: 8, badgeBorderColor: "#18181b",
    });

    // Compara los píxeles de la caja de la foto entre normal y espejada: deben diferir claramente al reflejarse.
    const [normalB64, flippedB64] = await Promise.all([
      readFile(normal.png).then((buf) => buf.toString("base64")),
      readFile(flipped.png).then((buf) => buf.toString("base64")),
    ]);
    const diffRatio = await page.evaluate(async ([left, right]) => {
      async function pixels(b64: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(40, 120, 280, 280).data;
      }
      const a = await pixels(left);
      const b = await pixels(right);
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) changed += 1;
      }
      return changed / (280 * 280);
    }, [normalB64, flippedB64]);
    expect(diffRatio).toBeGreaterThan(0.15);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba por MCP speedLines radiales, cola direccional de shoutBubble y anchor interior con fit: true. */
test("el MCP expone speedLines, cola direccional en shoutBubble y anchor con fit interior", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    const card = await client.callTool({ name: "qroma_catalogo", arguments: { recurso: "speedLines" } });
    expect(card.isError, JSON.stringify(card.content)).not.toBe(true);
    expect(toolData(card)).toMatchObject({ id: "speedLines", paint: "color", note: expect.stringContaining("density") });

    const receta = {
      name: "Impacto radial",
      base: { type: "blank", width: 800, height: 800 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#0f172a" } },
        { op: "add", kind: "graphic", name: "Rayos", set: {
          style: "speedLines", x: 0, y: 0, width: 800, height: 800, color: "#facc15", opacity: 0.35, blend: "screen",
          design: { density: 32, balance: 48, angle: 10 },
        } },
        { op: "add", kind: "graphic", name: "Grito", set: {
          style: "shoutBubble", x: 80, y: 240, width: 420, height: 240, color: "#facc15",
          design: { bubbleTailSide: "right", bubbleTailOffset: 45, badgeBorderWidth: 6, badgeBorderColor: "#0f172a" },
        } },
        // La capa de texto parte con tamaño arbitrario chico; anchor con fit: true la ajusta a contentBox - 2*gap.
        { op: "add", kind: "text", name: "Frase", set: {
          text: "¡BOOM!", x: 0, y: 0, width: 40, height: 20,
          font: "Bangers", fontSize: 52, align: "center", ink: "#0f172a",
          design: { verticalAlign: "middle" },
        } },
        { op: "anchor", layer: "Frase", to: "Grito", side: "center", place: "inside", gap: 6, fit: true },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: unknown[];
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number }; contentBox?: { x: number; y: number; width: number; height: number } }>;
    };
    expect(report.warnings).toEqual([]);
    const shout = report.layers.find((entry) => entry.name === "Grito")!;
    const phrase = report.layers.find((entry) => entry.name === "Frase")!;
    expect(shout.contentBox).toBeTruthy();
    // Al tener cola a la derecha, el centro útil queda desplazado a la izquierda del centro bruto (80 + 210 = 290).
    expect(shout.contentBox!.x + shout.contentBox!.width / 2).toBeLessThan(280);
    // anchor con fit: true y gap: 6 ajusta exactamente width y height al contentBox menos 12 px por eje.
    expect(Math.abs(phrase.bounds.width - (shout.contentBox!.width - 12))).toBeLessThan(0.5);
    expect(Math.abs(phrase.bounds.height - (shout.contentBox!.height - 12))).toBeLessThan(0.5);

    // fit: true fuera de place inside + side center debe rechazarse en la validación de la receta.
    const invalidFit = await client.callTool({ name: "qroma_medir", arguments: { receta: {
      ...receta,
      changes: [...receta.changes.slice(0, -1), { op: "anchor", layer: "Frase", to: "Grito", side: "right", place: "outside", gap: 6, fit: true }],
    } } });
    expect(invalidFit.isError).toBe(true);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } }));
    if (typeof composed.qroma !== "string") throw Error("Faltó el archivo .qroma de Impacto radial.");
    dir = dirname(composed.qroma);
    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    expect(opened.layers.find((l) => l.name === "Rayos")).toMatchObject({
      style: "speedLines",
      design: { density: 32, balance: 48, angle: 10 },
    });
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba por MCP sombra dura, resaltado por palabra con lectura real de contraste, patHalftone y las 3 plantillas de meme. */
test("el MCP soporta sombra dura, resaltado por palabra, patHalftone y las 3 plantillas nuevas de meme", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    const halftoneCard = await client.callTool({ name: "qroma_catalogo", arguments: { recurso: "patHalftone" } });
    expect(halftoneCard.isError, JSON.stringify(halftoneCard.content)).not.toBe(true);
    expect(toolData(halftoneCard)).toMatchObject({ id: "patHalftone", paint: "ink", note: expect.stringContaining("angle") });

    // Las 3 plantillas estructurales de meme deben medirse con cero avisos.
    for (const id of ["meme-cara-a-cara", "meme-antes-despues", "meme-expectativa-realidad"]) {
      const measuredTemplate = await client.callTool({
        name: "qroma_medir",
        arguments: { receta: { name: id, base: { type: "template", id }, changes: [] } },
      });
      expect(measuredTemplate.isError, JSON.stringify(measuredTemplate.content)).not.toBe(true);
      // Las plantillas estructurales de meme no deben emitir avisos accionables (solo informativos opcionales).
      const templateWarnings = (toolData(measuredTemplate) as { warnings: Array<{ severity?: string }> }).warnings;
      expect(templateWarnings.filter((w) => w.severity !== "info")).toEqual([]);
    }

    // Sobre fondo oscuro #0f172a, la palabra oscura #0f172a pasa contraste sin avisos gracias a su pastilla amarilla.
    const receta = {
      name: "Cómic duro y palabra",
      base: { type: "blank", width: 800, height: 800 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#0f172a" } },
        { op: "add", kind: "graphic", name: "Semitono", set: {
          style: "patHalftone", x: 0, y: 0, width: 800, height: 800, ink: "#f43f5e", opacity: 0.25,
          design: { density: 24, stroke: 110, angle: 90 },
        } },
        { op: "add", kind: "graphic", name: "Placa dura", set: {
          style: "plain", x: 100, y: 300, width: 600, height: 200, color: "#f8fafc", shapeShadow: 0.9,
          design: { frameCut: 10, badgeBorderWidth: 6, badgeBorderColor: "#0f172a", shapeShadowColor: "#facc15", shadowStyle: "hard" },
        } },
        { op: "add", kind: "text", name: "Titular", set: {
          text: "MODO TURBO", x: 60, y: 80, width: 680, height: 110,
          font: "Anton", fontSize: 64, align: "center", ink: "#f8fafc",
          design: { textShadowOpacity: 0.9, textShadowColor: "#f43f5e", shadowStyle: "hard" },
        } },
        { op: "style-word", layer: "Titular", index: 0, set: { shadowColor: "#facc15" } },
        { op: "style-word", layer: "Titular", index: 1, set: { ink: "#0f172a", highlight: "#facc15", shadowColor: "none" } },
        { op: "add", kind: "text", name: "Arco sello", set: {
          text: "EDICIÓN ESPECIAL", x: 100, y: 530, width: 600, height: 190,
          font: "Anton", fontSize: 54, align: "center", ink: "#facc15",
          design: { textCurve: -55, textShadowOpacity: 0.9, textShadowColor: "#0f172a", shadowStyle: "hard", verticalAlign: "middle" },
        } },
      ],
    };
    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: unknown[];
      layers: Array<{ name: string; text?: { curve?: number; words: Array<{ highlight?: string; shadowColor?: string }> } }>;
    };
    expect(report.warnings).toEqual([]);
    const titularWords = report.layers.find((entry) => entry.name === "Titular")?.text?.words;
    expect(titularWords?.[0]?.shadowColor).toBe("#facc15");
    expect(titularWords?.[1]?.highlight).toBe("#facc15");
    expect(titularWords?.[1]?.shadowColor).toBe("none");
    expect(report.layers.find((entry) => entry.name === "Arco sello")?.text?.curve).toBe(-55);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } }));
    if (typeof composed.qroma !== "string") throw Error("Faltó el archivo .qroma.");
    dir = dirname(composed.qroma);
    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    expect(opened.layers.find((l) => l.name === "Placa dura")?.design?.shadowStyle).toBe("hard");
    expect(opened.layers.find((l) => l.name === "Arco sello")?.design?.textCurve).toBe(-55);
    expect(opened.layers.find((l) => l.name === "Titular")?.wordStyles?.words).toMatchObject([
      { index: 0, shadowColor: "#facc15" },
      { index: 1, highlight: "#facc15", shadowColor: "none" },
    ]);
    expect(opened.layers.find((l) => l.name === "Semitono")?.style).toBe("patHalftone");
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba borde cómic en formas vectoriales rellenas (circle, star) y recommendedBubble en TEXT_SHRUNK por MCP. */
test("el MCP acepta borde cómic en formas rellenas y sugiere recommendedBubble al encogerse texto en un globo", async () => {
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    const receta = {
      name: "Borde y globo sugerido",
      base: { type: "blank", width: 800, height: 800 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#fffbeb" } },
        { op: "add", kind: "graphic", name: "Medallon", set: {
          style: "circle", x: 60, y: 60, width: 160, height: 160, color: "#fbbf24",
          design: { badgeBorderWidth: 6, badgeBorderColor: "#18181b" },
        } },
        { op: "add", kind: "graphic", name: "Estrella", set: {
          style: "star", x: 260, y: 60, width: 160, height: 160, color: "#f43f5e",
          design: { badgeBorderWidth: 5, badgeBorderColor: "#18181b" },
        } },
        { op: "add", kind: "graphic", name: "Globo chico", set: {
          style: "thoughtBubble", x: 180, y: 340, width: 220, height: 120, color: "#ffffff",
          design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 5, badgeBorderColor: "#18181b" },
        } },
        { op: "add", kind: "text", name: "Texto globo", set: {
          text: "¿Por qué desapareció TODO el menú lateral?",
          x: 210, y: 360, width: 140, height: 42, font: "Barlow Condensed", fontSize: 34, bold: true,
          align: "center", ink: "#18181b", design: { verticalAlign: "middle" },
        } },
        { op: "anchor", layer: "Texto globo", to: "Globo chico", side: "center", place: "inside", gap: 6, fit: true },
      ],
    };
    const first = toolData(await client.callTool({ name: "qroma_medir", arguments: { receta } })) as {
      warnings: Array<{
        code: string;
        layer?: string;
        recommendedBubble?: { layer: string; index: number; width: number; height: number };
      }>;
    };
    const shrunk = first.warnings.find((warning) => warning.code === "TEXT_SHRUNK" && warning.layer === "Texto globo");
    expect(shrunk?.recommendedBubble?.layer).toBe("Globo chico");
    expect(shrunk!.recommendedBubble!.width).toBeGreaterThan(220);
    expect(shrunk!.recommendedBubble!.height).toBeGreaterThan(120);

    // Aplicar el tamaño sugerido de recommendedBubble y re-anclar el texto elimina el encogimiento.
    const fixedRecipe = {
      ...receta,
      changes: [
        ...receta.changes.slice(0, -1),
        {
          op: "edit",
          layer: "Globo chico",
          set: { width: shrunk!.recommendedBubble!.width, height: shrunk!.recommendedBubble!.height },
        },
        { op: "anchor", layer: "Texto globo", to: "Globo chico", side: "center", place: "inside", gap: 6, fit: true },
      ],
    };
    const second = toolData(await client.callTool({ name: "qroma_medir", arguments: { receta: fixedRecipe } })) as {
      warnings: Array<{ code: string; layer?: string }>;
    };
    expect(second.warnings.some((warning) => warning.code === "TEXT_SHRUNK")).toBe(false);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta: fixedRecipe } }));
    if (typeof composed.qroma !== "string") throw Error("Faltó el archivo .qroma.");
    dir = dirname(composed.qroma);
    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    expect(opened.layers.find((l) => l.name === "Medallon")?.design).toMatchObject({ badgeBorderWidth: 6, badgeBorderColor: "#18181b" });
    expect(opened.layers.find((l) => l.name === "Estrella")?.design).toMatchObject({ badgeBorderWidth: 5, badgeBorderColor: "#18181b" });
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba recorte real clipTo por MCP (sin pisar el borde ni tapar texto fuera) y contentBox en rectángulos con borde. */
test("el MCP recorta capas dentro de una viñeta con clipTo, respeta su borde y reporta contentBox en rectángulos", async ({ page }) => {
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    const receta = {
      name: "Viñeta con recorte real",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#fffbeb" } },
        { op: "add", kind: "graphic", name: "Viñeta", set: {
          style: "plain", x: 80, y: 80, width: 320, height: 320, color: "#fef3c7",
          design: { frameCut: 10, badgeBorderWidth: 8, badgeBorderColor: "#18181b" },
        } },
        // Texto colocado fuera de la viñeta; una capa roja encima pero recortada a Viñeta no debe taparlo ni disparar TEXT_COVERED.
        { op: "add", kind: "text", name: "Nota exterior", set: {
          text: "FUERA DE LA VIÑETA", x: 440, y: 180, width: 300, height: 60,
          font: "Barlow Condensed", fontSize: 34, bold: true, align: "left", ink: "#18181b",
        } },
        // Líneas de velocidad con mezcla multiply ancladas al interior del rectángulo con borde y recortadas a sus esquinas redondeadas.
        { op: "add", kind: "graphic", name: "Rayos", set: {
          style: "speedLines", x: 0, y: 0, width: 100, height: 100, color: "#2563eb", opacity: 0.35, blend: "multiply", clipTo: "Viñeta",
        } },
        { op: "anchor", layer: "Rayos", to: "Viñeta", side: "center", place: "inside", gap: 0, fit: true },
        // Bloque rojo gigante que sin clipTo taparía el borde derecho de la viñeta y toda la "Nota exterior".
        { op: "add", kind: "graphic", name: "Desborde rojo", set: {
          style: "plain", x: 240, y: 120, width: 520, height: 220, color: "#f43f5e", clipTo: "Viñeta",
        } },
        // Capa temporal a la que se asigna y luego se quita clipTo con null para validar limpieza en el .qroma.
        { op: "add", kind: "graphic", name: "Suelta", set: {
          style: "circle", x: 640, y: 460, width: 80, height: 80, color: "#2563eb", clipTo: "Viñeta",
        } },
        { op: "edit", layer: "Suelta", set: { clipTo: null } },
      ],
    };

    const measured = toolData(await client.callTool({ name: "qroma_medir", arguments: { receta } })) as {
      warnings: Array<{ code: string; layer?: string }>;
      layers: Array<{
        name: string;
        bounds: { x: number; y: number; width: number; height: number };
        contentBox?: { x: number; y: number; width: number; height: number };
        clipTo?: string;
      }>;
    };
    const panel = measured.layers.find((entry) => entry.name === "Viñeta")!;
    const clipped = measured.layers.find((entry) => entry.name === "Desborde rojo")!;
    const rays = measured.layers.find((entry) => entry.name === "Rayos")!;
    // El rectángulo con borde de 8 px reporta contentBox de 320 - 16 = 304 px por lado.
    expect(panel.contentBox).toEqual({ x: 88, y: 88, width: 304, height: 304 });
    // anchor interior con fit: true y gap: 0 ajusta Rayos exactamente al contentBox del rectángulo.
    expect(rays.bounds).toEqual({ x: 88, y: 88, width: 304, height: 304 });
    // Desborde rojo reporta clipTo: "Viñeta" y sus bounds efectivos quedan recortados al borde derecho (x = 400).
    expect(clipped.clipTo).toBe("Viñeta");
    expect(clipped.bounds.x + clipped.bounds.width).toBe(400);
    // No debe haber falso aviso TEXT_COVERED sobre "Nota exterior".
    expect(measured.warnings.some((warning) => warning.code === "TEXT_COVERED")).toBe(false);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } }));
    if (typeof composed.qroma !== "string" || typeof composed.png !== "string") throw Error("Faltaron salidas.");
    dir = dirname(composed.qroma);

    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    const savedPanel = opened.layers.find((entry) => entry.name === "Viñeta")!;
    const savedClipped = opened.layers.find((entry) => entry.name === "Desborde rojo")!;
    const savedReleased = opened.layers.find((entry) => entry.name === "Suelta")!;
    expect(savedClipped.clipTo).toBe(savedPanel.id);
    // Quitar el recorte con clipTo: null omite el campo en lugar de dejar "clipTo": null colgado en el .qroma.
    expect(savedReleased.clipTo).toBeUndefined();
    expect("clipTo" in savedReleased).toBe(false);

    // Verifica píxeles reales en el PNG: dentro es rojo, en el borde es negro (#18181b) y afuera es crema (#fffbeb).
    const pngBase64 = (await readFile(composed.png)).toString("base64");
    const samples = await page.evaluate(async (b64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const rgb = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
      return {
        inside: rgb(320, 220),
        border: rgb(396, 220),
        outside: rgb(420, 220),
      };
    }, pngBase64);
    // Dentro del marco: predomina rojo (#f43f5e -> R > 200, G < 100).
    expect(samples.inside[0]).toBeGreaterThan(200);
    expect(samples.inside[1]).toBeLessThan(110);
    // Sobre el borde cómic de 8 px (x: 392..400): sigue siendo negro (#18181b -> R,G,B < 45), jamás pisado por el rojo.
    expect(samples.border[0]).toBeLessThan(45);
    expect(samples.border[1]).toBeLessThan(45);
    expect(samples.border[2]).toBeLessThan(45);
    // Afuera de la viñeta (x = 420, donde Desborde rojo llegaba hasta x = 760): crema de fondo (#fffbeb).
    expect(samples.outside[0]).toBeGreaterThan(245);
    expect(samples.outside[1]).toBeGreaterThan(240);
    expect(samples.outside[2]).toBeGreaterThan(220);
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

test("MCP reporta contentBox en formas contenedor, ancla por dentro y refleja formas y clipTo con flip/flipY", async ({ page }) => {
  const client = await connectQroma();
  let dir = "";
  try {
    const recipe = {
      name: "Formas espejadas y sellos",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#ffffff" } },
        // Sello con borde cómic y texto anclado automáticamente a su contentBox interior.
        {
          op: "add", kind: "graphic", name: "Sello oferta",
          set: {
            style: "seal", x: 40, y: 40, width: 200, height: 200, color: "#facc15",
            design: { badgeBorderWidth: 6, badgeBorderColor: "#0f172a" },
          },
        },
        {
          op: "add", kind: "text", name: "Texto sello",
          set: {
            text: "+5 MIN", font: "Anton", fontSize: 32, ink: "#0f172a", align: "center",
            design: { verticalAlign: "middle" },
          },
        },
        { op: "anchor", layer: "Texto sello", to: "Sello oferta", side: "center", place: "inside", gap: 4, fit: true },
        // Etiqueta de precio volteada horizontalmente: su contentBox debe desplazarse al lado izquierdo.
        {
          op: "add", kind: "graphic", name: "Etiqueta volteada",
          set: { style: "priceTag", x: 280, y: 40, width: 220, height: 100, color: "#10b981", design: { flip: true } },
        },
        // Flecha curva normal vs flecha curva volteada en ambos ejes (flip + flipY).
        {
          op: "add", kind: "graphic", name: "Flecha normal",
          set: { style: "curvedArrow", x: 40, y: 300, width: 240, height: 140, color: "#0f172a" },
        },
        {
          op: "add", kind: "graphic", name: "Flecha espejada",
          set: {
            style: "curvedArrow", x: 40, y: 450, width: 240, height: 140, color: "#0f172a",
            design: { flip: true, flipY: true },
          },
        },
        // Triángulo invertido con flipY usado como marco clipTo para una capa roja sólida.
        {
          op: "add", kind: "graphic", name: "Triángulo invertido",
          set: { style: "triangle", x: 540, y: 260, width: 200, height: 200, color: "#e2e8f0", design: { flipY: true } },
        },
        {
          op: "add", kind: "graphic", name: "Relleno rojo",
          set: { style: "plain", x: 520, y: 240, width: 240, height: 240, color: "#e11d48", clipTo: "Triángulo invertido" },
        },
        // Foto recortada normal vs foto con espejo vertical (flipY: true) para verificar inversión píxel a píxel.
        {
          op: "add", kind: "photo", name: "Garabato normal",
          set: { assetId: "studio-garabato-sueno", x: 300, y: 260, width: 100, height: 140, fit: "contain" },
        },
        {
          op: "add", kind: "photo", name: "Garabato invertido",
          set: {
            assetId: "studio-garabato-sueno", x: 410, y: 260, width: 100, height: 140, fit: "contain",
            design: { flipY: true },
          },
        },
      ],
    };

    const measured = toolData(await client.callTool({ name: "qroma_medir", arguments: { receta: recipe } })) as {
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number }; contentBox?: { x: number; y: number; width: number; height: number } }>;
    };
    const sealLayer = measured.layers.find((entry) => entry.name === "Sello oferta")!;
    const sealText = measured.layers.find((entry) => entry.name === "Texto sello")!;
    const tagLayer = measured.layers.find((entry) => entry.name === "Etiqueta volteada")!;
    expect(sealLayer.contentBox).toBeDefined();
    // Texto sello quedó ajustado dentro de Sello oferta.contentBox con margen de 4 px por lado.
    expect(sealText.bounds.x).toBeCloseTo(sealLayer.contentBox!.x + 4, 0);
    expect(sealText.bounds.y).toBeCloseTo(sealLayer.contentBox!.y + 4, 0);
    expect(sealText.bounds.width).toBeCloseTo(sealLayer.contentBox!.width - 8, 0);
    expect(sealText.bounds.height).toBeCloseTo(sealLayer.contentBox!.height - 8, 0);
    // Etiqueta volteada tiene su contentBox cerca del borde izquierdo (x = 280 + 0.06 * 220 ≈ 293.2).
    expect(tagLayer.contentBox).toBeDefined();
    expect(tagLayer.contentBox!.x).toBeLessThan(305);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta: recipe } }));
    if (typeof composed.png !== "string" || typeof composed.qroma !== "string") {
      throw Error("Faltan archivos generados para verificar flip/flipY y contentBox.");
    }
    dir = dirname(composed.png);

    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    const savedArrow = opened.layers.find((entry) => entry.name === "Flecha espejada")!;
    expect(savedArrow.design?.flip).toBe(true);
    expect(savedArrow.design?.flipY).toBe(true);

    // Verifica píxeles reales en el PNG:
    // 1) En Triángulo invertido (flipY: true, base plana arriba en y=260, pico abajo en y=460),
    //    la esquina superior izquierda interior (575, 280) es roja, mientras que la esquina inferior izquierda (560, 440) es blanca.
    // 2) En Flecha normal vs Flecha espejada (flip + flipY), la masa oscura cambia de lado horizontal y vertical.
    const pngBase64 = (await readFile(composed.png)).toString("base64");
    const probe = await page.evaluate(async (b64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const rgb = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
      const darkCentroid = (x0: number, y0: number, w: number, h: number) => {
        const data = ctx.getImageData(x0, y0, w, h).data;
        let sx = 0, sy = 0, count = 0;
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const idx = (y * w + x) * 4;
            if (data[idx] < 60 && data[idx + 1] < 60 && data[idx + 2] < 60) {
              sx += x;
              sy += y;
              count += 1;
            }
          }
        }
        return { cx: sx / Math.max(1, count), cy: sy / Math.max(1, count), count };
      };
      return {
        triTopInside: rgb(575, 280),
        triBottomCornerOutside: rgb(560, 440),
        normalArrow: darkCentroid(40, 300, 240, 140),
        flippedArrow: darkCentroid(40, 450, 240, 140),
        normalPhoto: darkCentroid(300, 260, 100, 140),
        flippedPhoto: darkCentroid(410, 260, 100, 140),
      };
    }, pngBase64);

    // Dentro de la base superior del triángulo invertido: rojo (#e11d48).
    expect(probe.triTopInside[0]).toBeGreaterThan(200);
    expect(probe.triTopInside[1]).toBeLessThan(70);
    // En la esquina inferior izquierda fuera del vértice del triángulo invertido: blanco (#ffffff).
    expect(probe.triBottomCornerOutside[0]).toBeGreaterThan(245);
    expect(probe.triBottomCornerOutside[1]).toBeGreaterThan(245);
    expect(probe.triBottomCornerOutside[2]).toBeGreaterThan(245);
    // El centroide de la flecha espejada en X e Y refleja al de la flecha normal alrededor de (120, 70).
    expect(probe.normalArrow.count).toBeGreaterThan(500);
    expect(probe.normalArrow.cx + probe.flippedArrow.cx).toBeCloseTo(240, -1);
    expect(probe.normalArrow.cy + probe.flippedArrow.cy).toBeCloseTo(140, -1);
    // El centroide de la foto con flipY refleja verticalmente al de la foto normal alrededor de y = 70 (sin voltear X).
    expect(probe.normalPhoto.count).toBeGreaterThan(200);
    expect(probe.normalPhoto.cx).toBeCloseTo(probe.flippedPhoto.cx, -1);
    expect(probe.normalPhoto.cy + probe.flippedPhoto.cy).toBeCloseTo(140, -1);
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

test("MCP conecta viñetas con side: auto y el conector cambia de borde automáticamente al mover la viñeta", async ({ page }) => {
  const client = await connectQroma();
  let dir = "";
  try {
    const baseChanges = [
      { op: "edit", layer: "Fondo", set: { color: "#ffffff" } },
      { op: "add", kind: "graphic", name: "Viñeta 1", set: { style: "plain", x: 80, y: 80, width: 200, height: 120, color: "#fef3c7" } },
      { op: "add", kind: "graphic", name: "Viñeta 2", set: { style: "plain", x: 400, y: 80, width: 200, height: 120, color: "#dbeafe" } },
      {
        op: "add", kind: "graphic", name: "Flecha flujo",
        set: {
          style: "connector", color: "#facc15",
          connector: { thickness: 8, startCap: "dot", endCap: "arrow", dash: "dashed", outlineWidth: 4, outlineColor: "#0f172a" },
        },
      },
      { op: "connect", layer: "Flecha flujo", end: "start", to: "Viñeta 1", side: "auto" },
      // Omitir side, x e y junto a to también conecta en modo borde automático.
      { op: "connect", layer: "Flecha flujo", end: "end", to: "Viñeta 2" },
    ];

    // 1. En horizontal: Viñeta 1 borde derecho (280, 140) -> Viñeta 2 borde izquierdo (400, 140), con dash y outlineWidth reportados.
    const horizontal = toolData(await client.callTool({
      name: "qroma_medir",
      arguments: { receta: { name: "Flujo horizontal", base: { type: "blank", width: 800, height: 600 }, changes: baseChanges } },
    })) as { layers: Array<{ name: string; connector?: { start: { x: number; y: number }; end: { x: number; y: number }; dash?: string; outlineWidth?: number } }> };
    const arrowHoriz = horizontal.layers.find((entry) => entry.name === "Flecha flujo")!;
    expect(arrowHoriz.connector?.start).toEqual({ x: 280, y: 140 });
    expect(arrowHoriz.connector?.end).toEqual({ x: 400, y: 140 });
    expect(arrowHoriz.connector?.dash).toBe("dashed");
    expect(arrowHoriz.connector?.outlineWidth).toBe(4);

    // 2. Al mover Viñeta 2 debajo de Viñeta 1 sin tocar el conector, cambia automáticamente a borde inferior -> superior.
    const movedRecipe = {
      name: "Flujo vertical automático",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        ...baseChanges,
        { op: "edit", layer: "Viñeta 2", set: { x: 100, y: 300 } },
      ],
    };
    const vertical = toolData(await client.callTool({
      name: "qroma_medir",
      arguments: { receta: movedRecipe },
    })) as { layers: Array<{ name: string; connector?: { start: { x: number; y: number }; end: { x: number; y: number } } }> };
    const arrowVert = vertical.layers.find((entry) => entry.name === "Flecha flujo")!;
    expect(arrowVert.connector?.start).toEqual({ x: 180, y: 200 });
    expect(arrowVert.connector?.end).toEqual({ x: 200, y: 300 });

    // 3. El .qroma conserva auto: true, dash, outlineWidth y outlineColor, y el PNG pinta relleno amarillo, contorno oscuro y huecos.
    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta: movedRecipe } }));
    if (typeof composed.png !== "string" || typeof composed.qroma !== "string") {
      throw Error("Faltan archivos generados para verificar conector automático.");
    }
    dir = dirname(composed.png);
    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    const savedArrow = opened.layers.find((entry) => entry.name === "Flecha flujo")!;
    expect(savedArrow.connector?.start?.auto).toBe(true);
    expect(savedArrow.connector?.end?.auto).toBe(true);
    expect(savedArrow.connector?.dash).toBe("dashed");
    expect(savedArrow.connector?.outlineWidth).toBe(4);
    expect(savedArrow.connector?.outlineColor).toBe("#0f172a");

    const pngBase64 = (await readFile(composed.png)).toString("base64");
    const counts = await page.evaluate(async (b64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      // Recorre la zona del tramo entre Viñeta 1 (y=200) y Viñeta 2 (y=300) alrededor de x=170..215.
      const data = ctx.getImageData(170, 210, 45, 80).data;
      let yellow = 0, dark = 0, white = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (r > 230 && g > 190 && b < 80) yellow += 1;
        else if (r < 45 && g < 45 && b < 60) dark += 1;
        else if (r > 245 && g > 245 && b > 245) white += 1;
      }
      return { yellow, dark, white };
    }, pngBase64);
    // Hay píxeles amarillos del trazo, píxeles oscuros del borde cómic y huecos blancos del patrón discontinuo.
    expect(counts.yellow).toBeGreaterThan(80);
    expect(counts.dark).toBeGreaterThan(80);
    expect(counts.white).toBeGreaterThan(500);
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba el paquete de ergonomía MCP: WORD_BROKEN, badge centrado por defecto y opaqueBounds en recortes transparentes. */
test("el MCP detecta WORD_BROKEN, centra badges por defecto y reporta opaqueBounds en recortes", async () => {
  const client = await connectQroma();
  try {
    // 1. La ficha de un recorte transparente en qroma_catalogo incluye opaqueBounds normalizado de 0 a 1.
    const card = toolData(await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-gato-sorprendido" },
    })) as { background?: string; opaqueBounds?: { left: number; top: number; right: number; bottom: number } };
    expect(card.background).toBe("transparent");
    expect(card.opaqueBounds).toBeDefined();
    expect(card.opaqueBounds!.left).toBeGreaterThanOrEqual(0);
    expect(card.opaqueBounds!.right).toBeLessThanOrEqual(1);
    expect(card.opaqueBounds!.right).toBeGreaterThan(card.opaqueBounds!.left);
    expect(card.opaqueBounds!.bottom).toBeGreaterThan(card.opaqueBounds!.top);

    // 2. qroma_medir reporta WORD_BROKEN en caja estrecha, centra el badge por defecto y entrega opaqueBounds en px.
    const narrow = toolData(await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Ergonomía MCP",
          base: { type: "blank", width: 800, height: 600 },
          changes: [
            { op: "add", kind: "badge", name: "Capsula", set: { x: 100, y: 40, width: 320, height: 64, fontSize: 20, text: "NUEVO" } },
            { op: "add", kind: "text", name: "Sello angosto", set: { x: 100, y: 140, width: 78, height: 140, font: "Inter Variable", bold: true, fontSize: 18, text: "ADOPCIÓN\nCON AMOR", ink: "#16362e" } },
            { op: "add", kind: "photo", name: "Gatito", set: { x: 460, y: 120, width: 260, height: 300, assetId: "studio-gato-sorprendido", fit: "contain" } },
          ],
        },
      },
    })) as {
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number }; opaqueBounds?: { x: number; y: number; width: number; height: number }; text?: { bounds: { x: number; width: number } } }>;
      warnings: Array<{ code: string; layer?: string; word?: number; text?: string; parts?: string[] }>;
    };

    // El texto del badge sin align explícito queda centrado horizontalmente dentro de la cápsula (100..420, centro=260).
    const badge = narrow.layers.find((entry) => entry.name === "Capsula")!;
    const badgeTextCenter = badge.text!.bounds.x + badge.text!.bounds.width / 2;
    expect(badgeTextCenter).toBeGreaterThan(245);
    expect(badgeTextCenter).toBeLessThan(275);

    // La palabra "ADOPCIÓN" partida dispara WORD_BROKEN con sus fragmentos.
    const broken = narrow.warnings.find((w) => w.code === "WORD_BROKEN" && w.layer === "Sello angosto");
    expect(broken).toBeDefined();
    expect(broken?.word).toBe(0);
    expect(broken?.text).toBe("ADOPCIÓN");
    expect(broken?.parts?.length).toBeGreaterThanOrEqual(2);
    expect(broken?.parts?.join("")).toBe("ADOPCIÓN");

    // La foto transparente entrega opaqueBounds en píxeles contenidos dentro de su caja bounds.
    const cat = narrow.layers.find((entry) => entry.name === "Gatito")!;
    expect(cat.opaqueBounds).toBeDefined();
    expect(cat.opaqueBounds!.x).toBeGreaterThanOrEqual(cat.bounds.x);
    expect(cat.opaqueBounds!.y).toBeGreaterThanOrEqual(cat.bounds.y);
    expect(cat.opaqueBounds!.x + cat.opaqueBounds!.width).toBeLessThanOrEqual(cat.bounds.x + cat.bounds.width + 0.05);
    expect(cat.opaqueBounds!.y + cat.opaqueBounds!.height).toBeLessThanOrEqual(cat.bounds.y + cat.bounds.height + 0.05);

    // 3. Al ensanchar la caja, el aviso WORD_BROKEN desaparece.
    const wide = toolData(await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Ergonomía MCP corregida",
          base: { type: "blank", width: 800, height: 600 },
          changes: [
            { op: "add", kind: "text", name: "Sello angosto", set: { x: 100, y: 140, width: 150, height: 140, font: "Inter Variable", bold: true, fontSize: 18, text: "ADOPCIÓN\nCON AMOR", ink: "#16362e" } },
          ],
        },
      },
    })) as { warnings: Array<{ code: string }> };
    expect(wide.warnings.some((w) => w.code === "WORD_BROKEN")).toBe(false);
  } finally {
    await client.close();
  }
});

/** Comprueba el modo compacto de qroma_medir y los nuevos recortes transparentes diversos del catálogo nativo. */
test("el MCP admite compacto en qroma_medir y expone los nuevos recortes diversos transparentes", async () => {
  const client = await connectQroma();
  try {
    // 1. Consulta un lote de los nuevos recursos de gastronomía, mascotas, salud y florería.
    const batch = toolData(await client.callTool({
      name: "qroma_catalogo",
      arguments: {
        recursos: [
          "studio-cachorro-feliz",
          "studio-hamburguesa-artesanal",
          "studio-estetoscopio",
          "studio-ramo-flores",
        ],
      },
    })) as { recursos: Record<string, { background?: string; opaqueBounds?: { left: number; right: number; top: number; bottom: number } }> };

    for (const id of ["studio-cachorro-feliz", "studio-hamburguesa-artesanal", "studio-estetoscopio", "studio-ramo-flores"]) {
      expect(batch.recursos[id]?.background).toBe("transparent");
      expect(batch.recursos[id]?.opaqueBounds).toBeDefined();
    }

    // 2. Compara medición normal vs compacto: compacto omite text.words y reduce el JSON conservando avisos y opaqueBounds.
    const receta = {
      name: "Modo compacto",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        { op: "add", kind: "text", name: "Titular", set: { x: 60, y: 40, width: 680, height: 100, fontSize: 36, text: "Adopta un cachorro feliz hoy mismo", ink: "#16362e" } },
        { op: "add", kind: "photo", name: "Cachorro", set: { x: 240, y: 180, width: 320, height: 340, assetId: "studio-cachorro-feliz", fit: "contain" } },
      ],
    };
    const [full, compact] = await Promise.all([
      client.callTool({ name: "qroma_medir", arguments: { receta } }),
      client.callTool({ name: "qroma_medir", arguments: { receta, compacto: true } }),
    ]);
    const fullData = toolData(full) as { warnings: unknown[]; layers: Array<{ name: string; opaqueBounds?: unknown; text?: { words?: unknown[]; lines?: unknown[] } }> };
    const compactData = toolData(compact) as { warnings: unknown[]; layers: Array<{ name: string; opaqueBounds?: unknown; text?: { words?: unknown[]; lines?: unknown[] } }> };

    expect(compactData.warnings).toEqual(fullData.warnings);
    expect(fullData.layers.find((l) => l.name === "Titular")?.text?.words?.length).toBeGreaterThan(0);
    expect(compactData.layers.find((l) => l.name === "Titular")?.text?.words).toBeUndefined();
    expect(compactData.layers.find((l) => l.name === "Titular")?.text?.lines?.length).toBeGreaterThan(0);
    expect(compactData.layers.find((l) => l.name === "Cachorro")?.opaqueBounds).toBeDefined();
    expect(JSON.stringify(compactData).length).toBeLessThan(JSON.stringify(fullData).length);

    // 3. TEXT_COVERED usa opaqueBounds en fotos transparentes y design.angle acepta negativos (-18 -> 342).
    // La rebanada de pizza tiene aire transparente arriba (top=0.156 -> ~78 px en caja 500x500).
    const coverCheck = toolData(await client.callTool({
      name: "qroma_medir",
      arguments: {
        compacto: true,
        receta: {
          name: "Silueta y ángulo negativo",
          base: { type: "blank", width: 800, height: 600 },
          changes: [
            { op: "add", kind: "graphic", name: "Ondas", set: { style: "patWaves", x: 0, y: 0, width: 800, height: 600, design: { angle: -18 } } },
            // Detrás del aire transparente superior de la pizza (y=60..96, mientras opaqueBounds empieza cerca de y=128).
            { op: "add", kind: "text", name: "Texto en aire", set: { x: 250, y: 60, width: 300, height: 36, fontSize: 24, text: "Recién horneada", ink: "#16362e" } },
            // Detrás del centro opaco de la pizza (y=260..300).
            { op: "add", kind: "text", name: "Texto tapado", set: { x: 250, y: 260, width: 300, height: 40, fontSize: 24, text: "Tapado real", ink: "#16362e" } },
            { op: "add", kind: "photo", name: "Pizza", set: { x: 150, y: 50, width: 500, height: 500, assetId: "studio-rebanada-pizza", fit: "contain" } },
          ],
        },
      },
    })) as { warnings: Array<{ code: string; layer?: string }> };

    expect(coverCheck.warnings.some((w) => w.code === "TEXT_COVERED" && w.layer === "Texto en aire")).toBe(false);
    expect(coverCheck.warnings.some((w) => w.code === "TEXT_COVERED" && w.layer === "Texto tapado")).toBe(true);
  } finally {
    await client.close();
  }
});

/** Comprueba warnings primero, soloAvisos, vista previa nítida en 1080×1920 y style-word con match/occurrence. */
test("el MCP expone warnings primero, soloAvisos, vista previa alta en 1080×1920 y style-word por texto", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Infografía vertical con match",
      base: { type: "blank", width: 1080, height: 1920 },
      changes: [
        { op: "edit", layer: "Fondo", set: { color: "#15241b" } },
        {
          op: "add",
          kind: "text",
          name: "Titular",
          set: {
            x: 80, y: 120, width: 920, height: 160, fontSize: 52, bold: true,
            ink: "#f7f3e8", text: "Cuida el agua, ahorra agua hoy.",
          },
        },
        { op: "style-word", layer: "Titular", match: "agua", occurrence: 2, set: { ink: "#7ee0a0" } },
        { op: "style-word", layer: "Titular", match: "HOY", set: { ink: "#f4c430" } },
      ],
    };

    // 1. qroma_medir coloca warnings primero y soloAvisos omite el listado de capas conservando vista previa nítida.
    const summaryRes = await client.callTool({
      name: "qroma_medir",
      arguments: { receta, soloAvisos: true, vistaPrevia: true },
    });
    expect(summaryRes.isError, JSON.stringify(summaryRes.content)).not.toBe(true);
    const summaryData = toolData(summaryRes) as Record<string, unknown>;
    expect(Object.keys(summaryData)[0]).toBe("warnings");
    expect(summaryData.warnings).toEqual([]);
    expect(summaryData.layerCount).toBe(2);
    expect("layers" in summaryData).toBe(false);

    // 2. La vista previa en 1080×1920 sale a 720×1280 en lugar de reducirse a 360×640.
    const preview = (summaryRes.content as Array<{ type: string; mimeType?: string; data?: string }>)
      .find((content) => content.type === "image");
    expect(preview?.mimeType).toBe("image/png");
    const previewBytes = Buffer.from(preview?.data ?? "", "base64");
    expect([previewBytes.readUInt32BE(16), previewBytes.readUInt32BE(20)]).toEqual([720, 1280]);

    // 3. soloAvisos no se admite junto con frase.
    const badPhrase = await client.callTool({
      name: "qroma_medir",
      arguments: { frase: { text: "Hola", font: "Arial", fontSize: 32, bold: true }, soloAvisos: true },
    });
    expect(badPhrase.isError).toBe(true);

    // 4. Al componer, style-word con match/occurrence se guarda como índices reales (4 = segunda "agua", 5 = "hoy.").
    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed) as { qroma: string };
    output = dirname(qroma);
    const files = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    const titular = doc.layers.find((layer) => layer.name === "Titular");
    expect(titular?.wordStyles?.words).toEqual([
      { index: 4, ink: "#7ee0a0" },
      { index: 5, ink: "#f4c430" },
    ]);

    // 5. Combinar index y match en style-word se rechaza claramente.
    const invalidMatch = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          ...receta,
          changes: [
            ...receta.changes.slice(0, 2),
            { op: "style-word", layer: "Titular", index: 0, match: "Cuida", set: { bold: true } },
          ],
        },
      },
    });
    expect(invalidMatch.isError).toBe(true);
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba before/after en add y el catálogo de los 8 íconos vectoriales de naturaleza e infografía. */
test("el MCP ordena capas nuevas con before/after en add y expone los íconos de Infografía", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    // 1. Los 8 íconos de Infografía aparecen en el catálogo de formas.
    const formas = toolData(await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "formas" },
    })) as { styles: { graphic: Array<{ id: string; group?: string }> } };
    const infoIds = formas.styles.graphic.filter((item) => item.group === "Infografía").map((item) => item.id);
    expect(infoIds).toEqual([
      "leafIcon", "globeIcon", "planetIcon", "cometIcon", "waterDrop", "sunIcon", "recycleIcon", "sproutIcon",
      "barChartIcon", "trendUpIcon", "progressBar", "ratingStars", "barChart", "groupedBar", "sparkline",
      "multiLine", "donutChart", "stackedBar", "pictogramChart", "funnelChart", "dumbbellChart",
      "progressRing", "waffleChart", "timeline", "table",
      "blobSoft", "blobPebble", "blobWave",
    ]);

    // 2. Inserta un conector detrás de Tarjeta A usando before y un ícono Hoja justo después con after.
    const receta = {
      name: "Orden de capas e íconos",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        { op: "add", kind: "graphic", name: "Tarjeta A", set: { style: "plain", x: 80, y: 120, width: 220, height: 140, color: "#e4f6ea" } },
        { op: "add", kind: "graphic", name: "Tarjeta B", set: { style: "plain", x: 500, y: 120, width: 220, height: 140, color: "#fff8db" } },
        {
          op: "add",
          kind: "graphic",
          name: "Conector trasero",
          before: "Tarjeta A",
          set: { style: "connector", x: 300, y: 180, width: 200, height: 20, color: "#1f7a4c" },
        },
        { op: "connect", layer: "Conector trasero", end: "start", to: "Tarjeta A", side: "right" },
        { op: "connect", layer: "Conector trasero", end: "end", to: "Tarjeta B", side: "left" },
        {
          op: "add",
          kind: "graphic",
          name: "Hoja ecológica",
          after: "Tarjeta A",
          set: {
            style: "leafIcon", x: 140, y: 145, width: 80, height: 84, color: "#1f7a4c",
            design: { badgeBorderWidth: 3, badgeBorderColor: "#15241b" },
          },
        },
      ],
    };

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed) as { qroma: string };
    output = dirname(qroma);
    const files = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    expect(doc.layers.map((item) => item.name)).toEqual([
      "Fondo",
      "Conector trasero",
      "Tarjeta A",
      "Hoja ecológica",
      "Tarjeta B",
    ]);

    // 3. Combinar before y after en el mismo add se rechaza.
    const invalidOrder = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          ...receta,
          changes: [
            receta.changes[0],
            { op: "add", kind: "graphic", name: "Conflicto", before: "Tarjeta A", after: "Tarjeta A", set: { style: "sunIcon" } },
          ],
        },
      },
    });
    expect(invalidOrder.isError).toBe(true);
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba gradientFill en formas vectoriales, borde dashed/dotted y progressBar paramétrica por MCP. */
test("el MCP compone degradados en formas, bordes discontinuos y barra de progreso paramétrica", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Formas degradadas, borde punteado y progreso",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Tarjeta cupón",
          set: {
            style: "plain", x: 60, y: 60, width: 680, height: 220, color: "#fef3c7",
            design: {
              gradientFill: true, endColor: "#fde68a", angle: 120, frameCut: 10,
              badgeBorderWidth: 4, badgeBorderColor: "#15241b", badgeBorderDash: "dashed",
            },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Sol degradado",
          set: {
            style: "sunIcon", x: 100, y: 110, width: 110, height: 110, color: "#f59e0b",
            design: { gradientFill: true, endColor: "#ef4444", angle: 45, badgeBorderWidth: 3, badgeBorderColor: "#15241b" },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Avance solar",
          set: {
            style: "progressBar", x: 80, y: 360, width: 640, height: 48, color: "#1b7a4e",
            design: {
              progress: 75, trackColor: "#dce5df", frameCut: 50,
              gradientFill: true, endColor: "#7ce6a4", angle: 0,
              badgeBorderWidth: 3, badgeBorderColor: "#15241b", badgeBorderDash: "dotted",
            },
          },
        },
      ],
    };

    const measured = toolData(await client.callTool({
      name: "qroma_medir",
      arguments: { receta, soloAvisos: true },
    })) as { warnings: unknown[]; layerCount: number };
    expect(measured.warnings).toEqual([]);
    expect(measured.layerCount).toBe(4);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed) as { qroma: string };
    output = dirname(qroma);
    const files = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    const bar = doc.layers.find((item) => item.name === "Avance solar");
    expect(bar?.style).toBe("progressBar");
    expect(bar?.design).toMatchObject({
      progress: 75,
      trackColor: "#dce5df",
      gradientFill: true,
      endColor: "#7ce6a4",
      badgeBorderDash: "dotted",
    });
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba frase continua en style-word, formas orgánicas (blobs), textura patGrain y distribute con gap fijo. */
test("el MCP soporta frase continua en style-word, blobs orgánicos, patGrain y distribute con gap fijo", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const receta = {
      name: "Frase continua, grano y rejilla con gap",
      base: { type: "blank", width: 800, height: 600 },
      changes: [
        { op: "add", kind: "graphic", name: "Grano", set: { style: "patGrain", x: 0, y: 0, width: 800, height: 600, ink: "#78716c", opacity: 0.25 } },
        { op: "add", kind: "graphic", name: "Mancha", set: { style: "blobSoft", x: 520, y: 40, width: 220, height: 200, color: "#d9f2e1" } },
        {
          op: "add",
          kind: "text",
          name: "Titular",
          set: { x: 60, y: 60, width: 680, height: 100, fontSize: 38, bold: true, ink: "#12261e", text: "Actúa frente al cambio climático hoy" },
        },
        { op: "style-word", layer: "Titular", match: "cambio climático", set: { ink: "#12261e", highlight: "#facc15" } },
        { op: "add", kind: "graphic", name: "Card 1", set: { style: "plain", x: 60, y: 300, width: 200, height: 120, color: "#e5f6eb" } },
        { op: "add", kind: "graphic", name: "Card 2", set: { style: "plain", x: 500, y: 300, width: 200, height: 120, color: "#fff8db" } },
        { op: "add", kind: "graphic", name: "Card 3", set: { style: "plain", x: 260, y: 300, width: 200, height: 120, color: "#eef5ff" } },
        { op: "distribute", layers: ["Card 1", "Card 2", "Card 3"], axis: "x", gap: 24 },
      ],
    };

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma } = toolData(composed) as { qroma: string };
    output = dirname(qroma);
    const files = unzipSync(await readFile(qroma));
    const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
    const titular = doc.layers.find((item) => item.name === "Titular");
    expect(titular?.wordStyles?.words).toEqual([
      { index: 3, ink: "#12261e", highlight: "#facc15" },
      { index: 4, ink: "#12261e", highlight: "#facc15" },
    ]);
    const c1 = doc.layers.find((item) => item.name === "Card 1")!;
    const c3 = doc.layers.find((item) => item.name === "Card 3")!;
    const c2 = doc.layers.find((item) => item.name === "Card 2")!;
    expect([c1.x, c3.x, c2.x]).toEqual([60, 284, 508]);
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba base.blank.color, conectores elbow orientados por puerto y el modo serie en qroma_medir y qroma_componer. */
test("el MCP mide y compone una serie de láminas con base.blank.color y conectores elbow por puerto", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const serie = {
      base: { type: "blank", width: 720, height: 900, color: "#f7f3eb" },
      palette: { colors: ["#f7f3eb", "#1b2e2a", "#2e6f65"], fonts: ["Fraunces", "Inter Variable"] },
      shared: [
        {
          op: "add", kind: "graphic", name: "Barra",
          set: { style: "progressBar", x: 60, y: 50, width: 600, height: 16, color: "#2e6f65", design: { progress: 50, trackColor: "#f7f3eb" } },
        },
      ],
      slides: [
        {
          name: "Portada",
          changes: [
            { op: "add", kind: "text", name: "Titular", set: { x: 60, y: 120, width: 600, height: 80, font: "Fraunces", fontSize: 44, bold: true, ink: "#1b2e2a", text: "Lámina uno" } },
          ],
        },
        {
          name: "Diagrama",
          changes: [
            { op: "edit", layer: "Barra", set: { design: { progress: 100 } } },
            { op: "add", kind: "graphic", name: "Origen", set: { style: "plain", x: 60, y: 400, width: 120, height: 120, color: "#2e6f65" } },
            { op: "add", kind: "graphic", name: "Destino", set: { style: "plain", x: 260, y: 140, width: 200, height: 120, color: "#1b2e2a" } },
            { op: "add", kind: "graphic", name: "Enlace", set: { style: "connector", x: 180, y: 200, width: 80, height: 260, color: "#1b2e2a", connector: { route: "elbow", bend: 0.5, thickness: 4 } } },
            { op: "connect", layer: "Enlace", end: "start", to: "Origen", side: "right" },
            { op: "connect", layer: "Enlace", end: "end", to: "Destino", side: "left" },
          ],
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { serie, compacto: true, vistaPrevia: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    // Con vistaPrevia: true, medir una serie adjunta una sola hoja de contacto PNG con todas las láminas.
    expect(measured.content.some((part) => part.type === "image" && part.mimeType === "image/png")).toBe(true);
    const report = toolData(measured) as { count: number; totalWarnings: number; slides: { index: number; slug: string; warnings: unknown[]; layers: { name: string; connector?: { points?: { x: number; y: number }[] } }[] }[] };
    expect(report.count).toBe(2);
    expect(report.totalWarnings).toBe(0);
    // El conector right -> left con distancia vertical mayor sale primero en horizontal hacia midX = 220.
    const enlace = report.slides[1].layers.find((layer) => layer.name === "Enlace");
    expect(enlace?.connector?.points).toEqual([
      { x: 180, y: 460 }, { x: 220, y: 460 }, { x: 220, y: 200 }, { x: 260, y: 200 },
    ]);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { serie } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const data = toolData(composed) as { directory: string; count: number; slides: { index: number; qroma: string; png: string }[] };
    output = data.directory;
    expect(data.count).toBe(2);
    expect(data.slides[0].png).toMatch(/01-portada\.png$/);
    expect(data.slides[1].qroma).toMatch(/02-diagrama\.qroma$/);
    const doc1: TemplateDocument = JSON.parse(strFromU8(unzipSync(await readFile(data.slides[0].qroma))["template.json"]));
    expect(doc1.layers[0]?.color).toBe("#f7f3eb");
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba filtro de fotos por categoría en qroma_catalogo, HIGHLIGHT_SPLIT en qroma_medir y slugs sin prefijo duplicado en serie. */
test("el MCP filtra fotos por categoría, avisa HIGHLIGHT_SPLIT y no duplica prefijos numéricos en serie", async () => {
  const client = await connectQroma();
  try {
    // 1. qroma_catalogo con categoria devuelve solo esa familia de fotos junto con el resumen de categorías.
    const filtered = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "fotos", categoria: "memes" },
    });
    expect(filtered.isError, JSON.stringify(filtered.content)).not.toBe(true);
    const catalogData = toolData(filtered) as {
      parte: string;
      category: string;
      categories: Record<string, number>;
      images: { id: string }[];
    };
    expect(catalogData.parte).toBe("fotos");
    expect(catalogData.category).toBe("memes");
    expect(catalogData.images.length).toBe(catalogData.categories.memes);
    expect(catalogData.images.some((image) => image.id === "studio-gato-sorprendido")).toBe(true);
    expect(catalogData.images.some((image) => image.id === "studio-laptop")).toBe(false);

    // Combinar categoria con una sección que no incluye fotos debe fallar con error claro.
    const invalidFilter = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "fuentes", categoria: "memes" },
    });
    expect(invalidFilter.isError).toBe(true);

    // 2. qroma_medir detecta HIGHLIGHT_SPLIT cuando una pastilla continua se parte entre dos renglones.
    const splitRecipe = {
      name: "Pastilla partida",
      base: { type: "blank", width: 800, height: 600, color: "#f5efe6" },
      changes: [
        {
          op: "add",
          kind: "text",
          name: "Frase",
          set: {
            text: "Vivir sin un guion escrito de antemano",
            x: 80,
            y: 120,
            width: 320,
            height: 220,
            font: "Inter Variable",
            fontSize: 34,
            ink: "#1b1f2a",
          },
        },
        {
          op: "style-word",
          layer: "Frase",
          match: "guion escrito de antemano",
          set: { highlight: "#e8c547", ink: "#1b1f2a", bold: true },
        },
      ],
    };
    const splitMeasured = await client.callTool({
      name: "qroma_medir",
      arguments: { receta: splitRecipe, soloAvisos: true },
    });
    expect(splitMeasured.isError, JSON.stringify(splitMeasured.content)).not.toBe(true);
    const splitReport = toolData(splitMeasured) as {
      warnings: Array<{ code: string; layer?: string; highlight?: string; text?: string; parts?: string[]; lines?: number[] }>;
    };
    const splitWarning = splitReport.warnings.find((warning) => warning.code === "HIGHLIGHT_SPLIT" && warning.layer === "Frase");
    expect(splitWarning).toMatchObject({
      code: "HIGHLIGHT_SPLIT",
      layer: "Frase",
      highlight: "#e8c547",
      text: "guion escrito de antemano",
    });
    expect((splitWarning?.parts?.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect((splitWarning?.lines?.length ?? 0)).toBeGreaterThanOrEqual(2);

    // 3. Una serie cuyas láminas ya comienzan con "01-" y "02-" no duplica el prefijo en slug.
    const seriesMeasured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        serie: {
          base: { type: "blank", width: 600, height: 600, color: "#f5efe6" },
          shared: [],
          slides: [
            { name: "01-portada", changes: [] },
            { name: "02-cierre", changes: [] },
          ],
        },
      },
    });
    expect(seriesMeasured.isError, JSON.stringify(seriesMeasured.content)).not.toBe(true);
    const seriesReport = toolData(seriesMeasured) as { slides: { slug: string }[] };
    expect(seriesReport.slides.map((slide) => slide.slug)).toEqual(["01-portada", "02-cierre"]);
  } finally {
    await client.close();
  }
});

/** Comprueba los 7 íconos editoriales conceptuales y la barra de progreso segmentada (design.segments) por MCP. */
test("el MCP expone íconos editoriales conceptuales y compone progressBar segmentada", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    const forms = await client.callTool({ name: "qroma_catalogo", arguments: { parte: "formas" } });
    expect(forms.isError, JSON.stringify(forms.content)).not.toBe(true);
    const formIds = (toolData(forms) as { styles: { graphic: { id: string }[] } }).styles.graphic.map(({ id }) => id);
    for (const id of ["compassIcon", "hourglassIcon", "scaleIcon", "eyeIcon", "lightbulbIcon", "brainIcon", "keyIcon"]) {
      expect(formIds).toContain(id);
    }

    const receta = {
      name: "Carrusel editorial",
      base: { type: "blank", width: 800, height: 800, color: "#f5efe6" },
      palette: { colors: ["#f5efe6", "#1b1f2a", "#e8c547", "#3b556e"], fonts: ["Fraunces", "Inter Variable"] },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Avance",
          set: {
            style: "progressBar",
            x: 80,
            y: 72,
            width: 640,
            height: 16,
            color: "#e8c547",
            design: { progress: 60, segments: 5, trackColor: "#3b556e", badgeBorderWidth: 2, badgeBorderColor: "#1b1f2a" },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Brújula",
          set: {
            style: "compassIcon",
            x: 320,
            y: 260,
            width: 160,
            height: 160,
            color: "#3b556e",
            design: { badgeBorderWidth: 3, badgeBorderColor: "#1b1f2a" },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    expect((toolData(measured) as { warnings: unknown[] }).warnings).toEqual([]);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const files = toolData(composed) as { directory: string; qroma: string; png: string };
    output = files.directory;
    const savedDoc: TemplateDocument = JSON.parse(strFromU8(unzipSync(await readFile(files.qroma))["template.json"]));
    const barLayer = savedDoc.layers.find((layer) => layer.name === "Avance");
    const iconLayer = savedDoc.layers.find((layer) => layer.name === "Brújula");
    expect(barLayer?.design?.segments).toBe(5);
    expect(iconLayer?.style).toBe("compassIcon");
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba el modo compacto de qroma_catalogo (fotos, formas y esquema) y la edición parcial de design por MCP. */
test("el MCP admite compacto en qroma_catalogo y combina design parcialmente en edit", async () => {
  const client = await connectQroma();
  let output: string | undefined;
  try {
    // 1. Compara tamaño completo vs compacto en partes ["fotos", "formas", "esquema"].
    const [full, compact] = await Promise.all([
      client.callTool({
        name: "qroma_catalogo",
        arguments: { partes: ["fotos", "formas", "esquema"], categoria: "garabatos" },
      }),
      client.callTool({
        name: "qroma_catalogo",
        arguments: { partes: ["fotos", "formas", "esquema"], categoria: "garabatos", compacto: true },
      }),
    ]);
    expect(full.isError, JSON.stringify(full.content)).not.toBe(true);
    expect(compact.isError, JSON.stringify(compact.content)).not.toBe(true);
    const fullSize = JSON.stringify(toolData(full)).length;
    const compactSize = JSON.stringify(toolData(compact)).length;
    expect(compactSize).toBeLessThan(fullSize * 0.35);

    const compactData = toolData(compact) as {
      partes: {
        fotos: { compact: boolean; images: { id: string; label: string; opaqueBounds?: unknown }[] };
        formas: { compact: boolean; styles: { graphic: Record<string, string[]>; notes: Record<string, unknown> } };
        esquema: { compact: boolean; schema: { layerSet: { partialMergeInEdit: string[] }; operations: Record<string, { note?: string }> } };
      };
    };
    expect(compactData.partes.fotos.compact).toBe(true);
    expect(compactData.partes.fotos.images[0]?.opaqueBounds).toBeUndefined();
    expect(compactData.partes.formas.compact).toBe(true);
    expect(compactData.partes.formas.styles.graphic.Editorial).toContain("brainIcon");
    expect(compactData.partes.esquema.compact).toBe(true);
    expect(compactData.partes.esquema.schema.layerSet.partialMergeInEdit).toEqual(["design", "connector", "motion"]);
    expect(compactData.partes.esquema.schema.operations.edit?.note).toContain("parcial");

    // Combinar compacto con recurso debe fallar con un mensaje claro.
    const invalidCompact = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-garabato-lupa", compacto: true },
    });
    expect(invalidCompact.isError).toBe(true);

    // 2. Verifica en qroma_componer que editar solo design.progress conserva segments, trackColor y frameCut.
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          name: "Merge parcial design",
          base: { type: "blank", width: 800, height: 600, color: "#f7f3e8" },
          changes: [
            {
              op: "add",
              kind: "graphic",
              name: "Barra",
              set: {
                style: "progressBar",
                x: 80,
                y: 60,
                width: 640,
                height: 14,
                color: "#1b2240",
                design: { progress: 20, segments: 5, trackColor: "#ffffff", frameCut: 50 },
              },
            },
            {
              op: "edit",
              layer: "Barra",
              set: { design: { progress: 60 } },
            },
          ],
        },
      },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const files = toolData(composed) as { directory: string; qroma: string };
    output = files.directory;
    const savedDoc: TemplateDocument = JSON.parse(strFromU8(unzipSync(await readFile(files.qroma))["template.json"]));
    const bar = savedDoc.layers.find((layer) => layer.name === "Barra");
    expect(bar?.design).toMatchObject({ progress: 60, segments: 5, trackColor: "#ffffff", frameCut: 50 });
  } finally {
    if (output) await rm(output, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba el respaldo tipográfico Qroma Symbols (→, ✦) y el aviso MISSING_GLYPH para emojis fuera de WOFF2. */
test("el MCP soporta flechas y destellos con Qroma Symbols y avisa MISSING_GLYPH en emojis", async () => {
  const client = await connectQroma();
  try {
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        receta: {
          name: "Glifos y respaldo",
          base: { type: "blank", width: 800, height: 600, color: "#f7f3e8" },
          changes: [
            {
              op: "add",
              kind: "text",
              name: "Pie simbolos",
              set: {
                text: "DESLIZA → GUARDA ✦",
                x: 80,
                y: 480,
                width: 640,
                height: 44,
                font: "Atkinson Hyperlegible Next",
                fontSize: 24,
                bold: true,
                ink: "#1b2240",
                align: "center",
              },
            },
            {
              op: "add",
              kind: "text",
              name: "Titulo emoji",
              set: {
                text: "Nuevo curso 🚀",
                x: 80,
                y: 120,
                width: 640,
                height: 80,
                font: "Bricolage Grotesque",
                fontSize: 48,
                bold: true,
                ink: "#1b2240",
                align: "center",
              },
            },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as { warnings: Array<{ code: string; layer?: string; glyphs?: string[] }> };
    const missing = report.warnings.filter((warning) => warning.code === "MISSING_GLYPH");
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({ code: "MISSING_GLYPH", layer: "Titulo emoji", glyphs: ["🚀"] });
  } finally {
    await client.close();
  }
});

/** Comprueba que una serie con `name: "Cosmos"` crea la subcarpeta con prefijo legible `qroma-cosmos-`. */
test("el MCP nombra la carpeta de salida con el slug de la serie (qroma-cosmos-...)", async () => {
  const client = await connectQroma();
  const baseDir = await mkdtemp(join(tmpdir(), "qroma-slug-test-"));
  try {
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: {
        directorio: baseDir,
        serie: {
          name: "Cosmos",
          base: { type: "blank", width: 600, height: 600, color: "#0e1326" },
          shared: [],
          slides: [
            { name: "01-portada", changes: [] },
            { name: "02-cierre", changes: [] },
          ],
        },
      },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const data = toolData(composed) as { directory: string; count: number };
    expect(data.count).toBe(2);
    const folderName = data.directory.split(/[\\/]/).pop() ?? "";
    expect(folderName.startsWith("qroma-cosmos-")).toBe(true);
  } finally {
    await rm(baseDir, { recursive: true, force: true });
    await client.close();
  }
});

/** Verifica esquema compacto con valores permitidos, paintByGroup, símbolos en fuentes y archivo + laminas en MCP. */
test("el MCP expone valores en esquema compacto, paintByGroup, símbolos en fuentes y soporta archivo con laminas", async () => {
  const client = await connectQroma();
  const baseDir = await mkdtemp(join(tmpdir(), "qroma-archivo-laminas-"));
  try {
    // 1. Consulta compacta de esquema, formas y fuentes en una sola llamada.
    const catalog = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["esquema", "formas", "fuentes"], compacto: true },
    });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const { partes } = toolData(catalog) as {
      partes: {
        esquema: {
          schema: {
            palette: { required: string[]; nullable: boolean };
            operations: {
              add: { values?: { kind?: string[] } };
              align: { values?: { fraction?: number[] } };
              "style-word": { setFields?: string[]; setNullable?: boolean };
              retouch: { actionShapes?: { brush?: { values?: { mode?: string[] } } } };
            };
            layerSet: { values?: Record<string, unknown[]> };
          };
        };
        formas: { styles: { paintByGroup: Record<string, string> } };
        fuentes: { symbols: { families: string[]; groups: { arrows: string | string[] } } };
      };
    };
    expect(partes.esquema.schema.palette).toMatchObject({ required: ["colors", "fonts"], nullable: true });
    expect(partes.esquema.schema.operations.add.values?.kind).toEqual(
      expect.arrayContaining(["background", "photo", "text", "badge", "logo", "graphic"]),
    );
    expect(partes.esquema.schema.operations.align.values?.fraction).toEqual([0, 0.5, 1]);
    expect(partes.esquema.schema.operations["style-word"].setFields).toEqual(
      expect.arrayContaining(["ink", "bold", "italic", "fontSize", "highlight", "shadowColor"]),
    );
    expect(partes.esquema.schema.operations["style-word"].setNullable).toBe(true);
    expect(partes.esquema.schema.operations.retouch.actionShapes?.brush?.values?.mode).toEqual(["erase", "restore"]);
    expect(partes.esquema.schema.layerSet.values?.fit).toEqual(["contain", "cover"]);
    expect(partes.esquema.schema.layerSet.values?.style).toBeUndefined();
    expect(partes.esquema.schema.layerSet.values?.font).toBeUndefined();
    expect(partes.formas.styles.paintByGroup).toMatchObject({
      Editorial: "color",
      Reacciones: "color",
      Diagonales: "color",
      Tecnología: "ink",
      Tramas: "ink",
    });
    expect(partes.fuentes.symbols.families).toEqual(["Qroma Symbols", "Qroma Symbols 2", "Qroma Math"]);
    expect(partes.fuentes.symbols.groups.arrows).toContain("→");

    // 2. Guarda una serie de 3 láminas en disco y mide/compone solo láminas puntuales conservando su numeración.
    const seriesFile = join(baseDir, "mi-serie.json");
    await writeFile(seriesFile, JSON.stringify({
      name: "Serie parcial",
      base: { type: "blank", width: 600, height: 600, color: "#0e1326" },
      shared: [],
      slides: [
        { name: "Portada", changes: [] },
        { name: "Segunda", changes: [] },
        { name: "Tercera", changes: [] },
      ],
    }));

    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { archivo: seriesFile, laminas: [3], soloAvisos: true, vistaPrevia: true },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const measuredData = toolData(measured) as { count: number; slides: Array<{ index: number; slug: string }> };
    expect(measuredData.count).toBe(1);
    expect(measuredData.slides[0]).toMatchObject({ index: 3, slug: "03-tercera" });
    // Con una sola lámina filtrada, la vista previa viene a tamaño nítido (600×600), no encogida a 320 px de hoja de contacto.
    const singlePreview = measured.content.find(({ type }) => type === "image") as { data?: string } | undefined;
    expect(singlePreview?.data).toBeTruthy();
    const pngBytes = Buffer.from(singlePreview!.data!, "base64");
    expect(pngBytes.readUInt32BE(16)).toBe(600);
    expect(pngBytes.readUInt32BE(20)).toBe(600);

    // Un número de lámina fuera de rango debe fallar antes de crear carpetas de salida.
    const beforeEntries = await readdir(baseDir);
    const outOfRange = await client.callTool({
      name: "qroma_componer",
      arguments: { archivo: seriesFile, laminas: [9], directorio: baseDir },
    });
    expect(outOfRange.isError).toBe(true);
    expect(await readdir(baseDir)).toEqual(beforeEntries);

    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: { archivo: seriesFile, laminas: [3, 2], directorio: baseDir },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const composedData = toolData(composed) as {
      directory: string;
      count: number;
      slides: Array<{ index: number; png: string; qroma: string }>;
    };
    expect(composedData.count).toBe(2);
    expect(composedData.slides.map((slide) => slide.index)).toEqual([2, 3]);
    expect(composedData.slides[0].png.endsWith("02-segunda.png")).toBe(true);
    expect(composedData.slides[1].qroma.endsWith("03-tercera.qroma")).toBe(true);

    // 3. Rechaza usar laminas sobre una receta individual.
    const singleFile = join(baseDir, "sola.json");
    await writeFile(singleFile, JSON.stringify({
      name: "Sola",
      base: { type: "blank", width: 400, height: 400 },
      changes: [],
    }));
    const invalidFilter = await client.callTool({
      name: "qroma_medir",
      arguments: { archivo: singleFile, laminas: [1] },
    });
    expect(invalidFilter.isError).toBe(true);
  } finally {
    await rm(baseDir, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba el aviso informativo CONTAINER_EMPTY_SPACE por MCP (incluso con soloAvisos) y que desaparece al ajustar el alto. */
test("el MCP avisa CONTAINER_EMPTY_SPACE cuando una tarjeta tiene demasiado alto vacío y deja de avisar al ajustarla", async () => {
  const client = await connectQroma();
  try {
    const tallRecipe = {
      name: "Tarjeta alta",
      base: { type: "blank", width: 800, height: 800, color: "#0e1326" },
      changes: [
        {
          op: "add", kind: "graphic", name: "Tarjeta",
          set: { style: "plain", x: 80, y: 120, width: 640, height: 360, color: "#1b2342" },
        },
        {
          op: "add", kind: "text", name: "Texto tarjeta",
          set: {
            text: "Dato breve en dos palabras",
            x: 112, y: 152, width: 576, height: 280,
            font: "Inter Variable", fontSize: 32, bold: true, ink: "#ffffff", align: "left",
          },
        },
      ],
    };

    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { receta: tallRecipe, soloAvisos: true },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: Array<{
        code: string; severity?: string; layer: string;
        emptyHeightPx?: number; recommendedHeight?: number;
      }>;
    };
    const emptyWarning = report.warnings.find((w) => w.code === "CONTAINER_EMPTY_SPACE");
    expect(emptyWarning).toMatchObject({
      code: "CONTAINER_EMPTY_SPACE",
      severity: "info",
      layer: "Tarjeta",
    });
    expect(emptyWarning!.emptyHeightPx).toBeGreaterThan(200);
    expect(emptyWarning!.recommendedHeight).toBeLessThan(200);

    // Aplicar recommendedHeight resuelve el aviso sin generar otros nuevos.
    const fitted = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        receta: {
          ...tallRecipe,
          changes: [
            ...tallRecipe.changes,
            { op: "edit", layer: "Tarjeta", set: { height: emptyWarning!.recommendedHeight } },
            { op: "edit", layer: "Texto tarjeta", set: { height: Math.max(40, emptyWarning!.recommendedHeight! - 48) } },
          ],
        },
      },
    });
    expect(fitted.isError, JSON.stringify(fitted.content)).not.toBe(true);
    const fittedReport = toolData(fitted) as { warnings: Array<{ code: string }> };
    expect(fittedReport.warnings.filter((w) => w.code === "CONTAINER_EMPTY_SPACE")).toEqual([]);
  } finally {
    await client.close();
  }
});

/**
 * Comprueba que una serie de 7 láminas (14 archivos) exporta de una sola vez sin topar con el límite de descargas
 * de Chromium, que actualizar: true reemplaza láminas en la misma carpeta de forma segura (incluso si cambia el slug),
 * y que qroma_medir separa totalIssues de totalInfo respetando palette por lámina y patGrain sutil.
 */
test("el MCP exporta series de 7 láminas sin límite de descargas, actualiza carpetas con actualizar: true y separa info de avisos", async () => {
  const client = await connectQroma();
  const baseDir = await mkdtemp(join(tmpdir(), "qroma-serie-7-"));
  try {
    const slides = Array.from({ length: 7 }, (_, index) => {
      const number = index + 1;
      // La lámina 4 cambia a fondo oscuro con su propia paleta; la 5 usa un color fuera de paleta para generar solo aviso info.
      const isDark = number === 4;
      const isOutOfPalette = number === 5;
      return {
        name: `Lámina ${number}`,
        ...(isDark ? { palette: { colors: ["#1f2a44", "#fff4dc"], fonts: ["Arial"] } } : {}),
        changes: [
          ...(isDark ? [{ op: "edit", layer: "Fondo", set: { color: "#1f2a44" } }] : []),
          {
            op: "add",
            kind: "text",
            name: "Título",
            set: {
              text: `Paso ${number}`,
              x: 60,
              y: 120,
              width: 380,
              height: 80,
              font: "Arial",
              fontSize: 44,
              bold: true,
              ink: isDark ? "#fff4dc" : isOutOfPalette ? "#2a9d8f" : "#1d1b2f",
            },
          },
        ],
      };
    });

    const seriesFile = join(baseDir, "serie-siete.json");
    const seriesPayload = {
      name: "Carrusel largo",
      base: { type: "blank", width: 500, height: 500, color: "#fff4dc" },
      palette: { colors: ["#fff4dc", "#1d1b2f"], fonts: ["Arial"] },
      shared: [
        // Grano sutil de papel en todas las láminas: no debe generar falsos PALETTE_COLOR.
        { op: "add", kind: "graphic", name: "Grano", set: { style: "patGrain", x: 0, y: 0, width: 500, height: 500, ink: "#8a6d3b", opacity: 0.12 } },
      ],
      slides,
    };
    await writeFile(seriesFile, JSON.stringify(seriesPayload));

    // 1. Medición de la serie: totalIssues debe ser 0 y totalInfo debe reportar únicamente el color extra de la lámina 5.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { archivo: seriesFile, soloAvisos: true, vistaPrevia: true },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const measuredData = toolData(measured) as {
      count: number;
      totalWarnings: number;
      totalIssues: number;
      totalInfo: number;
      slides: Array<{ index: number; issueCount: number; infoCount: number; warnings: Array<{ code: string; severity?: string }> }>;
    };
    expect(measuredData.count).toBe(7);
    expect(measuredData.totalIssues).toBe(0);
    expect(measuredData.totalInfo).toBe(1);
    expect(measuredData.totalWarnings).toBe(1);
    expect(measuredData.slides[3]).toMatchObject({ issueCount: 0, infoCount: 0, warnings: [] });
    expect(measuredData.slides[4]).toMatchObject({ issueCount: 0, infoCount: 1 });
    expect(measuredData.slides[4].warnings[0]).toMatchObject({ code: "PALETTE_COLOR", severity: "info" });

    // 2. Exportación completa de las 7 láminas (14 archivos) en una sola llamada de qroma_componer.
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: { archivo: seriesFile, directorio: baseDir },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const composedData = toolData(composed) as {
      directory: string;
      count: number;
      slides: Array<{ index: number; png: string; qroma: string }>;
    };
    expect(composedData.count).toBe(7);
    const initialFiles = (await readdir(composedData.directory)).sort();
    expect(initialFiles).toHaveLength(14);
    expect(initialFiles).toContain("04-lamina-4.png");
    expect(initialFiles).toContain("07-lamina-7.qroma");

    // 3. Rechaza actualizar: true sin indicar directorio.
    const missingDir = await client.callTool({
      name: "qroma_componer",
      arguments: { archivo: seriesFile, laminas: [4], actualizar: true },
    });
    expect(missingDir.isError).toBe(true);

    // 4. Actualiza solo la lámina 4 dentro de la misma carpeta (cambiando su nombre) sin crear subcarpeta nueva
    // ni tocar archivos sueltos ajenos aunque compartan el prefijo `04-`.
    await writeFile(join(composedData.directory, "04-foto-ajena.png"), "no-es-de-qroma");
    seriesPayload.slides[3] = {
      ...seriesPayload.slides[3],
      name: "El giro final",
    };
    await writeFile(seriesFile, JSON.stringify(seriesPayload));

    const updated = await client.callTool({
      name: "qroma_componer",
      arguments: { archivo: seriesFile, laminas: [4], directorio: composedData.directory, actualizar: true },
    });
    expect(updated.isError, JSON.stringify(updated.content)).not.toBe(true);
    const updatedData = toolData(updated) as { directory: string; count: number; updated?: boolean };
    expect(updatedData.directory).toBe(composedData.directory);
    expect(updatedData.count).toBe(1);
    expect(updatedData.updated).toBe(true);

    const afterUpdateFiles = (await readdir(composedData.directory)).sort();
    // Se reemplazó el par 04-lamina-4.* por 04-el-giro-final.*, se conservó 04-foto-ajena.png y quedaron intactas las demás láminas.
    expect(afterUpdateFiles).toHaveLength(15);
    expect(afterUpdateFiles).not.toContain("04-lamina-4.png");
    expect(afterUpdateFiles).not.toContain("04-lamina-4.qroma");
    expect(afterUpdateFiles).toContain("04-el-giro-final.png");
    expect(afterUpdateFiles).toContain("04-el-giro-final.qroma");
    expect(afterUpdateFiles).toContain("04-foto-ajena.png");
    expect(afterUpdateFiles).toContain("01-lamina-1.png");
    expect(afterUpdateFiles).toContain("07-lamina-7.qroma");

    // 5. Si una actualización falla por un error en la receta, la carpeta existente y sus 14 archivos deben seguir intactos.
    const brokenFile = join(baseDir, "serie-rota.json");
    await writeFile(brokenFile, JSON.stringify({
      ...seriesPayload,
      slides: seriesPayload.slides.map((slide, index) => (
        index === 3 ? { ...slide, changes: [{ op: "remove", layer: "Capa que no existe" }] } : slide
      )),
    }));
    const failedUpdate = await client.callTool({
      name: "qroma_componer",
      arguments: { archivo: brokenFile, laminas: [4], directorio: composedData.directory, actualizar: true },
    });
    expect(failedUpdate.isError).toBe(true);
    expect((await readdir(composedData.directory)).sort()).toEqual(afterUpdateFiles);
  } finally {
    await rm(baseDir, { recursive: true, force: true });
    await client.close();
  }
});

/**
 * Comprueba que qroma_catalogo soporta `buscar` en fotos, que el modo compacto reduce `formas.notes`
 * a menos de 2 KB (y con `buscar` deja fotos+formas+fuentes bajo 7 KB), y que qroma_medir redondea `bounds` girados.
 */
test("el MCP filtra fotos con buscar, compacta notas de formas y redondea bounds en capas giradas", async () => {
  const client = await connectQroma();
  try {
    // 1. Consulta combinada con los 76 garabatos completos, formas y fuentes en modo compacto cabe bajo 12 KB.
    const combined = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["fotos", "formas", "fuentes"], categoria: "garabatos", compacto: true },
    });
    expect(combined.isError, JSON.stringify(combined.content)).not.toBe(true);
    const combinedText = (combined.content[0] as { text?: string })?.text ?? "";
    expect(Buffer.byteLength(combinedText, "utf8")).toBeLessThan(12000);
    const combinedData = toolData(combined) as {
      partes: { formas: { styles: { notes: Record<string, { note?: string }> } } };
    };
    const notesBytes = Buffer.byteLength(JSON.stringify(combinedData.partes.formas.styles.notes), "utf8");
    expect(notesBytes).toBeLessThan(2000);
    expect(combinedData.partes.formas.styles.notes.speechBubble?.note).toBe(
      "Globo (bubbleTailSide/Offset; texto aparte, sin cornerRadius).",
    );

    // 2. Filtro `buscar` sin acentos ni mayúsculas combinado con `categoria` devuelve solo coincidencias en un JSON ligero.
    const searched = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["fotos", "formas", "fuentes"], categoria: "garabatos", buscar: "monito helado", compacto: true },
    });
    expect(searched.isError, JSON.stringify(searched.content)).not.toBe(true);
    const searchedText = (searched.content[0] as { text?: string })?.text ?? "";
    expect(Buffer.byteLength(searchedText, "utf8")).toBeLessThan(7000);
    const searchedData = toolData(searched) as {
      partes: { fotos: { query?: string; images: Array<{ id: string; label: string }> } };
    };
    expect(searchedData.partes.fotos.query).toBe("monito helado");
    expect(searchedData.partes.fotos.images.map((item) => item.id)).toEqual(["studio-garabato-monito-helado"]);

    // 3. Rechaza `buscar` en una sección que no sea `fotos`.
    const invalidSearch = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "formas", buscar: "globo" },
    });
    expect(invalidSearch.isError).toBe(true);

    // 4. Capas giradas sin clipTo entregan `bounds` redondeados a centésimas (sin ruido de 16 decimales).
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        compacto: true,
        receta: {
          name: "Giro redondeado",
          base: { type: "blank", width: 800, height: 800 },
          changes: [
            {
              op: "add",
              kind: "graphic",
              name: "Mancha girada",
              set: { style: "blobSoft", x: 120, y: 200, width: 400, height: 300, color: "#ffc933", rotation: -8 },
            },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number } }>;
    };
    const rotated = report.layers.find((item) => item.name === "Mancha girada");
    expect(rotated).toBeTruthy();
    for (const value of Object.values(rotated!.bounds)) {
      expect(Number(value.toFixed(2))).toBe(value);
    }
  } finally {
    await client.close();
  }
});

/**
 * Comprueba por MCP las tres mejoras del motor:
 * 1) `style-word` + `padding` + `frameCut` + `verticalAlign` en distintivos (`badge`) y tarjetas gráficas con `padding` + `anchor` interior.
 * 2) Diagnóstico `TEXT_SHRUNK` con `cause: "wrap"`, `recommendedSameLinesBox` y `recommendedFontSize` sin saltar a 3 renglones.
 * 3) Mensajes de error con lámina, paso en `shared` vs lámina y nombre de capa al fallar una serie.
 */
test("el MCP admite style-word y padding en tarjetas/distintivos, diagnostica saltos en TEXT_SHRUNK y nombra lámina y capa en errores", async ({}, info) => {
  const client = await connectQroma();
  try {
    // 1. Distintivo tarjeta de una sola capa (padding + frameCut + verticalAlign + style-word) y tarjeta gráfica sin borde con padding + anchor fit.
    const cardRecipe = {
      name: "Tarjetas con relleno",
      base: { type: "blank", width: 1080, height: 1080, color: "#fbf4ea" },
      changes: [
        {
          op: "add",
          kind: "badge",
          name: "Consejo 1",
          set: {
            style: "plain", x: 72, y: 80, width: 610, height: 180,
            color: "#ffffff", ink: "#2b2340",
            font: "Bricolage Grotesque", fontSize: 28, bold: false, align: "left",
            text: "Separa datos de deseos\n¿Esto lo sé o solo lo imagino?",
            design: { frameCut: 12, padding: 20, badgeBorderWidth: 4, badgeBorderColor: "#2b2340", verticalAlign: "top" },
          },
        },
        {
          op: "style-word",
          layer: "Consejo 1",
          match: "Separa datos de deseos",
          set: { bold: true, fontSize: 34, ink: "#6a4fc9" },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Tarjeta sin borde",
          set: {
            style: "plain", x: 72, y: 320, width: 600, height: 220,
            color: "#ffffff", design: { frameCut: 10, padding: 24 },
          },
        },
        {
          op: "add",
          kind: "text",
          name: "Contenido interior",
          set: {
            x: 0, y: 0, width: 200, height: 80, font: "Atkinson Hyperlegible Next", fontSize: 28,
            ink: "#2b2340", text: "Alineado al padding sin calcular coordenadas",
          },
        },
        {
          op: "anchor",
          layer: "Contenido interior",
          to: "Tarjeta sin borde",
          place: "inside",
          side: "center",
          gap: 0,
          fit: true,
        },
      ],
    };

    const measuredCard = await client.callTool({ name: "qroma_medir", arguments: { receta: cardRecipe } });
    expect(measuredCard.isError, JSON.stringify(measuredCard.content)).not.toBe(true);
    const cardReport = toolData(measuredCard) as {
      warnings: Array<{ code: string; severity?: string }>;
      layers: Array<{
        name: string;
        bounds: { x: number; y: number; width: number; height: number };
        contentBox?: { x: number; y: number; width: number; height: number };
        text?: {
          lines: Array<{ text: string; width: number }>;
          words: Array<{ text: string; bold?: boolean; ink?: string; fontSize?: number; x: number; y: number }>;
        };
      }>;
    };
    expect(cardReport.warnings.filter((w) => w.severity !== "info")).toEqual([]);
    const badgeCard = cardReport.layers.find((l) => l.name === "Consejo 1")!;
    // El distintivo con borde 4 px + padding 20 px descuenta 24 px por lado en su contentBox y al pintar las palabras.
    expect(badgeCard.contentBox).toEqual({ x: 96, y: 104, width: 562, height: 132 });
    expect(badgeCard.text?.words[0]).toMatchObject({ text: "Separa", bold: true, ink: "#6a4fc9", fontSize: 34 });
    expect(badgeCard.text!.words[0].x).toBeGreaterThanOrEqual(95.5);
    expect(badgeCard.text!.words[0].y).toBeGreaterThanOrEqual(103.5);
    const rectCard = cardReport.layers.find((l) => l.name === "Tarjeta sin borde")!;
    const innerText = cardReport.layers.find((l) => l.name === "Contenido interior")!;
    expect(rectCard.contentBox).toEqual({ x: 96, y: 344, width: 552, height: 172 });
    expect(innerText.bounds).toEqual(rectCard.contentBox);

    // Exporta y vuelve a abrir el .qroma para asegurar persistencia completa de wordStyles y design.padding en badge.
    await mkdir(info.outputDir, { recursive: true });
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: cardRecipe, directorio: info.outputDir },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const opened = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: (toolData(composed) as { qroma: string }).qroma },
    });
    expect(opened.isError, JSON.stringify(opened.content)).not.toBe(true);
    const savedBadge = (toolData(opened) as {
      layers: Array<{ name: string; design?: { padding?: number; frameCut?: number; verticalAlign?: string }; wordStyles?: { words: unknown[] } }>;
    }).layers.find((l) => l.name === "Consejo 1");
    expect(savedBadge?.design).toMatchObject({ padding: 20, frameCut: 12, verticalAlign: "top" });
    expect(savedBadge?.wordStyles?.words).toHaveLength(4);

    // 2. Diagnóstico TEXT_SHRUNK por salto extra de renglón (cause: "wrap") con recommendedSameLinesBox y recommendedFontSize.
    const wrapRecipe = {
      name: "Portada salto extra",
      base: { type: "blank", width: 1080, height: 1350, color: "#fbf4ea" },
      changes: [
        {
          op: "add",
          kind: "text",
          name: "Título",
          set: {
            x: 72, y: 168, width: 820, height: 290,
            font: "Bricolage Grotesque", fontSize: 120, bold: true, ink: "#2b2340",
            text: "La versión\nque inventamos",
            design: { leading: 1 },
          },
        },
      ],
    };
    const wrapMeasured = await client.callTool({ name: "qroma_medir", arguments: { receta: wrapRecipe } });
    expect(wrapMeasured.isError, JSON.stringify(wrapMeasured.content)).not.toBe(true);
    const wrapWarning = (toolData(wrapMeasured) as {
      warnings: Array<{
        code: string;
        layer: string;
        cause?: string;
        drawnLines?: number;
        requestedLines?: number;
        recommendedFontSize?: number;
        recommendedBox?: { width: number; height: number };
        recommendedSameLinesBox?: { width: number; height: number };
      }>;
    }).warnings.find((w) => w.code === "TEXT_SHRUNK");
    expect(wrapWarning).toMatchObject({
      layer: "Título",
      cause: "wrap",
      drawnLines: 2,
      requestedLines: 3,
    });
    expect(wrapWarning?.recommendedSameLinesBox?.width).toBeGreaterThan(820);
    expect(wrapWarning?.recommendedFontSize).toBeLessThan(120);

    // Aplicar recommendedSameLinesBox elimina TEXT_SHRUNK y conserva exactamente 2 renglones.
    const widened = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          ...wrapRecipe,
          changes: [...wrapRecipe.changes, { op: "edit", layer: "Título", set: wrapWarning!.recommendedSameLinesBox }],
        },
      },
    });
    const widenedReport = toolData(widened) as {
      warnings: Array<{ code: string }>;
      layers: Array<{ name: string; text?: { lines: unknown[]; fontSize: number } }>;
    };
    expect(widenedReport.warnings.some((w) => w.code === "TEXT_SHRUNK")).toBe(false);
    expect(widenedReport.layers.find((l) => l.name === "Título")?.text?.lines).toHaveLength(2);
    expect(widenedReport.layers.find((l) => l.name === "Título")?.text?.fontSize).toBe(120);

    // Bajar fontSize a recommendedFontSize también elimina TEXT_SHRUNK conservando el ancho original y 2 renglones.
    const lowered = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          ...wrapRecipe,
          changes: [...wrapRecipe.changes, { op: "edit", layer: "Título", set: { fontSize: wrapWarning!.recommendedFontSize } }],
        },
      },
    });
    const loweredReport = toolData(lowered) as {
      warnings: Array<{ code: string }>;
      layers: Array<{ name: string; text?: { lines: unknown[] } }>;
    };
    expect(loweredReport.warnings.some((w) => w.code === "TEXT_SHRUNK")).toBe(false);
    expect(loweredReport.layers.find((l) => l.name === "Título")?.text?.lines).toHaveLength(2);

    // 3. Error dentro de una serie identifica lámina, paso local vs shared y capa objetivo.
    const failingSeries = {
      name: "Serie con error",
      base: { type: "blank", width: 800, height: 800 },
      shared: [
        { op: "edit", layer: "Fondo", set: { color: "#fbf4ea" } },
        { op: "add", kind: "text", name: "Pie", set: { x: 40, y: 720, width: 300, height: 40, text: "Serie", ink: "#2b2340" } },
      ],
      slides: [
        { name: "portada", changes: [] },
        {
          name: "la-chispa",
          changes: [
            { op: "add", kind: "graphic", name: "Caja rota", set: { style: "plain", x: 40, y: 40, width: 200, height: 100 } },
            { op: "style-word", layer: "Caja rota", index: 0, set: { bold: true } },
          ],
        },
      ],
    };
    const seriesError = await client.callTool({ name: "qroma_medir", arguments: { serie: failingSeries } });
    expect(seriesError.isError).toBe(true);
    const errorText = (seriesError.content[0] as { text?: string })?.text ?? "";
    expect(errorText).toContain("Lámina 2 («la-chispa»)");
    expect(errorText).toContain("Cambio 2 de la lámina");
    expect(errorText).toContain("capa «Caja rota»");
  } finally {
    await client.close();
  }
});

/**
 * Comprueba por MCP las mejoras 4, 5 y 6:
 * - Tintes y sombras cercanos de la paleta pasan sin falsos PALETTE_COLOR (mientras un color ajeno sí avisa).
 * - La ficha de un garabato transparente orienta sobre fit: contain, photoZoom: 1 y crop.photoZoom.
 * - ORPHAN_WORD avisa con severity: "info" cuando una palabra corta queda sola en el último renglón envuelto.
 */
test("el MCP acepta tintes cercanos de paleta, guía el encuadre transparente y avisa palabras huérfanas (ORPHAN_WORD)", async () => {
  const client = await connectQroma();
  try {
    // 1. La ficha de un recorte transparente explica fit: contain y photoZoom: 1 vs crop.photoZoom.
    const card = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-garabato-monito-estrellas" },
    });
    expect(card.isError, JSON.stringify(card.content)).not.toBe(true);
    const cardData = toolData(card) as { background: string; note: string };
    expect(cardData.background).toBe("transparent");
    expect(cardData.note).toContain("fit: contain");
    expect(cardData.note).toContain("photoZoom: 1");

    // 2. Paleta con tintes/sombras cercanos (pista de progreso y textos secundarios) + párrafo con palabra huérfana "lugar".
    const recipe = {
      name: "Armonía y huérfana",
      base: { type: "blank", width: 1080, height: 1080, color: "#fbf4ea" },
      palette: {
        colors: ["#fbf4ea", "#2b2340", "#6a4fc9", "#dcd0ff"],
        fonts: ["Atkinson Hyperlegible Next"],
      },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Progreso",
          set: {
            style: "progressBar", x: 72, y: 60, width: 936, height: 12,
            color: "#6a4fc9", design: { progress: 50, segments: 6, trackColor: "#e6dccb" },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Tarjeta pastel",
          set: {
            style: "plain", x: 72, y: 140, width: 420, height: 300, color: "#ede9fe",
          },
        },
        {
          op: "add",
          kind: "text",
          name: "Tarjeta",
          set: {
            x: 72, y: 160, width: 390, height: 260,
            font: "Atkinson Hyperlegible Next", fontSize: 37, align: "center", ink: "#4a4360",
            text: "LO QUE IMAGINÉ\n\nPerfecto, mágico y sin un solo detalle fuera de lugar",
            design: { leading: 1.2 },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta: recipe } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: Array<{ code: string; severity?: string; layer: string; text?: string; widthPercent?: number }>;
    };
    // Ningún PALETTE_COLOR por los tintes cercanos #e6dccb y #4a4360 ni por el pastel claro #ede9fe derivado de #6a4fc9.
    expect(report.warnings.some((w) => w.code === "PALETTE_COLOR")).toBe(false);
    // Sí detecta la palabra huérfana "lugar" como aviso informativo.
    const orphan = report.warnings.find((w) => w.code === "ORPHAN_WORD");
    expect(orphan).toMatchObject({
      code: "ORPHAN_WORD",
      severity: "info",
      layer: "Tarjeta",
      text: "lugar",
    });
    expect(orphan!.widthPercent!).toBeLessThanOrEqual(50);

    // Al ensanchar ligeramente la caja para que "lugar" no quede sola, ORPHAN_WORD desaparece; un color ajeno sí dispara PALETTE_COLOR.
    const polished = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          ...recipe,
          changes: [
            ...recipe.changes,
            { op: "edit", layer: "Tarjeta", set: { width: 470 } },
            { op: "add", kind: "graphic", name: "Pastel ajeno", set: { style: "plain", x: 560, y: 140, width: 220, height: 120, color: "#dcfce7" } },
            { op: "add", kind: "text", name: "Ajeno", set: { x: 72, y: 500, width: 300, height: 60, font: "Atkinson Hyperlegible Next", fontSize: 30, ink: "#16a34a", text: "Verde ajeno" } },
          ],
        },
      },
    });
    const polishedReport = toolData(polished) as { warnings: Array<{ code: string; layer: string; value?: string }> };
    expect(polishedReport.warnings.some((w) => w.code === "ORPHAN_WORD")).toBe(false);
    expect(polishedReport.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "PALETTE_COLOR", layer: "Pastel ajeno", value: "#dcfce7" }),
      expect.objectContaining({ code: "PALETTE_COLOR", layer: "Ajeno", value: "#16a34a" }),
    ]));
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP la aclaración de conectores, la nueva línea ruleLine con nota en divider y highlight en títulos grandes. */
test("el MCP expone guía de conectores, línea divisoria ruleLine y pastillas highlight limpias en títulos grandes", async () => {
  const client = await connectQroma();
  try {
    // 1. Catálogo compacto: expone ruleLine, notas de divider/ruleLine/connector y guía de unidades en esquema.
    const catalog = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["formas", "esquema"], compacto: true },
    });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const catalogData = toolData(catalog) as {
      partes: {
        formas: {
          styles: {
            graphic: Record<string, string[]>;
            notes: Record<string, { note?: string }>;
          };
        };
        esquema: {
          schema: {
            operations: Record<string, { note?: string }>;
            layerSet: { connectorNote?: string; design: string[] };
          };
        };
      };
    };
    expect(catalogData.partes.formas.styles.graphic["Gráficos"]).toContain("ruleLine");
    expect(catalogData.partes.formas.styles.notes.divider?.note).toContain("ruleLine");
    expect(catalogData.partes.formas.styles.notes.ruleLine?.note).toMatch(/horizontal o vertical/i);
    expect(catalogData.partes.formas.styles.notes.ruleLine?.note).toContain("no píxeles");
    expect(catalogData.partes.formas.styles.notes.connector?.note).toContain("connect");
    expect(catalogData.partes.esquema.schema.layerSet.design).toContain("lineDash");
    expect(catalogData.partes.esquema.schema.layerSet.connectorNote).toContain("proporciones de 0 a 1");
    expect(catalogData.partes.esquema.schema.operations.connect?.note).toContain("píxeles");

    // 2. Si una receta envía píxeles en set.connector.start, el error orienta hacia la operación connect.
    const badConnector = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Conector con píxeles",
          base: { type: "blank", width: 800, height: 600 },
          changes: [{
            op: "add", kind: "graphic", name: "Flecha",
            set: { style: "connector", color: "#1a1926", connector: { start: { x: 200, y: 100 }, end: { x: 500, y: 100 } } },
          }],
        },
      },
    });
    expect(badConnector.isError).toBe(true);
    const errorText = JSON.stringify(badConnector.content);
    expect(errorText).toContain("proporciones de 0 a 1");
    expect(errorText).toContain("operación connect");

    // 3. Medición real en Chromium con ruleLine (horizontal dashed + vertical dotted) y titular grande con highlight.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        vistaPrevia: true,
        receta: {
          name: "Editorial con regla y resaltado",
          base: { type: "blank", width: 1080, height: 640, color: "#faf5eb" },
          changes: [
            {
              op: "add", kind: "text", name: "Titular",
              set: {
                x: 84, y: 90, width: 912, height: 120,
                font: "Bricolage Grotesque", fontSize: 76, bold: true, ink: "#1a1926",
                text: "que inventaste.",
              },
            },
            {
              op: "style-word", layer: "Titular", match: "inventaste.",
              set: { ink: "#faf5eb", highlight: "#5846d6" },
            },
            {
              op: "add", kind: "graphic", name: "Regla horizontal",
              set: {
                style: "ruleLine", x: 84, y: 260, width: 912, height: 14, color: "#1a1926",
                design: { stroke: 140, lineDash: "dashed" },
              },
            },
            {
              op: "add", kind: "graphic", name: "Regla vertical",
              set: {
                style: "ruleLine", x: 534, y: 310, width: 12, height: 220, color: "#5846d6",
                design: { stroke: 150, lineDash: "dotted" },
              },
            },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      layers: Array<{ name: string; ruleLine?: { orientation: string; strokeWidth: number; dash?: string } }>;
      warnings: Array<{ code: string; severity?: string }>;
    };
    expect(report.warnings.filter((w) => w.severity !== "info")).toEqual([]);
    expect(report.layers.find((layer) => layer.name === "Regla horizontal")?.ruleLine).toEqual({
      orientation: "horizontal", strokeWidth: 4.9, dash: "dashed",
    });
    expect(report.layers.find((layer) => layer.name === "Regla vertical")?.ruleLine).toEqual({
      orientation: "vertical", strokeWidth: 4.5, dash: "dotted",
    });
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP la búsqueda semántica de garabatos por emoción y dirección visual, más facing y tags en catálogo y ficha. */
test("el MCP filtra garabatos por emoción y dirección visual y expone facing y tags en catálogo y fichas", async () => {
  const client = await connectQroma();
  try {
    const filtered = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "fotos", categoria: "garabatos", buscar: "decepcion izquierda", compacto: true },
    });
    expect(filtered.isError, JSON.stringify(filtered.content)).not.toBe(true);
    const filteredData = toolData(filtered) as {
      images: Array<{ id: string; label: string; facing?: string; tags?: string[] }>;
    };
    expect(filteredData.images.map((item) => item.id)).toEqual(["studio-garabato-lluvia"]);
    expect(filteredData.images[0].facing).toBe("left");
    expect(filteredData.images[0].tags).toContain("decepcion");

    const card = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-garabato-telescopio" },
    });
    expect(card.isError, JSON.stringify(card.content)).not.toBe(true);
    const cardData = toolData(card) as { id: string; facing?: string; tags?: string[] };
    expect(cardData.id).toBe("studio-garabato-telescopio");
    expect(cardData.facing).toBe("right");
    expect(cardData.tags).toContain("idealizacion");
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP la búsqueda OR multi-cláusula, metadatos en memes y separación `gap` en `connect`. */
test("el MCP soporta búsqueda OR con comas, metadatos en memes y separación gap en conectores", async () => {
  const client = await connectQroma();
  try {
    // 1. Consulta multi-cláusula OR combinando un meme y un garabato en una sola llamada compacta.
    const multi = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "fotos", buscar: "sospecha derecha, decepcion izquierda", compacto: true },
    });
    expect(multi.isError, JSON.stringify(multi.content)).not.toBe(true);
    const multiData = toolData(multi) as {
      images: Array<{ id: string; facing?: string; tags?: string[] }>;
    };
    const ids = multiData.images.map((item) => item.id);
    const perrito = multiData.images.find((item) => item.id === "studio-perrito-mirada-lateral");
    const lluvia = multiData.images.find((item) => item.id === "studio-garabato-lluvia");
    expect(perrito?.facing).toBe("right");
    expect(perrito?.tags).toContain("sospecha");
    expect(lluvia?.facing).toBe("left");
    expect(lluvia?.tags).toContain("decepcion");
    expect(ids.indexOf("studio-perrito-mirada-lateral")).toBeLessThan(ids.indexOf("studio-garabato-lluvia"));
    expect(new Set(ids).size).toBe(ids.length);

    // 2. Medición de conector fijado con side: "auto" y gap exterior en ambos extremos.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Conector con separación",
          base: { type: "blank", width: 900, height: 500, color: "#faf5eb" },
          changes: [
            { op: "add", kind: "graphic", name: "Origen", set: { style: "plain", x: 100, y: 200, width: 150, height: 80, color: "#1a1926" } },
            { op: "add", kind: "graphic", name: "Destino", set: { style: "plain", x: 600, y: 200, width: 150, height: 80, color: "#5846d6" } },
            { op: "add", kind: "graphic", name: "Flecha", set: { style: "connector", x: 250, y: 240, width: 350, height: 4, color: "#1a1926", connector: { thickness: 4, startCap: "none", endCap: "none" } } },
            { op: "connect", layer: "Flecha", end: "start", to: "Origen", side: "auto", gap: 16 },
            { op: "connect", layer: "Flecha", end: "end", to: "Destino", side: "auto", gap: 24 },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const arrowLayer = measuredLayers(toolData(measured)).find((entry) => entry.name === "Flecha");
    if (!arrowLayer) throw Error("Falta la capa Flecha en la medición.");
    // Sin remates y con grosor 4 (radio 2 px): el trazo va de x=250+16=266 hasta x=600-24=576.
    expect(arrowLayer.bounds.x).toBeCloseTo(264, 0);
    expect(arrowLayer.bounds.x + arrowLayer.bounds.width).toBeCloseTo(578, 0);

    // 3. Rechaza gap cuando el extremo es libre (sin `to`).
    const rejected = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Gap sin capa",
          base: { type: "blank", width: 800, height: 600 },
          changes: [
            { op: "add", kind: "graphic", name: "Flecha", set: { style: "connector", x: 100, y: 100, width: 200, height: 4, color: "#1a1926" } },
            { op: "connect", layer: "Flecha", end: "start", x: 100, y: 100, gap: 16 },
          ],
        },
      },
    });
    expect(rejected.isError).toBe(true);
    expect(JSON.stringify(rejected.content)).toContain("Usa gap solo");
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP conectores con curva suave (`route: "curve"`), trayectoria auditable (`points` / `controlPoints`) y pistas accionables en `LOW_CONTRAST`. */
test("el MCP compone conectores curvos, reporta trayectoria y ofrece pistas accionables en LOW_CONTRAST", async () => {
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    // 1. El catálogo compacto expone `curve` en connector.route, el campo `curve` y la nota detallada de chamfer/curve.
    const catalog = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["formas", "esquema"], compacto: true },
    });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const catalogData = toolData(catalog) as {
      partes: {
        formas: { styles: { notes: Record<string, { note?: string }> } };
        esquema: { schema: { layerSet: { connector: string[]; values: Record<string, string[]> } } };
      };
    };
    expect(catalogData.partes.esquema.schema.layerSet.connector).toContain("curve");
    expect(catalogData.partes.esquema.schema.layerSet.values["connector.route"]).toContain("curve");
    expect(catalogData.partes.formas.styles.notes.connector?.note).toContain("connect");

    // 2. Mide un diseño con conector curvo (arqueo exponencial), conector recto y dos casos de LOW_CONTRAST con atajo claro.
    const receta = {
      name: "Curva y contraste accionable",
      base: { type: "blank", width: 900, height: 700, color: "#2d6a5b" },
      changes: [
        {
          op: "add", kind: "graphic", name: "Curva exponencial",
          set: {
            style: "connector", color: "#e8a838", x: 100, y: 120, width: 640, height: 280,
            connector: {
              start: { x: 0, y: 1 }, end: { x: 1, y: 0 },
              thickness: 8, startCap: "dot", endCap: "arrow",
              route: "curve", bend: 0.75, curve: -0.6, dash: "dashed", outlineWidth: 3, outlineColor: "#1d1b18",
            },
          },
        },
        {
          op: "add", kind: "graphic", name: "Recta guía",
          set: {
            style: "connector", color: "#f5efe4", x: 100, y: 440, width: 400, height: 4,
            connector: { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 }, thickness: 4, route: "straight" },
          },
        },
        {
          op: "add", kind: "badge", name: "Píldora borde WCAG",
          set: {
            style: "plain", x: 80, y: 490, width: 320, height: 46,
            color: "#d95d39", ink: "#f5efe4", font: "Bricolage Grotesque", fontSize: 18, bold: true, align: "center",
            text: "UMBRAL DE TEXTO GRANDE",
          },
        },
        {
          op: "add", kind: "text", name: "Nota translúcida",
          set: {
            x: 80, y: 560, width: 520, height: 44,
            ink: "#f5efe4", opacity: 0.76, font: "Bricolage Grotesque", fontSize: 20, bold: false, align: "left",
            text: "Texto con opacidad baja sobre fondo oscuro",
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      layers: Array<{
        name: string;
        bounds: { x: number; y: number; width: number; height: number };
        connector?: {
          route: string;
          curve?: number;
          points: Array<{ x: number; y: number }>;
          controlPoints?: Array<{ x: number; y: number }>;
        };
      }>;
      warnings: Array<{
        layer: string;
        code: string;
        ratio?: number;
        minimum?: number;
        largeTextFontSize?: number;
        recommendedOpacity?: number;
        hint?: string;
      }>;
    };

    const curvedLayer = report.layers.find((entry) => entry.name === "Curva exponencial");
    expect(curvedLayer?.connector?.route).toBe("curve");
    expect(curvedLayer?.connector?.curve).toBe(-0.6);
    expect(curvedLayer?.connector?.points).toHaveLength(9);
    expect(curvedLayer?.connector?.controlPoints).toHaveLength(2);
    // El punto inicial está en (100, 400) y el final en (740, 120); con curve = -0.6 el arco se curva hacia abajo-derecha.
    expect(curvedLayer?.connector?.points[0]).toEqual({ x: 100, y: 400 });
    expect(curvedLayer?.connector?.points[8]).toEqual({ x: 740, y: 120 });
    expect(curvedLayer!.connector!.points[4].y).toBeGreaterThan(260);

    const straightLayer = report.layers.find((entry) => entry.name === "Recta guía");
    expect(straightLayer?.connector).toMatchObject({ start: { x: 100, y: 442 }, end: { x: 500, y: 442 }, thickness: 4 });
    expect(straightLayer?.connector?.points).toBeUndefined();

    const pillWarning = report.warnings.find((w) => w.code === "LOW_CONTRAST" && w.layer === "Píldora borde WCAG");
    expect(pillWarning).toMatchObject({ minimum: 4.5, largeTextFontSize: 19 });
    expect(pillWarning?.hint).toContain("19 px");

    const opacityWarning = report.warnings.find((w) => w.code === "LOW_CONTRAST" && w.layer === "Nota translúcida");
    expect(opacityWarning).toMatchObject({ minimum: 4.5, recommendedOpacity: 1 });
    expect(opacityWarning?.hint).toContain("opacidad a 1");

    // 3. Compone la receta y confirma que route: "curve" y curve: -0.6 viajan en el .qroma.
    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } })) as { png: string; qroma: string };
    dir = dirname(composed.png);
    const opened = toolData(await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } })) as unknown as TemplateDocument;
    const savedCurve = opened.layers.find((entry) => entry.name === "Curva exponencial");
    expect(savedCurve?.connector).toMatchObject({ route: "curve", bend: 0.75, curve: -0.6, dash: "dashed", outlineWidth: 3 });
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
    await client.close();
  }
});

/** Comprueba por MCP `innerMargins` en tarjetas `plain` y la operación `fit-container` (`height` y `both`). */
test("el MCP reporta innerMargins en tarjetas plain y ajusta su altura con fit-container", async () => {
  const client = await connectQroma();
  try {
    // 1. El esquema compacto expone la operación `fit-container` con sus opciones y valores permitidos.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: {
        operations: Record<string, { required: string[]; optional: string[]; values?: Record<string, string[]> }>;
      };
    };
    expect(schemaData.schema.operations["fit-container"]).toMatchObject({
      required: [],
      optional: expect.arrayContaining(["layer", "containers", "padding", "axis", "match", "align", "layers"]),
      values: {
        axis: ["height", "both"],
        match: ["height", "width", "both"],
        align: ["top", "center", "bottom"],
      },
    });

    // 2. Sin fit-container, una tarjeta alta reporta innerMargins desbalanceados (abajo >> arriba).
    const baseChanges = [
      {
        op: "add", kind: "graphic", name: "Tarjeta",
        set: {
          style: "plain", x: 72, y: 120, width: 756, height: 280, color: "#e8a838",
          design: { frameCut: 10, badgeBorderWidth: 4, badgeBorderColor: "#1d1b18" },
        },
      },
      {
        op: "add", kind: "text", name: "Etiqueta",
        set: {
          x: 108, y: 148, width: 684, height: 32,
          font: "Bricolage Grotesque", fontSize: 20, bold: true, ink: "#1d1b18",
          text: "EL CORTOCIRCUITO SOCIAL",
        },
      },
      {
        op: "add", kind: "text", name: "Texto",
        set: {
          x: 108, y: 188, width: 684, height: 140,
          font: "Bricolage Grotesque", fontSize: 24, bold: false, ink: "#1d1b18",
          text: "Dos renglones breves dentro de una tarjeta que antes tenía tres líneas.",
        },
      },
    ];

    type CardMeasured = {
      name: string;
      bounds: { x: number; y: number; width: number; height: number };
      innerMargins?: { top: number; bottom: number; left: number; right: number; recommendedHeight: number };
    };

    const beforeRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: { name: "Antes de fit-container", base: { type: "blank", width: 900, height: 600, color: "#f5efe4" }, changes: baseChanges },
      },
    });
    expect(beforeRes.isError, JSON.stringify(beforeRes.content)).not.toBe(true);
    const beforeCard = (toolData(beforeRes) as { layers: CardMeasured[] }).layers.find((entry) => entry.name === "Tarjeta");
    expect(beforeCard?.innerMargins).toBeDefined();
    expect(beforeCard!.innerMargins!.bottom - beforeCard!.innerMargins!.top).toBeGreaterThan(80);
    expect(beforeCard!.innerMargins!.recommendedHeight).toBeLessThan(210);

    // 3. Aplicar `fit-container` iguala el margen inferior al superior conservando el ancho de columna.
    const afterRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Después de fit-container",
          base: { type: "blank", width: 900, height: 600, color: "#f5efe4" },
          changes: [...baseChanges, { op: "fit-container", layer: "Tarjeta", axis: "height" }],
        },
      },
    });
    expect(afterRes.isError, JSON.stringify(afterRes.content)).not.toBe(true);
    const afterCard = (toolData(afterRes) as { layers: CardMeasured[] }).layers.find((entry) => entry.name === "Tarjeta");
    expect(afterCard?.bounds.width).toBe(756);
    expect(afterCard?.bounds.height).toBeLessThan(210);
    expect(afterCard?.innerMargins).toBeDefined();
    expect(Math.abs(afterCard!.innerMargins!.top - afterCard!.innerMargins!.bottom)).toBeLessThanOrEqual(1.5);

    // 4. Con `axis: "both"`, `padding: 28` y `layers` explícitas envuelve con 28 px en los 4 lados.
    const bothRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "fit-container ambos ejes",
          base: { type: "blank", width: 900, height: 600, color: "#f5efe4" },
          changes: [
            ...baseChanges,
            { op: "fit-container", layer: "Tarjeta", axis: "both", padding: 28, layers: ["Etiqueta", "Texto"] },
          ],
        },
      },
    });
    expect(bothRes.isError, JSON.stringify(bothRes.content)).not.toBe(true);
    const bothCard = (toolData(bothRes) as { layers: CardMeasured[] }).layers.find((entry) => entry.name === "Tarjeta");
    expect(bothCard?.innerMargins).toBeDefined();
    expect(Math.abs(bothCard!.innerMargins!.top - 28)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(bothCard!.innerMargins!.bottom - 28)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(bothCard!.innerMargins!.left - 28)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(bothCard!.innerMargins!.right - 28)).toBeLessThanOrEqual(1.5);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP el pivote de rotación en add/edit y la operación dedicada rotate (defecto center). */
test("el MCP expone pivote de giro en add/edit y la operación rotate alrededor del centro o la base", async () => {
  const client = await connectQroma();
  try {
    // 1. El esquema compacto expone la operación rotate y el campo pivot en add y edit.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: {
        operations: Record<string, { required: string[]; optional: string[]; values?: Record<string, string[]> }>;
      };
    };
    expect(schemaData.schema.operations.rotate).toBeDefined();
    expect(schemaData.schema.operations.rotate.required).toEqual(expect.arrayContaining(["layer", "angle"]));
    expect(schemaData.schema.operations.rotate.values?.pivot).toEqual(expect.arrayContaining(["center", "top-left", "bottom"]));
    expect(schemaData.schema.operations.add.optional).toContain("pivot");
    expect(schemaData.schema.operations.edit.optional).toContain("pivot");

    // 2. add con pivot: center, rotate relativo y rotate con pivot: bottom preservan el punto fijo exacto.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Pivotes de giro",
          base: { type: "blank", width: 800, height: 600, color: "#f6f0e4" },
          changes: [
            {
              op: "add", kind: "graphic", name: "Placa 90 centro", pivot: "center",
              set: { style: "plain", x: 200, y: 100, width: 120, height: 60, rotation: 90, color: "#18181b" },
            },
            {
              op: "add", kind: "graphic", name: "Placa ida y vuelta", pivot: "center",
              set: { style: "plain", x: 200, y: 260, width: 120, height: 60, rotation: 90, color: "#2563eb" },
            },
            {
              op: "rotate", layer: "Placa ida y vuelta", angle: -90, relative: true,
            },
            {
              op: "add", kind: "graphic", name: "Barra base fija",
              set: { style: "plain", x: 500, y: 200, width: 20, height: 100, color: "#be123c" },
            },
            {
              op: "rotate", layer: "Barra base fija", angle: 90, pivot: "bottom",
            },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const layers = (toolData(measured) as {
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number } }>;
    }).layers;
    // (200,100,120x60) girado 90° sobre su centro (260,130) ocupa [230..290] × [70..190].
    expect(layers.find((entry) => entry.name === "Placa 90 centro")?.bounds).toEqual({ x: 230, y: 70, width: 60, height: 120 });
    // Al girar -90° relativo sobre el centro regresa exactamente a (200,260,120x60).
    expect(layers.find((entry) => entry.name === "Placa ida y vuelta")?.bounds).toEqual({ x: 200, y: 260, width: 120, height: 60 });
    // Barra (500,200,20x100) tiene centro de base en (510,300); al girar 90° sobre su base ocupa [510..610] × [290..310].
    expect(layers.find((entry) => entry.name === "Barra base fija")?.bounds).toEqual({ x: 510, y: 290, width: 100, height: 20 });

    // 3. rotate sobre un conector rechaza con guía hacia connect.
    const badRotate = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Rotar conector",
          base: { type: "blank", width: 800, height: 600 },
          changes: [
            { op: "add", kind: "graphic", name: "Conector", set: { style: "connector", x: 100, y: 100, width: 200, height: 40, color: "#18181b" } },
            { op: "rotate", layer: "Conector", angle: 45 },
          ],
        },
      },
    });
    expect(badRotate.isError).toBe(true);
    expect(JSON.stringify(badRotate.content)).toContain("connect");
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP `style-word` con `line`, aviso `DETACHED_UNIT` con `\u00a0` en texto plano/estilizado y pista de área útil en `shoutBubble`. */
test("el MCP soporta style-word por renglón, avisa unidades separadas (DETACHED_UNIT) y documenta el área útil de shoutBubble", async () => {
  const client = await connectQroma();
  try {
    // 1. El catálogo compacto expone `line` y `note` en style-word, y el área interior útil en shoutBubble.
    const catalog = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["formas", "esquema"], compacto: true },
    });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const catalogData = toolData(catalog) as {
      partes: {
        formas: { styles: { notes: Record<string, { note?: string }> } };
        esquema: { schema: { operations: Record<string, { optional?: string[]; note?: string }> } };
      };
    };
    expect(catalogData.partes.esquema.schema.operations["style-word"]?.optional).toContain("line");
    expect(catalogData.partes.esquema.schema.operations["style-word"]?.note).toContain("line");
    expect(catalogData.partes.formas.styles.notes.shoutBubble?.note).toContain("57 %");

    // 2. style-word con `line: 0` estiliza todo el primer renglón y DETACHED_UNIT avisa cuando "80 %" se parte entre líneas.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Renglón y unidad separada",
          base: { type: "blank", width: 900, height: 700, color: "#f7f2e8" },
          changes: [
            {
              op: "add", kind: "text", name: "Tarjeta",
              set: {
                x: 80, y: 80, width: 520, height: 180,
                font: "Atkinson Hyperlegible Next", fontSize: 26, ink: "#14192b",
                text: "CUESTIÓN DE 30 MINUTOS\nSi el asteroide llega antes, cae al océano.",
                design: { leading: 1.3 },
              },
            },
            {
              op: "style-word", layer: "Tarjeta", line: 0,
              set: { bold: true, ink: "#14192b", highlight: "#e7b944" },
            },
            {
              op: "add", kind: "text", name: "Dato partido",
              set: {
                x: 80, y: 310, width: 344, height: 180,
                font: "Atkinson Hyperlegible Next", fontSize: 28, ink: "#14192b",
                text: "Esto consumió más del 80 % de toda la historia terrestre.",
                design: { leading: 1.3 },
              },
            },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: Array<{ code: string; layer: string; severity?: string; pair?: string; suggestion?: string }>;
      layers: Array<{ name: string; text?: { words?: Array<{ index: number; text: string; highlight?: string }> } }>;
    };
    const cardWords = report.layers.find((entry) => entry.name === "Tarjeta")?.text?.words ?? [];
    expect(cardWords.slice(0, 4).every((word) => word.highlight === "#e7b944")).toBe(true);
    expect(cardWords[4]?.highlight).toBeUndefined();

    const detached = report.warnings.find((w) => w.code === "DETACHED_UNIT");
    expect(detached).toMatchObject({
      code: "DETACHED_UNIT",
      layer: "Dato partido",
      severity: "info",
      pair: "80 %",
      suggestion: "80\u00a0%",
    });

    // 3. Al unir con espacio inseparable (\u00a0), incluso con style-word activo (wordTextLayout), "80\u00a0%" no se parte y DETACHED_UNIT desaparece.
    const fixed = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Unidad unida con wordStyles",
          base: { type: "blank", width: 900, height: 700, color: "#f7f2e8" },
          changes: [
            {
              op: "add", kind: "text", name: "Dato unido",
              set: {
                x: 80, y: 310, width: 344, height: 180,
                font: "Atkinson Hyperlegible Next", fontSize: 28, ink: "#14192b",
                text: "Esto consumió más del 80\u00a0% de toda la historia terrestre.",
                design: { leading: 1.3 },
              },
            },
            {
              op: "style-word", layer: "Dato unido", match: "80 %",
              set: { bold: true, ink: "#2c8c8e" },
            },
          ],
        },
      },
    });
    expect(fixed.isError, JSON.stringify(fixed.content)).not.toBe(true);
    const fixedReport = toolData(fixed) as {
      warnings: Array<{ code: string }>;
      layers: Array<{ name: string; text?: { lines: Array<{ text: string }> } }>;
    };
    expect(fixedReport.warnings.some((w) => w.code === "DETACHED_UNIT")).toBe(false);
    const joinedLines = fixedReport.layers.find((entry) => entry.name === "Dato unido")?.text?.lines ?? [];
    expect(joinedLines.some((line) => line.text.includes("80\u00a0%"))).toBe(true);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP `offsetX`/`offsetY` en `anchor`, íconos astronómicos (`planetIcon`, `cometIcon`) y aviso `WRONG_PAINT_FIELD`. */
test("el MCP soporta offsetX/offsetY en anchor, íconos astronómicos y avisa WRONG_PAINT_FIELD en gráficos", async () => {
  const client = await connectQroma();
  try {
    // 1. El catálogo compacto expone offsetX/offsetY en anchor, planetIcon/cometIcon en Infografía y nota de cometIcon.
    const catalog = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["formas", "esquema"], compacto: true },
    });
    expect(catalog.isError, JSON.stringify(catalog.content)).not.toBe(true);
    const catalogData = toolData(catalog) as {
      partes: {
        formas: { styles: { graphic: Record<string, string[]>; notes: Record<string, { note?: string }> } };
        esquema: { schema: { operations: Record<string, { optional?: string[]; note?: string }> } };
      };
    };
    expect(catalogData.partes.esquema.schema.operations.anchor?.optional).toEqual(
      expect.arrayContaining(["offsetX", "offsetY"]),
    );
    expect(catalogData.partes.formas.styles.graphic["Infografía"]).toEqual(
      expect.arrayContaining(["planetIcon", "cometIcon"]),
    );
    expect(catalogData.partes.formas.styles.notes.cometIcon?.note).toContain("abajo a la izquierda");

    // 2. Mide anchor con offsetX/offsetY sobre planetIcon/cometIcon y verifica WRONG_PAINT_FIELD en patGrain y ruleLine.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Desfase y pintura gráfica",
          base: { type: "blank", width: 900, height: 700, color: "#14192b" },
          changes: [
            {
              op: "add", kind: "graphic", name: "Grano mal pintado",
              set: { style: "patGrain", x: 0, y: 0, width: 900, height: 700, color: "#f7f2e8", opacity: 0.12 },
            },
            {
              op: "add", kind: "graphic", name: "Regla mal pintada",
              set: { style: "ruleLine", x: 80, y: 100, width: 740, height: 8, ink: "#e7b944", design: { stroke: 100 } },
            },
            {
              op: "add", kind: "graphic", name: "Planeta",
              set: { style: "planetIcon", x: 200, y: 200, width: 200, height: 150, color: "#2c8c8e" },
            },
            {
              op: "add", kind: "graphic", name: "Cometa",
              set: {
                style: "cometIcon", x: 0, y: 0, width: 100, height: 80, color: "#e7b944", ink: "#f7f2e8",
                design: { badgeBorderWidth: 4 },
              },
            },
            {
              op: "anchor", layer: "Cometa", to: "Planeta",
              side: "center", place: "inside", gap: 0, offsetX: -24, offsetY: 16,
            },
          ],
        },
      },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      warnings: Array<{ code: string; layer: string; style?: string; sentField?: string; expectedField?: string; ignoredValue?: string }>;
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number } }>;
    };

    // Planeta (200, 200, 200x150) centro (300, 275). Cometa 100x80 centrado (250, 235) + (-24, 16) = (226, 251).
    expect(report.layers.find((entry) => entry.name === "Cometa")?.bounds).toEqual({
      x: 226, y: 251, width: 100, height: 80,
    });

    const paintWarnings = report.warnings.filter((w) => w.code === "WRONG_PAINT_FIELD");
    expect(paintWarnings).toHaveLength(2);
    expect(paintWarnings[0]).toMatchObject({
      layer: "Grano mal pintado", code: "WRONG_PAINT_FIELD", style: "patGrain",
      sentField: "color", expectedField: "ink", ignoredValue: "#f7f2e8",
    });
    expect(paintWarnings[1]).toMatchObject({
      layer: "Regla mal pintada", code: "WRONG_PAINT_FIELD", style: "ruleLine",
      sentField: "ink", expectedField: "color", ignoredValue: "#e7b944",
    });
    // Cometa con borde cómic sin badgeBorderColor usa ink como respaldo de borde: no dispara falso positivo.
    expect(paintWarnings.some((w) => w.layer === "Cometa")).toBe(false);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP BUBBLE_OVERLAP, fit-container grupal (containers) y CONNECTOR_CROSSING + avoidObstacles. */
test("el MCP detecta BUBBLE_OVERLAP y CONNECTOR_CROSSING, iguala tarjetas con fit-container y despeja conectores", async () => {
  const client = await connectQroma();
  try {
    // 1. El esquema compacto expone las nuevas opciones en fit-container y connect.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: {
        operations: Record<string, { optional?: string[]; values?: Record<string, string[]> }>;
      };
    };
    expect(schemaData.schema.operations["fit-container"]?.optional).toEqual(
      expect.arrayContaining(["layer", "containers", "match", "align"]),
    );
    expect(schemaData.schema.operations.connect?.optional).toEqual(
      expect.arrayContaining(["avoidObstacles"]),
    );

    // 2. Mide un diseño con los tres casos: globo rozando garabato, dos tarjetas gemelas desiguales y conector cruzando caja.
    const baseChanges = [
      {
        op: "add", kind: "graphic", name: "Globo MCP",
        set: {
          style: "speechBubble", x: 100, y: 100, width: 260, height: 92, color: "#1f5c63",
          design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
        },
      },
      {
        op: "add", kind: "photo", name: "Garabato MCP",
        set: { x: 110, y: 162, width: 240, height: 200, assetId: "studio-garabato-monito-meditando", fit: "contain", photoZoom: 1.2 },
      },
      {
        op: "add", kind: "graphic", name: "Columna A",
        set: {
          style: "plain", x: 80, y: 440, width: 420, height: 340, color: "#ffffff",
          design: { frameCut: 14, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
        },
      },
      {
        op: "add", kind: "text", name: "Texto A",
        set: {
          x: 110, y: 470, width: 360, height: 220, fontSize: 26, ink: "#1c1b18",
          text: "Primera línea de prueba\nSegunda línea de prueba\nTercera línea de prueba\nCuarta línea de prueba",
        },
      },
      {
        op: "add", kind: "graphic", name: "Columna B",
        set: {
          style: "plain", x: 560, y: 440, width: 420, height: 340, color: "#ffffff",
          design: { frameCut: 14, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
        },
      },
      {
        op: "add", kind: "text", name: "Texto B",
        set: { x: 590, y: 470, width: 360, height: 80, fontSize: 26, ink: "#1c1b18", text: "Breve." },
      },
      { op: "add", kind: "graphic", name: "Caja 1", set: { style: "plain", x: 80, y: 900, width: 220, height: 120, color: "#ffffff" } },
      { op: "add", kind: "graphic", name: "Obstáculo", set: { style: "plain", x: 420, y: 910, width: 200, height: 110, color: "#e8b439" } },
      { op: "add", kind: "graphic", name: "Caja 2", set: { style: "plain", x: 760, y: 900, width: 220, height: 120, color: "#ffffff" } },
      {
        op: "add", kind: "graphic", name: "Conector MCP",
        set: { style: "connector", x: 300, y: 960, width: 460, height: 20, color: "#c44536", connector: { thickness: 6, route: "curve", bend: 0.5, curve: 0.45 } },
      },
      { op: "connect", layer: "Conector MCP", end: "start", to: "Caja 1", side: "bottom" },
      { op: "connect", layer: "Conector MCP", end: "end", to: "Caja 2", side: "bottom" },
    ];

    const beforeRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: { name: "Antes de mejoras", base: { type: "blank", width: 1080, height: 1350, color: "#f4ede0" }, changes: baseChanges },
      },
    });
    expect(beforeRes.isError, JSON.stringify(beforeRes.content)).not.toBe(true);
    const before = toolData(beforeRes) as {
      warnings: Array<{
        code: string; layer: string; part?: string; target?: string;
        suggestedShift?: { dx: number; dy: number };
        crossed?: string; relation?: string;
      }>;
    };

    const bubbleWarn = before.warnings.find((w) => w.code === "BUBBLE_OVERLAP" && w.layer === "Globo MCP");
    expect(bubbleWarn).toBeDefined();
    expect(bubbleWarn?.target).toBe("Garabato MCP");
    expect(bubbleWarn?.suggestedShift).toBeDefined();

    const crossingWarn = before.warnings.find((w) => w.code === "CONNECTOR_CROSSING" && w.layer === "Conector MCP");
    expect(crossingWarn).toMatchObject({ crossed: "Obstáculo", relation: "obstacle" });

    // 3. Aplica las tres correcciones nativas: desplazamiento sugerido del globo, fit-container grupal y avoidObstacles.
    const shift = bubbleWarn!.suggestedShift!;
    const afterRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Después de mejoras",
          base: { type: "blank", width: 1080, height: 1350, color: "#f4ede0" },
          changes: [
            ...baseChanges,
            { op: "edit", layer: "Globo MCP", set: { x: 100 + shift.dx, y: 100 + shift.dy } },
            { op: "fit-container", containers: ["Columna A", "Columna B"], padding: 24, match: "height", align: "top" },
            { op: "connect", layer: "Conector MCP", end: "end", to: "Caja 2", side: "bottom", avoidObstacles: true },
          ],
        },
      },
    });
    expect(afterRes.isError, JSON.stringify(afterRes.content)).not.toBe(true);
    const after = toolData(afterRes) as {
      layers: Array<{ name: string; bounds: { x: number; y: number; width: number; height: number } }>;
      warnings: Array<{ code: string; layer: string }>;
    };

    expect(after.warnings.some((w) => w.code === "BUBBLE_OVERLAP")).toBe(false);
    expect(after.warnings.some((w) => w.code === "CONNECTOR_CROSSING")).toBe(false);
    expect(after.warnings.some((w) => w.code === "CONTAINER_EMPTY_SPACE")).toBe(false);

    const colA = after.layers.find((entry) => entry.name === "Columna A")!;
    const colB = after.layers.find((entry) => entry.name === "Columna B")!;
    expect(colA.bounds.height).toBe(colB.bounds.height);
    expect(colA.bounds.height).toBeLessThan(340);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP el presupuesto ligero del catálogo compacto y los filtros `limite` y `operaciones`. */
test("el MCP optimiza el catálogo compacto bajo 15 KB y admite limite en fotos y operaciones en esquema", async () => {
  const client = await connectQroma();
  try {
    // 1. Consulta combinada de 4 secciones (76 garabatos + formas + fuentes + esquema) se mantiene compacta bajo 25 KB.
    const fourParts = await client.callTool({
      name: "qroma_catalogo",
      arguments: { partes: ["fotos", "formas", "fuentes", "esquema"], categoria: "garabatos", compacto: true },
    });
    expect(fourParts.isError, JSON.stringify(fourParts.content)).not.toBe(true);
    const fourBytes = Buffer.byteLength((fourParts.content[0] as { text?: string })?.text ?? "", "utf8");
    expect(fourBytes).toBeLessThan(25000);

    // 2. limite en fotos recorta el arreglo e informa total y truncated; omite facing="front" y conserva left/right.
    const limited = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "fotos", categoria: "garabatos", limite: 12, compacto: true },
    });
    expect(limited.isError, JSON.stringify(limited.content)).not.toBe(true);
    const limitedData = toolData(limited) as {
      total?: number; truncated?: boolean;
      images: Array<{ id: string; facing?: string; tags?: string[] }>;
    };
    expect(limitedData.images).toHaveLength(12);
    expect(limitedData.total).toBe(76);
    expect(limitedData.truncated).toBe(true);
    expect(limitedData.images.every((img) => img.facing !== "front")).toBe(true);
    // Con <= 20 fotos sí conserva tags para ayudar a elegir sin buscar.
    expect(limitedData.images[0]?.tags?.length).toBeGreaterThanOrEqual(3);

    // 3. operaciones en esquema reduce drásticamente el JSON y omite layerSet si no incluye add ni edit.
    const [fullCompactSchema, filteredSchema] = await Promise.all([
      client.callTool({ name: "qroma_catalogo", arguments: { parte: "esquema", compacto: true } }),
      client.callTool({
        name: "qroma_catalogo",
        arguments: { parte: "esquema", compacto: true, operaciones: ["fit-container", "connect"] },
      }),
    ]);
    expect(fullCompactSchema.isError, JSON.stringify(fullCompactSchema.content)).not.toBe(true);
    expect(filteredSchema.isError, JSON.stringify(filteredSchema.content)).not.toBe(true);
    const fullSchemaBytes = Buffer.byteLength((fullCompactSchema.content[0] as { text?: string })?.text ?? "", "utf8");
    const filteredSchemaBytes = Buffer.byteLength((filteredSchema.content[0] as { text?: string })?.text ?? "", "utf8");
    expect(filteredSchemaBytes).toBeLessThan(fullSchemaBytes * 0.35);

    const filteredData = toolData(filteredSchema) as {
      schema: { operations: Record<string, unknown>; layerSet?: unknown };
    };
    expect(Object.keys(filteredData.schema.operations)).toEqual(["fit-container", "connect"]);
    expect(filteredData.schema.layerSet).toBeUndefined();

    // 3b. operaciones también filtra el JSON Schema completo (compacto: false) resolviendo $defs/$ref y podando huérfanos.
    const [fullRawSchema, filteredRawSchema] = await Promise.all([
      client.callTool({ name: "qroma_catalogo", arguments: { parte: "esquema", compacto: false } }),
      client.callTool({
        name: "qroma_catalogo",
        arguments: { parte: "esquema", compacto: false, operaciones: ["fit-container", "connect"] },
      }),
    ]);
    expect(fullRawSchema.isError, JSON.stringify(fullRawSchema.content)).not.toBe(true);
    expect(filteredRawSchema.isError, JSON.stringify(filteredRawSchema.content)).not.toBe(true);
    const fullRawBytes = Buffer.byteLength((fullRawSchema.content[0] as { text?: string })?.text ?? "", "utf8");
    const filteredRawBytes = Buffer.byteLength((filteredRawSchema.content[0] as { text?: string })?.text ?? "", "utf8");
    expect(filteredRawBytes).toBeLessThan(fullRawBytes * 0.45);
    const filteredRawData = toolData(filteredRawSchema) as {
      schema: {
        properties: { changes: { items: { $ref?: string; oneOf?: unknown[]; anyOf?: unknown[] } } };
        $defs?: Record<string, { oneOf?: unknown[]; anyOf?: unknown[] }>;
      };
    };
    const rawItems = filteredRawData.schema.properties.changes.items;
    const rawUnion = rawItems.$ref
      ? filteredRawData.schema.$defs?.[rawItems.$ref.slice("#/$defs/".length)]
      : rawItems;
    expect(rawUnion?.oneOf ?? rawUnion?.anyOf).toHaveLength(2);

    // 4. Rechaza operaciones desconocidas (en compacto y en completo) y filtros mal combinados con mensaje claro.
    const badOp = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true, operaciones: ["no-existe"] },
    });
    expect(badOp.isError).toBe(true);
    const badRawOp = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: false, operaciones: ["no-existe"] },
    });
    expect(badRawOp.isError).toBe(true);
    const badLimit = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "formas", limite: 5 },
    });
    expect(badLimit.isError).toBe(true);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP las subzonas de boleto, el texto decorativo de fondo y los callouts interiores en conectores. */
test("MCP qroma_medir soporta contentZones en boleto, texto decorativo sin falsos avisos y callout interior con avoidObstacles", async () => {
  const client = await connectQroma();
  try {
    const receta = {
      name: "Demo 3 mejoras motor",
      base: { type: "blank", width: 1080, height: 1350, color: "#0b1628" },
      changes: [
        // 1. Texto monumental de fondo marcado como decorative: sangra fuera de safeArea, bajo contraste y queda detrás de la foto.
        {
          op: "add",
          kind: "text",
          name: "Marca de agua",
          set: {
            x: 10, y: 310, width: 1060, height: 260, text: "AURA X", font: "Barlow Condensed",
            fontSize: 220, bold: true, align: "center", ink: "#1e3a8a", opacity: 0.45, decorative: true,
          },
        },
        // Trama técnica decorativa detrás de la foto (no debe disparar CONNECTOR_CROSSING).
        {
          op: "add",
          kind: "graphic",
          name: "Mira tecnica",
          set: { x: 240, y: 380, width: 600, height: 420, style: "techScope", ink: "#38d9a9", opacity: 0.2 },
        },
        {
          op: "add",
          kind: "photo",
          name: "Placa base",
          set: { x: 220, y: 460, width: 640, height: 320, assetId: "studio-tarjeta-madre-laptop", fit: "contain" },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Nodo CPU",
          set: { x: 580, y: 170, width: 380, height: 100, style: "plain", color: "#132440" },
        },
        {
          op: "add",
          kind: "text",
          name: "Texto CPU",
          set: { x: 604, y: 196, width: 332, height: 48, text: "NÚCLEO CPU · 15 W", font: "IBM Plex Mono", fontSize: 20, bold: true, ink: "#f1f5f9" },
        },
        // Obstáculo intermedio entre el borde inferior de Nodo CPU y el centro de la placa.
        {
          op: "add",
          kind: "graphic",
          name: "Chip auxiliar",
          set: { x: 640, y: 300, width: 220, height: 60, style: "plain", color: "#1e3a8a" },
        },
        // Callout fijado al borde inferior de Nodo CPU y al punto interior (0.52, 0.44) de la placa con avoidObstacles: true.
        {
          op: "add",
          kind: "graphic",
          name: "Callout CPU",
          set: {
            x: 500, y: 270, width: 240, height: 240, style: "connector", color: "#38d9a9",
            connector: { route: "straight", thickness: 3, startCap: "dot", endCap: "dot" },
          },
        },
        { op: "connect", layer: "Callout CPU", end: "start", to: "Nodo CPU", side: "bottom", gap: 4 },
        { op: "connect", layer: "Callout CPU", end: "end", to: "Placa base", x: 0.52, y: 0.44, avoidObstacles: true },
        // 2. Banda de fondo inferior de borde a borde (no debe disparar CONTAINER_EMPTY_SPACE).
        {
          op: "add",
          kind: "graphic",
          name: "Banda inferior",
          set: { x: 0, y: 1120, width: 1080, height: 230, style: "plain", color: "#132440" },
        },
        // 3. Boleto con zonas seguras main y stub + anclaje directo al talón (zone: "stub").
        {
          op: "add",
          kind: "graphic",
          name: "Boleto pase",
          set: {
            x: 90, y: 860, width: 900, height: 230, style: "ticket", color: "#f8fafc",
            design: { badgeBorderWidth: 4, badgeBorderColor: "#38d9a9" },
          },
        },
        {
          op: "add",
          kind: "text",
          name: "Folio pase",
          set: { x: 100, y: 100, width: 120, height: 90, text: "PASE\n#042", font: "Oxanium", fontSize: 30, bold: true, align: "center", ink: "#0b1628" },
        },
        { op: "anchor", layer: "Folio pase", to: "Boleto pase", place: "inside", zone: "stub", side: "center", gap: 6, fit: true },
        {
          op: "add",
          kind: "text",
          name: "Pie banda",
          set: { x: 80, y: 1230, width: 920, height: 36, text: "ESPECIFICACIÓN TÉCNICA · 2026", font: "IBM Plex Mono", fontSize: 19, bold: true, align: "center", ink: "#f1f5f9" },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const data = toolData(measured) as {
      warnings: Array<{ code: string; layer: string }>;
      layers: Array<{
        name: string;
        decorative?: boolean;
        bounds: { x: number; y: number; width: number; height: number };
        contentZones?: { main?: { x: number; width: number }; stub?: { x: number; width: number } };
        connector?: { end: { x: number; y: number } };
      }>;
    };

    // Ninguno de los 3 falsos avisos debe aparecer: 0 avisos en toda la receta.
    expect(data.warnings).toEqual([]);

    // La capa decorativa se identifica en el informe.
    const watermarkLayer = data.layers.find((entry) => entry.name === "Marca de agua");
    expect(watermarkLayer?.decorative).toBe(true);

    // El boleto reporta contentZones (main y stub) y el folio anclado vive exactamente dentro del talón.
    const ticketLayer = data.layers.find((entry) => entry.name === "Boleto pase");
    const folioLayer = data.layers.find((entry) => entry.name === "Folio pase");
    expect(ticketLayer?.contentZones?.main).toBeTruthy();
    expect(ticketLayer?.contentZones?.stub).toBeTruthy();
    expect(folioLayer!.bounds.x).toBeGreaterThanOrEqual(ticketLayer!.contentZones!.stub!.x);
    expect(folioLayer!.bounds.x + folioLayer!.bounds.width).toBeLessThanOrEqual(
      ticketLayer!.contentZones!.stub!.x + ticketLayer!.contentZones!.stub!.width + 0.5,
    );

    // El callout conservó su punto interior exacto en Placa base (220 + 0.52*640 = 552.8, 460 + 0.44*320 = 600.8).
    const calloutLayer = data.layers.find((entry) => entry.name === "Callout CPU");
    expect(calloutLayer?.connector?.end.x).toBeCloseTo(220 + 0.52 * 640, 1);
    expect(calloutLayer?.connector?.end.y).toBeCloseTo(460 + 0.44 * 320, 1);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP que anchor soporta match, line y fitWidth al píxel exacto para subrayados y resaltadores. */
test("MCP anchor soporta match, line y fitWidth al píxel exacto de palabras y renglones", async () => {
  const client = await connectQroma();
  try {
    const receta = {
      name: "Anclaje pinceladas frase",
      base: { type: "blank", width: 1080, height: 1350, color: "#f5efe4" },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Resaltador palabra",
          set: { x: 100, y: 100, width: 120, height: 52, style: "highlighter", color: "#d8a444", opacity: 0.48 },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Subrayado renglon",
          set: { x: 100, y: 500, width: 120, height: 22, style: "underline", color: "#9e3b2e", opacity: 0.85 },
        },
        {
          op: "add",
          kind: "text",
          name: "Titular",
          set: {
            x: 80, y: 140, width: 920, height: 210,
            text: "El arte lento\nde las mañanas",
            font: "Fraunces", fontSize: 84, bold: true, align: "left", ink: "#1f1b18",
          },
        },
        // Resaltador centrado detrás de «mañanas» con el ancho exacto de esa palabra y conservando su alto (52 px).
        {
          op: "anchor",
          layer: "Resaltador palabra",
          to: "Titular",
          match: "mañanas",
          place: "inside",
          side: "center",
          gap: 0,
          fitWidth: true,
        },
        // Subrayado debajo del renglón 1 («de las mañanas») con 4 px de separación y ancho exacto del renglón.
        {
          op: "anchor",
          layer: "Subrayado renglon",
          to: "Titular",
          line: 1,
          place: "outside",
          side: "bottom",
          gap: 4,
          fitWidth: true,
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const data = toolData(measured) as {
      warnings: Array<{ code: string }>;
      layers: Array<{
        name: string;
        bounds: { x: number; y: number; width: number; height: number };
        text?: { words: Array<{ index: number; text: string; line: number; x: number; y: number; width: number; height: number }> };
      }>;
    };

    expect(data.warnings).toEqual([]);
    const title = data.layers.find((entry) => entry.name === "Titular")!;
    const highlight = data.layers.find((entry) => entry.name === "Resaltador palabra")!;
    const underline = data.layers.find((entry) => entry.name === "Subrayado renglon")!;
    const words = title.text!.words;
    const mananas = words.find((w) => w.text === "mañanas")!;
    const line1Words = words.filter((w) => w.line === 1);
    const line1Left = Math.min(...line1Words.map((w) => w.x));
    const line1Right = Math.max(...line1Words.map((w) => w.x + w.width));
    const line1Bottom = Math.max(...line1Words.map((w) => w.y + w.height));

    // El resaltador calza exacto en X y ancho con «mañanas», conservando su altura propia de 52 px.
    expect(highlight.bounds.x).toBeCloseTo(mananas.x, 1);
    expect(highlight.bounds.width).toBeCloseTo(mananas.width, 1);
    expect(highlight.bounds.height).toBeCloseTo(52, 1);

    // El subrayado calza exacto con el renglón 1 («de las mañanas») y queda 4 px por debajo.
    expect(underline.bounds.x).toBeCloseTo(line1Left, 1);
    expect(underline.bounds.width).toBeCloseTo(line1Right - line1Left, 1);
    expect(underline.bounds.y).toBeCloseTo(line1Bottom + 4, 1);
    expect(underline.bounds.height).toBeCloseTo(22, 1);

    // Rechaza frase inexistente con un error claro.
    const missingMatch = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          ...receta,
          changes: [
            ...receta.changes.slice(0, 3),
            { op: "anchor", layer: "Subrayado renglon", to: "Titular", match: "no existe", side: "bottom", gap: 4, fitWidth: true },
          ],
        },
      },
    });
    expect(missingMatch.isError).toBe(true);
  } finally {
    await client.close();
  }
});

/** Comprueba por MCP sombra de silueta en PNG, degradado en texto (con contraste WCAG) y blur gaussiano en formas. */
test("el MCP renderiza sombra de silueta en PNG, degradado en texto y desenfoque en formas", async ({ page }) => {
  test.setTimeout(120000);
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Acabados MCP",
      base: { type: "blank", width: 900, height: 900, color: "#0f172a" },
      changes: [
        // 1. Forma circular con desenfoque gaussiano (48 px) para crear un halo suave.
        {
          op: "add",
          kind: "graphic",
          name: "Halo difuso",
          set: {
            style: "circle", x: 100, y: 100, width: 200, height: 200, color: "#38bdf8",
            design: { blur: 48 },
          },
        },
        // 2. Titular con degradado lineal de alto contraste sobre fondo oscuro.
        {
          op: "add",
          kind: "text",
          name: "Titular degradado",
          set: {
            x: 80, y: 360, width: 740, height: 140,
            text: "ENERGÍA SOLAR", font: "Barlow Condensed", fontSize: 96, bold: true, align: "center", ink: "#f8fafc",
            design: { gradientFill: true, endColor: "#38bdf8", angle: 0 },
          },
        },
        // 3. Recorte PNG transparente con sombra proyectada de silueta desplazada hacia abajo-derecha.
        {
          op: "add",
          kind: "photo",
          name: "Taza con sombra",
          set: {
            x: 520, y: 520, width: 260, height: 260, assetId: "studio-taza-cafe", fit: "contain",
            design: {
              photoShadowOpacity: 0.85,
              photoShadowColor: "#f43f5e",
              photoShadowBlur: 18,
              photoShadowOffsetX: 28,
              photoShadowOffsetY: 28,
            },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const measuredData = toolData(measured) as { warnings: Array<{ code: string }> };
    expect(measuredData.warnings).toEqual([]);

    // Un degradado de texto que termina en color casi igual al fondo debe disparar LOW_CONTRAST en qroma_medir.
    const badGradientMeasured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Degradado bajo contraste",
          base: { type: "blank", width: 800, height: 400, color: "#0f172a" },
          changes: [
            {
              op: "add",
              kind: "text",
              name: "Texto ilegible",
              set: {
                x: 80, y: 120, width: 640, height: 140,
                text: "BLANCO A INVISIBLE", font: "Barlow Condensed", fontSize: 76, bold: true, align: "center",
                ink: "#ffffff",
                design: { gradientFill: true, endColor: "#0f172a", angle: 0 },
              },
            },
          ],
        },
      },
    });
    expect(badGradientMeasured.isError, JSON.stringify(badGradientMeasured.content)).not.toBe(true);
    const badWarnings = (toolData(badGradientMeasured) as { warnings: Array<{ code: string; layer: string }> }).warnings;
    expect(badWarnings.some((warning) => warning.code === "LOW_CONTRAST" && warning.layer === "Texto ilegible")).toBe(true);

    // Exporta la receta con efectos y una versión control sin blur ni sombra para verificar los píxeles reales en el PNG.
    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } }));
    const control = toolData(await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          ...receta,
          name: "Control sin efectos",
          changes: [
            { op: "add", kind: "graphic", name: "Halo difuso", set: { style: "circle", x: 100, y: 100, width: 200, height: 200, color: "#38bdf8" } },
            {
              op: "add", kind: "text", name: "Titular degradado",
              set: {
                x: 80, y: 360, width: 740, height: 140,
                text: "ENERGÍA SOLAR", font: "Barlow Condensed", fontSize: 96, bold: true, align: "center", ink: "#f8fafc",
              },
            },
            { op: "add", kind: "photo", name: "Taza con sombra", set: { x: 520, y: 520, width: 260, height: 260, assetId: "studio-taza-cafe", fit: "contain" } },
          ],
        },
      },
    }));
    if (typeof composed.png !== "string" || typeof composed.qroma !== "string" || typeof control.png !== "string") {
      throw Error("Faltaron los archivos exportados de Acabados MCP.");
    }
    dirs.push(dirname(composed.qroma), dirname(control.png));

    const fxB64 = (await readFile(composed.png)).toString("base64");
    const ctrlB64 = (await readFile(control.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const metrics = await page.evaluate(async ([fx, ctrl]) => {
      async function loadImageData(b64: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx;
      }
      const fxCtx = await loadImageData(fx);
      const ctrlCtx = await loadImageData(ctrl);
      const regionDiff = (x: number, y: number, w: number, h: number) => {
        const a = fxCtx.getImageData(x, y, w, h).data;
        const b = ctrlCtx.getImageData(x, y, w, h).data;
        let diff = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 20) diff += 1;
        }
        return diff;
      };
      // 1. Halo del círculo difuminado desborda por fuera de x=300..360 (el control sólido ahí es puro fondo #0f172a).
      const blurHaloPixels = regionDiff(305, 140, 60, 120);
      // 2. El tramo derecho del titular degradado cambia de blanco (#f8fafc) hacia celeste (#38bdf8).
      const gradientTextPixels = regionDiff(460, 360, 320, 140);
      // 3. La sombra proyectada rojiza (#f43f5e) aparece fuera del borde inferior derecho de la taza.
      const shadowPixels = regionDiff(660, 740, 140, 80);
      return { blurHaloPixels, gradientTextPixels, shadowPixels };
    }, [fxB64, ctrlB64]);

    expect(metrics.blurHaloPixels).toBeGreaterThan(500);
    expect(metrics.gradientTextPixels).toBeGreaterThan(200);
    expect(metrics.shadowPixels).toBeGreaterThan(200);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba por MCP vidrio esmerilado real, texto como máscara (recto y curvo) y gráficas paramétricas con píxeles reales. */
test("el MCP renderiza vidrio esmerilado, texto como máscara y gráficas paramétricas barChart/sparkline", async ({ page }) => {
  test.setTimeout(120000);
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Bloque 2 MCP",
      base: { type: "blank", width: 1000, height: 1000, color: "#0b1120" },
      changes: [
        // 1. Franja roja nítida detrás de una tarjeta de vidrio esmerilado (backdropBlur: 28).
        {
          op: "add", kind: "graphic", name: "Franja nítida",
          set: { style: "plain", x: 180, y: 40, width: 120, height: 280, color: "#f43f5e" },
        },
        {
          op: "add", kind: "graphic", name: "Tarjeta cristal",
          set: {
            style: "plain", x: 60, y: 70, width: 380, height: 220, color: "#ffffff", opacity: 0.22,
            design: { frameCut: 24, backdropBlur: 28, badgeBorderWidth: 2, badgeBorderColor: "#ffffff" },
          },
        },
        {
          op: "add", kind: "badge", name: "Badge cristal",
          set: {
            style: "badgeSquare", x: 80, y: 310, width: 260, height: 56, color: "#ffffff", ink: "#ffffff", opacity: 0.25,
            text: "VIDRIO REAL", font: "Inter Variable", fontSize: 20, bold: true,
            design: { backdropBlur: 18, badgeBorderWidth: 2, badgeBorderColor: "#ffffff" },
          },
        },
        // 2. Máscara tipográfica recta (texto oculto + relleno degradado recortado en las letras).
        {
          op: "add", kind: "text", name: "Máscara recta",
          set: {
            x: 480, y: 70, width: 460, height: 150, visible: false,
            text: "QROMA", font: "Anton", fontSize: 132, bold: true, align: "center", ink: "#ffffff",
          },
        },
        {
          op: "add", kind: "graphic", name: "Relleno máscara recta",
          set: {
            style: "plain", x: 470, y: 60, width: 480, height: 170, color: "#38bdf8",
            design: { gradientFill: true, endColor: "#f43f5e", angle: 0 },
            clipTo: "Máscara recta",
          },
        },
        // 3. Máscara tipográfica curva (texto con textCurve + relleno recortado en el arco).
        {
          op: "add", kind: "text", name: "Máscara curva",
          set: {
            x: 480, y: 230, width: 460, height: 140, visible: false,
            text: "ESTUDIO", font: "Anton", fontSize: 82, bold: true, align: "center", ink: "#ffffff",
            design: { textCurve: 24 },
          },
        },
        {
          op: "add", kind: "graphic", name: "Relleno máscara curva",
          set: {
            style: "plain", x: 470, y: 220, width: 480, height: 160, color: "#22c55e",
            clipTo: "Máscara curva",
          },
        },
        // 4. Gráfica de barras paramétrica con datos reales y barra destacada.
        {
          op: "add", kind: "graphic", name: "Barras ventas",
          set: {
            style: "barChart", x: 60, y: 440, width: 420, height: 280, color: "#38bdf8",
            design: {
              chartValues: [20, 48, 96, 62, 78],
              chartHighlightIndex: 2,
              endColor: "#f43f5e",
              trackColor: "#334155",
              frameCut: 18,
            },
          },
        },
        // 5. Gráfica de tendencia (sparkline) suave con área y punto destacado.
        {
          op: "add", kind: "graphic", name: "Curva crecimiento",
          set: {
            style: "sparkline", x: 520, y: 440, width: 420, height: 280, color: "#22c55e",
            design: {
              chartValues: [15, 34, 28, 60, 52, 92],
              chartShowArea: true,
              chartShowDots: true,
              chartSmooth: true,
              chartHighlightIndex: 5,
              endColor: "#f59e0b",
              stroke: 120,
            },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const measuredWarnings = (toolData(measured) as { warnings: Array<{ code: string }> }).warnings;
    // Las capas recortadas en máscaras de texto no deben disparar falsos avisos TEXT_COVERED ni LOW_CONTRAST.
    expect(measuredWarnings.some((warning) => warning.code === "TEXT_COVERED" || warning.code === "LOW_CONTRAST")).toBe(false);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } }));
    const control = toolData(await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          ...receta,
          name: "Control bloque 2",
          changes: [
            { op: "add", kind: "graphic", name: "Franja nítida", set: { style: "plain", x: 180, y: 40, width: 120, height: 280, color: "#f43f5e" } },
            {
              op: "add", kind: "graphic", name: "Tarjeta cristal",
              set: { style: "plain", x: 60, y: 70, width: 380, height: 220, color: "#ffffff", opacity: 0.22, design: { frameCut: 24 } },
            },
            {
              op: "add", kind: "graphic", name: "Barras ventas",
              set: { style: "barChart", x: 60, y: 440, width: 420, height: 280, color: "#38bdf8", design: { chartValues: [90, 80, 20, 30, 15] } },
            },
            {
              op: "add", kind: "graphic", name: "Curva crecimiento",
              set: { style: "sparkline", x: 520, y: 440, width: 420, height: 280, color: "#22c55e", design: { chartValues: [90, 70, 50, 30, 20, 10] } },
            },
          ],
        },
      },
    }));

    if (typeof composed.png !== "string" || typeof composed.qroma !== "string" || typeof control.png !== "string") {
      throw Error("Faltaron los archivos exportados de Bloque 2 MCP.");
    }
    dirs.push(dirname(composed.qroma), dirname(control.png));

    // Valida ida y vuelta completa del .qroma con qroma_abrir.
    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } });
    expect(opened.isError, JSON.stringify(opened.content)).not.toBe(true);
    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    expect(savedDoc.layers.find((entry) => entry.name === "Tarjeta cristal")?.design?.backdropBlur).toBe(28);
    expect(savedDoc.layers.find((entry) => entry.name === "Barras ventas")?.design?.chartValues).toEqual([20, 48, 96, 62, 78]);

    const fxB64 = (await readFile(composed.png)).toString("base64");
    const ctrlB64 = (await readFile(control.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const metrics = await page.evaluate(async ([fx, ctrl]) => {
      async function loadCtx(b64: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx;
      }
      const fxCtx = await loadCtx(fx);
      const ctrlCtx = await loadCtx(ctrl);
      const regionDiff = (x: number, y: number, w: number, h: number) => {
        const a = fxCtx.getImageData(x, y, w, h).data;
        const b = ctrlCtx.getImageData(x, y, w, h).data;
        let diff = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 20) diff += 1;
        }
        return diff;
      };
      // 1. Vidrio esmerilado: al cruzar el borde x=180 de la franja roja dentro de la tarjeta (y=180),
      //    sin blur hay un salto brusco de rojo (>140); con backdropBlur: 28 el salto por píxel es suave (<35).
      const maxRedJump = (ctx: CanvasRenderingContext2D) => {
        const row = ctx.getImageData(150, 180, 60, 1).data;
        let maxJump = 0;
        for (let x = 1; x < 60; x += 1) {
          maxJump = Math.max(maxJump, Math.abs(row[x * 4] - row[(x - 1) * 4]));
        }
        return maxJump;
      };
      const glassMaxJump = maxRedJump(fxCtx);
      const controlMaxJump = maxRedJump(ctrlCtx);

      // 2. Máscara tipográfica recta: tiene píxeles de relleno coloreado dentro de QROMA y mantiene fondo puro en la esquina exterior.
      const straightPixels = fxCtx.getImageData(480, 70, 460, 150).data;
      let straightColored = 0;
      let straightBackground = 0;
      for (let i = 0; i < straightPixels.length; i += 4) {
        if (straightPixels[i] + straightPixels[i + 1] + straightPixels[i + 2] > 180) straightColored += 1;
        else if (straightPixels[i] < 20 && straightPixels[i + 1] < 25 && straightPixels[i + 2] < 45) straightBackground += 1;
      }
      // 3. Máscara tipográfica curva: píxeles verdes dentro del texto curvo "ESTUDIO" y fondo oscuro fuera.
      const curvedPixels = fxCtx.getImageData(480, 230, 460, 140).data;
      let curvedGreen = 0;
      let curvedBackground = 0;
      for (let i = 0; i < curvedPixels.length; i += 4) {
        if (curvedPixels[i + 1] > 150 && curvedPixels[i] < 80) curvedGreen += 1;
        else if (curvedPixels[i] < 20 && curvedPixels[i + 1] < 25 && curvedPixels[i + 2] < 45) curvedBackground += 1;
      }
      // 4. Gráficas paramétricas: cambiar chartValues produce grandes diferencias de píxeles en barras y sparkline.
      const barDiff = regionDiff(60, 440, 420, 280);
      const sparkDiff = regionDiff(520, 440, 420, 280);
      return { glassMaxJump, controlMaxJump, straightColored, straightBackground, curvedGreen, curvedBackground, barDiff, sparkDiff };
    }, [fxB64, ctrlB64]);

    expect(metrics.controlMaxJump).toBeGreaterThan(100);
    expect(metrics.glassMaxJump).toBeLessThan(35);
    expect(metrics.straightColored).toBeGreaterThan(4000);
    expect(metrics.straightBackground).toBeGreaterThan(10000);
    expect(metrics.curvedGreen).toBeGreaterThan(1500);
    expect(metrics.curvedBackground).toBeGreaterThan(15000);
    expect(metrics.barDiff).toBeGreaterThan(5000);
    expect(metrics.sparkDiff).toBeGreaterThan(3000);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

/** Comprueba por MCP duotono, fade alfa y blur en fotos, gráfica donutChart y texto hueco con píxeles reales. */
test("el MCP renderiza duotono, desvanecimiento y blur en fotos, gráfica donutChart y texto hueco", async ({ page }) => {
  test.setTimeout(120000);
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Bloque 3 MCP",
      base: { type: "blank", width: 1000, height: 1000, color: "#0b1120" },
      changes: [
        // 1. Foto en modo cover con duotono cyan/noche, desvanecimiento inferior y blur suave.
        {
          op: "add", kind: "photo", name: "Foto duotono fade",
          set: {
            x: 60, y: 60, width: 400, height: 360, assetId: "studio-taza-cafe", fit: "cover",
            design: {
              photoFilter: "duotone",
              photoOverlayColor: "#0f172a",
              endColor: "#38bdf8",
              photoFadeSide: "bottom",
              photoFadeAmount: 65,
              blur: 8,
            },
          },
        },
        // 2. Gráfica de dona paramétrica con 4 sectores y sector destacado separado.
        {
          op: "add", kind: "graphic", name: "Dona datos",
          set: {
            style: "donutChart", x: 540, y: 60, width: 380, height: 380, color: "#38bdf8",
            design: {
              chartValues: [45, 25, 20, 10],
              chartHighlightIndex: 0,
              endColor: "#f43f5e",
              trackColor: "#334155",
              arcThickness: 38,
            },
          },
        },
        // 3. Texto hueco recto (solo contorno) y texto hueco curvo.
        {
          op: "add", kind: "text", name: "Titular hueco",
          set: {
            x: 60, y: 520, width: 880, height: 180,
            text: "IMPACTO", font: "Anton", fontSize: 150, bold: true, align: "center", ink: "#38bdf8",
            design: { textHollow: true, textOutlineWidth: 4 },
          },
        },
        {
          op: "add", kind: "text", name: "Curvo hueco",
          set: {
            x: 100, y: 740, width: 800, height: 140,
            text: "SOLO CONTORNO", font: "Barlow Condensed", fontSize: 78, bold: true, align: "center", ink: "#f43f5e",
            design: { textHollow: true, textOutlineWidth: 3, textCurve: 20 },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const measuredWarnings = (toolData(measured) as { warnings: Array<{ code: string }> }).warnings;
    expect(measuredWarnings).toEqual([]);

    const composed = toolData(await client.callTool({ name: "qroma_componer", arguments: { receta } }));
    const control = toolData(await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          ...receta,
          name: "Control bloque 3",
          changes: [
            { op: "add", kind: "photo", name: "Foto duotono fade", set: { x: 60, y: 60, width: 400, height: 360, assetId: "studio-taza-cafe", fit: "cover" } },
            {
              op: "add", kind: "text", name: "Titular hueco",
              set: { x: 60, y: 520, width: 880, height: 180, text: "IMPACTO", font: "Anton", fontSize: 150, bold: true, align: "center", ink: "#38bdf8" },
            },
          ],
        },
      },
    }));

    if (typeof composed.png !== "string" || typeof composed.qroma !== "string" || typeof control.png !== "string") {
      throw Error("Faltaron los archivos exportados de Bloque 3 MCP.");
    }
    dirs.push(dirname(composed.qroma), dirname(control.png));

    const opened = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } });
    expect(opened.isError, JSON.stringify(opened.content)).not.toBe(true);
    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    expect(savedDoc.layers.find((entry) => entry.name === "Foto duotono fade")?.design?.photoFilter).toBe("duotone");
    expect(savedDoc.layers.find((entry) => entry.name === "Dona datos")?.design?.chartValues).toEqual([45, 25, 20, 10]);
    expect(savedDoc.layers.find((entry) => entry.name === "Titular hueco")?.design?.textHollow).toBe(true);

    const fxB64 = (await readFile(composed.png)).toString("base64");
    const ctrlB64 = (await readFile(control.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const metrics = await page.evaluate(async ([fx, ctrl]) => {
      async function loadCtx(b64: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx;
      }
      const fxCtx = await loadCtx(fx);
      const ctrlCtx = await loadCtx(ctrl);
      // 1. Duotono cyan (#38bdf8): en la parte superior de la foto, el azul supera claramente al rojo (al contrario del café cálido).
      const topPhoto = fxCtx.getImageData(120, 100, 260, 80).data;
      let blueSum = 0;
      let redSum = 0;
      for (let i = 0; i < topPhoto.length; i += 4) {
        redSum += topPhoto[i];
        blueSum += topPhoto[i + 2];
      }
      // 2. Desvanecimiento inferior: la última fila visible de la foto (y=417) prácticamente iguala al fondo #0b1120.
      const bottomRow = fxCtx.getImageData(100, 417, 300, 1).data;
      let bottomDiffFromBg = 0;
      for (let i = 0; i < bottomRow.length; i += 4) {
        bottomDiffFromBg += Math.abs(bottomRow[i] - 11) + Math.abs(bottomRow[i + 1] - 17) + Math.abs(bottomRow[i + 2] - 32);
      }
      const avgBottomDiff = bottomDiffFromBg / 300;
      // 3. Dona: el centro (730, 250) queda hueco con fondo oscuro, mientras el anillo alrededor tiene píxeles coral y cyan.
      const center = Array.from(fxCtx.getImageData(730, 250, 1, 1).data);
      const ringData = fxCtx.getImageData(560, 80, 340, 340).data;
      let coralRing = 0;
      let cyanRing = 0;
      for (let i = 0; i < ringData.length; i += 4) {
        if (ringData[i] > 200 && ringData[i + 1] < 100) coralRing += 1;
        if (ringData[i + 2] > 180 && ringData[i] < 100) cyanRing += 1;
      }
      // 4. Texto hueco: tiene muchos menos píxeles cyan que el texto relleno del control (solo trazo, interior vacío).
      const countCyan = (ctx: CanvasRenderingContext2D) => {
        const d = ctx.getImageData(100, 520, 800, 180).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 2] > 180 && d[i] < 120) n += 1;
        }
        return n;
      };
      const hollowCyan = countCyan(fxCtx);
      const solidCyan = countCyan(ctrlCtx);
      return { blueSum, redSum, avgBottomDiff, center, coralRing, cyanRing, hollowCyan, solidCyan };
    }, [fxB64, ctrlB64]);

    expect(metrics.blueSum).toBeGreaterThan(metrics.redSum * 1.4);
    expect(metrics.avgBottomDiff).toBeLessThan(12);
    expect(metrics.center[0]).toBeLessThan(20);
    expect(metrics.center[2]).toBeLessThan(45);
    expect(metrics.coralRing).toBeGreaterThan(4000);
    expect(metrics.cyanRing).toBeGreaterThan(2000);
    expect(metrics.hollowCyan).toBeGreaterThan(2500);
    expect(metrics.hollowCyan).toBeLessThan(metrics.solidCyan * 0.55);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP pinta borde y sombra de tarjeta en foto, regula intensidad/tono, gira grupos y reporta métricas de foto", async ({ page }) => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Fotos tarjeta y grupo MCP",
      base: { type: "blank", width: 1000, height: 1000, color: "#fbf5ec" },
      changes: [
        {
          op: "add", kind: "photo", name: "Foto tarjeta",
          set: {
            x: 120, y: 120, width: 360, height: 420, assetId: "studio-taza-cafe", fit: "cover",
            style: "photoRounded", shapeShadow: 0.75,
            design: {
              frameCut: 6,
              badgeBorderWidth: 10,
              badgeBorderColor: "#c8374b",
              shapeShadowColor: "#2a1d24",
              shadowStyle: "hard",
              photoFilter: "warm",
              photoFilterIntensity: 0.5,
              photoBrightness: 20,
              photoContrast: 10,
              photoSaturation: -40,
            },
          },
        },
        {
          op: "add", kind: "text", name: "Pie tarjeta",
          set: { x: 120, y: 556, width: 360, height: 54, text: "Nota", font: "Inter Variable", fontSize: 24, ink: "#2a1d24", align: "center" },
        },
        { op: "group", name: "Polaroid", layers: ["Foto tarjeta", "Pie tarjeta"] },
        { op: "transform-group", group: "Polaroid", angle: 12, pivot: "center" },
        {
          op: "add", kind: "photo", name: "Foto muy recortada",
          set: { x: 560, y: 160, width: 380, height: 120, assetId: "studio-taza-cafe", fit: "cover", photoZoom: 3 },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as {
      layers: Array<{ name: string; photo?: { naturalWidth: number; naturalHeight: number; scaleFactor: number; croppedPercent: number; visibleAreaPercent: number } }>;
      warnings: Array<{ code: string; layer?: string; severity?: string }>;
    };
    const measuredCard = report.layers.find((entry) => entry.name === "Foto tarjeta");
    const measuredCropped = report.layers.find((entry) => entry.name === "Foto muy recortada");
    expect(measuredCard?.photo?.naturalWidth).toBeGreaterThan(100);
    expect(measuredCard?.photo?.naturalHeight).toBeGreaterThan(100);
    expect(measuredCropped?.photo?.croppedPercent).toBeGreaterThanOrEqual(45);
    expect(report.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "PHOTO_HEAVY_CROP", layer: "Foto muy recortada", severity: "info" }),
    ]));

    // Compone diseño con borde/sombra/tono vs control sin borde ni sombra para verificar el render real en PNG.
    const [composed, control] = await Promise.all([
      client.callTool({ name: "qroma_componer", arguments: { receta } }),
      client.callTool({
        name: "qroma_componer",
        arguments: {
          receta: {
            name: "Control foto plana",
            base: { type: "blank", width: 1000, height: 1000, color: "#fbf5ec" },
            changes: [
              {
                op: "add", kind: "photo", name: "Foto tarjeta",
                set: {
                  x: 120, y: 120, width: 360, height: 420, assetId: "studio-taza-cafe", fit: "cover",
                  style: "photoRounded", design: { frameCut: 6 },
                },
              },
              {
                op: "add", kind: "text", name: "Pie tarjeta",
                set: { x: 120, y: 556, width: 360, height: 54, text: "Nota", font: "Inter Variable", fontSize: 24, ink: "#2a1d24", align: "center" },
              },
              { op: "group", name: "Polaroid", layers: ["Foto tarjeta", "Pie tarjeta"] },
              { op: "transform-group", group: "Polaroid", angle: 12, pivot: "center" },
            ],
          },
        },
      }),
    ]);
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    expect(control.isError, JSON.stringify(control.content)).not.toBe(true);
    const composedData = toolData(composed);
    const controlData = toolData(control);
    if (typeof composedData.qroma !== "string" || typeof composedData.png !== "string" || typeof controlData.png !== "string") {
      throw Error("Faltaron los archivos exportados de la prueba fotográfica MCP.");
    }
    dirs.push(dirname(composedData.qroma), dirname(controlData.png));

    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composedData.qroma))["template.json"])) as TemplateDocument;
    const savedPhoto = savedDoc.layers.find((entry) => entry.name === "Foto tarjeta")!;
    const savedCaption = savedDoc.layers.find((entry) => entry.name === "Pie tarjeta")!;
    expect(savedPhoto.rotation).toBe(12);
    expect(savedCaption.rotation).toBe(12);
    expect(Math.hypot(savedCaption.x - savedPhoto.x, savedCaption.y - savedPhoto.y)).toBeCloseTo(436, 1);
    expect(savedPhoto.design?.badgeBorderWidth).toBe(10);
    expect(savedPhoto.design?.photoFilterIntensity).toBe(0.5);
    expect(savedPhoto.design?.photoBrightness).toBe(20);
    expect(savedPhoto.shapeShadow).toBe(0.75);

    // Verifica en píxeles que el borde rojo (#c8374b) y la sombra oscura (#2a1d24) aparecen en la zona de la tarjeta.
    const fxB64 = (await readFile(composedData.png)).toString("base64");
    const ctrlB64 = (await readFile(controlData.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const pixelCheck = await page.evaluate(async ([fx, ctrl]) => {
      async function loadCtx(b64: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx;
      }
      const fxCtx = await loadCtx(fx);
      const ctrlCtx = await loadCtx(ctrl);
      const regionFx = fxCtx.getImageData(60, 80, 480, 520).data;
      const regionCtrl = ctrlCtx.getImageData(60, 80, 480, 520).data;
      let redBorderPixels = 0;
      let darkShadowAdded = 0;
      let shiftedInteriorPixels = 0;
      for (let i = 0; i < regionFx.length; i += 4) {
        if (regionFx[i] > 175 && regionFx[i + 1] < 80 && regionFx[i + 2] < 100) redBorderPixels += 1;
        const fxLuma = regionFx[i] + regionFx[i + 1] + regionFx[i + 2];
        const ctrlLuma = regionCtrl[i] + regionCtrl[i + 1] + regionCtrl[i + 2];
        // Píxeles que antes eran fondo crema claro (#fbf5ec -> 732) y quedaron oscurecidos por la sombra corta dura (~263).
        if (ctrlLuma > 680 && ctrlLuma - fxLuma > 300) darkShadowAdded += 1;
        // Píxeles interiores de la foto cuyo tono cambió por brillo/contraste/saturación/acabado cálido.
        if (ctrlLuma < 650 && Math.abs(fxLuma - ctrlLuma) > 24) shiftedInteriorPixels += 1;
      }
      return { redBorderPixels, darkShadowAdded, shiftedInteriorPixels };
    }, [fxB64, ctrlB64]);
    expect(pixelCheck.redBorderPixels).toBeGreaterThan(4000);
    expect(pixelCheck.darkShadowAdded).toBeGreaterThan(2000);
    expect(pixelCheck.shiftedInteriorPixels).toBeGreaterThan(5000);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP expone dominantColors en fotos, transforma selecciones sin agrupar y equilibra renglones con UNBALANCED_LINES", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    // 1. qroma_catalogo incluye dominantColors en la ficha de una foto.
    const card = await client.callTool({ name: "qroma_catalogo", arguments: { recurso: "studio-taza-cafe" } });
    expect(card.isError, JSON.stringify(card.content)).not.toBe(true);
    const cardData = toolData(card) as { dominantColors?: string[] };
    expect(Array.isArray(cardData.dominantColors)).toBe(true);
    expect(cardData.dominantColors!.length).toBeGreaterThanOrEqual(2);
    expect(cardData.dominantColors!.every((hex) => /^#[0-9a-f]{6}$/.test(hex))).toBe(true);

    // 2. qroma_medir reporta dominantColors en layer.photo y detecta UNBALANCED_LINES en un subtítulo desequilibrado.
    const unbalancedRecipe = {
      name: "Paquete uno MCP",
      base: { type: "blank", width: 1000, height: 1000, color: "#fbf5ec" },
      changes: [
        {
          op: "add", kind: "photo", name: "Foto café",
          set: { x: 100, y: 100, width: 320, height: 340, assetId: "studio-taza-cafe", fit: "cover" },
        },
        {
          op: "add", kind: "text", name: "Subtítulo",
          set: {
            x: 100, y: 500, width: 720, height: 180,
            text: "Cada mañana tranquila con café recién hecho es un lujo",
            font: "Inter Variable", fontSize: 34, ink: "#2a1d24", align: "left",
          },
        },
        {
          op: "add", kind: "badge", name: "Etiqueta",
          set: {
            x: 100, y: 740, width: 220, height: 56,
            text: "Café de hoy", font: "Inter Variable", fontSize: 22, bold: true, color: "#2a1d24", ink: "#fbf5ec",
          },
        },
      ],
    };
    const firstMeasure = await client.callTool({ name: "qroma_medir", arguments: { receta: unbalancedRecipe } });
    expect(firstMeasure.isError, JSON.stringify(firstMeasure.content)).not.toBe(true);
    const firstReport = toolData(firstMeasure) as {
      layers: Array<{
        name: string;
        photo?: { dominantColors?: string[] };
        text?: { lines: Array<{ text: string; width: number }> };
      }>;
      warnings: Array<{ code: string; layer?: string; severity?: string }>;
    };
    const measuredPhoto = firstReport.layers.find((entry) => entry.name === "Foto café");
    expect(measuredPhoto?.photo?.dominantColors?.length).toBeGreaterThanOrEqual(2);
    expect(firstReport.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "UNBALANCED_LINES", layer: "Subtítulo", severity: "info" }),
    ]));
    const rawLines = firstReport.layers.find((entry) => entry.name === "Subtítulo")!.text!.lines;
    const rawSpread = Math.max(...rawLines.map((l) => l.width)) - Math.min(...rawLines.map((l) => l.width));

    // 3. Activar design.textBalance: true elimina UNBALANCED_LINES, conserva el número de renglones y reduce la diferencia de anchos,
    //    y transform-layers escala y gira rígidamente dos capas sin crear ningún grupo.
    const balancedRecipe = {
      ...unbalancedRecipe,
      changes: [
        ...unbalancedRecipe.changes,
        { op: "edit", layer: "Subtítulo", set: { design: { textBalance: true } } },
        { op: "transform-layers", layers: ["Foto café", "Etiqueta"], scale: 1.2, angle: 12, pivot: "center" },
      ],
    };
    const secondMeasure = await client.callTool({ name: "qroma_medir", arguments: { receta: balancedRecipe } });
    expect(secondMeasure.isError, JSON.stringify(secondMeasure.content)).not.toBe(true);
    const secondReport = toolData(secondMeasure) as {
      layers: Array<{ name: string; text?: { lines: Array<{ text: string; width: number }> } }>;
      warnings: Array<{ code: string; layer?: string }>;
    };
    expect(secondReport.warnings.some((w) => w.code === "UNBALANCED_LINES")).toBe(false);
    const balancedLines = secondReport.layers.find((entry) => entry.name === "Subtítulo")!.text!.lines;
    expect(balancedLines.length).toBe(rawLines.length);
    const balancedSpread = Math.max(...balancedLines.map((l) => l.width)) - Math.min(...balancedLines.map((l) => l.width));
    expect(balancedSpread).toBeLessThan(rawSpread);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta: balancedRecipe } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const composedData = toolData(composed);
    if (typeof composedData.qroma !== "string" || typeof composedData.png !== "string") {
      throw Error("Faltaron los archivos exportados de la prueba del Paquete 1.");
    }
    dir = dirname(composedData.qroma);

    const saved = JSON.parse(strFromU8(unzipSync(await readFile(composedData.qroma))["template.json"])) as TemplateDocument;
    const savedPhoto = saved.layers.find((entry) => entry.name === "Foto café")!;
    const savedBadge = saved.layers.find((entry) => entry.name === "Etiqueta")!;
    const savedSub = saved.layers.find((entry) => entry.name === "Subtítulo")!;
    expect(saved.groups).toBeUndefined();
    expect(savedSub.design?.textBalance).toBe(true);
    expect(savedPhoto.rotation).toBe(12);
    expect(savedBadge.rotation).toBe(12);
    expect(savedPhoto.width).toBeCloseTo(320 * 1.2, 1);
    expect(savedBadge.width).toBeCloseTo(220 * 1.2, 1);
    // Distancia original entre Foto café (100,100) y Etiqueta (100,740) = 640 px -> escalada ×1.2 = 768 px.
    expect(Math.hypot(savedBadge.x - savedPhoto.x, savedBadge.y - savedPhoto.y)).toBeCloseTo(640 * 1.2, 1);
    expect((await readFile(composedData.png)).readUInt32BE(16)).toBe(1000);
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP inspecciona imágenes locales en qroma_medir y ancla con place edge y gap negativo", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  let dir: string | undefined;
  try {
    const taza = join(process.cwd(), "public/assets/coleccion/taza-cafe.webp");
    const cintaArchivo = join(process.cwd(), "public/assets/coleccion/cinta-adhesiva.webp");

    // 1. qroma_medir con solo `imagenes` y `vistaPrevia: true` devuelve dimensiones, orientación, colores dominantes y hoja de contacto.
    const inspected = await client.callTool({
      name: "qroma_medir",
      arguments: {
        imagenes: [
          { id: "local_taza", ruta: taza },
          { id: "local_cinta", ruta: cintaArchivo },
        ],
        vistaPrevia: true,
      },
    });
    expect(inspected.isError, JSON.stringify(inspected.content)).not.toBe(true);
    const inspectedData = toolData(inspected) as {
      count: number;
      images: Array<{
        id: string;
        width: number;
        height: number;
        aspectRatio: number;
        orientation: "portrait" | "landscape" | "square";
        background: string;
        opaqueBounds?: { left: number; top: number; right: number; bottom: number };
        dominantColors?: string[];
      }>;
    };
    expect(inspectedData.count).toBe(2);
    expect(inspectedData.images.map((item) => item.id)).toEqual(["local_taza", "local_cinta"]);
    for (const item of inspectedData.images) {
      expect(item.width).toBeGreaterThan(0);
      expect(item.height).toBeGreaterThan(0);
      expect(item.aspectRatio).toBeGreaterThan(0);
      expect(["portrait", "landscape", "square"]).toContain(item.orientation);
      expect(item.dominantColors?.length).toBeGreaterThanOrEqual(1);
    }
    expect(inspectedData.images[1].orientation).toBe("landscape");
    expect(inspectedData.images[1].background).toBe("transparent");
    expect(inspectedData.images[1].opaqueBounds).toBeTruthy();
    const previewBlock = (inspected.content as Array<{ type: string; data?: string }>).find((item) => item.type === "image");
    expect(previewBlock?.data).toBeTruthy();

    // Rechaza banderas de receta/serie cuando solo se inspeccionan imágenes locales.
    const badInspect = await client.callTool({
      name: "qroma_medir",
      arguments: { imagenes: [{ id: "local_taza", ruta: taza }], soloAvisos: true },
    });
    expect(badInspect.isError).toBe(true);
    expect(JSON.stringify(badInspect.content)).toContain("Usa soloAvisos solo con receta, serie o archivo.");

    // 2. anchor con place: "edge" (sin gap) monta una cinta justo sobre el borde superior del marco polaroid,
    //    y anchor con place: "outside" + gap negativo (-4) acerca un subrayado hacia el titular.
    const recipe = {
      name: "Ancla borde y gap negativo",
      base: { type: "blank", width: 900, height: 900, color: "#faf4ec" },
      changes: [
        {
          op: "add", kind: "text", name: "Titular",
          set: { x: 100, y: 80, width: 700, height: 80, text: "Momento bonito", font: "Fraunces", fontSize: 52, bold: true, ink: "#251b1e" },
        },
        {
          op: "add", kind: "graphic", name: "Subrayado", before: "Titular",
          set: { style: "underline", x: 100, y: 170, width: 200, height: 18, color: "#e7b9c0" },
        },
        {
          op: "anchor", layer: "Subrayado", to: "Titular", match: "bonito", side: "bottom", gap: -4, fitWidth: true,
        },
        {
          op: "add", kind: "graphic", name: "Marco",
          set: { style: "polaroidFrame", x: 250, y: 260, width: 400, height: 480, color: "#fffdf9" },
        },
        {
          op: "add", kind: "graphic", name: "Cinta",
          set: { style: "tapeStrip", x: 0, y: 0, width: 140, height: 40, color: "#d98a4e" },
        },
        {
          op: "anchor", layer: "Cinta", to: "Marco", place: "edge", side: "top",
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta: recipe } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    const layers = measuredLayers(report);
    const cinta = layers.find((entry) => entry.name === "Cinta")!;
    // Marco está en x=250..650, y=260. Cinta de 140×40 montada en borde superior -> x = 250 + (400-140)/2 = 380, y = 260 - 20 = 240.
    expect(cinta.bounds.x).toBeCloseTo(380, 1);
    expect(cinta.bounds.y).toBeCloseTo(240, 1);

    const titular = layers.find((entry) => entry.name === "Titular")!;
    const bonito = titular.text!.words.find((word) => word.text === "bonito")!;
    const subrayado = layers.find((entry) => entry.name === "Subrayado")!;
    expect(subrayado.bounds.width).toBeCloseTo(bonito.width, 1);
    expect(subrayado.bounds.y).toBeCloseTo(bonito.y + bonito.height - 4, 1);

    const composed = await client.callTool({ name: "qroma_componer", arguments: { receta: recipe } });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const composedData = toolData(composed);
    if (typeof composedData.qroma !== "string" || typeof composedData.png !== "string") {
      throw Error("Faltaron los archivos exportados de la prueba de anchor edge.");
    }
    dir = dirname(composedData.qroma);
    expect((await readFile(composedData.png)).readUInt32BE(16)).toBe(900);
  } finally {
    await client.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP pinta chartColors/chartLabels/chartShowValues en gráficas, marcos photoStamp/photoTorn/photoBlob y photoVignette", async ({ page }) => {
  const client = await connectQroma();
  const dirs: string[] = [];
  const tmpDir = await mkdtemp(join(tmpdir(), "qroma-mejoras-"));
  dirs.push(tmpDir);
  try {
    // Genera una imagen opaca uniforme (#f4b084) para comprobar matemáticamente recortes de marco y viñeteado en esquinas.
    await page.setContent("<!doctype html><canvas></canvas>");
    const solidB64 = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 260;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#f4b084";
      ctx.fillRect(0, 0, c.width, c.height);
      return c.toDataURL("image/png").split(",")[1]!;
    });
    const solidPath = join(tmpDir, "solida.png");
    await writeFile(solidPath, Buffer.from(solidB64, "base64"));
    const imagenes = [{ id: "foto-solida", ruta: solidPath }];

    const receta = {
      name: "Mejoras creativas MCP",
      base: { type: "blank", width: 1000, height: 1000, color: "#ffffff" },
      changes: [
        {
          op: "add", kind: "photo", name: "Foto estampilla",
          set: { x: 40, y: 40, width: 260, height: 260, assetId: "foto-solida", fit: "cover", style: "photoStamp" },
        },
        {
          op: "add", kind: "photo", name: "Foto rasgada",
          set: { x: 340, y: 40, width: 260, height: 260, assetId: "foto-solida", fit: "cover", style: "photoTorn" },
        },
        {
          op: "add", kind: "photo", name: "Foto mancha",
          set: { x: 640, y: 40, width: 260, height: 260, assetId: "foto-solida", fit: "cover", style: "photoBlob" },
        },
        {
          op: "add", kind: "photo", name: "Foto viñeteada",
          set: {
            x: 40, y: 360, width: 320, height: 260, assetId: "foto-solida", fit: "cover",
            design: { photoVignette: 0.9 },
          },
        },
        {
          op: "add", kind: "graphic", name: "Barras colores",
          set: {
            style: "barChart", x: 420, y: 360, width: 520, height: 260, color: "#111111", font: "Montserrat",
            design: {
              chartValues: [50, 80, 100],
              chartColors: ["#ef4444", "#22c55e", "#3b82f6"],
              chartLabels: ["Rojo", "Verde", "Azul"],
              chartShowValues: true,
              chartLabelColor: "#0f172a",
            },
          },
        },
        {
          op: "add", kind: "graphic", name: "Dona colores",
          set: {
            style: "donutChart", x: 420, y: 660, width: 520, height: 300, color: "#111111", font: "Montserrat",
            design: {
              chartValues: [50, 30, 20],
              chartColors: ["#ef4444", "#22c55e", "#3b82f6"],
              chartLabels: ["Uno", "Dos", "Tres"],
              chartShowValues: true,
              chartLabelColor: "#0f172a",
            },
          },
        },
      ],
    };
    const controlReceta = {
      name: "Control sin viñeta",
      base: { type: "blank", width: 1000, height: 1000, color: "#ffffff" },
      changes: [
        {
          op: "add", kind: "photo", name: "Foto normal",
          set: { x: 40, y: 360, width: 320, height: 260, assetId: "foto-solida", fit: "cover" },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta, imagenes } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta, imagenes } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { png: string; qroma: string };
    dirs.push(dirname(composed.qroma));

    const controlRes = await client.callTool({ name: "qroma_componer", arguments: { receta: controlReceta, imagenes } });
    expect(controlRes.isError, JSON.stringify(controlRes.content)).not.toBe(true);
    const control = toolData(controlRes) as { png: string; qroma: string };
    dirs.push(dirname(control.qroma));

    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    expect(savedDoc.layers.find((e) => e.name === "Foto estampilla")?.style).toBe("photoStamp");
    expect(savedDoc.layers.find((e) => e.name === "Foto rasgada")?.style).toBe("photoTorn");
    expect(savedDoc.layers.find((e) => e.name === "Foto mancha")?.style).toBe("photoBlob");
    expect(savedDoc.layers.find((e) => e.name === "Foto viñeteada")?.design?.photoVignette).toBe(0.9);
    expect(savedDoc.layers.find((e) => e.name === "Barras colores")?.design?.chartColors).toEqual(["#ef4444", "#22c55e", "#3b82f6"]);
    expect(savedDoc.layers.find((e) => e.name === "Dona colores")?.design?.chartLabels).toEqual(["Uno", "Dos", "Tres"]);

    const fxB64 = (await readFile(composed.png)).toString("base64");
    const ctrlB64 = (await readFile(control.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const pixels = await page.evaluate(async ([fx, ctrl]) => {
      async function loadCtx(b64: string) {
        const img = new Image();
        img.src = "data:image/png;base64," + b64;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx;
      }
      const fxCtx = await loadCtx(fx);
      const ctrlCtx = await loadCtx(ctrl);
      const px = (ctx: CanvasRenderingContext2D, x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      const avgLuma = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
        const d = ctx.getImageData(x, y, w, h).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        return sum / (w * h);
      };
      // 1. Esquinas extremas (x+2, y+2) de los 3 marcos creativos quedan blancas (fuera del recorte).
      const stampCorner = px(fxCtx, 42, 42);
      const tornCorner = px(fxCtx, 342, 42);
      const blobCorner = px(fxCtx, 642, 42);
      // 2. Viñeteado: la esquina superior izquierda de la foto viñeteada es mucho más oscura que en el control,
      //    mientras el centro mantiene prácticamente la misma luminosidad.
      const vigCornerLuma = avgLuma(fxCtx, 44, 364, 32, 32);
      const ctrlCornerLuma = avgLuma(ctrlCtx, 44, 364, 32, 32);
      const vigCenterLuma = avgLuma(fxCtx, 180, 470, 40, 40);
      const ctrlCenterLuma = avgLuma(ctrlCtx, 180, 470, 40, 40);
      // 3. Gráfica de barras con 3 colores reales (rojo, verde, azul) + tinta oscura de etiquetas/valores.
      const barArea = fxCtx.getImageData(420, 360, 520, 260).data;
      let redBars = 0, greenBars = 0, blueBars = 0, darkText = 0;
      for (let i = 0; i < barArea.length; i += 4) {
        const r = barArea[i], g = barArea[i + 1], b = barArea[i + 2];
        if (r > 210 && g < 100 && b < 100) redBars += 1;
        if (g > 170 && r < 90 && b < 130) greenBars += 1;
        if (b > 210 && r < 100 && g < 160) blueBars += 1;
        if (r < 45 && g < 55 && b < 70) darkText += 1;
      }
      return {
        stampCorner, tornCorner, blobCorner,
        vigCornerLuma, ctrlCornerLuma, vigCenterLuma, ctrlCenterLuma,
        redBars, greenBars, blueBars, darkText,
      };
    }, [fxB64, ctrlB64]);

    expect(pixels.stampCorner).toEqual([255, 255, 255, 255]);
    expect(pixels.tornCorner).toEqual([255, 255, 255, 255]);
    expect(pixels.blobCorner).toEqual([255, 255, 255, 255]);
    expect(pixels.vigCornerLuma).toBeLessThan(pixels.ctrlCornerLuma * 0.65);
    expect(Math.abs(pixels.vigCenterLuma - pixels.ctrlCenterLuma)).toBeLessThan(12);
    expect(pixels.redBars).toBeGreaterThan(2500);
    expect(pixels.greenBars).toBeGreaterThan(4000);
    expect(pixels.blueBars).toBeGreaterThan(5000);
    expect(pixels.darkText).toBeGreaterThan(250);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP pinta borde degradado, los 4 trazos hechos a mano y sombra desplazada de texto", async ({ page }) => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Bloque 2 mejoras MCP",
      base: { type: "blank", width: 1000, height: 1000, color: "#14111c" },
      changes: [
        {
          op: "add", kind: "graphic", name: "Tarjeta borde degradado",
          set: {
            style: "plain", x: 60, y: 60, width: 420, height: 220, color: "#241930",
            design: {
              frameCut: 8,
              badgeBorderWidth: 12,
              badgeBorderColor: "#ef4444",
              badgeBorderEndColor: "#3b82f6",
              angle: 45,
            },
          },
        },
        {
          op: "add", kind: "graphic", name: "Flecha mano",
          set: { style: "handArrow", x: 540, y: 70, width: 200, height: 96, color: "#f2c172" },
        },
        {
          op: "add", kind: "graphic", name: "Estrellitas mano",
          set: { style: "handSparkles", x: 780, y: 60, width: 150, height: 118, color: "#cfa3d6" },
        },
        {
          op: "add", kind: "graphic", name: "Círculo mano",
          set: { style: "handCircle", x: 540, y: 210, width: 260, height: 130, color: "#e6735c" },
        },
        {
          op: "add", kind: "text", name: "Precio rodeado",
          set: { text: "$490", font: "Montserrat", fontSize: 40, bold: true, ink: "#faf6f0", x: 580, y: 240, width: 180, height: 60, align: "center" },
        },
        {
          op: "anchor", layer: "Precio rodeado", to: "Círculo mano", side: "center", place: "inside", fit: true, gap: 6,
        },
        {
          op: "add", kind: "graphic", name: "Llave mano",
          set: { style: "handBracket", x: 840, y: 210, width: 54, height: 160, color: "#f2c172", design: { flip: true } },
        },
        {
          op: "add", kind: "text", name: "Titular sombra desplazada",
          set: {
            text: "QROMA", font: "Anton", fontSize: 150, ink: "#ffffff", x: 140, y: 520, width: 720, height: 200, align: "center",
            design: {
              textShadowOpacity: 1,
              textShadowColor: "#ef4444",
              shadowStyle: "hard",
              textShadowOffsetX: -24,
              textShadowOffsetY: 22,
            },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    const circleMeasured = (measuredLayers(report) as Array<{ name: string; contentBox?: unknown }>)
      .find((entry) => entry.name === "Círculo mano")!;
    expect(circleMeasured.contentBox).toBeTruthy();

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { png: string; qroma: string };
    dirs.push(dirname(composed.qroma));

    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    expect(savedDoc.layers.find((e) => e.name === "Tarjeta borde degradado")?.design?.badgeBorderEndColor).toBe("#3b82f6");
    expect(savedDoc.layers.find((e) => e.name === "Titular sombra desplazada")?.design?.textShadowOffsetX).toBe(-24);
    expect(savedDoc.layers.find((e) => e.name === "Titular sombra desplazada")?.design?.textShadowOffsetY).toBe(22);

    const b64 = (await readFile(composed.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const stats = await page.evaluate(async (pngB64) => {
      const img = new Image();
      img.src = "data:image/png;base64," + pngB64;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const countColor = (x: number, y: number, w: number, h: number, pred: (r: number, g: number, b: number) => boolean) => {
        const d = ctx.getImageData(x, y, w, h).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (pred(d[i], d[i + 1], d[i + 2])) n += 1;
        return n;
      };
      // 1. Borde degradado: esquina superior izquierda (borde) domina azul o rojo y la opuesta el otro extremo.
      const topLeftRed = countColor(60, 60, 120, 40, (r, g, b) => r > 170 && b < 140 && g < 110);
      const bottomRightBlue = countColor(360, 240, 120, 40, (r, _g, b) => b > 170 && r < 140);
      // 2. Trazos hechos a mano pintados en sus cajas.
      const arrowGold = countColor(540, 70, 200, 96, (r, g, b) => r > 200 && g > 160 && b < 140);
      const sparklesLilac = countColor(780, 60, 150, 118, (r, g, b) => r > 170 && b > 180 && g > 130);
      const circleCoral = countColor(540, 210, 260, 130, (r, g, b) => r > 190 && g > 80 && g < 145 && b < 120);
      const bracketGold = countColor(840, 210, 54, 160, (r, g, b) => r > 200 && g > 160 && b < 140);
      // 3. Sombra roja desplazada a la izquierda-abajo del texto blanco.
      const textShadowRed = countColor(110, 520, 760, 240, (r, g, b) => r > 200 && g < 90 && b < 90);
      return { topLeftRed, bottomRightBlue, arrowGold, sparklesLilac, circleCoral, bracketGold, textShadowRed };
    }, b64);

    expect(stats.topLeftRed).toBeGreaterThan(300);
    expect(stats.bottomRightBlue).toBeGreaterThan(300);
    expect(stats.arrowGold).toBeGreaterThan(400);
    expect(stats.sparklesLilac).toBeGreaterThan(400);
    expect(stats.circleCoral).toBeGreaterThan(500);
    expect(stats.bracketGold).toBeGreaterThan(250);
    expect(stats.textShadowRed).toBeGreaterThan(1500);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP expone y dibuja fondo backgroundAurora, sello circular textRing y estrellas ratingStars", async ({ page }) => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    // 1. El catálogo compacto publica los tres nuevos estilos en sus familias correspondientes.
    const cat = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "formas", compacto: true },
    });
    expect(cat.isError, JSON.stringify(cat.content)).not.toBe(true);
    const catData = toolData(cat) as {
      styles: { background: string[]; text: string[]; graphic: Record<string, string[]> };
    };
    expect(catData.styles.background).toContain("backgroundAurora");
    expect(catData.styles.text).toContain("textRing");
    expect(catData.styles.graphic["Infografía"]).toContain("ratingStars");

    // 2. Composición integral con aurora multicolor, sello 360° con precio anclado en su centro y 4.5/5 estrellas.
    const receta = {
      name: "Prueba MCP bloque 3",
      base: { type: "blank", width: 1000, height: 1000, color: "#0b0918" },
      changes: [
        {
          op: "edit", layer: "Fondo",
          set: {
            style: "backgroundAurora", color: "#0b0918",
            design: { middleColor: "#22d3ee", endColor: "#ec4899", angle: 45, balance: 62 },
          },
        },
        {
          op: "add", kind: "text", name: "Sello 360",
          set: {
            style: "textRing",
            text: "★ HECHO A MANO · EDICIÓN PRIMAVERA ·",
            font: "Montserrat", fontSize: 28, bold: true, ink: "#fef08a",
            x: 100, y: 120, width: 340, height: 340, align: "center",
            design: { angle: 15 },
          },
        },
        {
          op: "add", kind: "text", name: "Centro sello",
          set: { text: "2.0", font: "Anton", fontSize: 72, ink: "#ffffff", x: 180, y: 220, width: 180, height: 100, align: "center" },
        },
        {
          op: "anchor", layer: "Centro sello", to: "Sello 360", side: "center", place: "inside", fit: true, gap: 8,
        },
        {
          op: "add", kind: "graphic", name: "Estrellas 4.5",
          set: {
            style: "ratingStars", x: 140, y: 620, width: 720, height: 120, color: "#fbbf24",
            design: { segments: 5, progress: 90, trackColor: "#334155" },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    const sealMeasured = (measuredLayers(report) as Array<{ name: string; contentBox?: unknown }>)
      .find((entry) => entry.name === "Sello 360")!;
    expect(sealMeasured.contentBox).toBeTruthy();
    const warnings = (report as { warnings?: Array<{ code: string; layer?: string }> }).warnings ?? [];
    expect(warnings.filter((w) => w.code === "TEXT_COVERED" && w.layer === "Sello 360")).toEqual([]);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { png: string; qroma: string };
    dirs.push(dirname(composed.qroma));

    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    expect(savedDoc.layers.find((e) => e.kind === "background")?.style).toBe("backgroundAurora");
    expect(savedDoc.layers.find((e) => e.name === "Sello 360")?.style).toBe("textRing");
    expect(savedDoc.layers.find((e) => e.name === "Estrellas 4.5")?.style).toBe("ratingStars");

    const b64 = (await readFile(composed.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const stats = await page.evaluate(async (pngB64) => {
      const img = new Image();
      img.src = "data:image/png;base64," + pngB64;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const countColor = (x: number, y: number, w: number, h: number, pred: (r: number, g: number, b: number) => boolean) => {
        const d = ctx.getImageData(x, y, w, h).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (pred(d[i], d[i + 1], d[i + 2])) n += 1;
        return n;
      };
      // 1. Aurora: halo cian en esquina superior izquierda y halo rosa en zona inferior derecha.
      const auroraCyan = countColor(20, 20, 220, 220, (r, g, b) => g > 90 && b > 120 && r < 140);
      const auroraPink = countColor(720, 720, 240, 240, (r, _g, b) => r > 120 && b > 90);
      // 2. Sello circular 360°: letras amarillas visibles tanto en el arco superior como en el inferior.
      const ringTopYellow = countColor(120, 120, 300, 90, (r, g, b) => r > 200 && g > 190 && b < 180);
      const ringBottomYellow = countColor(120, 360, 300, 100, (r, g, b) => r > 200 && g > 190 && b < 180);
      // 3. Estrellas 4.5 / 5: primera estrella llena amarilla, última estrella (x≈718..838) mitad amarilla y mitad gris pizarra.
      const firstStarGold = countColor(160, 620, 125, 120, (r, g, b) => r > 210 && g > 160 && b < 110);
      const fifthStarGold = countColor(715, 620, 65, 120, (r, g, b) => r > 210 && g > 160 && b < 110);
      const fifthStarEmpty = countColor(778, 620, 68, 120, (r, g, b) => r > 35 && r < 115 && g > 45 && g < 125 && b > 60 && b < 140);
      return { auroraCyan, auroraPink, ringTopYellow, ringBottomYellow, firstStarGold, fifthStarGold, fifthStarEmpty };
    }, b64);

    expect(stats.auroraCyan).toBeGreaterThan(2000);
    expect(stats.auroraPink).toBeGreaterThan(2000);
    expect(stats.ringTopYellow).toBeGreaterThan(150);
    expect(stats.ringBottomYellow).toBeGreaterThan(150);
    expect(stats.firstStarGold).toBeGreaterThan(2000);
    expect(stats.fifthStarGold).toBeGreaterThan(800);
    expect(stats.fifthStarEmpty).toBeGreaterThan(500);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP expone, mide y renderiza código QR vectorial, photoPolaroid, photoFilm y extrusión 3D en texto", async ({ page }) => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    // 1. Catálogo compacto incluye qrCode en Venta y servicio y los dos marcos nuevos en styles.photo.
    const cat = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "formas", compacto: true },
    });
    expect(cat.isError, JSON.stringify(cat.content)).not.toBe(true);
    const catData = toolData(cat) as {
      styles: { photo: string[]; graphic: Record<string, string[]> };
    };
    expect(catData.styles.photo).toContain("photoPolaroid");
    expect(catData.styles.photo).toContain("photoFilm");
    expect(catData.styles.graphic["Venta y servicio"]).toContain("qrCode");

    // 2. Composición con fondo cyan brillante para verificar perforaciones transparentes en photoFilm,
    //    photoPolaroid con pie anclado a zone: "caption", QR vectorial escaneable y titular con extrusión 3D roja.
    const receta = {
      name: "Prueba MCP bloque 4",
      base: { type: "blank", width: 1000, height: 1000, color: "#06b6d4" },
      changes: [
        {
          op: "add", kind: "text", name: "Titular 3D",
          set: {
            text: "QROMA", font: "Anton", fontSize: 130, ink: "#ffffff", align: "center",
            x: 80, y: 40, width: 840, height: 170,
            design: {
              textShadowOpacity: 1, textShadowColor: "#e11d48",
              textShadowOffsetX: 24, textShadowOffsetY: 22, textExtrude: true,
            },
          },
        },
        {
          op: "add", kind: "photo", name: "Foto Polaroid",
          set: {
            style: "photoPolaroid", assetId: "studio-taza-cafe", fit: "cover",
            x: 60, y: 260, width: 340, height: 420,
          },
        },
        {
          op: "add", kind: "text", name: "Pie Polaroid",
          set: {
            text: "EDICIÓN 2026", font: "Courier New", fontSize: 22, bold: true, ink: "#111827", align: "center",
            x: 60, y: 600, width: 280, height: 40,
          },
        },
        {
          op: "anchor", layer: "Pie Polaroid", to: "Foto Polaroid", zone: "caption", place: "inside", side: "center",
        },
        {
          op: "add", kind: "photo", name: "Foto 35mm",
          set: {
            style: "photoFilm", assetId: "studio-taza-cafe", fit: "cover",
            x: 440, y: 260, width: 340, height: 420,
          },
        },
        {
          op: "add", kind: "graphic", name: "QR enlace",
          set: {
            style: "qrCode", x: 700, y: 720, width: 240, height: 240,
            color: "#111827", text: "https://qroma.studio/lote5",
            design: { trackColor: "#ffffff", frameCut: 8 },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured);
    const layersReport = measuredLayers(report) as Array<{
      name: string;
      qr?: { scannable: boolean; version: number; modules: number; modulePx: number; contrastRatio: number };
      contentZones?: { window?: unknown; caption?: unknown };
    }>;
    const qrReport = layersReport.find((entry) => entry.name === "QR enlace")!;
    expect(qrReport.qr?.scannable).toBe(true);
    expect(qrReport.qr?.version).toBeGreaterThanOrEqual(2);
    expect(qrReport.qr?.modulePx).toBeGreaterThan(5);
    const polaroidReport = layersReport.find((entry) => entry.name === "Foto Polaroid")!;
    expect(polaroidReport.contentZones?.window).toBeTruthy();
    expect(polaroidReport.contentZones?.caption).toBeTruthy();

    // Verifica que un QR de bajo contraste dispare QR_LOW_CONTRAST en qroma_medir.
    const badQrMeasured = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "QR bajo contraste",
          base: { type: "blank", width: 600, height: 600, color: "#111827" },
          changes: [{
            op: "add", kind: "graphic", name: "QR tenue",
            set: { style: "qrCode", x: 150, y: 150, width: 220, height: 220, color: "#cbd5e1", text: "https://qroma.studio", design: { trackColor: "#ffffff" } },
          }],
        },
      },
    });
    const badWarnings = (toolData(badQrMeasured) as { warnings: Array<{ code: string }> }).warnings;
    expect(badWarnings.some((w) => w.code === "QR_LOW_CONTRAST")).toBe(true);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { png: string; qroma: string };
    dirs.push(dirname(composed.qroma));

    const b64 = (await readFile(composed.png)).toString("base64");
    await page.setContent("<!doctype html><canvas></canvas>");
    const stats = await page.evaluate(async (pngB64) => {
      const img = new Image();
      img.src = "data:image/png;base64," + pngB64;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const countColor = (x: number, y: number, w: number, h: number, pred: (r: number, g: number, b: number) => boolean) => {
        const d = ctx.getImageData(x, y, w, h).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (pred(d[i], d[i + 1], d[i + 2])) n += 1;
        return n;
      };
      // 1. Extrusión 3D roja (#e11d48) densa alrededor/debajo del titular blanco.
      const extrudeRed = countColor(160, 40, 680, 200, (r, g, b) => r > 190 && g < 70 && b > 40 && b < 110);
      // 2. Barbilla crema cálida en la parte inferior del Polaroid (x=60..400, y=600..675).
      const polaroidCream = countColor(70, 600, 320, 72, (r, g, b) => r > 232 && g > 226 && b > 210);
      // 3. Tira 35 mm (x=440..780, y=260..680): pista lateral izquierda tiene tanto celuloide oscuro como cian del fondo a través de las perforaciones.
      const filmDark = countColor(442, 270, 36, 400, (r, g, b) => r < 45 && g < 45 && b < 55);
      const filmSprocketCyan = countColor(444, 270, 32, 400, (r, g, b) => r < 50 && g > 150 && b > 180);
      // 4. QR vectorial (x=700..940, y=720..960): mezcla equilibrada de tarjeta blanca y módulos oscuros.
      const qrWhite = countColor(715, 735, 210, 210, (r, g, b) => r > 240 && g > 240 && b > 240);
      const qrDark = countColor(715, 735, 210, 210, (r, g, b) => r < 45 && g < 50 && b < 65);
      return { extrudeRed, polaroidCream, filmDark, filmSprocketCyan, qrWhite, qrDark };
    }, b64);

    expect(stats.extrudeRed).toBeGreaterThan(2500);
    expect(stats.polaroidCream).toBeGreaterThan(10000);
    expect(stats.filmDark).toBeGreaterThan(4000);
    expect(stats.filmSprocketCyan).toBeGreaterThan(1200);
    expect(stats.qrWhite).toBeGreaterThan(12000);
    expect(stats.qrDark).toBeGreaterThan(8000);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP dibuja QR personalizado con módulos dots/rounded y logo central en nivel H automático", async ({ page }) => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    // 1. Mide y compone un QR dots con logo central (debe activar nivel H automático y reportar logo).
    const receta = {
      name: "QR personalizado MCP",
      base: { type: "blank", width: 800, height: 800, color: "#0f172a" },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "QR dots con logo",
          set: {
            style: "qrCode",
            x: 80,
            y: 160,
            width: 300,
            height: 300,
            color: "#111827",
            text: "https://qroma.studio/qr",
            design: {
              trackColor: "#ffffff",
              frameCut: 12,
              qrDotStyle: "dots",
              qrLogoAssetId: "studio-taza-cafe",
              qrLogoShape: "circle",
              qrLogoFit: "cover",
              qrLogoSize: 22,
            },
          },
        },
        {
          op: "add",
          // Omite kind intencionalmente para validar que resolveKind prioriza style qrCode sobre text.
          name: "QR redondeado",
          set: {
            style: "qrCode",
            x: 420,
            y: 160,
            width: 300,
            height: 300,
            color: "#1e1b4b",
            text: "https://qroma.studio/qr",
            design: {
              trackColor: "#faf7f0",
              frameCut: 10,
              qrDotStyle: "rounded",
              qrLogoAssetId: "studio-taza-cafe",
              qrLogoShape: "rounded",
              qrLogoSize: 22,
            },
          },
        },
      ],
    };

    const measured = await client.callTool({ name: "qroma_medir", arguments: { receta } });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const layersReport = measuredLayers(toolData(measured)) as Array<{
      name: string;
      qr?: { ecLevel: string; dotStyle: string; scannable: boolean; logo?: { shape: string; fit: string; sizePercent: number } };
    }>;
    const dotsQr = layersReport.find((e) => e.name === "QR dots con logo")!;
    const roundedQr = layersReport.find((e) => e.name === "QR redondeado")!;
    expect(dotsQr.qr?.ecLevel).toBe("H");
    expect(dotsQr.qr?.dotStyle).toBe("dots");
    expect(dotsQr.qr?.logo?.shape).toBe("circle");
    expect(dotsQr.qr?.logo?.fit).toBe("cover");
    expect(dotsQr.qr?.logo?.sizePercent).toBe(22);
    expect(dotsQr.qr?.scannable).toBe(true);
    expect(roundedQr.qr?.ecLevel).toBe("H");
    expect(roundedQr.qr?.dotStyle).toBe("rounded");
    expect(roundedQr.qr?.logo?.fit).toBe("contain");

    // 2. Comprueba que un logo demasiado grande (> 24 %) dispare QR_LOGO_TOO_LARGE.
    const oversized = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "QR logo grande",
          base: { type: "blank", width: 600, height: 600, color: "#0f172a" },
          changes: [{
            op: "add",
            kind: "graphic",
            name: "QR enorme",
            set: {
              style: "qrCode",
              x: 150,
              y: 150,
              width: 300,
              height: 300,
              color: "#111827",
              text: "https://qroma.studio",
              design: { qrLogoAssetId: "studio-taza-cafe", qrLogoSize: 27 },
            },
          }],
        },
      },
    });
    const warnings = (toolData(oversized) as { warnings: Array<{ code: string }> }).warnings;
    expect(warnings.some((w) => w.code === "QR_LOGO_TOO_LARGE")).toBe(true);

    // 3. Compone el PNG y verifica que el .qroma incrusta el asset del logo y el centro dibuja píxeles de la imagen.
    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { png: string; qroma: string };
    dirs.push(dirname(composed.qroma));

    const zipFiles = unzipSync(await readFile(composed.qroma));
    expect(zipFiles["assets/studio-taza-cafe"]).toBeDefined();

    const b64 = (await readFile(composed.png)).toString("base64");
    const savedDoc = JSON.parse(strFromU8(zipFiles["template.json"])) as TemplateDocument;
    const qrSpecs = savedDoc.layers
      .filter((entry) => entry.style === "qrCode")
      .map((entry) => {
        const geom = qrCodeGeometry(entry);
        return {
          name: entry.name,
          x: entry.x,
          y: entry.y,
          originX: geom.originX,
          originY: geom.originY,
          size: geom.matrix.size,
          modulePx: geom.modulePx,
        };
      });
    await page.setContent("<!doctype html><canvas></canvas>");
    const stats = await page.evaluate(async ({ pngB64, specs }) => {
      const img = new Image();
      img.src = "data:image/png;base64," + pngB64;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      // Zona central del QR dots (centro = 230, 310): debe contener píxeles coloreados/oscuros del logo (no solo blanco).
      const centerData = ctx.getImageData(210, 290, 40, 40).data;
      let nonWhite = 0;
      for (let i = 0; i < centerData.length; i += 4) {
        if (centerData[i] < 235 || centerData[i + 1] < 235 || centerData[i + 2] < 235) nonWhite += 1;
      }
      // Muestrea el centro de cada módulo desde los píxeles reales del PNG para decodificar con Reed-Solomon.
      const matrices = specs.map((spec) => {
        const modules: boolean[][] = [];
        for (let r = 0; r < spec.size; r += 1) {
          const row: boolean[] = [];
          for (let c = 0; c < spec.size; c += 1) {
            const px = Math.round(spec.x + spec.originX + (c + 0.5) * spec.modulePx);
            const py = Math.round(spec.y + spec.originY + (r + 0.5) * spec.modulePx);
            const d = ctx.getImageData(px, py, 1, 1).data;
            const lum = 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2];
            row.push(lum < 128);
          }
          modules.push(row);
        }
        return { name: spec.name, modules };
      });
      return { nonWhite, matrices };
    }, { pngB64: b64, specs: qrSpecs });
    expect(stats.nonWhite).toBeGreaterThan(150);
    for (const sampled of stats.matrices) {
      const decoded = decodeQrMatrix(sampled.modules);
      expect(decoded.text, `Decodificación fallida en ${sampled.name}`).toBe("https://qroma.studio/qr");
      expect(decoded.ecLevel).toBe("H");
      expect(decoded.correctedCodewords).toBeGreaterThan(0);
    }
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP soporta fondo de papel en photoStamp, forma arch, gráficas exactas al 100 %, anchor matchRotation y contorno legible", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Paquete 3 mejoras MCP",
      base: { type: "blank", width: 1080, height: 1350, color: "#fff7e6" },
      changes: [
        {
          op: "add",
          kind: "text",
          name: "Titular cómic",
          set: {
            text: "¡AJUSTE RÁPIDO!",
            x: 64, y: 72, width: 952, height: 120,
            font: "Bangers", fontSize: 104, align: "center", ink: "#facc15",
            design: { textOutlineWidth: 7, textOutlineColor: "#141414" },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Arco editorial",
          set: {
            style: "arch", x: 64, y: 220, width: 420, height: 460, color: "#1f1016",
            design: { gradientFill: true, endColor: "#6d28d9", angle: 90, badgeBorderWidth: 4, badgeBorderColor: "#f3d5a5" },
          },
        },
        {
          op: "add",
          kind: "photo",
          name: "Estampilla papel",
          set: {
            assetId: "studio-ramo-flores", style: "photoStamp",
            x: 114, y: 270, width: 320, height: 360, fit: "contain",
            design: { trackColor: "#f6f1e7" },
          },
        },
        {
          op: "add",
          kind: "photo",
          name: "Polaroid inclinada",
          set: {
            assetId: "studio-taza-cafe", style: "photoPolaroid",
            x: 560, y: 230, width: 400, height: 450, fit: "contain", rotation: -7, pivot: "center",
          },
        },
        {
          op: "add",
          kind: "text",
          name: "Pie rotado",
          set: {
            text: "Café inclinado", x: 0, y: 0, width: 260, height: 42,
            font: "Lora", fontSize: 22, bold: true, align: "center", ink: "#2c2017",
          },
        },
        {
          op: "anchor",
          layer: "Pie rotado",
          to: "Polaroid inclinada",
          zone: "caption",
          place: "inside",
          side: "center",
          fit: true,
          gap: 4,
          matchRotation: true,
        },
        {
          op: "add",
          kind: "graphic",
          name: "Barras moneda",
          set: {
            style: "barChart", x: 64, y: 740, width: 952, height: 240, color: "#2563eb",
            design: {
              chartValues: [76, 58, 15], chartLabels: ["A", "B", "C"],
              chartShowValues: true, chartFormat: "currency", chartFontSize: 18,
              chartLabelColor: "#0f172a", trackColor: "#cbd5e1",
            },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Dona exacta",
          set: {
            style: "donutChart", x: 310, y: 1010, width: 460, height: 270, color: "#0d9488",
            design: { chartValues: [76, 58, 64], chartLabels: ["Dibujos", "Tech", "Otros"], chartShowValues: true, chartFontSize: 16 },
          },
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as { warnings: Array<{ code: string; layer: string }> };
    // El contorno negro de 7 px a 104 px debe evitar LOW_CONTRAST.
    expect(measured.warnings.filter((w) => w.code === "LOW_CONTRAST")).toEqual([]);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { png: string; qroma: string };
    dirs.push(dirname(composed.qroma));

    const savedDoc = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    expect(savedDoc.layers.find((e) => e.name === "Arco editorial")?.style).toBe("arch");
    expect(savedDoc.layers.find((e) => e.name === "Estampilla papel")?.design?.trackColor).toBe("#f6f1e7");
    expect(savedDoc.layers.find((e) => e.name === "Pie rotado")?.rotation).toBe(-7);
    expect(savedDoc.layers.find((e) => e.name === "Barras moneda")?.design?.chartFormat).toBe("currency");
    expect(savedDoc.layers.find((e) => e.name === "Barras moneda")?.design?.chartFontSize).toBe(18);
    expect(savedDoc.layers.find((e) => e.name === "Dona exacta")?.design?.chartFontSize).toBe(16);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP soporta fuente Caveat, banda textMarquee, dimensionLine, remate target y serie panorámica continua", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const serie = {
      name: "Paquete 2 panorámico",
      base: { type: "blank", width: 1080, height: 1350, color: "#0f172a" },
      stripPreview: true,
      panoramic: [
        {
          op: "add",
          kind: "graphic",
          name: "Franja continua",
          set: { style: "plain", x: 760, y: 520, width: 640, height: 70, color: "#ec4899" },
        },
      ],
      slides: [
        {
          name: "01-caveat",
          changes: [
            {
              op: "add", kind: "text", name: "Nota Caveat",
              set: { text: "¡Hecho a mano!", x: 80, y: 120, width: 900, height: 160, font: "Caveat", fontSize: 80, bold: true, ink: "#fef3c7" },
            },
            {
              op: "add", kind: "text", name: "Banda repetida",
              set: { style: "textMarquee", text: "★ QROMA ★", x: 80, y: 320, width: 900, height: 72, font: "Anton", fontSize: 44, ink: "#facc15" },
            },
          ],
        },
        {
          name: "02-cotas-mira",
          changes: [
            {
              op: "add", kind: "graphic", name: "Cota horizontal",
              set: { style: "dimensionLine", x: 160, y: 680, width: 700, height: 46, color: "#38bdf8", ink: "#f8fafc", text: "145 mm", font: "IBM Plex Mono", fontSize: 22 },
            },
            {
              op: "add", kind: "graphic", name: "Conector mira",
              set: {
                style: "connector", x: 200, y: 780, width: 420, height: 180, color: "#38bdf8",
                connector: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, endCap: "target", thickness: 3 },
              },
            },
          ],
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { serie, soloAvisos: true, vistaPrevia: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as { count: number; totalIssues: number };
    expect(measured.count).toBe(2);
    expect(measured.totalIssues).toBe(0);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { serie } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { directory: string; slides: Array<{ qroma: string }> };
    dirs.push(composed.directory);

    const doc1 = JSON.parse(strFromU8(unzipSync(await readFile(composed.slides[0].qroma))["template.json"])) as TemplateDocument;
    const doc2 = JSON.parse(strFromU8(unzipSync(await readFile(composed.slides[1].qroma))["template.json"])) as TemplateDocument;
    expect(doc1.layers.find((e) => e.name === "Nota Caveat")?.font).toBe("Caveat");
    expect(doc1.layers.find((e) => e.name === "Banda repetida")?.style).toBe("textMarquee");
    expect(doc1.layers.find((e) => e.name === "Franja continua")?.x).toBe(760);
    expect(doc2.layers.find((e) => e.name === "Franja continua")?.x).toBe(-320);
    expect(doc2.layers.find((e) => e.name === "Cota horizontal")?.style).toBe("dimensionLine");
    expect(doc2.layers.find((e) => e.name === "Cota horizontal")?.text).toBe("145 mm");
    expect(doc2.layers.find((e) => e.name === "Conector mira")?.connector?.endCap).toBe("target");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP expone rangos en esquema compacto, formatea gráficas con decimales/afijos y detecta roces sutiles", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    // 1. Rangos numéricos reales en el esquema compacto.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: { layerSet: { ranges?: Record<string, string> } };
    };
    expect(schemaData.schema.layerSet.ranges?.density).toBe("i:3..60");
    expect(schemaData.schema.layerSet.ranges?.tracking).toBe("0..30");
    expect(schemaData.schema.layerSet.ranges?.chartDecimals).toBe("i:0..2");

    // 2. Gráfica con decimales y afijos + roce sutil recorte-texto + flecha montada en tarjetas.
    const receta = {
      name: "Feedback 3 mejoras",
      base: { type: "blank", width: 1080, height: 1350, color: "#f7f1e5" },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Curva precisa",
          set: {
            style: "sparkline",
            x: 80,
            y: 100,
            width: 920,
            height: 280,
            color: "#c93b2b",
            design: {
              chartValues: [0.45, 1.47],
              chartShowValues: true,
              chartDecimals: 2,
              chartPrefix: "+",
              chartSuffix: " °C",
            },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Tarjeta izq",
          set: { style: "plain", x: 80, y: 460, width: 320, height: 220, color: "#fffbf2" },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Tarjeta der",
          set: { style: "plain", x: 424, y: 460, width: 320, height: 220, color: "#fffbf2" },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Flecha apretada",
          set: { style: "handArrow", x: 390, y: 548, width: 44, height: 42, color: "#171c20" },
        },
        {
          op: "add",
          kind: "photo",
          name: "Garabato cercano",
          set: {
            assetId: "studio-garabato-monito-plantita",
            x: 80,
            y: 800,
            width: 220,
            height: 220,
            fit: "contain",
            photoZoom: 1.23,
          },
        },
        {
          op: "add",
          kind: "text",
          name: "Texto rozado",
          set: {
            text: "Nota de pie demasiado pegada",
            x: 80,
            y: 1020,
            width: 600,
            height: 36,
            font: "Inter Variable",
            fontSize: 20,
            ink: "#171c20",
          },
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as {
      warnings: Array<{ code: string; layer?: string; severity?: string; target?: string }>;
    };
    expect(measured.warnings.some((w) => w.code === "DECORATION_OVERLAP" && w.layer === "Flecha apretada" && w.severity === "info")).toBe(true);
    expect(measured.warnings.some((w) => w.code === "CUTOUT_TEXT_PROXIMITY" && w.layer === "Texto rozado" && w.target === "Garabato cercano" && w.severity === "info")).toBe(true);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { qroma: string };
    dirs.push(dirname(composed.qroma));
    const saved = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    const spark = saved.layers.find((e) => e.name === "Curva precisa");
    expect(spark?.design?.chartDecimals).toBe(2);
    expect(spark?.design?.chartPrefix).toBe("+");
    expect(spark?.design?.chartSuffix).toBe(" °C");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP expone contentBox en recortes escribibles y dibuja líneas de referencia en gráficas", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const res = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recursos: ["studio-garabato-alto-letrero", "studio-garabato-monito-plan", "studio-marco-instantaneo"] },
    });
    expect(res.isError, JSON.stringify(res.content)).not.toBe(true);
    const data = toolData(res) as {
      recursos: Record<string, { contentBox?: { left: number; top: number; right: number; bottom: number }; contentZones?: { window?: unknown; caption?: unknown } }>;
    };
    expect(data.recursos["studio-garabato-alto-letrero"]?.contentBox?.left).toBeCloseTo(0.33, 2);
    expect(data.recursos["studio-garabato-monito-plan"]?.contentBox?.top).toBeCloseTo(0.502, 2);
    expect(data.recursos["studio-marco-instantaneo"]?.contentZones?.caption).toBeTruthy();

    const receta = {
      name: "ContentBox y umbral",
      base: { type: "blank", width: 1080, height: 1080, color: "#f7f1e5" },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Curva umbral",
          set: {
            style: "sparkline",
            x: 80,
            y: 80,
            width: 920,
            height: 300,
            color: "#c93b2b",
            design: {
              chartValues: [0.45, 1.47, 1.38],
              chartShowValues: true,
              chartDecimals: 2,
              chartPrefix: "+",
              chartSuffix: " °C",
              chartRefValue: 1.5,
              chartRefLabel: "Límite +1.5 °C",
            },
          },
        },
        {
          op: "add",
          kind: "photo",
          name: "Alto con letrero",
          set: { assetId: "studio-garabato-alto-letrero", x: 100, y: 460, width: 420, height: 420, fit: "contain", photoZoom: 1 },
        },
        {
          op: "add",
          kind: "text",
          name: "Mensaje letrero",
          set: { text: "¡Hoy!", x: 0, y: 0, width: 120, height: 60, font: "Inter Variable", fontSize: 28, bold: true, align: "center", ink: "#171c20", design: { verticalAlign: "middle" } },
        },
        { op: "anchor", layer: "Mensaje letrero", to: "Alto con letrero", side: "center", place: "inside", gap: 4, fit: true },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as { warnings: Array<{ code: string }> };
    expect(measured.warnings.filter((w) => w.code !== "ORPHAN_WORD")).toEqual([]);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { qroma: string };
    dirs.push(dirname(composed.qroma));
    const saved = JSON.parse(strFromU8(unzipSync(await readFile(composed.qroma))["template.json"])) as TemplateDocument;
    const spark = saved.layers.find((e) => e.name === "Curva umbral");
    expect(spark?.design?.chartRefValue).toBe(1.5);
    expect(spark?.design?.chartRefLabel).toBe("Límite +1.5 °C");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("el MCP detecta colisiones internas en gráficas apretadas con CHART_REF_LABEL_OVERLAP y CHART_VALUE_LABEL_OVERLAP", async () => {
  const client = await connectQroma();
  try {
    const receta = {
      name: "Grafica apretada MCP",
      base: { type: "blank", width: 1080, height: 1350, color: "#ffffff" },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Barras encimadas",
          set: {
            style: "barChart",
            x: 80,
            y: 120,
            width: 240,
            height: 46,
            color: "#195e7c",
            ink: "#171c20",
            design: {
              chartValues: [120, 120, 120, 120, 120],
              chartShowValues: true,
              chartFontSize: 22,
              chartPrefix: "+",
              chartSuffix: " °C",
              chartRefValue: 120,
              chartRefLabel: "Umbral máximo muy largo",
            },
          },
        },
      ],
    };
    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as {
      warnings: Array<{ code: string; layer?: string; severity?: string }>;
    };
    expect(measured.warnings.some((w) => w.code === "CHART_REF_LABEL_OVERLAP" && w.layer === "Barras encimadas")).toBe(true);
    expect(measured.warnings.some((w) => w.code === "CHART_VALUE_LABEL_OVERLAP" && w.layer === "Barras encimadas" && w.severity === "info")).toBe(true);
  } finally {
    await client.close();
  }
});

test("Paquete 1 por MCP: Qroma Math, underline/strike recto y curvo, anchor con opaqueBounds y paletteExtend", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const fontsRes = await client.callTool({ name: "qroma_catalogo", arguments: { parte: "fuentes", compacto: true } });
    expect(fontsRes.isError).not.toBe(true);
    const fontsData = toolData(fontsRes) as { symbols: { families: string[]; groups: { math: string } } };
    expect(fontsData.symbols.families).toContain("Qroma Math");
    expect(fontsData.symbols.groups.math).toContain("≈");

    const serie = {
      name: "paquete-1-mcp",
      base: { type: "blank", width: 1080, height: 1080, color: "#faf4e8" },
      palette: { colors: ["#faf4e8", "#141413", "#e8453c", "#1b8a7e"], fonts: ["Anton", "Bricolage Grotesque"] },
      tokens: { accentExtra: "#56d4c4" },
      shared: [],
      slides: [
        {
          name: "01-paquete-1",
          changes: [
            {
              op: "add",
              kind: "text",
              name: "Texto math",
              set: { text: "≈ 40 % · −68 % · ≠ 0 · ≤ 15 · ≥ 13 · ∞ · √2", x: 64, y: 64, width: 900, height: 64, font: "Bricolage Grotesque", fontSize: 28, bold: true, ink: "#141413" },
            },
            {
              op: "add",
              kind: "text",
              name: "Curvo deco",
              set: { text: "Curvo con onda", x: 140, y: 180, width: 800, height: 220, font: "Anton", fontSize: 58, ink: "#141413", align: "center", design: { textCurve: 30 } },
            },
            { op: "style-word", layer: "Curvo deco", match: "onda", set: { underline: "wavy", strike: true, ink: "#e8453c" } },
            {
              op: "add",
              kind: "photo",
              name: "Hoja",
              set: { assetId: "studio-hoja-papel-cuadriculado", x: 520, y: 480, width: 420, height: 320, rotation: 4, fit: "contain", photoZoom: 1 },
              pivot: "center",
            },
            {
              op: "add",
              kind: "photo",
              name: "Cinta",
              set: { assetId: "studio-cinta-kraft", x: 0, y: 0, width: 170, height: 58, fit: "contain", photoZoom: 1 },
            },
            { op: "anchor", layer: "Cinta", to: "Hoja", side: "top", place: "edge", gap: 0, matchRotation: true },
          ],
        },
        {
          name: "02-palette-extend",
          paletteExtend: ["$accentExtra"],
          changes: [
            { op: "edit", layer: "Fondo", set: { color: "#141413" } },
            { op: "add", kind: "text", name: "Valido", set: { text: "Extendido", x: 64, y: 80, width: 500, height: 80, font: "Anton", fontSize: 56, ink: "#56d4c4" } },
            { op: "add", kind: "text", name: "Intruso", set: { text: "Intruso ⇒", x: 64, y: 200, width: 500, height: 80, font: "Bricolage Grotesque", fontSize: 32, bold: true, ink: "#ff00ff" } },
          ],
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { serie, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as {
      slides: Array<{ index: number; warnings: Array<{ code: string; layer?: string; value?: string; glyphs?: string[] }> }>;
    };
    const slide1 = measured.slides.find((s) => s.index === 1)!;
    expect(slide1.warnings.some((w) => w.code === "MISSING_GLYPH")).toBe(false);
    const slide2 = measured.slides.find((s) => s.index === 2)!;
    expect(slide2.warnings.some((w) => w.code === "PALETTE_COLOR" && w.layer === "Valido")).toBe(false);
    expect(slide2.warnings.some((w) => w.code === "PALETTE_COLOR" && w.layer === "Intruso" && w.value === "#ff00ff")).toBe(true);
    expect(slide2.warnings.some((w) => w.code === "MISSING_GLYPH" && w.glyphs?.includes("⇒"))).toBe(true);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { serie } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { directory?: string; slides: Array<{ index: number; qroma: string }> };
    dirs.push(composed.directory ?? dirname(composed.slides[0]!.qroma));
    const openedRes = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.slides[0]!.qroma } });
    expect(openedRes.isError).not.toBe(true);
    const opened = toolData(openedRes) as { layers: Array<{ name: string; y: number; wordStyles?: { words: Array<{ underline?: string; strike?: boolean }> } }> };
    const curvo = opened.layers.find((l) => l.name === "Curvo deco");
    expect(curvo?.wordStyles?.words[0]?.underline).toBe("wavy");
    expect(curvo?.wordStyles?.words[0]?.strike).toBe(true);
    const hoja = opened.layers.find((l) => l.name === "Hoja")!;
    const cinta = opened.layers.find((l) => l.name === "Cinta")!;
    // La hoja tiene aire transparente superior: la cinta montada sobre opaqueBounds queda debajo de hoja.y.
    expect(cinta.y).toBeGreaterThan(hoja.y - 10);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("Paquete 2 por MCP: patPaperFiber, halftone, handDrawn, timeline (y TIMELINE_TIGHT), stackedBar, pictogramChart, leyenda en dona y eje X en sparkline", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "paquete-2-mcp",
      base: { type: "blank", width: 1080, height: 1350, color: "#faf4e8" },
      palette: { colors: ["#faf4e8", "#fffcf5", "#141413", "#1b8a7e", "#f4b92e", "#e8453c"], fonts: ["Anton", "Bricolage Grotesque"] },
      changes: [
        { op: "add", kind: "graphic", name: "Fibra", set: { style: "patPaperFiber", x: 0, y: 0, width: 1080, height: 1350, ink: "#141413", opacity: 0.14 } },
        {
          op: "add",
          kind: "graphic",
          name: "Tarjeta cómic",
          set: {
            style: "plain", x: 64, y: 64, width: 460, height: 150, color: "#fffcf5", shapeShadow: 0.85,
            design: { frameCut: 16, badgeBorderWidth: 3, badgeBorderColor: "#141413", shapeShadowColor: "#141413", shadowStyle: "halftone", handDrawn: true },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Dona",
          set: {
            style: "donutChart", x: 64, y: 260, width: 360, height: 340, color: "#1b8a7e",
            design: { chartValues: [50, 30, 20], chartLabels: ["A", "B", "C"], chartShowValues: true, chartShowLegend: true, chartPercentSpace: true },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Spark X",
          set: {
            style: "sparkline", x: 480, y: 260, width: 520, height: 260, color: "#e8453c",
            design: { chartValues: [10, 42, 88], chartXValues: [2004, 2012, 2026], chartLabels: ["2004", "2012", "2026"], chartShowValues: true },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Apilada",
          set: {
            style: "stackedBar", x: 64, y: 640, width: 940, height: 110, color: "#1b8a7e",
            design: { chartValues: [45, 35, 20], chartLabels: ["Video", "Social", "Mensajes"], chartShowValues: true, chartPercentSpace: true, chartColors: ["#1b8a7e", "#f4b92e", "#e8453c"] },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Pictograma",
          set: {
            style: "pictogramChart", x: 64, y: 790, width: 460, height: 250, color: "#e8453c",
            design: { chartValues: [70, 30], chartLabels: ["Sí", "No"], chartShowValues: true, density: 20, pictogramShape: "person", trackColor: "#dcd2be" },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Timeline apretada",
          set: {
            style: "timeline", x: 560, y: 790, width: 320, height: 220, color: "#1b8a7e",
            design: {
              timelineOrientation: "horizontal",
              timelineItems: [
                { date: "2023", title: "Uno" },
                { date: "2024", title: "Dos" },
                { date: "2025", title: "Tres" },
                { date: "2026", title: "Cuatro" },
              ],
            },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Timeline amplia",
          set: {
            style: "timeline", x: 64, y: 1080, width: 940, height: 200, color: "#1b8a7e",
            design: {
              timelineOrientation: "horizontal",
              trackColor: "#141413",
              timelineItems: [
                { date: "2023", title: "Consulta", color: "#1b8a7e" },
                { date: "2025", title: "Regulación", color: "#f4b92e" },
                { date: "2026", title: "Adopción", color: "#e8453c" },
              ],
            },
          },
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as { warnings: Array<{ code: string; layer?: string }> };
    expect(measured.warnings.some((w) => w.code === "TIMELINE_TIGHT" && w.layer === "Timeline apretada")).toBe(true);
    expect(measured.warnings.some((w) => w.code === "TIMELINE_TIGHT" && w.layer === "Timeline amplia")).toBe(false);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { qroma: string; png: string };
    dirs.push(dirname(composed.qroma));

    const openedRes = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } });
    expect(openedRes.isError).not.toBe(true);
    const opened = toolData(openedRes) as { layers: Array<{ name: string; style?: string; design?: Record<string, unknown> }> };
    expect(opened.layers.find((l) => l.name === "Fibra")?.style).toBe("patPaperFiber");
    expect(opened.layers.find((l) => l.name === "Tarjeta cómic")?.design?.shadowStyle).toBe("halftone");
    expect(opened.layers.find((l) => l.name === "Tarjeta cómic")?.design?.handDrawn).toBe(true);
    expect(opened.layers.find((l) => l.name === "Dona")?.design?.chartShowLegend).toBe(true);
    expect(opened.layers.find((l) => l.name === "Spark X")?.design?.chartXValues).toEqual([2004, 2012, 2026]);
    expect(opened.layers.find((l) => l.name === "Apilada")?.style).toBe("stackedBar");
    expect(opened.layers.find((l) => l.name === "Pictograma")?.design?.pictogramShape).toBe("person");
    expect(opened.layers.find((l) => l.name === "Timeline amplia")?.style).toBe("timeline");

    // Validaciones negativas de robustez: chartXValues desordenado, handDrawn no compatible y timelineItems < 2 en español.
    const badXRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Bad X",
          base: { type: "blank", width: 600, height: 600 },
          changes: [{ op: "add", kind: "graphic", name: "S", set: { style: "sparkline", x: 0, y: 0, width: 400, height: 200, design: { chartValues: [10, 20, 30], chartXValues: [2026, 2012, 2004] } } }],
        },
      },
    });
    expect(badXRes.isError).toBe(true);
    expect(JSON.stringify(badXRes.content)).toContain("estrictamente crecientes");

    const badHandRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Bad Hand",
          base: { type: "blank", width: 600, height: 600 },
          changes: [{ op: "add", kind: "graphic", name: "C", set: { style: "circle", x: 0, y: 0, width: 200, height: 200, design: { handDrawn: true } } }],
        },
      },
    });
    expect(badHandRes.isError).toBe(true);
    expect(JSON.stringify(badHandRes.content)).toContain("handDrawn");

    const badTlRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Bad TL",
          base: { type: "blank", width: 600, height: 600 },
          changes: [{ op: "add", kind: "graphic", name: "T", set: { style: "timeline", x: 0, y: 0, width: 400, height: 200, design: { timelineItems: [{ date: "2024", title: "Uno" }] } } }],
        },
      },
    });
    expect(badTlRes.isError).toBe(true);
    expect(JSON.stringify(badTlRes.content)).toContain("Indica al menos 2 hitos");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("Paquete 1 exportación por MCP: serie guarda series en .qroma y exporta PDF y PPTX", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const serie = {
      name: "Serie Presentación MCP",
      base: { type: "blank", width: 800, height: 600, color: "#141026" },
      slides: [
        {
          name: "Portada",
          changes: [{ op: "add", kind: "text", name: "Título", set: { text: "Hola", x: 60, y: 200, width: 680, height: 120, fontSize: 64, ink: "#faf3e6", bold: true } }],
        },
        {
          name: "Cierre",
          changes: [{ op: "add", kind: "text", name: "Título", set: { text: "Gracias", x: 60, y: 200, width: 680, height: 120, fontSize: 64, ink: "#faf3e6", bold: true } }],
        },
      ],
    };
    const composedRes = await client.callTool({
      name: "qroma_componer",
      arguments: { serie, formato: "ambos" },
    });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as {
      directory: string;
      pdf: string;
      pptx: string;
      slides: Array<{ index: number; qroma: string }>;
    };
    dirs.push(composed.directory);

    expect(composed.slides).toHaveLength(2);
    const doc1 = JSON.parse(strFromU8(unzipSync(await readFile(composed.slides[0]!.qroma))["template.json"])) as {
      series?: { id: string; name: string; order: number };
    };
    const doc2 = JSON.parse(strFromU8(unzipSync(await readFile(composed.slides[1]!.qroma))["template.json"])) as {
      series?: { id: string; name: string; order: number };
    };
    expect(doc1.series?.name).toBe("Serie Presentación MCP");
    expect(doc1.series?.order).toBe(1);
    expect(doc2.series?.id).toBe(doc1.series?.id);
    expect(doc2.series?.order).toBe(2);

    const pdfBytes = await readFile(composed.pdf);
    expect(pdfBytes.toString("latin1").startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdfBytes.toString("latin1")).toContain("/Count 2");

    const pptxFiles = unzipSync(await readFile(composed.pptx));
    expect(pptxFiles["ppt/slides/slide1.xml"]).toBeTruthy();
    expect(pptxFiles["ppt/slides/slide2.xml"]).toBeTruthy();

    // Con laminas + directorio + actualizar: true re-empaqueta el PDF completo usando todos los .qroma de la carpeta.
    const updatedRes = await client.callTool({
      name: "qroma_componer",
      arguments: { serie, laminas: [2], formato: "pdf", directorio: composed.directory, actualizar: true },
    });
    expect(updatedRes.isError, JSON.stringify(updatedRes.content)).not.toBe(true);
    const updated = toolData(updatedRes) as { pdf: string };
    expect(updated.pdf).toBe(composed.pdf);
    expect((await readFile(composed.pdf)).toString("latin1")).toContain("/Count 2");

    // Una exportación parcial sin actualizar (carpeta nueva) genera su propio PDF con sufijo -laminas-2.pdf.
    const partialRes = await client.callTool({
      name: "qroma_componer",
      arguments: { serie, laminas: [2], formato: "pdf" },
    });
    expect(partialRes.isError, JSON.stringify(partialRes.content)).not.toBe(true);
    const partial = toolData(partialRes) as { directory: string; pdf: string };
    dirs.push(partial.directory);
    expect(partial.pdf).toMatch(/-laminas-2\.pdf$/);
    expect((await readFile(partial.pdf)).toString("latin1")).toContain("/Count 1");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("qroma_presentar une varias tandas de .qroma en un solo PDF y PPTX (JPEG o PNG)", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const tanda1 = {
      name: "Tanda 1",
      base: { type: "blank", width: 800, height: 600, color: "#141026" },
      slides: [
        { name: "Slide 1", changes: [{ op: "add", kind: "text", name: "T", set: { text: "Uno", x: 60, y: 200, width: 680, height: 120, fontSize: 60, ink: "#faf3e6" } }] },
        { name: "Slide 2", changes: [{ op: "add", kind: "text", name: "T", set: { text: "Dos", x: 60, y: 200, width: 680, height: 120, fontSize: 60, ink: "#faf3e6" } }] },
      ],
    };
    const tanda2 = {
      name: "Tanda 2",
      base: { type: "blank", width: 800, height: 600, color: "#faf3e6" },
      slides: [
        { name: "Slide 3", changes: [{ op: "add", kind: "text", name: "T", set: { text: "Tres", x: 60, y: 200, width: 680, height: 120, fontSize: 60, ink: "#141026" } }] },
        { name: "Slide 4", changes: [{ op: "add", kind: "text", name: "T", set: { text: "Cuatro", x: 60, y: 200, width: 680, height: 120, fontSize: 60, ink: "#141026" } }] },
      ],
    };
    const r1 = await client.callTool({ name: "qroma_componer", arguments: { serie: tanda1 } });
    const r2 = await client.callTool({ name: "qroma_componer", arguments: { serie: tanda2 } });
    expect(r1.isError).not.toBe(true);
    expect(r2.isError).not.toBe(true);
    const c1 = toolData(r1) as { directory: string; slides: Array<{ qroma: string }> };
    const c2 = toolData(r2) as { directory: string; slides: Array<{ qroma: string }> };
    dirs.push(c1.directory, c2.directory);

    // Une las dos tandas en una sola presentación usando archivos explícitos y PPTX en PNG sin pérdida.
    const mergedRes = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        archivos: [c1.slides[0]!.qroma, c1.slides[1]!.qroma, c2.slides[0]!.qroma, c2.slides[1]!.qroma],
        formato: "ambos",
        titulo: "Presentación Completa",
        imagenPptx: "png",
      },
    });
    expect(mergedRes.isError, JSON.stringify(mergedRes.content)).not.toBe(true);
    const merged = toolData(mergedRes) as {
      directory: string;
      count: number;
      orderBy: string;
      pdf: string;
      pptx: string;
    };
    dirs.push(merged.directory);
    expect(merged.count).toBe(4);
    expect(merged.orderBy).toBe("explicito");
    expect((await readFile(merged.pdf)).toString("latin1")).toContain("/Count 4");
    const pptxFiles = unzipSync(await readFile(merged.pptx));
    expect(pptxFiles["ppt/slides/slide1.xml"]).toBeTruthy();
    expect(pptxFiles["ppt/slides/slide4.xml"]).toBeTruthy();
    expect(pptxFiles["ppt/media/image1.png"]).toBeTruthy();
    expect(pptxFiles["ppt/media/image4.png"]).toBeTruthy();

    // Desde una carpeta con una sola serie, ordena automáticamente por series.order.
    const dirRes = await client.callTool({
      name: "qroma_presentar",
      arguments: { directorio: c1.directory, formato: "pdf" },
    });
    expect(dirRes.isError, JSON.stringify(dirRes.content)).not.toBe(true);
    const dirDeck = toolData(dirRes) as { count: number; orderBy: string; pdf: string };
    expect(dirDeck.count).toBe(2);
    expect(dirDeck.orderBy).toBe("serie");
    expect((await readFile(dirDeck.pdf)).toString("latin1")).toContain("/Count 2");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("MCP valida pista de connector, sombras oscuras, cornerRadius fijo y notas del orador en .pptx", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    // 1. Pista clara cuando connector se coloca por error dentro de set.design.
    const badConn = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "BadConn",
          base: { type: "blank", width: 800, height: 600, color: "#f4f6f9" },
          changes: [{ op: "add", kind: "graphic", name: "C", set: { x: 80, y: 80, width: 200, height: 20, style: "connector", color: "#0ea5e9", design: { connector: { route: "straight", thickness: 4 } } } }],
        },
      },
    });
    expect(badConn.isError).toBe(true);
    expect(JSON.stringify(badConn.content)).toContain("set.connector");
    expect(JSON.stringify(badConn.content)).toContain("set.design");

    // 2. Sombras oscuras semánticas no disparan PALETTE_COLOR; colores ajenos sí.
    const paletteCheck = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        receta: {
          name: "SombrasOscuras",
          base: { type: "blank", width: 1000, height: 600, color: "#f4f6f9" },
          palette: { colors: ["#0c192c", "#f4f6f9", "#10b981", "#f59e0b", "#ef4444", "#ffffff"], fonts: ["Inter Variable"] },
          changes: [
            { op: "add", kind: "badge", name: "OkVerde", set: { x: 80, y: 80, width: 180, height: 44, style: "plain", color: "#065f46", ink: "#ffffff", text: "OK", font: "Inter Variable", fontSize: 16, bold: true } },
            { op: "add", kind: "badge", name: "BadMorado", set: { x: 300, y: 80, width: 180, height: 44, style: "plain", color: "#4c1d95", ink: "#ffffff", text: "BAD", font: "Inter Variable", fontSize: 16, bold: true } },
          ],
        },
      },
    });
    expect(paletteCheck.isError).not.toBe(true);
    const paletteReport = toolData(paletteCheck) as { warnings: Array<{ code: string; layer: string }> };
    expect(paletteReport.warnings.map((w) => w.layer)).toEqual(["BadMorado"]);

    // 3. Serie con cornerRadius fijo, paletteExtend y notas solo en la lámina 1.
    const serie = {
      name: "Serie Notas B2",
      base: { type: "blank", width: 1280, height: 720, color: "#0c192c" },
      palette: { colors: ["#0c192c", "#f4f6f9", "#0ea5e9", "#10b981", "#ffffff"], fonts: ["Inter Variable"] },
      slides: [
        {
          name: "01-con-notas",
          paletteExtend: ["#7dd3fc"],
          notes: "Explicar <flujo> & \"márgenes\".\nSegunda línea.",
          changes: [
            { op: "add", kind: "graphic", name: "Card", set: { x: 100, y: 120, width: 400, height: 96, style: "plain", color: "#142640", design: { cornerRadius: 18 } } },
            { op: "add", kind: "text", name: "T", set: { x: 140, y: 148, width: 320, height: 44, text: "Radio 18 px", font: "Inter Variable", fontSize: 32, bold: true, ink: "#7dd3fc" } },
          ],
        },
        {
          name: "02-sin-notas",
          changes: [
            { op: "add", kind: "badge", name: "B", set: { x: 100, y: 100, width: 280, height: 56, style: "plain", color: "#065f46", ink: "#ffffff", text: "SIN NOTAS", font: "Inter Variable", fontSize: 20, bold: true, design: { cornerRadius: 14 } } },
          ],
        },
      ],
    };

    const measuredRes = await client.callTool({
      name: "qroma_medir",
      arguments: { serie, soloAvisos: true, vistaPrevia: true },
    });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as { totalWarnings: number };
    expect(measured.totalWarnings, JSON.stringify(measured)).toBe(0);
    // Verifica que la hoja de contacto de 2 láminas usa mayor nitidez (640 px por miniatura → > 1200 px totales).
    const previewImg = (measuredRes.content as Array<{ type: string; data?: string }>).find((c) => c.type === "image");
    expect(previewImg?.data).toBeTruthy();
    const pngBytes = Buffer.from(previewImg!.data!, "base64");
    expect(pngBytes.readUInt32BE(16)).toBeGreaterThan(1200);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { serie } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { directory: string; slides: Array<{ qroma: string }> };
    dirs.push(composed.directory);

    // 4. qroma_abrir devuelve las notas del .qroma 1.
    const openedRes = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.slides[0]!.qroma, vistaPrevia: false } });
    expect(openedRes.isError).not.toBe(true);
    const opened = toolData(openedRes) as { notes?: string };
    expect(opened.notes).toBe("Explicar <flujo> & \"márgenes\".\nSegunda línea.");

    // 5. qroma_presentar empaqueta notesSlide1.xml (escapado) y omite notesSlide2.xml.
    const deckRes = await client.callTool({ name: "qroma_presentar", arguments: { directorio: composed.directory, formato: "pptx" } });
    expect(deckRes.isError, JSON.stringify(deckRes.content)).not.toBe(true);
    const deck = toolData(deckRes) as { pptx: string };
    const pptxZip = unzipSync(await readFile(deck.pptx));
    expect(pptxZip["ppt/notesMasters/notesMaster1.xml"]).toBeTruthy();
    expect(pptxZip["ppt/notesSlides/notesSlide1.xml"]).toBeTruthy();
    expect(pptxZip["ppt/notesSlides/notesSlide2.xml"]).toBeUndefined();
    const notes1Xml = Buffer.from(pptxZip["ppt/notesSlides/notesSlide1.xml"]!).toString("utf-8");
    expect(notes1Xml).toContain("Explicar &lt;flujo&gt; &amp; &quot;márgenes&quot;.");
    expect(notes1Xml).toContain("Segunda línea.");

    // 6. Round-trip desde .qroma conserva notas al omitirlas y las borra con notes: null.
    const keepRes = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: { name: "Keep", base: { type: "qroma", path: composed.slides[0]!.qroma }, changes: [] } },
    });
    expect(keepRes.isError).not.toBe(true);
    const keepData = toolData(keepRes) as { qroma: string; notes?: string };
    dirs.push(keepData.qroma.replace(/\/[^/]+$/, ""));
    expect(keepData.notes).toBe("Explicar <flujo> & \"márgenes\".\nSegunda línea.");

    const clearRes = await client.callTool({
      name: "qroma_componer",
      arguments: { receta: { name: "Clear", base: { type: "qroma", path: composed.slides[0]!.qroma }, notes: null, changes: [] } },
    });
    expect(clearRes.isError).not.toBe(true);
    const clearData = toolData(clearRes) as { qroma: string; notes?: string };
    dirs.push(clearData.qroma.replace(/\/[^/]+$/, ""));
    expect(clearData.notes).toBeUndefined();
    const clearDoc = JSON.parse(Buffer.from(unzipSync(await readFile(clearData.qroma))["template.json"]!).toString("utf-8")) as { notes?: string };
    expect("notes" in clearDoc).toBe(false);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("Bloque 4 por MCP: tabla nativa editable (table), TABLE_TIGHT y validación de filas desalineadas", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    const receta = {
      name: "Demo Tabla MCP",
      base: { type: "blank", width: 1280, height: 720, color: "#f1f5f9" },
      changes: [
        {
          op: "add",
          kind: "graphic",
          name: "Tabla amplia",
          set: {
            style: "table",
            x: 80, y: 80, width: 720, height: 320,
            color: "#0f172a",
            font: "Inter Variable",
            design: {
              endColor: "#ffffff",
              trackColor: "#cbd5e1",
              chartLabelColor: "#0f172a",
              chartFontSize: 20,
              cornerRadius: 16,
              tableData: {
                headers: ["Módulo", "Modelos", "Estado"],
                rows: [
                  ["Taller", "33", "Activo"],
                  ["Almacén", "21", "Activo"],
                ],
                columnWidths: [2, 1, 1],
                columnAligns: ["left", "center", "center"],
                columnBold: [true, false, false],
                columnFonts: ["IBM Plex Mono", "Inter Variable", "Inter Variable"],
                badges: [{ match: "Activo", color: "#059669" }],
                zebra: true,
              },
            },
          },
        },
        {
          op: "add",
          kind: "graphic",
          name: "Tabla apretada",
          set: {
            style: "table",
            x: 840, y: 80, width: 360, height: 120,
            color: "#1e3a8a",
            font: "Inter Variable",
            design: {
              chartFontSize: 22,
              tableData: {
                headers: ["A", "B", "C"],
                rows: [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]],
              },
            },
          },
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { receta, soloAvisos: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as { warnings: Array<{ code: string; layer?: string }> };
    expect(measured.warnings.some((w) => w.code === "TABLE_TIGHT" && w.layer === "Tabla apretada")).toBe(true);
    expect(measured.warnings.some((w) => w.code === "TABLE_TIGHT" && w.layer === "Tabla amplia")).toBe(false);

    const composedRes = await client.callTool({ name: "qroma_componer", arguments: { receta } });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as { qroma: string; png: string };
    dirs.push(composed.qroma.replace(/\/[^/]+$/, ""));
    const savedDoc = JSON.parse(Buffer.from(unzipSync(await readFile(composed.qroma))["template.json"]!).toString("utf-8")) as {
      layers: Array<{ name: string; style: string; design?: { tableData?: { headers: string[] } } }>;
    };
    expect(savedDoc.layers.find((l) => l.name === "Tabla amplia")?.design?.tableData?.headers).toEqual(["Módulo", "Modelos", "Estado"]);

    // Validación negativa: filas con distinto número de celdas que headers.
    const invalidRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Tabla inválida",
          base: { type: "blank", width: 800, height: 600 },
          changes: [{
            op: "add",
            kind: "graphic",
            name: "Mala",
            set: {
              style: "table", x: 50, y: 50, width: 400, height: 200,
              design: { tableData: { headers: ["A", "B", "C"], rows: [["1", "2"]] } },
            },
          }],
        },
      },
    });
    expect(invalidRes.isError).toBe(true);
    expect(JSON.stringify(invalidRes.content)).toMatch(/celdas/);
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("Tandas 2 a 5 por MCP: stackedRows, tabla vertical, speakingTime, layoutGrid, chartScale log, groupedBar/multiLine y enlaces PDF/PPTX", async () => {
  const client = await connectQroma();
  const dirs: string[] = [];
  try {
    // 1) Catálogo compacto expone los nuevos sub-esquemas y opciones.
    const schemaRes = await client.callTool({ name: "qroma_catalogo", arguments: { parte: "esquema", compacto: true } });
    expect(schemaRes.isError).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: {
        subSchemas: { chartRules: { chartShowLegendOn: string } };
        layerSet: { design: string[]; values: Record<string, string[]> };
      };
    };
    expect(schemaData.schema.layerSet.design).toContain("stackedRows");
    expect(schemaData.schema.layerSet.design).toContain("chartSeries");
    expect(schemaData.schema.layerSet.values["design.chartScale"]).toEqual(["linear", "log"]);
    expect(schemaData.schema.subSchemas.chartRules.chartShowLegendOn).toBe("donutChart | stackedBar | groupedBar | multiLine");

    // 2) Serie completa cubriendo todas las mejoras nuevas en una sola llamada.
    const serie = {
      name: "Suite Tandas MCP",
      base: { type: "blank", width: 1600, height: 900, color: "#f8fafc" },
      palette: {
        colors: ["#f8fafc", "#0f172a", "#1b8a7e", "#f4b92e", "#e8453c", "#64748b", "#cbd5e1", "#ffffff"],
        fonts: ["Inter Variable"],
      },
      slides: [
        {
          name: "Gráficas y tabla",
          notes: "Esta primera lámina valida barras apiladas multi-fila, escala logarítmica y tabla con altura automática.",
          changes: [
            {
              op: "add", kind: "graphic", name: "ApiladaMulti",
              set: {
                style: "stackedBar", x: 64, y: 64, width: 700, height: 260, color: "#1b8a7e",
                design: {
                  stackedRows: [
                    { label: "1800", values: [74, 10, 16] },
                    { label: "2020", values: [2, 12, 86] },
                  ],
                  chartLabels: ["Agro", "Industria", "Servicios"],
                  chartColors: ["#1b8a7e", "#f4b92e", "#0f172a"],
                  chartShowValues: true,
                },
              },
            },
            {
              op: "add", kind: "graphic", name: "BarrasAgrupadasLog",
              set: {
                style: "groupedBar", x: 820, y: 64, width: 716, height: 300, color: "#1b8a7e", font: "Inter Variable",
                design: {
                  chartSeries: [
                    { label: "2020", values: [1, 10, 100], color: "#64748b" },
                    { label: "2026", values: [10, 100, 1000], color: "#1b8a7e" },
                  ],
                  chartLabels: ["A", "B", "C"],
                  chartScale: "log",
                  chartShowGridLabels: true,
                  chartRefValue: 100,
                  chartRefLabel: "Meta 100",
                },
              },
            },
            {
              op: "add", kind: "graphic", name: "TablaMultilinea",
              set: {
                style: "table", x: 64, y: 380, width: 700, height: 150, color: "#0f172a", font: "Inter Variable",
                design: {
                  chartFontSize: 18,
                  tableData: {
                    headers: ["Año", "Texto apretado"],
                    rows: [["1800", "Corto"], ["2026", "Uno\nDos\nTres\nCuatro"]],
                    autoRowHeight: true,
                    verticalAlign: "top",
                  },
                },
              },
            },
            {
              op: "add", kind: "text", name: "FuenteWiki",
              set: {
                text: "https://es.wikipedia.org/wiki/Revoluci%C3%B3n_Industrial_(prueba)",
                x: 64, y: 780, width: 920, height: 42, font: "Inter Variable", fontSize: 20, ink: "#0f172a",
              },
            },
          ],
        },
        {
          name: "MultiLine y QR",
          notes: "Segunda lámina con líneas múltiples en escala logarítmica y código QR clicable.",
          changes: [
            {
              op: "add", kind: "graphic", name: "LineasMulti",
              set: {
                style: "multiLine", x: 64, y: 120, width: 960, height: 480, color: "#1b8a7e", font: "Inter Variable",
                design: {
                  chartSeries: [
                    { label: "Web", values: [2, 20, 200, 2000], color: "#1b8a7e" },
                    { label: "IA", values: [1, 10, 100, 5000], color: "#e8453c" },
                  ],
                  chartLabels: ["1900", "1950", "2000", "2026"],
                  chartXValues: [1900, 1950, 2000, 2026],
                  chartScale: "log",
                  chartShowGridLabels: true,
                },
              },
            },
            {
              op: "add", kind: "graphic", name: "QrEnlace",
              set: {
                style: "qrCode", x: 1200, y: 260, width: 240, height: 240, text: "https://qroma.studio/",
                color: "#0f172a", design: { trackColor: "#ffffff" },
              },
            },
          ],
        },
      ],
    };

    const measuredRes = await client.callTool({ name: "qroma_medir", arguments: { serie, compacto: true } });
    expect(measuredRes.isError, JSON.stringify(measuredRes.content)).not.toBe(true);
    const measured = toolData(measuredRes) as {
      speakingTime?: { words: number; slidesWithNotes: number; totalSlides: number };
      slides: Array<{
        layoutGrid?: { columns: number; gutter: number };
        warnings: Array<{ code: string; truncatedCells?: Array<{ lines?: number; maxLines?: number }> }>;
      }>;
    };
    expect(measured.speakingTime?.slidesWithNotes).toBe(2);
    expect(measured.speakingTime?.totalSlides).toBe(2);
    expect((measured.speakingTime?.words ?? 0) > 20).toBe(true);
    expect(measured.slides[0]?.layoutGrid?.columns).toBe(12);
    expect(measured.slides[0]?.layoutGrid?.gutter).toBe(24);
    const tight = measured.slides[0]?.warnings.find((w) => w.code === "TABLE_TIGHT");
    expect(tight?.truncatedCells?.[0]?.lines).toBe(4);
    expect((tight?.truncatedCells?.[0]?.maxLines ?? 99) < 4).toBe(true);

    // 3) Exporta PDF + PPTX y verifica paridad real de enlaces clicables en ambos archivos.
    const composedRes = await client.callTool({
      name: "qroma_componer",
      arguments: { serie, formato: "ambos", transicion: "fade" },
    });
    expect(composedRes.isError, JSON.stringify(composedRes.content)).not.toBe(true);
    const composed = toolData(composedRes) as {
      directory: string;
      pdf: string;
      pdfLinks: number;
      pptx: string;
      pptxLinks: number;
    };
    dirs.push(composed.directory);
    expect(composed.pdfLinks).toBe(2);
    expect(composed.pptxLinks).toBe(2);

    const pdfText = (await readFile(composed.pdf)).toString("latin1");
    expect(pdfText).toContain("/URI (https://es.wikipedia.org/wiki/Revoluci%C3%B3n_Industrial_\\(prueba\\))");
    expect(pdfText).toContain("/URI (https://qroma.studio/)");

    const pptxZip = unzipSync(await readFile(composed.pptx));
    const slide1Rels = Buffer.from(pptxZip["ppt/slides/_rels/slide1.xml.rels"]!).toString("utf-8");
    const slide2Rels = Buffer.from(pptxZip["ppt/slides/_rels/slide2.xml.rels"]!).toString("utf-8");
    expect(slide1Rels).toContain('TargetMode="External"');
    expect(slide1Rels).toContain("Revoluci%C3%B3n_Industrial_(prueba)");
    expect(slide2Rels).toContain("https://qroma.studio/");
  } finally {
    await client.close();
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  }
});

test("Escala redonda y chartMin por MCP: catálogo, rechazos en barras/rango y normalización en multiLine", async () => {
  const client = await connectQroma();
  try {
    // 1) Catálogo: chartMin aparece solo en multiLine y sparkline, nunca en groupedBar.
    const catRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recursos: ["multiLine", "sparkline", "groupedBar"] },
    });
    expect(catRes.isError).not.toBe(true);
    const catData = toolData(catRes) as {
      recursos: Record<string, { subSchema: { fields: Record<string, string> } }>;
    };
    expect(catData.recursos.multiLine.subSchema.fields.chartMin).toBeTruthy();
    expect(catData.recursos.sparkline.subSchema.fields.chartMin).toBeTruthy();
    expect(catData.recursos.groupedBar.subSchema.fields.chartMin).toBeUndefined();

    // 2) Negativos: rechaza chartMin en barras y cuando supera el mínimo real de la serie.
    const negBar = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "neg-bar-min",
          base: { type: "blank", width: 1600, height: 900 },
          changes: [{
            op: "add", kind: "graphic", name: "BarraMin",
            set: { style: "barChart", x: 80, y: 80, width: 600, height: 300, color: "#147D75", design: { chartValues: [10, 20, 30], chartMin: 5 } },
          }],
        },
      },
    });
    expect(negBar.isError).toBe(true);
    expect(JSON.stringify(negBar.content)).toContain("sparkline, multiLine y dumbbellChart");

    const negHigh = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "neg-high-min",
          base: { type: "blank", width: 1600, height: 900 },
          changes: [{
            op: "add", kind: "graphic", name: "LineasMin",
            set: {
              style: "multiLine", x: 80, y: 80, width: 800, height: 300, color: "#147D75",
              design: {
                chartSeries: [
                  { label: "A", values: [1341, 2000, 3283] },
                  { label: "B", values: [1500, 1800, 2200] },
                ],
                chartMin: 1500,
              },
            },
          }],
        },
      },
    });
    expect(negHigh.isError).toBe(true);
    expect(JSON.stringify(negHigh.content)).toContain("1341");

    // 3) Positivo: normaliza chartMin textual y evita repetir etiquetas con chartDecimals: 0.
    const posRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "pos-chartmin",
          base: { type: "blank", width: 1600, height: 900 },
          changes: [{
            op: "add", kind: "graphic", name: "MultiMinOk",
            set: {
              style: "multiLine", x: 80, y: 80, width: 1158, height: 262, color: "#147D75",
              design: {
                chartSeries: [
                  { label: "EE. UU.", values: [2964, 2998, 1987, 1828] },
                  { label: "Alemania", values: [3283, 2934, 2316, 1341] },
                ],
                chartXValues: [1870, 1900, 1950, 2000],
                chartMin: "1000",
                chartDecimals: 0,
                chartShowGridLabels: true,
                chartSuffix: " h",
              },
            },
          }],
        },
      },
    });
    expect(posRes.isError, JSON.stringify(posRes.content)).not.toBe(true);
    const posData = toolData(posRes) as { warnings: unknown[] };
    expect(posData.warnings).toEqual([]);
  } finally {
    await client.close();
  }
});

test("Paquetes 3 y 4 por MCP: progressRing (resto), waffleChart (WAFFLE_NORMALIZED) y dumbbellChart (chartMin y 2 series)", async () => {
  const client = await connectQroma();
  try {
    // 1) Catálogo: las 3 gráficas editoriales exponen sus campos y notas actualizadas.
    const catRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recursos: ["progressRing", "waffleChart", "dumbbellChart"] },
    });
    expect(catRes.isError).not.toBe(true);
    const catData = toolData(catRes) as {
      recursos: Record<string, { note: string; subSchema: { fields: Record<string, string> } }>;
    };
    expect(catData.recursos.progressRing.subSchema.fields.chartShowValues).toBeTruthy();
    expect(catData.recursos.waffleChart.subSchema.fields.chartValues).toContain("WAFFLE_NORMALIZED");
    expect(catData.recursos.dumbbellChart.subSchema.fields.chartMin).toContain("si es 0");

    // 2) Negativas: dumbbellChart rechaza 3 series y chartMin > mínimo real de chartSeries (1250, no 38).
    const neg3 = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "neg-db-3",
          base: { type: "blank", width: 1200, height: 700 },
          changes: [{
            op: "add", kind: "graphic", name: "Db3",
            set: {
              style: "dumbbellChart", x: 80, y: 80, width: 700, height: 360, color: "#1e3a5f",
              design: {
                chartSeries: [
                  { label: "A", values: [10, 20] },
                  { label: "B", values: [20, 30] },
                  { label: "C", values: [30, 40] },
                ],
              },
            },
          }],
        },
      },
    });
    expect(neg3.isError).toBe(true);
    expect(JSON.stringify(neg3.content)).toContain("exactamente 2 series");

    const negMin = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "neg-db-min",
          base: { type: "blank", width: 1200, height: 700 },
          changes: [{
            op: "add", kind: "graphic", name: "DbMin",
            set: {
              style: "dumbbellChart", x: 80, y: 80, width: 700, height: 360, color: "#1e3a5f",
              design: {
                chartSeries: [
                  { label: "2022", values: [1250, 2800] },
                  { label: "2026", values: [1850, 3900] },
                ],
                chartMin: 2000,
              },
            },
          }],
        },
      },
    });
    expect(negMin.isError).toBe(true);
    expect(JSON.stringify(negMin.content)).toContain("1250");

    // 3) Positivo: waffleChart [40, 40] emite WAFFLE_NORMALIZED [info] y las 3 gráficas miden limpias.
    const posRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        receta: {
          name: "pos-p3-p4",
          base: { type: "blank", width: 1600, height: 900 },
          changes: [
            {
              op: "add", kind: "graphic", name: "Anillo KPI",
              set: {
                style: "progressRing", x: 80, y: 120, width: 320, height: 320, color: "#264c5e",
                design: {
                  progress: 64.2, chartShowValues: true, chartDecimals: 1, chartPercentSpace: true,
                  chartLabels: ["Igual", "por igualar"], chartCenterSubtext: "derechos",
                },
              },
            },
            {
              op: "add", kind: "graphic", name: "Waffle 80",
              set: {
                style: "waffleChart", x: 460, y: 120, width: 300, height: 300, color: "#1e3a5f",
                design: { chartValues: [40, 40] },
              },
            },
            {
              op: "add", kind: "graphic", name: "Mancuernas Salarios",
              set: {
                style: "dumbbellChart", x: 820, y: 120, width: 700, height: 360, color: "#b83a4b",
                design: {
                  chartLabels: ["Jr", "Sr"],
                  chartSeries: [
                    { label: "2022", values: [1250, 5400] },
                    { label: "2026", values: [1850, 7600] },
                  ],
                  chartMin: 1000, chartTickStep: 2500, chartCompact: false, chartPrefix: "$",
                  chartShowValues: true, chartShowGrid: true, chartShowGridLabels: true,
                },
              },
            },
          ],
        },
      },
    });
    expect(posRes.isError, JSON.stringify(posRes.content)).not.toBe(true);
    const posData = toolData(posRes) as { warnings: Array<{ code: string; severity?: string; sum?: number; normalizedTo?: number }> };
    expect(posData.warnings).toEqual([
      expect.objectContaining({ code: "WAFFLE_NORMALIZED", severity: "info", sum: 80, normalizedTo: 100 }),
    ]);
  } finally {
    await client.close();
  }
});

test("MCP: qroma_medir resume animaciones y qroma_componer exporta .qroma + .png + .gif + .webm deterministas", async () => {
  const client = await connectQroma();
  const outDir = await mkdtemp(join(tmpdir(), "qroma-motion-mcp-"));
  const recipe = {
    name: "Tarjeta animada MCP",
    base: { type: "blank", width: 640, height: 640, color: "#0f172a" },
    changes: [
      {
        op: "add", kind: "badge", name: "Titular",
        set: {
          x: 60, y: 60, width: 520, height: 96, color: "#2563eb", ink: "#ffffff",
          text: "Qroma Motion", fontSize: 36, bold: true,
          motion: { entrance: "fadeUp", step: 0 },
        },
      },
      {
        op: "add", kind: "graphic", name: "Anillo KPI",
        set: {
          style: "progressRing", x: 180, y: 200, width: 280, height: 280, color: "#38bdf8",
          design: { progress: 84, chartCenterSubtext: "listo", chartLabelColor: "#ffffff" },
          motion: { entrance: "popScale", step: 1, dataReveal: true },
        },
      },
      {
        op: "add", kind: "graphic", name: "Separador",
        set: {
          style: "ruleLine", x: 100, y: 520, width: 440, height: 10, color: "#38bdf8",
          motion: { entrance: "drawStroke", step: 2 },
        },
      },
    ],
  };

  try {
    // 1) qroma_medir reporta resumen `motion` sin alterar la medición geométrica estática.
    const measureRes = await client.callTool({
      name: "qroma_medir",
      arguments: { compacto: true, receta: recipe },
    });
    expect(measureRes.isError, JSON.stringify(measureRes.content)).not.toBe(true);
    const measured = toolData(measureRes) as {
      motion?: { animatedLayers: number; maxStep: number; totalDurationMs: number };
      warnings: Array<{ code: string }>;
    };
    expect(measured.motion?.animatedLayers).toBe(3);
    expect(measured.motion?.maxStep).toBe(2);
    expect((measured.motion?.totalDurationMs ?? 0)).toBeGreaterThanOrEqual(2400);

    // 2) qroma_componer exporta GIF con el mismo motor determinista y guarda `layer.motion` en `.qroma`.
    const gifRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: recipe,
        directorio: outDir,
        actualizar: true,
        animacion: "gif",
        fps: 12,
        ladoMaximoAnimacion: 360,
      },
    });
    expect(gifRes.isError, JSON.stringify(gifRes.content)).not.toBe(true);
    const gifOut = toolData(gifRes) as { qroma: string; png: string; gif: string; motionFrameCount: number };
    const gifBytes = await readFile(gifOut.gif);
    expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    expect(gifBytes[gifBytes.length - 1]).toBe(0x3b);
    expect(gifOut.motionFrameCount).toBeGreaterThanOrEqual(20);

    // 3) qroma_componer exporta WebM real por WebCodecs en el mismo directorio.
    const webmRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: recipe,
        directorio: outDir,
        actualizar: true,
        animacion: "webm",
        fps: 24,
        ladoMaximoAnimacion: 480,
      },
    });
    expect(webmRes.isError, JSON.stringify(webmRes.content)).not.toBe(true);
    const webmOut = toolData(webmRes) as { webm: string; motionWidth: number; motionHeight: number };
    const webmBytes = await readFile(webmOut.webm);
    expect([...webmBytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect(webmOut.motionWidth % 2).toBe(0);
    expect(webmOut.motionHeight % 2).toBe(0);

    // 4) qroma_abrir recupera intacto `layer.motion` desde el `.qroma` generado.
    const openRes = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: gifOut.qroma },
    });
    expect(openRes.isError, JSON.stringify(openRes.content)).not.toBe(true);
    const opened = toolData(openRes) as { layers: Array<{ name: string; motion?: Record<string, unknown> }> };
    expect(opened.layers.find((l) => l.name === "Anillo KPI")?.motion).toEqual({
      entrance: "popScale",
      step: 1,
      dataReveal: true,
    });
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("MCP Fase 2: qroma_medir resume serie animada, qroma_componer exporta serie a WebM y qroma_presentar a GIF", async () => {
  const client = await connectQroma();
  const outDir = await mkdtemp(join(tmpdir(), "qroma-series-motion-mcp-"));
  const seriesRecipe = {
    name: "Carrusel Fase 2",
    base: { type: "blank", width: 640, height: 640, color: "#0f172a" },
    transition: "push",
    slides: [
      {
        name: "Portada",
        autoAdvanceSeconds: 1.5,
        changes: [
          {
            op: "add", kind: "badge", name: "Titular",
            set: {
              x: 60, y: 240, width: 520, height: 110, color: "#2563eb", ink: "#ffffff",
              text: "Carrusel en movimiento", fontSize: 34, bold: true,
              motion: { entrance: "fadeUp", step: 0 },
            },
          },
        ],
      },
      {
        name: "Gráficas Fase 2",
        autoAdvanceSeconds: 2,
        changes: [
          {
            op: "add", kind: "graphic", name: "Dona",
            set: {
              style: "donutChart", x: 50, y: 50, width: 250, height: 250, color: "#38bdf8",
              design: { chartValues: [60, 25, 15], chartShowValues: true },
              motion: { dataReveal: true, step: 0 },
            },
          },
          {
            op: "add", kind: "graphic", name: "Tendencia",
            set: {
              style: "sparkline", x: 330, y: 60, width: 260, height: 180, color: "#34d399",
              design: { chartValues: [12, 28, 22, 45, 52], chartShowArea: true },
              motion: { dataReveal: true, step: 1 },
            },
          },
          {
            op: "add", kind: "graphic", name: "Waffle",
            set: {
              style: "waffleChart", x: 50, y: 340, width: 230, height: 230, color: "#f59e0b",
              design: { chartValues: [72, 28] },
              motion: { dataReveal: true, step: 2 },
            },
          },
          {
            op: "add", kind: "graphic", name: "Hitos",
            set: {
              style: "timeline", x: 310, y: 350, width: 280, height: 220, color: "#a78bfa",
              design: { chartLabelColor: "#e2e8f0" },
              motion: { dataReveal: true, step: 3 },
            },
          },
        ],
      },
    ],
  };

  try {
    // 1) qroma_medir resume las animaciones a nivel de serie sin alterar las medidas estáticas.
    const measureRes = await client.callTool({
      name: "qroma_medir",
      arguments: { serie: seriesRecipe, soloAvisos: true },
    });
    expect(measureRes.isError, JSON.stringify(measureRes.content)).not.toBe(true);
    const measured = toolData(measureRes) as {
      motion?: { animatedSlides: number; staticSlides: number; totalAnimatedLayers: number; estimatedDurationMs: number };
    };
    expect(measured.motion?.animatedSlides).toBe(2);
    expect(measured.motion?.totalAnimatedLayers).toBe(5);
    expect((measured.motion?.estimatedDurationMs ?? 0)).toBeGreaterThanOrEqual(3000);

    // 2) qroma_componer genera las 2 láminas + el video WebM completo de la serie con transiciones.
    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie: seriesRecipe,
        directorio: outDir,
        actualizar: true,
        animacion: "webm",
        fps: 24,
        ladoMaximoAnimacion: 480,
        transicion: "fade",
      },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);
    const composed = toolData(composeRes) as {
      count: number;
      webm: string;
      motionFrameCount: number;
      motionWidth: number;
      motionHeight: number;
    };
    expect(composed.count).toBe(2);
    expect(composed.motionWidth % 2).toBe(0);
    expect(composed.motionHeight % 2).toBe(0);
    expect(composed.motionFrameCount).toBeGreaterThanOrEqual(60);
    const webmBytes = await readFile(composed.webm);
    expect([...webmBytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);

    // 3) qroma_presentar toma la carpeta de .qroma generados y exporta el GIF animado de la serie.
    const presentRes = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        directorio: outDir,
        formato: "gif",
        fps: 12,
        ladoMaximoAnimacion: 360,
        transicion: "push",
        avanceAutomatico: 1.5,
      },
    });
    expect(presentRes.isError, JSON.stringify(presentRes.content)).not.toBe(true);
    const presented = toolData(presentRes) as { count: number; gif: string; motionFrameCount: number };
    expect(presented.count).toBe(2);
    expect(presented.motionFrameCount).toBeGreaterThanOrEqual(30);
    const gifBytes = await readFile(presented.gif);
    expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    expect(gifBytes[gifBytes.length - 1]).toBe(0x3b);
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("MCP Fase 3: ritmo global doc.motion, velocidad por capa, herencia en serie y velocidad en qroma_presentar", async () => {
  const client = await connectQroma();
  const outDir = await mkdtemp(join(tmpdir(), "qroma-motion-speed-mcp-"));
  try {
    // 1) El catálogo compacto expone `motion` en root.optional y `speed` en layerSet.motion.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: {
        root: { optional: string[] };
        layerSet: { motion: string[]; ranges?: Record<string, string> };
      };
    };
    expect(schemaData.schema.root.optional).toContain("motion");
    expect(schemaData.schema.layerSet.motion).toContain("speed");
    expect(schemaData.schema.layerSet.ranges?.["motion.speed"]).toBe("0.5..2");

    // 2) Serie con ritmo global heredado, velocidad propia por capa y sobrescritura por lámina.
    const seriesRecipe = {
      name: "Ritmo Fase 3",
      base: { type: "blank", width: 640, height: 640, color: "#0f172a" },
      motion: { speed: 0.75, holdSeconds: 2.2 },
      slides: [
        {
          name: "Lámina lenta",
          changes: [
            {
              op: "add", kind: "graphic", name: "Anillo",
              set: {
                style: "progressRing", x: 170, y: 170, width: 300, height: 300, color: "#38bdf8",
                design: { progress: 82 },
                motion: { entrance: "fadeUp", dataReveal: true, step: 1, speed: 0.7 },
              },
            },
          ],
        },
        {
          name: "Lámina ágil",
          motion: { speed: 1.5, holdSeconds: 1.0 },
          changes: [
            {
              op: "add", kind: "badge", name: "Cierre",
              set: {
                x: 100, y: 260, width: 440, height: 110, color: "#2563eb", ink: "#ffffff",
                text: "Ritmo rápido", fontSize: 34, bold: true,
                motion: { entrance: "popScale", step: 0 },
              },
            },
          ],
        },
      ],
    };

    const measureRes = await client.callTool({
      name: "qroma_medir",
      arguments: { serie: seriesRecipe, soloAvisos: true },
    });
    expect(measureRes.isError, JSON.stringify(measureRes.content)).not.toBe(true);
    const measured = toolData(measureRes) as {
      motion?: { animatedSlides: number; estimatedDurationMs: number };
    };
    expect(measured.motion?.animatedSlides).toBe(2);
    // La lámina 1 lenta (0.75 × 0.7) + pausa 2.2 s + lámina 2 ágil (1.5× + 1 s) > 4.5 s.
    expect(measured.motion?.estimatedDurationMs ?? 0).toBeGreaterThan(4500);

    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: { serie: seriesRecipe, directorio: outDir, actualizar: true },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);
    const composed = toolData(composeRes) as { slides: Array<{ qroma: string }> };

    // 3) qroma_abrir confirma que `doc.motion` y `layer.motion.speed` quedaron guardados en los `.qroma`.
    const openFirst = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.slides[0].qroma } });
    const firstDoc = toolData(openFirst) as {
      motion?: { speed?: number; holdSeconds?: number };
      layers: Array<{ name: string; motion?: { speed?: number } }>;
    };
    expect(firstDoc.motion).toEqual({ speed: 0.75, holdSeconds: 2.2 });
    expect(firstDoc.layers.find((l) => l.name === "Anillo")?.motion?.speed).toBe(0.7);

    // 4) qroma_presentar acepta `velocidad` en GIF/WebM (acortando la duración) y la rechaza en PDF.
    const [normalPresent, fastPresent, invalidPdf] = await Promise.all([
      client.callTool({
        name: "qroma_presentar",
        arguments: { directorio: outDir, formato: "gif", fps: 12, ladoMaximoAnimacion: 360, titulo: "Normal" },
      }),
      client.callTool({
        name: "qroma_presentar",
        arguments: { directorio: outDir, formato: "gif", fps: 12, ladoMaximoAnimacion: 360, velocidad: 1.6, titulo: "Rapido" },
      }),
      client.callTool({
        name: "qroma_presentar",
        arguments: { directorio: outDir, formato: "pdf", velocidad: 1.5 },
      }),
    ]);
    expect(normalPresent.isError, JSON.stringify(normalPresent.content)).not.toBe(true);
    expect(fastPresent.isError, JSON.stringify(fastPresent.content)).not.toBe(true);
    expect(invalidPdf.isError).toBe(true);

    const normalData = toolData(normalPresent) as { motionDurationMs: number; gif: string };
    const fastData = toolData(fastPresent) as { motionDurationMs: number; gif: string };
    expect(fastData.motionDurationMs).toBeLessThan(normalData.motionDurationMs);
    const fastBytes = await readFile(fastData.gif);
    expect(fastBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("MCP Fase 4: tabla fila por fila, entradas direccionales y velocidad escalando autoAdvanceSeconds heredado", async () => {
  const client = await connectQroma();
  const outDir = await mkdtemp(join(tmpdir(), "qroma-phase4-mcp-"));
  try {
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    const schemaData = toolData(schemaRes) as {
      schema: { layerSet: { values?: Record<string, string[]> } };
    };
    expect(schemaData.schema.layerSet.values?.["motion.entrance"]).toEqual(
      expect.arrayContaining(["fadeDown", "fadeLeft", "fadeRight"]),
    );

    const seriesRecipe = {
      name: "Serie Fase 4",
      base: { type: "blank", width: 640, height: 640, color: "#0f172a" },
      autoAdvanceSeconds: 4,
      slides: [
        {
          name: "Direccionales",
          changes: [
            {
              op: "add", kind: "badge", name: "Izquierda",
              set: {
                x: 48, y: 260, width: 256, height: 96, color: "#2563eb", ink: "#ffffff",
                text: "Lado A", fontSize: 28, bold: true,
                motion: { entrance: "fadeLeft", step: 0 },
              },
            },
            {
              op: "add", kind: "badge", name: "Derecha",
              set: {
                x: 336, y: 260, width: 256, height: 96, color: "#34d399", ink: "#0f172a",
                text: "Lado B", fontSize: 28, bold: true,
                motion: { entrance: "fadeRight", step: 0 },
              },
            },
          ],
        },
        {
          name: "Tabla animada",
          changes: [
            {
              op: "add", kind: "graphic", name: "Tabla",
              set: {
                style: "table", x: 48, y: 150, width: 544, height: 320, color: "#162033", ink: "#f8fafc",
                design: {
                  tableData: {
                    headers: ["Concepto", "Dato"],
                    rows: [["Duración", "14 días"], ["Pico PC", "697"], ["Reembolso", "100 %"]],
                    highlightRow: 1,
                  },
                },
                motion: { entrance: "fadeDown", dataReveal: true, step: 1 },
              },
            },
          ],
        },
      ],
    };

    const measureRes = await client.callTool({
      name: "qroma_medir",
      arguments: { serie: seriesRecipe, soloAvisos: true },
    });
    expect(measureRes.isError, JSON.stringify(measureRes.content)).not.toBe(true);
    const measured = toolData(measureRes) as {
      motion?: { estimatedDurationMs: number; slideDurationsMs: number[] };
    };
    expect(measured.motion?.slideDurationsMs).toEqual([4000, 4000]);
    expect(measured.motion?.estimatedDurationMs).toBe(8000);

    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: { serie: seriesRecipe, directorio: outDir, actualizar: true },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);

    const presentFast = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        directorio: outDir,
        formato: "gif",
        fps: 12,
        ladoMaximoAnimacion: 360,
        velocidad: 1.25,
        titulo: "Serie F4 Rapida",
      },
    });
    expect(presentFast.isError, JSON.stringify(presentFast.content)).not.toBe(true);
    const presented = toolData(presentFast) as { motionDurationMs: number; gif: string };
    // 8000 ms / 1.25 = 6400 ms exactos al escalar autoAdvanceSeconds heredado.
    expect(presented.motionDurationMs).toBe(6400);
    const gifBytes = await readFile(presented.gif);
    expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("MCP Fase 5: countUp KPI, animaciones de salida y exportación MP4 fast-start en qroma_componer y qroma_presentar", async () => {
  const client = await connectQroma();
  const outDir = await mkdtemp(join(tmpdir(), "qroma-phase5-mcp-"));
  try {
    // 1) El esquema compacto expone countUp y los 7 valores válidos de motion.exit.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: { layerSet: { values?: Record<string, string[]>; motion?: string[] } };
    };
    expect(schemaData.schema.layerSet.values?.["motion.exit"]).toEqual(
      expect.arrayContaining(["none", "fade", "fadeUp", "fadeDown", "fadeLeft", "fadeRight", "popScale"]),
    );

    // 2) Serie de 2 láminas con countUp + exit compuesta directamente a MP4 desde qroma_componer.
    const seriesRecipe = {
      name: "Serie Fase 5",
      base: { type: "blank", width: 640, height: 640, color: "#0f172a" },
      autoAdvanceSeconds: 3,
      slides: [
        {
          name: "KPI conteo",
          changes: [
            {
              op: "add", kind: "text", name: "Cifra KPI",
              set: {
                x: 60, y: 200, width: 520, height: 140, ink: "#38bdf8",
                text: "$200 M", fontSize: 72, bold: true, align: "center",
                motion: { entrance: "fadeUp", countUp: true, exit: "fadeDown", step: 0 },
              },
            },
          ],
        },
        {
          name: "Cierre KPI",
          transition: "wipe",
          changes: [
            {
              op: "add", kind: "badge", name: "Resultado",
              set: {
                x: 90, y: 250, width: 460, height: 110, color: "#2563eb", ink: "#ffffff",
                text: "100 % logrado", fontSize: 34, bold: true,
                motion: { entrance: "popScale", countUp: true, exit: "fade", step: 0 },
              },
            },
          ],
        },
      ],
    };

    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie: seriesRecipe,
        directorio: outDir,
        actualizar: true,
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
      },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);
    const composed = toolData(composeRes) as {
      slides: Array<{ qroma: string }>;
      mp4?: string;
    };
    expect(typeof composed.mp4).toBe("string");
    const composedMp4 = await readFile(composed.mp4!);
    expect(composedMp4.subarray(4, 8).toString("ascii")).toBe("ftyp");
    const composedMoov = composedMp4.indexOf(Buffer.from("moov"));
    const composedMdat = composedMp4.indexOf(Buffer.from("mdat"));
    expect(composedMoov).toBeGreaterThan(8);
    expect(composedMdat).toBeGreaterThan(composedMoov);

    // 3) qroma_abrir confirma persistencia exacta de countUp y exit dentro del archivo .qroma.
    const openedRes = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: composed.slides[0].qroma },
    });
    expect(openedRes.isError, JSON.stringify(openedRes.content)).not.toBe(true);
    const opened = toolData(openedRes) as {
      layers: Array<{ name: string; motion?: { countUp?: boolean; exit?: string } }>;
    };
    expect(opened.layers.find((l) => l.name === "Cifra KPI")?.motion).toMatchObject({
      countUp: true,
      exit: "fadeDown",
    });

    // 4) qroma_presentar re-exporta la carpeta como MP4 acelerado con velocidad 1.25.
    const presentRes = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        directorio: outDir,
        formato: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
        velocidad: 1.25,
        titulo: "Serie F5 MP4",
      },
    });
    expect(presentRes.isError, JSON.stringify(presentRes.content)).not.toBe(true);
    const presented = toolData(presentRes) as { mp4: string; motionDurationMs: number };
    expect(presented.motionDurationMs).toBe(4800);
    const presentedMp4 = await readFile(presented.mp4);
    expect(presentedMp4.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(presentedMp4.indexOf(Buffer.from("moov"))).toBeLessThan(presentedMp4.indexOf(Buffer.from("mdat")));
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

/** Genera un WAV PCM válido de 48 kHz mono para probar pistas de audio locales por MCP sin archivos externos. */
function buildAgentTestWav(seconds = 2): Buffer {
  const sampleRate = 48000;
  const numSamples = Math.round(sampleRate * seconds);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 330 * i) / sampleRate) * 10000), 44 + i * 2);
  }
  return buf;
}

test("MCP Fase 6: choreograph, remasterización .qroma en una llamada con slides[i].base y audio en MP4/WebM", async () => {
  const client = await connectQroma();
  const baseDir = await mkdtemp(join(tmpdir(), "qroma-phase6-base-"));
  const remasterDir = await mkdtemp(join(tmpdir(), "qroma-phase6-remaster-"));
  try {
    // 1) El esquema compacto expone la operación choreograph con sus presets y opciones.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true, operaciones: ["choreograph"] },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: { operations: Record<string, { fields?: string[] }> };
    };
    expect(schemaData.schema.operations.choreograph).toBeDefined();

    // 2) Crea 2 láminas .qroma estáticas con transición push y pausa de 3 s en su metadato de serie.
    const initialSeries = {
      name: "Serie Base F6",
      base: { type: "blank", width: 640, height: 640, color: "#0f172a" },
      transition: "push",
      autoAdvanceSeconds: 3,
      slides: [
        {
          name: "Portada KPI",
          changes: [
            {
              op: "add", kind: "text", name: "KPI",
              set: {
                x: 60, y: 180, width: 520, height: 140, ink: "#38bdf8",
                text: "$320 M", fontSize: 72, bold: true, align: "center",
              },
            },
          ],
        },
        {
          name: "Cierre F6",
          changes: [
            {
              op: "add", kind: "badge", name: "Resultado",
              set: {
                x: 90, y: 240, width: 460, height: 110, color: "#2563eb", ink: "#ffffff",
                text: "+94 % alcance", fontSize: 34, bold: true,
              },
            },
          ],
        },
      ],
    };
    const baseCompose = await client.callTool({
      name: "qroma_componer",
      arguments: { serie: initialSeries, directorio: baseDir, actualizar: true },
    });
    expect(baseCompose.isError, JSON.stringify(baseCompose.content)).not.toBe(true);
    const baseSlides = (toolData(baseCompose) as { slides: Array<{ qroma: string }> }).slides;

    const wavPath = join(remasterDir, "pista.wav");
    await writeFile(wavPath, buildAgentTestWav(2));

    // 3) Remasteriza ambos .qroma en UNA sola llamada (sin base raíz), aplicando choreograph y exportando MP4 con audio.
    const remasterRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie: {
          name: "Serie Remaster F6",
          slides: [
            {
              base: { type: "qroma", path: baseSlides[0].qroma },
              changes: [{ op: "choreograph", preset: "editorial", withExit: true }],
            },
            {
              base: { type: "qroma", path: baseSlides[1].qroma },
              changes: [{ op: "choreograph", preset: "dinamico", withExit: true }],
            },
          ],
        },
        directorio: remasterDir,
        actualizar: true,
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
        audio: wavPath,
        volumenAudio: 0.75,
        desvanecidoAudio: 0.5,
      },
    });
    expect(remasterRes.isError, JSON.stringify(remasterRes.content)).not.toBe(true);
    const remastered = toolData(remasterRes) as {
      slides: Array<{ qroma: string }>;
      mp4?: string;
    };
    expect(typeof remastered.mp4).toBe("string");
    const mp4Bytes = await readFile(remastered.mp4!);
    expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(mp4Bytes.indexOf(Buffer.from("moov"))).toBeLessThan(mp4Bytes.indexOf(Buffer.from("mdat")));
    expect(mp4Bytes.includes(Buffer.from("vide"))).toBe(true);
    expect(mp4Bytes.includes(Buffer.from("soun"))).toBe(true);
    expect(mp4Bytes.includes(Buffer.from("mp4a"))).toBe(true);
    expect(mp4Bytes.includes(Buffer.from("esds"))).toBe(true);

    // Verifica con qroma_abrir que la remasterización conservó transición/autoAdvance heredados y agregó motion.
    const openedSlide1 = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: remastered.slides[0].qroma },
    });
    expect(openedSlide1.isError, JSON.stringify(openedSlide1.content)).not.toBe(true);
    const doc1 = toolData(openedSlide1) as {
      series?: { transition?: string; autoAdvanceSeconds?: number };
      layers: Array<{ name: string; motion?: { entrance?: string; exit?: string; countUp?: boolean } }>;
    };
    expect(doc1.series).toMatchObject({ transition: "push", autoAdvanceSeconds: 3 });
    expect(doc1.layers.find((l) => l.name === "KPI")?.motion).toMatchObject({
      entrance: "fadeUp",
      countUp: true,
    });
    expect(doc1.layers.find((l) => l.name === "KPI")?.motion?.exit).not.toBe("none");

    // 4) qroma_presentar exporta WebM con pista Opus incrustada usando el mismo archivo de audio.
    const webmRes = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        directorio: remasterDir,
        formato: "webm",
        fps: 12,
        ladoMaximoAnimacion: 360,
        audio: wavPath,
        inicioAudio: 0.2,
        volumenAudio: 0.6,
        titulo: "Serie F6 WebM Audio",
      },
    });
    expect(webmRes.isError, JSON.stringify(webmRes.content)).not.toBe(true);
    const webmOut = toolData(webmRes) as { webm: string };
    const webmBytes = await readFile(webmOut.webm);
    expect(webmBytes.subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    expect(webmBytes.includes(Buffer.from("A_OPUS"))).toBe(true);
    expect(webmBytes.includes(Buffer.from("OpusHead"))).toBe(true);

    // 5) Rechaza explícitamente combinar audio con formatos sin sonido (GIF y PDF).
    const badGif = await client.callTool({
      name: "qroma_presentar",
      arguments: { directorio: remasterDir, formato: "gif", audio: wavPath },
    });
    expect(badGif.isError).toBe(true);
    const badPdf = await client.callTool({
      name: "qroma_presentar",
      arguments: { directorio: remasterDir, formato: "pdf", audio: wavPath },
    });
    expect(badPdf.isError).toBe(true);
  } finally {
    await client.close();
    await rm(baseDir, { recursive: true, force: true });
    await rm(remasterDir, { recursive: true, force: true });
  }
});

test("MCP Fase 7: textReveal, camera Ken Burns, ambientBackground y transiciones slideUp/zoom en MP4 y PPTX", async () => {
  const client = await connectQroma();
  const outDir = await mkdtemp(join(tmpdir(), "qroma-phase7-mcp-"));
  try {
    // 1) El esquema compacto expone textReveal y camera dentro de layerSet.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema: { layerSet: { values?: Record<string, string[]> } };
    };
    expect(schemaData.schema.layerSet.values?.["motion.textReveal"]).toEqual(
      expect.arrayContaining(["none", "words", "lines", "highlight"]),
    );
    expect(schemaData.schema.layerSet.values?.["motion.camera"]).toEqual(
      expect.arrayContaining(["none", "zoomIn", "zoomOut", "panLeft", "panRight"]),
    );

    // 2) Compone una serie de 2 láminas con textReveal, camera, ambientBackground y slideUp/zoom a PPTX + MP4.
    const seriesRecipe = {
      name: "Serie Fase 7",
      base: { type: "blank", width: 480, height: 480, color: "#0b1120" },
      autoAdvanceSeconds: 2.5,
      slides: [
        {
          name: "Portada F7",
          motion: { ambientBackground: "drift" },
          changes: [
            { op: "edit", layer: "Fondo", set: { style: "backgroundAurora", color: "#0b1120", design: { middleColor: "#1d4ed8", endColor: "#f43f5e" } } },
            {
              op: "add", kind: "text", name: "Titular",
              set: {
                x: 32, y: 32, width: 416, height: 90, ink: "#f8fafc",
                text: "Tipografía viva en Qroma", fontSize: 34, bold: true,
                motion: { textReveal: "words" },
              },
            },
            {
              op: "add", kind: "photo", name: "Foto",
              set: {
                x: 32, y: 160, width: 416, height: 260, assetId: "studio-laptop",
                fit: "cover", style: "photoRounded", motion: { camera: "zoomIn" },
              },
            },
          ],
        },
        {
          name: "Cierre F7",
          transition: "slideUp",
          changes: [
            {
              op: "add", kind: "text", name: "Cierre",
              set: {
                x: 32, y: 180, width: 416, height: 100, ink: "#34d399",
                text: "Segunda lámina", fontSize: 36, bold: true, align: "center",
                motion: { textReveal: "lines" },
              },
            },
          ],
        },
      ],
    };
    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie: seriesRecipe,
        directorio: outDir,
        actualizar: true,
        formato: "pptx",
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
      },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);
    const composed = toolData(composeRes) as {
      slides: Array<{ qroma: string }>;
      pptx?: string;
      mp4?: string;
    };
    expect(typeof composed.pptx).toBe("string");
    expect(typeof composed.mp4).toBe("string");

    // Verifica transición OOXML <p:push dir="u"/> en slide2.xml y MP4 fast-start válido.
    const pptxZip = unzipSync(await readFile(composed.pptx!));
    expect(strFromU8(pptxZip["ppt/slides/slide2.xml"])).toContain('<p:push dir="u"/>');
    const mp4Bytes = await readFile(composed.mp4!);
    expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(mp4Bytes.indexOf(Buffer.from("moov"))).toBeLessThan(mp4Bytes.indexOf(Buffer.from("mdat")));

    // Verifica persistencia en .qroma con qroma_abrir.
    const openedRes = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: composed.slides[0].qroma },
    });
    expect(openedRes.isError, JSON.stringify(openedRes.content)).not.toBe(true);
    const opened = toolData(openedRes) as {
      motion?: { ambientBackground?: string };
      layers: Array<{ name: string; motion?: { textReveal?: string; camera?: string } }>;
    };
    expect(opened.motion?.ambientBackground).toBe("drift");
    expect(opened.layers.find((l) => l.name === "Titular")?.motion?.textReveal).toBe("words");
    expect(opened.layers.find((l) => l.name === "Foto")?.motion?.camera).toBe("zoomIn");

    // Verifica rechazo explícito de `camera` en una capa de texto.
    const badCamera = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Camera en texto",
          base: { type: "blank", width: 400, height: 400 },
          changes: [
            { op: "add", kind: "text", name: "T", set: { x: 20, y: 20, width: 200, height: 60, text: "Hola", motion: { camera: "zoomIn" } } },
          ],
        },
      },
    });
    expect(badCamera.isError).toBe(true);
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Fase 7.1 por MCP: maskUp, typewriter, panUp, bounceIn, tiltIn, wipeLeft, spinSlow, flow y transiciones slideDown/zoomOut/fadeBlack en MP4 y PPTX", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "qroma-mcp-f71-"));
  const client = await connectQroma();
  try {
    const seriesRecipe = {
      name: "Serie Fase 7.1 MCP",
      base: { type: "blank", width: 480, height: 480, color: "#0b1120" },
      autoAdvanceSeconds: 2,
      slides: [
        {
          name: "Apertura F71",
          motion: { ambientBackground: "flow", speed: 1, holdSeconds: 0.8 },
          changes: [
            { op: "edit", layer: "Fondo", set: { style: "backgroundAurora", color: "#0b1120", design: { middleColor: "#1d4ed8", endColor: "#e11d48", angle: 45, balance: 55 } } },
            {
              op: "add", kind: "text", name: "Titular",
              set: {
                x: 32, y: 36, width: 416, height: 110, ink: "#ffffff",
                text: "Cortina editorial\nFase 7.1", fontSize: 34, bold: true,
                motion: { entrance: "wipeLeft", textReveal: "maskUp", exit: "zoomOut", step: 0 },
              },
            },
            {
              op: "add", kind: "photo", name: "Foto",
              set: {
                x: 32, y: 170, width: 220, height: 260, assetId: "studio-laptop", fit: "cover",
                motion: { entrance: "bounceIn", camera: "panUp", step: 1 },
              },
            },
            {
              op: "add", kind: "graphic", name: "Sello",
              set: {
                x: 290, y: 200, width: 140, height: 140, style: "waxSeal", color: "#f59e0b",
                motion: { entrance: "tiltIn", idle: "spinSlow", exit: "tiltOut", step: 2 },
              },
            },
          ],
        },
        {
          name: "Cierre F71",
          transition: "fadeBlack",
          changes: [
            {
              op: "add", kind: "text", name: "Maquina",
              set: {
                x: 32, y: 180, width: 416, height: 100, ink: "#fbbf24",
                text: "Máquina de escribir", fontSize: 34, bold: true, align: "center",
                motion: { textReveal: "typewriter", idle: "shimmer" },
              },
            },
          ],
        },
      ],
    };

    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie: seriesRecipe,
        directorio: outDir,
        actualizar: true,
        formato: "pptx",
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
      },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);
    const composed = toolData(composeRes) as {
      slides: Array<{ qroma: string }>;
      pptx?: string;
      mp4?: string;
    };
    expect(typeof composed.pptx).toBe("string");
    expect(typeof composed.mp4).toBe("string");

    // Verifica <p:fade thruBlk="1"/> en slide2.xml y MP4 fast-start válido.
    const pptxZip = unzipSync(await readFile(composed.pptx!));
    expect(strFromU8(pptxZip["ppt/slides/slide2.xml"])).toContain('<p:fade thruBlk="1"/>');
    const mp4Bytes = await readFile(composed.mp4!);
    expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(mp4Bytes.indexOf(Buffer.from("moov"))).toBeLessThan(mp4Bytes.indexOf(Buffer.from("mdat")));

    // Verifica persistencia en .qroma con qroma_abrir.
    const openedRes = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: composed.slides[0].qroma },
    });
    expect(openedRes.isError, JSON.stringify(openedRes.content)).not.toBe(true);
    const opened = toolData(openedRes) as {
      motion?: { ambientBackground?: string };
      layers: Array<{ name: string; motion?: { entrance?: string; textReveal?: string; camera?: string; idle?: string; exit?: string } }>;
    };
    expect(opened.motion?.ambientBackground).toBe("flow");
    expect(opened.layers.find((l) => l.name === "Titular")?.motion).toMatchObject({ entrance: "wipeLeft", textReveal: "maskUp", exit: "zoomOut" });
    expect(opened.layers.find((l) => l.name === "Foto")?.motion).toMatchObject({ entrance: "bounceIn", camera: "panUp" });
    expect(opened.layers.find((l) => l.name === "Sello")?.motion).toMatchObject({ entrance: "tiltIn", idle: "spinSlow", exit: "tiltOut" });
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Fase 7.2 por MCP: textMarquee vivo, blurIn/blurOut, wipeUp, nudge, cursor typewriter y rechazo de marquee en texto normal", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "qroma-mcp-f72-"));
  const client = await connectQroma();
  try {
    const recipe = {
      name: "Showcase Fase 7.2 MCP",
      base: { type: "blank", width: 480, height: 480, color: "#0b1120" },
      motion: { speed: 1, holdSeconds: 0.8 },
      changes: [
        {
          op: "add", kind: "text", name: "Banda",
          set: {
            x: 0, y: 24, width: 480, height: 52, style: "textMarquee", ink: "#38bdf8",
            text: "QROMA · FASE 7.2", fontSize: 28, bold: true,
            motion: { idle: "marquee" },
          },
        },
        {
          op: "add", kind: "text", name: "Enfoque",
          set: {
            x: 32, y: 120, width: 416, height: 90, ink: "#ffffff",
            text: "Enfoque blurIn", fontSize: 36, bold: true,
            motion: { entrance: "blurIn", exit: "blurOut", textReveal: "typewriter", step: 0 },
          },
        },
        {
          op: "add", kind: "badge", name: "CTA",
          set: {
            x: 90, y: 310, width: 300, height: 68, color: "#fbbf24", ink: "#0b1120",
            text: "Acción", fontSize: 26, bold: true,
            motion: { entrance: "wipeUp", idle: "nudge", step: 1 },
          },
        },
      ],
    };

    const composeRes = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: recipe,
        directorio: outDir,
        actualizar: true,
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
      },
    });
    expect(composeRes.isError, JSON.stringify(composeRes.content)).not.toBe(true);
    const composed = toolData(composeRes) as { qroma: string; mp4?: string };
    expect(typeof composed.mp4).toBe("string");
    const mp4Bytes = await readFile(composed.mp4!);
    expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");

    const openedRes = await client.callTool({ name: "qroma_abrir", arguments: { ruta: composed.qroma } });
    expect(openedRes.isError, JSON.stringify(openedRes.content)).not.toBe(true);
    const opened = toolData(openedRes) as {
      layers: Array<{ name: string; motion?: { entrance?: string; exit?: string; idle?: string; textReveal?: string } }>;
    };
    expect(opened.layers.find((l) => l.name === "Banda")?.motion).toMatchObject({ idle: "marquee" });
    expect(opened.layers.find((l) => l.name === "Enfoque")?.motion).toMatchObject({ entrance: "blurIn", exit: "blurOut", textReveal: "typewriter" });
    expect(opened.layers.find((l) => l.name === "CTA")?.motion).toMatchObject({ entrance: "wipeUp", idle: "nudge" });

    // Verifica rechazo estricto de `idle: "marquee"` en un texto normal (no textMarquee).
    const badMarquee = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Marquee inválido",
          base: { type: "blank", width: 400, height: 400 },
          changes: [
            { op: "add", kind: "text", name: "T", set: { x: 20, y: 20, width: 200, height: 60, text: "Hola", motion: { idle: "marquee" } } },
          ],
        },
      },
    });
    expect(badMarquee.isError).toBe(true);
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("Fase 8 Lote 2 por MCP: audioPreset offline genera MP4 con pista AAC-LC sin archivo externo y rechaza combinarlo con audio", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "qroma-mcp-f8-l2-"));
  const client = await connectQroma();
  try {
    const res = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          name: "Audio offline F8",
          base: { type: "blank", width: 360, height: 360, color: "#0b1120" },
          motion: { holdSeconds: 1.2 },
          changes: [
            { op: "add", kind: "text", name: "T", set: { x: 20, y: 120, width: 320, height: 80, ink: "#ffffff", text: "Audio offline", fontSize: 32, bold: true, align: "center", motion: { entrance: "fadeUp" } } },
          ],
        },
        directorio: outDir,
        actualizar: true,
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
        audioPreset: "editorial",
        volumenAudio: 0.75,
        entradaAudio: 0.3,
        desvanecidoAudio: 0.6,
      },
    });
    expect(res.isError, JSON.stringify(res.content)).not.toBe(true);
    const composed = toolData(res) as { mp4?: string; qroma?: string };
    expect(typeof composed.mp4).toBe("string");
    expect(typeof composed.qroma).toBe("string");
    const mp4Bytes = await readFile(composed.mp4!);
    expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(mp4Bytes.includes(Buffer.from("mp4a"))).toBe(true);

    // `qroma_presentar` también debe propagar `audioPreset` y sus ajustes sin perderlos en `exportDeckFromQromaFiles`.
    const presented = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        archivos: [composed.qroma!],
        formato: "mp4",
        titulo: "Audio offline presentar",
        salida: outDir,
        fps: 12,
        ladoMaximoAnimacion: 360,
        audioPreset: "calma",
        volumenAudio: 0.8,
        entradaAudio: 0.2,
        desvanecidoAudio: 0.5,
      },
    });
    expect(presented.isError, JSON.stringify(presented.content)).not.toBe(true);
    const presentedData = toolData(presented) as { mp4?: string };
    expect(typeof presentedData.mp4).toBe("string");
    const presentedBytes = await readFile(presentedData.mp4!);
    expect(presentedBytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(presentedBytes.includes(Buffer.from("mp4a"))).toBe(true);

    const conflict = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: { name: "Conflicto", base: { type: "blank", width: 360, height: 360 }, changes: [] },
        directorio: outDir,
        actualizar: true,
        animacion: "mp4",
        audio: "/tmp/no-existe.wav",
        audioPreset: "calma",
      },
    });
    expect(conflict.isError).toBe(true);

    const invalidPresetFormat = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        archivos: [composed.qroma!],
        formato: "pdf",
        salida: outDir,
        audioPreset: "editorial",
      },
    });
    expect(invalidPresetFormat.isError).toBe(true);

    // Regresiones de auditoría Fases 1–8 por MCP:
    // 1. Esquema compacto incluye los 16 `motion.entrance`, `doc.motion` en raíz y `choreograph.ranges.speed`.
    const catRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true },
    });
    expect(catRes.isError, JSON.stringify(catRes.content)).not.toBe(true);
    const catData = toolData(catRes) as {
      schema?: {
        motion?: { fields?: string[] };
        operations?: Record<string, { ranges?: Record<string, string> }>;
        layerSet?: { values?: Record<string, unknown[]> };
      };
    };
    expect(catData.schema?.layerSet?.values?.["motion.entrance"]?.length).toBe(16);
    expect(catData.schema?.motion?.fields).toContain("ambientBackground");
    expect(catData.schema?.operations?.choreograph?.ranges?.speed).toBeTruthy();

    // 2. Serie compartiendo una misma base `.qroma` en `qroma_medir` NO debe fugar capas ni `motion` entre láminas.
    const seriesRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        serie: {
          name: "Base compartida sin fugas",
          base: { type: "qroma", path: composed.qroma! },
          slides: [
            {
              name: "Lámina 1",
              changes: [
                { op: "add", kind: "text", name: "SoloUno", set: { x: 20, y: 20, width: 200, height: 40, text: "Uno", ink: "#ffffff", fontSize: 20 } },
                { op: "coreografía", preset: "dinamico" },
              ],
            },
            {
              name: "Lámina 2",
              changes: [
                { op: "edit", layer: "T", set: { design: { textCurve: 20 }, motion: { step: 2 } } },
              ],
            },
          ],
        },
      },
    });
    expect(seriesRes.isError, JSON.stringify(seriesRes.content)).not.toBe(true);
    const seriesData = toolData(seriesRes) as { slides?: Array<{ layers?: Array<{ name?: string }> }> };
    expect(seriesData.slides?.[0]?.layers?.length).toBe(3);
    expect(seriesData.slides?.[1]?.layers?.length).toBe(2);
    expect(seriesData.slides?.[1]?.layers?.some((layer) => layer.name === "SoloUno")).toBe(false);

    // Fase 9 por MCP: `doc.motion.feel` aparece en catálogo compacto y persiste intacto en `.qroma` y MP4 con audio DSP.
    const catF9 = toolData(catRes) as { schema?: { motion?: { values?: Record<string, unknown> } } };
    expect(catF9.schema?.motion?.values?.feel).toEqual(["suave", "agil", "elastico"]);

    const f9Res = await client.callTool({
      name: "qroma_componer",
      arguments: {
        receta: {
          name: "Fase 9 Feel",
          base: { type: "blank", width: 360, height: 360, color: "#0f172a" },
          motion: { feel: "elastico", holdSeconds: 1.2 },
          changes: [
            { op: "add", kind: "badge", name: "CTA", set: { x: 60, y: 140, width: 240, height: 80, color: "#38bdf8", ink: "#0f172a", text: "Fase 9", fontSize: 28, bold: true, motion: { entrance: "popScale" } } },
          ],
        },
        directorio: outDir,
        actualizar: true,
        animacion: "mp4",
        fps: 12,
        ladoMaximoAnimacion: 360,
        audioPreset: "calma",
        volumenAudio: 0.8,
      },
    });
    expect(f9Res.isError, JSON.stringify(f9Res.content)).not.toBe(true);
    const f9Data = toolData(f9Res) as { mp4?: string; qroma?: string };
    const f9Mp4 = await readFile(f9Data.mp4!);
    expect(f9Mp4.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect(f9Mp4.includes(Buffer.from("mp4a"))).toBe(true);

    const openedF9 = await client.callTool({
      name: "qroma_abrir",
      arguments: { ruta: f9Data.qroma! },
    });
    expect(openedF9.isError, JSON.stringify(openedF9.content)).not.toBe(true);
    const openedF9Data = toolData(openedF9) as { motion?: { feel?: string; holdSeconds?: number } };
    expect(openedF9Data.motion?.feel).toBe("elastico");

    // Fase 10 por MCP: `qroma_medir` emite `MOTION_HOLD_TIGHT` + `recommendedHoldSeconds`,
    // `choreograph` con `autoHold: true` ajusta la pausa sin `MOTION_NO_STAGGER`, y el MP4 sale con slug limpio.
    const f10Measure = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Fase 10 Lectura",
          base: { type: "blank", width: 1080, height: 1080, color: "#0f172a" },
          motion: { holdSeconds: 1.0 },
          changes: [
            { op: "add", kind: "text", name: "Titular", set: { x: 80, y: 90, width: 920, height: 140, ink: "#f8fafc", fontSize: 38, bold: true, text: "Cómo evoluciona el oficio humano frente a cada ola tecnológica documentada en dos siglos", motion: { entrance: "fadeUp", step: 1 } } },
            { op: "add", kind: "text", name: "Cuerpo", set: { x: 80, y: 260, width: 920, height: 220, ink: "#cbd5e1", fontSize: 24, text: "La automatización desplaza tareas repetitivas pero multiplica la demanda cuando bajan los costos, abriendo ocupaciones nuevas que antes no existían en ningún censo histórico laboral.", motion: { entrance: "fade", step: 2 } } },
          ],
        },
        soloAvisos: true,
      },
    });
    expect(f10Measure.isError, JSON.stringify(f10Measure.content)).not.toBe(true);
    const f10MData = toolData(f10Measure) as {
      warnings?: Array<{ code?: string; recommendedHoldSeconds?: number }>;
      motion?: { recommendedHoldSeconds?: number };
    };
    expect(f10MData.warnings?.some((w) => w.code === "MOTION_HOLD_TIGHT")).toBe(true);
    expect(f10MData.motion?.recommendedHoldSeconds).toBeGreaterThanOrEqual(2.0);

    const f10SeriesDir = await mkdtemp(join(tmpdir(), "qroma-f10-"));
    try {
      const f10Compose = await client.callTool({
        name: "qroma_componer",
        arguments: {
          serie: {
            name: "Serie Fase 10 · Animada",
            base: { type: "blank", width: 400, height: 400, color: "#0f172a" },
            motion: { feel: "suave" },
            slides: [
              {
                name: "01 Portada",
                changes: [
                  { op: "add", kind: "text", name: "Eyebrow", set: { x: 32, y: 24, width: 320, height: 22, ink: "#94a3b8", fontSize: 13, text: "EDICIÓN 2026" } },
                  { op: "add", kind: "text", name: "Título", set: { x: 32, y: 72, width: 336, height: 96, ink: "#f8fafc", fontSize: 32, bold: true, text: "Texto largo de lectura para probar pausa automática en serie animada" } },
                  { op: "add", kind: "graphic", name: "Progreso", set: { style: "progressBar", x: 32, y: 364, width: 336, height: 10, color: "#38bdf8", design: { progress: 50 } } },
                  { op: "choreograph", preset: "editorial", autoHold: true },
                ],
              },
              {
                name: "02 Cierre",
                changes: [
                  { op: "add", kind: "text", name: "Cierre", set: { x: 32, y: 120, width: 336, height: 96, ink: "#f8fafc", fontSize: 34, bold: true, text: "60 %" } },
                  { op: "choreograph", preset: "datos", autoHold: true },
                ],
              },
            ],
          },
          directorio: f10SeriesDir,
          actualizar: true,
          animacion: "mp4",
          fps: 12,
          ladoMaximoAnimacion: 400,
          audioPreset: "editorial",
        },
      });
      expect(f10Compose.isError, JSON.stringify(f10Compose.content)).not.toBe(true);
      const f10Data = toolData(f10Compose) as { mp4?: string };
      expect(f10Data.mp4?.endsWith("serie-fase-10-animada.mp4")).toBe(true);
      const f10Bytes = await readFile(f10Data.mp4!);
      expect(f10Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
      expect(f10Bytes.includes(Buffer.from("mp4a"))).toBe(true);
    } finally {
      await rm(f10SeriesDir, { recursive: true, force: true });
    }
  } finally {
    await client.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test("MCP Fase 11: merge parcial de slides[i].motion, holdSeconds hasta 12 s, MOTION_NO_STAGGER sin marco, sugerencias style-word y darkOutline", async () => {
  const client = await connectQroma();
  try {
    // Lote 5: detección de contorno oscuro en recortes transparentes del catálogo.
    const f11Catalog = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-garabato-confundido" },
    });
    expect(f11Catalog.isError, JSON.stringify(f11Catalog.content)).not.toBe(true);
    const f11Card = toolData(f11Catalog) as { darkOutline?: boolean; note?: string };
    expect(f11Card.darkOutline).toBe(true);
    expect(f11Card.note).toContain("photoStickerWidth");

    // Lote 4: sugerencias de texto cercano y acumulación de múltiples errores `style-word` en una misma lámina.
    const f11StyleErr = await client.callTool({
      name: "qroma_medir",
      arguments: {
        receta: {
          name: "Fase 11 StyleWord",
          base: { type: "blank", width: 800, height: 600, color: "#f7f2e8" },
          changes: [
            { op: "add", kind: "text", name: "T", set: { x: 40, y: 40, width: 700, height: 140, fontSize: 32, ink: "#111827", text: "Arabia Saudita no escapa del reto del petróleo" } },
            { op: "style-word", layer: "T", match: "el reto", set: { bold: true } },
            { op: "style-word", layer: "T", match: "petroleo", set: { ink: "#d9383a" } },
          ],
        },
      },
    });
    expect(f11StyleErr.isError).toBe(true);
    const errText = JSON.stringify(f11StyleErr.content);
    expect(errText).toContain("¿Quisiste decir «del reto»?");
    expect(errText).toContain("¿Quisiste decir «petróleo»?");

    // Lotes 1, 2 y 3: merge parcial de `slides[i].motion`, pausa hasta 12 s / `holdPace: "pausado"` y cero `MOTION_NO_STAGGER` en `shared`.
    const f11Series = await client.callTool({
      name: "qroma_medir",
      arguments: {
        serie: {
          name: "Fase 11 Serie",
          base: { type: "blank", width: 1080, height: 1350, color: "#111827" },
          motion: { speed: 0.72, feel: "suave", holdPace: "pausado" },
          shared: [
            { op: "add", kind: "graphic", name: "Barra", set: { style: "progressBar", x: 72, y: 54, width: 936, height: 10, color: "#f59e0b", design: { progress: "$progreso" }, motion: { entrance: "fade", step: 0 } } },
            { op: "add", kind: "text", name: "Encabezado", set: { x: 72, y: 84, width: 520, height: 30, fontSize: 18, ink: "#94a3b8", text: "DATOS 2026", motion: { entrance: "fade", step: 0 } } },
            { op: "add", kind: "text", name: "Contador", set: { x: 820, y: 82, width: 188, height: 32, fontSize: 20, ink: "#f59e0b", align: "right", text: "$numPad / $total", motion: { entrance: "fade", step: 0 } } },
            { op: "add", kind: "graphic", name: "LineaPie", set: { style: "ruleLine", x: 72, y: 1246, width: 936, height: 8, color: "#1e293b", motion: { entrance: "fade", step: 0 } } },
          ],
          slides: [
            {
              name: "01 Portada",
              motion: { ambientBackground: "flow" },
              changes: [
                { op: "edit", layer: "Fondo", set: { style: "backgroundAurora", color: "#111827", design: { middleColor: "#1e293b", endColor: "#0f3d3e" } } },
                { op: "add", kind: "text", name: "Titular", set: { x: 72, y: 240, width: 936, height: 220, fontSize: 56, bold: true, ink: "#f8f4ec", text: "Una explicación completa con contexto suficiente para probar la pausa pausada", motion: { entrance: "fadeUp", step: 1 } } },
              ],
            },
            {
              name: "02 Pausa 16s",
              motion: { holdSeconds: 16 },
              changes: [
                { op: "add", kind: "text", name: "Cierre", set: { x: 72, y: 240, width: 936, height: 140, fontSize: 56, bold: true, ink: "#f8f4ec", text: "Pausa larga válida de 16 segundos", motion: { entrance: "fadeUp", step: 1 } } },
              ],
            },
            {
              name: "03 Presentacion 20s",
              motion: { holdPace: "presentacion" },
              changes: [
                { op: "add", kind: "text", name: "Exposicion", set: { x: 72, y: 220, width: 936, height: 220, fontSize: 44, bold: true, ink: "#f8f4ec", text: "Lámina de presentación narrada con suficiente texto para que holdPace presentacion asigne pausa holgada", motion: { entrance: "fadeUp", step: 1 } } },
              ],
            },
          ],
        },
        soloAvisos: true,
      },
    });
    expect(f11Series.isError, JSON.stringify(f11Series.content)).not.toBe(true);
    const f11SData = toolData(f11Series) as {
      slides: Array<{ warnings: Array<{ code?: string }>; motion?: { speed?: number; holdMs?: number; totalDurationMs?: number } }>;
    };
    expect(f11SData.slides.every((s) => !s.warnings.some((w) => w.code === "MOTION_NO_STAGGER"))).toBe(true);
    expect(f11SData.slides[0].motion?.speed).toBe(0.72);
    expect(f11SData.slides[0].motion?.holdMs ?? 0).toBeGreaterThanOrEqual(2600);
    expect(f11SData.slides[1].motion?.speed).toBe(0.72);
    expect(f11SData.slides[1].motion?.holdMs).toBe(16000);
    expect(f11SData.slides[1].motion?.totalDurationMs ?? 0).toBeGreaterThan(16500);
    expect(f11SData.slides[2].motion?.speed).toBe(0.72);
    expect(f11SData.slides[2].motion?.holdMs ?? 0).toBeGreaterThanOrEqual(10000);
    expect(f11SData.slides[2].motion?.holdMs ?? 0).toBeLessThanOrEqual(20000);
  } finally {
    await client.close();
  }
});

test("Fase 12 MCP: decorative en gráfico, cameraIntensity + PHOTO_ZONE_CAMERA_CROP, group-motion y vistaAnimacion", async () => {
  test.setTimeout(120000);
  const client = await connectQroma();
  try {
    // 1. Gráfico decorativo sobre boleto (0 CUTOUT_CONTENT_OVERFLOW), cámara con keepZone y grupo animado con storyboard PNG.
    const recetaBase = {
      name: "Fase 12 MCP",
      base: { type: "blank", width: 1080, height: 1350, color: "#fbf5ec" },
      changes: [
        {
          op: "add",
          kind: "photo",
          name: "Foto borde",
          set: {
            x: 240, y: 140, width: 600, height: 600,
            assetId: "studio-taza-cafe", fit: "cover", focusX: 0.5, focusY: 0.5,
            design: { photoKeepZones: [{ label: "Borde superior", x: 0.3, y: 0.02, width: 0.4, height: 0.08 }] },
            motion: { camera: "zoomIn", cameraIntensity: "strong" },
          },
        },
        { op: "add", kind: "graphic", name: "Boleto F12", set: { style: "ticket", x: 96, y: 1040, width: 888, height: 136, color: "#f4e4d6" } },
        {
          op: "add", kind: "graphic", name: "Sello lacre",
          set: { style: "waxSeal", x: 910, y: 1024, width: 84, height: 84, color: "#c8374b", design: { decorative: true } },
        },
        {
          op: "add", kind: "graphic", name: "Corazón lacre",
          set: { style: "heart", x: 934, y: 1048, width: 36, height: 34, color: "#fbf5ec", design: { decorative: true } },
        },
        { op: "group", name: "Sello completo", layers: ["Sello lacre", "Corazón lacre"], motion: { entrance: "bounceIn", step: 2, idle: "pulse" } },
        { op: "group-motion", group: "Sello completo", motion: { entrance: "popScale", step: 3, idle: "pulse" } },
      ],
    };

    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { receta: recetaBase, vistaAnimacion: true },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const data = toolData(measured) as {
      warnings: Array<{ code?: string; cameraIntensity?: string; zoneLabel?: string }>;
      groups?: Array<{ name: string; motion?: { entrance?: string; step?: number; idle?: string } }>;
      motion?: { animatedGroups?: number; totalDurationMs?: number };
    };
    // El sello y corazón marcados con design.decorative: true no disparan CUTOUT_CONTENT_OVERFLOW.
    expect(data.warnings.some((w) => w.code === "CUTOUT_CONTENT_OVERFLOW")).toBe(false);
    // La cámara fuerte sobre photoKeepZones cerca del borde sí avisa PHOTO_ZONE_CAMERA_CROP.
    const camWarn = data.warnings.find((w) => w.code === "PHOTO_ZONE_CAMERA_CROP");
    expect(camWarn?.cameraIntensity).toBe("strong");
    expect(camWarn?.zoneLabel).toBe("Borde superior");
    // El grupo reporta su motion actualizado y contribuye al reloj del documento.
    expect(data.groups?.[0]?.motion).toEqual({ entrance: "popScale", step: 3, idle: "pulse" });
    expect(data.motion?.animatedGroups).toBe(1);
    // vistaAnimacion: true adjunta una imagen PNG de storyboard sin pedir vistaPrevia.
    const images = (measured.content as Array<{ type: string; mimeType?: string; data?: string }>)
      .filter((item) => item.type === "image");
    expect(images.length).toBe(1);
    expect(images[0].mimeType).toBe("image/png");
    expect((images[0].data ?? "").length).toBeGreaterThan(1000);

    // 2. Bajar a cameraIntensity: "subtle" + focusY: 0.05 elimina PHOTO_ZONE_CAMERA_CROP, y en serie vistaAnimacion + soloAvisos devuelve storyboard.
    const measuredSeries = await client.callTool({
      name: "qroma_medir",
      arguments: {
        serie: {
          name: "Serie F12",
          base: { type: "blank", width: 1080, height: 1350, color: "#fbf5ec" },
          slides: [
            {
              name: "01 Sutil",
              changes: [
                {
                  op: "add", kind: "photo", name: "Foto segura",
                  set: {
                    x: 240, y: 140, width: 600, height: 600,
                    assetId: "studio-taza-cafe", fit: "cover", focusX: 0.5, focusY: 0.05,
                    design: { photoKeepZones: [{ label: "Borde superior", x: 0.3, y: 0.02, width: 0.4, height: 0.08 }] },
                    motion: { camera: "zoomIn", cameraIntensity: "subtle" },
                  },
                },
              ],
            },
            {
              name: "02 Grupo",
              changes: [
                { op: "add", kind: "graphic", name: "A", set: { style: "waxSeal", x: 420, y: 420, width: 160, height: 160, color: "#c8374b" } },
                { op: "add", kind: "graphic", name: "B", set: { style: "heart", x: 470, y: 470, width: 60, height: 60, color: "#fbf5ec" } },
                { op: "group", name: "Sello", layers: ["A", "B"], motion: { entrance: "tiltIn", step: 1 } },
              ],
            },
          ],
        },
        soloAvisos: true,
        vistaAnimacion: true,
      },
    });
    expect(measuredSeries.isError, JSON.stringify(measuredSeries.content)).not.toBe(true);
    const seriesData = toolData(measuredSeries) as {
      slides: Array<{ warnings: Array<{ code?: string }> }>;
    };
    expect(seriesData.slides[0].warnings.some((w) => w.code === "PHOTO_ZONE_CAMERA_CROP")).toBe(false);
    const seriesImages = (measuredSeries.content as Array<{ type: string; mimeType?: string; data?: string }>)
      .filter((item) => item.type === "image");
    expect(seriesImages.length).toBe(1);
    expect(seriesImages[0].mimeType).toBe("image/png");
  } finally {
    await client.close();
  }
});

/** Comprueba paridad total de Fase 14 en MCP: esquema de catálogo, recorte remove-bg sin CLEAR_LIGHT_ON_DARK y .qroma con máscara. */
test("Fase 14: el MCP expone remove-bg y recorta fondos oscuros con ONNX local sin disparar CLEAR_LIGHT_ON_DARK", async ({ page }) => {
  const cacheDir = await mkdtemp(join(tmpdir(), "qroma-mcp-onnx-"));
  const outputDir = await mkdtemp(join(tmpdir(), "qroma-mcp-out-"));
  const syntheticModel = buildSyntheticSmartBgOnnx(4);
  await writeFile(join(cacheDir, "ormbg-quantized.onnx"), syntheticModel);
  await writeFile(join(cacheDir, "ormbg-fp16.onnx"), syntheticModel);

  const client = new Client({ name: "prueba-fase14", version: "1.0.0" });
  await client.connect(qromaTransport({ env: { QROMA_MODEL_CACHE_DIR: cacheDir } }));
  try {
    // 1. El catálogo compacto publica remove-bg dentro de retouch.actionShapes con sus calidades.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true, operaciones: ["retouch"] },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema?: { operations?: { retouch?: { actionShapes?: Record<string, { values?: { quality?: string[] } }> } } };
    };
    expect(schemaData.schema?.operations?.retouch?.actionShapes?.["remove-bg"]?.values?.quality).toEqual(["auto", "fast", "high"]);

    // 2. Genera una foto con fondo oscuro y sujeto blanco central en disco para pasarla por `imagenes`.
    await page.goto("/editor/");
    const darkPhotoDataUrl = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#050508";
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(16, 16, 32, 32);
      return c.toDataURL("image/png");
    });
    const imgPath = join(cacheDir, "sujeto-oscuro.png");
    await writeFile(imgPath, Buffer.from(darkPhotoDataUrl.split(",")[1] ?? "", "base64"));

    const receta = {
      name: "Recorte IA MCP",
      base: { type: "blank", width: 320, height: 320, color: "#e11d48" },
      changes: [
        {
          op: "add", kind: "photo", name: "Sujeto oscuro",
          set: { assetId: "sujeto-oscuro", x: 60, y: 60, width: 200, height: 200, fit: "contain" },
        },
        {
          op: "retouch", layer: "Sujeto oscuro",
          actions: [{ op: "remove-bg", quality: "fast" }],
        },
      ],
    };

    // 3. Medir no debe disparar CLEAR_LIGHT_ON_DARK cuando se usa remove-bg sobre fondo oscuro.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { receta, imagenes: [{ id: "sujeto-oscuro", ruta: imgPath }] },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const report = toolData(measured) as { warnings: Array<{ code?: string }> };
    expect(report.warnings.some((w) => w.code === "CLEAR_LIGHT_ON_DARK")).toBe(false);

    // 4. Componer guarda .qroma con máscara incrustada y PNG donde el fondo rojo asoma en la esquina recortada.
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: { receta, imagenes: [{ id: "sujeto-oscuro", ruta: imgPath }], directorio: outputDir },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const { qroma, png } = toolData(composed) as { qroma: string; png: string };
    const archiveFiles = unzipSync(await readFile(qroma));
    const doc = JSON.parse(strFromU8(archiveFiles["template.json"])) as TemplateDocument;
    const photo = doc.layers.find((entry) => entry.name === "Sujeto oscuro");
    expect(photo?.maskId).toBeTruthy();
    expect(archiveFiles[`assets/${photo?.maskId}`]).toBeDefined();

    // Comprueba visualmente en el PNG exportado: esquina de la foto deja ver el fondo rojo (#e11d48) y centro es blanco.
    const pngBase64 = (await readFile(png)).toString("base64");
    const sampled = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return {
        border: Array.from(ctx.getImageData(70, 70, 1, 1).data.slice(0, 3)),
        center: Array.from(ctx.getImageData(160, 160, 1, 1).data.slice(0, 3)),
      };
    }, pngBase64);
    // Esquina de la foto (70, 70) muestra el rojo del fondo (R > 190, G < 60), no el negro original.
    expect(sampled.border[0]).toBeGreaterThan(190);
    expect(sampled.border[1]).toBeLessThan(60);
    // Centro de la foto (160, 160) conserva el sujeto blanco (RGB > 230).
    expect(sampled.center[0]).toBeGreaterThan(230);
    expect(sampled.center[1]).toBeGreaterThan(230);
    expect(sampled.center[2]).toBeGreaterThan(230);
  } finally {
    await client.close();
    await rm(cacheDir, { recursive: true, force: true });
    await rm(outputDir, { recursive: true, force: true });
  }
});

/** Comprueba E2E por MCP las capacidades de Fases 12.1–15: storyboard, énfasis, stagger, progressSync, serie mixta porLamina, calidadVideo, audioPreset romantico y audioSfx. */
test("Fase 13–15: el MCP mide storyboard y exporta serie mixta porLamina con énfasis, stagger, progressSync, calidadVideo ligera y audioPreset romantico + audioSfx", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "qroma-mcp-fase15-"));
  const client = new Client({ name: "prueba-fase15", version: "1.0.0" });
  await client.connect(qromaTransport());
  try {
    // 1. El esquema compacto publica groupMotion (con stagger) en subSchemas.
    const schemaRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { parte: "esquema", compacto: true, operaciones: ["group-motion"] },
    });
    expect(schemaRes.isError, JSON.stringify(schemaRes.content)).not.toBe(true);
    const schemaData = toolData(schemaRes) as {
      schema?: { subSchemas?: { groupMotion?: { stagger?: string } } };
    };
    expect(schemaData.schema?.subSchemas?.groupMotion?.stagger).toContain("agil");

    // 2. Serie mixta: lámina 1 estática (portada) + lámina 2 con emphasis, stagger, progressSync y photoWindowColor.
    const serie = {
      name: "Serie Mixta Fase 15",
      base: { type: "blank", width: 320, height: 320, color: "#0f172a" },
      slides: [
        {
          name: "01 Portada fija",
          changes: [
            {
              op: "add", kind: "text", name: "Portada",
              set: { text: "RESUMEN", x: 30, y: 120, width: 260, height: 70, fontSize: 36, ink: "#ffffff", bold: true },
            },
          ],
        },
        {
          name: "02 Datos vivos",
          motion: { feel: "agil", holdSeconds: 1.5 },
          changes: [
            {
              op: "add", kind: "text", name: "KPI",
              set: {
                text: "98 %", x: 30, y: 40, width: 260, height: 70, fontSize: 44, ink: "#ffffff", bold: true,
                motion: { entrance: "fadeUp", countUp: true, emphasis: "pulse", emphasisStep: 1 },
              },
            },
            {
              op: "add", kind: "badge", name: "Tag",
              set: { text: "TOP", x: 30, y: 130, width: 110, height: 42, fontSize: 18, color: "#7c3aed", ink: "#ffffff" },
            },
            {
              op: "add", kind: "photo", name: "Foto Polaroid",
              set: {
                assetId: "studio-taza-cafe", x: 160, y: 120, width: 120, height: 130,
                style: "photoPolaroid", design: { photoWindowColor: "#f8fafc" },
              },
            },
            {
              op: "group", name: "Tarjeta", layers: ["Tag", "Foto Polaroid"],
              motion: { entrance: "fadeUp", stagger: "agil", step: 1 },
            },
            {
              op: "add", kind: "graphic", name: "Progreso",
              set: {
                style: "progressBar", x: 30, y: 280, width: 260, height: 14, color: "#38bdf8",
                motion: { progressSync: "slide" },
              },
            },
          ],
        },
      ],
    };

    // 3. Medir con vistaAnimacion: true devuelve el storyboard PNG adjunto.
    const measured = await client.callTool({
      name: "qroma_medir",
      arguments: { serie, soloAvisos: true, vistaAnimacion: true },
    });
    expect(measured.isError, JSON.stringify(measured.content)).not.toBe(true);
    const images = (measured.content as Array<{ type?: string; mimeType?: string }>).filter((part) => part.type === "image");
    expect(images.length).toBeGreaterThanOrEqual(1);
    expect(images[0]?.mimeType).toBe("image/png");

    // 4. Componer serie mixta con porLamina: true, calidadVideo: ligera, audioPreset: romantico y audioSfx: sutil.
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie,
        animacion: "webm",
        fps: 12,
        ladoMaximoAnimacion: 240,
        calidadVideo: "ligera",
        porLamina: true,
        audioPreset: "romantico",
        audioSfx: "sutil",
        directorio: outputDir,
      },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const out = toolData(composed) as {
      perSlide?: boolean;
      clips?: Array<{ webm?: string; frameCount?: number; bytes?: number }>;
    };
    expect(out.perSlide).toBe(true);
    expect(out.clips?.length).toBe(2);
    for (const clip of out.clips ?? []) {
      expect(clip.webm).toBeTruthy();
      expect((clip.bytes ?? 0)).toBeGreaterThan(500);
      expect((clip.frameCount ?? 0)).toBeGreaterThan(5);
    }
  } finally {
    await client.close();
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("MCP Fase 16 · Lote 1: qroma_catalogo devuelve dimensiones reales, orientación y opaqueAspectRatio en recurso y recursos", async () => {
  const client = await connectQroma();
  try {
    // 1. Consulta individual (`recurso`) sobre un recorte panorámico con aire transparente arriba y abajo.
    const singleRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recurso: "studio-papel-rasgado" },
    });
    expect(singleRes.isError, JSON.stringify(singleRes.content)).not.toBe(true);
    const single = toolData(singleRes) as {
      width?: number;
      height?: number;
      aspectRatio?: number;
      orientation?: string;
      opaqueAspectRatio?: number;
      opaqueBounds?: { left: number; top: number; right: number; bottom: number };
    };
    expect(single.width).toBeGreaterThan(200);
    expect(single.height).toBeGreaterThan(200);
    expect(single.aspectRatio).toBeGreaterThan(1);
    expect(single.orientation).toBe("landscape");
    expect(single.opaqueBounds).toBeDefined();
    expect(single.opaqueAspectRatio).toBeGreaterThan(single.aspectRatio!);

    // 2. Consulta por lote (`recursos`) sobre recortes de distintas proporciones.
    const batchRes = await client.callTool({
      name: "qroma_catalogo",
      arguments: { recursos: ["studio-garabato-flor", "studio-hoja-papel-cuadriculado"] },
    });
    expect(batchRes.isError, JSON.stringify(batchRes.content)).not.toBe(true);
    const batch = toolData(batchRes) as {
      recursos: Record<string, {
        width?: number;
        height?: number;
        aspectRatio?: number;
        orientation?: string;
        opaqueAspectRatio?: number;
      }>;
    };
    const doodle = batch.recursos["studio-garabato-flor"];
    const gridSheet = batch.recursos["studio-hoja-papel-cuadriculado"];
    expect(doodle?.width).toBeGreaterThan(200);
    expect(doodle?.height).toBeGreaterThan(200);
    expect(doodle?.aspectRatio).toBeGreaterThan(0);
    expect(["portrait", "landscape", "square"]).toContain(doodle?.orientation);
    expect(doodle?.opaqueAspectRatio).toBeGreaterThan(0);
    expect(gridSheet?.width).toBeGreaterThan(200);
    expect(gridSheet?.height).toBeGreaterThan(200);
    expect(gridSheet?.opaqueAspectRatio).toBeGreaterThan(1);
  } finally {
    await client.close();
  }
});

test("MCP Fase 16 · Lote 2: series multi-tema no disparan PALETTE_COLOR en Fondo cubierto y soportan base.color con $bg", async () => {
  const client = await connectQroma();
  try {
    // 1. Serie con base.color oscuro donde la lámina 2 (tema claro) cubre el lienzo con Fondo claro opaco.
    const coveredRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        serie: {
          name: "Serie Fondo Cubierto F16",
          base: { type: "blank", width: 800, height: 800, color: "#0f172a" },
          themePalettes: {
            dark: { colors: ["#0f172a", "#f8fafc", "#38bdf8"], fonts: ["Inter Variable"] },
            light: { colors: ["#f8fafc", "#0f172a", "#0284c7"], fonts: ["Inter Variable"] },
          },
          slides: [
            {
              name: "Oscura",
              theme: "dark",
              changes: [
                {
                  op: "add", kind: "text", name: "Titulo 1",
                  set: { x: 80, y: 340, width: 640, height: 80, text: "Oscura", font: "Inter Variable", fontSize: 54, bold: true, ink: "#f8fafc" },
                },
              ],
            },
            {
              name: "Clara",
              theme: "light",
              changes: [
                {
                  op: "add", kind: "graphic", name: "Fondo claro", after: "Fondo",
                  set: { style: "plain", x: 0, y: 0, width: 800, height: 800, color: "#f8fafc" },
                },
                {
                  op: "add", kind: "text", name: "Titulo 2",
                  set: { x: 80, y: 340, width: 640, height: 80, text: "Clara", font: "Inter Variable", fontSize: 54, bold: true, ink: "#0f172a" },
                },
              ],
            },
          ],
        },
      },
    });
    expect(coveredRes.isError, JSON.stringify(coveredRes.content)).not.toBe(true);
    const coveredData = toolData(coveredRes) as {
      totalWarnings: number;
      slides: Array<{ warnings: Array<{ code: string; layer?: string }> }>;
    };
    expect(coveredData.totalWarnings).toBe(0);

    // 2. Serie que usa directamente base.color: "$bg" con tokens por lámina sin necesitar capa parche.
    const tokenRes = await client.callTool({
      name: "qroma_medir",
      arguments: {
        soloAvisos: true,
        serie: {
          name: "Serie Token BG F16",
          base: { type: "blank", width: 800, height: 800, color: "$bg" },
          themePalettes: {
            dark: { colors: ["#141923", "#f7f1e5"], fonts: ["Inter Variable"] },
            light: { colors: ["#f6f0e4", "#1c1917"], fonts: ["Inter Variable"] },
          },
          slides: [
            {
              name: "Noche",
              theme: "dark",
              tokens: { bg: "#141923" },
              changes: [
                {
                  op: "add", kind: "text", name: "Texto 1",
                  set: { x: 80, y: 340, width: 640, height: 80, text: "Noche", font: "Inter Variable", fontSize: 54, bold: true, ink: "#f7f1e5" },
                },
              ],
            },
            {
              name: "Papel",
              theme: "light",
              tokens: { bg: "#f6f0e4" },
              changes: [
                {
                  op: "add", kind: "text", name: "Texto 2",
                  set: { x: 80, y: 340, width: 640, height: 80, text: "Papel", font: "Inter Variable", fontSize: 54, bold: true, ink: "#1c1917" },
                },
              ],
            },
          ],
        },
      },
    });
    expect(tokenRes.isError, JSON.stringify(tokenRes.content)).not.toBe(true);
    const tokenData = toolData(tokenRes) as { totalWarnings: number };
    expect(tokenData.totalWarnings).toBe(0);
  } finally {
    await client.close();
  }
});

test("MCP Fase 16 · Lote 3: porLamina: 'ambos' genera video completo y clips individuales en una sola pasada", async () => {
  const client = await connectQroma();
  const outputDir = await mkdtemp(join(tmpdir(), "qroma-fase16-lote3-"));
  try {
    const serie = {
      name: "Dual Fase 16",
      base: { type: "blank", width: 320, height: 320, color: "#0f172a" },
      transition: "fade",
      autoAdvanceSeconds: 1.5,
      slides: [
        {
          name: "Primera",
          changes: [
            {
              op: "add", kind: "text", name: "T1",
              set: {
                x: 24, y: 110, width: 272, height: 80, text: "Uno",
                font: "Inter Variable", fontSize: 42, bold: true, align: "center", ink: "#f8fafc",
                motion: { entrance: "fadeUp", step: 0 },
              },
            },
            {
              op: "add", kind: "graphic", name: "Progreso",
              set: {
                style: "progressBar", x: 24, y: 24, width: 272, height: 10, color: "#38bdf8",
                design: { segments: 2, progress: 50 },
                motion: { entrance: "none", step: 0, progressSync: "slide" },
              },
            },
          ],
        },
        {
          name: "Segunda",
          changes: [
            {
              op: "add", kind: "badge", name: "T2",
              set: {
                x: 32, y: 120, width: 256, height: 76, color: "#2563eb", ink: "#ffffff",
                text: "Dos", fontSize: 34, bold: true,
                motion: { entrance: "popScale", step: 0 },
              },
            },
            {
              op: "add", kind: "graphic", name: "Progreso",
              set: {
                style: "progressBar", x: 24, y: 24, width: 272, height: 10, color: "#38bdf8",
                design: { segments: 2, progress: 100 },
                motion: { entrance: "none", step: 0, progressSync: "slide" },
              },
            },
          ],
        },
      ],
    };

    // 1. qroma_componer con porLamina: "ambos" produce video WebM completo + 2 clips individuales en una sola llamada.
    const composed = await client.callTool({
      name: "qroma_componer",
      arguments: {
        serie,
        directorio: outputDir,
        actualizar: true,
        animacion: "webm",
        fps: 12,
        ladoMaximoAnimacion: 240,
        calidadVideo: "ligera",
        porLamina: "ambos",
        audioPreset: "calma",
        audioSfx: "sutil",
      },
    });
    expect(composed.isError, JSON.stringify(composed.content)).not.toBe(true);
    const compOut = toolData(composed) as {
      perSlide?: string;
      webm?: string;
      clips?: Array<{ webm?: string; frameCount?: number; bytes?: number }>;
      motionBytes?: number;
      clipsBytes?: number;
    };
    expect(compOut.perSlide).toBe("ambos");
    expect(compOut.webm).toBeTruthy();
    expect(compOut.clips?.length).toBe(2);
    expect((compOut.motionBytes ?? 0)).toBeGreaterThan(500);
    expect((compOut.clipsBytes ?? 0)).toBeGreaterThan(1000);
    const fullWebmBytes = await readFile(compOut.webm!);
    expect([...fullWebmBytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    for (const clip of compOut.clips ?? []) {
      const clipBytes = await readFile(clip.webm!);
      expect([...clipBytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
      expect((clip.frameCount ?? 0)).toBeGreaterThan(5);
    }

    // 2. qroma_presentar con porLamina: "ambos" sobre la misma carpeta exporta GIF completo + 2 clips GIF.
    const presented = await client.callTool({
      name: "qroma_presentar",
      arguments: {
        directorio: outputDir,
        formato: "gif",
        fps: 10,
        ladoMaximoAnimacion: 240,
        porLamina: "ambos",
      },
    });
    expect(presented.isError, JSON.stringify(presented.content)).not.toBe(true);
    const presOut = toolData(presented) as {
      perSlide?: string;
      gif?: string;
      clips?: Array<{ gif?: string; frameCount?: number }>;
    };
    expect(presOut.perSlide).toBe("ambos");
    expect(presOut.gif).toBeTruthy();
    expect(presOut.clips?.length).toBe(2);
    const fullGifBytes = await readFile(presOut.gif!);
    expect(fullGifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    for (const clip of presOut.clips ?? []) {
      const clipBytes = await readFile(clip.gif!);
      expect(clipBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    }
  } finally {
    await client.close();
    await rm(outputDir, { recursive: true, force: true });
  }
});








