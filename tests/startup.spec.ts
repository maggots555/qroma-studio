import { expect, test } from "@playwright/test";

/** Pausa el reloj antes de abrir Qroma para probar los 4400 ms sin depender de la velocidad de la máquina. */
test.beforeEach(async ({ page }) => {
  const start = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: start });
  await page.clock.pauseAt(start + 1000);
});

/**
 * El registro debe cubrir la galería aunque la biblioteca ya esté lista.
 * 4400 ms es REGISTRO_MS en EditorStartup.astro: la tinta termina a los 3.6 s y el resto es quietud.
 */
test("mantiene visible el registro al menos 4.4 segundos", async ({ page }, info) => {
  await page.goto("/editor/", { waitUntil: "domcontentloaded" });
  const screen = page.locator("[data-qroma-startup]");
  const editor = page.locator("[data-qroma-editor]");
  await expect(editor.locator("[data-startup-complete]")).toBeAttached();
  await expect(screen.locator("img")).toHaveCount(0);
  await expect(screen.locator("svg")).toHaveCount(2);
  await expect(screen).toHaveCSS("transition-duration", "0.64s, 0.64s");

  await page.clock.runFor(2199);
  await expect(screen.getByRole("status")).toHaveText("Registrando la mesa…");
  await expect(screen).toBeVisible();
  await expect(editor).toHaveAttribute("inert", "");

  await page.clock.runFor(1);
  await expect(screen.getByRole("status")).toHaveText("Abriendo las fuentes…");

  await page.clock.runFor(800);
  await expect(screen.getByRole("status")).toHaveText("Preparando el lienzo…");

  await page.clock.runFor(1399);
  await expect(screen).toBeVisible();
  await expect(editor).toHaveAttribute("inert", "");
  await page.screenshot({ path: info.outputPath("bienvenida.png") });

  await page.clock.runFor(1);
  await expect(screen).toBeHidden();
  await expect(editor).not.toHaveAttribute("inert");
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("button", { name: "Biblioteca", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Plantillas", exact: true })).toHaveAttribute("aria-pressed", "true");
  const views = page.getByRole("group", { name: "Vista de plantillas" });
  await expect(views.getByRole("button")).toHaveText(["Galería", "Tarjetas"]);
  await expect(views.getByRole("button", { name: "Galería" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "1080 × 1080 px", exact: true })).toBeVisible();
  await expect(page.getByLabel("Nombre del documento")).toHaveCount(0);
});

/** Comprueba el encuadre, el flash y la alineación de la retícula con la primera miniatura. */
test("cierra el encuadre al disparar el flash y alinea la retícula", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto("/editor/", { waitUntil: "domcontentloaded" });
  const screen = page.locator("[data-qroma-startup]");
  const editor = page.locator("[data-qroma-editor]");
  const thumbnail = editor.locator("[data-startup-grid-anchor]").first();
  await expect(editor.locator("[data-startup-complete]")).toBeAttached();

  const frames = await screen.evaluate(async (overlay) => {
    const ghost = overlay.querySelector(".startup-logo-ghost");
    const northwest = overlay.querySelector(".startup-crop-nw");
    const southeast = overlay.querySelector(".startup-crop-se");
    const light = overlay.querySelector(".startup-flash");
    const animations = overlay.getAnimations({ subtree: true });
    const slide = animations.find((item) => item instanceof CSSAnimation && item.animationName === "registro-alinear");
    const frame = animations.find((item) => item instanceof CSSAnimation && item.animationName === "registro-crop-close");
    const flash = animations.find((item) => item instanceof CSSAnimation && item.animationName === "registro-destello");
    if (!ghost || !northwest || !southeast || !light || !slide?.effect || !frame?.effect || !flash?.effect) {
      throw new Error("Falta el encuadre o la animación de las tintas.");
    }

    // Muestrea la línea de tiempo CSS para medir el encaje sin depender de la velocidad del navegador.
    for (const animation of animations) animation.pause();
    await Promise.all(animations.map((animation) => animation.ready));
    const frameStart = frame.effect.getTiming().delay ?? 0;
    const slideStart = slide.effect.getTiming().delay ?? 0;
    const lock = flash.effect.getTiming().delay ?? 0;
    const end = lock + Number(flash.effect.getComputedTiming().duration);
    return [frameStart, (slideStart + lock) / 2, lock, end].map((ms) => {
      for (const animation of animations) animation.currentTime = ms;
      const ink = getComputedStyle(ghost);
      const { left, top } = northwest.getBoundingClientRect();
      const { right, bottom } = southeast.getBoundingClientRect();
      return {
        offset: new DOMMatrix(ink.transform).e,
        cyan: Number(ink.opacity),
        flash: Number(getComputedStyle(light).opacity),
        width: right - left,
        height: bottom - top,
      };
    });
  });
  const [start, moving, lock, end] = frames;
  expect(start.width).toBeGreaterThan(moving.width);
  expect(moving.width).toBeGreaterThan(lock.width);
  expect(lock.width).toBeCloseTo(1440 * .34, 0);
  expect(lock.height).toBeCloseTo(920 * .46, 0);
  expect(start.offset).toBeGreaterThan(moving.offset);
  expect(moving.offset).toBeGreaterThan(0);
  expect(moving.flash).toBe(0);
  expect(lock.offset).toBe(0);
  expect(lock.cyan).toBeGreaterThan(0);
  expect(lock.flash).toBeGreaterThan(.8);
  expect(end).toEqual({ ...lock, cyan: 0, flash: 0 });

  // Cambiar a una ventana angosta antes de salir obliga a alinear el mosaico con la posición nueva.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.runFor(4400);
  await expect(screen).toHaveAttribute("data-finished", "");
  const grid = await thumbnail.evaluate((surface) => {
    const { left, top } = surface.getBoundingClientRect();
    const style = window.getComputedStyle(surface);
    return { position: `${left}px ${top}px`, image: style.backgroundImage, size: style.backgroundSize };
  });
  const startupGrid = screen.locator(".startup-grid");
  await expect(startupGrid).toHaveCSS("background-position", grid.position);
  await expect(startupGrid).toHaveCSS("background-image", grid.image);
  await expect(startupGrid).toHaveCSS("background-size", grid.size);
});

/** Mantiene el registro mientras falte una fuente y comprueba la vista móvil con movimiento reducido. */
test("espera una carga lenta y respeta el movimiento reducido", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const fontUrl = "**/assets/fonts/arimo-400.woff2";
  const holdFont = Promise.withResolvers<void>();
  // Se retiene una fuente real del lienzo para que la espera dure más que el mínimo de la presentación.
  await page.route(fontUrl, async (route) => {
    await holdFont.promise;
    await route.continue();
  });
  const fontRequested = page.waitForRequest(fontUrl);
  await page.goto("/editor/", { waitUntil: "domcontentloaded" });
  await fontRequested;
  // 2500 ms ya superan los 800 ms del movimiento reducido. La fuente retenida es lo que mantiene la hoja.
  await page.clock.runFor(2500);
  const screen = page.locator("[data-qroma-startup]");
  await expect(screen).toBeVisible();
  await expect(screen.getByRole("status")).toHaveText("Preparando el editor…");
  await expect(screen.locator(".startup-grid")).toHaveCSS("animation-name", "none");
  await expect(screen.locator(".startup-grid")).toHaveCSS("opacity", "0.85");
  await expect(screen.locator(".startup-flash")).toHaveCSS("animation-name", "none");
  await expect(screen.locator(".startup-flash")).toHaveCSS("opacity", "0");
  await expect(screen.locator(".startup-crop-nw")).toHaveCSS("animation-name", "none");
  const animation = await screen.locator(".startup-inkline").evaluate((line) =>
    getComputedStyle(line, "::after").animationName,
  );
  expect(animation).toBe("none");
  await page.screenshot({ path: info.outputPath("bienvenida-movil.png") });

  holdFont.resolve();
  await expect(page.locator("[data-startup-complete]")).toBeAttached();
  await page.clock.runFor(1);
  await expect(screen).toBeHidden();
});

/** El error de almacenamiento debe ser visible después del registro para que la persona pueda actuar. */
test("muestra el aviso si falla el almacenamiento al abrir", async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new Error("Almacenamiento bloqueado para la prueba");
    };
  });
  await page.goto("/editor/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-startup-complete]")).toBeAttached();
  await page.clock.runFor(4400);
  await expect(page.locator("[data-qroma-startup]")).toBeHidden();
  await expect(page.getByRole("alert")).toHaveText("Almacenamiento bloqueado para la prueba");
});

/** Escape entra en cuanto el editor está listo, sin esperar los 4.4 segundos del registro. */
test("entra con Escape cuando el editor ya está listo", async ({ page }) => {
  await page.goto("/editor/", { waitUntil: "domcontentloaded" });
  const screen = page.locator("[data-qroma-startup]");
  const editor = page.locator("[data-qroma-editor]");
  await expect(editor.locator("[data-startup-complete]")).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(screen.locator(".startup-flash")).toHaveCSS("visibility", "hidden");
  await expect(screen).toBeHidden();
  await expect(editor).not.toHaveAttribute("inert");
  await expect(page.getByRole("button", { name: "Galería", exact: true })).toHaveAttribute("aria-pressed", "true");
});

/** Un clic no debe descubrir el editor mientras la biblioteca y las fuentes siguen cargando. */
test("un clic no entra mientras el editor sigue cargando", async ({ page }) => {
  const fontUrl = "**/assets/fonts/arimo-400.woff2";
  const holdFont = Promise.withResolvers<void>();
  await page.route(fontUrl, async (route) => {
    await holdFont.promise;
    await route.continue();
  });
  await page.goto("/editor/", { waitUntil: "domcontentloaded" });
  const screen = page.locator("[data-qroma-startup]");
  await screen.click();
  await page.clock.runFor(4400);
  await expect(screen).toBeVisible();
  await expect(page.locator("[data-qroma-editor]")).toHaveAttribute("inert", "");
  holdFont.resolve();
});
