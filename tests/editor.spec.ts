import { test, expect, type Page } from "@playwright/test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { readFile, writeFile } from "node:fs/promises";
import { blank, layer, type TemplateDocument } from "../src/editor/model";
import { openCurrentEditor, saveCurrentTemplate, showAllDocuments } from "./navigation";
import { buildSyntheticSmartBgOnnx } from "./onnxTestModel";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (e) => console.error(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") console.error(e.text());
  });
  page.on("requestfailed", (r) =>
    console.error(r.url(), r.failure()?.errorText),
  );
});
/** Espera la descarga iniciada por el clic y devuelve la ruta temporal que la prueba puede leer. */
async function downloaded(page: Page, click: () => Promise<void>) {
  const event = page.waitForEvent("download");
  await click();
  const file = await event;
  return (await file.path())!;
}
test("exporta una plantilla a escala real e intercambia un archivo con otro navegador", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await expect(page.locator(".asset-card img")).toBeVisible();
  await page.screenshot({ path: info.outputPath("estudio.png") });
  await showAllDocuments(page);
  const card = page
    .locator("article")
    .filter({ hasText: "Promoción · Laptop" });
  await card.getByRole("button", { name: "Editar plantilla" }).click();
  await page.getByRole("button", { name: "Alejar", exact: true }).click();
  const file = await downloaded(page, () =>
    page.getByRole("button", { name: "Exportar PNG" }).click(),
  );
  const buf = await readFile(file);
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1080, 1080]);
  await page.getByRole("button", { name: "Encabezado", exact: true }).click();
  await page.getByLabel("Contenido").fill("Promoción local");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Encabezado", exact: true }).click();
  await expect(page.getByLabel("Contenido")).toHaveValue("Promoción local");
  const pack = await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  );
  const other = await browser.newContext({ baseURL });
  const dest = await other.newPage();
  await dest.goto("/editor/");
  await expect(dest.getByText("Guardado local", { exact: true })).toBeVisible();
  await dest.locator('input[accept=".qroma"]').setInputFiles({
    name: "intercambio.qroma",
    mimeType: "application/zip",
    buffer: await readFile(pack),
  });
  await expect(dest.getByLabel("Nombre del documento")).toHaveValue(
    "Promoción · Laptop",
  );
  await dest.getByRole("button", { name: "Encabezado", exact: true }).click();
  await expect(dest.getByLabel("Contenido")).toHaveValue("Promoción local");
  await other.close();
  expect(errors).toEqual([]);
});

/** La vista previa detecta un logo cubierto por una capa encima y limpia el aviso al ocultarla. */
test("la vista previa avisa si una forma cubre el logo", async ({ page }) => {
  const doc = blank("Logo bajo una forma", 480, 1200);
  doc.layers.push(
    layer("logo", "Marca Principal", { x: 40, y: 50, width: 220, height: 60, style: "wordmark", text: "STUDIO", ink: "#ffffff" }),
    layer("graphic", "Cobertura", { x: 20, y: 30, width: 260, height: 100, style: "plain", color: "#0f172a" }),
  );
  const buffer = Buffer.from(zipSync({
    "template.json": strToU8(JSON.stringify(doc)),
    "assets.json": strToU8("{}"),
  }));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({ name: "logo.qroma", mimeType: "application/zip", buffer });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const openPreview = page.getByRole("button", { name: "Vista previa", exact: true });
  const preview = page.getByRole("dialog", { name: "Vista previa" });
  const warnings = preview.getByRole("list", { name: "Avisos de visibilidad del logo" });
  await openPreview.click();
  await expect(warnings).toContainText(/Cobertura.*del logo «Marca Principal»/);
  await preview.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByRole("button", { name: "Ocultar Cobertura", exact: true }).click();
  await openPreview.click();
  await expect(preview.locator(".preview-art canvas")).toBeVisible();
  await expect(warnings).toHaveCount(0);
});

/** Corrige un texto desde el inspector con el alto sugerido y conserva el tamaño de letra. */
test("el inspector sugiere el alto para conservar el tamaño de letra", async ({ page }) => {
  const doc = blank("Prueba de caja de texto", 640, 420);
  doc.layers.push(layer("text", "Titular de dos renglones", {
    x: 24, y: 30, width: 400, height: 65, fontSize: 48, text: "Primera línea\nSegunda línea",
  }));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "caja.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });
  await page.getByRole("button", { name: "Titular de dos renglones", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const suggestion = inspector.getByText("Para conservar el tamaño de letra, usa 100 px de alto con el ancho actual.");
  await expect(suggestion).toBeVisible();
  await inspector.getByText("Transformación", { exact: true }).click();
  const height = inspector.getByLabel("Alto", { exact: true });
  await height.fill("100");
  await height.press("Enter");
  await expect(suggestion).toHaveCount(0);
  await expect(inspector.getByLabel("Tamaño", { exact: true })).toHaveValue("48");
});

/** Comprueba el orden de tamaños de la biblioteca y la presencia del muestrario de servicios. */
test("agrupa Plantillas por dimensiones, respeta la búsqueda y ubica un tamaño importado", async ({ page }, info) => {
  // Las muestras comparten fecha para comprobar su orden alfabético cuando hay empate.
  await page.clock.setFixedTime(new Date("2026-01-01T00:00:00Z"));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const library = page.getByRole("navigation").getByRole("button", { name: "Biblioteca" });
  const sizes = page.getByRole("heading", { level: 2 });
  const templates = page.getByRole("button", { name: "Plantillas", exact: true });
  await showAllDocuments(page);
  await expect(sizes).toHaveCount(0);
  await templates.click();
  await page.getByRole("button", { name: "Tarjetas", exact: true }).click();

  // El ancho manda. Los formatos de igual ancho se ordenan por altura.
  const includedSizes = [
    "323 × 584 px",
    "1080 × 1080 px",
    "1080 × 1350 px",
    "1080 × 1520 px",
    "1080 × 1920 px",
    "1200 × 450 px",
    "1200 × 1010 px",
    "1920 × 1080 px",
  ];
  await expect(sizes).toHaveText(includedSizes);
  await expect(page.getByRole("region", { name: "323 × 584 px", exact: true })
    .getByRole("heading", { name: "Venta de equipos", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "1200 × 1010 px", exact: true })
    .getByRole("heading", { name: "Recursos · Servicios", exact: true })).toBeVisible();
  const square = page.getByRole("region", { name: "1080 × 1080 px", exact: true });
  await expect(square.getByRole("heading", { level: 3 })).toHaveText([
    "Frecuencia Studio",
    "Meme antes y después",
    "Meme cara a cara",
    "Meme con viñeta",
    "Meme del cable",
    "Meme expectativa vs realidad",
    "Promoción · Laptop",
    "Reporte KPI Vivo",
  ]);
  await page.screenshot({ path: info.outputPath("plantillas-por-tamano.png") });

  // Buscar conserva el orden numérico y solo muestra grupos con plantillas que coinciden.
  const search = page.getByRole("textbox", { name: "Buscar en biblioteca" });
  await search.fill("Servicio");
  await expect(sizes).toHaveText(includedSizes.filter((size) => size.startsWith("1200")));
  await search.fill("Sin coincidencias de prueba");
  await expect(sizes).toHaveCount(0);
  await expect(page.getByText("Sin documentos que coincidan con estos filtros.")).toBeVisible();

  // Importar un ancho conocido con un alto nuevo crea otro grupo entre los tamaños vecinos.
  const doc = blank("Banner importado", 1200, 628);
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "banner-importado.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8("{}"),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  await saveCurrentTemplate(page);
  await library.click();
  await templates.click();
  const afterShortBanner = includedSizes.indexOf("1200 × 450 px") + 1;
  await expect(sizes).toHaveText([
    ...includedSizes.slice(0, afterShortBanner), "1200 × 628 px", ...includedSizes.slice(afterShortBanner),
  ]);
  const imported = page.getByRole("region", { name: "1200 × 628 px", exact: true });
  await expect(imported.getByRole("heading", { name: doc.name, exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await search.fill(doc.name);
  await expect(sizes).toHaveText(["1200 × 628 px"]);
  await expect(imported.getByRole("button", { name: "Vista previa de " + doc.name })).toBeInViewport();
  await page.screenshot({ path: info.outputPath("plantillas-por-tamano-movil.png") });
});

/** Recorre la galería con flechas, teclado y un gesto táctil, incluyendo plantillas guardadas por la persona. */
test("recorre la galería de plantillas y abre el detalle del mismo tamaño", async ({ page }, info) => {
  const created = blank("Mi plantilla para la galería", 1080, 1080);
  const extras = [
    created,
    blank("Campaña · SSD externo", 1080, 1080),
    blank("Campaña · Monitores", 1080, 1080),
    blank("Campaña · Laptops", 1080, 1080),
  ];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  for (const item of extras) {
    await page.locator('input[accept=".qroma"]').setInputFiles({
      name: `${item.id}.qroma`, mimeType: "application/zip",
      buffer: Buffer.from(zipSync({
        "template.json": strToU8(JSON.stringify(item)),
        "assets.json": strToU8("{}"),
      })),
    });
    await expect(page.getByLabel("Nombre del documento")).toHaveValue(item.name);
    await saveCurrentTemplate(page);
  }
  const library = page.getByRole("navigation").getByRole("button", { name: "Biblioteca" });
  const templates = page.getByRole("button", { name: "Plantillas", exact: true });
  const gallery = page.getByRole("button", { name: "Galería", exact: true });
  const cards = page.getByRole("button", { name: "Tarjetas", exact: true });
  await library.click();
  await expect(templates).toHaveAttribute("aria-pressed", "true");
  await expect(gallery).toHaveAttribute("aria-pressed", "true");

  const square = page.getByRole("region", { name: "1080 × 1080 px", exact: true });
  const compact = page.getByRole("region", { name: "323 × 584 px", exact: true });
  const rail = square.locator(".gallery-rail");
  const imported = square.getByRole("button", { name: "Vista previa de " + created.name });
  const right = square.getByRole("button", { name: "Avanzar en 1080 × 1080 px" });
  const left = square.getByRole("button", { name: "Retroceder en 1080 × 1080 px" });
  await expect(imported).toBeVisible();
  const names = await square.getByRole("heading", { level: 3 }).allTextContents();
  expect(names).toHaveLength(12);
  // Las muestras pueden quedar fechadas en milisegundos distintos. Las flechas siguen el orden visible.
  const [firstName, secondName] = names;
  const firstButton = square.getByRole("button", { name: "Vista previa de " + firstName, exact: true });
  const secondButton = square.getByRole("button", { name: "Vista previa de " + secondName, exact: true });
  await expect(compact).toBeVisible();
  await expect(square.locator(".gallery-tile").nth(1).locator("canvas")).toBeVisible();
  await expect(page.locator("[data-qroma-startup]")).toBeHidden();
  await page.screenshot({ path: info.outputPath("galeria-escritorio.png"), animations: "disabled" });

  await expect(left).toBeDisabled();
  // Espera a que termine cada desplazamiento suave antes de pulsar otra vez para recorrer las 12 tarjetas de punta a punta.
  const waitScrollSettle = async () => {
    let last = -1;
    await expect.poll(async () => {
      const current = await rail.evaluate((el) => Math.round(el.scrollLeft));
      const settled = current === last;
      last = current;
      return settled;
    }, { intervals: [120, 120, 120, 120] }).toBe(true);
  };
  for (let step = 0; step < 8 && (await right.isEnabled()); step += 1) {
    await right.click();
    await waitScrollSettle();
    await expect(left).toBeEnabled();
  }
  await expect(right).toBeDisabled();
  for (let step = 0; step < 8 && (await left.isEnabled()); step += 1) {
    await left.click();
    await waitScrollSettle();
  }
  await expect(left).toBeDisabled();

  // El teclado selecciona otra miniatura y el detalle recorre la misma fila sin cambiar de medida.
  await firstButton.press("ArrowRight");
  await expect(secondButton).toBeFocused();
  await secondButton.press("ArrowLeft");
  await expect(firstButton).toBeFocused();
  await firstButton.press("Enter");
  let detail = page.getByRole("dialog", { name: firstName });
  await expect(detail.locator(".preview-art canvas")).toBeVisible();
  await page.screenshot({ path: info.outputPath("galeria-detalle.png"), animations: "disabled" });
  await expect(detail.getByRole("status")).toHaveText(firstName + ", 1 de 12");
  await detail.getByRole("button", { name: "Plantilla siguiente" }).click();
  detail = page.getByRole("dialog", { name: secondName });
  await expect(detail.getByRole("status")).toHaveText(secondName + ", 2 de 12");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("dialog", { name: firstName })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(firstButton).toBeFocused();

  const search = page.getByRole("textbox", { name: "Buscar en biblioteca" });
  await search.fill("cAMPAÑA");
  await expect(compact).toHaveCount(0);
  // El filtro conserva solo las coincidencias y el detalle empieza en la primera que quedó visible.
  const filteredNames = names.filter((name) => name.toLowerCase().includes("campaña"));
  expect(filteredNames).toHaveLength(3);
  await expect(square.getByRole("heading", { level: 3 })).toHaveText(filteredNames);
  const [firstMatch] = filteredNames;
  await square.getByRole("button", { name: "Vista previa de " + firstMatch, exact: true }).click();
  detail = page.getByRole("dialog", { name: firstMatch });
  await expect(detail.getByRole("button", { name: "Plantilla anterior" })).toBeDisabled();
  await expect(detail.getByRole("status")).toHaveText(firstMatch + ", 1 de 3");
  await detail.getByRole("button", { name: "Cerrar" }).click();
  await search.clear();

  // Chromium entrega los eventos táctiles al navegador para que el carrusel use su desplazamiento real.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(rail).toHaveCSS("scroll-behavior", "auto");
  await rail.scrollIntoViewIfNeeded();
  await expect(left).toBeDisabled();
  await page.screenshot({ path: info.outputPath("galeria-movil.png") });
  const area = await rail.boundingBox();
  if (!area) throw Error("El carrusel móvil quedó fuera de la vista.");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const y = Math.round(area.y + area.height / 2);
  const x = Math.round(area.x + area.width * 0.8);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (const distance of [30, 76, 127, 180, 230]) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - distance, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBeGreaterThan(100);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await cdp.detach();

  await search.fill(created.name);
  await imported.click();
  await page.getByRole("dialog", { name: created.name }).getByRole("button", { name: "Editar plantilla" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(created.name);
  await library.click();
  await templates.click();
  await expect(gallery).toHaveAttribute("aria-pressed", "true");
  await search.fill(created.name);
  await imported.click();
  await page.getByRole("dialog", { name: created.name }).getByRole("button", { name: "Crear pieza" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(created.name + " · Pieza");
  await library.click();
  await cards.click();
  await expect(page.getByRole("button", { name: "Ordenar plantillas" })).toBeVisible();
  // Tarjetas se recuerda al volver del editor. El logo y una recarga llevan de nuevo a la galería.
  await openCurrentEditor(page);
  await library.click();
  await expect(cards).toHaveAttribute("aria-pressed", "true");
  await search.fill(created.name);
  await page.getByRole("link", { name: "Qroma", exact: true }).click();
  await expect(gallery).toHaveAttribute("aria-pressed", "true");
  await expect(search).toHaveValue("");
  await cards.click();
  await page.reload();
  await expect(gallery).toHaveAttribute("aria-pressed", "true");
  await openCurrentEditor(page);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(created.name + " · Pieza");
  expect(errors).toEqual([]);
});

test("ordena tarjetas de un mismo tamaño y conserva el orden al recargar", async ({ page }, info) => {
  // Todas las plantillas nacen en el mismo instante para partir del mismo orden en cada ejecución.
  await page.clock.setFixedTime(new Date("2026-01-01T00:00:00Z"));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const laptop = "Campaña · Laptops";
  const monitor = "Campaña · Monitores";
  const ssd = "Campaña · SSD externo";
  for (const name of [ssd, monitor, laptop]) {
    const item = blank(name, 1080, 1080);
    await page.locator('input[accept=".qroma"]').setInputFiles({
      name: `${item.id}.qroma`, mimeType: "application/zip",
      buffer: Buffer.from(zipSync({
        "template.json": strToU8(JSON.stringify(item)),
        "assets.json": strToU8("{}"),
      })),
    });
    await expect(page.getByLabel("Nombre del documento")).toHaveValue(name);
    await saveCurrentTemplate(page);
  }
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  const cards = page.getByRole("button", { name: "Tarjetas", exact: true });
  await cards.click();
  const order = page.getByRole("button", { name: "Ordenar plantillas", exact: true });
  const square = page.getByRole("region", { name: "1080 × 1080 px", exact: true });
  const compact = page.getByRole("region", { name: "323 × 584 px", exact: true });
  const names = square.getByRole("heading", { level: 3 });
  const studioName = "Frecuencia Studio";
  const promoName = "Promoción · Laptop";
  const kpiName = "Reporte KPI Vivo";
  const memes = [
    "Meme antes y después",
    "Meme cara a cara",
    "Meme con viñeta",
    "Meme del cable",
    "Meme expectativa vs realidad",
  ];
  await expect(names).toHaveText([laptop, monitor, ssd, studioName, ...memes, promoName, kpiName]);
  await order.click();
  await expect(order).toHaveAttribute("aria-pressed", "true");
  const moving = square.getByRole("article").filter({ has: page.getByRole("heading", { name: promoName, exact: true }) });
  const destination = square.getByRole("article").filter({ has: page.getByRole("heading", { name: monitor, exact: true }) });

  // La tarjeta llega a la posición de destino cuando ambas están en el mismo tamaño.
  // Amplía el alto para mantener ambos grupos y las 11 tarjetas visibles sin desplazamiento automático durante el arrastre.
  await page.setViewportSize({ width: 1440, height: 2400 });
  const handle = moving.getByTitle("Arrastrar para mover");
  await handle.dragTo(destination);
  await expect(names).toHaveText([laptop, promoName, monitor, ssd, studioName, ...memes, kpiName]);
  await expect(page.getByText("Orden guardado en este navegador.", { exact: false })).toBeVisible();
  await handle.dragTo(compact.getByRole("article").first());
  await expect(names).toHaveText([laptop, promoName, monitor, ssd, studioName, ...memes, kpiName]);
  await expect(compact.getByRole("heading", { level: 3 })).toHaveText(["Venta de equipos"]);
  await expect(page.getByText(`Se movió «${promoName}». Orden guardado en este navegador.`, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 920 });
  await order.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("ordenar-plantillas.png") });

  // Las flechas funcionan con el teclado en una pantalla angosta. Las tarjetas ocultas conservan su lugar.
  const search = page.getByRole("textbox", { name: "Buscar en biblioteca" });
  await page.setViewportSize({ width: 390, height: 844 });
  await search.fill("campaña");
  await expect(names).toHaveText([laptop, monitor, ssd]);
  await square.getByRole("button", { name: "Adelantar " + ssd, exact: true }).press("Enter");
  await expect(names).toHaveText([laptop, ssd, monitor]);
  await search.clear();
  await expect(names).toHaveText([laptop, promoName, ssd, monitor, studioName, ...memes, kpiName]);

  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Galería", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(names).toHaveText([laptop, promoName, ssd, monitor, studioName, ...memes, kpiName]);
  await cards.click();
  await expect(order).toHaveAttribute("aria-pressed", "false");
  await expect(names).toHaveText([laptop, promoName, ssd, monitor, studioName, ...memes, kpiName]);
});

test("inserta gráficos y pinceladas, conserva el hueco del marco y comparte la composición", async ({ page, browser, baseURL }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Gráficos de muestra");
  await dialog.getByLabel("Ancho (px)").fill("200");
  await dialog.getByLabel("Alto (px)").fill("200");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);
  const forma = page.getByRole("button", { name: "Forma", exact: true });
  await forma.click();
  await expect(dialog.getByRole("button", { name: "Marco para foto" })).toBeVisible();
  await dialog.getByRole("button", { name: "Marco ovalado" }).click();
  await page.getByLabel("Color", { exact: true }).fill("#ff0000");
  /** Descarga el PNG de la página indicada para comparar el anuncio antes y después de importarlo. */
  const png = (p: Page) => downloaded(p, () => p.getByRole("button", { name: "Exportar PNG" }).click());
  const frame = await readFile(await png(page));
  // En esta plantilla de 200 × 200, el primer punto cae en el borde rojo y el segundo en el hueco que deja ver el fondo blanco.
  const pixels = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 200;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return [52, 100].map(x => Array.from(ctx.getImageData(x, 100, 1, 1).data));
  }, frame.toString("base64"));
  expect(pixels).toEqual([[255, 0, 0, 255], [255, 255, 255, 255]]);

  await forma.click();
  await dialog.getByRole("button", { name: "Pinceladas" }).click();
  await expect(dialog.getByRole("button", { name: "Franja de marcador" })).toBeVisible();
  await dialog.getByRole("button", { name: "Brocha seca" }).click();
  await page.getByLabel("Ancho", { exact: true }).fill("150");
  await page.getByLabel("Ancho", { exact: true }).press("Enter");
  const original = await readFile(await png(page));
  expect(original.equals(frame)).toBe(false);
  const pack = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const other = await browser.newContext({ baseURL });
  try {
    const dest = await other.newPage();
    await dest.goto("/editor/");
    await expect(dest.getByText("Guardado local", { exact: true })).toBeVisible();
    await dest.locator('input[accept=".qroma"]').setInputFiles({
      name: "graficos.qroma", mimeType: "application/zip", buffer: await readFile(pack),
    });
    await expect(dest.getByLabel("Nombre del documento")).toHaveValue("Gráficos de muestra");
    expect((await readFile(await png(dest))).equals(original)).toBe(true);
  } finally {
    await other.close();
  }
});

/** Comprueba que las fotos instaladas cargan en el editor y que la composición se conserva al compartirla. */
test("crea un anuncio de tecnología y conserva sus diseños al reabrir y compartir", async ({ page, browser, baseURL }, info) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Equipo de prueba");
  await dialog.getByLabel("Ancho (px)").fill("640");
  await dialog.getByLabel("Alto (px)").fill("400");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const layers = page.getByRole("complementary", { name: "Capas" });
  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const design = inspector.getByRole("combobox", { name: "Diseño", exact: true });
  const addLayer = layers.getByRole("button", { name: "Añadir capa" });
  /** Descarga el PNG para revisar el dibujo y comparar el mismo documento tras compartirlo. */
  const png = async (editor: Page) => readFile(await downloaded(editor, () =>
    editor.getByRole("button", { name: "Exportar PNG" }).click(),
  ));

  await addLayer.click();
  await layers.getByRole("button", { name: "Fondo", exact: true }).first().click();
  await design.selectOption("gradientLinear");
  await inspector.getByLabel("Color inicial").fill("#182e50");
  await inspector.getByLabel("Color final").fill("#070e22");
  await inspector.getByLabel("Ángulo del degradado").press("Home");

  await addLayer.click();
  await layers.getByRole("button", { name: "Gráfico", exact: true }).click();
  await dialog.getByRole("button", { name: "Tecnología", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Órbitas", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Onda de señal", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("galeria-tecnologia.png") });
  await dialog.getByRole("button", { name: "Circuito impreso", exact: true }).click();
  await expect(design).toHaveValue("techCircuit");
  await design.selectOption("techDots");
  await inspector.getByLabel("Densidad", { exact: true }).press("Home");
  await inspector.getByLabel("Grosor del patrón").press("End");

  await tools.getByRole("button", { name: "Imagen", exact: true }).click();
  const sample = inspector.getByRole("combobox", { name: "Imagen de muestra" });
  // Comprueba que el selector sigue ofreciendo las fotos anteriores y que carga los recortes de energía.
  for (const id of [
    "studio-headphones", "studio-mini-pc", "studio-monitor", "studio-keyboard", "studio-ssd",
    "studio-bateria-laptop", "studio-cargador-punta-chica", "studio-cargador-punta-grande", "studio-cargador-usb-c",
    "studio-hub-usb-c", "studio-bisel-pantalla", "studio-ram-sodimm",
    "studio-laptop",
  ]) {
    await sample.selectOption(id);
    await expect(inspector.locator(".asset-card img")).toBeVisible();
  }
  await tools.getByRole("button", { name: "Logo", exact: true }).click();
  await design.selectOption("wordmark");
  await inspector.getByLabel("Texto de la marca").fill("PC");
  await inspector.getByLabel("Color", { exact: true }).fill("#ff00ff");
  // Confirma que el texto de la marca se dibuja a la derecha del símbolo incluso con la caja alta inicial.
  const withWordmark = await png(page);
  const drawsWordmarkText = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(215, 60, 200, 200).data;
    return pixels.some((red, i) => i % 4 === 0 && red === 255 && pixels[i + 1] === 0 && pixels[i + 2] === 255);
  }, withWordmark.toString("base64"));
  expect(drawsWordmarkText).toBe(true);
  await design.selectOption("brandChip");
  await inspector.getByLabel("Texto de la marca").fill("Nodo Labs");
  await inspector.getByLabel("Tipografía").selectOption("Inter Variable");
  await inspector.getByLabel("Color", { exact: true }).fill("#a2dded");

  await tools.getByRole("button", { name: "Oferta", exact: true }).click();
  await design.selectOption("badgeCut");
  await inspector.getByLabel("Contenido").fill("$12,499");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Equipo de prueba");
  await expect(sample).toHaveValue("studio-laptop");
  await page.screenshot({ path: info.outputPath("anuncio-tecnologia.png") });

  const original = await png(page);
  const archive = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const entries = unzipSync(archive);
  const doc = JSON.parse(strFromU8(entries["template.json"])) as TemplateDocument;
  // La plantilla incluye ajustes y la foto elegida, aunque no se haya subido desde el disco.
  expect(doc.layers.find((item) => item.style === "gradientLinear")?.design).toEqual({ endColor: "#070e22", angle: 0 });
  expect(doc.layers.find((item) => item.style === "techDots")?.design).toEqual({ density: 3, stroke: 300 });
  expect(doc.layers.find((item) => item.style === "brandChip")?.text).toBe("Nodo Labs");
  expect(doc.layers.find((item) => item.style === "badgeCut")?.text).toBe("$12,499");
  expect(entries["assets/studio-laptop"].byteLength).toBeGreaterThan(0);

  const other = await browser.newContext({ baseURL });
  try {
    const dest = await other.newPage();
    await dest.goto("/editor/");
    await expect(dest.getByText("Guardado local", { exact: true })).toBeVisible();
    await dest.locator('input[accept=".qroma"]').setInputFiles({
      name: "equipo.qroma", mimeType: "application/zip", buffer: archive,
    });
    await expect(dest.getByLabel("Nombre del documento")).toHaveValue("Equipo de prueba");
    expect((await png(dest)).equals(original)).toBe(true);
  } finally {
    await other.close();
  }
});

/** Comprueba que las familias aparecen en el inspector y que sus recortes viajan en el archivo editable. */
test("selecciona y comparte recortes de memes, garabatos, comercio y collage", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const sample = inspector.getByRole("combobox", { name: "Imagen de muestra" });
  const image = tools.getByRole("button", { name: "Imagen", exact: true });
  const examples = [
    {
      group: "Memes y reacciones",
      count: 16,
      files: [
        "gato-sorprendido", "gato-habia-ponido", "gato-ensalada", "gato-grunon", "gato-platano",
        "shiba-apenado", "foca-incomoda", "bull-terrier-mirada", "cabra-trabalenguas",
      ],
    },
    {
      group: "Garabatos de reacción",
      count: 42,
      files: [
        "garabato-ok", "garabato-llanto", "garabato-amor", "garabato-orgullo", "garabato-flor", "garabato-angelito",
        "garabato-carcajada", "garabato-susto", "garabato-confundido", "garabato-festejo", "garabato-cafecito", "garabato-sueno",
        "garabato-silencio", "garabato-pena", "garabato-enojo", "garabato-palomitas", "garabato-lupa",
        "garabato-trabajo", "garabato-espera", "garabato-negativa", "garabato-audifonos", "garabato-carrera",
        "garabato-idea", "garabato-lluvia", "garabato-frio", "garabato-foto",
        "garabato-rendicion", "garabato-lectura", "garabato-magia", "garabato-cocina",
        "garabato-agua", "garabato-alcancia", "garabato-calculadora", "garabato-cepillo", "garabato-choque",
        "garabato-equipo", "garabato-lista", "garabato-matraz", "garabato-notas", "garabato-telescopio",
        "garabato-senalando-derecha", "garabato-presentando",
      ],
    },
    {
      group: "Garabato alto",
      count: 17,
      files: [
        "garabato-alto-letrero", "garabato-alto-megafono", "garabato-alto-asomando",
        "garabato-alto-equilibrio", "garabato-alto-abrazo",
        "garabato-alto-reverencia", "garabato-alto-estornudo", "garabato-alto-cajas",
        "garabato-alto-linterna", "garabato-alto-baile",
        "garabato-alto-calendario", "garabato-alto-carpeta", "garabato-alto-estiramiento",
        "garabato-alto-grafica", "garabato-alto-microscopio",
        "garabato-alto-senalando-arriba", "garabato-alto-corazon",
      ],
    },
    {
      group: "Garabato con moñito",
      count: 17,
      files: [
        "garabato-monito-audio", "garabato-monito-chicle", "garabato-monito-avioncito",
        "garabato-monito-rompecabezas", "garabato-monito-pintando", "garabato-monito-plantita",
        "garabato-monito-meditando", "garabato-monito-helado", "garabato-monito-estrellas", "garabato-monito-maleta",
        "garabato-monito-cartera", "garabato-monito-manzana", "garabato-monito-plan",
        "garabato-monito-probeta", "garabato-monito-temporizador",
        "garabato-monito-senalando", "garabato-monito-regalo",
      ],
    },
    { group: "Comercio y eventos", count: 8, files: ["caja-envio"] },
    {
      group: "Detalles para collage",
      count: 9,
      files: [
        "marco-instantaneo", "cinta-kraft", "nota-adhesiva", "sello-lacre", "clip-metalico", "hoja-papel-cuadriculado",
      ],
    },
    { group: "Gastronomía", count: 4, files: ["hamburguesa-artesanal", "tacos"] },
    { group: "Mascotas", count: 2, files: ["cachorro-feliz"] },
    { group: "Salud, deporte y cultura", count: 6, files: ["estetoscopio", "ramo-flores", "camara-fotografica"] },
    { group: "Moda, viajes y hogar", count: 4, files: ["tenis-deportivos", "maleta-cabina"] },
    { group: "Electrónica y entretenimiento", count: 4, files: ["smartphone", "control-videojuego"] },
  ];
  // Inserta los recortes nuevos, los garabatos y muestras de los otros grupos para comprobar el paquete final.
  await image.click();
  for (const { group, count } of examples) {
    const options = sample.locator(`optgroup[label="${group}"]`).locator("option");
    await expect(options).toHaveCount(count);
  }
  const files = examples.flatMap(({ files }) => files);
  for (const [index, file] of files.entries()) {
    // La primera capa ya está abierta para revisar el selector. Las siguientes conservan por separado cada recurso.
    if (index > 0) await image.click();
    await sample.selectOption(`studio-${file}`);
    await expect(inspector.locator(".asset-card img")).toBeVisible();
  }
  const archive = unzipSync(await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  )));
  const assets = JSON.parse(strFromU8(archive["assets.json"]));
  for (const file of files) {
    const id = `studio-${file}`;
    const source = await readFile(new URL(`../public/assets/coleccion/${file}.webp`, import.meta.url));
    expect(assets[id]).toBe("image/webp");
    expect(Buffer.from(archive[`assets/${id}`])).toEqual(source);
  }
});

/** Comprueba que un anuncio con una foto del catálogo y estilos editables conserva su aspecto al compartirlo. */
test("amplía un anuncio con equipos, colores separados y estilos de texto", async ({ page, browser, baseURL }, info) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Catálogo de equipo");
  await dialog.getByLabel("Ancho (px)").fill("720");
  await dialog.getByLabel("Alto (px)").fill("420");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const design = inspector.getByRole("combobox", { name: "Diseño", exact: true });
  const form = tools.getByRole("button", { name: "Forma", exact: true });

  // Se puede seleccionar el fondo inicial sin desbloquear la plantilla recién creada.
  await expect(layers.getByRole("button", { name: "Bloquear Fondo", exact: true })).toBeVisible();
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Fondo", exact: true }).first().click();
  await design.selectOption("gradientTrio");
  await inspector.getByLabel("Color inicial").fill("#11253d");
  await inspector.getByLabel("Color intermedio", { exact: true }).fill("#245c69");
  await inspector.getByLabel("Color final").fill("#071728");
  await inspector.getByLabel("Posición del color intermedio").press("End");

  await form.click();
  await dialog.getByRole("button", { name: "Equipos", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Torre de PC" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("galeria-equipos.png") });
  await dialog.getByRole("button", { name: "SSD externo" }).click();
  await expect(design).toHaveValue("ssdIcon");

  await form.click();
  const search = dialog.getByRole("searchbox", { name: "Buscar formas" });
  await search.fill("sin coincidencia");
  await expect(dialog.getByRole("status")).toHaveText("No hay formas con ese nombre.");
  // La búsqueda se aplica a todo el catálogo y acepta escribir sin acentos.
  await search.fill("circulo");
  await expect(dialog.getByRole("button", { name: "Círculo", exact: true })).toBeVisible();
  await search.fill("hexagonal");
  await dialog.getByRole("button", { name: "Panal hexagonal" }).click();
  await expect(design).toHaveValue("techHex");
  await inspector.getByLabel("Densidad", { exact: true }).press("End");

  await tools.getByRole("button", { name: "Diagonales", exact: true }).click();
  await design.selectOption("diagonalOpposite");
  await inspector.getByLabel("Voltear horizontalmente").check();
  await inspector.getByLabel("Ancho de las bandas").press("Home");

  await tools.getByRole("button", { name: "Logo", exact: true }).click();
  await design.selectOption("brandShield");
  await inspector.getByLabel("Texto de la marca").fill("Nube Digital");
  await inspector.getByLabel("Color del símbolo").fill("#5ddbd7");

  await tools.getByRole("button", { name: "Oferta", exact: true }).click();
  await design.selectOption("badgeTicket");
  await inspector.getByLabel("Contenido").fill("Envío incluido");

  await tools.getByRole("button", { name: "Texto", exact: true }).click();
  await inspector.getByLabel("Contenido").fill("SSD 2 TB\nUSB-C");
  await inspector.getByLabel("Estilo de texto").selectOption("model");
  await expect(inspector.getByLabel("Tipografía")).toHaveValue("Courier New");
  await inspector.getByLabel("Interlineado").press("ArrowRight");
  await expect(inspector.getByLabel("Contenido")).toHaveValue("SSD 2 TB\nUSB-C");

  await tools.getByRole("button", { name: "Imagen", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Imagen de muestra" }).selectOption({ label: "SSD interno SATA" });
  await expect(inspector.locator(".asset-card img")).toBeVisible();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  const png = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
  expect(png.readUInt32BE(16)).toBe(720);
  expect(png.readUInt32BE(20)).toBe(420);
  const archive = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click()));
  const entries = unzipSync(archive);
  const doc = JSON.parse(strFromU8(entries["template.json"])) as TemplateDocument;
  expect(doc.layers.find((item) => item.style === "gradientTrio")?.design)
    .toEqual({ middleColor: "#245c69", endColor: "#071728", balance: 90 });
  expect(doc.layers.find((item) => item.style === "techHex")?.design?.density).toBe(60);
  expect(doc.layers.find((item) => item.style === "diagonalOpposite")?.design).toEqual({ flip: true, stroke: 1 });
  expect(doc.layers.find((item) => item.style === "brandShield")?.design?.symbolColor).toBe("#5ddbd7");
  expect(doc.layers.find((item) => item.style === "badgeTicket")?.text).toBe("Envío incluido");
  expect(doc.layers.find((item) => item.kind === "text")?.design).toEqual({ leading: 1.16, tracking: 10 });
  // El paquete lleva la foto interna para que pueda abrirse en otro navegador.
  expect(doc.layers.find((item) => item.kind === "photo")?.assetId).toBe("studio-ssd-sata");
  expect(entries["assets/studio-ssd-sata"].byteLength).toBeGreaterThan(0);

  // Importar en otro navegador vuelve a validar las capas y debe conservar los mismos píxeles.
  const other = await browser.newContext({ baseURL });
  try {
    const dest = await other.newPage();
    await dest.goto("/editor/");
    await expect(dest.getByText("Guardado local", { exact: true })).toBeVisible();
    await dest.locator('input[accept=".qroma"]').setInputFiles({
      name: "catalogo.qroma", mimeType: "application/zip", buffer: archive,
    });
    await expect(dest.getByLabel("Nombre del documento")).toHaveValue("Catálogo de equipo");
    const result = await readFile(await downloaded(dest, () => dest.getByRole("button", { name: "Exportar PNG" }).click()));
    expect(result.equals(png)).toBe(true);
  } finally {
    await other.close();
  }
});

test("abre plantillas de venta y servicio, exporta sus tamaños y aplica una paleta", async ({ page }, info) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  // Ambos anuncios deben aparecer en la Biblioteca con su composición completa y medidas originales.
  for (const [name, width, height, file] of [
    ["Servicio · Diagnóstico", 1200, 450, "servicio"],
    ["Promoción · Laptop", 1080, 1080, "promocion"],
  ] as const) {
    await showAllDocuments(page);
    await page.locator("article").filter({ has: page.getByRole("heading", { name, exact: true }) })
      .getByRole("button", { name: "Editar plantilla" }).click();
    const png = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
    expect(png.readUInt32BE(16)).toBe(width);
    expect(png.readUInt32BE(20)).toBe(height);
    await writeFile(info.outputPath(file + ".png"), png);
  }

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await layers.getByRole("button", { name: "Desbloquear Fondo", exact: true }).click();
  await layers.getByRole("button", { name: "Fondo", exact: true }).click();
  await inspector.getByLabel("Paleta de fondo").selectOption("copper");
  await expect(inspector.getByLabel("Color", { exact: true })).toHaveValue("#ffe7cd");
  await inspector.getByRole("combobox", { name: "Diseño", exact: true }).selectOption("gradientTrio");
  await expect(inspector.getByLabel("Color intermedio", { exact: true })).toHaveValue("#d28356");
  await expect(inspector.getByLabel("Color final", { exact: true })).toHaveValue("#622f38");

  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Venta y servicio", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Soporte por chat", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("galeria-servicio.png") });
  await dialog.getByRole("button", { name: "Envío", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño", exact: true })).toHaveValue("shippingIcon");
});

/** Comprueba que el Brand Kit local guarde logos, fotos, colores y textos propios en IndexedDB y los exporte en .qroma. */
test("administra logos, fotos, colores y textos desde el Kit de diseño local", async ({ page, browser, baseURL }) => {
  await page.goto("/editor/");
  const saved = page.getByText("Guardado local", { exact: true });
  await expect(saved).toBeVisible();
  await page.getByRole("button", { name: "Biblioteca", exact: true }).first().click();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const creation = page.getByRole("dialog", { name: "Crear plantilla" });
  await creation.getByLabel("Nombre").fill("Campaña de marca");
  await creation.getByLabel("Ancho (px)").fill("1360");
  await creation.getByLabel("Alto (px)").fill("140");
  await creation.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const gallery = page.getByRole("dialog", { name: "Kit de diseño" });
  const tool = page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Kit" });
  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Kit de diseño" }).press("Enter");
  await expect(gallery).toBeVisible();

  // Sube un logo propio (WebP) al Brand Kit local e insértalo en el anuncio.
  await gallery.locator('input[type="file"]').setInputFiles({
    name: "logo-estudio.webp",
    mimeType: "image/webp",
    buffer: await readFile("public/assets/headphones.webp"),
  });
  await expect(gallery.getByRole("button", { name: "logo-estudio", exact: true })).toBeVisible();
  await gallery.getByRole("button", { name: "logo-estudio", exact: true }).click();
  await expect(layers.getByRole("button", { name: "logo-estudio", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Agrega un color propio en la paleta local y aplícalo como fondo nuevo.
  await tool.click();
  await gallery.getByRole("button", { name: "Colores" }).click();
  await gallery.getByPlaceholder(/Nombre/).fill("Carmesí");
  await gallery.getByLabel("Elegir color").fill("#e11d48");
  await gallery.getByRole("button", { name: "Agregar color" }).click();
  await expect(gallery.getByLabel("Aplicar color a")).toHaveValue("background");
  await gallery.getByRole("button", { name: /^Carmesí/ }).click();

  // Guarda un texto reutilizable e insértalo como placa editable.
  await tool.click();
  await gallery.getByRole("button", { name: "Textos" }).click();
  await gallery.getByPlaceholder(/Etiqueta/).fill("Lema");
  await gallery.getByPlaceholder(/Texto reutilizable/).fill("Diseña en tu navegador.");
  await gallery.getByRole("button", { name: "Guardar texto" }).click();
  await gallery.getByRole("button", { name: /^Lema/ }).click();
  await expect(page.getByLabel("Contenido")).toHaveValue("Diseña en tu navegador.");

  await expect(saved).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Campaña de marca");
  // El color guardado en IndexedDB sigue apareciendo en el selector del inspector tras recargar.
  await expect(page.getByRole("group", { name: "Colores del kit de diseño" }).first().getByRole("button", { name: "Carmesí" })).toBeVisible();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const files = unzipSync(pack);
  const doc: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
  const logoLayer = doc.layers.find((item) => item.kind === "logo");
  expect(logoLayer?.assetId).toBeTruthy();
  expect(files["assets/" + logoLayer!.assetId]).toBeDefined();

  const context = await browser.newContext({ baseURL });
  try {
    const imported = await context.newPage();
    await imported.goto("/editor/");
    await expect(imported.getByText("Guardado local", { exact: true })).toBeVisible();
    await imported.locator('input[accept=".qroma"]').setInputFiles({
      name: "brand-kit.qroma", mimeType: "application/zip", buffer: pack,
    });
    await expect(imported.getByLabel("Nombre del documento")).toHaveValue("Campaña de marca");
  } finally {
    await context.close();
  }
});

test("recorta una foto con cada marco sin cambiar el archivo original", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Prueba de marcos");
  await dialog.getByLabel("Ancho (px)").fill("200");
  await dialog.getByLabel("Alto (px)").fill("200");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Imagen", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const source = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#ff0000";
    context.fillRect(0, 0, 8, 8);
    return canvas.toDataURL().split(",")[1];
  });
  const pick = page.waitForEvent("filechooser");
  await inspector.getByRole("button", { name: "Reemplazar imagen" }).click();
  await (await pick).setFiles({ name: "rojo.png", mimeType: "image/png", buffer: Buffer.from(source, "base64") });
  await expect(inspector.locator(".asset-card img")).toBeVisible();
  await inspector.getByLabel("Encuadre").selectOption("cover");

  /** Devuelve los colores de una esquina y del centro de la foto en el PNG exportado. */
  async function samplePixels() {
    const png = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      // La caja inicial va de (20, 30) a (136, 130). El centro siempre queda dentro de los cinco marcos.
      return [22, 78].map((x, index) => Array.from(context.getImageData(x, index === 0 ? 32 : 80, 1, 1).data));
    }, png.toString("base64"));
  }

  const red = [255, 0, 0, 255], white = [255, 255, 255, 255];
  expect(await samplePixels()).toEqual([red, red]);
  const frame = inspector.getByLabel("Marco de imagen");
  for (const style of ["photoRound", "photoOval", "photoRounded", "photoArch", "photoStamp", "photoTorn", "photoBlob", "photoChamfer"]) {
    await frame.selectOption(style);
    expect(await samplePixels()).toEqual([white, red]);
  }
  await inspector.getByLabel("Tamaño de las esquinas").press("End");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(frame).toHaveValue("photoChamfer");
  await expect(inspector.getByLabel("Tamaño de las esquinas")).toHaveValue("50");
  await frame.selectOption("plain");
  expect(await samplePixels()).toEqual([red, red]);
});

/** Comprueba el zoom y el desplazamiento con píxeles reconocibles y conserva la foto original al compartir. */
test("acerca y desplaza una foto dentro del marco sin cambiar su archivo", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  // Una imagen ancha con tres zonas permite distinguir qué región entra en un marco cuadrado.
  const stripes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 120;
    canvas.height = 60;
    const context = canvas.getContext("2d")!;
    for (const [index, color] of ["#ff0000", "#00ff00", "#0000ff"].entries()) {
      context.fillStyle = color;
      context.fillRect(index * 40, 0, 40, 60);
    }
    return canvas.toDataURL().split(",")[1];
  });
  const image = Buffer.from(stripes, "base64");
  const doc = blank("Encuadre con zoom", 120, 120);
  doc.layers.push(layer("photo", "Franjas", { x: 20, y: 30, width: 60, height: 60, assetId: "franjas" }));
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "encuadre.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ franjas: "image/png" })),
      "assets/franjas": image,
    })),
  });
  await saveCurrentTemplate(page);
  await page.getByRole("button", { name: "Franjas", exact: true }).click();
  const zoom = page.getByRole("slider", { name: "Zoom de la foto" });
  const horizontal = page.getByRole("slider", { name: "Posición horizontal" });
  await expect(zoom).toHaveValue("100");
  await expect(horizontal).toHaveCount(0);

  /** Lee la esquina, la franja izquierda y el centro del marco en el PNG exportado por el editor. */
  async function samplePixels() {
    const png = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
    return page.evaluate(async (data) => {
      const rendered = new Image();
      rendered.src = "data:image/png;base64," + data;
      await rendered.decode();
      const canvas = document.createElement("canvas");
      canvas.width = rendered.width;
      canvas.height = rendered.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(rendered, 0, 0);
      return [[23, 33], [32, 57], [50, 60]].map(([x, y]) =>
        Array.from(context.getImageData(x, y, 1, 1).data),
      );
    }, png.toString("base64"));
  }

  const white = [255, 255, 255, 255], red = [255, 0, 0, 255];
  const green = [0, 255, 0, 255], blue = [0, 0, 255, 255];
  // La versión sin campo de zoom conserva el encuadre anterior. Al acercar se llena el marco.
  expect(await samplePixels()).toEqual([white, red, green]);
  await zoom.fill("200");
  expect(await samplePixels()).toEqual([red, green, green]);
  await horizontal.press("End");
  await page.getByLabel("Marco de imagen").selectOption("photoRound");
  expect(await samplePixels()).toEqual([white, green, blue]);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(zoom).toHaveValue("200");
  await expect(horizontal).toHaveValue("100");

  // El archivo compartido guarda el factor y la posición, junto con los mismos bytes de la imagen.
  const pack = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const files = unzipSync(await readFile(pack));
  const saved = JSON.parse(strFromU8(files["template.json"])) as TemplateDocument;
  const photo = saved.layers[1];
  expect(photo).toMatchObject({ photoZoom: 2, focusX: 1, fit: "contain", style: "photoRound" });
  // La importación asigna una clave propia, así que se compara la imagen que la capa realmente referencia.
  expect(Buffer.from(files["assets/" + photo.assetId])).toEqual(image);
});

/** Prueba el encuadre directo, su vista temporal y el historial con la foto seleccionada en el lienzo. */
test("encuadra la foto seleccionada con Mayús, rueda y movimiento sin clic", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Auriculares", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await expect(inspector.locator(".asset-card img")).toBeVisible();
  const zoom = inspector.getByRole("slider", { name: "Zoom de la foto" });
  const horizontal = inspector.getByRole("slider", { name: "Posición horizontal" });
  const canvasZoom = await page.getByTitle("Ajustar a pantalla").innerText();
  await inspector.getByText("Transformación", { exact: true }).click();
  const x = inspector.getByLabel("X", { exact: true });
  const y = inspector.getByLabel("Y", { exact: true });
  const canvas = page.locator(".sheet-canvas canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw Error("No se encontró el lienzo de la foto.");
  const scale = box.width / 1080;
  // El puntero parte fuera del centro para comprobar que el zoom se ancla a la zona señalada.
  const point = { x: box.x + 752 * scale, y: box.y + 575 * scale };
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, -100);
  await expect(page.locator(".sheet-canvas .konvajs-content").locator("..")).toHaveCSS("cursor", "move");
  await expect(zoom).toHaveValue("100");
  await page.keyboard.up("Shift");
  await expect(zoom).toHaveValue("125");
  const anchored = Number(await horizontal.inputValue());
  expect(anchored).toBeGreaterThan(55);

  // Mover sin modificador conserva el encuadre. Con Mayús, el contenido sigue el mouse dentro del marco.
  await page.mouse.move(point.x + 10, point.y);
  await expect(horizontal).toHaveValue(String(anchored));
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, -100);
  await page.mouse.move(point.x - 25, point.y + 10, { steps: 4 });
  await page.keyboard.up("Shift");
  await expect(zoom).toHaveValue("156");
  expect(Number(await horizontal.inputValue())).toBeGreaterThan(anchored + 7);
  await expect(page.getByTitle("Ajustar a pantalla")).toHaveText(canvasZoom);
  await expect(x).toHaveValue("312");
  await expect(y).toHaveValue("213");

  // La rueda y el movimiento se revierten juntos. Esc retira una vista temporal sin agregar historial.
  const undo = page.getByRole("button", { name: "Deshacer", exact: true });
  await undo.click();
  await expect(zoom).toHaveValue("125");
  await expect(horizontal).toHaveValue(String(anchored));
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, -100);
  await expect(page.locator(".sheet-canvas .konvajs-content").locator("..")).toHaveCSS("cursor", "move");
  await page.keyboard.press("Escape");
  await page.keyboard.up("Shift");
  await expect(zoom).toHaveValue("125");
  await expect(horizontal).toHaveValue(String(anchored));

  await layers.getByRole("button", { name: "Bloquear Auriculares" }).click();
  await expect(zoom).toBeDisabled();
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, -100);
  await page.mouse.move(point.x - 25, point.y + 10);
  await page.keyboard.up("Shift");
  await expect(zoom).toHaveValue("125");
});

test("agrega diagonales en una plantilla en blanco y guarda el diseño al compartir", async ({ page, browser, baseURL }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Diagonales de prueba");
  await dialog.getByLabel("Ancho (px)").fill("320");
  await dialog.getByLabel("Alto (px)").fill("240");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const layers = page.getByRole("complementary", { name: "Capas" });
  const design = page.getByRole("combobox", { name: "Diseño", exact: true });
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Diagonales", exact: true }).click();
  await expect(design).toHaveValue("diagonalWide");
  /** Exporta la composición actual para comparar los píxeles que cambian al elegir otro diseño. */
  const png = async (p: Page) => readFile(await downloaded(p, () =>
    p.getByRole("button", { name: "Exportar PNG" }).click(),
  ));
  const wide = await png(page);
  await design.selectOption({ label: "Bandas finas" });
  const fine = await png(page);
  expect(fine.equals(wide)).toBe(false);

  // Elegir otro estilo vectorial sustituye el dibujo en la misma capa. Deshacer recupera las bandas finas.
  await design.selectOption({ label: "Esquina sólida" });
  await expect(page.getByLabel("Ancho", { exact: true })).toHaveValue("320");
  expect((await png(page)).equals(fine)).toBe(false);
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(design).toHaveValue("diagonalFine");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await layers.getByRole("button", { name: "Diagonales", exact: true }).click();
  await expect(design).toHaveValue("diagonalFine");
  const pack = await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  );
  const other = await browser.newContext({ baseURL });
  try {
    const dest = await other.newPage();
    await dest.goto("/editor/");
    await expect(dest.getByText("Guardado local", { exact: true })).toBeVisible();
    await dest.locator('input[accept=".qroma"]').setInputFiles({
      name: "diagonales.qroma", mimeType: "application/zip", buffer: await readFile(pack),
    });
    await expect(dest.getByLabel("Nombre del documento")).toHaveValue("Diagonales de prueba");
    expect((await png(dest)).equals(fine)).toBe(true);
  } finally {
    await other.close();
  }
});

/** Verifica que la Biblioteca guarde una plantilla editable con su propia identidad. */
test("duplica una plantilla con la misma composición y guarda sus cambios por separado", async ({ page }) => {
  const originalName = "Frecuencia Studio";
  const copyName = originalName + " · copia";
  const price = page.getByRole("button", { name: "Precio", exact: true });
  const content = page.getByLabel("Contenido");
  const name = page.getByLabel("Nombre del documento");
  const saved = page.getByText("Guardado local", { exact: true });

  /** Descarga el documento con su revisión e identificadores para comparar lo que guarda Qroma. */
  async function exportDocument(): Promise<TemplateDocument> {
    const file = await downloaded(page, () =>
      page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
    );
    return JSON.parse(strFromU8(unzipSync(await readFile(file))["template.json"]));
  }

  /** Lee el PNG a tamaño real para comparar la apariencia de ambas plantillas. */
  async function exportImage() {
    return readFile(await downloaded(page, () =>
      page.getByRole("button", { name: "Exportar PNG" }).click(),
    ));
  }

  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(saved).toBeVisible();
  await page.getByRole("button", { name: "Auriculares", exact: true }).click();
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Reemplazar imagen" }).click();
  await (await picker).setFiles("public/assets/headphones.webp");
  // El selector queda vacío cuando la capa ya usa el archivo subido en lugar de la colección.
  await expect(page.getByRole("combobox", { name: "Imagen de muestra" })).toHaveValue("");
  await price.click();
  await content.fill("$1,999");
  await expect(saved).toBeVisible();
  const original = await exportDocument();
  const originalPng = await exportImage();
  expect(original.layers.find((layer) => layer.kind === "photo")?.assetId).toMatch(/^[0-9a-f-]{36}$/);

  await showAllDocuments(page);
  const originalCard = page.locator("article").filter({ has: page.getByRole("heading", { name: originalName, exact: true }) });
  await expect(originalCard.getByRole("button", { name: "Duplicar plantilla" })).toBeVisible();
  await originalCard.getByRole("button", { name: "Vista previa de " + originalName }).click();
  await page.getByRole("dialog", { name: originalName }).getByRole("button", { name: "Duplicar plantilla" }).click();
  await expect(name).toHaveValue(copyName);

  // La copia conserva el formato, el orden, los permisos y los archivos, con claves, revisión y fecha propias.
  const copy = await exportDocument();
  expect(copy.id).not.toBe(original.id);
  expect(Date.parse(copy.createdAt ?? "")).toBeGreaterThan(Date.parse(original.createdAt ?? ""));
  expect(copy).toEqual({
    ...original, id: copy.id, revision: 1, name: copyName, type: "template", source: null,
    createdAt: copy.createdAt,
    layers: original.layers.map((layer) => ({ ...layer, id: expect.any(String) })),
  });
  expect(copy.layers.some((layer, index) => layer.id === original.layers[index].id)).toBe(false);
  expect((await exportImage()).equals(originalPng)).toBe(true);

  // Los cambios de la copia siguen ahí tras recargar y la plantilla original conserva su revisión.
  await price.click();
  await content.fill("$899");
  await expect(saved).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(name).toHaveValue(copyName);
  await price.click();
  await expect(content).toHaveValue("$899");
  await showAllDocuments(page);
  await originalCard.getByRole("button", { name: "Editar plantilla" }).click();
  await expect(name).toHaveValue(originalName);
  expect(await exportDocument()).toEqual(original);
});

test("dos piezas conservan la maestra, el precio y las fotos independientes", async ({
  page,
}) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.locator(".asset-card img")).toBeVisible();
  for (const [i, price] of ["$799", "$899"].entries()) {
    await showAllDocuments(page);
    await page
      .locator("article")
      .filter({ hasText: "Frecuencia Studio" })
      .filter({ has: page.getByRole("button", { name: "Editar plantilla" }) })
      .getByRole("button", { name: "Crear pieza", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Editar anuncio" }),
    ).toBeVisible();
    await page
      .getByRole("textbox", { name: "Precio", exact: true })
      .fill(price);
    const pick = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Reemplazar imagen" }).click();
    await (await pick).setFiles("public/assets/headphones.webp");
    await page.getByLabel("Nombre del documento").fill("Anuncio " + (i + 1));
    await expect(page.locator(".asset-card img")).toBeVisible();
    const file = await downloaded(page, () =>
      page.getByRole("button", { name: "Exportar PNG" }).click(),
    );
    const buf = await readFile(file);
    expect(buf.readUInt32BE(16)).toBe(1080);
  }
  await showAllDocuments(page);
  await expect(page.getByRole("heading", { name: "Anuncio 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Anuncio 2" })).toBeVisible();
  await page
    .locator("article")
    .filter({ hasText: "Frecuencia Studio" })
    .getByRole("button", { name: "Editar plantilla" })
    .click();
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await expect(page.getByLabel("Contenido")).toHaveValue("$2,499");
});

/** Ejerce los controles de texto y relleno sobre una plantilla v1 anterior y comprueba su intercambio. */
test("el inspector edita cursiva y degradados de distintivo y conserva su PNG al reabrir", async ({ page, browser, baseURL }) => {
  const legacy = blank("Anuncio sin ajustes nuevos", 320, 260);
  legacy.layers.push(
    layer("text", "Titular", { x: 20, y: 18, width: 280, height: 65, text: "Incluye kit GRATIS", fontSize: 28, bold: true }),
    layer("badge", "Botón", { x: 20, y: 125, width: 280, height: 54, text: "AGENDA TU MANTENIMIENTO", fontSize: 16, align: "center" }),
  );
  const archive = zipSync({ "template.json": strToU8(JSON.stringify(legacy)), "assets.json": strToU8("{}") });
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "plantilla-anterior.qroma", mimeType: "application/zip", buffer: Buffer.from(archive),
  });
  await page.getByRole("button", { name: "Titular", exact: true }).click();
  const italic = page.getByRole("button", { name: "Cursiva", exact: true });
  await expect(italic).toHaveAttribute("aria-pressed", "false");
  await italic.click();
  await expect(italic).toHaveAttribute("aria-pressed", "true");

  const sheet = page.locator(".sheet-canvas canvas").first();
  const box = await sheet.boundingBox();
  if (!box) throw Error("El lienzo no está visible.");
  await sheet.dblclick({ position: { x: 100 * box.width / 320, y: 44 * box.height / 260 } });
  const inline = page.getByRole("textbox", { name: "Editar Titular en el lienzo" });
  await expect(inline).toHaveCSS("font-style", "italic");
  await expect(inline).toHaveCSS("font-weight", "700");
  await inline.press("Escape");

  await page.getByText("Estilo por palabra", { exact: true }).click();
  const word = page.getByLabel("Palabra del texto");
  const wordItalic = page.getByLabel("Cursiva de la palabra");
  await word.selectOption("1");
  await wordItalic.selectOption("normal");
  await page.getByLabel("Peso de la palabra").selectOption("regular");
  await wordItalic.selectOption("");
  await wordItalic.selectOption("italic");
  await wordItalic.selectOption("normal");

  await page.getByRole("button", { name: "Botón", exact: true }).click();
  const fill = page.getByLabel("Relleno del distintivo");
  await expect(fill).toHaveValue("solid");
  await fill.selectOption("gradient");
  await page.getByLabel("Color inicial", { exact: true }).fill("#f52540");
  await page.getByLabel("Color final", { exact: true }).fill("#941326");
  const angle = page.getByLabel("Ángulo del degradado");
  await angle.press("Home");
  await fill.selectOption("solid");
  await expect(angle).toHaveCount(0);
  await fill.selectOption("gradient");
  await expect(page.getByLabel("Color final", { exact: true })).toHaveValue("#941326");
  await expect(angle).toHaveValue("0");
  await page.getByRole("combobox", { name: "Diseño", exact: true }).selectOption("badgeSquare");
  await expect(fill).toHaveValue("gradient");

  const fonts = await page.evaluate(async () => Promise.all(
    ["Arimo", "Inter", "Qroma Barlow Condensed"].flatMap((family) => ["400", "700"].map(async (weight) => {
      const faces = await document.fonts.load(`italic ${weight} 20px "${family}"`, "¡35% GRATIS!");
      return faces.some((face) => face.style === "italic" && face.weight === weight && face.status === "loaded");
    })),
  ));
  expect(fonts).toEqual([true, true, true, true, true, true]);
  const saved = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const packed = unzipSync(await readFile(saved));
  const doc = JSON.parse(strFromU8(packed["template.json"])) as TemplateDocument;
  expect(doc.layers.find(({ name }) => name === "Titular")).toMatchObject({
    italic: true, bold: true, wordStyles: { words: [{ index: 1, italic: false, bold: false }] },
  });
  expect(doc.layers.find(({ name }) => name === "Botón")).toMatchObject({
    style: "badgeSquare", design: { gradientFill: true, angle: 0, endColor: "#941326" },
  });
  const original = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));

  const context = await browser.newContext({ baseURL });
  try {
    const reopened = await context.newPage();
    await reopened.goto("/editor/");
    await expect(reopened.getByText("Guardado local", { exact: true })).toBeVisible();
    await reopened.locator('input[accept=".qroma"]').setInputFiles(saved);
    await expect(reopened.getByLabel("Nombre del documento")).toHaveValue(legacy.name);
    const png = await downloaded(reopened, () => reopened.getByRole("button", { name: "Exportar PNG" }).click());
    expect(await readFile(png)).toEqual(original);
  } finally {
    await context.close();
  }

  await page.getByRole("button", { name: "Titular", exact: true }).click();
  await page.getByLabel("Tipografía").selectOption("Oxanium");
  await expect(italic).toBeDisabled();
  await expect(italic).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("Tipografía").selectOption("Arial");
  if (!(await word.isVisible())) await page.getByText("Estilo por palabra", { exact: true }).click();
  await word.selectOption("1");
  await expect(wordItalic).toHaveValue("");
  await expect(page.getByLabel("Peso de la palabra")).toHaveValue("regular");
});

/** Guarda las familias añadidas al catálogo v1, reabre el diseño en otra sesión y compara sus PNG. */
test("reabre y exporta un diseño con las fuentes añadidas al catálogo", async ({ page, browser, baseURL }) => {
  // Las muestras usan el mismo texto en filas separadas y alternan regular y negrita.
  const fonts = [
    "Barlow Condensed", "Montserrat", "Lora", "Oxanium", "Atkinson Hyperlegible Next",
    "Bricolage Grotesque", "Fraunces", "IBM Plex Mono",
  ];
  const positions = fonts.map((_, index) => 22 + index * 72);
  const sample = "¡Qué año! $1,299";

  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Catálogo de tipografías");
  await dialog.getByLabel("Ancho (px)").fill("720");
  await dialog.getByLabel("Alto (px)").fill(String(fonts.length * 72 + 24));
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const y = page.getByLabel("Y", { exact: true });
  for (const [index, font] of fonts.entries()) {
    await page.getByTitle("Añadir texto").click();
    await page.getByLabel("Nombre de la capa").fill(font);
    await page.getByLabel("Contenido").fill(sample);
    await page.getByLabel("Tipografía").selectOption(font);
    // El texto se inserta en negrita. Cambia a regular las muestras que van en filas pares del arreglo.
    if (index % 2 === 0) await page.getByRole("button", { name: "Negrita", exact: true }).click();
    if (!(await y.isVisible())) await page.getByText("Transformación", { exact: true }).click();
    await y.fill(String(positions[index]));
    await y.press("Enter");
  }
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  // El navegador debe registrar los dos pesos de cada nueva familia bajo el nombre que usa el lienzo.
  const registered = await page.evaluate(async (families) => Promise.all(
    families.flatMap((family) => ["400", "700"].map(async (weight) => {
      const faces = await document.fonts.load(`${weight} 20px "Qroma ${family}"`);
      return faces.some((face) => face.weight === weight && face.status === "loaded");
    })),
  ), fonts);
  expect(registered.filter(Boolean)).toHaveLength(fonts.length * 2);

  /** Lee el PNG a tamaño real que se genera al pulsar Exportar PNG en la página indicada. */
  async function exportPng(editor: Page) {
    return readFile(await downloaded(editor, () => editor.getByRole("button", { name: "Exportar PNG" }).click()));
  }

  const original = await exportPng(page);
  const visibleText = await page.evaluate(async ({ png, rows }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    // En el fondo blanco de esta plantilla, un píxel oscuro en cada franja confirma que se dibujó el texto.
    return rows.map((top) => {
      const { data } = context.getImageData(0, top, image.width, 56);
      return data.some((value, index) => index % 4 === 0 && value < 100);
    });
  }, { png: original.toString("base64"), rows: positions });
  expect(visibleText.filter(Boolean)).toHaveLength(fonts.length);

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const packedDesign = JSON.parse(strFromU8(unzipSync(pack)["template.json"])) as TemplateDocument;
  expect(packedDesign.schemaVersion).toBe(1);
  expect(packedDesign.layers.filter((layer) => layer.kind === "text")).toMatchObject(
    fonts.map((font, index) => ({ font, bold: index % 2 === 1, text: sample })),
  );

  const other = await browser.newContext({ baseURL });
  try {
    const imported = await other.newPage();
    await imported.goto("/editor/");
    await expect(imported.getByText("Guardado local", { exact: true })).toBeVisible();
    await imported.locator('input[accept=".qroma"]').setInputFiles({
      name: "tipografias.qroma",
      mimeType: "application/zip",
      buffer: pack,
    });
    await expect(imported.getByLabel("Nombre del documento")).toHaveValue("Catálogo de tipografías");
    expect((await exportPng(imported)).equals(original)).toBe(true);
  } finally {
    await other.close();
  }
});

test("exporta texto visible y ajusta los renglones de la pieza dentro de la caja de la plantilla", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Texto en caja fija");
  await dialog.getByLabel("Ancho (px)").fill("300");
  await dialog.getByLabel("Alto (px)").fill("150");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);
  await page.getByTitle("Añadir texto").click();
  await page.getByLabel("Contenido").fill("AVISO");
  await page.getByText("Transformación", { exact: true }).click();

  /** Cambia un campo numérico del inspector y confirma su valor al salir. */
  async function setNumber(name: string, value: string) {
    const field = page.getByLabel(name, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }

  /** Obtiene el PNG que ve la persona al exportar el documento actual. */
  async function png() {
    return readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
  }

  await setNumber("Tamaño", "44");
  await setNumber("Ancho", "238");
  await setNumber("Alto", "38");
  const tight = await png();
  // Konva ya dibuja el renglón completo. Dar más altura no debe cambiar el PNG.
  await setNumber("Alto", "60");
  expect((await png()).equals(tight)).toBe(true);

  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await dialog.getByRole("button", { name: "Crear pieza", exact: true }).click();
  await page.getByRole("textbox", { name: "Texto", exact: true }).fill("AVISO\nREVISADO");
  const exported = await png();
  const pixels = await page.locator(".sheet-canvas canvas").first().evaluate(async (view, data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const png = document.createElement("canvas");
    png.width = image.width;
    png.height = image.height;
    png.getContext("2d")!.drawImage(image, 0, 0);

    /** Cuenta píxeles oscuros en la franja donde debe aparecer el segundo renglón. */
    function countInk(canvas: HTMLCanvasElement) {
      const scale = canvas.width / 300;
      const { data } = canvas.getContext("2d")!.getImageData(
        Math.round(30 * scale), Math.round(70 * scale), Math.round(238 * scale), Math.round(12 * scale),
      );
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 100 && data[i + 3] === 255) ink++;
      }
      return ink;
    }
    return [countInk(view as HTMLCanvasElement), countInk(png)];
  }, exported.toString("base64"));
  expect(pixels[0]).toBeGreaterThan(20);
  expect(pixels[1]).toBeGreaterThan(20);

  const pack = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const files = unzipSync(await readFile(pack));
  const piece = JSON.parse(strFromU8(files["template.json"])) as TemplateDocument;
  // El ajuste se usa solo para dibujar, así la pieza conserva la caja y la fuente definidas en la plantilla.
  expect(piece.layers.find((layer) => layer.kind === "text")).toMatchObject({ width: 238, height: 60, fontSize: 44 });
});

/** Verifica el dibujo, el guardado y la herencia del contorno y la sombra en un precio. */
test("conserva el contorno y la sombra del texto en la vista previa y el PNG", async ({ page }, info) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await page.getByText("Contorno y sombra", { exact: true }).click();
  const outline = page.getByRole("slider", { name: "Grosor del contorno" });
  const shadow = page.getByRole("slider", { name: "Intensidad de la sombra" });
  await expect(outline).toHaveValue("0");
  await expect(shadow).toHaveValue("0");

  /** Recupera el PNG a tamaño real del documento que está abierto en el editor. */
  async function exportPng() {
    return readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
  }

  const original = await exportPng();
  await shadow.fill("35");
  const withShadow = await exportPng();
  expect(withShadow.equals(original)).toBe(false);
  await shadow.fill("70");
  const strongerShadow = await exportPng();
  expect(strongerShadow.equals(withShadow)).toBe(false);

  // El magenta permite reconocer el contorno de esta prueba entre los demás colores del anuncio.
  await page.getByLabel("Color del contorno", { exact: true }).fill("#ff00ff");
  await outline.fill("4.5");
  /** Cuenta los píxeles en el color usado por el contorno de prueba. */
  function magentaPixels(element: Element) {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 220 && pixels[i + 1] < 45 && pixels[i + 2] > 220 && pixels[i + 3] > 150) count++;
    }
    return count;
  }
  const drawing = page.locator(".sheet-canvas canvas").first();
  await expect.poll(() => drawing.evaluate(magentaPixels)).toBeGreaterThan(0);
  const styled = await exportPng();
  expect(styled.equals(strongerShadow)).toBe(false);
  await page.screenshot({ path: info.outputPath("efectos-de-texto.png") });

  // Volver a cero retira los dos efectos del dibujo, aunque sus ajustes sigan disponibles en Propiedades.
  await outline.fill("0");
  await shadow.fill("0");
  await expect.poll(() => drawing.evaluate(magentaPixels)).toBe(0);
  expect((await exportPng()).equals(original)).toBe(true);
  await outline.fill("4.5");
  await shadow.fill("70");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  expect((await exportPng()).equals(styled)).toBe(true);

  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Vista previa" });
  await expect.poll(() => preview.locator(".preview-art canvas").first().evaluate(magentaPixels)).toBeGreaterThan(0);
  await preview.getByRole("button", { name: "Crear pieza" }).click();
  await expect(page.getByText("Contorno y sombra", { exact: true })).toHaveCount(0);
  await page.getByRole("region", { name: "Precio", exact: true }).getByRole("textbox").fill("$1,999");
  const file = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const packed = JSON.parse(strFromU8(unzipSync(await readFile(file))["template.json"])) as TemplateDocument;
  expect(packed.layers.find((layer) => layer.name === "Precio")).toMatchObject({
    text: "$1,999",
    design: { textOutlineColor: "#ff00ff", textOutlineWidth: 4.5, textShadowOpacity: 0.7 },
  });
});

/** Comprueba que la mezcla y el color de sombra se eligen en la capa y viajan en el archivo. */
test("guarda la mezcla y el color de sombra de la capa", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await page.getByText("Contorno y sombra", { exact: true }).click();
  await page.getByLabel("Color de la sombra", { exact: true }).fill("#00cc88");
  await page.getByLabel("Mezcla", { exact: true }).selectOption("multiply");
  await page.getByLabel("Sombra corta", { exact: true }).fill("40");
  await page.getByLabel("Color de la sombra corta", { exact: true }).fill("#112233");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  const file = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const packed = JSON.parse(strFromU8(unzipSync(await readFile(file))["template.json"])) as TemplateDocument;
  expect(packed.layers.find((item) => item.name === "Precio")).toMatchObject({
    blend: "multiply",
    shapeShadow: 0.4,
    design: { textShadowColor: "#00cc88", shapeShadowColor: "#112233" },
  });

  await page.getByLabel("Mezcla", { exact: true }).selectOption("");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await expect(page.getByLabel("Mezcla", { exact: true })).toHaveValue("");
  const cleared = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const next = JSON.parse(strFromU8(unzipSync(await readFile(cleared))["template.json"])) as TemplateDocument;
  expect(next.layers.find((item) => item.name === "Precio")).not.toHaveProperty("blend");
});

/** Comprueba que se puede acercar, arrastrar y retocar una foto autorizada debajo de un precio editable. */
test("retoca, mueve y redimensiona la foto autorizada de una pieza", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  // Coloca el precio sobre el centro del anuncio, encima de la foto que se va a mover en la pieza.
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await page.getByText("Transformación", { exact: true }).click();
  for (const [label, value] of [["X", "510"], ["Y", "518"]]) {
    const field = page.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  await page.locator("article").filter({ hasText: "Frecuencia Studio" })
    .getByRole("button", { name: "Crear pieza", exact: true }).click();
  const photo = page.getByRole("region", { name: "Auriculares", exact: true });
  const x = photo.getByLabel("X", { exact: true });
  const y = photo.getByLabel("Y", { exact: true });
  await expect(x).toHaveValue("312");
  await expect(y).toHaveValue("213");

  // El centro cae en las dos capas. El doble clic abre el precio y el arrastre mueve la foto.
  const canvas = page.locator(".sheet-canvas canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw Error("No se pudo encontrar el lienzo de la pieza.");
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  await page.mouse.dblclick(centerX, centerY);
  const inlinePrice = page.getByRole("textbox", { name: "Editar Precio en el lienzo" });
  await expect(inlinePrice).toHaveValue("$2,499");
  await inlinePrice.press("Escape");
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 34, centerY + 25, { steps: 5 });
  await page.mouse.up();
  await expect(x).not.toHaveValue("312");
  await expect(y).not.toHaveValue("213");

  const width = photo.getByLabel("Ancho", { exact: true });
  await width.fill("612");
  await width.press("Enter");
  await photo.getByRole("combobox", { name: "Encuadre", exact: true }).selectOption("cover");
  // Producción puede acercar la foto porque la plantilla permite ajustar su encuadre.
  const zoom = photo.getByRole("slider", { name: "Zoom de la foto" });
  await zoom.fill("240");
  await page.mouse.move(centerX, centerY);
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Shift");
  await expect(zoom).toHaveValue("300");
  await photo.getByRole("checkbox", { name: "Mejorar imagen" }).check();
  await photo.getByRole("checkbox", { name: "Reflejo" }).check();
  await photo.getByRole("button", { name: "Retocar foto" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Acercar foto" }).click();
  await dialog.getByRole("button", { name: "Desplazar" }).click();
  const viewport = dialog.locator(".retouch-area");
  const viewportBox = await viewport.boundingBox();
  if (!viewportBox) throw Error("No se pudo encontrar el área de retoque.");
  const scrollBefore = await viewport.evaluate((area) => area.scrollTop);
  // Arrastrar con la mano desplaza la vista sin incorporar un trazo al historial.
  await page.mouse.move(viewportBox.x + viewportBox.width / 2, viewportBox.y + viewportBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(viewportBox.x + viewportBox.width / 2, viewportBox.y + viewportBox.height / 2 - 30, { steps: 5 });
  await page.mouse.up();
  expect(await viewport.evaluate((area) => area.scrollTop)).toBeGreaterThan(scrollBefore);
  await expect(dialog.getByRole("button", { name: "Deshacer retoque" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Quitar fondo claro" }).click();
  await dialog.getByRole("button", { name: "Aplicar retoque" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(width).toHaveValue("612");
  await expect(zoom).toHaveValue("300");
  await expect(photo.getByRole("checkbox", { name: "Mejorar imagen" })).toBeChecked();

  // La pieza incluye la máscara y las medidas al compartirla, además del recurso original.
  const pack = await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  );
  const files = unzipSync(await readFile(pack));
  const piece = JSON.parse(strFromU8(files["template.json"])) as TemplateDocument;
  const adjusted = piece.layers.find((item) => item.name === "Auriculares");
  expect(adjusted).toMatchObject({ width: 612, fit: "cover", photoZoom: 3, enhanced: true, reflection: true, assetId: "studio-headphones" });
  expect(adjusted?.maskId).toBeTruthy();
  expect(files["assets/" + adjusted?.maskId]).toBeDefined();
});

test("crea una plantilla, deshace movimientos y conserva un retoque reversible", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.locator(".asset-card img")).toBeVisible();
  await page
    .getByRole("button", { name: "Biblioteca", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Oferta de prueba");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(
    "Oferta de prueba",
  );
  await page.getByTitle("Añadir foto").click();
  const pick = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Reemplazar imagen" }).click();
  const bytes = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 60;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 60, 60);
    ctx.fillStyle = "black";
    ctx.fillRect(10, 10, 40, 40);
    ctx.fillStyle = "white";
    ctx.fillRect(20, 20, 20, 20);
    return c.toDataURL().split(",")[1];
  });
  await (
    await pick
  ).setFiles({
    name: "equipo.png",
    mimeType: "image/png",
    buffer: Buffer.from(bytes, "base64"),
  });
  await page.getByRole("button", { name: "Retocar foto" }).click();
  await page.getByRole("button", { name: "Quitar fondo claro" }).click();
  /** Lee la transparencia del borde y del centro para verificar que el retoque conserva la zona interior. */
  const alpha = () =>
    page.locator(".retouch-area canvas").evaluate((c) => {
      const ctx = (c as HTMLCanvasElement).getContext("2d")!;
      return [
        ctx.getImageData(0, 0, 1, 1).data[3],
        ctx.getImageData(30, 30, 1, 1).data[3],
      ];
    });
  expect(await alpha()).toEqual([0, 255]);
  const paint = dialog.locator(".retouch-area canvas");
  const brush = dialog.locator(".retouch-brush");
  await dialog.getByRole("slider", { name: "Tamaño del pincel" }).fill("10");
  await paint.hover({ position: { x: 30, y: 30 } });
  await expect(brush).toBeVisible();
  expect((await brush.boundingBox())?.width).toBeCloseTo(10, 1);
  await dialog.getByRole("button", { name: "Acercar foto" }).click();
  // La vista duplica el contorno, pero la máscara conserva el diámetro de 10 píxeles.
  await paint.hover({ position: { x: 60, y: 60 } });
  expect((await brush.boundingBox())?.width).toBeCloseTo(20, 1);
  await page.screenshot({ path: test.info().outputPath("retoque-pincel.png") });
  await paint.click({ position: { x: 60, y: 60 } });
  expect(await alpha()).toEqual([0, 0]);
  await page.keyboard.press("Control+z");
  expect(await alpha()).toEqual([0, 255]);
  await dialog.getByRole("button", { name: "Rehacer retoque" }).click();
  expect(await alpha()).toEqual([0, 0]);
  const originalView = dialog.getByRole("button", { name: "Ver original" });
  await originalView.click();
  expect(await alpha()).toEqual([255, 255]);
  await originalView.click();
  expect(await alpha()).toEqual([0, 0]);
  await dialog.getByRole("button", { name: "Recuperar" }).click();
  await paint.click({ position: { x: 60, y: 60 } });
  expect(await alpha()).toEqual([0, 255]);
  await page.getByRole("button", { name: "Aplicar retoque" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Retocar foto" }).click();
  await expect.poll(alpha).toEqual([0, 255]);
  await page.getByTitle("Restaurar original").click();
  expect(await alpha()).toEqual([255, 255]);
  await dialog.getByRole("button", { name: "Deshacer retoque" }).click();
  expect(await alpha()).toEqual([0, 255]);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByText("Transformación", { exact: true }).click();
  await page.getByLabel("X", { exact: true }).fill("44");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByLabel("X", { exact: true })).not.toHaveValue("44");
  await page.getByRole("button", { name: "Rehacer", exact: true }).click();
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("44");

  /** Inicia la exportación desde el editor abierto en esta prueba. */
  const png = () => page.getByRole("button", { name: "Exportar PNG" }).click();
  const original = await readFile(await downloaded(page, png));
  const pack = await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  );
  const other = await browser.newContext({ baseURL });
  try {
    const dest = await other.newPage();
    await dest.goto("/editor/");
    await expect(
      dest.getByText("Guardado local", { exact: true }),
    ).toBeVisible();
    await dest.locator('input[accept=".qroma"]').setInputFiles({
      name: "retoque.qroma",
      mimeType: "application/zip",
      buffer: await readFile(pack),
    });
    await expect(dest.getByLabel("Nombre del documento")).toHaveValue(
      "Oferta de prueba",
    );
    const imported = await readFile(
      await downloaded(dest, () =>
        dest.getByRole("button", { name: "Exportar PNG" }).click(),
      ),
    );
    expect(imported.equals(original)).toBe(true);
  } finally {
    await other.close();
  }
});

/** Verifica los márgenes de seguridad genéricos en formatos estándar y que no alteren el PNG exportado. */
test("muestra márgenes de seguridad genéricos y exporta el PNG limpio", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Crear plantilla" });
  await dialog.getByLabel("Nombre", { exact: true }).fill("Banner con margen");
  await dialog.getByRole("button", { name: "Footer 1360 × 140 px", exact: true }).click();
  await dialog.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  await saveCurrentTemplate(page);

  const toggle = page.getByRole("button", { name: "Márgenes de seguridad", exact: true });
  const canvases = page.locator(".sheet-canvas canvas");
  const exportButton = page.getByRole("button", { name: "Exportar PNG" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(canvases).toHaveCount(2);

  const fileWithGuides = await downloaded(page, () => exportButton.click());
  const buffer = await readFile(fileWithGuides);
  expect([buffer.readUInt32BE(16), buffer.readUInt32BE(20)]).toEqual([1360, 140]);

  await toggle.click();
  await expect(canvases).toHaveCount(1);
  expect((await readFile(await downloaded(page, () => exportButton.click()))).equals(buffer)).toBe(true);
});

test("archiva, restaura y elimina una muestra solo al escribir ELIMINAR", async ({ page }, info) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation");
  const archived = page.getByRole("button", { name: "Archivadas", exact: true });
  const sample = page.locator("article").filter({ has: page.getByRole("heading", { name: "Frecuencia Studio", exact: true }) });

  await showAllDocuments(page);
  await sample.getByRole("button", { name: "Archivar plantilla" }).click();
  await expect(sample).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Editor", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  await expect(sample).toHaveCount(0);
  await archived.click();
  await expect(sample.getByRole("button", { name: "Crear pieza" })).toHaveCount(0);
  await sample.getByRole("button", { name: "Restaurar" }).click();
  await expect(sample).toHaveCount(0);
  await page.getByRole("button", { name: "Todas", exact: true }).click();
  await expect(sample.getByRole("button", { name: "Editar plantilla" })).toBeVisible();
  await sample.getByRole("button", { name: "Archivar plantilla" }).click();
  await expect(sample).toHaveCount(0);
  await archived.click();

  const remove = sample.getByRole("button", { name: "Eliminar", exact: true });
  const dialog = page.getByRole("dialog", { name: "Eliminar plantilla" });
  const confirmation = dialog.getByRole("textbox");
  const submit = dialog.getByRole("button", { name: "Eliminar definitivamente" });
  await remove.click();
  await expect(dialog).toContainText("Frecuencia Studio");
  for (const invalid of ["", "eliminar", "ELIMINAR ", " ELIMINAR"]) {
    await confirmation.fill(invalid);
    await expect(submit).toBeDisabled();
  }
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(sample).toBeVisible();
  await remove.click();
  await confirmation.fill("ELIMINAR");
  await expect(submit).toBeEnabled();
  await page.screenshot({ path: info.outputPath("confirmacion.png") });
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("No hay documentos archivados.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  await expect(sample).toHaveCount(0);
  await archived.click();
  await expect(page.getByText("No hay documentos archivados.")).toBeVisible();
});

test("archiva, restaura y elimina una pieza sin perder los cambios al restaurarla", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const template = page.locator("article").filter({ has: page.getByRole("heading", { name: "Frecuencia Studio", exact: true }) });
  const piece = page.locator("article").filter({ has: page.getByRole("heading", { name: "Frecuencia Studio · Pieza", exact: true }) });
  const archived = page.getByRole("button", { name: "Archivadas", exact: true });

  await showAllDocuments(page);
  await template.getByRole("button", { name: "Crear pieza" }).click();
  const price = page.getByRole("textbox", { name: "Precio", exact: true });
  await price.fill("$1,899");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  await piece.getByRole("button", { name: "Archivar pieza" }).click();
  await expect(piece).toHaveCount(0);
  await expect(template).toBeVisible();
  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  await page.getByRole("button", { name: "Piezas", exact: true }).click();
  await expect(piece).toHaveCount(0);
  await archived.click();
  await expect(piece.getByRole("button", { name: "Abrir pieza" })).toHaveCount(0);
  await piece.getByRole("button", { name: "Restaurar" }).click();
  await expect(piece).toHaveCount(0);
  await page.getByRole("button", { name: "Piezas", exact: true }).click();
  await piece.getByRole("button", { name: "Abrir pieza" }).click();
  await expect(price).toHaveValue("$1,899");

  await showAllDocuments(page);
  await piece.getByRole("button", { name: "Archivar pieza" }).click();
  await expect(piece).toHaveCount(0);
  await archived.click();
  await piece.getByRole("button", { name: "Eliminar", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Eliminar pieza" });
  const confirm = dialog.getByRole("textbox");
  const remove = dialog.getByRole("button", { name: "Eliminar definitivamente" });
  await confirm.fill("eliminar");
  await expect(remove).toBeDisabled();
  await confirm.fill("ELIMINAR");
  await remove.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("No hay documentos archivados.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  await expect(piece).toHaveCount(0);
  await expect(template).toBeVisible();
  await archived.click();
  await expect(piece).toHaveCount(0);
});

test("conserva las piezas de una instalación local anterior al archivar su plantilla", async ({ page }) => {
  await page.route("**/probar-archivo-anterior", (route) => route.fulfill({ body: "<html></html>", contentType: "text/html" }));
  await page.goto("/probar-archivo-anterior");
  // Simula el almacén que tenían los usuarios antes de agregar el índice de piezas y la carpeta de archivo.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("qroma-studio", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("documents", { keyPath: "id" });
      request.result.createObjectStore("assets");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("documents", "readwrite");
      const store = tx.objectStore("documents");
      const template = { schemaVersion: 1, id: "plantilla-anterior", revision: 1, name: "Plantilla anterior",
        width: 320, height: 240, type: "template", source: null, layers: [] };
      store.add(template);
      store.add({ ...template, id: "pieza-anterior", name: "Pieza anterior", type: "piece", source: { id: template.id, revision: 1 } });
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => { db.close(); resolve(); };
    };
  }));

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await showAllDocuments(page);
  const template = page.locator("article").filter({ hasText: "Plantilla anterior" });
  await template.getByRole("button", { name: "Archivar plantilla" }).click();
  await expect(template).toHaveCount(0);
  await page.getByRole("button", { name: "Archivadas", exact: true }).click();
  await template.getByRole("button", { name: "Eliminar", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Eliminar plantilla" });
  await dialog.getByRole("textbox").fill("ELIMINAR");
  await dialog.getByRole("button", { name: "Eliminar definitivamente" }).click();
  await expect(dialog.getByRole("alert")).toContainText("ya se usó para crear piezas");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(template).toBeVisible();
  await page.getByRole("button", { name: "Piezas", exact: true }).click();
  await page.locator("article").filter({ hasText: "Pieza anterior" }).getByRole("button", { name: "Abrir pieza" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Pieza anterior");
});

test("exporta la composición del momento del clic mientras se carga una foto", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/assets/headphones.webp", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const exportButton = page.getByRole("button", { name: "Exportar PNG" });
  const exporting = page.waitForEvent("download");
  await exportButton.click();
  try {
    await expect(exportButton).toBeDisabled();
    await page.getByRole("button", { name: "Precio", exact: true }).click();
    await page.getByLabel("Contenido").fill("$100");
  } finally {
    release();
  }
  const snapshot = await readFile((await (await exporting).path())!);
  const changed = await readFile(
    await downloaded(page, () => exportButton.click()),
  );
  expect(changed.equals(snapshot)).toBe(false);
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  const restored = await readFile(
    await downloaded(page, () => exportButton.click()),
  );
  expect(restored.equals(snapshot)).toBe(true);
});

test("avisa de ediciones simultáneas y conserva una copia exportable", async ({
  page,
  context,
}) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await page.getByLabel("Contenido").fill("$500");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const second = await context.newPage();
  await second.goto("/editor/");
  await openCurrentEditor(second);
  await expect(
    second.getByText("Guardado local", { exact: true }),
  ).toBeVisible();
  await second.getByRole("button", { name: "Precio", exact: true }).click();
  await expect(second.getByLabel("Contenido")).toHaveValue("$500");
  await page.getByLabel("Contenido").fill("$600");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await second.getByLabel("Contenido").fill("$700");
  await expect(second.getByRole("alert")).toContainText(
    "cambió en otra ventana",
  );
  await expect(second.getByLabel("Contenido")).toHaveValue("$700");
  const pack = await downloaded(second, () =>
    second.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  );
  await page.reload();
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await expect(page.getByLabel("Contenido")).toHaveValue("$600");
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "recuperación.qroma",
    mimeType: "application/zip",
    buffer: await readFile(pack),
  });
  await expect(
    page.getByRole("button", { name: "Precio", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Precio", exact: true }).click();
  await expect(page.getByLabel("Contenido")).toHaveValue("$700");
});

test("un paquete incompleto deja intacto el documento actual", async ({
  page,
}) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "incompleto.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from("incompleto"),
  });
  await expect(page.getByRole("alert")).toContainText("incompleto");
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(
    "Frecuencia Studio",
  );
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
});

/** Comprueba que el ajuste recupera el encuadre tanto en móvil como en escritorio. */
test("ajusta y centra el lienzo después de cambiar el zoom", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 920 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  // En móvil (390 px) la barra compacta el estado a un botón con ícono y aria-label «Guardado local».
  await expect(page.getByRole("button", { name: "Guardado local", exact: true })).toBeVisible();

  const fit = page.getByRole("button", { name: "Ajustar lienzo", exact: true });
  const viewport = page.locator(".workspace .viewport");
  const canvas = viewport.locator("canvas").first();
  const zoom = page.getByTitle("Ajustar a pantalla");
  const fittedZoom = await zoom.innerText();
  await expect(fit).toHaveAttribute("aria-pressed", "true");

  // Dos pasos de zoom hacen que el anuncio desborde el área y se pueda desplazar.
  const zoomIn = page.getByRole("button", { name: "Acercar", exact: true });
  await zoomIn.click();
  await zoomIn.click();
  await expect(zoom).not.toHaveText(fittedZoom);
  await viewport.evaluate((area) => area.scrollTo(area.scrollWidth, area.scrollHeight));
  await expect.poll(() => viewport.evaluate((area) => area.scrollLeft)).toBeGreaterThan(0);

  await fit.click();
  await expect(zoom).toHaveText(fittedZoom);
  await expect.poll(() =>
    viewport.evaluate((area) => ({
      horizontal: area.scrollWidth - area.clientWidth,
      vertical: area.scrollHeight - area.clientHeight,
    })),
  ).toEqual({ horizontal: 0, vertical: 0 });
  await expect(canvas).toBeInViewport({ ratio: 1 });
  await expect(fit).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Alejar", exact: true }).click();
  await expect(fit).toHaveAttribute("aria-pressed", "false");
  await zoom.click();
  await expect(zoom).toHaveText(fittedZoom);
  await expect(fit).toHaveAttribute("aria-pressed", "true");

  // El modo automático recalcula el encuadre al pasar de un tamaño móvil a uno de escritorio.
  await page.setViewportSize({ width: 1440, height: 920 });
  await expect(zoom).not.toHaveText(fittedZoom);
  const desktopZoom = await zoom.innerText();
  await zoomIn.click();
  await expect(zoom).not.toHaveText(desktopZoom);
  await fit.press("Enter");
  await expect(zoom).toHaveText(desktopZoom);
  await expect(canvas).toBeInViewport({ ratio: 1 });
});

/** Comprueba el ajuste al centro y a los bordes, el zoom y el historial de un arrastre. */
test("alinea capas al centro y a los bordes con guías magnéticas", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  const dimensions = { width: 601, height: 401 };
  await dialog.getByLabel("Nombre", { exact: true }).fill("Prueba de guías");
  await dialog.getByLabel("Ancho (px)").fill(String(dimensions.width));
  await dialog.getByLabel("Alto (px)").fill(String(dimensions.height));
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);
  await page.getByTitle("Añadir texto").click();
  await page.getByText("Transformación", { exact: true }).click();

  const xField = page.getByLabel("X", { exact: true });
  const yField = page.getByLabel("Y", { exact: true });
  const start = { x: Number(await xField.inputValue()), y: Number(await yField.inputValue()) };
  const width = Number(await page.getByLabel("Ancho", { exact: true }).inputValue());
  const height = Number(await page.getByLabel("Alto", { exact: true }).inputValue());
  const canvases = page.locator(".sheet-canvas canvas");
  const toggle = page.getByRole("button", { name: "Guías magnéticas", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  /** Inicia un arrastre real. Tanto el punto inicial como el desplazamiento usan píxeles del documento. */
  async function dragLayer(from: { x: number; y: number }, by: { x: number; y: number }) {
    const box = await canvases.first().boundingBox();
    if (!box) throw Error("No se encontró el lienzo para arrastrar la capa.");
    // La caja visible permite convertir un movimiento del documento a la escala de pantalla actual.
    const scale = box.width / dimensions.width;
    await page.mouse.move(box.x + from.x * scale, box.y + from.y * scale);
    await page.mouse.down();
    await page.mouse.move(box.x + (from.x + by.x) * scale, box.y + (from.y + by.y) * scale, { steps: 8 });
  }

  const center = { x: (dimensions.width - width) / 2, y: (dimensions.height - height) / 2 };
  await dragLayer({ x: start.x + width / 2, y: start.y + height / 2 }, {
    x: center.x - start.x + 3,
    y: center.y - start.y + 3,
  });
  await expect(canvases).toHaveCount(2);
  // Cada eje se ve en la capa de guías por encima del dibujo mientras el mouse está presionado.
  const guidePixels = await canvases.nth(1).evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext("2d")!;
    return [
      context.getImageData(Math.floor(canvas.width / 2), 10, 1, 1).data[3],
      context.getImageData(10, Math.floor(canvas.height / 2), 1, 1).data[3],
    ];
  });
  expect(guidePixels.every((alpha) => alpha > 0)).toBe(true);
  await page.mouse.up();
  await expect(canvases).toHaveCount(1);
  await expect(xField).toHaveValue(String(center.x));
  await expect(yField).toHaveValue(String(center.y));

  const png = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
  const exportedGuidePixel = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = "data:image/png;base64," + base64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    // Arriba del texto y sobre el eje vertical, el PNG solo debe mostrar el fondo blanco.
    return [...context.getImageData(Math.floor(image.width / 2), 10, 1, 1).data];
  }, png.toString("base64"));
  expect(exportedGuidePixel).toEqual([255, 255, 255, 255]);

  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(xField).toHaveValue(String(start.x));
  await expect(yField).toHaveValue(String(start.y));

  // Al girar la capa 90°, su borde derecho coincide con X y su borde inferior queda a un ancho de Y.
  const rotate = page.getByLabel("Giro", { exact: true });
  await rotate.fill("90");
  await rotate.press("Enter");
  await page.getByRole("button", { name: "Alejar", exact: true }).click();
  const rotatedCenter = { x: start.x - height / 2, y: start.y + width / 2 };
  const edge = { x: dimensions.width, y: dimensions.height - width };
  const towardEdge = { x: edge.x - start.x - 4, y: edge.y - start.y - 4 };
  await dragLayer(rotatedCenter, towardEdge);
  await page.mouse.up();
  await expect(xField).toHaveValue(String(edge.x));
  await expect(yField).toHaveValue(String(edge.y));

  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await dragLayer(rotatedCenter, towardEdge);
  await expect(canvases).toHaveCount(1);
  await page.mouse.up();
  expect(Number(await xField.inputValue())).toBeLessThan(edge.x);
  expect(Number(await yField.inputValue())).toBeLessThan(edge.y);
});

/** Comprueba la selección múltiple y las operaciones que cambian varias posiciones a la vez. */
test("mueve, alinea y distribuye las capas seleccionadas con Mayús", async ({ page }, info) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Fila de productos");
  await dialog.getByLabel("Ancho (px)").fill("500");
  await dialog.getByLabel("Alto (px)").fill("360");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  // Las cajas tienen tamaños distintos y la segunda gira para distinguir bordes de orígenes y de centros.
  const samples = [
    { name: "Producto A", x: 40, y: 60, width: 40, height: 40, rotation: 0 },
    { name: "Producto B", x: 140, y: 90, width: 60, height: 30, rotation: 90 },
    { name: "Producto C", x: 290, y: 210, width: 80, height: 48, rotation: 0 },
  ];
  for (const sample of samples) {
    await page.getByTitle("Añadir texto").click();
    await page.getByLabel("Nombre de la capa").fill(sample.name);
    await page.getByLabel("Contenido").fill(sample.name.at(-1)!);
    if (!(await page.getByLabel("X", { exact: true }).isVisible())) {
      await page.getByText("Transformación", { exact: true }).click();
    }
    for (const [label, value] of [["X", sample.x], ["Y", sample.y], ["Ancho", sample.width],
      ["Alto", sample.height], ["Giro", sample.rotation]] as const) {
      const field = page.getByLabel(label, { exact: true });
      await field.fill(String(value));
      await field.press("Enter");
    }
  }

  /** Lee las posiciones que Qroma guardó en el archivo editable para comparar la edición completa. */
  async function storedPositions() {
    await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
    const file = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
    const packed = JSON.parse(strFromU8(unzipSync(await readFile(file))["template.json"])) as TemplateDocument;
    return packed.layers.filter((layer) => layer.kind === "text").map(({ x, y }) => ({ x, y }));
  }

  const initial = samples.map(({ x, y }) => ({ x, y }));
  const layers = page.getByRole("complementary", { name: "Capas" });
  const selected = layers.locator('button.layer-name[aria-pressed="true"]');
  const horizontal = page.getByRole("button", { name: "Distribuir horizontalmente", exact: true });
  const canvas = page.locator(".sheet-canvas canvas").first();
  // Bloquea el fondo para comprobar que una capa fija no entre en la selección con Mayús.
  await layers.getByRole("button", { name: "Bloquear Fondo", exact: true }).click();
  await layers.getByRole("button", { name: "Producto A", exact: true }).click();
  const box = await canvas.boundingBox();
  if (!box) throw Error("No se encontró el lienzo con los productos.");
  const scale = box.width / 500;
  await canvas.click({ position: { x: 125 * scale, y: 120 * scale }, modifiers: ["Shift"] });
  await expect(selected).toHaveCount(2);
  await expect(horizontal).toBeDisabled();
  await layers.getByRole("button", { name: "Fondo", exact: true }).click({ modifiers: ["Shift"] });
  await expect(selected).toHaveCount(2);
  await layers.getByRole("button", { name: "Producto C", exact: true }).click({ modifiers: ["Shift"] });
  await expect(selected).toHaveCount(3);
  await page.screenshot({ path: info.outputPath("seleccion-multiple.png") });

  // Arrastra A casi hasta que el borde derecho del grupo toque el lienzo. La guía termina el ajuste de las tres cajas.
  const pointer = { x: box.x + 60 * scale, y: box.y + 80 * scale };
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.down();
  await page.mouse.move(pointer.x + 127 * scale, pointer.y + 45 * scale, { steps: 8 });
  await expect(page.locator(".sheet-canvas canvas")).toHaveCount(2);
  await page.mouse.up();
  expect(await storedPositions()).toEqual(initial.map(({ x, y }) => ({ x: x + 130, y: y + 45 })));

  const undo = page.getByRole("button", { name: "Deshacer", exact: true });
  await undo.click();
  expect(await storedPositions()).toEqual(initial);
  await expect(selected).toHaveCount(3);

  // Alinea los bordes superiores y comprueba cada distribución con un solo Deshacer entre operaciones.
  await page.getByRole("button", { name: "Alinear arriba", exact: true }).click();
  expect(await storedPositions()).toEqual(initial.map(({ x }) => ({ x, y: 60 })));
  await undo.click();
  await horizontal.click();
  expect(await storedPositions()).toEqual([initial[0], { x: 200, y: 90 }, initial[2]]);
  await undo.click();
  await page.getByRole("button", { name: "Distribuir verticalmente", exact: true }).click();
  expect(await storedPositions()).toEqual([initial[0], { x: 140, y: 125 }, initial[2]]);
  await undo.click();
  await page.keyboard.press("ArrowRight");
  expect(await storedPositions()).toEqual(initial.map(({ x, y }) => ({ x: x + 1, y })));

  await layers.getByRole("button", { name: "Bloquear Producto B", exact: true }).click();
  await expect(layers.getByRole("button", { name: "Producto B", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(horizontal).toBeDisabled();
  // Ocultar una capa la retira de la selección y mostrarla de nuevo permite añadirla con Mayús.
  const productC = layers.getByRole("button", { name: "Producto C", exact: true });
  await layers.getByRole("button", { name: "Ocultar Producto C", exact: true }).click();
  await expect(selected).toHaveCount(1);
  await layers.getByRole("button", { name: "Mostrar Producto C", exact: true }).click();
  await expect(productC).toHaveAttribute("aria-pressed", "false");
  await productC.click({ modifiers: ["Shift"] });
  await expect(selected).toHaveCount(2);
  await productC.click({ modifiers: ["Shift"] });
  await expect(selected).toHaveCount(1);
  await expect(page.getByLabel("Nombre de la capa")).toHaveValue("Producto A");
});

/** Comprueba edición directa, historial y permisos con un título girado y el precio de una pieza. */
/** Revisa el ciclo de un grupo editable con capas intercaladas y una imagen incluida en el paquete. */
test("agrupa, transforma y reutiliza capas en otra plantilla y en un archivo .qroma", async ({ page }) => {
  const source = blank("Kit promocional", 500, 360);
  const title = layer("text", "Nombre del kit", { x: 30, y: 30, width: 60, height: 40, text: "Kit", fontSize: 20, ink: "#07114e" });
  const middle = layer("graphic", "Franja intercalada", { x: 80, y: 40, width: 65, height: 30 });
  const photo = layer("photo", "Foto del kit", { x: 120, y: 50, width: 40, height: 40, assetId: "studio-laptop" });
  source.layers.push(title, middle, photo);
  const bytes = zipSync({
    "template.json": strToU8(JSON.stringify(source)),
    "assets.json": strToU8(JSON.stringify({ "studio-laptop": "image/webp" })),
    "assets/studio-laptop": await readFile(new URL("../public/assets/laptop.webp", import.meta.url)),
  });

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({ name: "kit.qroma", mimeType: "application/zip", buffer: Buffer.from(bytes) });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(source.name);
  await saveCurrentTemplate(page);
  const layers = page.getByRole("complementary", { name: "Capas" });
  const exportPNG = page.getByRole("button", { name: "Exportar PNG" });
  const originalPNG = await readFile(await downloaded(page, () => exportPNG.click()));
  await layers.getByRole("button", { name: title.name, exact: true }).click();
  await layers.getByRole("button", { name: photo.name, exact: true }).click({ modifiers: ["Shift"] });
  await layers.getByRole("button", { name: "Agrupar", exact: true }).click();
  const nameField = page.getByLabel("Nombre del grupo");
  await nameField.fill("Bloque del kit");
  await nameField.press("Enter");
  // Agrupar capas intercaladas mantiene los mismos píxeles y deja a la franja entre las dos.
  expect(await readFile(await downloaded(page, () => exportPNG.click()))).toEqual(originalPNG);

  const x = page.getByLabel("X del grupo");
  const canvas = await page.locator(".sheet-canvas canvas").first().boundingBox();
  if (!canvas) throw Error("No se encontró el lienzo del grupo.");
  const scale = canvas.width / source.width;
  // Arrastra una de las capas que forman el grupo. Deshacer revierte el desplazamiento de las dos.
  const pointer = { x: canvas.x + 45 * scale, y: canvas.y + 45 * scale };
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.down();
  await page.mouse.move(pointer.x + 25 * scale, pointer.y + 20 * scale, { steps: 6 });
  await page.mouse.up();
  await expect(x).toHaveValue("55");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(x).toHaveValue("30");

  await layers.getByRole("button", { name: "Bloquear " + photo.name }).click();
  await expect(x).toBeDisabled();
  await layers.getByRole("button", { name: "Desbloquear " + photo.name }).click();
  await expect(x).toBeEnabled();
  await x.fill("50");
  await x.press("Enter");
  const width = page.getByLabel("Ancho del grupo");
  await expect(width).toHaveValue("130");
  await width.fill("260");
  await width.press("Enter");
  await expect(page.getByLabel("Alto del grupo")).toHaveValue("120");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(width).toHaveValue("130");
  await page.getByRole("button", { name: "Rehacer", exact: true }).click();
  await expect(width).toHaveValue("260");

  const group = layers.getByRole("button", { name: "Seleccionar grupo Bloque del kit" });
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await group.click();
  await expect(width).toHaveValue("260");
  await layers.getByRole("button", { name: title.name, exact: true }).click();
  await page.getByLabel("Contenido").fill("Kit Pro");
  await group.click();

  // Exporta solo las capas del grupo y verifica que viajen la geometría y los bytes de imagen.
  const bundle = await readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar grupo" }).click()));
  const files = unzipSync(bundle);
  const exported = JSON.parse(strFromU8(files["template.json"])) as TemplateDocument;
  expect(exported.groups?.[0].layerIds).toEqual(exported.layers.map(({ id }) => id));
  expect(exported.layers).toMatchObject([
    { name: title.name, x: 0, y: 0, width: 120, fontSize: 40, text: "Kit Pro" },
    { name: photo.name, x: 180, y: 40, width: 80, assetId: "studio-laptop" },
  ]);
  expect(files["assets/studio-laptop"]).toBeDefined();

  await page.getByRole("button", { name: "Copiar grupo" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);
  await layers.getByRole("button", { name: "Pegar grupo" }).click();
  await expect(group).toBeVisible();
  await expect(width).toHaveValue("260");
  await page.getByRole("button", { name: "Desagrupar" }).click();
  await expect(group).toHaveCount(0);
  await expect(layers.getByRole("button", { name: title.name, exact: true })).toBeVisible();
  await expect(layers.getByRole("button", { name: photo.name, exact: true })).toBeVisible();

  // El archivo se abre como una plantilla con el mismo grupo listo para reutilizarse.
  await page.locator('input[accept=".qroma"]').setInputFiles({ name: "bloque.qroma", mimeType: "application/zip", buffer: bundle });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Bloque del kit");
  await group.click();
  await expect(width).toHaveValue("260");
});

test("edita títulos y precios con doble clic en el lienzo", async ({ page }, info) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Edición directa de texto");
  await dialog.getByLabel("Ancho (px)").fill("600");
  await dialog.getByLabel("Alto (px)").fill("400");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);
  await page.getByTitle("Añadir texto").click();
  await page.getByLabel("Nombre de la capa").fill("Título");
  const content = page.getByLabel("Contenido", { exact: true });
  await content.fill("Título original");
  await page.getByText("Transformación", { exact: true }).click();
  const rotation = page.getByLabel("Giro", { exact: true });
  await rotation.fill("20");
  await rotation.press("Enter");
  await page.getByRole("button", { name: "Alejar", exact: true }).click();

  const canvas = page.locator(".sheet-canvas canvas").first();
  const inline = page.locator(".canvas-text-editor");
  /** Hace doble clic en un punto expresado en píxeles del documento con el zoom actual. */
  async function editAt(x: number, y: number) {
    const box = await canvas.boundingBox();
    if (!box) throw Error("No se encontró el lienzo para editar el texto.");
    await canvas.dblclick({ position: { x: x * box.width / 600, y: y * box.height / 400 } });
  }

  // La caja nace en (60, 60). El punto de prueba cae dentro de ella después de aplicarle el giro.
  await editAt(160, 122);
  await expect(page.getByRole("textbox", { name: "Editar Título en el lienzo" })).toBeFocused();
  await expect(inline).toHaveValue("Título original");
  const layout = await inline.evaluate((element) => {
    const style = getComputedStyle(element);
    const matrix = new DOMMatrixReadOnly(style.transform);
    return { x: parseFloat(style.left), y: parseFloat(style.top), angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI };
  });
  const box = await canvas.boundingBox();
  if (!box) throw Error("No se pudo medir la escala del lienzo.");
  expect(layout.x).toBeCloseTo(60 * box.width / 600, 0);
  expect(layout.y).toBeCloseTo(60 * box.height / 400, 0);
  expect(layout.angle).toBeCloseTo(20, 2);

  // El inspector conserva la versión guardada mientras el campo nativo tiene un borrador.
  await inline.fill("Oferta de");
  await inline.press("End");
  await inline.press("Shift+Enter");
  await page.keyboard.insertText("temporada");
  await expect(inline).toHaveValue("Oferta de\ntemporada");
  await expect(content).toHaveValue("Título original");
  await page.screenshot({ path: info.outputPath("edicion-texto-lienzo.png") });
  await inline.press("Enter");
  await expect(inline).toHaveCount(0);
  await expect(content).toHaveValue("Oferta de\ntemporada");
  await expect(page.getByLabel("Tipografía")).toHaveValue("Arial");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(content).toHaveValue("Título original");
  await page.getByRole("button", { name: "Rehacer", exact: true }).click();
  await expect(content).toHaveValue("Oferta de\ntemporada");

  await editAt(160, 122);
  await inline.fill("Deshacer borrador");
  await inline.press("Escape");
  await expect(inline).toHaveCount(0);
  await expect(content).toHaveValue("Oferta de\ntemporada");

  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Bloquear Título", exact: true }).click();
  await editAt(160, 122);
  await expect(inline).toHaveCount(0);
  await layers.getByRole("button", { name: "Desbloquear Título", exact: true }).click();
  await layers.getByRole("button", { name: "Título", exact: true }).click();
  await page.getByText("Permisos en producción", { exact: true }).click();
  await page.getByLabel("Permitir cambiar texto").uncheck();

  // Esta pieza no tiene fotos movibles. Solo el distintivo conserva permiso de edición de texto.
  await page.getByTitle("Añadir distintivo").click();
  await page.getByLabel("Nombre de la capa").fill("Precio");
  await content.fill("$799");
  const y = page.getByLabel("Y", { exact: true });
  if (!(await y.isVisible())) await page.getByText("Transformación", { exact: true }).click();
  await y.fill("230");
  await y.press("Enter");
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("dialog", { name: "Vista previa" }).getByRole("button", { name: "Crear pieza" }).click();
  await expect(page.getByText("Edición rápida", { exact: true })).toBeVisible();
  await editAt(160, 122);
  await expect(inline).toHaveCount(0);
  await editAt(230, 260);
  await expect(page.getByRole("textbox", { name: "Editar Precio en el lienzo" })).toBeFocused();
  await expect(inline).toHaveValue("$799");
  await inline.fill("$899");
  await page.getByText("Lienzo 1", { exact: true }).click();
  await expect(inline).toHaveCount(0);
  const price = page.getByRole("region", { name: "Precio", exact: true }).getByRole("textbox");
  await expect(price).toHaveValue("$899");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.reload();
  await openCurrentEditor(page);
  await expect(price).toHaveValue("$899");
});

/** Verifica los gestos y atajos de zoom con el lienzo abierto y mientras se escribe en un campo. */
test("acerca y aleja el lienzo con la rueda y el teclado numérico", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  const zoom = page.getByTitle("Ajustar a pantalla");
  const fit = page.getByRole("button", { name: "Ajustar lienzo" });
  const canvas = page.locator(".sheet-canvas");
  const fittedZoom = await zoom.innerText();
  const before = await canvas.boundingBox();
  if (!before) throw Error("No se encontró el lienzo.");

  // Toma un punto fuera del centro para distinguir el zoom hacia el mouse de un aumento centrado.
  const fraction = 0.6;
  const x = before.x + before.width * fraction;
  const y = before.y + before.height * fraction;
  await canvas.hover({ position: { x: before.width * fraction, y: before.height * fraction } });
  await page.mouse.wheel(0, -100);
  await expect(zoom).not.toHaveText(fittedZoom);
  await expect(fit).toHaveAttribute("aria-pressed", "false");
  const after = await canvas.boundingBox();
  if (!after) throw Error("No se encontró el lienzo ampliado.");
  expect(after.width).toBeGreaterThan(before.width);
  expect(Math.abs(after.x + after.width * fraction - x)).toBeLessThan(2);
  expect(Math.abs(after.y + after.height * fraction - y)).toBeLessThan(2);

  // Con la herramienta Desplazar, arrastrar mueve el anuncio y la rueda sigue cambiando la escala.
  const viewport = page.locator(".workspace .viewport");
  const previousScroll = await viewport.evaluate((area) => area.scrollTop);
  await page.getByRole("button", { name: "Desplazar", exact: true }).click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 24, y - 24);
  await page.mouse.up();
  await expect.poll(() => viewport.evaluate((area) => area.scrollTop)).toBeGreaterThan(previousScroll);
  await page.mouse.wheel(0, 100);
  await expect(zoom).toHaveText(fittedZoom);
  await page.keyboard.press("NumpadAdd");
  await expect(zoom).not.toHaveText(fittedZoom);
  const keypadZoom = await zoom.innerText();

  // Los signos se siguen insertando como texto si el foco está en un campo editable.
  const name = page.getByRole("textbox", { name: "Nombre del documento" });
  const initialName = await name.inputValue();
  await name.press("End");
  await name.press("NumpadAdd");
  await name.press("NumpadSubtract");
  await expect(name).toHaveValue(initialName + "+-");
  await expect(zoom).toHaveText(keypadZoom);

  await zoom.focus();
  await page.keyboard.press("NumpadSubtract");
  await expect(zoom).toHaveText(fittedZoom);
  await fit.click();
  await expect(fit).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Ayuda", exact: true }).click();
  const help = page.getByRole("dialog", { name: "Atajos del editor" });
  await expect(help.getByText("Rueda sobre el lienzo")).toBeVisible();
  await expect(help.getByText("+ / − del teclado numérico")).toBeVisible();
});

/** Recorre Ayuda en escritorio y móvil para comprobar que la guía cabe y la Q respeta la preferencia de movimiento. */
test("Ayuda agrupa los atajos y anima la Q al abrir", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const trigger = page.getByRole("button", { name: "Ayuda", exact: true });
  const help = page.getByRole("dialog", { name: "Atajos del editor" });
  const emblem = help.locator(".editor-help-emblem");
  await trigger.click();
  for (const topic of ["Lienzo y fotos", "Capas", "Edición"]) {
    await expect(help.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  }
  await expect(help.locator("dt")).toHaveCount(11);
  // El símbolo usa el archivo de marca y la pasada azul se reproduce una vez por apertura.
  const logo = await emblem.evaluate((element) => {
    const ink = getComputedStyle(element, "::after");
    return { image: ink.maskImage, animation: ink.animationName, iterations: ink.animationIterationCount };
  });
  expect(logo.image).toContain("/qroma.svg");
  expect(logo.animation).toBe("editor-help-blue");
  expect(logo.iterations).toBe("1");
  await page.screenshot({ path: info.outputPath("ayuda-escritorio.png"), animations: "disabled" });

  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await page.setViewportSize({ width: 390, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.click();
  const motion = await emblem.evaluate((element) => getComputedStyle(element, "::after").animationName);
  expect(motion).toBe("none");
  expect(await help.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);

  // El último atajo se alcanza con desplazamiento y el botón Cerrar sigue al alcance.
  const redo = help.getByText("Rehacer", { exact: true });
  await redo.scrollIntoViewIfNeeded();
  await expect(redo).toBeInViewport();
  const close = help.getByRole("button", { name: "Cerrar" });
  await expect(close).toBeInViewport();
  await page.screenshot({ path: info.outputPath("ayuda-movil.png") });
  await close.click();
  await expect(help).toBeHidden();
});

/** Comprueba los avisos de guardado local en Biblioteca, barra superior y Ayuda. */
test("avisa que todo se guarda solo en el navegador en Biblioteca, barra superior y Ayuda", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  // En la primera visita aparece el aviso discreto en la Biblioteca y desaparece al confirmarlo.
  const notice = page.locator(".local-storage-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Todo se guarda solo en este navegador");
  await notice.getByRole("button", { name: "Entendido", exact: true }).click();
  await expect(notice).toBeHidden();

  // Al recargar recuerda la decisión en localStorage.
  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await expect(notice).toHaveCount(0);

  // El indicador de la barra superior explica el guardado local al hacer clic y cierra con Escape.
  const badge = page.getByRole("button", { name: "Guardado local", exact: true });
  await badge.click();
  const popover = page.locator(".local-save-popover");
  await expect(popover).toBeVisible();
  await expect(popover).toContainText("Se guarda solo en este navegador");
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();

  // El botón de GitHub en la barra superior abre el repositorio open source en otra pestaña.
  const github = page.getByRole("link", { name: "Ver código en GitHub", exact: true });
  await expect(github).toBeVisible();
  await expect(github).toHaveAttribute("href", "https://github.com/maggots555/qroma-studio");
  await expect(github).toHaveAttribute("target", "_blank");

  // En Ayuda también queda documentado el guardado local y el respaldo en .qroma.
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Ayuda", exact: true }).click();
  const help = page.getByRole("dialog", { name: "Atajos del editor" });
  await expect(help).toContainText("Guardado solo en este navegador:");
  await expect(help).toContainText("Compartir archivo .qroma");
});

/** Comprueba la ficha de Qroma, la animación decorativa y su alternativa para pantallas con movimiento reducido. */
test("Acerca de identifica al desarrollador y muestra la playa con aves en Q", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const help = page.getByRole("button", { name: "Ayuda", exact: true });
  const trigger = page.getByRole("button", { name: "Acerca de", exact: true });
  await trigger.click();
  const about = page.getByRole("dialog", { name: "Acerca de", exact: true });
  await expect(about.getByText("Jorge Magos", { exact: true })).toBeVisible();
  await expect(about.getByText("Objetivo", { exact: true })).toBeVisible();
  await expect(about.getByText("Tecnologías", { exact: true })).toBeVisible();
  for (const technology of ["Astro", "React", "TypeScript", "Konva", "IndexedDB"]) {
    await expect(about.getByText(technology, { exact: true })).toBeVisible();
  }
  const bird = about.locator(".about-beach-bird").first();
  const wave = about.locator(".about-beach-foam").last();
  const breaker = about.locator(".about-beach-breaker").first();
  await expect(bird).toHaveCSS("animation-name", "about-beach-flight, about-beach-land");
  await expect(bird).toHaveCSS("color", "rgb(183, 233, 255)");
  await expect(wave).toHaveCSS("animation-name", "about-beach-tide");
  await expect(breaker).toHaveCSS("animation-name", "about-beach-break");
  // El ancho del reflejo puede oscilar, pero su centro debe quedarse debajo del sol.
  const sun = await about.locator(".about-beach-sun").boundingBox();
  const reflection = await about.locator(".about-beach-reflection").first().boundingBox();
  if (!sun || !reflection) throw new Error("El atardecer debe mostrar el sol y su reflejo.");
  expect(Math.abs(sun.x + sun.width / 2 - (reflection.x + reflection.width / 2))).toBeLessThan(1);
  // La silueta es el logo del producto, compartido con el botón de marca del editor.
  await expect(bird.locator(".about-beach-bird-mark")).toHaveCSS("mask-image", /qroma\.svg/);
  const firstPosition = await bird.evaluate((element) => getComputedStyle(element).transform);
  await expect.poll(() => bird.evaluate((element) => getComputedStyle(element).transform)).not.toBe(firstPosition);
  await page.screenshot({ path: info.outputPath("acerca-de-playa.png") });

  await page.keyboard.press("Escape");
  await expect(about).toBeHidden();
  const helpBox = await help.boundingBox();
  const triggerBox = await trigger.boundingBox();
  if (!helpBox || !triggerBox) throw new Error("Los botones de Ayuda y Acerca de deben estar visibles.");
  expect(triggerBox.y).toBeGreaterThan(helpBox.y);

  await page.setViewportSize({ width: 390, height: 680 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger.click();
  await expect(bird).toHaveCSS("animation-name", "about-beach-land");
  await expect(bird).toHaveCSS("animation-duration", "0s");
  await expect(wave).toHaveCSS("animation-name", "none");
  await expect(breaker).toHaveCSS("animation-name", "none");
  const stillVisitor = about.locator(".about-beach-visitor");
  await expect(stillVisitor).toHaveCSS("animation-name", "about-beach-visitor-still, about-beach-visitor-still");
  await expect(stillVisitor).toHaveCSS("animation-delay", "60s, 300s");
  const close = about.getByRole("button", { name: "Cerrar" });
  await expect(close).toBeInViewport();
  expect(await about.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("acerca-de-movil.png") });
  await close.click();
  await expect(about).toBeHidden();
});

/** Comprueba el minuto de espera, el recorrido por la orilla y la pose final del visitante. */
test("Acerca de muestra al visitante al cumplir un minuto", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const trigger = page.getByRole("button", { name: "Acerca de", exact: true });
  await trigger.click();
  const about = page.getByRole("dialog", { name: "Acerca de", exact: true });
  const visitor = about.locator(".about-beach-visitor");
  await expect(visitor).toHaveCSS("animation-delay", "60s, 300s");
  const frames = await visitor.evaluate(async (figure) => {
    const walker = figure.querySelector(".about-beach-walker");
    const seated = figure.querySelector(".about-beach-seated");
    if (!walker || !seated) throw new Error("Faltan las poses del visitante.");

    // Muestrea el instante anterior al minuto, la salida del agua y la llegada a la arena.
    const animations = figure.getAnimations({ subtree: true });
    for (const animation of animations) animation.pause();
    await Promise.all(animations.map((animation) => animation.ready));
    return [59999, 61400, 68000].map((ms) => {
      for (const animation of animations) animation.currentTime = ms;
      return {
        left: figure.getBoundingClientRect().left,
        visible: Number(getComputedStyle(figure).opacity),
        walking: Number(getComputedStyle(walker).opacity),
        sitting: Number(getComputedStyle(seated).opacity),
      };
    });
  });
  const [before, emerging, settled] = frames;
  expect(before.visible).toBe(0);
  expect(emerging).toMatchObject({ visible: 1, walking: 1, sitting: 0 });
  expect(settled.left).toBeGreaterThan(emerging.left);
  expect(settled).toMatchObject({ visible: 1, walking: 0, sitting: 1 });
  await page.screenshot({ path: info.outputPath("acerca-de-atardecer.png") });

  // La ficha móvil comienza debajo del visitante para que la escena se pueda ver completa.
  await page.setViewportSize({ width: 390, height: 680 });
  const personBox = await visitor.boundingBox();
  const panelBox = await about.locator(".editor-about-panel").boundingBox();
  if (!personBox || !panelBox) throw new Error("La escena móvil debe mostrar al visitante y la ficha.");
  expect(personBox.y + personBox.height).toBeLessThan(panelBox.y);
  await page.screenshot({ path: info.outputPath("acerca-de-atardecer-movil.png") });

  await page.keyboard.press("Escape");
  await trigger.click();
  await expect(visitor).toHaveCSS("opacity", "0");
});

/** Recorre la noche y el regreso al mar usando la línea de tiempo que usa el diálogo. */
test("Acerca de deja caer la noche y lleva al visitante de vuelta al mar", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const trigger = page.getByRole("button", { name: "Acerca de", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Acerca de", exact: true });
  const beach = dialog.locator(".about-beach");
  const frames = await beach.evaluate(async (scene) => {
    const sky = scene.querySelector(".about-beach-night-sky");
    const moon = scene.querySelector(".about-beach-moon");
    const stars = scene.querySelector(".about-beach-stars");
    const sea = scene.querySelector(".about-beach-water");
    const visitor = scene.querySelector(".about-beach-visitor");
    const walker = scene.querySelector(".about-beach-walker");
    const seated = scene.querySelector(".about-beach-seated");
    const birds = [...scene.querySelectorAll(".about-beach-bird")];
    if (!sky || !moon || !stars || !sea || !visitor || !walker || !seated) {
      throw new Error("La playa debe mostrar los elementos del cielo y el visitante.");
    }
    const animations = scene.getAnimations({ subtree: true });
    for (const animation of animations) animation.pause();
    await Promise.all(animations.map((animation) => animation.ready));

    // Las horas de la escena se muestrean en milisegundos desde que se abrió el diálogo.
    const samples = [119999, 150000, 179999, 210000, 240000, 257000, 276000, 299999, 304000, 308000].map((ms) => {
      for (const animation of animations) animation.currentTime = ms;
      const horizon = sea.getBoundingClientRect().top;
      return {
        sky: Number(getComputedStyle(sky, "::before").opacity),
        moon: Number(getComputedStyle(moon).opacity),
        stars: Number(getComputedStyle(stars).opacity),
        perched: birds.filter((bird) => bird.getBoundingClientRect().top > horizon
          && Number(getComputedStyle(bird, "::after").opacity) < .25).length,
        visitor: Number(getComputedStyle(visitor).opacity),
        walker: Number(getComputedStyle(walker).opacity),
        sitting: Number(getComputedStyle(seated).opacity),
        position: visitor.getBoundingClientRect().left,
      };
    });
    for (const animation of animations) animation.currentTime = 276000;
    return samples;
  });
  const [day, dusk, beforeMoon, moonrise, night, landing, resting, beforeReturn, returning, underwater] = frames;
  expect(day).toMatchObject({ sky: 0, moon: 0, stars: 0 });
  expect(dusk.sky).toBeGreaterThan(0);
  expect(beforeMoon.moon).toBe(0);
  expect(moonrise.moon).toBeGreaterThan(0);
  expect(night).toMatchObject({ sky: 1, moon: 1, stars: 1, perched: 0 });
  expect(landing.perched).toBeGreaterThan(0);
  expect(landing.perched).toBeLessThan(5);
  expect(resting.perched).toBe(5);
  expect(beforeReturn).toMatchObject({ visitor: 1, walker: 0, sitting: 1 });
  expect(returning).toMatchObject({ visitor: 1, walker: 1, sitting: 0 });
  expect(returning.position).toBeLessThan(beforeReturn.position);
  expect(underwater.visitor).toBe(0);
  await page.screenshot({ path: info.outputPath("acerca-de-noche.png") });
  await page.setViewportSize({ width: 390, height: 680 });
  await page.screenshot({ path: info.outputPath("acerca-de-noche-movil.png") });
});

test("en móvil el inspector edita la capa elegida con el anuncio a la vista", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Capas", exact: true }).click();
  await page.getByRole("button", { name: "Bloquear Precio", exact: true }).click();
  await page.getByRole("button", { name: "Precio", exact: true }).click();

  const content = page.getByLabel("Contenido", { exact: true });
  const canvas = page.locator(".sheet-canvas canvas").first();
  await expect(content).toBeDisabled();
  await expect(page.getByText("Capa bloqueada", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Desbloquear capa", exact: true }).click();
  await expect(content).toBeEnabled();
  await expect(content).toBeInViewport();
  await content.fill("$1,499");
  await expect(canvas).toBeInViewport();
  await expect(content).toHaveValue("$1,499");

  await page.getByRole("button", { name: "Propiedades", exact: true }).click();
  await expect(content).toBeHidden();
  await expect(canvas).toBeInViewport();
});

test("la miniatura abre una vista previa de una plantilla sin editarla", async ({ page }) => {
  await page.goto("/editor/");
  await showAllDocuments(page);
  const card = page.locator("article").filter({ hasText: "Servicio · Diagnóstico" });
  const thumbnail = await card.locator("canvas").first().boundingBox();
  await card.getByRole("button", { name: /Vista previa/ }).click();
  const preview = page.getByRole("dialog", { name: "Servicio · Diagnóstico" });
  await expect(preview).toBeVisible();
  const enlarged = await preview.locator("canvas").first().boundingBox();
  expect(enlarged!.width).toBeGreaterThan(thumbnail!.width);
  await expect(preview.getByRole("button", { name: "Crear pieza" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await expect(page.locator('article').filter({ hasText: /Pieza · / })).toHaveCount(0);
});

/** Arma un .qroma mínimo para que una conversación de prueba pueda restaurar el lienzo. */
function chatArchive(name: string) {
  const doc: TemplateDocument = {
    schemaVersion: 1,
    id: name.toLowerCase().replace(/\s+/g, "-"),
    revision: 0,
    name,
    type: "template",
    width: 1080,
    height: 1080,
    source: null,
    layers: [layer("background", "Fondo", { width: 1080, height: 1080, color: "#101828", locked: true })],
  };
  return Buffer.from(zipSync({
    "template.json": strToU8(JSON.stringify(doc)),
    "assets.json": strToU8("{}"),
  })).toString("base64");
}

/** Deja dos chats en el navegador, cada uno con un anuncio de nombre distinto. */
async function seedChats(page: Page) {
  await page.evaluate(async ({ first, second }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("qroma-studio", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("conversations", "readwrite");
      const store = tx.objectStore("conversations");
      store.put({
        id: "chat-primero", title: "primer chat", updated: "2026-01-01T00:00:00.000Z",
        messages: [{ role: "user", text: "primer chat" }], qroma: first, jobId: null,
      });
      store.put({
        id: "chat-segundo", title: "segundo chat", updated: "2026-01-02T00:00:00.000Z",
        messages: [{ role: "user", text: "segundo chat" }], qroma: second, jobId: null,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }, { first: chatArchive("Lienzo primero"), second: chatArchive("Lienzo segundo") });
}

/** Sin clave configurada el chat avisa que hace falta configurar BYOK y no crea un lienzo desde Biblioteca. */
test("el chat pide configurar API Key y recuerda su conversación local", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "IA", exact: true }).click();
  await expect(page.getByText("Abre un anuncio para conversar. El chat no crea un lienzo nuevo.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "IA", exact: true }).click();
  await expect(page.getByRole("button", { name: "Configurar API Key" })).toBeVisible();
});

/** Comprueba que cada formato llena los campos y que el lienzo usa las medidas finales. */
test("crear plantilla ofrece tamaños predefinidos y permite ajustar las medidas", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Crear plantilla" });
  const width = dialog.getByLabel("Ancho (px)");
  const height = dialog.getByLabel("Alto (px)");
  const create = dialog.getByRole("button", { name: "Crear plantilla", exact: true });
  await expect(create).toBeInViewport({ ratio: 1 });
  await expect(width).toHaveValue("1080");
  await expect(height).toHaveValue("1080");

  // Se declaran las medidas aprobadas aquí para detectar cambios accidentales en el catálogo.
  const groups = [
    ["Banners web", [
      ["Skyscraper", 480, 1200], ["Cabecera", 1360, 200], ["Medio", 1360, 180], ["Footer", 1360, 140],
    ]],
    ["Redes sociales", [
      ["Post cuadrado", 1080, 1080], ["Post vertical para Instagram", 1080, 1350],
      ["Historias de Instagram y carruseles de TikTok", 1080, 1920],
    ]],
    ["Correo electrónico", [
      ["Firma gráfica", 400, 120], ["Banner para el cuerpo del correo", 600, 200],
      ["Arte promocional para adjuntar", 1200, 800],
    ]],
    ["Publicidad web", [
      ["Anuncio horizontal para LinkedIn", 1200, 628], ["Rectángulo para Google Display", 300, 250],
      ["Banner horizontal para Google Display", 728, 90],
    ]],
  ] as const;

  await expect(dialog.getByRole("group", { name: "Banners web" })).toBeVisible();
  for (const [group, formats] of groups) {
    // Los banners web están a la vista. Los otros grupos se pueden abrir con el teclado.
    if (group !== "Banners web") await dialog.getByText(group, { exact: true }).press("Enter");
    for (const [name, w, h] of formats) {
      const button = dialog.getByRole("button", { name: `${name} ${w} × ${h} px`, exact: true });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(width).toHaveValue(String(w));
      await expect(height).toHaveValue(String(h));
    }
  }
  await expect(dialog.getByRole("button", { name: /Firma gráfica/ })).toHaveCount(0);

  // Al editar una medida se desmarca el formato y se crea el lienzo con el ajuste manual.
  await width.fill("720");
  await expect(dialog.getByRole("button", { name: /Banner horizontal para Google Display/ })).toHaveAttribute("aria-pressed", "false");
  await create.click();
  await expect(page.getByText("720 × 90 px", { exact: true })).toBeVisible();
});

/** Descartar cierra el Editor. Si no se descarta, el recargo vuelve a abrir ese borrador. */
test("descartar un borrador cierra el editor y el recargo conserva el que no se descartó", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Crear plantilla" });
  await dialog.getByLabel("Nombre", { exact: true }).fill("Borrador vivo");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByRole("button", { name: "Descartar borrador" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Borrador vivo");
  await expect(page.getByRole("button", { name: "Guardar plantilla", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Descartar borrador" }).click();
  await page.getByRole("dialog", { name: "Descartar borrador" }).getByRole("button", { name: "Descartar borrador" }).click();
  const editor = page.getByRole("navigation").getByRole("button", { name: "Editor", exact: true });
  await expect(editor).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await expect(editor).toBeDisabled();
  await expect(page.getByLabel("Nombre del documento")).toHaveCount(0);
});

/** Salir del lienzo pregunta solo cuando el cambio todavía no está en la biblioteca. */
test("salir con un borrador pregunta guardar o descartar y una plantilla guardada no", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const creation = page.getByRole("dialog", { name: "Crear plantilla" });
  await creation.getByLabel("Nombre", { exact: true }).fill("Cambio pendiente");
  await creation.getByRole("button", { name: "Crear plantilla" }).click();
  await expect(page.getByRole("button", { name: "Descartar borrador" })).toBeVisible();

  const conversations = page.getByRole("navigation").getByRole("button", { name: "Conversaciones", exact: true });
  await conversations.click();
  const leave = page.getByRole("dialog", { name: "Cambios sin guardar" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Cambio pendiente");

  await conversations.click();
  await leave.getByRole("button", { name: "Descartar borrador" }).click();
  await expect(page.getByRole("heading", { name: "Conversaciones" })).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("button", { name: "Editor", exact: true })).toBeDisabled();

  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca", exact: true }).click();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const again = page.getByRole("dialog", { name: "Crear plantilla" });
  await again.getByLabel("Nombre", { exact: true }).fill("Ya guardada");
  await again.getByRole("button", { name: "Crear plantilla" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca", exact: true }).click();
  const saveLeave = page.getByRole("dialog", { name: "Cambios sin guardar" });
  await saveLeave.getByRole("button", { name: "Guardar plantilla" }).click();
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ya guardada", exact: true })).toBeVisible();

  await openCurrentEditor(page);
  await page.getByLabel("Nombre del documento").fill("Ya guardada y editada");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await conversations.click();
  await expect(page.getByRole("dialog", { name: "Cambios sin guardar" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Conversaciones" })).toBeVisible();
});

/** Un chat viejo sin plantilla ligada no abre otro lienzo ni cambia el anuncio abierto. */
test("abrir un chat sin plantilla no crea un lienzo", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await seedChats(page);
  await openCurrentEditor(page);
  const name = await page.getByLabel("Nombre del documento").inputValue();
  await page.getByRole("button", { name: "Conversaciones", exact: true }).click();
  await page.getByRole("button", { name: "segundo chat", exact: true }).click();
  await expect(page.getByText("Esta conversación no tiene una plantilla ligada. Puedes ver sus miniaturas, pero no abre un lienzo nuevo.")).toBeVisible();
  await openCurrentEditor(page);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(name);
  await expect(page.getByRole("button", { name: "A mano", exact: true })).toHaveAttribute("aria-pressed", "true");
});

/** Borrar un chat lo quita de la lista y no vacía el lienzo. */
test("borrar un chat no quita el anuncio del lienzo", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await seedChats(page);
  await openCurrentEditor(page);
  const name = await page.getByLabel("Nombre del documento").inputValue();
  const chats = page.getByRole("button", { name: "Conversaciones", exact: true });
  await chats.click();
  await page.getByRole("button", { name: "Borrar segundo chat" }).click();
  const ask = page.getByRole("dialog", { name: "Borrar conversación" });
  await ask.getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByRole("button", { name: "primer chat", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "segundo chat", exact: true })).toHaveCount(0);
  await openCurrentEditor(page);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(name);
  await page.reload();
  await chats.click();
  await expect(page.getByRole("button", { name: "segundo chat", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "primer chat", exact: true })).toBeVisible();
});

/** Abre el chat, recibe un diseño simulado y vuelve a los controles sin perderlo. */
test("el modo IA muestra el chat y deja el diseño listo para ajustarlo a mano", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "IA", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Chat de diseño" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Configurar API Key" })).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("qroma-ai-demo", {
      detail: {
        schemaVersion: 1,
        id: "ai-demo",
        revision: 0,
        name: "Anuncio de prueba",
        type: "template",
        width: 1080,
        height: 1080,
        source: null,
        layers: [{
          id: "fondo",
          kind: "background",
          name: "Fondo",
          x: 0,
          y: 0,
          width: 1080,
          height: 1080,
          rotation: 0,
          visible: true,
          locked: true,
          opacity: 1,
          color: "#101828",
          ink: "#ffffff",
          text: "",
          fontSize: 40,
          font: "Arial",
          bold: false,
          align: "left",
          assetId: null,
          maskId: null,
          fit: "contain",
          focusX: 0.5,
          focusY: 0.5,
          enhanced: false,
          reflection: false,
          editable: [],
          style: "plain",
        }],
      },
    }));
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Anuncio de prueba");
  await page.getByRole("complementary", { name: "Chat de diseño" }).getByRole("button", { name: "A mano" }).click();
  await expect(page.getByRole("complementary", { name: "Chat de diseño" })).toBeHidden();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Anuncio de prueba");
});

/** Comprueba que el deslizador de la foto guarda la misma fuerza y oscurece el piso del producto. */
test("apoya la foto con una sombra y la conserva al compartir", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Auriculares", exact: true }).click();
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await expect(inspector.locator(".asset-card img")).toBeVisible();
  const shadow = inspector.getByRole("slider", { name: "Sombra de apoyo" });
  await expect(shadow).toHaveValue("0");

  /** Exporta el PNG actual para comparar el piso antes y después de la sombra. */
  async function exportPng() {
    return readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
  }
  const before = await exportPng();
  await shadow.fill("55");
  await expect(shadow).toHaveValue("55");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const after = await exportPng();
  const delta = await page.evaluate(async ([plain, grounded]) => {
    async function pixels(data: string) {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return context.getImageData(312, 213, 735, 725).data;
    }
    const start = await pixels(plain);
    const next = await pixels(grounded);
    let darker = 0;
    let lighter = 0;
    for (let index = 0; index < start.length; index += 4) {
      const change = (next[index] + next[index + 1] + next[index + 2])
        - (start[index] + start[index + 1] + start[index + 2]);
      if (change <= -12) darker += 1;
      else if (change >= 12) lighter += 1;
    }
    return { darker, lighter };
  }, [before.toString("base64"), after.toString("base64")]);
  expect(delta.darker).toBeGreaterThan(200);
  expect(delta.lighter).toBeLessThan(delta.darker / 10);

  await page.reload();
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Auriculares", exact: true }).click();
  await expect(shadow).toHaveValue("55");
  const pack = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const saved = JSON.parse(strFromU8(unzipSync(await readFile(pack))["template.json"])) as TemplateDocument;
  expect(saved.layers.find((item) => item.name === "Auriculares")).toMatchObject({ contactShadow: 0.55 });
});

/** Comprueba que anclar escribe X e Y junto a la capa de referencia y no guarda una relación. */
test("ancla una capa al lado de otra desde el inspector", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Anclaje");
  await dialog.getByLabel("Ancho (px)").fill("400");
  await dialog.getByLabel("Alto (px)").fill("300");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  await page.getByTitle("Añadir texto").click();
  await page.getByLabel("Nombre de la capa").fill("Titular");
  await page.getByLabel("Contenido").fill("Hola mundo");
  if (!(await page.getByLabel("X", { exact: true }).isVisible())) {
    await page.getByText("Transformación", { exact: true }).click();
  }
  for (const [label, value] of [["X", 40], ["Y", 50], ["Ancho", 160], ["Alto", 40]] as const) {
    const field = page.getByLabel(label, { exact: true });
    await field.fill(String(value));
    await field.press("Enter");
  }

  await page.getByTitle("Añadir texto").click();
  await page.getByLabel("Nombre de la capa").fill("Adorno");
  await page.getByLabel("Contenido").fill("·");
  if (!(await page.getByLabel("X", { exact: true }).isVisible())) {
    await page.getByText("Transformación", { exact: true }).click();
  }
  for (const [label, value] of [["X", 20], ["Y", 180], ["Ancho", 30], ["Alto", 20]] as const) {
    const field = page.getByLabel(label, { exact: true });
    await field.fill(String(value));
    await field.press("Enter");
  }

  await page.getByLabel("Capa de referencia").selectOption({ label: "Titular" });
  await page.getByLabel("Lado del anclaje").selectOption("right");
  await page.getByRole("button", { name: "Anclar", exact: true }).click();
  await expect(page.getByLabel("X", { exact: true })).toHaveValue("208");
  await expect(page.getByLabel("Y", { exact: true })).toHaveValue("60");
});

/** Comprueba el gesto de fijar un extremo, seguir la capa en vivo y conservarlo al compartir la plantilla. */
test("fija y arrastra un conector desde el lienzo", async ({ page }) => {
  const doc = blank("Detalle del equipo", 480, 300);
  const plate = layer("graphic", "Placa", { x: 140, y: 50, width: 80, height: 80, color: "#dddddd" });
  doc.layers.push(plate);
  const buffer = Buffer.from(zipSync({
    "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
  }));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({ name: "placa.qroma", mimeType: "application/zip", buffer });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await page.getByRole("dialog", { name: "Insertar forma" }).getByRole("button", { name: "Conector", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Propiedades" });
  await panel.getByLabel("Color", { exact: true }).fill("#e42931");
  await panel.getByLabel("Remate de inicio").selectOption("dot");
  const startX = panel.getByLabel("Inicio X (px)");
  const startY = panel.getByLabel("Inicio Y (px)");
  const endX = panel.getByLabel("Final X (px)");
  await endX.fill("320");
  await endX.press("Enter");
  const canvas = page.locator(".sheet-canvas canvas").first();
  const view = await canvas.boundingBox();
  if (!view) throw Error("El lienzo del anuncio no está visible.");

  /** Convierte las coordenadas del anuncio a la posición del mouse en la página. */
  async function pointer(x: number, y: number, steps = 1) {
    await page.mouse.move(view!.x + x * view!.width / doc.width, view!.y + y * view!.height / doc.height, { steps });
  }

  /** Lee si el conector rojo se está dibujando en un punto del lienzo de edición. */
  async function hasStroke(x: number, y: number) {
    return canvas.evaluate((node, { x, y, width, height }) => {
      const element = node as HTMLCanvasElement;
      const pixel = element.getContext("2d")!.getImageData(x * element.width / width, y * element.height / height, 1, 1).data;
      return pixel[0] > 200 && pixel[1] < 85 && pixel[2] < 85;
    }, { x, y, width: doc.width, height: doc.height });
  }

  // El primer extremo se fija al soltarlo sobre la placa. Sus valores pasan de píxeles a proporciones.
  await pointer(Number(await startX.inputValue()), Number(await startY.inputValue()));
  await page.mouse.down();
  await pointer(160, 70, 10);
  await page.mouse.up();
  await expect(panel.getByRole("combobox", { name: "Inicio del conector", exact: true })).toHaveValue(plate.id);
  await expect.poll(async () => Number(await panel.getByLabel("Inicio X (0–1)").inputValue())).toBeCloseTo(0.25, 2);
  await expect.poll(() => hasStroke(175, 77)).toBe(true);

  // La llamada acompaña a la placa antes de soltarla y sigue unida cuando se confirma el movimiento.
  expect(await hasStroke(220, 115)).toBe(false);
  await pointer(205, 115);
  await page.mouse.down();
  await pointer(265, 160, 10);
  await expect.poll(() => hasStroke(220, 115)).toBe(true);
  await page.mouse.up();
  await page.getByRole("button", { name: "Placa", exact: true }).click();
  await expect(panel.getByLabel("X", { exact: true })).toHaveValue("200");
  await expect(panel.getByLabel("Y", { exact: true })).toHaveValue("95");
  const rotation = panel.getByLabel("Giro", { exact: true });
  await rotation.fill("90");
  await rotation.press("Enter");
  await expect.poll(() => hasStroke(195, 119)).toBe(true);
  const width = panel.getByLabel("Ancho", { exact: true });
  await width.fill("104");
  await width.press("Enter");
  await expect.poll(() => hasStroke(195, 124)).toBe(true);

  const path = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const archive = await readFile(path);
  const saved: TemplateDocument = JSON.parse(strFromU8(unzipSync(archive)["template.json"]));
  const connector = saved.layers.find(({ style }) => style === "connector")!;
  expect(connector.connector).toMatchObject({ start: { layerId: plate.id }, startCap: "dot" });
  await page.locator('input[accept=".qroma"]').setInputFiles({ name: "conector.qroma", mimeType: "application/zip", buffer: archive });
  // Importar abre otro borrador. Este lienzo todavía no está en la biblioteca, así que hay que descartarlo para continuar.
  const leave = page.getByRole("dialog", { name: "Cambios sin guardar" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "Descartar borrador" }).click();
  await expect(leave).toHaveCount(0);
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  await page.getByRole("complementary", { name: "Capas" }).getByRole("button", { name: "Conector", exact: true }).click();
  await expect(panel.getByRole("combobox", { name: "Inicio del conector", exact: true })).toHaveValue(plate.id);
  await expect(panel.getByLabel("Final X (px)")).toHaveValue("320");
  await expect.poll(() => hasStroke(195, 124)).toBe(true);

  // Alt deja el extremo libre aunque se suelte sobre la placa. Deshacer conserva el vínculo inicial.
  await pointer(320, Number(await panel.getByLabel("Final Y (px)").inputValue()));
  await page.keyboard.down("Alt");
  await page.mouse.down();
  await pointer(165, 150, 10);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await expect(panel.getByRole("combobox", { name: "Final del conector", exact: true })).toHaveValue("");
  await expect.poll(async () => Number(await panel.getByLabel("Final X (px)").inputValue())).toBeCloseTo(165, 0);
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(panel.getByLabel("Final X (px)")).toHaveValue("320");

  await page.getByRole("button", { name: "Placa", exact: true }).click();
  await page.getByRole("button", { name: "Eliminar capa", exact: true }).click();
  await page.getByRole("button", { name: "Conector", exact: true }).click();
  await expect(panel.getByRole("combobox", { name: "Inicio del conector", exact: true })).toHaveValue("");
  await expect.poll(async () => Number(await panel.getByLabel("Inicio X (px)").inputValue())).toBeCloseTo(180, 0);
  await expect.poll(() => hasStroke(195, 124)).toBe(true);
});

/** Mete una capa dentro de otra con margen y aplica un color del Kit de diseño desde el inspector. */
test("ancla una capa por dentro y elige un color del kit de diseño", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Margen");
  await dialog.getByLabel("Ancho (px)").fill("640");
  await dialog.getByLabel("Alto (px)").fill("400");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const addLayer = layers.getByRole("button", { name: "Añadir capa" });

  await addLayer.click();
  await layers.getByRole("button", { name: "Distintivo", exact: true }).click();
  await addLayer.click();
  await layers.getByRole("button", { name: "Texto", exact: true }).click();
  await inspector.getByText("Transformación", { exact: true }).click();
  const place = inspector.getByLabel("Lugar del anclaje");
  await place.scrollIntoViewIfNeeded();
  await place.selectOption("inside");
  await inspector.getByLabel("Capa de referencia").selectOption({ label: "Distintivo" });
  await inspector.getByLabel("Lado del anclaje").selectOption("left");
  const margin = inspector.getByLabel("Margen");
  await margin.scrollIntoViewIfNeeded();
  await margin.fill("16");
  await margin.press("Enter");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  // La placa y el texto nacen en 64, 60. El margen izquierdo de 16 px mete el texto y lo deja centrado.
  await expect.poll(() => inspector.getByLabel("X", { exact: true }).inputValue()).toBe("80");
  await expect.poll(() => inspector.getByLabel("Y", { exact: true }).inputValue()).toBe("60");
  await inspector.getByRole("group", { name: "Colores del kit de diseño" }).first().getByRole("button", { name: "Ámbar" }).click();
  await expect(inspector.getByLabel("Color", { exact: true })).toHaveValue("#f59e0b");
});

/** Comprueba que el deslizador de una placa oscurece el piso y no aparece en el fondo. */
test("levanta un distintivo con una sombra corta", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Sombra");
  await dialog.getByLabel("Ancho (px)").fill("400");
  await dialog.getByLabel("Alto (px)").fill("240");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Distintivo", exact: true }).click();
  await expect(inspector.getByRole("slider", { name: "Sombra corta" })).toHaveValue("0");
  await layers.getByRole("button", { name: "Fondo", exact: true }).click();
  await expect(inspector.getByRole("slider", { name: "Sombra corta" })).toHaveCount(0);
  await layers.getByRole("button", { name: "Distintivo", exact: true }).click();

  async function exportPng() {
    return readFile(await downloaded(page, () => page.getByRole("button", { name: "Exportar PNG" }).click()));
  }
  const before = await exportPng();
  const shadow = inspector.getByRole("slider", { name: "Sombra corta" });
  await shadow.scrollIntoViewIfNeeded();
  await shadow.fill("80");
  await expect(shadow).toHaveValue("80");
  const after = await exportPng();
  const darker = await page.evaluate(async ([plain, lifted]) => {
    async function pixels(data: string) {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      // El distintivo nace en y 36 con alto 38. Esta franja es el piso justo debajo.
      return context.getImageData(80, 76, 140, 14).data;
    }
    const start = await pixels(plain);
    const next = await pixels(lifted);
    let count = 0;
    for (let index = 0; index < start.length; index += 4) {
      const change = (next[index] + next[index + 1] + next[index + 2])
        - (start[index] + start[index + 1] + start[index + 2]);
      if (change <= -8) count += 1;
    }
    return count;
  }, [before.toString("base64"), after.toString("base64")]);
  expect(darker).toBeGreaterThan(20);
});

/** Recorre en el inspector las seis capacidades nuevas del motor: zona segura, borde, halo, marco, reflejo y codo. */
test("edita borde en distintivos, halo radial, grosor de marcos, reflejo ajustable y conector con codo", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Motor creativo");
  await dialog.getByLabel("Ancho (px)").fill("800");
  await dialog.getByLabel("Alto (px)").fill("500");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  // El tamaño personalizado 800x500 ya ofrece el control de márgenes de seguridad.
  await expect(page.getByRole("button", { name: "Márgenes de seguridad", exact: true })).toBeVisible();

  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Borde fino en distintivo relleno (y se oculta al pasar a marco sin relleno).
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Distintivo", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("badgeCut");
  const borderWidth = inspector.getByRole("slider", { name: "Grosor del borde" });
  await borderWidth.scrollIntoViewIfNeeded();
  await borderWidth.fill("3");
  await expect(borderWidth).toHaveValue("3");
  await expect(inspector.getByLabel("Color del borde")).toBeVisible();
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("badgeOutline");
  await expect(inspector.getByRole("slider", { name: "Grosor del borde" })).toHaveCount(0);

  // 2. Halo de luz radial (sin sombra corta) y cambio a Esquinas de foto con grosor del marco.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Halo de luz", exact: true }).click();
  await expect(inspector.getByRole("slider", { name: "Suavidad del foco" })).toHaveValue("40");
  await expect(inspector.getByRole("slider", { name: "Sombra corta" })).toHaveCount(0);
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("photoCorners");
  const frameStroke = inspector.getByRole("slider", { name: "Grosor del marco" });
  await frameStroke.fill("40");
  await expect(frameStroke).toHaveValue("40");

  // 3. Conector con trazado en codo a 45° y posición del quiebre.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Conector", exact: true }).click();
  const route = inspector.getByRole("combobox", { name: "Trazado del conector" });
  await route.scrollIntoViewIfNeeded();
  await expect(route).toHaveValue("straight");
  await route.selectOption("chamfer");
  const bend = inspector.getByRole("slider", { name: "Posición del quiebre" });
  await bend.fill("30");
  await expect(bend).toHaveValue("30");

  // 4. Foto con reflejo ajustable (intensidad y altura).
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Foto", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Imagen de muestra" }).selectOption("studio-laptop");
  await inspector.getByLabel("Reflejo", { exact: true }).check();
  const reflOpacity = inspector.getByRole("slider", { name: "Intensidad del reflejo" });
  const reflHeight = inspector.getByRole("slider", { name: "Altura del reflejo" });
  await reflOpacity.fill("35");
  await reflHeight.fill("28");
  await expect(reflOpacity).toHaveValue("35");
  await expect(reflHeight).toHaveValue("28");
});

/** Comprueba que la cita de muestra trae un acuerdo y que se puede quitar y volver a crear. */
test("guarda y quita el acuerdo visual de la cita", async ({ page }) => {
  await page.goto("/editor/");
  await showAllDocuments(page);
  const card = page.locator("article").filter({ hasText: "Cita en voz baja" });
  await card.getByRole("button", { name: "Editar plantilla", exact: true }).click();
  await page.getByText("Acuerdo visual", { exact: false }).click();
  await expect(page.getByText("3 colores · 2 fuentes")).toBeVisible();
  // Permite ampliar el acuerdo desde la pantalla hasta el máximo de 8 colores y oculta el botón al llegar al tope.
  const addColorButton = page.getByRole("button", { name: "Agregar color", exact: true });
  for (let step = 0; step < 5; step += 1) {
    await addColorButton.click();
  }
  await expect(page.getByText("8 colores · 2 fuentes")).toBeVisible();
  await expect(addColorButton).toHaveCount(0);
  const expanded = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const withEight = JSON.parse(strFromU8(unzipSync(await readFile(expanded))["template.json"])) as TemplateDocument;
  expect(withEight.palette?.colors).toHaveLength(8);
  await page.getByRole("button", { name: "Quitar acuerdo", exact: true }).click();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const cleared = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const without = JSON.parse(strFromU8(unzipSync(await readFile(cleared))["template.json"])) as TemplateDocument;
  expect(without.palette).toBeUndefined();
  await page.getByRole("button", { name: "Crear acuerdo con lo que ya está", exact: true }).click();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const restored = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const withPalette = JSON.parse(strFromU8(unzipSync(await readFile(restored))["template.json"])) as TemplateDocument;
  expect(withPalette.palette?.colors.length).toBeGreaterThanOrEqual(2);
  expect(withPalette.palette?.fonts).toContain("Fraunces");
  await page.getByRole("button", { name: "Crear acuerdo con el kit", exact: true }).click();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const branded = await downloaded(page, () => page.getByRole("button", { name: "Compartir archivo .qroma" }).click());
  const fromKit = JSON.parse(strFromU8(unzipSync(await readFile(branded))["template.json"])) as TemplateDocument;
  expect(fromKit.palette?.colors).toContain("#0f172a");
  expect(fromKit.palette?.fonts).toContain("Fraunces");
});

/** Recorre en pantalla el aviso en vivo del acuerdo, las muestras rápidas, fotos del Kit y nuevas formas/tramas. */
test("muestra avisos y muestras del acuerdo visual, fotos del kit en el inspector y formas editoriales y tramas", async ({ page }) => {
  await page.goto("/editor/");
  await showAllDocuments(page);
  const card = page.locator("article").filter({ hasText: "Invitación de evento" });
  await card.getByRole("button", { name: "Editar plantilla", exact: true }).click();

  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const layers = page.getByRole("complementary", { name: "Capas" });

  // 1. El acuerdo visual muestra estado saludable y avisa en vivo si un color se sale.
  await inspector.getByText("Acuerdo visual", { exact: false }).click();
  await expect(inspector.getByText("Todas las capas visibles cumplen el acuerdo.")).toBeVisible();
  await layers.getByRole("button", { name: "Título", exact: true }).click();
  await inspector.getByLabel("Color", { exact: true }).fill("#00ff00");
  await expect(inspector.getByRole("list", { name: "Avisos del acuerdo visual" })).toContainText("#00FF00");
  // Al elegir una muestra rápida del acuerdo visual, el aviso desaparece de inmediato.
  await inspector.getByRole("group", { name: "Colores del acuerdo visual" }).first().getByRole("button", { name: "Color 2 del acuerdo" }).click();
  await expect(inspector.getByText("Todas las capas visibles cumplen el acuerdo.")).toBeVisible();

  // 2. Insertar forma editorial (Comillas de cita), forma de evento (Calendario) y trama (Lunares).
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  const shapeDialog = page.getByRole("dialog", { name: "Insertar forma" });
  await shapeDialog.getByRole("button", { name: "Editorial", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Comillas de cita", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("quoteMarks");

  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Eventos", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Calendario", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("calendarIcon");

  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Tramas", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Lunares", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("patPolka");

  // 3. Subir una foto al Kit de diseño y elegirla desde el selector de imagen del Inspector.
  const tinyPng = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 12;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#c45c26";
    context.fillRect(0, 0, 12, 12);
    return canvas.toDataURL().split(",")[1];
  });
  await tools.getByRole("button", { name: "Kit", exact: true }).click();
  const kitDialog = page.getByRole("dialog", { name: "Kit de diseño" });
  await kitDialog.getByRole("button", { name: "Fotos", exact: true }).click();
  const uploadPick = page.waitForEvent("filechooser");
  await kitDialog.getByRole("button", { name: /Subir foto/ }).click();
  await (await uploadPick).setFiles({ name: "afiche-propio.png", mimeType: "image/png", buffer: Buffer.from(tinyPng, "base64") });
  await expect(kitDialog.getByRole("button", { name: "afiche-propio", exact: true })).toBeVisible();
  await kitDialog.getByRole("button", { name: "Cerrar", exact: true }).click();

  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Foto", exact: true }).click();
  const imageSelect = inspector.getByRole("combobox", { name: "Imagen de muestra" });
  await imageSelect.selectOption({ label: "afiche-propio" });
  await expect(inspector.locator(".asset-card img")).toBeVisible();
});

/** Recorre en el editor las cinco capacidades de la fase 3: filtro/velo en foto, alineación vertical, tarjeta redondeada y JPG/WebP. */
test("edita acabado y velo en foto, alineación vertical, rectángulo redondeado con borde y exporta JPG y WebP", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre", { exact: true }).fill("Prueba fase 3");
  await dialog.getByLabel("Ancho (px)").fill("480");
  await dialog.getByLabel("Alto (px)").fill("480");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Foto con acabado blanco y negro y velo de color al 45 %.
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Foto", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Imagen de muestra" }).selectOption("studio-laptop");
  await inspector.getByLabel("Acabado de color").selectOption("bw");
  await expect(inspector.getByLabel("Acabado de color")).toHaveValue("bw");
  const overlaySlider = inspector.getByRole("slider", { name: "Velo de color" });
  await overlaySlider.fill("45");
  await expect(overlaySlider).toHaveValue("45");
  await expect(inspector.getByLabel("Color del velo")).toBeVisible();

  // 2. Rectángulo gráfico con esquinas redondeadas y borde configurable (que desaparecen al cambiar a Estrella).
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await page.getByRole("dialog", { name: "Insertar forma" }).getByRole("button", { name: "Rectángulo", exact: true }).click();
  const radiusSlider = inspector.getByRole("slider", { name: "Esquinas redondeadas" });
  await radiusSlider.fill("20");
  await expect(radiusSlider).toHaveValue("20");
  const borderSlider = inspector.getByRole("slider", { name: "Grosor del borde" });
  await borderSlider.fill("4");
  await expect(borderSlider).toHaveValue("4");
  await expect(inspector.getByLabel("Color del borde")).toBeVisible();
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("star");
  await expect(inspector.getByRole("slider", { name: "Esquinas redondeadas" })).toHaveCount(0);
  // Estrella es una forma rellena y ahora admite borde cómic; el borde se oculta al pasar a un trazo abierto.
  await expect(inspector.getByRole("slider", { name: "Grosor del borde" })).toHaveCount(1);
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("underline");
  await expect(inspector.getByRole("slider", { name: "Grosor del borde" })).toHaveCount(0);

  // 3. Texto con alineación vertical abajo.
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Texto", exact: true }).click();
  const bottomButton = inspector.getByRole("group", { name: "Alineación vertical" }).getByRole("button", { name: "Alinear abajo" });
  await bottomButton.click();
  await expect(bottomButton).toHaveAttribute("aria-pressed", "true");

  // 4. Exportación multi-formato desde Vista previa: JPG y WebP con cabeceras binarias reales.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Vista previa" });
  const formatGroup = preview.getByRole("group", { name: "Formato de imagen" });

  await formatGroup.getByRole("button", { name: "JPG", exact: true }).click();
  await expect(preview.getByRole("slider", { name: "Calidad de exportación" })).toBeVisible();
  const jpgBytes = await readFile(await downloaded(page, () => preview.getByRole("button", { name: "Descargar JPG", exact: true }).click()));
  // Cabecera mágica JPEG: FF D8.
  expect(jpgBytes[0]).toBe(0xff);
  expect(jpgBytes[1]).toBe(0xd8);

  await formatGroup.getByRole("button", { name: "WebP", exact: true }).click();
  const webpBytes = await readFile(await downloaded(page, () => preview.getByRole("button", { name: "Descargar WebP", exact: true }).click()));
  // Cabecera mágica WebP: RIFF....WEBP.
  expect(webpBytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(webpBytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
});

/** Comprueba que la carga de fuentes se recupere ante un fallo transitorio de red en una variante WOFF2. */
test("reintenta la carga de una fuente WOFF2 si falla el primer intento", async ({ page }) => {
  let attempts = 0;
  await page.route("**/assets/fonts/ibm-plex-mono-400.woff2", async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  await page.goto("/editor/");
  await openCurrentEditor(page);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await expect(page.getByText(/No se pudo cargar Qroma IBM Plex Mono/)).toHaveCount(0);
  expect(attempts).toBeGreaterThanOrEqual(2);
});

/** Recorre en pantalla el borde sticker de foto, las fuentes Anton/Bangers, resaltado por renglón, globos y reacciones. */
test("configura borde sticker en foto, fuentes Anton y Bangers, resaltado por renglón, globos y stickers de reacción", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Foto con borde sticker configurable.
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Foto", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Imagen de muestra" }).selectOption("studio-bateria-hinchada");
  const stickerSlider = inspector.getByRole("slider", { name: "Borde sticker" });
  await stickerSlider.fill("12");
  await expect(stickerSlider).toHaveValue("12");
  await expect(inspector.getByLabel("Color del sticker")).toBeVisible();

  // 2. Texto con fuentes Anton/Bangers y resaltado por renglón.
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Texto", exact: true }).click();
  const fontSelect = inspector.getByLabel("Tipografía");
  await fontSelect.selectOption("Anton");
  await expect(fontSelect).toHaveValue("Anton");
  await fontSelect.selectOption("Bangers");
  await expect(fontSelect).toHaveValue("Bangers");
  await inspector.getByText("Contorno y sombra", { exact: true }).click();
  const highlightSlider = inspector.getByRole("slider", { name: "Resaltado por renglón" });
  await highlightSlider.fill("90");
  await expect(highlightSlider).toHaveValue("90");
  await expect(inspector.getByLabel("Color del resaltado")).toBeVisible();

  // 3. Globo de pensamiento con cola y borde cómic (y limpieza al cambiar a estrella).
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Insertar forma" });
  await dialog.getByRole("button", { name: "Globo de pensamiento", exact: true }).click();
  const tailSelect = inspector.getByLabel("Dirección de cola");
  await tailSelect.selectOption("right");
  await expect(tailSelect).toHaveValue("right");
  const tailOffset = inspector.getByRole("slider", { name: "Posición de cola" });
  await tailOffset.fill("65");
  await expect(tailOffset).toHaveValue("65");
  const borderSlider = inspector.getByRole("slider", { name: "Grosor del borde" });
  await borderSlider.fill("4");
  await expect(borderSlider).toHaveValue("4");
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("star");
  await expect(inspector.getByLabel("Dirección de cola")).toHaveCount(0);

  // 4. Sticker de la categoría Reacciones desde la galería de formas, con borde cómic configurable.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Reacciones", exact: true }).click();
  await dialog.getByRole("button", { name: "Fuego", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("fireIcon");
  const reactionBorder = inspector.getByRole("slider", { name: "Grosor del borde" });
  await reactionBorder.fill("6");
  await expect(reactionBorder).toHaveValue("6");
  await expect(inspector.getByLabel("Color del borde")).toBeVisible();
});

/** Comprueba en pantalla el espejo horizontal de fotos y el anclaje interior centrado sin la cola de un globo. */
test("voltea una foto horizontalmente y ancla un texto dentro del cuerpo de un globo ignorando la cola", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Foto con la casilla Voltear horizontalmente (design.flip).
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Foto", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Imagen de muestra" }).selectOption("studio-perrito-mirada-lateral");
  const flipCheckbox = inspector.getByLabel("Voltear horizontalmente");
  await expect(flipCheckbox).not.toBeChecked();
  await flipCheckbox.check();
  await expect(flipCheckbox).toBeChecked();

  // 2. Inserta un globo de pensamiento (cola abajo por defecto) con dimensiones conocidas.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Insertar forma" });
  await dialog.getByRole("button", { name: "Globo de pensamiento", exact: true }).click();
  await inspector.getByLabel("Nombre de la capa").fill("Globo zen");
  const xField = inspector.getByLabel("X", { exact: true });
  if (!(await xField.isVisible())) await inspector.getByText("Transformación", { exact: true }).click();
  await xField.fill("100");
  await xField.press("Enter");
  const yField = inspector.getByLabel("Y", { exact: true });
  await yField.fill("200");
  await yField.press("Enter");
  const wField = inspector.getByLabel("Ancho", { exact: true });
  await wField.fill("400");
  await wField.press("Enter");
  const hField = inspector.getByLabel("Alto", { exact: true });
  await hField.fill("220");
  await hField.press("Enter");

  // 3. Agrega un texto y lo ancla por dentro al centro del globo; su centro Y debe subir por encima del centro bruto (310).
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Texto", exact: true }).click();
  if (!(await inspector.getByLabel("Capa de referencia").isVisible())) {
    await inspector.getByText("Transformación", { exact: true }).click();
  }
  await inspector.getByLabel("Alto", { exact: true }).fill("60");
  await inspector.getByLabel("Alto", { exact: true }).press("Enter");
  await inspector.getByLabel("Capa de referencia").selectOption({ label: "Globo zen" });
  await inspector.getByLabel("Lugar del anclaje").selectOption("inside");
  await inspector.getByLabel("Lado del anclaje").selectOption("center");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  const anchoredY = Number(await inspector.getByLabel("Y", { exact: true }).inputValue());
  // Sin ignorar la cola, el texto de alto 60 quedaría en y = 200 + (220 - 60)/2 = 280. Con contentBox sube claramente.
  expect(anchoredY).toBeLessThan(268);

  // 4. Activa Ajustar al tamaño interior en Anclar y comprueba que Ancho y Alto se ajustan al contentBox del globo.
  const fitInside = inspector.getByLabel("Ajustar al tamaño interior");
  await fitInside.check();
  await inspector.getByLabel("Margen", { exact: true }).fill("4");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();
  const fittedW = Number(await inspector.getByLabel("Ancho", { exact: true }).inputValue());
  const fittedH = Number(await inspector.getByLabel("Alto", { exact: true }).inputValue());
  expect(fittedW).toBeGreaterThan(200);
  expect(fittedW).toBeLessThan(350);
  expect(fittedH).toBeGreaterThan(60);
  expect(fittedH).toBeLessThan(120);

  // 5. Inserta Líneas de velocidad (speedLines) desde la galería y ajusta sus controles de rayos y claro central.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Líneas de velocidad", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("speedLines");
  const raysSlider = inspector.getByRole("slider", { name: "Cantidad de rayos" });
  await raysSlider.fill("36");
  await expect(raysSlider).toHaveValue("36");
  const clearSlider = inspector.getByRole("slider", { name: "Claro central" });
  await clearSlider.fill("55");
  await expect(clearSlider).toHaveValue("55");
});

/** Recorre en pantalla la sombra dura cómic, la pastilla por palabra, el semitono patHalftone y las plantillas de meme. */
test("configura sombra dura cómic, resaltado por palabra, semitono patHalftone y abre una plantilla de meme", async ({ page }) => {
  await page.goto("/editor/");
  await showAllDocuments(page);
  await expect(page.locator("article").filter({ hasText: "Meme cara a cara" })).toBeVisible();
  await expect(page.locator("article").filter({ hasText: "Meme antes y después" })).toBeVisible();
  await expect(page.locator("article").filter({ hasText: "Meme expectativa vs realidad" })).toBeVisible();

  await openCurrentEditor(page);
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Texto con sombra dura (shadowStyle: "hard"), curvatura en arco, pastilla de resaltado y sombra propia por palabra.
  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Texto", exact: true }).click();
  await inspector.getByLabel("Contenido", { exact: true }).fill("SOLO HOY");
  const curveSlider = inspector.getByRole("slider", { name: "Curvatura del texto" });
  await curveSlider.fill("45");
  await expect(curveSlider).toHaveValue("45");
  await inspector.getByText("Contorno y sombra", { exact: true }).click();
  await inspector.getByRole("slider", { name: "Intensidad de la sombra" }).fill("80");
  await inspector.getByLabel("Estilo de sombra").selectOption("hard");
  await expect(inspector.getByLabel("Estilo de sombra")).toHaveValue("hard");
  await inspector.getByText("Estilo por palabra", { exact: true }).click();
  await inspector.getByLabel("Palabra del texto").selectOption("1");
  await inspector.getByLabel("Resaltar palabra").check();
  await expect(inspector.getByLabel("Color del resaltado de palabra")).toBeVisible();
  await inspector.getByLabel("Sombra de la palabra").selectOption("none");
  await expect(inspector.getByLabel("Sombra de la palabra")).toHaveValue("none");
  await inspector.getByLabel("Sombra de la palabra").selectOption("custom");
  await expect(inspector.getByLabel("Color de sombra de la palabra")).toBeVisible();

  // 2. Forma con sombra corta dura (cómic).
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Insertar forma" });
  await dialog.getByRole("button", { name: "Globo de diálogo", exact: true }).click();
  await inspector.getByLabel("Estilo de sombra corta").selectOption("hard");
  await expect(inspector.getByLabel("Estilo de sombra corta")).toHaveValue("hard");

  // 3. Trama Semitono cómic (patHalftone) desde la categoría Tramas con control de Dirección.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Tramas", exact: true }).click();
  await dialog.getByRole("button", { name: "Semitono cómic", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("patHalftone");
  const directionSlider = inspector.getByRole("slider", { name: "Dirección" });
  await directionSlider.fill("180");
  await expect(directionSlider).toHaveValue("180");
});

/** Recorre en pantalla el borde cómic en formas rellenas (círculo) y el ajuste automático de un globo al texto interior. */
test("aplica borde cómic en círculo relleno y ajusta un globo de pensamiento al texto interior", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const dialog = page.getByRole("dialog", { name: "Insertar forma" });

  // 1. Inserta un Círculo y verifica que ya expone Grosor del borde y Color del borde en Apariencia.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Círculo", exact: true }).click();
  const borderSlider = inspector.getByRole("slider", { name: "Grosor del borde" });
  await expect(borderSlider).toBeVisible();
  await borderSlider.fill("6");
  await expect(borderSlider).toHaveValue("6");
  await expect(inspector.getByLabel("Color del borde", { exact: true })).toBeVisible();

  // 2. Inserta un Globo de pensamiento chico y le coloca una capa de texto encima.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Globo de pensamiento", exact: true }).click();
  await inspector.getByLabel("Nombre de la capa", { exact: true }).fill("Nube chica");
  await inspector.getByLabel("X", { exact: true }).fill("180");
  await inspector.getByLabel("X", { exact: true }).press("Enter");
  await inspector.getByLabel("Y", { exact: true }).fill("220");
  await inspector.getByLabel("Y", { exact: true }).press("Enter");
  await inspector.getByLabel("Ancho", { exact: true }).fill("200");
  await inspector.getByLabel("Ancho", { exact: true }).press("Enter");
  await inspector.getByLabel("Alto", { exact: true }).fill("120");
  await inspector.getByLabel("Alto", { exact: true }).press("Enter");

  await layers.getByRole("button", { name: "Añadir capa" }).click();
  await layers.getByRole("button", { name: "Texto", exact: true }).click();
  await inspector.getByLabel("Contenido", { exact: true }).fill("¡DESAPARECIÓ TODO EL MENÚ!");
  await inspector.getByLabel("Tamaño", { exact: true }).fill("42");
  await inspector.getByLabel("Tamaño", { exact: true }).press("Enter");
  if (!(await inspector.getByLabel("Capa de referencia").isVisible())) {
    await inspector.getByText("Transformación", { exact: true }).click();
  }
  await inspector.getByLabel("Capa de referencia").selectOption({ label: "Nube chica" });
  await inspector.getByLabel("Lugar del anclaje").selectOption("inside");
  await inspector.getByLabel("Lado del anclaje").selectOption("center");
  await inspector.getByLabel("Ajustar al tamaño interior").check();
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  // 3. Vuelve a seleccionar el globo y pulsa «Ajustar globo al texto»: el globo y el texto encogido crecen juntos en un solo paso.
  await layers.getByRole("button", { name: "Nube chica", exact: true }).click();
  const fitButton = inspector.getByRole("button", { name: "Ajustar globo al texto", exact: true });
  await expect(fitButton).toBeVisible();
  await fitButton.click();
  const newWidth = Number(await inspector.getByLabel("Ancho", { exact: true }).inputValue());
  const newHeight = Number(await inspector.getByLabel("Alto", { exact: true }).inputValue());
  expect(newWidth).toBeGreaterThan(200);
  expect(newHeight).toBeGreaterThan(120);
  // El texto interior también se expandió automáticamente: ya no muestra el aviso de encogimiento en el globo.
  await expect(inspector.getByText(/El texto interior se encogió/)).toBeHidden();
  // Un solo Deshacer revierte globo y texto a la vez.
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  expect(Number(await inspector.getByLabel("Ancho", { exact: true }).inputValue())).toBe(200);
  expect(Number(await inspector.getByLabel("Alto", { exact: true }).inputValue())).toBe(120);

  // 4. Recorte en marco (clipTo) desde el inspector y limpieza al cambiar el marco a una pincelada.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Rectángulo", exact: true }).click();
  await inspector.getByLabel("Nombre de la capa", { exact: true }).fill("Viñeta cómic");
  await inspector.getByRole("slider", { name: "Grosor del borde" }).fill("6");

  await layers.getByRole("button", { name: "Círculo", exact: true }).click();
  const clipSelect = inspector.getByLabel("Recortar en marco", { exact: true });
  await expect(clipSelect).toBeVisible();
  await clipSelect.selectOption({ label: "Viñeta cómic" });
  await expect(inspector.getByText(/Solo se muestra la parte que cae dentro de las letras o el borde interior/)).toBeVisible();

  // Al cambiar el estilo de "Viñeta cómic" a una pincelada sin marco, el recorte de Círculo se libera automáticamente.
  await layers.getByRole("button", { name: "Viñeta cómic", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("underline");
  await layers.getByRole("button", { name: "Círculo", exact: true }).click();
  await expect(inspector.getByLabel("Recortar en marco", { exact: true })).toHaveValue("");

  // 5. Espejo horizontal/vertical (flip y flipY) en forma vectorial y anclaje interior en sello usando contentBox.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Flecha curva", exact: true }).click();
  const flipH = inspector.getByLabel("Voltear horizontalmente");
  const flipV = inspector.getByLabel("Voltear verticalmente");
  await expect(flipH).toBeVisible();
  await expect(flipV).toBeVisible();
  await flipH.check();
  await flipV.check();
  await expect(flipH).toBeChecked();
  await expect(flipV).toBeChecked();

  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Sello de oferta", exact: true }).click();
  await inspector.getByLabel("Nombre de la capa", { exact: true }).fill("Sello promo");
  for (const [label, value] of [["X", "100"], ["Y", "100"], ["Ancho", "200"], ["Alto", "200"]] as const) {
    const field = inspector.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }
  await inspector.getByRole("slider", { name: "Grosor del borde" }).fill("10");

  await tools.getByRole("button", { name: "Texto", exact: true }).click();
  if (!(await inspector.getByLabel("Capa de referencia").isVisible())) {
    await inspector.getByText("Transformación", { exact: true }).click();
  }
  await inspector.getByLabel("Capa de referencia").selectOption({ label: "Sello promo" });
  await inspector.getByLabel("Lugar del anclaje").selectOption("inside");
  await inspector.getByLabel("Lado del anclaje").selectOption("center");
  await expect(inspector.getByText(/Usa la zona útil interior de esta forma/)).toBeVisible();
  await inspector.getByLabel("Ajustar al tamaño interior").check();
  await inspector.getByLabel("Margen", { exact: true }).fill("0");
  await inspector.getByLabel("Margen", { exact: true }).press("Enter");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();
  // Sello 200×200 con borde 10 px -> área interior 180×180; contentBox de seal es 60 % × 54 % = 108 × 97.2 px.
  expect(Number(await inspector.getByLabel("Ancho", { exact: true }).inputValue())).toBeCloseTo(108, 1);
  expect(Number(await inspector.getByLabel("Alto", { exact: true }).inputValue())).toBeCloseTo(97.2, 1);

  // 6. Conector inteligente: al enlazar dos cajas desde el inspector usa borde automático y cambia de borde al moverlas.
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Rectángulo", exact: true }).click();
  await inspector.getByLabel("Nombre de la capa", { exact: true }).fill("Caja A");
  for (const [label, value] of [["X", "100"], ["Y", "100"], ["Ancho", "160"], ["Alto", "100"]] as const) {
    const field = inspector.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Rectángulo", exact: true }).click();
  await inspector.getByLabel("Nombre de la capa", { exact: true }).fill("Caja B");
  for (const [label, value] of [["X", "380"], ["Y", "100"], ["Ancho", "160"], ["Alto", "100"]] as const) {
    const field = inspector.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Conector", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Inicio del conector", exact: true }).selectOption({ label: "Caja A" });
  await inspector.getByRole("combobox", { name: "Final del conector", exact: true }).selectOption({ label: "Caja B" });
  await expect(inspector.getByRole("combobox", { name: "Anclaje de inicio", exact: true })).toHaveValue("auto");
  await expect(inspector.getByRole("combobox", { name: "Anclaje de final", exact: true })).toHaveValue("auto");
  // Con Caja B a la derecha, el borde automático de inicio sale por la derecha (x = 1, y = 0.5).
  expect(Number(await inspector.getByLabel("Inicio X (0–1)").inputValue())).toBe(1);
  expect(Number(await inspector.getByLabel("Inicio Y (0–1)").inputValue())).toBe(0.5);

  // Al mover Caja B debajo de Caja A, el conector pasa automáticamente al borde inferior (x = 0.5, y = 1).
  await layers.getByRole("button", { name: "Caja B", exact: true }).click();
  for (const [label, value] of [["X", "100"], ["Y", "320"]] as const) {
    const field = inspector.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }
  await layers.getByRole("button", { name: "Conector", exact: true }).click();
  expect(Number(await inspector.getByLabel("Inicio X (0–1)").inputValue())).toBe(0.5);
  expect(Number(await inspector.getByLabel("Inicio Y (0–1)").inputValue())).toBe(1);

  // Elegir un puerto fijo desde el selector ("Borde izquierdo") fija X=0, Y=0.5.
  await inspector.getByRole("combobox", { name: "Anclaje de inicio", exact: true }).selectOption("left");
  expect(Number(await inspector.getByLabel("Inicio X (0–1)").inputValue())).toBe(0);
  expect(Number(await inspector.getByLabel("Inicio Y (0–1)").inputValue())).toBe(0.5);

  // Arrastrar el tirador de inicio sobre el lienzo cerca del borde inferior de Caja A (180, 200) activa el imán al puerto inferior.
  const canvas = page.locator(".sheet-canvas canvas").first();
  const box = await canvas.boundingBox();
  if (!box) throw Error("El lienzo no está visible.");
  const toScreen = (x: number, y: number) => ({
    x: box.x + x * box.width / 1080,
    y: box.y + y * box.height / 1080,
  });
  // El tirador de inicio está en el borde izquierdo de Caja A: (100, 150). Lo arrastramos cerca de su borde inferior (183, 196).
  const from = toScreen(100, 150);
  const to = toScreen(183, 196);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await expect(inspector.getByRole("combobox", { name: "Anclaje de inicio", exact: true })).toHaveValue("bottom");
  expect(Number(await inspector.getByLabel("Inicio X (0–1)").inputValue())).toBe(0.5);
  expect(Number(await inspector.getByLabel("Inicio Y (0–1)").inputValue())).toBe(1);

  // 7. Estilo opcional en conector: patrón de línea (guiones / punteada) y borde exterior tipo cómic desde el Inspector.
  const lineStyle = inspector.getByRole("combobox", { name: "Estilo de línea", exact: true });
  await expect(lineStyle).toHaveValue("solid");
  await lineStyle.selectOption("dashed");
  await expect(lineStyle).toHaveValue("dashed");
  const connectorBorderSlider = inspector.getByRole("slider", { name: "Borde del conector" });
  await connectorBorderSlider.fill("4");
  const connectorBorderColor = inspector.getByLabel("Color del borde del conector", { exact: true });
  await expect(connectorBorderColor).toBeVisible();
  await connectorBorderColor.fill("#18181b");
  await expect(connectorBorderColor).toHaveValue("#18181b");
});

/** Comprueba que la galería de formas expone la categoría Infografía con íconos compatibles con borde cómic. */
test("inserta íconos vectoriales de naturaleza e infografía desde la galería con borde cómic", async ({ page }) => {
  await page.goto("/editor/");
  await openCurrentEditor(page);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const dialog = page.getByRole("dialog", { name: "Insertar forma" });

  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Infografía", exact: true }).click();
  await dialog.getByRole("button", { name: "Hoja", exact: true }).click();

  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("leafIcon");
  const borderSlider = inspector.getByRole("slider", { name: "Grosor del borde" });
  await borderSlider.fill("4");
  await expect(borderSlider).toHaveValue("4");
  await expect(inspector.getByLabel("Color del borde")).toBeVisible();

  // Inserta una barra de progreso paramétrica, activa degradado y borde con guiones desde el Inspector.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Infografía", exact: true }).click();
  await dialog.getByRole("button", { name: "Barra de progreso", exact: true }).click();

  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("progressBar");
  const progressSlider = inspector.getByRole("slider", { name: "Progreso" });
  await progressSlider.fill("80");
  await expect(progressSlider).toHaveValue("80");
  const segmentsSlider = inspector.getByRole("slider", { name: "Segmentos" });
  await segmentsSlider.fill("5");
  await expect(segmentsSlider).toHaveValue("5");
  await inspector.getByRole("combobox", { name: "Relleno de la forma" }).selectOption("gradient");
  await expect(inspector.getByLabel("Color final")).toBeVisible();
  await inspector.getByRole("slider", { name: "Grosor del borde" }).fill("3");
  const dashSelect = inspector.getByRole("combobox", { name: "Estilo del borde" });
  await dashSelect.selectOption("dashed");
  await expect(dashSelect).toHaveValue("dashed");

  // Comprueba un ícono editorial conceptual (Brújula) y su compatibilidad con borde desde la galería.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Editorial", exact: true }).click();
  await dialog.getByRole("button", { name: "Brújula", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("compassIcon");
  await expect(inspector.getByRole("slider", { name: "Grosor del borde" })).toBeVisible();

  // Comprueba también una forma orgánica (Mancha suave) y la textura Grano de papel en la galería.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Infografía", exact: true }).click();
  await dialog.getByRole("button", { name: "Mancha suave", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("blobSoft");

  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await dialog.getByRole("button", { name: "Tramas", exact: true }).click();
  await dialog.getByRole("button", { name: "Grano de papel", exact: true }).click();
  await expect(inspector.getByRole("combobox", { name: "Diseño" })).toHaveValue("patGrain");
});

/** Comprueba que Crear plantilla permita elegir color inicial de fondo y Duplicar como nueva lámina incremente la serie. */
test("crea una plantilla con color inicial de fondo y la duplica como nueva lámina", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();

  const dialog = page.getByRole("dialog", { name: "Crear plantilla" });
  await dialog.getByLabel("Nombre", { exact: true }).fill("Carrusel 01");
  await dialog.getByLabel("Ancho (px)").fill("1080");
  await dialog.getByLabel("Alto (px)").fill("1350");
  await dialog.getByLabel("Color de fondo", { exact: true }).fill("#f7f3eb");
  await dialog.getByRole("button", { name: "Crear plantilla" }).click();
  await saveCurrentTemplate(page);

  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Carrusel 01");
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await layers.getByRole("button", { name: "Fondo", exact: true }).click();
  await expect(inspector.getByLabel("Color", { exact: true })).toHaveValue("#f7f3eb");

  // Duplicar como nueva lámina abre un borrador independiente numerado "Carrusel 02" con el mismo fondo.
  await page.getByRole("button", { name: "Duplicar como nueva lámina" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Carrusel 02");
  await layers.getByRole("button", { name: "Fondo", exact: true }).click();
  await expect(inspector.getByLabel("Color", { exact: true })).toHaveValue("#f7f3eb");
});

/** Comprueba en pantalla: estilo por palabra y relleno en distintivos, relleno en tarjetas gráficas y aviso de salto extra en texto. */
test("el inspector edita estilo por palabra y relleno en distintivos, padding en tarjetas y explica saltos extra de renglón", async ({ page }) => {
  const doc = blank("Mejoras de motor", 1080, 1350, "#fbf4ea");
  doc.layers.push(
    layer("badge", "Tarjeta consejo", {
      style: "plain", x: 72, y: 80, width: 610, height: 160,
      color: "#ffffff", ink: "#2b2340", font: "Bricolage Grotesque", fontSize: 30,
      bold: false, align: "left", text: "Separa datos de deseos",
    }),
    layer("graphic", "Caja tarjeta", {
      style: "plain", x: 72, y: 280, width: 600, height: 200, color: "#ffffff",
    }),
    layer("text", "Titular salto", {
      x: 72, y: 520, width: 936, height: 290, font: "Bricolage Grotesque", fontSize: 120,
      bold: true, ink: "#2b2340", text: "La versión\nque inventamos",
      design: { leading: 1 },
    }),
  );
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "mejoras.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. El distintivo abre Estilo por palabra, Alineación vertical, Relleno interior y Esquinas redondeadas.
  await layers.getByRole("button", { name: "Tarjeta consejo", exact: true }).click();
  const topAlignButton = inspector.getByRole("button", { name: "Alinear arriba", exact: true });
  await expect(topAlignButton).toBeVisible();
  await topAlignButton.click();
  await expect(topAlignButton).toHaveAttribute("aria-pressed", "true");

  const badgePadding = inspector.getByRole("slider", { name: "Relleno interior" });
  await badgePadding.fill("24");
  await expect(badgePadding).toHaveValue("24");

  const badgeCorners = inspector.getByRole("slider", { name: "Esquinas redondeadas" });
  await badgeCorners.fill("12");
  await expect(badgeCorners).toHaveValue("12");

  await inspector.getByText("Estilo por palabra", { exact: true }).click();
  await expect(inspector.getByLabel("Palabra del texto")).toBeVisible();
  await inspector.getByLabel("Peso de la palabra").selectOption("bold");
  await expect(inspector.getByLabel("Peso de la palabra")).toHaveValue("bold");

  // 2. El rectángulo gráfico plain también expone Relleno interior (padding).
  await layers.getByRole("button", { name: "Caja tarjeta", exact: true }).click();
  const cardPadding = inspector.getByRole("slider", { name: "Relleno interior" });
  await cardPadding.fill("20");
  await expect(cardPadding).toHaveValue("20");

  // 3. El titular que salta de 2 a 3 renglones muestra el diagnóstico de salto y permite conservar 2 renglones.
  await layers.getByRole("button", { name: "Titular salto", exact: true }).click();
  await expect(inspector.getByText(/Al tamaño actual salta de 2 a 3 renglones\. Para conservar 2, usa \d+ px de ancho o baja el tamaño a \d+ px/)).toBeVisible();
});

/** Comprueba en pantalla el acuerdo visual tolerante a tintes cercanos y el aviso de palabra huérfana en el Inspector. */
test("el acuerdo visual acepta tintes cercanos y el inspector avisa si queda una palabra huérfana", async ({ page }) => {
  const doc = blank("Armonía y huérfana", 1080, 1080, "#fbf4ea");
  doc.palette = {
    colors: ["#fbf4ea", "#2b2340", "#6a4fc9", "#dcd0ff"],
    fonts: ["Atkinson Hyperlegible Next"],
  };
  doc.layers.push(
    layer("graphic", "Progreso", {
      style: "progressBar", x: 72, y: 60, width: 936, height: 12,
      color: "#6a4fc9", design: { progress: 50, segments: 6, trackColor: "#e6dccb" },
    }),
    layer("text", "Bloque con huérfana", {
      x: 72, y: 160, width: 390, height: 260,
      font: "Atkinson Hyperlegible Next", fontSize: 37, align: "center", ink: "#4a4360",
      text: "LO QUE IMAGINÉ\n\nPerfecto, mágico y sin un solo detalle fuera de lugar",
      design: { leading: 1.2 },
    }),
  );
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "armonia-huerfana.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. El acuerdo visual acepta los tintes cercanos (#e6dccb y #4a4360) sin marcar avisos.
  await inspector.getByText(/^Acuerdo visual/).click();
  await expect(inspector.getByText("Todas las capas visibles cumplen el acuerdo.")).toBeVisible();

  // 2. El bloque muestra el aviso de palabra huérfana «lugar» y desaparece al ajustar el ancho.
  await layers.getByRole("button", { name: "Bloque con huérfana", exact: true }).click();
  const orphanHint = inspector.getByText("La palabra «lugar» quedó sola en el último renglón. Prueba ajustar el ancho o el salto de línea.");
  await expect(orphanHint).toBeVisible();
  await inspector.getByText("Transformación", { exact: true }).click();
  const widthInput = inspector.getByLabel("Ancho", { exact: true });
  await widthInput.fill("470");
  await widthInput.press("Enter");
  await expect(orphanHint).toHaveCount(0);
});

/** Comprueba que la galería y el inspector permiten insertar, personalizar y guardar una línea divisoria ruleLine. */
test("inserta y personaliza una línea divisoria ruleLine desde la galería y el inspector", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Biblioteca", exact: true }).first().click();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const creation = page.getByRole("dialog", { name: "Crear plantilla" });
  await creation.getByLabel("Nombre").fill("Prueba de regla editorial");
  await creation.getByLabel("Ancho (px)").fill("800");
  await creation.getByLabel("Alto (px)").fill("600");
  await creation.getByRole("button", { name: "Crear plantilla" }).click();

  // 1. Inserta "Línea divisoria" desde la galería de formas y verifica sus controles en el inspector.
  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Insertar forma" });
  await dialog.getByRole("button", { name: "Línea divisoria", exact: true }).click();

  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await expect(inspector.getByRole("combobox", { name: "Diseño", exact: true })).toHaveValue("ruleLine");
  const strokeSlider = inspector.getByRole("slider", { name: "Grosor de la línea" });
  await expect(strokeSlider).toBeVisible();
  await expect(strokeSlider).toHaveAttribute("aria-valuetext", /^100 % \(\d+(?:\.\d+)? px\)$/);
  await strokeSlider.fill("180");
  await expect(strokeSlider).toHaveAttribute("aria-valuetext", /^180 % \(\d+(?:\.\d+)? px\)$/);
  const dashSelect = inspector.getByRole("combobox", { name: "Estilo de línea", exact: true });
  await dashSelect.selectOption("dashed");
  await expect(dashSelect).toHaveValue("dashed");

  // 2. El archivo .qroma exportado conserva style: "ruleLine", design.stroke y design.lineDash.
  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const ruleLayer = exported.layers.find((item) => item.style === "ruleLine");
  expect(ruleLayer?.design?.stroke).toBe(180);
  expect(ruleLayer?.design?.lineDash).toBe("dashed");

  // 3. Al cambiar a "Separador con nodos" (divider), los controles de ruleLine se ocultan y el documento sigue válido.
  await inspector.getByRole("combobox", { name: "Diseño", exact: true }).selectOption("divider");
  await expect(strokeSlider).toHaveCount(0);
  await expect(dashSelect).toHaveCount(0);
});

/** Comprueba que el buscador del Inspector filtra garabatos por emoción y dirección visual con el mismo motor del MCP. */
test("busca garabatos por emoción y dirección visual desde el selector de imágenes del inspector", async ({ page }) => {
  const doc = blank("Prueba buscador garabatos", 800, 800);
  doc.layers.push(
    layer("photo", "Personaje", {
      x: 120, y: 200, width: 260, height: 260, fit: "contain", assetId: null,
    }),
    layer("photo", "Segunda foto", {
      x: 420, y: 200, width: 260, height: 260, fit: "contain", assetId: null,
    }),
  );
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "buscador-garabatos.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await layers.getByRole("button", { name: "Personaje", exact: true }).click();

  const search = inspector.getByLabel("Buscar imagen de muestra", { exact: true });
  const sampleSelect = inspector.getByRole("combobox", { name: "Imagen de muestra", exact: true });
  await search.fill("decepción izquierda");
  await sampleSelect.selectOption("studio-garabato-lluvia");
  await expect(sampleSelect).toHaveValue("studio-garabato-lluvia");

  await search.fill("asombro frente");
  await sampleSelect.selectOption("studio-garabato-monito-estrellas");
  await expect(sampleSelect).toHaveValue("studio-garabato-monito-estrellas");

  // Al cambiar a otra capa de foto, el buscador se limpia para no ocultar las opciones de la nueva capa.
  await layers.getByRole("button", { name: "Segunda foto", exact: true }).click();
  await expect(search).toHaveValue("");
});

/** Comprueba búsqueda de memes, cláusulas OR separadas por coma y separación `gap` de conector desde el Inspector. */
test("busca memes y varias emociones con coma y ajusta la separación del conector en el inspector", async ({ page }) => {
  const doc = blank("Prueba memes y separación conector", 800, 600);
  const boxA = layer("graphic", "Caja A", { x: 80, y: 220, width: 140, height: 90, style: "plain", color: "#5846d6" });
  const boxB = layer("graphic", "Caja B", { x: 520, y: 220, width: 140, height: 90, style: "plain", color: "#0f766e" });
  const arrow = layer("graphic", "Flecha guía", {
    x: 220, y: 265, width: 300, height: 4, style: "connector", color: "#1a1926",
    connector: {
      start: { x: 0.5, y: 0.5, layerId: boxA.id, auto: true },
      end: { x: 0.5, y: 0.5, layerId: boxB.id, auto: true },
      thickness: 4,
      startCap: "none",
      endCap: "arrow",
    },
  });
  doc.layers.push(
    layer("photo", "Reacción", { x: 260, y: 40, width: 180, height: 150, fit: "contain", assetId: null }),
    boxA,
    boxB,
    arrow,
  );

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "memes-y-gap.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Busca memes por emoción + dirección y combina dos consultas con coma (OR).
  await layers.getByRole("button", { name: "Reacción", exact: true }).click();
  const search = inspector.getByLabel("Buscar imagen de muestra", { exact: true });
  const sampleSelect = inspector.getByRole("combobox", { name: "Imagen de muestra", exact: true });
  await search.fill("sospecha derecha");
  await sampleSelect.selectOption("studio-perrito-mirada-lateral");
  await expect(sampleSelect).toHaveValue("studio-perrito-mirada-lateral");

  await search.fill("decepcion izquierda, sospecha derecha");
  await sampleSelect.selectOption("studio-garabato-lluvia");
  await expect(sampleSelect).toHaveValue("studio-garabato-lluvia");
  await sampleSelect.selectOption("studio-perrito-mirada-lateral");
  await expect(sampleSelect).toHaveValue("studio-perrito-mirada-lateral");

  // 2. Ajusta la separación de inicio y final del conector y verifica que viaje en el archivo .qroma.
  await layers.getByRole("button", { name: "Flecha guía", exact: true }).click();
  const startGap = inspector.getByRole("slider", { name: "Separación de inicio" });
  const endGap = inspector.getByRole("slider", { name: "Separación de final" });
  await expect(startGap).toBeVisible();
  await expect(endGap).toBeVisible();
  await startGap.fill("18");
  await endGap.fill("24");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const exportedArrow = exported.layers.find((item) => item.name === "Flecha guía");
  expect(exportedArrow?.connector?.start?.gap).toBe(18);
  expect(exportedArrow?.connector?.end?.gap).toBe(24);

  // 3. Al soltar el inicio del conector (Libre en el lienzo), el deslizador de separación de inicio desaparece.
  await inspector.getByRole("combobox", { name: "Inicio del conector", exact: true }).selectOption("");
  await expect(startGap).toHaveCount(0);
  await expect(endGap).toBeVisible();

  // 4. Cambia el trazado del conector a Curva suave (route: curve), ajusta posición y arqueo y confirma el .qroma.
  const route = inspector.getByRole("combobox", { name: "Trazado del conector" });
  await route.scrollIntoViewIfNeeded();
  await route.selectOption("curve");
  const curvePos = inspector.getByRole("slider", { name: "Posición de la curva" });
  const curveArch = inspector.getByRole("slider", { name: "Arqueo de la curva" });
  await expect(curvePos).toBeVisible();
  await expect(curveArch).toBeVisible();
  await curvePos.fill("70");
  await curveArch.fill("-60");
  await expect(curvePos).toHaveValue("70");
  await expect(curveArch).toHaveValue("-60");

  const curvedPack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const curvedDoc: TemplateDocument = JSON.parse(strFromU8(unzipSync(curvedPack)["template.json"]));
  const curvedArrow = curvedDoc.layers.find((item) => item.name === "Flecha guía");
  expect(curvedArrow?.connector?.route).toBe("curve");
  expect(curvedArrow?.connector?.bend).toBe(0.7);
  expect(curvedArrow?.connector?.curve).toBe(-0.6);
});

/** Comprueba el control «Ajustar tarjeta al contenido» en el Inspector para tarjetas rectangulares plain. */
test("ajusta una tarjeta plain al contenido desde el inspector con márgenes simétricos", async ({ page }) => {
  const doc = blank("Prueba ajustar tarjeta", 900, 700);
  const card = layer("graphic", "Tarjeta resumen", {
    x: 80, y: 120, width: 740, height: 320, style: "plain", color: "#e8a838",
    design: { badgeBorderWidth: 4, badgeBorderColor: "#1d1b18", frameCut: 10 },
  });
  const title = layer("text", "Encabezado", {
    x: 112, y: 148, width: 676, height: 34, font: "Bricolage Grotesque", fontSize: 22, bold: true, ink: "#1d1b18",
    text: "EL CORTOCIRCUITO SOCIAL",
  });
  const paragraph = layer("text", "Párrafo", {
    x: 112, y: 190, width: 676, height: 140, font: "Bricolage Grotesque", fontSize: 26, bold: false, ink: "#1d1b18",
    text: "Dos líneas cortas dentro de una tarjeta demasiado alta.",
  });
  doc.layers.push(card, title, paragraph);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "tarjeta-alta.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await layers.getByRole("button", { name: "Tarjeta resumen", exact: true }).click();

  const fitButton = inspector.getByRole("button", { name: "Ajustar tarjeta al contenido", exact: true });
  await fitButton.scrollIntoViewIfNeeded();
  await expect(fitButton).toBeVisible();
  await expect(inspector.getByText(/Márgenes actuales: arriba \d+ px · abajo \d+ px/)).toBeVisible();

  await fitButton.click();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const adjusted = exported.layers.find((item) => item.name === "Tarjeta resumen");
  expect(adjusted).toBeDefined();
  // La tarjeta bajó sustancialmente desde 320 px conservando su ancho de columna de 740 px.
  expect(adjusted!.width).toBe(740);
  expect(adjusted!.height).toBeLessThan(210);
  expect(adjusted!.height).toBeGreaterThan(120);
});

/** Comprueba que el Inspector permite elegir el pivote de giro (centro o esquina) y recalcula X e Y con el mismo motor. */
test("gira una capa alrededor de su centro desde el selector de pivote del inspector", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Biblioteca", exact: true }).first().click();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const creation = page.getByRole("dialog", { name: "Crear plantilla" });
  await creation.getByLabel("Nombre").fill("Prueba pivote de giro");
  await creation.getByLabel("Ancho (px)").fill("800");
  await creation.getByLabel("Alto (px)").fill("600");
  await creation.getByRole("button", { name: "Crear plantilla" }).click();

  await page.getByRole("complementary", { name: "Herramientas" }).getByRole("button", { name: "Forma", exact: true }).click();
  await page.getByRole("dialog", { name: "Insertar forma" }).getByRole("button", { name: "Rectángulo", exact: true }).click();

  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  const xField = inspector.getByLabel("X", { exact: true });
  const yField = inspector.getByLabel("Y", { exact: true });
  const wField = inspector.getByLabel("Ancho", { exact: true });
  const hField = inspector.getByLabel("Alto", { exact: true });
  const rotField = inspector.getByLabel("Giro", { exact: true });
  const pivotSelect = inspector.getByLabel("Pivote de giro", { exact: true });

  for (const [field, value] of [[xField, "200"], [yField, "100"], [wField, "120"], [hField, "60"]] as const) {
    await field.fill(value);
    await field.press("Enter");
  }

  // Por defecto gira desde top-left; al seleccionar Centro y girar 90°, conserva el centro visual (260, 130) -> X=290, Y=70.
  await expect(pivotSelect).toHaveValue("top-left");
  await pivotSelect.selectOption("center");
  await rotField.fill("90");
  await rotField.press("Enter");

  await expect(xField).toHaveValue("290");
  await expect(yField).toHaveValue("70");
  await expect(rotField).toHaveValue("90");

  // Al volver el pivote a esquina superior izquierda y poner Giro en 0°, el origen (290, 70) no se mueve.
  await pivotSelect.selectOption("top-left");
  await rotField.fill("0");
  await rotField.press("Enter");

  await expect(xField).toHaveValue("290");
  await expect(yField).toHaveValue("70");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const rect = exported.layers.find((item) => item.kind === "graphic" && item.style === "plain");
  expect(rect).toMatchObject({ x: 290, y: 70, width: 120, height: 60, rotation: 0 });
});

/** Comprueba estilizar por renglón y rango en WordStyleFields y unir una unidad separada (`DETACHED_UNIT`) desde el Inspector. */
test("estiliza un renglón y un rango desde el inspector y une una unidad separada entre renglones", async ({ page }) => {
  const doc = blank("Renglón y unidad separada", 900, 700, "#f7f2e8");
  doc.layers.push(
    layer("text", "Tarjeta con renglones", {
      x: 80, y: 80, width: 520, height: 220,
      font: "Atkinson Hyperlegible Next", fontSize: 28, ink: "#14192b",
      text: "Paso uno destacado\nTexto normal con más del 80 % de historia",
      design: { leading: 1.3 },
    }),
    layer("text", "Dato separado", {
      x: 80, y: 340, width: 344, height: 180,
      font: "Atkinson Hyperlegible Next", fontSize: 28, ink: "#14192b",
      text: "Esto consumió más del 80 % de toda la historia terrestre.",
      design: { leading: 1.3 },
    }),
  );

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "renglon-y-unidad.qroma", mimeType: "application/zip", buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)), "assets.json": strToU8("{}"),
    })),
  });

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Aplica negrita y resaltado al renglón completo 1 ("Paso uno destacado") en un solo paso.
  await layers.getByRole("button", { name: "Tarjeta con renglones", exact: true }).click();
  await inspector.getByText("Estilo por palabra", { exact: true }).click();
  await inspector.getByRole("combobox", { name: "Aplicar a", exact: true }).selectOption("line");
  await expect(inspector.getByRole("combobox", { name: "Renglón del texto", exact: true })).toBeVisible();
  await inspector.getByRole("combobox", { name: "Peso de la palabra", exact: true }).selectOption("bold");
  await inspector.getByRole("checkbox", { name: "Resaltar palabra", exact: true }).check();

  // Cambia a rango de palabras y pinta "Texto normal" (palabras 3 y 4) con color propio.
  await inspector.getByRole("combobox", { name: "Aplicar a", exact: true }).selectOption("range");
  await inspector.getByRole("combobox", { name: "Desde la palabra", exact: true }).selectOption("3");
  await inspector.getByRole("combobox", { name: "Hasta la palabra", exact: true }).selectOption("4");
  await inspector.getByLabel("Color de la palabra").fill("#2c8c8e");

  // 2. Detecta "80 %" separado entre renglones y lo une con espacio inseparable (\u00a0) en un clic.
  await layers.getByRole("button", { name: "Dato separado", exact: true }).click();
  const detachedButton = inspector.getByRole("button", { name: "Unir «80 %»", exact: true });
  await expect(detachedButton).toBeVisible();
  await detachedButton.click();
  await expect(detachedButton).toHaveCount(0);

  // 3. Verifica que ambos cambios quedaron persistidos limpiamente en el archivo .qroma exportado.
  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const styledLayer = exported.layers.find((item) => item.name === "Tarjeta con renglones");
  const styledWords = styledLayer?.wordStyles?.words ?? [];
  expect(styledWords.filter((w) => w.index <= 2).every((w) => w.bold === true && Boolean(w.highlight))).toBe(true);
  expect(styledWords.filter((w) => w.index === 3 || w.index === 4).every((w) => w.ink === "#2c8c8e")).toBe(true);

  const joinedLayer = exported.layers.find((item) => item.name === "Dato separado");
  expect(joinedLayer?.text).toContain("80\u00a0%");
});

/** Comprueba insertar íconos astronómicos (Planeta con anillo, Cometa) y anclar con Desfase X/Y desde el Inspector. */
test("inserta planeta con anillo y cometa desde la galería y ancla con desfase fino X/Y en el inspector", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Biblioteca", exact: true }).first().click();
  await page.getByRole("button", { name: "Crear plantilla", exact: true }).click();
  const creation = page.getByRole("dialog", { name: "Crear plantilla" });
  await creation.getByLabel("Nombre").fill("Astronomía y desfase");
  await creation.getByLabel("Ancho (px)").fill("800");
  await creation.getByLabel("Alto (px)").fill("600");
  await creation.getByRole("button", { name: "Crear plantilla" }).click();

  // 1. Inserta Planeta con anillo y Cometa desde la galería de formas (sección Infografía).
  const tools = page.getByRole("complementary", { name: "Herramientas" });
  const shapeDialog = page.getByRole("dialog", { name: "Insertar forma" });
  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Infografía", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Planeta con anillo", exact: true }).click();

  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  for (const [label, value] of [["X", "200"], ["Y", "200"], ["Ancho", "200"], ["Alto", "150"]] as const) {
    const field = inspector.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }

  await tools.getByRole("button", { name: "Forma", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Infografía", exact: true }).click();
  await shapeDialog.getByRole("button", { name: "Cometa", exact: true }).click();
  for (const [label, value] of [["Ancho", "100"], ["Alto", "80"]] as const) {
    const field = inspector.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.press("Enter");
  }

  // 2. Ancla el Cometa al centro interior del Planeta con anillo con Desfase X = -18 y Desfase Y = 14.
  await inspector.getByRole("combobox", { name: "Capa de referencia", exact: true }).selectOption({ label: "Planeta con anillo" });
  await inspector.getByRole("combobox", { name: "Lugar del anclaje", exact: true }).selectOption("inside");
  await inspector.getByRole("combobox", { name: "Lado del anclaje", exact: true }).selectOption("center");
  const offsetX = inspector.getByLabel("Desfase X", { exact: true });
  const offsetY = inspector.getByLabel("Desfase Y", { exact: true });
  await offsetX.fill("-18");
  await offsetX.press("Enter");
  await offsetY.fill("14");
  await offsetY.press("Enter");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  // Planeta en (200, 200, 200x150) -> centro (300, 275). Cometa 100x80 centrado en (250, 235) + (-18, 14) = (232, 249).
  await expect(inspector.getByLabel("X", { exact: true })).toHaveValue("232");
  await expect(inspector.getByLabel("Y", { exact: true })).toHaveValue("249");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const planet = exported.layers.find((item) => item.style === "planetIcon");
  const comet = exported.layers.find((item) => item.style === "cometIcon");
  expect(planet).toBeDefined();
  expect(comet).toMatchObject({ x: 232, y: 249, width: 100, height: 80 });
});

/** Recorre en pantalla los tres controles nuevos del inspector: separar globo, igualar tarjetas gemelas y despejar conector. */
test("el inspector separa globos sobre siluetas, iguala tarjetas gemelas y busca rutas limpias en conectores", async ({ page }) => {
  const doc = blank("Mejoras de motor en UI", 1080, 1350, "#f4ede0");
  // 1. Escena globo + garabato: la cola inferior del globo invade el borde superior del garabato.
  const bubble = layer("graphic", "Globo Prueba", {
    style: "speechBubble", x: 100, y: 100, width: 260, height: 92, color: "#1f5c63",
    design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
  });
  const bubbleText = layer("text", "Texto Globo Prueba", {
    x: 120, y: 112, width: 220, height: 52, text: "Esto me da paz.", fontSize: 20, bold: true, ink: "#ffffff", align: "center",
  });
  const doodle = layer("photo", "Garabato Prueba", {
    x: 110, y: 162, width: 240, height: 200, assetId: "studio-garabato-monito-meditando", fit: "contain", photoZoom: 1.2,
  });

  // 2. Escena tarjetas gemelas con distinto contenido.
  const cardA = layer("graphic", "Tarjeta Izq", {
    style: "plain", x: 80, y: 460, width: 420, height: 340, color: "#ffffff",
    design: { frameCut: 14, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
  });
  const textA = layer("text", "Texto Izq", {
    x: 110, y: 490, width: 360, height: 220, fontSize: 28, ink: "#1c1b18",
    text: "Primera línea larga\nSegunda línea larga\nTercera línea larga\nCuarta línea larga",
  });
  const cardB = layer("graphic", "Tarjeta Der", {
    style: "plain", x: 560, y: 460, width: 420, height: 340, color: "#ffffff",
    design: { frameCut: 14, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
  });
  const textB = layer("text", "Texto Der", {
    x: 590, y: 490, width: 360, height: 80, fontSize: 28, ink: "#1c1b18",
    text: "Texto breve.",
  });

  // 3. Escena conector curvo cruzando un obstáculo entre dos cajas.
  const box1 = layer("graphic", "Caja Inicio", { style: "plain", x: 80, y: 920, width: 220, height: 120, color: "#ffffff" });
  const obstacle = layer("graphic", "Caja Medio", { style: "plain", x: 420, y: 930, width: 200, height: 110, color: "#e8b439" });
  const box2 = layer("graphic", "Caja Fin", { style: "plain", x: 760, y: 920, width: 220, height: 120, color: "#ffffff" });
  const conn = layer("graphic", "Flecha Cruzada", {
    style: "connector", x: 300, y: 980, width: 460, height: 20, color: "#c44536",
    connector: {
      start: { x: 0.5, y: 1, layerId: box1.id },
      end: { x: 0.5, y: 1, layerId: box2.id },
      thickness: 6, startCap: "dot", endCap: "arrow", route: "curve", bend: 0.5, curve: 0.45,
    },
  });

  const doodleBytes = new Uint8Array(
    await readFile("public/assets/coleccion/garabato-monito-meditando.webp"),
  );
  doc.layers.push(bubble, bubbleText, doodle, cardA, textA, cardB, textB, box1, obstacle, box2, conn);
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "mejoras-ui.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-garabato-monito-meditando": "image/webp" })),
      "assets/studio-garabato-monito-meditando": doodleBytes,
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // Paso 1: seleccionar el globo, ver el aviso de roce y pulsar «Separar globo».
  await page.getByRole("button", { name: "Globo Prueba", exact: true }).click();
  const separateBtn = inspector.getByRole("button", { name: "Separar globo", exact: true });
  await expect(separateBtn).toBeVisible();
  await separateBtn.click();
  await expect(separateBtn).toHaveCount(0);

  // Paso 2: seleccionar ambas tarjetas gemelas con Mayús+clic e igualar su altura al contenido.
  await page.getByRole("button", { name: "Tarjeta Izq", exact: true }).click();
  await page.getByRole("button", { name: "Tarjeta Der", exact: true }).click({ modifiers: ["Shift"] });
  const matchBtn = inspector.getByRole("button", { name: "Igualar alto al contenido", exact: true });
  await expect(matchBtn).toBeVisible();
  await expect(matchBtn).toBeEnabled();
  await matchBtn.click();

  // Paso 3: seleccionar el conector que cruza «Caja Medio» y pulsar «Buscar ruta con más aire».
  await page.getByRole("button", { name: "Flecha Cruzada", exact: true }).click();
  const clearBtn = inspector.getByRole("button", { name: "Buscar ruta con más aire", exact: true });
  await expect(clearBtn).toBeVisible();
  await expect(inspector).toContainText(/Caja Medio/);
  await clearBtn.click();
  await expect(inspector).not.toContainText(/El conector cruza «Caja Medio»/);

  // Exporta el .qroma final y comprueba que los tres cambios se guardaron en el documento v1.
  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedBubble = exported.layers.find((entry) => entry.name === "Globo Prueba")!;
  const savedBubbleText = exported.layers.find((entry) => entry.name === "Texto Globo Prueba")!;
  expect(savedBubble.y).toBeLessThan(100);
  // El texto interior se movió exactamente el mismo delta vertical que su globo.
  expect(savedBubbleText.y - 112).toBeCloseTo(savedBubble.y - 100, 1);

  const savedCardA = exported.layers.find((entry) => entry.name === "Tarjeta Izq")!;
  const savedCardB = exported.layers.find((entry) => entry.name === "Tarjeta Der")!;
  expect(savedCardA.height).toBe(savedCardB.height);
  expect(savedCardA.height).toBeLessThan(340);

  const savedConn = exported.layers.find((entry) => entry.name === "Flecha Cruzada")!;
  expect(savedConn.connector?.start?.y).not.toBe(1);
});

test("inspector permite activar texto decorativo, anclar a subzonas de boleto y fijar llamada interior en conectores", async ({ page }) => {
  const doc = blank("Mejoras composicion", 1080, 1350, "#0b1628");
  const watermark = layer("text", "Marca Agua", {
    x: 20, y: 260, width: 1040, height: 220, text: "AURA X", fontSize: 180, font: "Barlow Condensed",
    bold: true, align: "center", ink: "#1e3a8a", opacity: 0.45,
  });
  const ticket = layer("graphic", "Boleto Evento", {
    style: "ticket", x: 90, y: 920, width: 900, height: 240, color: "#faf1e2",
    design: { badgeBorderWidth: 4, badgeBorderColor: "#e6a832" },
  });
  const folio = layer("text", "Folio Boleto", {
    x: 100, y: 100, width: 220, height: 100, text: "PASE\n#042", fontSize: 32, font: "Fraunces",
    bold: true, align: "center", ink: "#1e4d3b",
  });
  const plate = layer("graphic", "Placa Demo", {
    style: "plain", x: 240, y: 460, width: 600, height: 300, color: "#132440",
  });
  const node = layer("graphic", "Nodo Demo", {
    style: "plain", x: 580, y: 280, width: 320, height: 100, color: "#1e3a8a",
  });
  const callout = layer("graphic", "Llamada Demo", {
    style: "connector", x: 400, y: 380, width: 220, height: 180, color: "#38d9a9",
    connector: {
      start: { x: 0.5, y: 1, layerId: node.id, gap: 4 },
      end: { x: 0.5, y: 0, layerId: plate.id },
      thickness: 3, route: "chamfer", bend: 0.4, startCap: "dot", endCap: "arrow",
    },
  });
  doc.layers.push(watermark, ticket, folio, plate, node, callout);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "mejoras-motor.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Marcar «Marca Agua» como texto decorativo de fondo desde la sección de tipografía.
  await page.getByRole("button", { name: "Marca Agua", exact: true }).click();
  const decorativeCheck = inspector.getByRole("checkbox", { name: "Texto decorativo de fondo" });
  await expect(decorativeCheck).toBeVisible();
  await expect(decorativeCheck).not.toBeChecked();
  await decorativeCheck.check();
  await expect(decorativeCheck).toBeChecked();

  // 2. Anclar «Folio Boleto» dentro del talón (`stub`) de «Boleto Evento» con ajuste interior.
  await page.getByRole("button", { name: "Folio Boleto", exact: true }).click();
  await inspector.getByText("Transformación", { exact: true }).click();
  await inspector.getByRole("combobox", { name: "Capa de referencia" }).selectOption(ticket.id);
  await inspector.getByRole("combobox", { name: "Lugar del anclaje" }).selectOption("inside");
  const zoneSelect = inspector.getByRole("combobox", { name: "Zona interior de referencia" });
  await expect(zoneSelect).toBeVisible();
  await zoneSelect.selectOption("stub");
  await inspector.getByRole("combobox", { name: "Lado del anclaje" }).selectOption("center");
  await inspector.getByRole("checkbox", { name: "Ajustar al tamaño interior" }).check();
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  // 3. Cambiar el extremo final de «Llamada Demo» a «Punto interior (llamada)» en el Inspector.
  await page.getByRole("button", { name: "Llamada Demo", exact: true }).click();
  const endGroup = inspector.getByRole("group", { name: "Final del conector" });
  await endGroup.getByRole("combobox", { name: "Anclaje de final" }).selectOption("inside");
  await expect(endGroup).toContainText(/Llamada interior/);

  // Exporta el .qroma y valida que los tres cambios persisten en el documento v1.
  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedWatermark = exported.layers.find((entry) => entry.name === "Marca Agua")!;
  expect(savedWatermark.design?.decorative).toBe(true);

  const savedFolio = exported.layers.find((entry) => entry.name === "Folio Boleto")!;
  // El talón del boleto (x=90, w=900) vive a la derecha de x ≈ 770 y antes de la muesca derecha (x ≈ 905).
  expect(savedFolio.x).toBeGreaterThan(765);
  expect(savedFolio.x + savedFolio.width).toBeLessThan(915);

  const savedCallout = exported.layers.find((entry) => entry.name === "Llamada Demo")!;
  expect(savedCallout.connector?.end?.auto).toBeFalsy();
  expect(savedCallout.connector?.end?.x).toBeGreaterThan(0.01);
  expect(savedCallout.connector?.end?.x).toBeLessThan(0.99);
  expect(savedCallout.connector?.end?.y).toBeGreaterThan(0.01);
  expect(savedCallout.connector?.end?.y).toBeLessThan(0.99);
});

test("inspector permite anclar pinceladas a una frase o renglón e igualar su ancho exacto", async ({ page }) => {
  const doc = blank("Subrayado frase", 1080, 1350, "#fffdf7");
  const title = layer("text", "Titular Demo", {
    x: 80, y: 150, width: 920, height: 180,
    text: "De la chispa al cartel\nen tres pasos claros",
    font: "Bricolage Grotesque", fontSize: 60, bold: true, align: "left", ink: "#1e293b",
  });
  const underline = layer("graphic", "Subrayado Demo", {
    style: "underline", x: 500, y: 600, width: 200, height: 24, color: "#f59e0b",
  });
  const marker = layer("graphic", "Resaltador Demo", {
    style: "highlighter", x: 500, y: 700, width: 180, height: 50, color: "#fde68a", opacity: 0.65,
  });
  doc.layers.push(marker, underline, title);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "anclaje-frase.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Anclar «Subrayado Demo» debajo de la frase «tres pasos claros» con Igualar ancho.
  await page.getByRole("button", { name: "Subrayado Demo", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Capa de referencia" }).selectOption(title.id);
  await inspector.getByRole("combobox", { name: "Lado del anclaje" }).selectOption("bottom");
  await inspector.getByRole("checkbox", { name: "Igualar ancho" }).check();
  const phraseInput = inspector.getByRole("textbox", { name: "Frase de referencia" });
  await phraseInput.fill("frase inexistente");
  await expect(inspector.getByRole("button", { name: "Anclar", exact: true })).toBeDisabled();
  await phraseInput.fill("tres pasos claros");
  await expect(inspector.getByRole("button", { name: "Anclar", exact: true })).toBeEnabled();
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  // 2. Anclar «Resaltador Demo» detrás del Renglón 1 («De la chispa al cartel») igualando su ancho.
  await page.getByRole("button", { name: "Resaltador Demo", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Capa de referencia" }).selectOption(title.id);
  await inspector.getByRole("combobox", { name: "Lugar del anclaje" }).selectOption("inside");
  await inspector.getByRole("combobox", { name: "Lado del anclaje" }).selectOption("center");
  await inspector.getByRole("combobox", { name: "Palabra de referencia" }).selectOption("line:0");
  await inspector.getByRole("checkbox", { name: "Igualar ancho" }).check();
  await inspector.getByLabel("Margen").fill("0");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedUnderline = exported.layers.find((entry) => entry.name === "Subrayado Demo")!;
  const savedMarker = exported.layers.find((entry) => entry.name === "Resaltador Demo")!;

  // El subrayado empieza a la derecha de «en » (x > 130), iguala el ancho de las 3 palabras (entre 350 y 620 px) y conserva su alto (24 px).
  expect(savedUnderline.x).toBeGreaterThan(130);
  expect(savedUnderline.width).toBeGreaterThan(350);
  expect(savedUnderline.width).toBeLessThan(620);
  expect(savedUnderline.height).toBe(24);

  // El resaltador del renglón 0 arranca en x ≈ 80, supera al subrayado en ancho y conserva su alto (50 px).
  expect(savedMarker.x).toBeCloseTo(80, 0);
  expect(savedMarker.width).toBeGreaterThan(savedUnderline.width);
  expect(savedMarker.height).toBe(50);
});

test("inspector permite activar sombra de silueta en fotos, degradado en texto y desenfoque en formas", async ({ page }) => {
  const doc = blank("Acabados visuales", 900, 900, "#0f172a");
  const halo = layer("graphic", "Halo Aurora", {
    style: "circle", x: 180, y: 180, width: 320, height: 320, color: "#38bdf8", opacity: 0.85,
  });
  const title = layer("text", "Titular Gradiente", {
    x: 80, y: 80, width: 740, height: 140,
    text: "QROMA STUDIO", font: "Barlow Condensed", fontSize: 96, bold: true, align: "center", ink: "#f8fafc",
  });
  const photo = layer("photo", "Taza Recorte", {
    x: 260, y: 360, width: 380, height: 380, assetId: "studio-taza-cafe", fit: "contain",
  });
  doc.layers.push(halo, photo, title);

  const tazaBytes = await readFile(new URL("../public/assets/coleccion/taza-cafe.webp", import.meta.url));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "acabados-visuales.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-taza-cafe": "image/webp" })),
      "assets/studio-taza-cafe": new Uint8Array(tazaBytes),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Desenfoque gaussiano en la forma gráfica «Halo Aurora».
  await page.getByRole("button", { name: "Halo Aurora", exact: true }).click();
  await inspector.getByRole("slider", { name: "Desenfoque", exact: true }).fill("48");

  // 2. Degradado lineal en el texto «Titular Gradiente» (el selector de color pasa a «Color inicial»).
  await page.getByRole("button", { name: "Titular Gradiente", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Relleno del texto" }).selectOption("gradient");
  await expect(inspector.getByText("Color inicial", { exact: true })).toBeVisible();
  await inspector.getByLabel("Color final del texto").fill("#38bdf8");
  await inspector.getByRole("slider", { name: "Ángulo del degradado" }).fill("90");

  // 3. Sombra proyectada de silueta en la foto «Taza Recorte».
  await page.getByRole("button", { name: "Taza Recorte", exact: true }).click();
  await inspector.getByRole("slider", { name: "Sombra de silueta" }).fill("65");
  await inspector.getByLabel("Color de sombra de silueta").fill("#020617");
  await inspector.getByRole("slider", { name: "Difuminado de sombra" }).fill("28");
  await inspector.getByRole("slider", { name: "Desplazamiento horizontal" }).fill("10");
  await inspector.getByRole("slider", { name: "Desplazamiento vertical" }).fill("18");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedHalo = exported.layers.find((entry) => entry.name === "Halo Aurora")!;
  const savedTitle = exported.layers.find((entry) => entry.name === "Titular Gradiente")!;
  const savedPhoto = exported.layers.find((entry) => entry.name === "Taza Recorte")!;

  expect(savedHalo.design?.blur).toBe(48);
  expect(savedTitle.design?.gradientFill).toBe(true);
  expect(savedTitle.design?.endColor).toBe("#38bdf8");
  expect(savedTitle.design?.angle).toBe(90);
  expect(savedPhoto.design?.photoShadowOpacity).toBe(0.65);
  expect(savedPhoto.design?.photoShadowColor).toBe("#020617");
  expect(savedPhoto.design?.photoShadowBlur).toBe(28);
  expect(savedPhoto.design?.photoShadowOffsetX).toBe(10);
  expect(savedPhoto.design?.photoShadowOffsetY).toBe(18);
});

test("inspector permite vidrio esmerilado, texto como máscara y gráficas paramétricas con datos reales", async ({ page }) => {
  const doc = blank("Bloque 2 interactivo", 1000, 1000, "#0f172a");
  const stripe = layer("graphic", "Franja fondo", {
    style: "plain", x: 120, y: 60, width: 120, height: 280, color: "#f43f5e",
  });
  const glass = layer("graphic", "Tarjeta cristal", {
    style: "plain", x: 60, y: 80, width: 380, height: 220, color: "#ffffff", opacity: 1,
    design: { frameCut: 20 },
  });
  const textMask = layer("text", "Máscara QROMA", {
    x: 480, y: 80, width: 460, height: 180,
    text: "QROMA", font: "Anton", fontSize: 130, bold: true, align: "center", ink: "#ffffff", visible: false,
  });
  const maskFill = layer("graphic", "Relleno máscara", {
    style: "plain", x: 470, y: 70, width: 480, height: 200, color: "#38bdf8",
    design: { gradientFill: true, endColor: "#a855f7", angle: 0 },
  });
  const bars = layer("graphic", "Ventas barras", {
    style: "barChart", x: 60, y: 380, width: 420, height: 260, color: "#38bdf8",
  });
  const spark = layer("graphic", "Tendencia línea", {
    style: "sparkline", x: 520, y: 380, width: 420, height: 260, color: "#22c55e",
  });
  doc.layers.push(stripe, glass, textMask, maskFill, bars, spark);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "bloque-2.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Vidrio esmerilado: al activar desenfoque de fondo desde opacidad 100 %, ajusta automáticamente el tinte a 28 %.
  await page.getByRole("button", { name: "Tarjeta cristal", exact: true }).click();
  await inspector.getByRole("slider", { name: "Desenfoque de fondo" }).fill("28");

  // 2. Texto como máscara: el selector Recortar en marco ofrece la capa de texto y guarda clipTo.
  await page.getByRole("button", { name: "Relleno máscara", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Recortar en marco" }).selectOption(textMask.id);

  // 3. Gráfica de barras paramétrica: serie real, barra destacada, color destacado y esquinas redondeadas.
  await page.getByRole("button", { name: "Ventas barras", exact: true }).click();
  await inspector.getByRole("textbox", { name: "Valores de datos" }).fill("15, 40, 85, 60");
  await inspector.getByRole("combobox", { name: "Dato destacado" }).selectOption("2");
  await inspector.getByLabel("Color destacado").fill("#f43f5e");
  await inspector.getByRole("slider", { name: "Esquinas redondeadas" }).fill("24");

  // 4. Gráfica de tendencia (sparkline): serie real, punto destacado y toggles de curva/puntos.
  await page.getByRole("button", { name: "Tendencia línea", exact: true }).click();
  await inspector.getByRole("textbox", { name: "Valores de datos" }).fill("12, 30, 22, 55, 78");
  await inspector.getByRole("combobox", { name: "Dato destacado" }).selectOption("4");
  await inspector.getByRole("checkbox", { name: "Curva suave" }).uncheck();
  await inspector.getByRole("checkbox", { name: "Mostrar puntos" }).uncheck();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedGlass = exported.layers.find((entry) => entry.name === "Tarjeta cristal")!;
  const savedFill = exported.layers.find((entry) => entry.name === "Relleno máscara")!;
  const savedBars = exported.layers.find((entry) => entry.name === "Ventas barras")!;
  const savedSpark = exported.layers.find((entry) => entry.name === "Tendencia línea")!;

  expect(savedGlass.design?.backdropBlur).toBe(28);
  expect(savedGlass.opacity).toBeCloseTo(0.28, 2);
  expect(savedFill.clipTo).toBe(textMask.id);
  expect(savedBars.design?.chartValues).toEqual([15, 40, 85, 60]);
  expect(savedBars.design?.chartHighlightIndex).toBe(2);
  expect(savedBars.design?.endColor).toBe("#f43f5e");
  expect(savedBars.design?.frameCut).toBe(24);
  expect(savedSpark.design?.chartValues).toEqual([12, 30, 22, 55, 78]);
  expect(savedSpark.design?.chartHighlightIndex).toBe(4);
  expect(savedSpark.design?.chartSmooth).toBe(false);
  expect(savedSpark.design?.chartShowDots).toBe(false);
});

test("inspector permite desvanecimiento, duotono y blur en fotos, gráfica de dona y texto hueco", async ({ page }) => {
  const doc = blank("Bloque 3 interactivo", 1000, 1000, "#0b1120");
  const photo = layer("photo", "Taza editorial", {
    x: 60, y: 60, width: 420, height: 380, assetId: "studio-taza-cafe", fit: "cover",
  });
  const donut = layer("graphic", "Dona cuotas", {
    style: "donutChart", x: 540, y: 80, width: 380, height: 380, color: "#38bdf8",
  });
  const title = layer("text", "Eco hueco", {
    x: 60, y: 560, width: 880, height: 180,
    text: "IMPACTO", font: "Anton", fontSize: 130, bold: true, align: "center", ink: "#38bdf8",
  });
  doc.layers.push(photo, donut, title);

  const tazaBytes = await readFile(new URL("../public/assets/coleccion/taza-cafe.webp", import.meta.url));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "bloque-3.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-taza-cafe": "image/webp" })),
      "assets/studio-taza-cafe": new Uint8Array(tazaBytes),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Foto: duotono, desvanecimiento de borde inferior y desenfoque gaussiano.
  await page.getByRole("button", { name: "Taza editorial", exact: true }).click();
  await inspector.getByLabel("Acabado de color").selectOption("duotone");
  await inspector.getByLabel("Sombras del duotono").fill("#1e1b4b");
  await inspector.getByLabel("Luces del duotono").fill("#f43f5e");
  await inspector.getByRole("combobox", { name: "Desvanecer bordes" }).selectOption("bottom");
  await inspector.getByRole("slider", { name: "Profundidad del desvanecimiento" }).fill("60");
  await inspector.getByRole("slider", { name: "Desenfoque", exact: true }).fill("12");

  // 2. Gráfica de dona paramétrica: valores, sector destacado, grosor y ángulo inicial.
  await page.getByRole("button", { name: "Dona cuotas", exact: true }).click();
  await inspector.getByRole("textbox", { name: "Valores de datos" }).fill("45, 25, 20, 10");
  await inspector.getByRole("combobox", { name: "Dato destacado" }).selectOption("1");
  await inspector.getByRole("slider", { name: "Grosor del anillo" }).fill("42");
  await inspector.getByRole("slider", { name: "Ángulo inicial" }).fill("30");

  // 3. Texto hueco (solo contorno) y grosor de contorno.
  await page.getByRole("button", { name: "Eco hueco", exact: true }).click();
  await inspector.getByText("Contorno y sombra", { exact: true }).click();
  await inspector.getByRole("checkbox", { name: "Texto hueco (solo contorno)" }).check();
  await inspector.getByRole("slider", { name: "Grosor del contorno" }).fill("4");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedPhoto = exported.layers.find((entry) => entry.name === "Taza editorial")!;
  const savedDonut = exported.layers.find((entry) => entry.name === "Dona cuotas")!;
  const savedTitle = exported.layers.find((entry) => entry.name === "Eco hueco")!;

  expect(savedPhoto.design?.photoFilter).toBe("duotone");
  expect(savedPhoto.design?.photoOverlayColor).toBe("#1e1b4b");
  expect(savedPhoto.design?.endColor).toBe("#f43f5e");
  expect(savedPhoto.design?.photoFadeSide).toBe("bottom");
  expect(savedPhoto.design?.photoFadeAmount).toBe(60);
  expect(savedPhoto.design?.blur).toBe(12);
  expect(savedDonut.design?.chartValues).toEqual([45, 25, 20, 10]);
  expect(savedDonut.design?.chartHighlightIndex).toBe(1);
  expect(savedDonut.design?.arcThickness).toBe(42);
  expect(savedDonut.design?.angle).toBe(30);
  expect(savedTitle.design?.textHollow).toBe(true);
  expect(savedTitle.design?.textOutlineWidth).toBe(4);
});

test("inspector permite borde y sombra de tarjeta en foto, intensidad/tono básico y girar un grupo completo", async ({ page }) => {
  const doc = blank("Fotos y giro de grupo", 1000, 1000, "#fbf5ec");
  const photo = layer("photo", "Retrato tarjeta", {
    x: 200, y: 180, width: 420, height: 480, assetId: "studio-taza-cafe", fit: "cover", style: "photoRounded",
    design: { frameCut: 6 },
  });
  const caption = layer("text", "Pie de foto", {
    x: 200, y: 680, width: 420, height: 60, text: "recuerdo", font: "Inter Variable", fontSize: 28, ink: "#2a1d24", align: "center",
  });
  doc.layers.push(photo, caption);
  doc.groups = [{ id: "g-polaroid", name: "Polaroid", layerIds: [photo.id, caption.id] }];

  const tazaBytes = await readFile(new URL("../public/assets/coleccion/taza-cafe.webp", import.meta.url));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "foto-tarjeta-grupo.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-taza-cafe": "image/webp" })),
      "assets/studio-taza-cafe": new Uint8Array(tazaBytes),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Foto: acabado cálido al 45 %, brillo +15, contraste +10, saturación -15, borde de tarjeta y sombra corta.
  await page.getByRole("button", { name: "Retrato tarjeta", exact: true }).click();
  await inspector.getByLabel("Acabado de color").selectOption("warm");
  await inspector.getByRole("slider", { name: "Intensidad del acabado" }).fill("45");
  await inspector.getByRole("slider", { name: "Brillo", exact: true }).fill("15");
  await inspector.getByRole("slider", { name: "Contraste", exact: true }).fill("10");
  await inspector.getByRole("slider", { name: "Saturación", exact: true }).fill("-15");
  await inspector.getByRole("slider", { name: "Borde de la foto" }).fill("6");
  await inspector.getByLabel("Estilo de borde de foto").selectOption("dashed");
  await inspector.getByLabel("Color del borde de foto").fill("#2a1d24");
  await inspector.getByRole("slider", { name: "Sombra corta" }).fill("50");
  await inspector.getByLabel("Estilo de sombra corta").selectOption("hard");
  await inspector.getByLabel("Color de la sombra corta").fill("#8c4a6b");

  // 2. Grupo: selecciona el grupo Polaroid y lo gira 15 grados alrededor de su centro.
  await page.getByRole("button", { name: "Seleccionar grupo Polaroid", exact: true }).click();
  const angleInput = inspector.getByLabel("Girar grupo (°)", { exact: true });
  await angleInput.fill("15");
  await angleInput.press("Enter");
  await inspector.getByRole("button", { name: "Aplicar giro", exact: true }).click();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedPhoto = exported.layers.find((entry) => entry.name === "Retrato tarjeta")!;
  const savedCaption = exported.layers.find((entry) => entry.name === "Pie de foto")!;

  expect(savedPhoto.design?.photoFilter).toBe("warm");
  expect(savedPhoto.design?.photoFilterIntensity).toBeCloseTo(0.45, 2);
  expect(savedPhoto.design?.photoBrightness).toBe(15);
  expect(savedPhoto.design?.photoContrast).toBe(10);
  expect(savedPhoto.design?.photoSaturation).toBe(-15);
  expect(savedPhoto.design?.badgeBorderWidth).toBe(6);
  expect(savedPhoto.design?.badgeBorderDash).toBe("dashed");
  expect(savedPhoto.design?.badgeBorderColor).toBe("#2a1d24");
  expect(savedPhoto.shapeShadow).toBeCloseTo(0.5, 2);
  expect(savedPhoto.design?.shadowStyle).toBe("hard");
  expect(savedPhoto.design?.shapeShadowColor).toBe("#8c4a6b");
  // Ambas capas del grupo giraron 15° conservando exactamente su distancia original (500 px en Y).
  expect(savedPhoto.rotation).toBe(15);
  expect(savedCaption.rotation).toBe(15);
  expect(Math.hypot(savedCaption.x - savedPhoto.x, savedCaption.y - savedPhoto.y)).toBeCloseTo(500, 1);
});

test("inspector sugiere paleta desde fotos, escala/gira selección sin agrupar y equilibra renglones de texto", async ({ page }) => {
  const doc = blank("Paquete uno UI", 1000, 1000, "#fbf5ec");
  const photo = layer("photo", "Taza protagonista", {
    x: 120, y: 120, width: 340, height: 380, assetId: "studio-taza-cafe", fit: "cover",
  });
  const note = layer("text", "Subtítulo largo", {
    x: 120, y: 540, width: 640, height: 180,
    text: "Cada mañana empieza mejor cuando el café llega caliente a la mesa",
    font: "Inter Variable", fontSize: 34, ink: "#2a1d24", align: "left",
  });
  doc.layers.push(photo, note);

  const tazaBytes = await readFile(new URL("../public/assets/coleccion/taza-cafe.webp", import.meta.url));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "paquete-uno-ui.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-taza-cafe": "image/webp" })),
      "assets/studio-taza-cafe": new Uint8Array(tazaBytes),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Acuerdo visual -> Sugerir paleta desde fotos.
  await inspector.locator("summary", { hasText: "Acuerdo visual" }).click();
  await inspector.getByRole("button", { name: "Sugerir paleta desde fotos", exact: true }).click();
  await expect(inspector.getByRole("button", { name: "Quitar acuerdo", exact: true })).toBeVisible();

  // 2. Equilibrar renglones en la capa de texto.
  await layers.getByRole("button", { name: "Subtítulo largo", exact: true }).click();
  await inspector.getByRole("checkbox", { name: "Equilibrar renglones", exact: true }).check();

  // 3. Selección múltiple sin agrupar -> Escala (120 %) y Giro (15°) rígidos, con Deshacer atómico.
  await layers.getByRole("button", { name: "Taza protagonista", exact: true }).click();
  await layers.getByRole("button", { name: "Subtítulo largo", exact: true }).click({ modifiers: ["Shift"] });
  const scaleInput = inspector.getByLabel("Escala de selección (%)", { exact: true });
  const angleInput = inspector.getByLabel("Girar selección (°)", { exact: true });
  await scaleInput.fill("120");
  await scaleInput.press("Enter");
  await angleInput.fill("15");
  await angleInput.press("Enter");
  await inspector.getByRole("button", { name: "Aplicar transformación", exact: true }).click();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedPhoto = exported.layers.find((entry) => entry.name === "Taza protagonista")!;
  const savedNote = exported.layers.find((entry) => entry.name === "Subtítulo largo")!;

  expect(exported.palette?.colors.length).toBeGreaterThanOrEqual(3);
  expect(exported.groups).toBeUndefined();
  expect(savedNote.design?.textBalance).toBe(true);
  expect(savedPhoto.rotation).toBe(15);
  expect(savedNote.rotation).toBe(15);
  expect(savedPhoto.width).toBeCloseTo(340 * 1.2, 1);
  expect(savedNote.width).toBeCloseTo(640 * 1.2, 1);
  // La distancia entre orígenes (0, 420) escala exactamente ×1.2 bajo transformación rígida.
  expect(Math.hypot(savedNote.x - savedPhoto.x, savedNote.y - savedPhoto.y)).toBeCloseTo(420 * 1.2, 1);

  // Un solo Deshacer revierte ambas capas a su estado original (rotation 0, ancho original).
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  const undoPack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const undone: TemplateDocument = JSON.parse(strFromU8(unzipSync(undoPack)["template.json"]));
  expect(undone.layers.find((entry) => entry.name === "Taza protagonista")?.rotation).toBe(0);
  expect(undone.layers.find((entry) => entry.name === "Subtítulo largo")?.rotation).toBe(0);
});

test("el inspector permite anclar sobre el borde (edge) y con separación negativa por fuera", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  const doc = blank("Ancla borde UI", 900, 900, "#faf4ec");
  const marco = layer("graphic", "Marco foto", {
    style: "polaroidFrame", x: 250, y: 260, width: 400, height: 480, color: "#fffdf9",
  });
  const cinta = layer("graphic", "Cinta arriba", {
    style: "tapeStrip", x: 40, y: 40, width: 140, height: 40, color: "#d98a4e",
  });
  const subrayado = layer("graphic", "Trazo base", {
    style: "underline", x: 40, y: 120, width: 180, height: 20, color: "#c94a56",
  });
  doc.layers.push(marco, cinta, subrayado);

  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "ancla-borde-ui.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);

  const layers = page.getByRole("complementary", { name: "Capas" });
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Anclar «Cinta arriba» sobre el borde superior de «Marco foto» -> x = 380, y = 240.
  await layers.getByRole("button", { name: "Cinta arriba", exact: true }).click();
  if (!(await inspector.getByLabel("Capa de referencia").isVisible())) {
    await inspector.getByText("Transformación", { exact: true }).click();
  }
  await inspector.getByLabel("Capa de referencia").selectOption(marco.id);
  await inspector.getByLabel("Lugar del anclaje").selectOption("edge");
  await inspector.getByLabel("Lado del anclaje").selectOption("top");
  await expect(inspector.getByLabel("Ajuste del borde", { exact: true })).toHaveValue("0");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  await expect.poll(() => inspector.getByLabel("X", { exact: true }).inputValue()).toBe("380");
  await expect.poll(() => inspector.getByLabel("Y", { exact: true }).inputValue()).toBe("240");

  // 2. Anclar «Trazo base» debajo de «Marco foto» con separación negativa (-6) -> y = 260 + 480 - 6 = 734.
  await layers.getByRole("button", { name: "Trazo base", exact: true }).click();
  await inspector.getByLabel("Capa de referencia").selectOption(marco.id);
  await inspector.getByLabel("Lugar del anclaje").selectOption("outside");
  await inspector.getByLabel("Lado del anclaje").selectOption("bottom");
  const gapInput = inspector.getByLabel("Separación", { exact: true });
  await gapInput.fill("-6");
  await gapInput.press("Enter");
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  await expect.poll(() => inspector.getByLabel("Y", { exact: true }).inputValue()).toBe("734");
});

test("inspector permite colores/etiquetas/valores en gráficas, marcos creativos y viñeteado en fotos", async ({ page }) => {
  const doc = blank("Mejoras creativas UI", 1000, 1000, "#faf6ef");
  const photo = layer("photo", "Foto creativa", {
    x: 60, y: 60, width: 380, height: 420, assetId: "studio-taza-cafe", fit: "cover",
  });
  const donut = layer("graphic", "Dona paleta", {
    style: "donutChart", x: 500, y: 80, width: 420, height: 380, color: "#7a5280",
    design: { chartValues: [45, 30, 25] },
  });
  doc.layers.push(photo, donut);

  const tazaBytes = await readFile(new URL("../public/assets/coleccion/taza-cafe.webp", import.meta.url));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "mejoras-creativas.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-taza-cafe": "image/webp" })),
      "assets/studio-taza-cafe": new Uint8Array(tazaBytes),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Foto: probar marcos photoStamp, photoTorn y photoBlob + viñeteado suave.
  await page.getByRole("button", { name: "Foto creativa", exact: true }).click();
  const frameSelect = inspector.getByLabel("Marco de imagen");
  await frameSelect.selectOption("photoStamp");
  await frameSelect.selectOption("photoTorn");
  await frameSelect.selectOption("photoBlob");
  await inspector.getByRole("slider", { name: "Viñeteado" }).fill("55");

  // 2. Gráfica de dona: etiquetas, valores visibles, color de etiquetas y colores individuales por dato.
  await page.getByRole("button", { name: "Dona paleta", exact: true }).click();
  await inspector.getByRole("textbox", { name: "Etiquetas de datos" }).fill("Lavanda, Ciruela, Salvia");
  await inspector.getByRole("checkbox", { name: "Mostrar valores en la gráfica" }).check();
  await inspector.getByLabel("Color de etiquetas").fill("#1d2d26");
  await inspector.getByRole("checkbox", { name: "Colores por dato" }).check();
  await inspector.getByLabel("Color dato #1").fill("#bc91be");
  await inspector.getByLabel("Color dato #2").fill("#634161");
  await inspector.getByLabel("Color dato #3").fill("#74814e");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedPhoto = exported.layers.find((entry) => entry.name === "Foto creativa")!;
  const savedDonut = exported.layers.find((entry) => entry.name === "Dona paleta")!;

  expect(savedPhoto.style).toBe("photoBlob");
  expect(savedPhoto.design?.photoVignette).toBe(0.55);
  expect(savedDonut.design?.chartLabels).toEqual(["Lavanda", "Ciruela", "Salvia"]);
  expect(savedDonut.design?.chartShowValues).toBe(true);
  expect(savedDonut.design?.chartLabelColor).toBe("#1d2d26");
  expect(savedDonut.design?.chartColors).toEqual(["#bc91be", "#634161", "#74814e"]);
});

test("inspector permite borde degradado, trazos hechos a mano y sombra desplazada de texto", async ({ page }) => {
  const doc = blank("Bloque 2 mejoras UI", 1000, 1000, "#14111c");
  const glass = layer("graphic", "Tarjeta vidrio", {
    style: "plain", x: 80, y: 80, width: 420, height: 240, color: "#241930", opacity: 0.65,
    design: { backdropBlur: 20, frameCut: 10 },
  });
  const hand = layer("graphic", "Anotación mano", {
    style: "handCircle", x: 560, y: 120, width: 260, height: 140, color: "#f2c172",
  });
  const title = layer("text", "Titular sombra", {
    x: 80, y: 420, width: 760, height: 160, text: "QROMA", font: "Anton", fontSize: 110, ink: "#faf6f0",
  });
  doc.layers.push(glass, hand, title);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "bloque-2-mejoras.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Tarjeta de vidrio: borde de 4 px + borde degradado + color final + ángulo.
  await page.getByRole("button", { name: "Tarjeta vidrio", exact: true }).click();
  await inspector.getByRole("slider", { name: "Grosor del borde" }).fill("4");
  await inspector.getByRole("checkbox", { name: "Borde degradado" }).check();
  await inspector.getByLabel("Color final del borde").fill("#f2c172");
  await inspector.getByRole("slider", { name: "Ángulo del borde" }).fill("120");

  // 2. Titular: sombra dura con desplazamiento horizontal negativo y vertical amplio.
  await page.getByRole("button", { name: "Titular sombra", exact: true }).click();
  await inspector.getByText("Contorno y sombra", { exact: true }).click();
  await inspector.getByRole("slider", { name: "Intensidad de la sombra" }).fill("90");
  await inspector.getByRole("slider", { name: "Desplazamiento X de sombra" }).fill("-12");
  await inspector.getByRole("slider", { name: "Desplazamiento Y de sombra" }).fill("16");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedGlass = exported.layers.find((entry) => entry.name === "Tarjeta vidrio")!;
  const savedHand = exported.layers.find((entry) => entry.name === "Anotación mano")!;
  const savedTitle = exported.layers.find((entry) => entry.name === "Titular sombra")!;

  expect(savedGlass.design?.badgeBorderWidth).toBe(4);
  expect(savedGlass.design?.badgeBorderEndColor).toBe("#f2c172");
  expect(savedGlass.design?.angle).toBe(120);
  expect(savedHand.style).toBe("handCircle");
  expect(savedTitle.design?.textShadowOffsetX).toBe(-12);
  expect(savedTitle.design?.textShadowOffsetY).toBe(16);
});

test("inspector permite fondo aurora, sello circular textRing y estrellas ratingStars", async ({ page }) => {
  const doc = blank("Bloque 3 mejoras UI", 1000, 1000, "#120c22");
  const seal = layer("text", "Sello 360", {
    x: 120, y: 120, width: 320, height: 320, text: "★ HECHO A MANO · EDICIÓN 2026 ·", font: "Montserrat", fontSize: 28, bold: true, ink: "#faf6f0",
  });
  const stars = layer("graphic", "Reseña estrellas", {
    style: "ratingStars", x: 120, y: 540, width: 340, height: 64, color: "#fbbf24",
  });
  doc.layers.push(seal, stars);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "bloque-3-mejoras.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Fondo: cambiar a Aurora multicolor y ajustar color intermedio, ángulo y difusión.
  await page.getByRole("button", { name: "Fondo", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Diseño" }).selectOption("backgroundAurora");
  await inspector.getByRole("slider", { name: "Ángulo de la aurora" }).fill("120");
  await inspector.getByRole("slider", { name: "Difusión de la aurora" }).fill("72");

  // 2. Sello tipográfico: pasar a Sello circular 360° y fijar ángulo inicial.
  await page.getByRole("button", { name: "Sello 360", exact: true }).click();
  await inspector.getByLabel("Forma del texto").selectOption("textRing");
  await inspector.getByRole("slider", { name: "Ángulo inicial del sello" }).fill("30");

  // 3. Estrellas: ajustar a 3.5 / 5 y cambiar color de estrellas vacías.
  await page.getByRole("button", { name: "Reseña estrellas", exact: true }).click();
  await inspector.getByRole("slider", { name: "Calificación" }).fill("3.5");
  await inspector.getByLabel("Color de estrellas vacías").fill("#334155");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedBg = exported.layers.find((entry) => entry.kind === "background")!;
  const savedSeal = exported.layers.find((entry) => entry.name === "Sello 360")!;
  const savedStars = exported.layers.find((entry) => entry.name === "Reseña estrellas")!;

  expect(savedBg.style).toBe("backgroundAurora");
  expect(savedBg.design?.angle).toBe(120);
  expect(savedBg.design?.balance).toBe(72);
  expect(savedSeal.style).toBe("textRing");
  expect(savedSeal.design?.angle).toBe(30);
  expect(savedStars.style).toBe("ratingStars");
  expect(savedStars.design?.progress).toBe(70);
  expect(savedStars.design?.trackColor).toBe("#334155");
});

test("inspector permite configurar QR vectorial, marcos photoPolaroid/photoFilm y extrusión 3D en texto", async ({ page }) => {
  const doc = blank("Bloque 4 mejoras UI", 1000, 1000, "#111827");
  const qr = layer("graphic", "QR enlace", {
    style: "qrCode", x: 680, y: 680, width: 240, height: 240, color: "#111827", text: "https://qroma.studio",
  });
  const photo = layer("photo", "Foto marco", {
    x: 80, y: 320, width: 380, height: 460, assetId: null, fit: "cover",
  });
  const title = layer("text", "Titular 3D", {
    x: 80, y: 80, width: 840, height: 150, text: "QROMA 3D", font: "Anton", fontSize: 112, ink: "#fef08a",
  });
  doc.layers.push(qr, photo, title);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "bloque-4-mejoras.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Código QR: editar enlace, estilo de módulos, color de fondo, esquinas redondeadas y logo central.
  await page.getByRole("button", { name: "QR enlace", exact: true }).click();
  await inspector.getByLabel("Enlace o texto del QR").fill("https://qroma.studio/flores");
  await inspector.getByLabel("Estilo de módulos").selectOption("dots");
  await inspector.getByLabel("Fondo del QR").fill("#faf7f0");
  await inspector.getByRole("slider", { name: "Esquinas del QR" }).fill("14");
  const logoBytes = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#e11d48";
    ctx.fillRect(0, 0, 64, 64);
    return c.toDataURL("image/png").split(",")[1];
  });
  await inspector.getByLabel("Subir logo para QR").setInputFiles({
    name: "logo-qr.png",
    mimeType: "image/png",
    buffer: Buffer.from(logoBytes, "base64"),
  });
  await expect(inspector.getByLabel("Forma de la ventana del logo")).toBeVisible();
  await inspector.getByLabel("Forma de la ventana del logo").selectOption("circle");
  await inspector.getByLabel("Encaje del logo en QR").selectOption("cover");
  await inspector.getByRole("slider", { name: "Tamaño del logo" }).fill("20");

  // 2. Foto: probar Marco Polaroid instantánea y luego cambiar a Película 35 mm.
  await page.getByRole("button", { name: "Foto marco", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Marco de imagen" }).selectOption("photoPolaroid");
  await inspector.getByRole("combobox", { name: "Marco de imagen" }).selectOption("photoFilm");

  // 3. Titular: activar sombra, encender Extrusión 3D y definir desplazamiento diagonal largo.
  await page.getByRole("button", { name: "Titular 3D", exact: true }).click();
  await inspector.getByText("Contorno y sombra", { exact: true }).click();
  await inspector.getByRole("slider", { name: "Intensidad de la sombra" }).fill("100");
  await inspector.getByRole("checkbox", { name: "Extrusión 3D" }).check();
  await inspector.getByLabel("Color de la sombra").fill("#e11d48");
  await inspector.getByRole("slider", { name: "Desplazamiento X de sombra" }).fill("18");
  await inspector.getByRole("slider", { name: "Desplazamiento Y de sombra" }).fill("14");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const files = unzipSync(pack);
  const exported: TemplateDocument = JSON.parse(strFromU8(files["template.json"]));
  const savedQr = exported.layers.find((entry) => entry.name === "QR enlace")!;
  const savedPhoto = exported.layers.find((entry) => entry.name === "Foto marco")!;
  const savedTitle = exported.layers.find((entry) => entry.name === "Titular 3D")!;

  expect(savedQr.style).toBe("qrCode");
  expect(savedQr.text).toBe("https://qroma.studio/flores");
  expect(savedQr.design?.qrDotStyle).toBe("dots");
  expect(savedQr.design?.trackColor).toBe("#faf7f0");
  expect(savedQr.design?.frameCut).toBe(14);
  expect(savedQr.design?.qrLogoShape).toBe("circle");
  expect(savedQr.design?.qrLogoFit).toBe("cover");
  expect(savedQr.design?.qrLogoSize).toBe(20);
  expect(savedQr.design?.qrLogoAssetId).toBeTruthy();
  expect(files["assets/" + savedQr.design?.qrLogoAssetId]).toBeDefined();
  expect(savedPhoto.style).toBe("photoFilm");
  expect(savedTitle.design?.textExtrude).toBe(true);
  expect(savedTitle.design?.textShadowColor).toBe("#e11d48");
  expect(savedTitle.design?.textShadowOffsetX).toBe(18);
  expect(savedTitle.design?.textShadowOffsetY).toBe(14);
});

test("inspector permite activar fondo de papel en photoStamp, formato y tamaño en gráficas y seguir inclinación en anchor", async ({ page }) => {
  const doc = blank("Paquete 3 mejoras UI", 1080, 1350, "#fff7e6");
  const photo = layer("photo", "Estampilla UI", {
    style: "photoStamp", x: 100, y: 100, width: 320, height: 360, assetId: null, fit: "contain",
  });
  const chart = layer("graphic", "Barras UI", {
    style: "barChart", x: 100, y: 520, width: 880, height: 260, color: "#2563eb",
    design: { chartValues: [40, 80, 120], chartShowValues: true },
  });
  const tilted = layer("photo", "Polaroid UI", {
    style: "photoPolaroid", x: 560, y: 120, width: 360, height: 400, rotation: -6, assetId: null,
  });
  const caption = layer("text", "Pie UI", {
    x: 100, y: 900, width: 280, height: 44, text: "Nota", font: "Lora", fontSize: 22, ink: "#1f2937",
  });
  doc.layers.push(photo, chart, tilted, caption);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "paquete-3-mejoras.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Activar fondo de papel en el marco photoStamp.
  await page.getByRole("button", { name: "Estampilla UI", exact: true }).click();
  await inspector.getByRole("checkbox", { name: "Fondo de papel del marco" }).check();
  await inspector.getByLabel("Color del papel").fill("#faf3e0");

  // 2. Configurar formato de moneda y tamaño fijo de etiquetas en barChart.
  await page.getByRole("button", { name: "Barras UI", exact: true }).click();
  await inspector.getByLabel("Formato de valores").selectOption("currency");
  await inspector.getByRole("checkbox", { name: "Tamaño fijo de etiquetas" }).check();
  await inspector.getByRole("slider", { name: "Tamaño de etiquetas" }).fill("20");

  // 3. Anclar pie a la Polaroid inclinada heredando su rotación (-6°).
  await page.getByRole("button", { name: "Pie UI", exact: true }).click();
  await inspector.getByText("Transformación", { exact: true }).click();
  await inspector.getByRole("combobox", { name: "Capa de referencia" }).selectOption(tilted.id);
  await inspector.getByRole("combobox", { name: "Lugar del anclaje" }).selectOption("inside");
  await inspector.getByRole("combobox", { name: "Lado del anclaje" }).selectOption("center");
  await inspector.getByRole("combobox", { name: "Zona interior de referencia" }).selectOption("caption");
  await inspector.getByRole("checkbox", { name: "Seguir inclinación" }).check();
  await inspector.getByRole("button", { name: "Anclar", exact: true }).click();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  expect(exported.layers.find((e) => e.name === "Estampilla UI")?.design?.trackColor).toBe("#faf3e0");
  expect(exported.layers.find((e) => e.name === "Barras UI")?.design?.chartFormat).toBe("currency");
  expect(exported.layers.find((e) => e.name === "Barras UI")?.design?.chartFontSize).toBe(20);
  expect(exported.layers.find((e) => e.name === "Pie UI")?.rotation).toBe(-6);
});

test("inspector permite usar Caveat, banda textMarquee, dimensionLine y remate target en conectores", async ({ page }) => {
  const doc = blank("Paquete 2 UI", 1080, 1350, "#0f172a");
  const title = layer("text", "Nota UI", {
    x: 80, y: 80, width: 900, height: 120, text: "Hola Caveat", font: "Inter Variable", fontSize: 60, ink: "#fef3c7",
  });
  const marquee = layer("text", "Banda UI", {
    x: 80, y: 240, width: 900, height: 80, text: "★ OFERTA ★", font: "Anton", fontSize: 44, ink: "#facc15",
  });
  const dim = layer("graphic", "Cota UI", {
    style: "dimensionLine", x: 160, y: 420, width: 680, height: 48, color: "#38bdf8", ink: "#f8fafc", text: "",
  });
  const conn = layer("graphic", "Mira UI", {
    style: "connector", x: 160, y: 560, width: 420, height: 160, color: "#38bdf8",
    connector: { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 }, endCap: "arrow", thickness: 3 },
  });
  doc.layers.push(title, marquee, dim, conn);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "paquete-2-ui.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Fuente Caveat.
  await page.getByRole("button", { name: "Nota UI", exact: true }).click();
  await inspector.getByRole("combobox", { name: "Tipografía" }).selectOption("Caveat");

  // 2. Forma del texto textMarquee.
  await page.getByRole("button", { name: "Banda UI", exact: true }).click();
  await inspector.getByLabel("Forma del texto").selectOption("textMarquee");

  // 3. Etiqueta de medida en dimensionLine.
  await page.getByRole("button", { name: "Cota UI", exact: true }).click();
  await inspector.getByLabel("Medida o etiqueta").fill("145 mm");

  // 4. Remate target en conector.
  await page.getByRole("button", { name: "Mira UI", exact: true }).click();
  await inspector.getByLabel("Remate de final").selectOption("target");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  expect(exported.layers.find((e) => e.name === "Nota UI")?.font).toBe("Caveat");
  expect(exported.layers.find((e) => e.name === "Banda UI")?.style).toBe("textMarquee");
  expect(exported.layers.find((e) => e.name === "Cota UI")?.text).toBe("145 mm");
  expect(exported.layers.find((e) => e.name === "Mira UI")?.connector?.endCap).toBe("target");
});

test("el inspector edita decimales, prefijo y sufijo de una gráfica y los guarda en .qroma", async ({ page }) => {
  const doc = blank("Gráfica precisa", 1080, 1080, "#f7f1e5");
  const spark = layer("graphic", "Curva térmica", {
    style: "sparkline",
    x: 120,
    y: 200,
    width: 720,
    height: 300,
    color: "#c93b2b",
    design: { chartValues: [0.45, 1.47], chartShowValues: true },
  });
  doc.layers.push(spark);

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "grafica-precisa.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  await page.getByRole("button", { name: "Curva térmica", exact: true }).click();
  await inspector.getByLabel("Decimales").selectOption("2");
  await inspector.getByLabel("Prefijo de valores").fill("+");
  await inspector.getByLabel("Sufijo de valores").fill(" °C");
  await inspector.getByLabel("Línea de referencia").check();
  await inspector.getByLabel("Valor de referencia").fill("1.5");
  await inspector.getByLabel("Etiqueta de referencia").fill("Límite +1.5 °C");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const saved = exported.layers.find((e) => e.name === "Curva térmica");
  expect(saved?.design?.chartDecimals).toBe(2);
  expect(saved?.design?.chartPrefix).toBe("+");
  expect(saved?.design?.chartSuffix).toBe(" °C");
  expect(saved?.design?.chartRefValue).toBe(1.5);
  expect(saved?.design?.chartRefLabel).toBe("Límite +1.5 °C");
});

test("Paquete 1 guarda subrayado/tachado por palabra, segmento activo de progressBar y espacio antes de %", async ({ page }) => {
  const doc = blank("Paquete 1 UI", 1080, 1080, "#faf4e8");
  doc.layers.push(
    layer("text", "Titular decorado", {
      x: 64,
      y: 80,
      width: 820,
      height: 120,
      fontSize: 48,
      ink: "#141413",
      text: "Datos reales sin mitos",
    }),
    layer("graphic", "Avance serie", {
      style: "progressBar",
      x: 64,
      y: 920,
      width: 900,
      height: 16,
      color: "#1b8a7e",
      design: { segments: 7, progress: 42.9, trackColor: "#ebe1cf" },
    }),
    layer("graphic", "Barras pct", {
      style: "barChart",
      x: 64,
      y: 300,
      width: 520,
      height: 360,
      color: "#1b8a7e",
      design: { chartValues: [40, 60], chartShowValues: true, chartFormat: "percent" },
    }),
  );
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "paquete-1.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  await page.getByRole("button", { name: "Titular decorado", exact: true }).click();
  await inspector.getByText("Estilo por palabra", { exact: true }).click();
  await inspector.getByLabel("Subrayado de la palabra").selectOption("wavy");
  await inspector.getByLabel("Tachar palabra").check();

  await page.getByRole("button", { name: "Avance serie", exact: true }).click();
  await inspector.getByLabel("Resaltar segmento activo").check();
  await inspector.getByLabel("Color del segmento activo").fill("#e8453c");

  await page.getByRole("button", { name: "Barras pct", exact: true }).click();
  await inspector.getByLabel("Espacio antes de % (40 %)").check();

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedTitle = exported.layers.find((e) => e.name === "Titular decorado");
  expect(savedTitle?.wordStyles?.words[0]?.underline).toBe("wavy");
  expect(savedTitle?.wordStyles?.words[0]?.strike).toBe(true);
  const savedBar = exported.layers.find((e) => e.name === "Avance serie");
  expect(savedBar?.design?.activeSegmentColor).toBe("#e8453c");
  const savedChart = exported.layers.find((e) => e.name === "Barras pct");
  expect(savedChart?.design?.chartPercentSpace).toBe(true);
});

test("Paquete 2 guarda handDrawn, halftone, leyenda de dona, eje X de sparkline, timeline, stackedBar y pictogramChart", async ({ page }) => {
  const doc = blank("Paquete 2 UI", 1080, 1350, "#faf4e8");
  doc.layers.push(
    layer("graphic", "Tarjeta mano", {
      style: "plain",
      x: 64,
      y: 64,
      width: 420,
      height: 160,
      color: "#fffcf5",
      shapeShadow: 0.8,
      design: { frameCut: 16, badgeBorderWidth: 3, badgeBorderColor: "#141413" },
    }),
    layer("graphic", "Dona leyenda", {
      style: "donutChart",
      x: 64,
      y: 260,
      width: 360,
      height: 360,
      color: "#1b8a7e",
      design: { chartValues: [50, 30, 20], chartLabels: ["A", "B", "C"], chartShowValues: true },
    }),
    layer("graphic", "Curva X", {
      style: "sparkline",
      x: 520,
      y: 260,
      width: 480,
      height: 240,
      color: "#e8453c",
      design: { chartValues: [10, 40, 90], chartShowValues: true },
    }),
    layer("graphic", "Cronologia", {
      style: "timeline",
      x: 64,
      y: 660,
      width: 940,
      height: 240,
      color: "#1b8a7e",
      design: {
        timelineOrientation: "horizontal",
        timelineItems: [
          { date: "2024", title: "Idea" },
          { date: "2025", title: "Piloto" },
          { date: "2026", title: "Lanzamiento" },
        ],
      },
    }),
    layer("graphic", "Pictograma", {
      style: "pictogramChart",
      x: 64,
      y: 940,
      width: 440,
      height: 240,
      color: "#e8453c",
      design: { chartValues: [70, 30], chartLabels: ["Sí", "No"], chartShowValues: true, density: 10 },
    }),
  );
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "paquete-2.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue(doc.name);
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  await page.getByRole("button", { name: "Tarjeta mano", exact: true }).click();
  await inspector.getByLabel("Borde hecho a mano").check();
  await inspector.getByLabel("Estilo de sombra").selectOption("halftone");

  await page.getByRole("button", { name: "Dona leyenda", exact: true }).click();
  await inspector.getByLabel("Mostrar leyenda").check();

  await page.getByRole("button", { name: "Curva X", exact: true }).click();
  await inspector.getByLabel("Valores eje X").fill("2004, 2012, 2026");

  await page.getByRole("button", { name: "Cronologia", exact: true }).click();
  await inspector.getByLabel("Orientación de línea de tiempo").selectOption("vertical");
  await inspector.getByRole("button", { name: "Agregar hito" }).click();

  await page.getByRole("button", { name: "Pictograma", exact: true }).click();
  await inspector.getByLabel("Figura del pictograma").selectOption("star");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const card = exported.layers.find((e) => e.name === "Tarjeta mano");
  expect(card?.design?.handDrawn).toBe(true);
  expect(card?.design?.shadowStyle).toBe("halftone");
  expect(exported.layers.find((e) => e.name === "Dona leyenda")?.design?.chartShowLegend).toBe(true);
  expect(exported.layers.find((e) => e.name === "Curva X")?.design?.chartXValues).toEqual([2004, 2012, 2026]);
  const tl = exported.layers.find((e) => e.name === "Cronologia");
  expect(tl?.design?.timelineOrientation).toBe("vertical");
  expect(tl?.design?.timelineItems).toHaveLength(4);
  expect(exported.layers.find((e) => e.name === "Pictograma")?.design?.pictogramShape).toBe("star");
});

test("agrupa una serie en Biblioteca y exporta PDF y PowerPoint desde el navegador", async ({ page }) => {
  const slide1: TemplateDocument = {
    ...blank("Lámina 01 Portada", 800, 600, "#141026"),
    id: "serie-e2e-1",
    revision: 1,
    series: { id: "serie-e2e", name: "Presentación E2E", order: 1 },
    layers: [
      layer("background", "Fondo", { width: 800, height: 600, color: "#141026" }),
      layer("text", "Título", { x: 80, y: 200, width: 640, height: 120, text: "Portada E2E", ink: "#faf3e6", fontSize: 64, bold: true }),
    ],
  };
  const slide2: TemplateDocument = {
    ...blank("Lámina 02 Cierre", 800, 600, "#faf3e6"),
    id: "serie-e2e-2",
    revision: 1,
    series: { id: "serie-e2e", name: "Presentación E2E", order: 2 },
    layers: [
      layer("background", "Fondo", { width: 800, height: 600, color: "#faf3e6" }),
      layer("text", "Título", { x: 80, y: 200, width: 640, height: 120, text: "Cierre E2E", ink: "#141026", fontSize: 64, bold: true }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      const store = tx.objectStore("documents");
      for (const doc of docs) store.put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [slide1, slide2]);

  await page.reload();
  // En modo Galería la serie aparece como una pila/acordeón que despliega sus láminas al hacer clic.
  const seriesTile = page.locator('[data-series-gallery-id="serie-e2e"]');
  await expect(seriesTile).toBeVisible();
  await expect(seriesTile).toContainText("Presentación E2E");
  await expect(seriesTile).toContainText("2 láminas");
  await expect(page.locator('[data-series-accordion="serie-e2e"]')).toBeHidden();
  await seriesTile.getByRole("button", { name: /Abrir serie Presentación E2E/ }).click();
  const accordion = page.locator('[data-series-accordion="serie-e2e"]');
  await expect(accordion).toBeVisible();
  await expect(accordion).toContainText("Lámina 01 Portada");
  await expect(accordion).toContainText("Lámina 02 Cierre");
  await accordion.getByRole("button", { name: "Contraer serie Presentación E2E" }).click();
  await expect(accordion).toBeHidden();

  await page.getByRole("button", { name: "Tarjetas" }).click();
  const seriesBlock = page.locator('[data-series-id="serie-e2e"]');
  await expect(seriesBlock).toBeVisible();
  await expect(seriesBlock).toContainText("Presentación E2E");
  await expect(seriesBlock).toContainText("2 láminas");

  // Exportar PDF de toda la serie
  await seriesBlock.getByRole("button", { name: "Exportar PDF / PPTX" }).click();
  const dialog = page.getByRole("dialog", { name: "Exportar serie" });
  await expect(dialog).toBeVisible();
  const pdfPath = await downloaded(page, () => dialog.getByRole("button", { name: "Descargar PDF" }).click());
  const pdfBytes = await readFile(pdfPath);
  const pdfText = pdfBytes.toString("latin1");
  expect(pdfText.startsWith("%PDF-1.4\n")).toBe(true);
  expect(pdfText).toContain("/Count 2");
  await expect(dialog).toBeHidden();

  // Exportar PowerPoint (.pptx) de toda la serie
  await seriesBlock.getByRole("button", { name: "Exportar PDF / PPTX" }).click();
  const pptxDialog = page.getByRole("dialog", { name: "Exportar serie" });
  await pptxDialog.getByRole("button", { name: "PowerPoint" }).click();
  const pptxPath = await downloaded(page, () => pptxDialog.getByRole("button", { name: "Descargar PowerPoint" }).click());
  const pptxFiles = unzipSync(await readFile(pptxPath));
  expect(pptxFiles["ppt/slides/slide1.xml"]).toBeTruthy();
  expect(pptxFiles["ppt/slides/slide2.xml"]).toBeTruthy();
  expect(pptxFiles["ppt/media/image1.jpg"]).toBeTruthy();
  expect(pptxFiles["ppt/media/image2.jpg"]).toBeTruthy();
});

test("importa un lote de .qroma sin serie agrupándolos, tolera un corrupto y gestiona series en UI", async ({ page }, info) => {
  /** Crea un paquete `.qroma` mínimo válido en disco sin imágenes externas. */
  async function writeQroma(fileName: string, doc: TemplateDocument) {
    const bytes = zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8("{}"),
    });
    const fullPath = info.outputPath(fileName);
    await writeFile(fullPath, bytes);
    return fullPath;
  }

  const p1 = await writeQroma("01-guia.qroma", {
    ...blank("Guía práctica 01", 800, 600, "#141026"),
    layers: [layer("background", "Fondo", { width: 800, height: 600, color: "#141026" })],
  });
  const p2 = await writeQroma("02-guia.qroma", {
    ...blank("Guía práctica 02", 800, 600, "#faf3e6"),
    layers: [layer("background", "Fondo", { width: 800, height: 600, color: "#faf3e6" })],
  });
  const badPath = info.outputPath("03-dañado.qroma");
  await writeFile(badPath, new Uint8Array([1, 2, 3, 4]));

  await page.goto("/editor/");
  await expect(page.getByRole("button", { name: "Importar .qroma" })).toBeVisible();

  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Importar .qroma" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles([p1, p2, badPath]);

  const batchDialog = page.getByRole("dialog", { name: "Importar archivos .qroma" });
  await expect(batchDialog).toBeVisible();
  await expect(batchDialog).toContainText("03-dañado.qroma");
  await expect(batchDialog.getByLabel("Nombre de la serie")).toHaveValue("Guía práctica");
  await batchDialog.getByRole("button", { name: "Importar 2 diseños" }).click();
  await expect(batchDialog).toBeHidden();

  await page.getByRole("button", { name: "Tarjetas" }).click();
  const seriesCard = page.locator(".library-series-block", { hasText: "Guía práctica" });
  await expect(seriesCard).toBeVisible();
  await expect(seriesCard).toContainText("2 láminas");

  // Abre una lámina de la serie y usa SeriesDialog para quitarla de la serie.
  await seriesCard.getByRole("button", { name: "Vista previa de Guía práctica 02" }).click();
  await page.getByRole("button", { name: "Serie", exact: true }).click();
  const seriesDialog = page.getByRole("dialog", { name: "Serie de láminas" });
  await expect(seriesDialog).toBeVisible();
  await seriesDialog.getByRole("button", { name: "Quitar de la serie" }).click();
  await expect(seriesDialog).toBeHidden();
  await expect(seriesCard).toContainText("1 lámina");
});

test("duplicar una plantilla guardada sin serie agrupa ambas láminas automáticamente", async ({ page }) => {
  const starter: TemplateDocument = {
    ...blank("Carrusel Tip 01", 800, 600, "#141026"),
    id: "punto-5-original",
    revision: 1,
    layers: [
      layer("background", "Fondo", { width: 800, height: 600, color: "#141026" }),
      layer("text", "Título", { x: 80, y: 200, width: 640, height: 120, text: "Tip 1", ink: "#faf3e6", fontSize: 64, bold: true }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Carrusel Tip 01" }).click();
  await page.getByRole("dialog", { name: "Carrusel Tip 01" }).getByRole("button", { name: "Editar plantilla" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Carrusel Tip 01");

  await page.getByRole("button", { name: "Duplicar como nueva lámina" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Carrusel Tip 02");
  await saveCurrentTemplate(page);

  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("button", { name: "Biblioteca" }).click();
  const group = page.locator(".library-series-block", { hasText: "Carrusel Tip" });
  await expect(group).toBeVisible();
  await expect(group).toContainText("2 láminas");
});

test("el inspector permite ajustar radio fijo en px (cornerRadius) y notas del orador persistidas en IndexedDB", async ({ page }) => {
  const starter: TemplateDocument = {
    ...blank("Demo Esquinas y Notas", 1280, 720, "#0c192c"),
    id: "bloque-2-editor-test",
    revision: 1,
    layers: [
      layer("background", "Fondo", { width: 1280, height: 720, color: "#0c192c" }),
      layer("graphic", "Tarjeta", { x: 100, y: 100, width: 420, height: 220, style: "plain", color: "#142640" }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Esquinas y Notas" }).click();
  await page.getByRole("dialog", { name: "Demo Esquinas y Notas" }).getByRole("button", { name: "Editar plantilla" }).click();
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Demo Esquinas y Notas");

  // Selecciona la tarjeta rectangular y cambia de porcentaje proporcional a radio fijo en px.
  await page.getByRole("button", { name: "Tarjeta", exact: true }).click();
  const modeSelect = page.getByLabel("Modo de esquinas");
  await expect(modeSelect).toHaveValue("percent");
  await modeSelect.selectOption("px");
  const radiusRange = page.getByLabel("Radio de esquina");
  await expect(radiusRange).toBeVisible();
  await radiusRange.fill("18");
  await expect(radiusRange).toHaveValue("18");

  // Abre Notas del orador, captura un guion multilínea y guarda la plantilla.
  const notesDetails = page.locator("details.section", { hasText: "Notas del orador" });
  await notesDetails.locator("summary").click();
  const notesArea = notesDetails.getByLabel("Notas del orador");
  const scriptText = "Abrir con el contexto.\nDestacar 5 módulos.";
  await notesArea.fill(scriptText);
  await expect(notesDetails.locator("summary")).toContainText("pal.");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  // Recarga, reabre y confirma que tanto cornerRadius como notes persistieron en el documento.
  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Esquinas y Notas" }).click();
  await page.getByRole("dialog", { name: "Demo Esquinas y Notas" }).getByRole("button", { name: "Editar plantilla" }).click();
  await page.getByRole("button", { name: "Tarjeta", exact: true }).click();
  await expect(page.getByLabel("Modo de esquinas")).toHaveValue("px");
  await expect(page.getByLabel("Radio de esquina")).toHaveValue("18");
  await expect(page.locator("details.section", { hasText: "Notas del orador" }).getByLabel("Notas del orador")).toHaveValue(scriptText);

  // Abre el panel tras recargar, limpia las notas y verifica que el resumen vuelve a "Sin notas".
  const reloadedNotes = page.locator("details.section", { hasText: "Notas del orador" });
  await reloadedNotes.locator("summary").click();
  await reloadedNotes.getByRole("button", { name: "Limpiar notas" }).click();
  await expect(reloadedNotes.locator("summary")).toContainText("Sin notas");
});

test("el inspector permite editar una tabla nativa (encabezados, celdas, filas, alineación y ancho relativo) y persiste en IndexedDB", async ({ page }) => {
  const starter: TemplateDocument = {
    ...blank("Demo Tabla Nativa", 1280, 720, "#f1f5f9"),
    id: "bloque-4-tabla-editor-test",
    revision: 1,
    layers: [
      layer("background", "Fondo", { width: 1280, height: 720, color: "#f1f5f9" }),
      layer("graphic", "Tabla KPI", {
        x: 120,
        y: 120,
        width: 900,
        height: 360,
        style: "table",
        color: "#0f172a",
        design: {
          endColor: "#ffffff",
          trackColor: "#cbd5e1",
          chartLabelColor: "#0f172a",
          chartFontSize: 20,
          cornerRadius: 16,
          tableData: {
            headers: ["Módulo", "Estado"],
            rows: [
              ["Taller", "Activo"],
              ["Almacén", "Activo"],
            ],
            columnWidths: [2, 1],
            columnAligns: ["left", "center"],
            zebra: true,
          },
        },
      }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Tabla Nativa" }).click();
  await page.getByRole("dialog", { name: "Demo Tabla Nativa" }).getByRole("button", { name: "Editar plantilla" }).click();
  await page.getByRole("button", { name: "Tabla KPI", exact: true }).click();

  await expect(page.getByLabel("Encabezado columna 1")).toHaveValue("Módulo");
  await page.getByLabel("Encabezado columna 1").fill("Área");
  await page.getByLabel("Fila 1 columna 2").fill("Producción");
  await page.getByRole("button", { name: "Agregar fila" }).click();
  await expect(page.getByLabel("Fila 3 columna 1")).toBeVisible();
  await page.getByLabel("Fila 3 columna 1").fill("Calidad");
  await page.getByLabel("Alineación columna 2").selectOption("right");
  await page.getByLabel("Negrita columna 1").check();
  await page.getByLabel("Fuente columna 1").selectOption("IBM Plex Mono");
  await page.getByRole("button", { name: "Agregar insignia" }).click();
  await page.getByLabel("Insignia texto 1").fill("Producción");
  await page.getByLabel("Filas alternas (zebra)").uncheck();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  // Recarga y confirma persistencia completa en IndexedDB.
  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Tabla Nativa" }).click();
  await page.getByRole("dialog", { name: "Demo Tabla Nativa" }).getByRole("button", { name: "Editar plantilla" }).click();
  await page.getByRole("button", { name: "Tabla KPI", exact: true }).click();
  await expect(page.getByLabel("Encabezado columna 1")).toHaveValue("Área");
  await expect(page.getByLabel("Fila 1 columna 2")).toHaveValue("Producción");
  await expect(page.getByLabel("Fila 3 columna 1")).toHaveValue("Calidad");
  await expect(page.getByLabel("Alineación columna 2")).toHaveValue("right");
  await expect(page.getByLabel("Negrita columna 1")).toBeChecked();
  await expect(page.getByLabel("Fuente columna 1")).toHaveValue("IBM Plex Mono");
  await expect(page.getByLabel("Insignia texto 1")).toHaveValue("Producción");
  await expect(page.getByLabel("Filas alternas (zebra)")).not.toBeChecked();
});

test("editor recorre rejilla de 12 columnas, tabla multilínea, stackedRows y groupedBar en escala log con persistencia", async ({ page }) => {
  const starter: TemplateDocument = {
    ...blank("Demo Tandas 2 a 5", 1600, 900, "#f8fafc"),
    id: "tandas-2-5-editor-e2e",
    revision: 1,
    layers: [
      layer("background", "Fondo", { width: 1600, height: 900, color: "#f8fafc" }),
      layer("graphic", "Tabla Auto", {
        x: 64,
        y: 64,
        width: 680,
        height: 280,
        style: "table",
        color: "#0f172a",
        font: "Inter Variable",
        design: {
          endColor: "#ffffff",
          trackColor: "#cbd5e1",
          chartLabelColor: "#0f172a",
          chartFontSize: 18,
          tableData: {
            headers: ["Etapa", "Detalle"],
            rows: [["1760", "Inicio"]],
          },
        },
      }),
      layer("graphic", "Apilada Multi", {
        x: 64,
        y: 400,
        width: 680,
        height: 220,
        style: "stackedBar",
        color: "#1b8a7e",
        design: {
          chartValues: [50, 30, 20],
          chartLabels: ["Agro", "Industria", "Servicios"],
          chartShowValues: true,
        },
      }),
      layer("graphic", "Barras Multi", {
        x: 820,
        y: 64,
        width: 700,
        height: 360,
        style: "groupedBar",
        color: "#1b8a7e",
        font: "Inter Variable",
        design: {
          chartSeries: [
            { label: "2020", values: [10, 100, 1000] },
            { label: "2026", values: [20, 200, 5000] },
          ],
          chartLabels: ["A", "B", "C"],
        },
      }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Tandas 2 a 5" }).click();
  await page.getByRole("dialog", { name: "Demo Tandas 2 a 5" }).getByRole("button", { name: "Editar plantilla" }).click();

  // Activa y desactiva la rejilla visual de 12 columnas en la barra inferior.
  const gridButton = page.getByRole("button", { name: "Rejilla de 12 columnas" });
  await expect(gridButton).toBeVisible();
  await gridButton.click();
  await expect(gridButton).toHaveAttribute("aria-pressed", "true");

  // Tabla: activa altura automática, alinea abajo y escribe salto explícito \n.
  await page.getByRole("button", { name: "Tabla Auto", exact: true }).click();
  await page.getByLabel("Altura automática por renglones").check();
  await page.getByLabel("Alineación vertical de celdas").selectOption("bottom");
  await page.getByLabel("Fila 1 columna 2").fill("Línea 1\nLínea 2");

  // stackedBar: filas comparativas y ocultar leyenda.
  await page.getByRole("button", { name: "Apilada Multi", exact: true }).click();
  await page.getByLabel("Filas comparativas de la barra apilada").fill("1800: 74, 10, 16\n2020: 2, 12, 86");
  await expect(page.getByText("Modo multi-fila: siempre horizontal y con leyenda compartida.")).toBeVisible();
  await page.getByLabel("Mostrar leyenda").uncheck();

  // groupedBar: editar series y cambiar a escala logarítmica.
  await page.getByRole("button", { name: "Barras Multi", exact: true }).click();
  await page.getByLabel("Series de la gráfica multi-serie").fill("2020: 1, 10, 100\n2026: 5, 50, 5000");
  await page.getByLabel("Escala de la gráfica").selectOption("log");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  // Recarga y confirma persistencia completa en IndexedDB.
  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Tandas 2 a 5" }).click();
  await page.getByRole("dialog", { name: "Demo Tandas 2 a 5" }).getByRole("button", { name: "Editar plantilla" }).click();

  await page.getByRole("button", { name: "Tabla Auto", exact: true }).click();
  await expect(page.getByLabel("Altura automática por renglones")).toBeChecked();
  await expect(page.getByLabel("Alineación vertical de celdas")).toHaveValue("bottom");
  await expect(page.getByLabel("Fila 1 columna 2")).toHaveValue("Línea 1\nLínea 2");

  await page.getByRole("button", { name: "Apilada Multi", exact: true }).click();
  await expect(page.getByLabel("Filas comparativas de la barra apilada")).toHaveValue("1800: 74, 10, 16\n2020: 2, 12, 86");
  await expect(page.getByLabel("Mostrar leyenda")).not.toBeChecked();

  await page.getByRole("button", { name: "Barras Multi", exact: true }).click();
  await expect(page.getByLabel("Series de la gráfica multi-serie")).toHaveValue("2020: 1, 10, 100\n2026: 5, 50, 5000");
  await expect(page.getByLabel("Escala de la gráfica")).toHaveValue("log");
});

test("editor configura mínimo fijo del eje Y (chartMin) en multiLine, valida límites y persiste en IndexedDB", async ({ page }) => {
  const starter: TemplateDocument = {
    ...blank("Demo ChartMin", 1600, 900, "#f8fafc"),
    id: "chartmin-editor-e2e",
    revision: 1,
    layers: [
      layer("background", "Fondo", { width: 1600, height: 900, color: "#f8fafc" }),
      layer("graphic", "Lineas Horas", {
        x: 120,
        y: 160,
        width: 1120,
        height: 360,
        style: "multiLine",
        color: "#147D75",
        font: "Inter Variable",
        design: {
          chartSeries: [
            { label: "EE. UU.", values: [2964, 2998, 1987, 1828], color: "#13202A" },
            { label: "Alemania", values: [3283, 2934, 2316, 1341], color: "#D94E3B" },
          ],
          chartXValues: [1870, 1900, 1950, 2000],
          chartLabels: ["1870", "1900", "1950", "2000"],
          chartShowGridLabels: true,
          chartSuffix: " h",
        },
      }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo ChartMin" }).click();
  await page.getByRole("dialog", { name: "Demo ChartMin" }).getByRole("button", { name: "Editar plantilla" }).click();

  await page.getByRole("button", { name: "Lineas Horas", exact: true }).click();
  await page.getByLabel("Mínimo fijo del eje Y").check();
  const minInput = page.getByLabel("Valor mínimo del eje Y");
  await expect(minInput).toHaveValue("1341");

  // Un mínimo superior al menor dato (1341) muestra alerta y no sobreescribe el valor válido.
  await minInput.fill("1500");
  await expect(page.getByRole("alert")).toContainText("1341");

  // Al corregir a 1000 se guarda y sobrevive a una recarga completa.
  await minInput.fill("1000");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo ChartMin" }).click();
  await page.getByRole("dialog", { name: "Demo ChartMin" }).getByRole("button", { name: "Editar plantilla" }).click();
  await page.getByRole("button", { name: "Lineas Horas", exact: true }).click();
  await expect(page.getByLabel("Mínimo fijo del eje Y")).toBeChecked();
  await expect(page.getByLabel("Valor mínimo del eje Y")).toHaveValue("1000");
});

test("editor muestra controles exactos en dumbbellChart (2 series) y persiste porcentaje restante en progressRing", async ({ page }) => {
  const starter: TemplateDocument = {
    ...blank("Demo Paquete 4", 1600, 900, "#f8fafc"),
    id: "paquete4-editor-e2e",
    revision: 1,
    layers: [
      layer("background", "Fondo", { width: 1600, height: 900, color: "#f8fafc" }),
      layer("graphic", "Mancuernas Brecha", {
        x: 100,
        y: 140,
        width: 820,
        height: 360,
        style: "dumbbellChart",
        color: "#b83a4b",
        font: "Inter Variable",
        design: {
          chartSeries: [
            { label: "2022", values: [1250, 5400], color: "#264c5e" },
            { label: "2026", values: [1850, 7600], color: "#b83a4b" },
          ],
          chartLabels: ["Junior", "Senior"],
          chartMin: 1000,
          chartShowValues: true,
        },
      }),
      layer("graphic", "Anillo KPI", {
        x: 1020,
        y: 140,
        width: 340,
        height: 340,
        style: "progressRing",
        color: "#264c5e",
        font: "Inter Variable",
        design: {
          progress: 64.2,
          chartDecimals: 1,
          chartPercentSpace: true,
        },
      }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Paquete 4" }).click();
  await page.getByRole("dialog", { name: "Demo Paquete 4" }).getByRole("button", { name: "Editar plantilla" }).click();

  // dumbbellChart expone únicamente sus campos válidos y rechaza 3 series desde el textarea.
  await page.getByRole("button", { name: "Mancuernas Brecha", exact: true }).click();
  await expect(page.getByLabel("Mostrar valores y brecha Δ")).toBeChecked();
  await expect(page.getByLabel("Mínimo fijo del eje Y")).toBeChecked();
  await expect(page.getByLabel("Valor mínimo del eje Y")).toHaveValue("1000");
  await expect(page.getByLabel("Escala de la gráfica")).toHaveCount(0);
  await expect(page.getByLabel("Curvas suaves")).toHaveCount(0);

  const seriesInput = page.getByLabel("Series de la gráfica multi-serie");
  await seriesInput.fill("A: 10, 20\nB: 20, 30\nC: 30, 40");
  await expect(page.getByRole("alert")).toContainText("exactamente 2 series");

  // progressRing activa "Mostrar porcentaje restante" y sobrevive a una recarga completa.
  await page.getByRole("button", { name: "Anillo KPI", exact: true }).click();
  const remCheck = page.getByLabel("Mostrar porcentaje restante");
  await expect(remCheck).not.toBeChecked();
  await remCheck.check();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Paquete 4" }).click();
  await page.getByRole("dialog", { name: "Demo Paquete 4" }).getByRole("button", { name: "Editar plantilla" }).click();
  await page.getByRole("button", { name: "Anillo KPI", exact: true }).click();
  await expect(page.getByLabel("Mostrar porcentaje restante")).toBeChecked();
});

test("Animaciones en el editor: Inspector, vista previa interactiva y exportación GIF/WebM en el navegador", async ({ page }) => {
  const starter = {
    schemaVersion: 1 as const,
    id: "demo-motion-e2e",
    revision: 1,
    name: "Demo Animación",
    width: 640,
    height: 640,
    type: "template" as const,
    source: null,
    createdAt: "2026-12-28T20:00:00.000Z",
    layers: [
      layer("background", "Fondo", { id: "bg-m", width: 640, height: 640, color: "#f8fafc" }),
      layer("badge", "Tarjeta", {
        id: "card-m", x: 60, y: 60, width: 520, height: 110, color: "#1d4ed8", ink: "#ffffff",
        text: "Avance trimestral", fontSize: 34, bold: true,
      }),
      layer("graphic", "Anillo KPI", {
        id: "ring-m", style: "progressRing", x: 180, y: 220, width: 280, height: 280, color: "#2563eb",
        design: { progress: 78, chartCenterSubtext: "meta" },
      }),
    ],
  };

  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  await page.evaluate(async (doc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, starter);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Animación" }).click();
  await page.getByRole("dialog", { name: "Demo Animación" }).getByRole("button", { name: "Editar plantilla" }).click();

  // En un diseño estático no se muestra la barra de vista previa de animación.
  await expect(page.getByRole("region", { name: "Vista previa de animación" })).toHaveCount(0);

  // Configura `fadeUp` en la tarjeta desde la sección Animación del Inspector.
  await page.getByRole("button", { name: "Tarjeta", exact: true }).click();
  await page.locator("summary", { hasText: /^Animación$/ }).click();
  await page.getByLabel("Entrada de animación").selectOption("fadeUp");

  // Configura `popScale` + `dataReveal` + paso 2 en `progressRing`.
  await page.getByRole("button", { name: "Anillo KPI", exact: true }).click();
  await page.locator("summary", { hasText: /^Animación$/ }).click();
  await page.getByLabel("Entrada de animación").selectOption("popScale");
  await page.getByLabel("Revelar datos desde cero").check();
  await page.getByLabel("Orden en secuencia").fill("2");

  // Aparece la barra de vista previa y permite inspeccionar el inicio y el final.
  const previewBar = page.getByRole("region", { name: "Vista previa de animación" });
  await expect(previewBar).toBeVisible();
  await previewBar.getByRole("button", { name: "Reproducir animación" }).click();
  await expect(previewBar.getByRole("button", { name: "Detener y volver a editar" })).toBeVisible();
  await previewBar.getByRole("button", { name: "Detener y volver a editar" }).click();

  // Abre Vista previa -> WebM / GIF y exporta GIF y WebM reales en Chromium.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const motionDialog = page.getByRole("dialog", { name: "Exportar animación" });
  await expect(motionDialog).toBeVisible();

  // 1) Exporta GIF y comprueba cabecera GIF89a + trailer 0x3B.
  await motionDialog.getByRole("button", { name: "GIF", exact: true }).click();
  const [gifDownload] = await Promise.all([
    page.waitForEvent("download"),
    motionDialog.getByRole("button", { name: "Descargar GIF" }).click(),
  ]);
  expect(gifDownload.suggestedFilename()).toBe("demo-animacion.gif");
  const gifPath = await gifDownload.path();
  const gifBytes = await readFile(gifPath!);
  expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
  expect(gifBytes[gifBytes.length - 1]).toBe(0x3b);

  // 2) Reabre WebM / GIF y exporta WebM real por WebCodecs verificando firma EBML `1A 45 DF A3`.
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const webmDialog = page.getByRole("dialog", { name: "Exportar animación" });
  await webmDialog.getByRole("button", { name: "WebM", exact: true }).click();
  const [webmDownload] = await Promise.all([
    page.waitForEvent("download"),
    webmDialog.getByRole("button", { name: "Descargar WebM" }).click(),
  ]);
  expect(webmDownload.suggestedFilename()).toBe("demo-animacion.webm");
  const webmPath = await webmDownload.path();
  const webmBytes = await readFile(webmPath!);
  expect([...webmBytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
});

test("Fase 2 · exporta serie completa a WebM y GIF con transiciones y gráficas dataReveal en el navegador", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  const slide1 = {
    ...blank("Portada F2", 640, 640),
    id: "serie-f2-1",
    series: { id: "serie-f2", name: "Serie Animada F2", order: 1 },
    layers: [
      { ...blank("Portada F2", 640, 640).layers[0], color: "#0f172a" },
      layer("text", "Titular", {
        x: 60, y: 240, width: 520, height: 120, ink: "#ffffff",
        text: "Resumen trimestral", fontSize: 44, bold: true, align: "center",
      }),
    ],
  };
  const slide2 = {
    ...blank("Datos F2", 640, 640),
    id: "serie-f2-2",
    series: { id: "serie-f2", name: "Serie Animada F2", order: 2, transition: "push" as const },
    layers: [
      { ...blank("Datos F2", 640, 640).layers[0], color: "#0f172a" },
      layer("graphic", "Dona", {
        style: "donutChart", x: 60, y: 60, width: 260, height: 260, color: "#38bdf8",
        design: { chartValues: [55, 30, 15], chartShowValues: true, chartCenterText: "100%" },
        motion: { dataReveal: true, step: 0 },
      }),
      layer("graphic", "Estrellas", {
        style: "ratingStars", x: 350, y: 150, width: 230, height: 52, color: "#fbbf24",
        design: { segments: 5, progress: 90 },
        motion: { dataReveal: true, step: 1 },
      }),
      layer("graphic", "Hitos", {
        style: "timeline", x: 60, y: 360, width: 520, height: 220, color: "#34d399",
        design: { chartLabelColor: "#e2e8f0" },
        motion: { dataReveal: true, step: 2 },
      }),
    ],
  };

  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const doc of docs) tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [slide1, slide2]);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  // Abre la serie desde la lámina 1 (estática) para verificar que `WebM / GIF` se habilita para toda la serie.
  await page.getByRole("button", { name: "Vista previa de Portada F2" }).click();
  await page.getByRole("dialog", { name: "Portada F2" }).getByRole("button", { name: "Editar plantilla" }).click();

  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const seriesDialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await expect(seriesDialog).toBeVisible();
  await expect(seriesDialog.getByRole("button", { name: "Toda la serie (2)" })).toHaveAttribute("aria-pressed", "true");
  await seriesDialog.getByLabel("Transición entre láminas del video").selectOption("push");
  await seriesDialog.getByLabel("Pausa por lámina en segundos").fill("1.5");

  // 1) Exporta la serie completa a WebM (verificando firma EBML).
  await seriesDialog.getByRole("button", { name: "WebM", exact: true }).click();
  await seriesDialog.getByRole("button", { name: "24 fps", exact: true }).click();
  await seriesDialog.getByRole("button", { name: "720 px", exact: true }).click();
  const [webmDownload] = await Promise.all([
    page.waitForEvent("download"),
    seriesDialog.getByRole("button", { name: "Descargar WebM" }).click(),
  ]);
  expect(webmDownload.suggestedFilename()).toBe("serie-animada-f2.webm");
  const webmBytes = await readFile((await webmDownload.path())!);
  expect([...webmBytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);

  // 2) Reabre y exporta la misma serie a GIF (verificando cabecera GIF89a + trailer 0x3B).
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const gifDialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await gifDialog.getByRole("button", { name: "GIF", exact: true }).click();
  await gifDialog.getByRole("button", { name: "12 fps", exact: true }).click();
  await gifDialog.getByRole("button", { name: "480 px", exact: true }).click();
  const [gifDownload] = await Promise.all([
    page.waitForEvent("download"),
    gifDialog.getByRole("button", { name: "Descargar GIF" }).click(),
  ]);
  expect(gifDownload.suggestedFilename()).toBe("serie-animada-f2.gif");
  const gifBytes = await readFile((await gifDownload.path())!);
  expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
  expect(gifBytes[gifBytes.length - 1]).toBe(0x3b);
});

test("Fase 3 · ajusta ritmo global, pausa final, velocidad por capa y multiplicador al exportar", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  const doc = {
    ...blank("Ritmo F3", 640, 640),
    id: "ritmo-f3-doc",
    layers: [
      { ...blank("Ritmo F3", 640, 640).layers[0], color: "#0f172a" },
      layer("text", "Titular", {
        x: 60, y: 120, width: 520, height: 100, ink: "#ffffff",
        text: "Ritmo configurable", fontSize: 40, bold: true, align: "center",
        motion: { entrance: "fadeUp", step: 1 },
      }),
    ],
  };
  await page.evaluate(async (seed) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(seed);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, doc);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Ritmo F3" }).click();
  await page.getByRole("dialog", { name: "Ritmo F3" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Cambia ritmo global y pausa final en MotionPreviewBar y confirma que la duración cambia en vivo.
  const bar = page.getByRole("region", { name: "Vista previa de animación" });
  await expect(bar).toBeVisible();
  const readout = bar.locator(".motion-time-readout");
  const initialReadout = await readout.textContent();

  await bar.getByLabel("Ritmo global de animación").selectOption("0.75");
  const holdInput = bar.getByLabel("Pausa final en segundos");
  await holdInput.fill("3.2");
  await holdInput.press("Enter");
  await expect(readout).not.toHaveText(initialReadout ?? "");
  const slowerReadout = await readout.textContent();

  // Deshacer restaura la pausa anterior y Rehacer vuelve a aplicarla.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(holdInput).toHaveValue("1.8");
  await page.getByRole("button", { name: "Rehacer" }).click();
  await expect(readout).toHaveText(slowerReadout ?? "");

  // 2) Ajusta la velocidad propia de la capa en MotionFields (Inspector).
  await page.getByRole("button", { name: "Titular", exact: true }).click();
  const layerSpeedSlider = page.getByRole("slider", { name: "Velocidad de la capa" });
  await expect(layerSpeedSlider).toBeVisible();
  await layerSpeedSlider.fill("0.5");
  await expect(readout).not.toHaveText(slowerReadout ?? "");

  // 3) Abre Exportar animación y comprueba que el multiplicador de ritmo actualiza la duración y exporta GIF.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const dialog = page.getByRole("dialog", { name: "Exportar animación" });
  await dialog.getByRole("button", { name: "GIF", exact: true }).click();
  const summary = dialog.locator(".export-motion-summary");
  const beforeSummary = await summary.textContent();
  await dialog.getByRole("group", { name: "Multiplicador de ritmo al exportar" })
    .getByRole("button", { name: "1.5×", exact: true }).click();
  await expect(summary).not.toHaveText(beforeSummary ?? "");
  const [gifDownload] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Descargar GIF" }).click(),
  ]);
  const gifBytes = await readFile((await gifDownload.path())!);
  expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
  expect(gifBytes[gifBytes.length - 1]).toBe(0x3b);
});

test("Fase 4 · tabla fila por fila, entradas direccionales y aplicar ritmo a toda la serie", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  const s1 = {
    ...blank("Tabla F4", 640, 640),
    id: "f4-slide-1",
    revision: 1,
    series: { id: "serie-f4", name: "Serie F4", order: 1, autoAdvanceSeconds: 4 },
    layers: [
      { ...blank("Tabla F4", 640, 640).layers[0], color: "#0f172a" },
      layer("badge", "Etiqueta", {
        x: 48, y: 48, width: 260, height: 64, color: "#2563eb", ink: "#ffffff",
        text: "Comparativa", fontSize: 24, bold: true, align: "center",
        motion: { entrance: "fadeLeft", step: 0 },
      }),
      layer("graphic", "Tabla", {
        style: "table", x: 48, y: 144, width: 544, height: 320, color: "#162033", ink: "#f8fafc",
        design: {
          tableData: {
            headers: ["Métrica", "Valor"],
            rows: [["Días", "14"], ["Pico PC", "697"], ["Reembolso", "100 %"]],
            highlightRow: 1,
          },
        },
        motion: { entrance: "fadeDown", dataReveal: true, step: 1 },
      }),
    ],
  };
  const s2 = {
    ...blank("Cierre F4", 640, 640),
    id: "f4-slide-2",
    revision: 1,
    series: { id: "serie-f4", name: "Serie F4", order: 2, transition: "fade" as const, autoAdvanceSeconds: 4 },
    layers: [
      { ...blank("Cierre F4", 640, 640).layers[0], color: "#0f172a" },
      layer("text", "Fin", {
        x: 60, y: 260, width: 520, height: 100, ink: "#ffffff",
        text: "Resumen final", fontSize: 40, bold: true, align: "center",
        motion: { entrance: "fadeRight", step: 0 },
      }),
    ],
  };
  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const doc of docs) tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [s1, s2]);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Tabla F4" }).click();
  await page.getByRole("dialog", { name: "Tabla F4" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Cambia el ritmo global y lo aplica a toda la serie desde MotionPreviewBar.
  const bar = page.getByRole("region", { name: "Vista previa de animación" });
  await bar.getByLabel("Ritmo global de animación").selectOption("0.75");
  await bar.getByRole("button", { name: "A toda la serie (2)" }).click();
  await expect(page.locator(".toast")).toContainText("Ritmo aplicado a las 2 láminas");

  // Comprueba que la lámina hermana quedó actualizada en IndexedDB con el mismo ritmo.
  const siblingMotion = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rec = await new Promise<TemplateDocument>((resolve, reject) => {
      const req = db.transaction(["documents"], "readonly").objectStore("documents").get("f4-slide-2");
      req.onsuccess = () => resolve(req.result as TemplateDocument);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec.motion;
  });
  expect(siblingMotion).toEqual({ speed: 0.75 });

  // 2) En Exportar serie animada, el multiplicador 1.25× acorta los 8.0 s heredados a 6.4 s y genera GIF válido.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const dialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await dialog.getByRole("button", { name: "GIF", exact: true }).click();
  const summary = dialog.locator(".export-motion-summary");
  await expect(summary).toContainText("8.0 s");
  await dialog.getByRole("group", { name: "Multiplicador de ritmo al exportar" })
    .getByRole("button", { name: "1.25×", exact: true }).click();
  await expect(summary).toContainText("6.4 s");
  const [gifDownload] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Descargar GIF" }).click(),
  ]);
  const gifBytes = await readFile((await gifDownload.path())!);
  expect(gifBytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
  expect(gifBytes[gifBytes.length - 1]).toBe(0x3b);
});

test("Fase 5 · countUp KPI, animaciones de salida, vista previa continua de serie y exportación MP4", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  const s1 = {
    ...blank("KPI F5", 640, 640),
    id: "f5-slide-1",
    revision: 1,
    series: { id: "serie-f5", name: "Serie F5", order: 1, autoAdvanceSeconds: 3 },
    layers: [
      { ...blank("KPI F5", 640, 640).layers[0], color: "#0f172a" },
      layer("text", "Cifra KPI", {
        x: 60, y: 180, width: 520, height: 140, ink: "#38bdf8",
        text: "$200 M", fontSize: 72, bold: true, align: "center",
        motion: { entrance: "fadeUp", countUp: true, exit: "fadeDown", step: 0 },
      }),
    ],
  };
  const s2 = {
    ...blank("Cierre F5", 640, 640),
    id: "f5-slide-2",
    revision: 1,
    series: { id: "serie-f5", name: "Serie F5", order: 2, transition: "push" as const, autoAdvanceSeconds: 2.5 },
    layers: [
      { ...blank("Cierre F5", 640, 640).layers[0], color: "#111827" },
      layer("badge", "Meta", {
        x: 90, y: 240, width: 460, height: 120, color: "#2563eb", ink: "#ffffff",
        text: "+85 % entrega", fontSize: 36, bold: true, align: "center",
        motion: { entrance: "popScale", countUp: true, exit: "fade", step: 0 },
      }),
    ],
  };
  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const doc of docs) tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [s1, s2]);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de KPI F5" }).click();
  await page.getByRole("dialog", { name: "KPI F5" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Verifica en el Inspector los controles de countUp y salida y cambia la salida a popScale.
  await page.getByRole("button", { name: "Cifra KPI", exact: true }).click();
  const countUpCheckbox = page.getByRole("checkbox", { name: "Contar cifras desde cero" });
  const exitSelect = page.getByLabel("Salida de animación");
  await expect(countUpCheckbox).toBeChecked();
  await expect(exitSelect).toHaveValue("fadeDown");
  await exitSelect.selectOption("popScale");
  await expect(exitSelect).toHaveValue("popScale");

  // 2) Abre Vista previa y prueba el reproductor continuo de la serie completa.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  const previewDialog = page.getByRole("dialog", { name: "Vista previa" });
  await previewDialog.getByRole("button", { name: "Reproducir serie (2)" }).click();

  const player = previewDialog.getByRole("region", { name: "Reproductor continuo de la serie" });
  await expect(player).toBeVisible();
  await expect(player).toContainText("Lámina 1 de 2");
  await expect(player.locator("canvas")).toBeVisible();

  // Salta a la lámina 2, cambia transición y ritmo en vivo, y alterna Play/Pausa.
  await player.getByRole("group", { name: "Saltar a lámina de la serie" })
    .getByRole("button", { name: "2", exact: true }).click();
  await expect(player).toContainText("Lámina 2 de 2");
  await player.getByLabel("Transición en vista previa de serie").selectOption("wipe");
  await player.getByLabel("Ritmo en vista previa de serie").selectOption("1.25");
  await player.getByRole("button", { name: "Reproducir serie" }).click();
  await expect(player.getByRole("button", { name: "Pausar" })).toBeVisible();
  await player.getByRole("button", { name: "Pausar" }).click();

  // 3) Abre Video / GIF: MP4 es el formato por defecto en Chromium y produce un MP4 fast-start válido.
  await previewDialog.getByRole("button", { name: "Video / GIF" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await expect(exportDialog.getByRole("button", { name: "MP4", exact: true })).toHaveAttribute("aria-pressed", "true");
  await exportDialog.getByRole("button", { name: "24 fps", exact: true }).click();
  await exportDialog.getByRole("button", { name: "720 px", exact: true }).click();
  const [mp4Download] = await Promise.all([
    page.waitForEvent("download"),
    exportDialog.getByRole("button", { name: "Descargar MP4" }).click(),
  ]);
  expect(mp4Download.suggestedFilename()).toBe("serie-f5.mp4");
  const mp4Bytes = await readFile((await mp4Download.path())!);
  expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
  const moovIdx = mp4Bytes.indexOf(Buffer.from("moov"));
  const mdatIdx = mp4Bytes.indexOf(Buffer.from("mdat"));
  expect(moovIdx).toBeGreaterThan(8);
  expect(mdatIdx).toBeGreaterThan(moovIdx);
});

/** Genera en memoria un archivo WAV PCM de 16 bits válido (48 kHz mono) para probar pistas de audio sin externos. */
function buildTestWavBuffer(seconds = 2): Buffer {
  const sampleRate = 48000;
  const numSamples = Math.round(sampleRate * seconds);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM lineal
  buf.writeUInt16LE(1, 22); // 1 canal (mono)
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

/** Cuenta cuántas cajas ISO BMFF con un código FourCC dado aparecen en un búfer MP4. */
function countFourCc(bytes: Buffer, fourCc: string): number {
  const needle = Buffer.from(fourCc, "ascii");
  let count = 0;
  let offset = 0;
  while (offset !== -1) {
    offset = bytes.indexOf(needle, offset);
    if (offset !== -1) {
      count += 1;
      offset += needle.length;
    }
  }
  return count;
}

test("Fase 6 · coreografía de 1 clic, animación en lote y exportación MP4 con pista de audio", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  const doc = {
    ...blank("Demo Fase 6", 640, 640),
    id: "f6-slide-1",
    revision: 1,
    layers: [
      { ...blank("Demo Fase 6", 640, 640).layers[0], color: "#0f172a" },
      layer("text", "Cifra KPI", {
        x: 60, y: 140, width: 520, height: 140, ink: "#38bdf8",
        text: "$450 M", fontSize: 72, bold: true, align: "center",
      }),
      layer("text", "Resumen", {
        x: 80, y: 340, width: 480, height: 90, ink: "#e2e8f0",
        text: "Crecimiento anual sostenido", fontSize: 28, align: "center",
      }),
    ],
  };
  await page.evaluate(async (savedDoc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(savedDoc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, doc);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Demo Fase 6" }).click();
  await page.getByRole("dialog", { name: "Demo Fase 6" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Aplica la coreografía de 1 clic «Editorial» con salidas al cierre desde el Inspector.
  await page.locator("summary", { hasText: "Coreografía de animación" }).click();
  await page.getByRole("checkbox", { name: "Incluir salidas al cierre" }).check();
  await page.getByRole("group", { name: "Presets de coreografía" })
    .getByRole("button", { name: "Editorial", exact: true }).click();

  // Comprueba que la cifra KPI recibió countUp y salida automática.
  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Cifra KPI", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Contar cifras desde cero" })).toBeChecked();
  await expect(page.getByLabel("Salida de animación")).not.toHaveValue("none");

  // 2) Selecciona ambas capas con Mayús y edita su salida y escalonamiento en lote.
  await layers.getByRole("button", { name: "Resumen", exact: true }).click({ modifiers: ["Shift"] });
  await expect(page.getByRole("heading", { name: "Animación en lote" })).toBeVisible();
  await page.getByLabel("Salida en lote").selectOption("fade");
  await page.getByRole("button", { name: "Escalonar", exact: true }).click();

  await layers.getByRole("button", { name: "Resumen", exact: true }).click();
  await expect(page.getByLabel("Salida de animación")).toHaveValue("fade");

  // 3) Exporta a MP4 adjuntando una pista WAV generada en memoria y verifica doble pista (video + audio).
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("button", { name: "Video / GIF" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Exportar animación" });
  await expect(exportDialog.getByRole("button", { name: "MP4", exact: true })).toHaveAttribute("aria-pressed", "true");

  await exportDialog.getByLabel("Seleccionar archivo de audio").setInputFiles({
    name: "fondo.wav",
    mimeType: "audio/wav",
    buffer: buildTestWavBuffer(2),
  });
  await expect(exportDialog).toContainText("fondo.wav");
  await expect(exportDialog).toContainText("48 kHz estéreo");

  await exportDialog.getByRole("button", { name: "24 fps", exact: true }).click();
  await exportDialog.getByRole("button", { name: "720 px", exact: true }).click();
  const [mp4Download] = await Promise.all([
    page.waitForEvent("download"),
    exportDialog.getByRole("button", { name: "Descargar MP4" }).click(),
  ]);
  const mp4Bytes = await readFile((await mp4Download.path())!);
  expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
  const moovIdx = mp4Bytes.indexOf(Buffer.from("moov"));
  const mdatIdx = mp4Bytes.indexOf(Buffer.from("mdat"));
  expect(moovIdx).toBeGreaterThan(8);
  expect(mdatIdx).toBeGreaterThan(moovIdx);
  // Pista 1 de video (vide) + pista 2 de audio AAC-LC (soun + mp4a + esds) incrustadas en el MP4 fast-start.
  expect(countFourCc(mp4Bytes, "trak")).toBeGreaterThanOrEqual(2);
  expect(mp4Bytes.includes(Buffer.from("vide"))).toBe(true);
  expect(mp4Bytes.includes(Buffer.from("soun"))).toBe(true);
  expect(mp4Bytes.includes(Buffer.from("mp4a"))).toBe(true);
  expect(mp4Bytes.includes(Buffer.from("esds"))).toBe(true);
});

test("Fase 7 · tipografía cinética textReveal, cámara Ken Burns, fondo vivo y transiciones slideUp/zoom", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();
  const s1 = {
    ...blank("Editorial F7", 640, 640),
    id: "f7-slide-1",
    revision: 1,
    series: { id: "serie-f7", name: "Serie F7", order: 1, autoAdvanceSeconds: 2.5 },
    layers: [
      {
        ...blank("Editorial F7", 640, 640).layers[0],
        color: "#0b1120",
        style: "backgroundAurora" as const,
        design: { middleColor: "#1d4ed8", endColor: "#f43f5e", angle: 45, balance: 55 },
      },
      layer("text", "Titular F7", {
        x: 40, y: 40, width: 560, height: 110, ink: "#f8fafc",
        text: "Diseño vivo en movimiento", fontSize: 46, bold: true, align: "left",
      }),
      layer("photo", "Hero F7", {
        x: 40, y: 200, width: 560, height: 360, assetId: "studio-laptop",
        fit: "cover", style: "photoRounded", design: { cornerRadius: 20 },
      }),
    ],
  };
  const s2 = {
    ...blank("Cierre F7", 640, 640),
    id: "f7-slide-2",
    revision: 1,
    series: { id: "serie-f7", name: "Serie F7", order: 2, transition: "slideUp" as const, autoAdvanceSeconds: 2 },
    layers: [
      { ...blank("Cierre F7", 640, 640).layers[0], color: "#111827" },
      layer("text", "Final F7", {
        x: 40, y: 240, width: 560, height: 100, ink: "#34d399",
        text: "Transición Reels y Zoom", fontSize: 40, bold: true, align: "center",
        motion: { textReveal: "lines" as const },
      }),
    ],
  };
  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const d of docs) tx.objectStore("documents").put(d);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [s1, s2]);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Editorial F7" }).click();
  await page.getByRole("dialog", { name: "Editorial F7" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Activa Fondo vivo en Coreografía de animación: incluso sin capas animadas, aparece MotionPreviewBar.
  await page.locator("summary", { hasText: "Coreografía de animación" }).click();
  const ambientSelect = page.getByLabel("Fondo vivo");
  await expect(ambientSelect).toBeVisible();
  await ambientSelect.selectOption("drift");
  await expect(page.getByRole("region", { name: "Vista previa de animación" })).toBeVisible();

  // 2) Configura textReveal en el titular y camera Ken Burns en la foto desde el Inspector.
  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Titular F7", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Revelado de texto").selectOption("words");
  await expect(page.getByLabel("Revelado de texto")).toHaveValue("words");

  await layers.getByRole("button", { name: "Hero F7", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Cámara en foto").selectOption("zoomIn");
  await expect(page.getByLabel("Cámara en foto")).toHaveValue("zoomIn");

  // 3) En Vista previa continua prueba transiciones slideUp y zoom y exporta la serie a MP4 fast-start.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  const previewDialog = page.getByRole("dialog", { name: "Vista previa" });
  await previewDialog.getByRole("button", { name: "Reproducir serie (2)" }).click();
  const player = previewDialog.getByRole("region", { name: "Reproductor continuo de la serie" });
  await player.getByLabel("Transición en vista previa de serie").selectOption("slideUp");
  await player.getByLabel("Transición en vista previa de serie").selectOption("zoom");

  await previewDialog.getByRole("button", { name: "Video / GIF" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await exportDialog.getByLabel("Transición entre láminas del video").selectOption("slideUp");
  await exportDialog.getByRole("button", { name: "24 fps", exact: true }).click();
  await exportDialog.getByRole("button", { name: "720 px", exact: true }).click();
  const [mp4Download] = await Promise.all([
    page.waitForEvent("download"),
    exportDialog.getByRole("button", { name: "Descargar MP4" }).click(),
  ]);
  const mp4Bytes = await readFile((await mp4Download.path())!);
  expect(mp4Bytes.subarray(4, 8).toString("ascii")).toBe("ftyp");
  expect(mp4Bytes.indexOf(Buffer.from("moov"))).toBeLessThan(mp4Bytes.indexOf(Buffer.from("mdat")));
});

test("Fase 7.1: selecciona maskUp, typewriter, panUp, bounceIn, spinSlow, flow y fadeBlack en el Editor", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();

  const s1 = {
    ...blank("Editorial F7.1", 640, 640),
    id: "f71-slide-1",
    revision: 1,
    series: { id: "serie-f71", name: "Serie F7.1", order: 1, transition: "fade" as const, autoAdvanceSeconds: 2 },
    layers: [
      { ...blank("Editorial F7.1", 640, 640).layers[0], style: "backgroundAurora" as const, color: "#0b1120", design: { middleColor: "#1d4ed8", endColor: "#e11d48", angle: 45, balance: 55 } },
      layer("text", "Titular F71", {
        x: 40, y: 60, width: 560, height: 140, ink: "#ffffff",
        text: "Cortina editorial\nen dos líneas", fontSize: 44, bold: true,
      }),
      layer("photo", "Foto F71", {
        x: 40, y: 240, width: 260, height: 320, assetId: "studio-laptop", fit: "cover",
      }),
      layer("graphic", "Sello F71", {
        x: 380, y: 260, width: 160, height: 160, style: "waxSeal", color: "#f59e0b",
      }),
    ],
  };
  const s2 = {
    ...blank("Cierre F7.1", 640, 640),
    id: "f71-slide-2",
    revision: 1,
    series: { id: "serie-f71", name: "Serie F7.1", order: 2, transition: "fadeBlack" as const, autoAdvanceSeconds: 2 },
    layers: [
      { ...blank("Cierre F7.1", 640, 640).layers[0], color: "#0f172a" },
      layer("text", "Final F71", {
        x: 40, y: 240, width: 560, height: 100, ink: "#fbbf24",
        text: "Fundido a negro", fontSize: 40, bold: true, align: "center",
        motion: { textReveal: "typewriter" as const },
      }),
    ],
  };
  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const d of docs) tx.objectStore("documents").put(d);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [s1, s2]);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Editorial F7.1" }).click();
  await page.getByRole("dialog", { name: "Editorial F7.1" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Fondo vivo `flow` desde Coreografía de animación.
  await page.locator("summary", { hasText: "Coreografía de animación" }).click();
  await page.getByLabel("Fondo vivo").selectOption("flow");
  await expect(page.getByLabel("Fondo vivo")).toHaveValue("flow");

  // 2) Titular con `maskUp` y `wipeLeft`, foto con `panUp`, sello con `tiltIn` + `spinSlow` + `tiltOut`.
  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Titular F71", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Entrada").selectOption("wipeLeft");
  await page.getByLabel("Revelado de texto").selectOption("maskUp");
  await expect(page.getByLabel("Revelado de texto")).toHaveValue("maskUp");

  await layers.getByRole("button", { name: "Foto F71", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Cámara en foto").selectOption("panUp");
  await expect(page.getByLabel("Cámara en foto")).toHaveValue("panUp");

  await layers.getByRole("button", { name: "Sello F71", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Entrada").selectOption("tiltIn");
  await page.getByLabel("Movimiento continuo").selectOption("spinSlow");
  await page.getByLabel("Salida de animación").selectOption("tiltOut");
  await expect(page.getByLabel("Movimiento continuo")).toHaveValue("spinSlow");

  // 3) En Vista previa continua prueba las 3 transiciones nuevas: slideDown, zoomOut y fadeBlack.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  const previewDialog = page.getByRole("dialog", { name: "Vista previa" });
  await previewDialog.getByRole("button", { name: "Reproducir serie (2)" }).click();
  const player = previewDialog.getByRole("region", { name: "Reproductor continuo de la serie" });
  const trSelect = player.getByLabel("Transición en vista previa de serie");
  await trSelect.selectOption("slideDown");
  await trSelect.selectOption("zoomOut");
  await trSelect.selectOption("fadeBlack");
  await expect(trSelect).toHaveValue("fadeBlack");
});

test("Fase 7.2: selecciona blurIn, wipeUp, nudge, marquee exclusivo de textMarquee y entradaAudio en el Editor", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();

  const doc = {
    ...blank("Editorial F7.2", 640, 640),
    id: "f72-doc-1",
    revision: 1,
    layers: [
      { ...blank("Editorial F7.2", 640, 640).layers[0], color: "#0b1120" },
      layer("text", "Banda F72", {
        x: 0, y: 40, width: 640, height: 64, style: "textMarquee", ink: "#38bdf8",
        text: "QROMA STUDIO · FASE 7.2", fontSize: 32, bold: true,
      }),
      layer("text", "Titular F72", {
        x: 40, y: 180, width: 560, height: 120, ink: "#ffffff",
        text: "Enfoque cinematográfico", fontSize: 44, bold: true,
      }),
      layer("badge", "CTA F72", {
        x: 160, y: 420, width: 320, height: 72, color: "#fbbf24", ink: "#0b1120",
        text: "Probar ahora", fontSize: 28, bold: true,
      }),
    ],
  };
  await page.evaluate(async (savedDoc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(savedDoc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, doc);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Editorial F7.2" }).click();
  await page.getByRole("dialog", { name: "Editorial F7.2" }).getByRole("button", { name: "Editar plantilla" }).click();

  const layers = page.getByRole("complementary", { name: "Capas" });
  // 1) En `textMarquee`, el selector Movimiento continuo ofrece `marquee` (Cinta continua).
  await layers.getByRole("button", { name: "Banda F72", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Movimiento continuo").selectOption("marquee");
  await expect(page.getByLabel("Movimiento continuo")).toHaveValue("marquee");

  // 2) En texto normal, `blurIn` y `blurOut` están disponibles, pero `marquee` NO aparece.
  await layers.getByRole("button", { name: "Titular F72", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Entrada").selectOption("blurIn");
  await page.getByLabel("Salida de animación").selectOption("blurOut");
  await expect(page.getByLabel("Movimiento continuo").locator('option[value="marquee"]')).toHaveCount(0);

  // 3) En CTA, `wipeUp` + `nudge`.
  await layers.getByRole("button", { name: "CTA F72", exact: true }).click();
  await page.getByText("Animación", { exact: true }).click();
  await page.getByLabel("Entrada").selectOption("wipeUp");
  await page.getByLabel("Movimiento continuo").selectOption("nudge");
  await expect(page.getByLabel("Movimiento continuo")).toHaveValue("nudge");
});

test("Fase 8 Lote 1: mini línea de tiempo plegable, selección por fila, arrastre de step y Deshacer", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();

  const doc = {
    ...blank("Timeline F8", 640, 640),
    id: "f8-timeline-doc",
    revision: 1,
    layers: [
      { ...blank("Timeline F8", 640, 640).layers[0], color: "#0b1120" },
      layer("text", "Titular F8", {
        x: 40, y: 120, width: 560, height: 100, ink: "#ffffff",
        text: "Línea de tiempo", fontSize: 44, bold: true,
        motion: { entrance: "fadeUp", step: 0 },
      }),
      layer("badge", "CTA F8", {
        x: 160, y: 380, width: 320, height: 72, color: "#fbbf24", ink: "#0b1120",
        text: "Botón F8", fontSize: 28, bold: true,
        motion: { entrance: "zoomIn", exit: "zoomOut", step: 1 },
      }),
    ],
  };
  await page.evaluate(async (savedDoc) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(savedDoc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, doc);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Timeline F8" }).click();
  await page.getByRole("dialog", { name: "Timeline F8" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Plegada por defecto.
  await expect(page.getByRole("region", { name: "Línea de tiempo por capa" })).toHaveCount(0);
  await page.getByRole("button", { name: "Línea de tiempo" }).click();
  const drawer = page.getByRole("region", { name: "Línea de tiempo por capa" });
  await expect(drawer).toBeVisible();

  // 2) Clic en la fila "CTA F8" la selecciona en el lienzo/inspector.
  await drawer.getByRole("button", { name: /CTA F8/ }).click();
  await expect(drawer.locator(".motion-timeline-row.is-selected")).toContainText("CTA F8");

  // 3) Arrastrar su barra hacia la derecha incrementa `step` (P1 -> P>1) y Deshacer lo revierte en 1 paso.
  const ctaBar = drawer.locator(".motion-timeline-row.is-selected .motion-bar-entrance");
  const box = await ctaBar.boundingBox();
  if (!box) throw Error("No se encontró la barra de CTA F8 en la línea de tiempo.");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();

  await expect(drawer.locator(".motion-timeline-row.is-selected .motion-timeline-step-pill")).not.toHaveText("P1");
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(drawer.locator(".motion-timeline-row.is-selected .motion-timeline-step-pill")).toHaveText("P1");
});

test("Fase 8 Lote 3: atajos rápidos de exportación (Reels, WhatsApp, GIF) y música previa en SeriesPreviewPlayer", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();

  const s1 = {
    ...blank("Serie F8 L3 · 1", 640, 640),
    id: "f8-l3-s1",
    revision: 1,
    series: { id: "serie-f8-l3", name: "Serie F8 L3", order: 1, autoAdvanceSeconds: 2 },
    layers: [
      { ...blank("Serie F8 L3 · 1", 640, 640).layers[0], color: "#0b1120" },
      layer("text", "T1", { x: 40, y: 240, width: 560, height: 100, ink: "#ffffff", text: "Lámina uno", fontSize: 40, bold: true, motion: { entrance: "fadeUp" } }),
    ],
  };
  const s2 = {
    ...blank("Serie F8 L3 · 2", 640, 640),
    id: "f8-l3-s2",
    revision: 1,
    series: { id: "serie-f8-l3", name: "Serie F8 L3", order: 2, transition: "fadeBlack" as const, autoAdvanceSeconds: 2 },
    layers: [
      { ...blank("Serie F8 L3 · 2", 640, 640).layers[0], color: "#111c33" },
      layer("text", "T2", { x: 40, y: 240, width: 560, height: 100, ink: "#fbbf24", text: "Lámina dos", fontSize: 40, bold: true, motion: { entrance: "zoomIn" } }),
    ],
  };
  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const d of docs) tx.objectStore("documents").put(d);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, [s1, s2]);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Serie F8 L3 · 1" }).click();
  await page.getByRole("dialog", { name: "Serie F8 L3 · 1" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Vista previa continua con selector de música integrada.
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  const previewDialog = page.getByRole("dialog", { name: "Vista previa" });
  await previewDialog.getByRole("button", { name: "Reproducir serie (2)" }).click();
  const musicSelect = previewDialog.getByLabel("Música en vista previa de serie");
  await musicSelect.selectOption("editorial");
  await expect(musicSelect).toHaveValue("editorial");

  // 2) Diálogo Video / GIF: prueba los 3 atajos rápidos y comprueba su estado activo.
  await previewDialog.getByRole("button", { name: "Video / GIF" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await exportDialog.getByRole("button", { name: "WhatsApp ligero" }).click();
  await expect(exportDialog.getByRole("button", { name: "WhatsApp ligero" })).toHaveAttribute("aria-pressed", "true");
  await expect(exportDialog.getByRole("button", { name: "24 fps", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(exportDialog.getByRole("button", { name: "720 px", exact: true })).toHaveAttribute("aria-pressed", "true");

  await exportDialog.getByRole("button", { name: "GIF compacto" }).click();
  await expect(exportDialog.getByRole("button", { name: "GIF compacto" })).toHaveAttribute("aria-pressed", "true");
  await expect(exportDialog.getByRole("button", { name: "Descargar GIF" })).toBeVisible();

  await exportDialog.getByRole("button", { name: "Reels / TikTok" }).click();
  await expect(exportDialog.getByRole("button", { name: "Reels / TikTok" })).toHaveAttribute("aria-pressed", "true");
  await expect(exportDialog.getByLabel("Música integrada sin copyright")).toBeVisible();
});

test("Fase 8 Lote 4: plantillas animadas en Biblioteca con insignia Animada y Copiar/Pegar animación", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();

  // 1) Verifica que «Lanzamiento Motion» aparece con la insignia Animada en la vista Galería y se abre directo.
  const tile = page.locator("article.gallery-tile", { hasText: "Lanzamiento Motion" });
  await expect(tile).toBeVisible();
  await expect(tile).toContainText("Animada");
  await page.getByRole("button", { name: "Vista previa de Lanzamiento Motion" }).click();
  await page.getByRole("dialog", { name: "Lanzamiento Motion" }).getByRole("button", { name: "Editar plantilla" }).click();

  // 2) Copia la animación de «Producto principal» (wipeUp + zoomPan + zoomOut) y la pega en «Subtítulo oferta».
  const layers = page.getByRole("complementary", { name: "Capas" });
  await layers.getByRole("button", { name: "Producto principal", exact: true }).click();
  await page.getByRole("button", { name: "Copiar", exact: true }).click();

  await layers.getByRole("button", { name: "Subtítulo oferta", exact: true }).click();
  await page.getByRole("button", { name: "Pegar", exact: true }).click();

  // Verifica que heredó `wipeUp` y `zoomOut` adaptando fuera `camera` (sin errores en texto).
  await expect(page.getByLabel("Entrada")).toHaveValue("wipeUp");
  await expect(page.getByLabel("Salida de animación")).toHaveValue("zoomOut");
});

test("Fase 9: carácter del movimiento (feel) con Deshacer y aviso suave de 24 fps en serie larga (> 60 s)", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();
  const seriesId = "serie-f9-larga";
  const slides = Array.from({ length: 10 }, (_, i) => ({
    schemaVersion: 1,
    id: `f9-slide-${i + 1}`,
    revision: 1,
    name: `Serie F9 · ${i + 1}`,
    width: 1080,
    height: 1080,
    type: "template",
    source: null,
    createdAt: `2026-12-30T02:00:0${i}.000Z`,
    series: { id: seriesId, name: "Serie F9 Larga", order: i + 1, autoAdvanceSeconds: 7 },
    layers: [
      { id: `bg-${i}`, name: "Fondo", kind: "background", x: 0, y: 0, width: 1080, height: 1080, rotation: 0, visible: true, locked: false, opacity: 1, color: "#111827", ink: "#ffffff", text: "", fontSize: 40, font: "Arial", bold: false, align: "left", assetId: null, maskId: null, fit: "contain", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [], style: "plain" },
      { id: `tx-${i}`, name: "Titular", kind: "text", x: 80, y: 420, width: 920, height: 140, rotation: 0, visible: true, locked: false, opacity: 1, color: "#111827", ink: "#ffffff", text: `Lámina ${i + 1}`, fontSize: 64, font: "Inter Variable", bold: true, align: "center", assetId: null, maskId: null, fit: "contain", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [], style: "plain", motion: { entrance: "popScale", step: 0 } },
    ],
  }));

  await page.evaluate(async (docs) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("qroma-studio", 4);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      for (const d of docs) tx.objectStore("documents").put(d);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, slides);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Serie F9 · 1", exact: true }).click();
  await page.getByRole("dialog", { name: "Serie F9 · 1", exact: true }).getByRole("button", { name: "Editar plantilla" }).click();

  // 1) Cambia el carácter de movimiento (`feel`) desde Coreografía de animación y comprueba Deshacer.
  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await inspector.locator("details.choreography-section summary").click();
  const feelSelect = inspector.getByLabel("Carácter del movimiento");
  await expect(feelSelect).toHaveValue("suave");
  await feelSelect.selectOption("elastico");
  await expect(feelSelect).toHaveValue("elastico");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(feelSelect).toHaveValue("suave");

  // 2) Abre Video / GIF: 10 × 7 s = 70 s (2,100 cuadros @ 30 fps) NO bloquea y ofrece el botón «Usar 24 fps».
  await page.getByRole("button", { name: "Vista previa", exact: true }).click();
  await page.getByRole("dialog", { name: "Vista previa" }).getByRole("button", { name: "Video / GIF" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Exportar serie animada" });
  await expect(exportDialog.getByText(/Video largo/i)).toBeVisible();
  const btn24 = exportDialog.getByRole("button", { name: /Usar 24 fps/i });
  await expect(btn24).toBeVisible();
  await btn24.click();
  await expect(exportDialog.getByRole("button", { name: "24 fps", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(exportDialog.getByRole("button", { name: /Descargar (MP4|WebM)/i })).toBeEnabled();
});

test("Fase 10: control de pausa de lectura y botón «Ajustar a lectura» con Deshacer en Coreografía de animación", async ({ page }) => {
  await page.goto("/editor/");
  await page.getByRole("navigation").getByRole("button", { name: "Biblioteca" }).click();

  // Inserta una lámina densa (texto extenso + tabla) con pausa inicial corta (`1.2 s`) en IndexedDB.
  const denseSlide = {
    schemaVersion: 1,
    id: "f10-pace-slide",
    type: "template",
    name: "Lámina F10 Lectura",
    width: 1920,
    height: 1080,
    revision: 1,
    source: null,
    createdAt: "2026-12-30T10:00:00.000Z",
    motion: { holdSeconds: 1.2 },
    layers: [
      { id: "bg-f10", kind: "background", name: "Fondo", x: 0, y: 0, width: 1920, height: 1080, rotation: 0, visible: true, locked: false, opacity: 1, style: "plain", color: "#0f172a", ink: "#ffffff", text: "", font: "Arial", fontSize: 16, bold: false, align: "left", assetId: null, maskId: null, fit: "cover", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [] },
      { id: "t1-f10", kind: "text", name: "Titular", x: 80, y: 90, width: 1500, height: 120, rotation: 0, visible: true, locked: false, opacity: 1, style: "plain", color: "#0f172a", ink: "#f8fafc", text: "Cada revolución tecnológica transforma los oficios existentes y exige formación continua para toda la fuerza laboral moderna.", font: "Inter Variable", fontSize: 38, bold: true, align: "left", assetId: null, maskId: null, fit: "contain", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [], motion: { entrance: "fadeUp", step: 1 } },
      { id: "t2-f10", kind: "text", name: "Cuerpo", x: 80, y: 260, width: 1500, height: 180, rotation: 0, visible: true, locked: false, opacity: 1, style: "plain", color: "#0f172a", ink: "#cbd5e1", text: "Los datos históricos de dos siglos muestran que el empleo migra del campo a la fábrica y después a los servicios, elevando la productividad mientras reduce las horas trabajadas por año en economías avanzadas.", font: "Inter Variable", fontSize: 26, bold: false, align: "left", assetId: null, maskId: null, fit: "contain", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [], motion: { entrance: "fade", step: 2 } },
      { id: "tbl-f10", kind: "graphic", name: "Tabla", x: 80, y: 480, width: 1600, height: 340, rotation: 0, visible: true, locked: false, opacity: 1, style: "table", color: "#1e293b", ink: "#f8fafc", text: "", font: "Inter Variable", fontSize: 18, bold: false, align: "left", assetId: null, maskId: null, fit: "contain", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [], design: { tableData: { headers: ["Ola", "Oficio", "Impacto"], rows: [["Vapor", "Mecánicos", "Producción masiva"], ["Digital", "Analistas", "Software global"]] } }, motion: { entrance: "fade", dataReveal: true, step: 3 } },
      { id: "doodle-f11", kind: "photo", name: "Garabato F11", x: 1480, y: 740, width: 280, height: 280, rotation: 0, visible: true, locked: false, opacity: 1, style: "plain", color: "#ffffff", ink: "#ffffff", text: "", font: "Arial", fontSize: 16, bold: false, align: "left", assetId: "studio-garabato-confundido", maskId: null, fit: "contain", focusX: 0.5, focusY: 0.5, enhanced: false, reflection: false, editable: [] },
    ],
  };

  await page.evaluate(async (doc) => {
    const req = indexedDB.open("qroma-studio", 4);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["documents"], "readwrite");
      tx.objectStore("documents").put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, denseSlide);

  await page.reload();
  await page.getByRole("button", { name: "Tarjetas" }).click();
  await page.getByRole("button", { name: "Vista previa de Lámina F10 Lectura", exact: true }).click();
  await page.getByRole("dialog", { name: "Lámina F10 Lectura", exact: true }).getByRole("button", { name: "Editar plantilla" }).click();

  const inspector = page.getByRole("complementary", { name: "Propiedades" });
  await inspector.locator("details.choreography-section summary").click();

  const holdInput = inspector.getByLabel("Pausa de lectura en segundos");
  await expect(holdInput).toHaveValue("1.2");

  // El botón «Ajustar a lectura» aparece y aplica la pausa sugerida; Deshacer restaura 1.2 s.
  const paceBtn = inspector.getByRole("button", { name: /Ajustar a lectura/i });
  await expect(paceBtn).toBeVisible();
  await paceBtn.click();
  const adjustedVal = Number(await holdInput.inputValue());
  expect(adjustedVal).toBeGreaterThanOrEqual(2.8);
  await expect(paceBtn).toBeHidden();

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(holdInput).toHaveValue("1.2");

  // Fase 11 / 11.1: pausa de lectura hasta 20 s, presets holgados (12 / 16 / 20 s) y modos «Lectura pausada» / «Presentación» con Deshacer.
  await expect(holdInput).toHaveAttribute("max", "20");
  const relaxedBtn = inspector.getByRole("button", { name: /Lectura pausada/i });
  await expect(relaxedBtn).toBeVisible();
  await relaxedBtn.click();
  const relaxedVal = Number(await holdInput.inputValue());
  expect(relaxedVal).toBeGreaterThan(adjustedVal);
  expect(relaxedVal).toBeLessThanOrEqual(12);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(holdInput).toHaveValue("1.2");

  const preset16 = inspector.getByRole("button", { name: "16 s", exact: true });
  const preset20 = inspector.getByRole("button", { name: "20 s", exact: true });
  await expect(preset16).toBeVisible();
  await preset16.click();
  await expect(holdInput).toHaveValue("16");
  await expect(preset16).toHaveAttribute("aria-pressed", "true");
  await preset20.click();
  await expect(holdInput).toHaveValue("20");
  await expect(preset20).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(holdInput).toHaveValue("16");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(holdInput).toHaveValue("1.2");

  const presBtn = inspector.getByRole("button", { name: /Presentación \(/i });
  await expect(presBtn).toBeVisible();
  await presBtn.click();
  const presVal = Number(await holdInput.inputValue());
  expect(presVal).toBeGreaterThanOrEqual(10);
  expect(presVal).toBeLessThanOrEqual(20);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(holdInput).toHaveValue("1.2");

  // Atajo «Destacar sobre fondo oscuro (10 px)» en recortes transparentes (fit: contain) con Deshacer.
  await page.getByRole("button", { name: "Garabato F11", exact: true }).click();
  const darkStickerBtn = inspector.getByRole("button", { name: /Destacar sobre fondo oscuro/i });
  await expect(darkStickerBtn).toBeVisible();
  await darkStickerBtn.click();
  await expect(darkStickerBtn).toBeHidden();
  await expect(inspector.getByLabel("Color del sticker")).toHaveValue("#f8f4ec");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(darkStickerBtn).toBeVisible();
});

test("Fase 12 Inspector: gráfico decorativo, intensidad de cámara y animación rígida de grupo", async ({ page }) => {
  const doc = blank("Fase 12 UI", 1080, 1350, "#fbf5ec");
  const photo = layer("photo", "Foto F12", {
    x: 240, y: 140, width: 560, height: 560, assetId: "studio-taza-cafe", fit: "cover",
  });
  const seal = layer("graphic", "Sello F12", {
    id: "seal-f12", style: "waxSeal", x: 360, y: 820, width: 140, height: 140, color: "#c8374b",
  });
  const heart = layer("graphic", "Corazón F12", {
    id: "heart-f12", style: "heart", x: 405, y: 865, width: 50, height: 48, color: "#fbf5ec",
  });
  doc.layers.push(photo, seal, heart);
  doc.groups = [{ id: "grp-f12", name: "Sello completo", layerIds: ["seal-f12", "heart-f12"] }];

  const tazaBytes = await readFile(new URL("../public/assets/coleccion/taza-cafe.webp", import.meta.url));
  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "fase12-ui.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({ "studio-taza-cafe": "image/webp" })),
      "assets/studio-taza-cafe": new Uint8Array(tazaBytes),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Fase 12 UI");
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. Gráfico: activar «Elemento decorativo (ignora cruces en contenedores)».
  await page.getByRole("button", { name: "Sello F12", exact: true }).click();
  const decoGraphic = inspector.getByRole("checkbox", { name: /Elemento decorativo/i });
  await expect(decoGraphic).toBeVisible();
  await decoGraphic.check();
  await expect(decoGraphic).toBeChecked();

  // 2. Foto: activar cámara «Acercamiento suave» y elegir intensidad «Sutil (bordes seguros)».
  await page.getByRole("button", { name: "Foto F12", exact: true }).click();
  await inspector.getByText("Animación", { exact: true }).click();
  await inspector.getByLabel("Cámara en foto").selectOption("zoomIn");
  const intensitySelect = inspector.getByLabel("Intensidad de cámara");
  await expect(intensitySelect).toBeVisible();
  await intensitySelect.selectOption("subtle");

  // 3. Grupo: seleccionar «Sello completo» y configurar animación rígida de grupo.
  await page.getByRole("button", { name: "Seleccionar grupo Sello completo" }).click();
  await inspector.getByLabel("Entrada de animación del grupo").selectOption("bounceIn");
  await inspector.getByLabel("Movimiento continuo del grupo").selectOption("pulse");

  // 4. Línea de tiempo: abrir pistas y ajustar el paso del grupo «Sello completo» con teclado + Deshacer.
  await page.getByRole("button", { name: /Línea de tiempo/i }).click();
  const groupSlider = page.getByRole("slider", { name: "Paso de Sello completo" });
  await expect(groupSlider).toBeVisible();
  await groupSlider.press("ArrowRight");
  await expect(groupSlider).toHaveAttribute("aria-valuenow", "1");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(groupSlider).toHaveAttribute("aria-valuenow", "0");
  await groupSlider.press("ArrowRight");
  await expect(groupSlider).toHaveAttribute("aria-valuenow", "1");

  const pack = await readFile(await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  ));
  const exported: TemplateDocument = JSON.parse(strFromU8(unzipSync(pack)["template.json"]));
  const savedSeal = exported.layers.find((entry) => entry.name === "Sello F12")!;
  const savedPhoto = exported.layers.find((entry) => entry.name === "Foto F12")!;
  const savedGroup = exported.groups?.find((entry) => entry.name === "Sello completo");

  expect(savedSeal.design?.decorative).toBe(true);
  expect(savedPhoto.motion?.camera).toBe("zoomIn");
  expect(savedPhoto.motion?.cameraIntensity).toBe("subtle");
  expect(savedGroup?.motion).toEqual({ entrance: "bounceIn", idle: "pulse", step: 1 });
});

test("Fase 14: quita fondos oscuros con IA local ONNX en Retocar (Worker, caché, deshacer y .qroma)", async ({ page }) => {
  // Sirve un modelo ONNX sintético de 169 bytes vía `modelBaseUrl` para probar Worker + Cache API sin relajar SHA-256 oficial.
  const modelBytes = Buffer.from(buildSyntheticSmartBgOnnx(4));
  let modelDownloads = 0;
  await page.addInitScript(() => {
    window.__QROMA_SMART_BG__ = { modelBaseUrl: `${location.origin}/__test-onnx` };
  });
  await page.context().route("**/__test-onnx/**", async (route) => {
    modelDownloads += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      headers: {
        "Content-Length": String(modelBytes.byteLength),
        "Access-Control-Allow-Origin": "*",
      },
      body: modelBytes,
    });
  });

  await page.goto("/editor/");
  await openCurrentEditor(page);
  await page.getByRole("button", { name: "Biblioteca", exact: true }).first().click();
  await page.getByRole("button", { name: "Crear plantilla" }).click();
  const createDialog = page.getByRole("dialog");
  await createDialog.getByLabel("Nombre", { exact: true }).fill("Recorte IA Fase 14");
  await createDialog.getByRole("button", { name: "Crear plantilla" }).click();

  await page.getByTitle("Añadir foto").click();
  const pick = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Reemplazar imagen" }).click();
  // Foto con fondo oscuro (#050508) y sujeto claro al centro (#ffffff): clear-light no puede recortarla.
  const darkPhotoBase64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#040404";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(16, 16, 32, 32);
    return c.toDataURL("image/png").split(",")[1];
  });
  await (await pick).setFiles({
    name: "sujeto-oscuro.png",
    mimeType: "image/png",
    buffer: Buffer.from(darkPhotoBase64, "base64"),
  });

  await page.getByRole("button", { name: "Retocar foto" }).click();
  const dialog = page.getByRole("dialog");
  // En fondos oscuros el diálogo orienta ahora hacia Quitar fondo (IA).
  await expect(dialog.getByText(/Usa «Quitar fondo \(IA\)»/)).toBeVisible();
  await dialog.getByLabel("Precisión de recorte con IA").selectOption("fast");

  await dialog.getByRole("button", { name: "Quitar fondo (IA)" }).click();
  await expect(dialog.getByText(/Fondo recortado en/)).toBeVisible({ timeout: 20_000 });
  expect(modelDownloads).toBe(1);

  const readCornerAndCenterAlpha = () =>
    dialog.locator(".retouch-area canvas").evaluate((canvas) => {
      const ctx = (canvas as HTMLCanvasElement).getContext("2d")!;
      return [
        ctx.getImageData(0, 0, 1, 1).data[3],
        ctx.getImageData(32, 32, 1, 1).data[3],
      ];
    });
  // El fondo oscuro quedó transparente (0) y el sujeto central quedó sólido (255).
  expect(await readCornerAndCenterAlpha()).toEqual([0, 255]);

  // Ctrl+Z deshace el recorte de IA y Rehacer lo recupera.
  await page.keyboard.press("Control+z");
  expect(await readCornerAndCenterAlpha()).toEqual([255, 255]);
  await dialog.getByRole("button", { name: "Rehacer retoque" }).click();
  expect(await readCornerAndCenterAlpha()).toEqual([0, 255]);

  // Una segunda ejecución usa la caché local del navegador sin volver a descargar el modelo.
  await expect(dialog.getByText(/guardado en este navegador/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Quitar fondo (IA)" }).click();
  await expect(dialog.getByText(/caché local/)).toBeVisible({ timeout: 20_000 });
  expect(modelDownloads).toBe(1);

  // Al aplicar y compartir .qroma, la máscara generada por IA viaja incrustada en el paquete.
  await dialog.getByRole("button", { name: "Aplicar retoque" }).click();
  await expect(dialog).toHaveCount(0);
  const packPath = await downloaded(page, () =>
    page.getByRole("button", { name: "Compartir archivo .qroma" }).click(),
  );
  const files = unzipSync(await readFile(packPath));
  const doc = JSON.parse(strFromU8(files["template.json"])) as TemplateDocument;
  const photoLayer = doc.layers.find((entry) => entry.kind === "photo");
  expect(photoLayer?.maskId).toBeTruthy();
  expect(files[`assets/${photoLayer?.maskId}`]).toBeDefined();
});

test("Fase 13–15: bloquea animación en grupo con Fondo, permite cascada/énfasis/bucle y pausa hasta 30 s en diálogo de video", async ({ page }) => {
  const doc = blank("Fase 15 UI", 1080, 1080, "#0f172a");
  const title = layer("text", "Titular F15", {
    id: "txt-f15", x: 80, y: 120, width: 800, height: 120, text: "Resultados", fontSize: 64, ink: "#ffffff", bold: true,
  });
  const badge = layer("badge", "Etiqueta F15", {
    id: "bdg-f15", x: 80, y: 280, width: 260, height: 72, text: "NUEVO", color: "#7c3aed", ink: "#ffffff",
  });
  const sub = layer("text", "Subtítulo F15", {
    id: "sub-f15", x: 80, y: 400, width: 700, height: 90, text: "Detalle", fontSize: 32, ink: "#e2e8f0",
  });
  doc.layers.push(title, badge, sub);
  // Grupo 1 contiene el Fondo (debe bloquear animación en pantalla); Grupo 2 solo capas encima del fondo.
  doc.groups = [
    { id: "grp-bg-f15", name: "Grupo con fondo", layerIds: [doc.layers[0]!.id, sub.id] },
    { id: "grp-ok-f15", name: "Bloque válido", layerIds: [title.id, badge.id] },
  ];

  await page.goto("/editor/");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await page.locator('input[accept=".qroma"]').setInputFiles({
    name: "fase15-ui.qroma",
    mimeType: "application/zip",
    buffer: Buffer.from(zipSync({
      "template.json": strToU8(JSON.stringify(doc)),
      "assets.json": strToU8(JSON.stringify({})),
    })),
  });
  await expect(page.getByLabel("Nombre del documento")).toHaveValue("Fase 15 UI");
  const inspector = page.getByRole("complementary", { name: "Propiedades" });

  // 1. El grupo que contiene la capa Fondo muestra aviso explicativo y bloquea group.motion (C1).
  await page.getByRole("button", { name: "Seleccionar grupo Grupo con fondo" }).click();
  await expect(inspector.getByText(/Los grupos con la capa de fondo no se animan en bloque/i)).toBeVisible();
  await expect(inspector.getByLabel("Entrada de animación del grupo")).toBeDisabled();

  // 2. El grupo válido permite configurar entrada + cascada ágil (`stagger`).
  await page.getByRole("button", { name: "Seleccionar grupo Bloque válido" }).click();
  await inspector.getByLabel("Entrada de animación del grupo").selectOption("fadeUp");
  await inspector.getByLabel("Cascada de capas del grupo").selectOption("agil");

  // 3. Selecciona Titular F15 y configura énfasis puntual + paso de énfasis.
  await page.getByRole("button", { name: "Titular F15", exact: true }).click();
  await inspector.getByText("Animación", { exact: true }).click();
  await inspector.getByLabel("Énfasis puntual").selectOption("pulse");
  await inspector.getByLabel("Paso de énfasis").fill("2");

  // 4. Guarda y duplica como nueva lámina para abrir el diálogo Video / GIF desde Vista previa (pausa hasta 30 s, calidad y SFX).
  await saveCurrentTemplate(page);
  await page.getByRole("button", { name: "Duplicar como nueva lámina" }).click();
  await page.getByRole("button", { name: "Vista previa" }).click();
  await page.getByRole("dialog", { name: "Vista previa" }).getByRole("button", { name: "Video / GIF" }).click();
  const dialog = page.getByRole("dialog", { name: /Exportar serie animada/i });
  await expect(dialog).toBeVisible();

  const pauseInput = dialog.getByLabel("Pausa por lámina en segundos");
  await pauseInput.fill("25");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await pauseInput.fill("35");
  await expect(dialog.getByText(/entre 0\.5 y 30 segundos/i)).toBeVisible();
  await pauseInput.fill("4");

  await dialog.getByRole("button", { name: "Ligero", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Ligero", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByLabel("Música integrada sin copyright").selectOption("romantico");
  await dialog.getByLabel("Micro-sonidos sincronizados").selectOption("sutil");

  // 5. Fase 16 · Lote 3: verifica en pantalla el modo dual "Video y clips (.zip)" con selector de transición activo.
  const dualBtn = dialog.getByRole("button", { name: "Video y clips (.zip)", exact: true });
  await dualBtn.click();
  await expect(dualBtn).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("Transición entre láminas del video")).toBeVisible();
  await expect(dialog.getByText(/video completo \+ 2 clips en ZIP/i)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Descargar video y clips/i })).toBeVisible();
  await dialog.getByRole("button", { name: "Cerrar" }).last().click();
});






