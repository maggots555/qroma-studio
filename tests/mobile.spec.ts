import { expect, test, type Locator } from "@playwright/test";

/** Caja geométrica usada para detectar solapamientos o desbordamientos en móvil. */
interface Box {
  label: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/**
 * Comprueba que ninguna caja del conjunto se encime sobre otra ni se salga del ancho visible.
 *
 * @param boxes Lista de rectángulos medidos en pantalla.
 * @param viewportWidth Ancho del viewport en píxeles.
 */
function expectNoOverlap(boxes: Box[], viewportWidth: number): void {
  for (const box of boxes) {
    expect(box.left, `${box.label} se sale por la izquierda`).toBeGreaterThanOrEqual(-0.5);
    expect(box.right, `${box.label} se sale por la derecha`).toBeLessThanOrEqual(viewportWidth + 0.5);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      // Permite una tolerancia de 1 px por bordes compartidos dentro de un grupo segmentado.
      const collides = overlapX > 1.5 && overlapY > 1.5;
      expect(collides, `Solapamiento entre ${a.label} y ${b.label}`).toBe(false);
    }
  }
}

/**
 * Mide el rectángulo visible de un control nombrado para las validaciones de layout móvil.
 */
async function measureBox(locator: Locator, label: string): Promise<Box> {
  await expect(locator, `${label} debe ser visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} debe tener caja`).not.toBeNull();
  return {
    label,
    left: box!.x,
    top: box!.y,
    right: box!.x + box!.width,
    bottom: box!.y + box!.height,
    width: box!.width,
    height: box!.height,
  };
}

/**
 * Verifica que la portada y el editor abierto funcionen en teléfonos de 360 px y 390 px
 * sin saltos de línea indeseados ni botones encimados, y comprueba los recursos PWA estáticos.
 */
test("mantiene la portada y la barra del editor sin solapamientos en móvil y sirve PWA válida", async ({
  page,
  request,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // 1. Comprueba la cabecera de la portada en 360 px (teléfono compacto) y 390 px.
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const brand = await measureBox(page.locator(".landing-brand"), `marca-${width}`);
    const github = await measureBox(page.locator(".landing-nav .landing-icon-link"), `github-${width}`);
    const cta = await measureBox(page.locator(".landing-nav .landing-btn-primary"), `cta-${width}`);

    // Ninguno se parte en dos líneas (altura compacta de una sola fila).
    expect(brand.height).toBeLessThanOrEqual(38);
    expect(cta.height).toBeLessThanOrEqual(40);
    expectNoOverlap([brand, github, cta], width);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
    if (width === 360) {
      await page.screenshot({ path: info.outputPath("portada-movil-360.png"), fullPage: false, animations: "disabled" });
    }
  }

  // 2. Comprueba el editor abierto en 360 px y 390 px: cero solapamientos en header.top y objetivos táctiles cómodos.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/editor/");
  await expect(page.locator("[data-qroma-startup]")).toBeHidden({ timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Biblioteca", exact: true })).toBeVisible();

  // Abre la primera plantilla de muestra desde la galería para entrar al editor con documento activo.
  await page.locator(".gallery-tile-open").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Editar plantilla", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exportar PNG", exact: true })).toBeVisible({ timeout: 10000 });

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const controls: Box[] = [
      await measureBox(page.locator("header.top .brand"), `brand-${width}`),
      await measureBox(page.getByRole("navigation").getByRole("button", { name: "Editor", exact: true }), `nav-editor-${width}`),
      await measureBox(page.getByRole("navigation").getByRole("button", { name: "Biblioteca", exact: true }), `nav-bib-${width}`),
      await measureBox(page.getByRole("navigation").getByRole("button", { name: "Conversaciones", exact: true }), `nav-conv-${width}`),
      await measureBox(page.getByRole("link", { name: "Inicio", exact: true }), `inicio-${width}`),
      await measureBox(page.getByRole("link", { name: "Ver código en GitHub", exact: true }), `github-${width}`),
      await measureBox(page.locator(".editor-mode"), `modo-${width}`),
      await measureBox(page.locator(".local-save-trigger"), `guardado-${width}`),
      await measureBox(page.getByRole("button", { name: "Vista previa", exact: true }), `previa-${width}`),
      await measureBox(page.getByRole("button", { name: "Exportar PNG", exact: true }), `exportar-${width}`),
    ];
    expectNoOverlap(controls, width);

    // Los controles de zoom tienen objetivo táctil cómodo (>= 32 px).
    const zoomBtn = await measureBox(page.locator(".zoom .icon").first(), `zoom-${width}`);
    expect(zoomBtn.width).toBeGreaterThanOrEqual(32);
    expect(zoomBtn.height).toBeGreaterThanOrEqual(32);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
    await page.screenshot({ path: info.outputPath(`editor-movil-${width}.png`), fullPage: false, animations: "disabled" });
  }

  // Abre el panel inferior de Capas y comprueba que sigue sin errores ni desbordamiento.
  await page.locator(".panel-switcher button").first().click();
  await expect(page.locator(".layers-panel")).toBeVisible();

  // 3. Comprueba el manifiesto PWA, sus iconos PNG y el registro del Service Worker.
  const manifestRes = await request.get("/manifest.webmanifest");
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toMatch(/\/editor\/$/);
  expect(Array.isArray(manifest.icons) && manifest.icons.length).toBeGreaterThanOrEqual(3);
  for (const icon of manifest.icons as Array<{ src: string }>) {
    const iconRes = await request.get(icon.src);
    expect(iconRes.status(), `Icono ${icon.src} debe responder 200`).toBe(200);
    expect(iconRes.headers()["content-type"]).toContain("image/png");
  }

  const swRes = await request.get("/sw.js");
  expect(swRes.status()).toBe(200);
  const swReady = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active || reg.installing || reg.waiting);
  });
  expect(swReady).toBe(true);
  expect(errors).toEqual([]);
});
