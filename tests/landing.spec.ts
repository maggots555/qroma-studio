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

  // Las pestañas interactivas funcionan con clic y teclado.
  const aiTab = page.getByRole("tab", { name: "IA con tu propia clave", exact: true });
  await aiTab.click();
  await expect(aiTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("La IA mide, corrige y te entrega capas editables");
  await aiTab.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Kit de diseño local", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Tus imágenes y colores, siempre a un clic");

  // El enlace al repositorio open source apunta a GitHub en pestaña nueva.
  const github = page.getByRole("link", { name: "Ver código en GitHub", exact: true }).first();
  await expect(github).toHaveAttribute("href", "https://github.com/maggots555/qroma-studio");
  await expect(github).toHaveAttribute("target", "_blank");

  await page.screenshot({ path: info.outputPath("landing-escritorio.png"), fullPage: false, animations: "disabled" });

  // Comprueba que en móvil la portada se adapta sin desbordamiento horizontal.
  await page.setViewportSize({ width: 390, height: 844 });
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
