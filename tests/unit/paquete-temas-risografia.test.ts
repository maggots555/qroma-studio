import assert from "node:assert/strict";
import test from "node:test";
import { barStripeStrokeColor, shouldStripeBar } from "../../src/editor/barStripePattern.ts";
import { documentContract } from "../../src/editor/documentContract.ts";
import { patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { documentSchema, type LayerData, type TemplateDocument } from "../../src/editor/model.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { photoDuotoneProps } from "../../src/editor/photoDuotone.ts";
import { applyRisographToImageData } from "../../src/editor/photoRisograph.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import { expandSeriesRecipe, resolveSeriesPanoramicPalettes } from "../../src/editor/seriesComposition.ts";
import { mergeSeriesTokens, resolveSeriesTokens } from "../../src/editor/seriesTokens.ts";

/** Construye una capa mínima válida para ejercitar reglas puras y validación Zod. */
function makeLayer(
  kind: LayerData["kind"],
  name: string,
  extra: Partial<LayerData> = {},
): LayerData {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    kind,
    x: 40,
    y: 40,
    width: 400,
    height: 240,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#14b8a6",
    ink: "#141026",
    text: "",
    fontSize: 28,
    font: "Inter Variable",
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
    ...extra,
  };
}

/** Envuelve capas en un documento v1 mínimo válido para `documentSchema`. */
function makeDoc(layers: LayerData[]): TemplateDocument {
  return {
    schemaVersion: 1,
    id: "test-paquete-3",
    revision: 0,
    name: "Pruebas Paquete 3",
    width: 1080,
    height: 1350,
    type: "template",
    source: null,
    layers,
  };
}

test("Paquete 1.3 · Tokens de tema por lámina en serie resuelven dark/light, overrides y errores claros", () => {
  const merged = mergeSeriesTokens({ accent: "#ff6b35" }, "light", { ink: "#1f2937" });
  assert.equal(merged.bg, "#faf3e6");
  assert.equal(merged.accent, "#ff6b35");
  assert.equal(merged.ink, "#1f2937");

  // Sin tokens ni theme, deja intacta una cadena que empiece con "$" para retrocompatibilidad.
  assert.equal(resolveSeriesTokens("$precio", {}), "$precio");

  const expanded = expandSeriesRecipe({
    name: "Carrusel con temas",
    base: { type: "blank", width: 1080, height: 1350, color: "#141026" },
    tokens: { brand: "#ff6b35" },
    shared: [
      { op: "edit", layer: "Fondo", set: { color: "$bg" } },
      { op: "add", kind: "text", name: "Kicker", set: { x: 72, y: 72, width: 400, height: 40, text: "REWIND", ink: "$ink" } },
      { op: "add", kind: "graphic", name: "Barra", set: { style: "progressBar", x: 72, y: 40, width: 936, height: 10, color: "$brand", design: { trackColor: "$track" } } },
    ],
    slides: [
      { name: "Portada", theme: "dark", changes: [] },
      { name: "Capitulo claro", theme: "light", tokens: { brand: "#6d28d9" }, changes: [] },
    ],
  });

  assert.equal(expanded.length, 2);
  const darkChanges = expanded[0].recipe.changes as Array<{ set?: { color?: string; ink?: string; design?: { trackColor?: string } } }>;
  const lightChanges = expanded[1].recipe.changes as Array<{ set?: { color?: string; ink?: string; design?: { trackColor?: string } } }>;

  assert.equal(darkChanges[0].set?.color, "#141026");
  assert.equal(darkChanges[1].set?.ink, "#faf3e6");
  assert.equal(darkChanges[2].set?.color, "#ff6b35");
  assert.equal(darkChanges[2].set?.design?.trackColor, "#3a315a");

  assert.equal(lightChanges[0].set?.color, "#faf3e6");
  assert.equal(lightChanges[1].set?.ink, "#141026");
  assert.equal(lightChanges[2].set?.color, "#6d28d9");
  assert.equal(lightChanges[2].set?.design?.trackColor, "#e6d8c3");

  // Token inexistente cuando sí hay tema/tokens lanza un error descriptivo en español.
  assert.throws(
    () => expandSeriesRecipe({
      base: { type: "blank", width: 800, height: 800 },
      shared: [{ op: "edit", layer: "Fondo", set: { color: "$inexistente" } }],
      slides: [{ name: "L1", theme: "dark", changes: [] }, { name: "L2", theme: "light", changes: [] }],
    }),
    /inexistente/i,
  );

  // La unión de paletas para capas panorámicas también resuelve "$token" a hex real antes de comparar.
  const panoramicOverrides = resolveSeriesPanoramicPalettes({
    base: { type: "blank", width: 1080, height: 1350 },
    palette: { colors: ["$bg", "$ink", "$accent"], fonts: ["Anton"] },
    panoramic: [
      { op: "add", kind: "graphic", name: "Cinta", set: { style: "plain", x: 900, y: 200, width: 400, height: 60, color: "$accent" } },
    ],
    slides: [
      { name: "Oscura", theme: "dark", changes: [] },
      { name: "Clara", theme: "light", changes: [] },
    ],
  });
  const mergedColors = panoramicOverrides.get(0)?.get("Cinta")?.colors ?? [];
  assert.ok(mergedColors.includes("#141026"), "Debe resolver $bg del tema oscuro");
  assert.ok(mergedColors.includes("#faf3e6"), "Debe resolver $bg del tema claro");
  assert.ok(mergedColors.includes("#f6d96b"), "Debe resolver $accent del tema oscuro");
  assert.ok(mergedColors.includes("#6d28d9"), "Debe resolver $accent del tema claro");
  assert.ok(!mergedColors.some((c) => c.startsWith("$")), "No deben quedar referencias $token sin resolver");
});

test("Paquete 2.3 · Acabado risografía (semitono) es determinista, preserva alfa y acepta alias", () => {
  assert.ok(documentContract().design.photoFilter.includes("risograph"));

  const photo = makeLayer("photo", "Foto riso", {
    assetId: "studio-taza-cafe",
    design: {
      photoFilter: "risograph",
      photoOverlayColor: "#141026",
      endColor: "#f6d96b",
      density: 20,
      angle: 30,
      photoFilterIntensity: 1,
    },
  });
  assert.doesNotThrow(() => documentSchema.parse(makeDoc([photo])));

  const props = photoDuotoneProps(photo);
  assert.ok(props !== null);
  assert.equal(props.mode, "risograph");
  assert.equal(props.density, 20);
  assert.equal(props.angle, 30);

  // El acuerdo de paleta vigila tanto la tinta como el color de papel.
  const colors = paintedColors(photo);
  assert.ok(colors.includes("#141026"));
  assert.ok(colors.includes("#f6d96b"));

  // Prueba píxel a píxel: zona transparente intacta, oscuridad promedia más tinta que zona clara, y resultado determinista.
  const width = 40;
  const height = 20;
  const buildBuffer = () => {
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        if (x === 0 && y === 0) {
          buf[i + 3] = 0;
          continue;
        }
        const lum = x < width / 2 ? 25 : 235;
        buf[i] = lum;
        buf[i + 1] = lum;
        buf[i + 2] = lum;
        buf[i + 3] = 255;
      }
    }
    return buf;
  };
  const bufA = buildBuffer();
  const bufB = buildBuffer();
  applyRisographToImageData(bufA, width, height, { dark: "#000000", light: "#ffffff", density: 10, angle: 28 });
  applyRisographToImageData(bufB, width, height, { dark: "#000000", light: "#ffffff", density: 10, angle: 28 });
  assert.deepEqual(bufA, bufB, "El acabado risografía debe ser 100 % determinista");
  assert.equal(bufA[3], 0, "Los píxeles transparentes deben permanecer intactos");

  let darkSum = 0;
  let lightSum = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 1; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (x < width / 2) darkSum += bufA[i];
      else lightSum += bufA[i];
    }
  }
  assert.ok(darkSum / (height * (width / 2 - 1)) < lightSum / (height * (width / 2)), "La mitad oscura debe recibir más tinta que la clara");

  // Alias en español en recetas.
  const normalized = normalizeRecipe({
    name: "Riso",
    base: { type: "blank", width: 800, height: 800 },
    changes: [{ op: "add", kind: "photo", name: "Foto", set: { assetId: "studio-taza-cafe", x: 0, y: 0, width: 400, height: 400, photoFilter: "risografía" } }],
  }) as { changes: Array<{ set?: { design?: { photoFilter?: string } } }> };
  assert.equal(normalized.changes[0].set?.design?.photoFilter, "risograph");
});

test("Paquete 2.3 · patternFill raya barras de barChart con contraste automático y valida estilo", () => {
  const bars = makeLayer("graphic", "Barras rayadas", {
    style: "barChart",
    color: "#6d28d9",
    design: {
      chartValues: [20, 60, 100],
      chartHighlightIndex: 2,
      patternFill: true,
    },
  });
  assert.doesNotThrow(() => documentSchema.parse(makeDoc([bars])));

  // Con índice destacado solo raya la barra destacada; sin él raya todas.
  assert.equal(shouldStripeBar(true, 0, 2), false);
  assert.equal(shouldStripeBar(true, 2, 2), true);
  assert.equal(shouldStripeBar(true, 0, undefined), true);
  assert.equal(shouldStripeBar(false, 2, 2), false);

  // Contraste automático de la raya.
  assert.match(barStripeStrokeColor("#141026"), /255, 255, 255/);
  assert.match(barStripeStrokeColor("#f6d96b"), /15, 23, 42/);

  // Rechaza patternFill en donutChart y lo limpia al cambiar de estilo.
  assert.throws(() => documentSchema.parse(makeDoc([
    makeLayer("graphic", "Dona mala", { style: "donutChart", design: { patternFill: true } }),
  ])), /patternFill/);
  assert.equal(patchBadgeDesign(bars, { style: "donutChart" })?.patternFill, undefined);
});
