import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { validateCatalogArgsFast } from "../../scripts/qroma-catalog-args.mjs";
import { obsoleteSlideFilenames } from "../../scripts/qroma-output-dir.mjs";
import { contrastFixAdvice, suggestReadableInk } from "../../src/editor/readability";
import { safeAreaOverflowFix } from "../../src/editor/safeArea";

test("Paquete 4 · suggestReadableInk y contrastFixAdvice priorizan la paleta acordada y caen a #111111/#ffffff", () => {
  const lightBg = [{ r: 245, g: 238, b: 225 }];
  const darkBg = [{ r: 22, g: 18, b: 26 }];

  // Sobre fondo claro elige el color oscuro de la paleta acordada (evitando PALETTE_COLOR).
  assert.equal(suggestReadableInk(lightBg, 4.5, 1, ["#f5eee1", "#ff4f8b", "#16121a"]), "#16121a");
  // Sobre fondo oscuro elige el color claro de la paleta acordada.
  assert.equal(suggestReadableInk(darkBg, 4.5, 1, ["#16121a", "#f5eee1", "#4361ee"]), "#f5eee1");
  // Si ningún color de la paleta cumple, cae a #111111 o #ffffff según contraste.
  assert.equal(suggestReadableInk(lightBg, 4.5, 1, ["#f5eee1", "#ffd23f"]), "#111111");
  assert.equal(suggestReadableInk(darkBg, 4.5, 1, ["#16121a", "#2a2033"]), "#ffffff");

  // contrastFixAdvice incluye suggestedInk y pista directa cuando el color es el problema principal.
  const advice = contrastFixAdvice({
    ratio: 2.1,
    minimum: 4.5,
    fontSize: 20,
    bold: false,
    opacity: 1,
    suggestedInk: "#16121a",
  });
  assert.equal(advice.suggestedInk, "#16121a");
  assert.match(advice.hint ?? "", /#16121a/);
});

test("Paquete 4 · safeAreaOverflowFix calcula suggestedX/suggestedY cuando sobresale por un solo lado", () => {
  // Desborda 18 px por abajo y 12 px por la izquierda -> sugiere mover +12 en X y -18 en Y.
  const fix = safeAreaOverflowFix(
    { x: 36, y: 1290 },
    { left: -12, top: 400, right: 200, bottom: -18 },
  );
  assert.deepEqual(fix.overflowPx, { left: 12, top: 0, right: 0, bottom: 18 });
  assert.equal(fix.suggestedX, 48);
  assert.equal(fix.suggestedY, 1272);

  // Si sobresale por ambos lados horizontales a la vez (caja más ancha que safeArea), no sugiere X imposible.
  const tooWide = safeAreaOverflowFix(
    { x: 10, y: 80 },
    { left: -38, top: 20, right: -42, bottom: 20 },
  );
  assert.equal(tooWide.suggestedX, undefined);
  assert.equal(tooWide.suggestedY, undefined);
});

test("Paquete 4 · validateCatalogArgsFast rechaza filtros inválidos en Node puro antes de abrir Chromium", () => {
  assert.throws(() => validateCatalogArgsFast({ part: "formas", limit: 10 }), /sección fotos/);
  assert.throws(() => validateCatalogArgsFast({ part: "fotos", limit: 0 }), /entre 1 y 100/);
  assert.throws(() => validateCatalogArgsFast({ part: "fotos", operations: ["add"] }), /sección esquema/);
  assert.throws(() => validateCatalogArgsFast({ part: "fotos", groups: ["Infografía"] }), /sección formas/);
  assert.throws(() => validateCatalogArgsFast({ resource: "arrow", groups: ["Gráficos"] }), /sección formas/);
  assert.doesNotThrow(() => validateCatalogArgsFast({ part: "formas", groups: ["Infografía"], compact: true }));

  // Verifica que scripts/qroma-render.mjs + qroma-catalog-args.mjs siguen cargando en Node puro sin loader.
  const stdout = execFileSync(
    process.execPath,
    ["--experimental-strip-types", "-e", "await import('./scripts/qroma-render.mjs'); console.log('OK');"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  assert.equal(stdout.trim(), "OK");

  // obsoleteSlideFilenames limpia pares antiguos .webp/.jpg + .qroma igual que .png sin tocar archivos sueltos.
  const stale = obsoleteSlideFilenames(
    ["01-viejo.webp", "01-viejo.qroma", "01-nuevo.webp", "01-nuevo.qroma", "01-suelto.webp"],
    [{ index: 1, slug: "01-nuevo" }],
  );
  assert.deepEqual(stale.sort(), ["01-viejo.qroma", "01-viejo.webp"]);
});
