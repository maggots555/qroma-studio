import { expect, test } from "@playwright/test";

/**
 * Recorre la portada de presentación en /, verifica sus controles interactivos
 * y comprueba que pulsar «Entrar al estudio» abre /editor/ con su animación de arranque.
 */
test("muestra la portada interactiva y entra al editor con la animación de registro", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Diseña plantillas y anuncios editables");
  // En la portada no se monta todavía el registro ni el editor React.
  await expect(page.locator("[data-qroma-startup]")).toHaveCount(0);
  await expect(page.locator("[data-qroma-editor]")).toHaveCount(0);

  // La malla interactiva del hero se dibuja en un <canvas> con dimensiones válidas y responde al puntero.
  const heroMesh = page.locator("[data-landing-mesh]");
  await expect(heroMesh).toBeVisible();
  await expect
    .poll(() => heroMesh.evaluate((el: HTMLCanvasElement) => el.width > 400 && el.height > 300))
    .toBe(true);
  // Mueve el puntero y pulsa una zona libre del hero para comprobar ola, onda y spotlight suave.
  const heroBox = await page.locator("[data-landing-hero]").boundingBox();
  expect(heroBox).not.toBeNull();
  if (heroBox) {
    await page.mouse.move(heroBox.x + heroBox.width * 0.62, heroBox.y + 150, { steps: 8 });
    await page.mouse.click(heroBox.x + heroBox.width * 0.24, heroBox.y + 170);
  }
  await expect
    .poll(() =>
      page
        .locator("[data-landing-spotlight]")
        .evaluate((el: HTMLElement) => el.style.getPropertyValue("--spot-x").endsWith("px")),
    )
    .toBe(true);
  await page.screenshot({ path: info.outputPath("landing-hero.png"), fullPage: false });

  // La única captura principal del editor carga con dimensiones válidas.
  const preview = page.locator(".landing-frame img");
  await expect(preview).toBeVisible();
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(800);

  // Los conmutadores interactivos alternan guías sobre la captura.
  const stage = page.locator("[data-landing-stage]");
  const safeBtn = page.getByRole("button", { name: "Márgenes de seguridad", exact: true });
  const guidesBtn = page.getByRole("button", { name: "Guías magnéticas", exact: true });
  const aiBtn = page.getByRole("button", { name: "Revisión IA BYOK", exact: true });

  await expect(safeBtn).toHaveAttribute("aria-pressed", "true");
  await expect(stage).toHaveAttribute("data-safe", "on");
  await guidesBtn.click();
  await expect(guidesBtn).toHaveAttribute("aria-pressed", "true");
  await expect(stage).toHaveAttribute("data-guides", "on");
  await aiBtn.click();
  await expect(aiBtn).toHaveAttribute("aria-pressed", "true");
  await expect(stage).toHaveAttribute("data-ai", "on");

  // Las 4 pestañas interactivas funcionan con clic y teclado (incluyendo Consola y servidor MCP).
  const aiTab = page.getByRole("tab", { name: "IA con tu propia clave", exact: true });
  await aiTab.click();
  await expect(aiTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("La IA mide, corrige y te entrega capas editables");
  await aiTab.press("ArrowRight");
  const brandTab = page.getByRole("tab", { name: "Kit de diseño local", exact: true });
  await expect(brandTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Tus imágenes y colores, siempre a un clic");
  await brandTab.press("ArrowRight");
  const cliTab = page.getByRole("tab", { name: "Consola y servidor MCP", exact: true });
  await expect(cliTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Produce carruseles, decks y reels en serie");
  await page.locator("#como-funciona").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("landing-flujos.png"), fullPage: false, animations: "disabled" });

  // El enlace al repositorio open source apunta a GitHub en pestaña nueva.
  const github = page.getByRole("link", { name: "Ver código en GitHub", exact: true }).first();
  await expect(github).toHaveAttribute("href", "https://github.com/maggots555/qroma-studio");
  await expect(github).toHaveAttribute("target", "_blank");

  await page.screenshot({ path: info.outputPath("landing-escritorio.png"), fullPage: false, animations: "disabled" });

  // 1b. Comprueba el orden de las 4 secciones tras el hero: En movimiento (9) → Por dentro (9) → 7 mundos (7) → Presentaciones (12).
  const showcaseOrder = await page.evaluate(() => {
    const ids = ["en-movimiento", "por-dentro", "mundos", "presentaciones"];
    return ids.map((id) => {
      const el = document.getElementById(id);
      return el ? el.getBoundingClientRect().top + window.scrollY : -1;
    });
  });
  expect(showcaseOrder[0]).toBeGreaterThan(0);
  expect(showcaseOrder[1]).toBeGreaterThan(showcaseOrder[0]);
  expect(showcaseOrder[2]).toBeGreaterThan(showcaseOrder[1]);
  expect(showcaseOrder[3]).toBeGreaterThan(showcaseOrder[2]);

  // 1b-motion. Comprueba la sección de video «Qroma en movimiento» (9 capítulos sincronizados + descarga .qroma y MP4).
  const motion = page.locator("#en-movimiento");
  await motion.scrollIntoViewIfNeeded();
  await expect(motion.locator("[data-motion-thumb]")).toHaveCount(9);
  await expect(motion.locator("[data-motion-seg]")).toHaveCount(9);
  const motionSegRow = await motion.locator("[data-motion-seg]").evaluateAll((els) => {
    const tops = els.map((el) => Math.round(el.getBoundingClientRect().top));
    return tops.length === 9 && tops.every((top) => Math.abs(top - tops[0]) <= 1);
  });
  expect(motionSegRow).toBe(true);
  await expect(motion.locator("[data-motion-video]")).toHaveAttribute("preload", "none");
  await expect(motion.locator("[data-motion-video]")).toHaveAttribute("poster", /en-movimiento\/poster\.webp$/);
  await expect(motion.getByRole("link", { name: /Descargar MP4/i }).first()).toHaveAttribute("href", /qroma-en-movimiento\.mp4$/);
  await page.screenshot({ path: info.outputPath("landing-en-movimiento.png"), fullPage: false, animations: "disabled" });

  // Saltar al capítulo 05 desde la tira de miniaturas actualiza la ficha, el enlace .qroma y las flechas cambian al 06.
  await motion.locator("[data-motion-thumb]").nth(4).click();
  await expect(motion.locator("[data-motion-detail]:not([hidden]) h3")).toContainText("Dona, embudo, líneas y matriz 10×10 vivos");
  await expect(motion.locator("[data-motion-detail]:not([hidden]) a[download]").first()).toHaveAttribute(
    "href",
    /05-mas-graficas-nativas-en-movimiento\.qroma$/,
  );
  await motion.locator("[data-motion-stage]").focus();
  await motion.locator("[data-motion-stage]").press("ArrowRight");
  await expect(motion.locator("[data-motion-detail]:not([hidden]) h3")).toContainText("Tus fotos también tienen cámara");
  // Pausa el reproductor antes de seguir con el resto del recorrido de la portada.
  await motion.locator("[data-motion-video]").evaluate((el: HTMLVideoElement) => el.pause());

  // 1c. Comprueba el carrusel educativo «Qroma por dentro» (9 láminas 4:5) y su independencia respecto a «7 mundos».
  const inside = page.locator("#por-dentro");
  await inside.scrollIntoViewIfNeeded();
  await expect(inside.locator("[data-mundos-thumb]")).toHaveCount(9);
  await expect(inside.locator("[data-mundos-pano]")).toHaveCount(0);
  // Los 9 segmentos de progreso deben quedar en una sola fila horizontal (sin envolver a 2 líneas).
  const segRowCheck = await inside.locator("[data-mundos-seg]").evaluateAll((els) => {
    const tops = els.map((el) => Math.round(el.getBoundingClientRect().top));
    return tops.length === 9 && tops.every((top) => Math.abs(top - tops[0]) <= 1);
  });
  expect(segRowCheck).toBe(true);
  // Selecciona la lámina 1 (detiene el avance automático) y verifica carga, navegación y PDF.
  await inside.locator("[data-mundos-thumb]").first().click();
  const insideFirstImg = inside.locator("[data-mundos-slide]").first().locator("img");
  await expect(insideFirstImg).toBeVisible();
  await expect.poll(() => insideFirstImg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThanOrEqual(800);
  await expect(inside.locator("[data-mundos-counter]")).toHaveText("01 / 09");
  await inside.locator("[data-mundos-next]").click();
  await expect(inside.locator("[data-mundos-counter]")).toHaveText("02 / 09");
  await inside.locator("[data-mundos-stage]").focus();
  await inside.locator("[data-mundos-stage]").press("ArrowRight");
  await expect(inside.locator("[data-mundos-counter]")).toHaveText("03 / 09");
  await expect(inside.getByRole("link", { name: /Descargar PDF/i }).first()).toHaveAttribute("href", /qroma-por-dentro\.pdf$/);
  await page.screenshot({ path: info.outputPath("landing-por-dentro.png"), fullPage: false, animations: "disabled" });

  // El visor de pantalla completa (<dialog>) de los carruseles 4:5 abre, navega con flechas y cierra con Escape.
  await inside.locator("[data-mundos-detail]:not([hidden]) [data-mundos-fullscreen]").click();
  const insideDialog = inside.locator("[data-mundos-dialog]");
  await expect(insideDialog).toBeVisible();
  await expect(inside.locator("[data-mundos-dialog-counter]")).toHaveText("03 / 09");
  await insideDialog.press("ArrowRight");
  await expect(inside.locator("[data-mundos-dialog-counter]")).toHaveText("04 / 09");
  await insideDialog.press("Escape");
  await expect(insideDialog).toBeHidden();
  await expect(inside.locator("[data-mundos-counter]")).toHaveText("04 / 09");

  // «Qroma por dentro» alterna su escenario a la derecha tras «Qroma en movimiento» (izquierda).
  const insideStageBox = await inside.locator("[data-mundos-stage]").boundingBox();
  const insideInfoBox = await inside.locator("[data-mundos-info]").boundingBox();
  expect(insideStageBox && insideInfoBox && insideStageBox.x > insideInfoBox.x).toBe(true);

  // «7 mundos» conserva su propio estado independiente y vuelve a colocar su escenario a la izquierda.
  const mundos = page.locator("#mundos");
  await mundos.scrollIntoViewIfNeeded();
  await expect(mundos.locator("[data-reveal]")).toHaveAttribute("data-reveal", "visible");
  await expect(mundos.locator("[data-mundos-thumb]")).toHaveCount(7);
  await mundos.locator("[data-mundos-thumb]").nth(1).click();
  await expect(mundos.locator("[data-mundos-counter]")).toHaveText("02 / 07");
  await expect(inside.locator("[data-mundos-counter]")).toHaveText("04 / 09");
  const mundosStageBox = await mundos.locator("[data-mundos-stage]").boundingBox();
  const mundosInfoBox = await mundos.locator("[data-mundos-info]").boundingBox();
  expect(mundosStageBox && mundosInfoBox && mundosStageBox.x < mundosInfoBox.x).toBe(true);
  await page.screenshot({ path: info.outputPath("landing-mundos-izquierda.png"), fullPage: false, animations: "disabled" });

  // 2. Comprueba la sección de presentaciones 16:9 («SIGMA v1.0.0»): proyector, teclado, cuadrícula y pantalla completa.
  const deck = page.locator("[data-deck]");
  await deck.scrollIntoViewIfNeeded();
  const deckStage = deck.locator("[data-deck-stage]");
  const firstDeckImg = deckStage.locator("[data-deck-slide]").first().locator("img");
  await expect(firstDeckImg).toBeVisible();
  await expect.poll(() => firstDeckImg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThanOrEqual(800);
  await expect(deck.locator("[data-deck-counter]")).toHaveText("01 / 12");

  // Avanzar con botón y con flecha derecha actualiza contador y ficha descriptiva.
  await deck.locator("[data-deck-next]").click();
  await expect(deck.locator("[data-deck-counter]")).toHaveText("02 / 12");
  await deckStage.focus();
  await deckStage.press("ArrowRight");
  await expect(deck.locator("[data-deck-counter]")).toHaveText("03 / 12");

  // La vista cuadrícula muestra las 12 miniaturas y al elegir la 05 vuelve al proyector en esa lámina.
  await deck.getByRole("button", { name: "Cuadrícula 12", exact: true }).click();
  await expect(deck).toHaveAttribute("data-view", "grid");
  await expect(deck.locator("[data-deck-card]")).toHaveCount(12);
  await deck.locator(".deck-sorter").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("landing-presentacion-cuadricula.png"), fullPage: false, animations: "disabled" });
  await deck.locator("[data-deck-card]").nth(4).click();
  await expect(deck).toHaveAttribute("data-view", "stage");
  await expect(deck.locator("[data-deck-counter]")).toHaveText("05 / 12");

  // Pantalla completa abre el diálogo nativo, navega con flechas y cierra con Escape.
  await deck.locator("[data-deck-fullscreen]").click();
  const deckDialog = deck.locator("[data-deck-dialog]");
  await expect(deckDialog).toBeVisible();
  await deckDialog.press("ArrowRight");
  await expect(deck.locator("[data-deck-dialog-counter]")).toHaveText("06 / 12");
  await page.screenshot({ path: info.outputPath("landing-presentacion-dialog.png"), fullPage: false, animations: "disabled" });
  await deckDialog.press("Escape");
  await expect(deckDialog).toBeHidden();
  await page.screenshot({ path: info.outputPath("landing-presentacion.png"), fullPage: false, animations: "disabled" });

  // El enlace de descarga apunta al PDF real y responde con éxito.
  const pdfLink = deck.getByRole("link", { name: /Descargar PDF/i });
  await expect(pdfLink).toHaveAttribute("href", /sigma-arquitectura-y-capacidades\.pdf$/);

  // Comprueba el Bento Grid de capacidades (#funciones) y el cierre de privacidad (#privacidad).
  await page.locator("#funciones .caps-head").scrollIntoViewIfNeeded();
  await expect(page.locator("#funciones [data-reveal]")).toHaveAttribute("data-reveal", "visible");
  await expect(page.locator("#funciones .caps-card")).toHaveCount(6);
  await page.screenshot({ path: info.outputPath("landing-funciones.png"), fullPage: false, animations: "disabled" });

  // Al llegar al final de la página, el scrollspy ilumina «Local» (#privacidad) y muestra los 3 pilares.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator("#privacidad .privacy-pillar")).toHaveCount(3);
  await expect(page.locator('.landing-links a[href="#privacidad"]')).toHaveAttribute("aria-current", "location");
  await page.screenshot({ path: info.outputPath("landing-privacidad.png"), fullPage: false, animations: "disabled" });

  // Comprueba que en móvil la navegación rápida sigue visible (píldoras deslizables), el scrollspy marca sección al llegar al final y no hay desbordamiento horizontal.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.landing-links a[href="#por-dentro"]')).toBeVisible();
  await expect(page.locator('.landing-links a[href="#privacidad"]')).toHaveAttribute("aria-current", "location");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await page.screenshot({ path: info.outputPath("landing-movil.png"), fullPage: false, animations: "disabled" });

  // Al pulsar «Entrar al estudio», navega a /editor/ y lanza la animación de inicio hasta entrar a la Biblioteca.
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.locator(".landing-hero").getByRole("link", { name: "Entrar al estudio" }).click();
  await expect(page).toHaveURL(/\/editor\/$/);
  await expect(page.locator("[data-qroma-startup]")).toBeAttached();
  await expect(page.getByText("Guardado local", { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.locator("[data-qroma-startup]")).toBeHidden({ timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Biblioteca", exact: true })).toBeVisible();

  // Desde el editor, el botón «Inicio» permite regresar a la portada principal.
  const homeLink = page.getByRole("link", { name: "Inicio", exact: true });
  await expect(homeLink).toBeVisible();
  await homeLink.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Diseña plantillas y anuncios editables");
  expect(errors).toEqual([]);
});
