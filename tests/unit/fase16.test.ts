import assert from "node:assert/strict";
import test from "node:test";
import {
  canShareRenderedSlideFrames,
  motionDeliveryActionLabel,
  planBothMotionSummary,
  resolveSeriesMotionDelivery,
  seriesBothZipFileName,
} from "../../src/editor/exportMotionClipsPlan";
import { buildLocalImageInfo, imageDimensionsOf, opaqueAspectRatioOf } from "../../src/editor/localImageInfo";
import { documentSchema, type LayerData, type TemplateDocument } from "../../src/editor/model";
import { isBackgroundOccluded, paletteWarnings, suggestPalette } from "../../src/editor/paletteAgreement";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition";

/**
 * Pruebas unitarias de la Fase 16.
 * Se amplían lote por lote para auditar cada mejora del motor antes de pasar a la siguiente.
 */

test("Fase 16 · Lote 1: imageDimensionsOf y opaqueAspectRatioOf calculan dimensiones reales y proporción visible", () => {
  // Foto panorámica estándar sin transparencia: no emite opaqueAspectRatio.
  const landscape = imageDimensionsOf(1600, 1000);
  assert.deepEqual(landscape, {
    width: 1600,
    height: 1000,
    aspectRatio: 1.6,
    orientation: "landscape",
  });

  // Recorte transparente en lienzo cuadrado cuyo dibujo es una tira horizontal (como papel rasgado).
  const tornStrip = imageDimensionsOf(1024, 682, {
    left: 0.038,
    top: 0.226,
    right: 0.963,
    bottom: 0.774,
  });
  assert.equal(tornStrip.width, 1024);
  assert.equal(tornStrip.height, 682);
  assert.equal(tornStrip.aspectRatio, 1.5);
  assert.equal(tornStrip.orientation, "landscape");
  // Ancho visible ≈ 947.2 px, alto visible ≈ 373.7 px -> proporción real ≈ 2.53.
  assert.equal(tornStrip.opaqueAspectRatio, 2.53);

  // Recorte transparente alto en lienzo cuadrado (como un personaje esbelto).
  const tallDoodle = imageDimensionsOf(1024, 1024, {
    left: 0.3,
    top: 0.1,
    right: 0.7,
    bottom: 0.9,
  });
  assert.equal(tallDoodle.aspectRatio, 1);
  assert.equal(tallDoodle.orientation, "square");
  assert.equal(tallDoodle.opaqueAspectRatio, 0.5);

  // Caso borde degenerado: opaqueBounds vacío o invertido no produce NaN ni Infinity.
  assert.equal(opaqueAspectRatioOf(1000, 1000, { left: 0.5, top: 0.5, right: 0.5, bottom: 0.8 }), undefined);
  assert.equal(opaqueAspectRatioOf(0, 1000, { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }), undefined);
});

test("Fase 16 · Lote 1: buildLocalImageInfo propaga opaqueAspectRatio y darkOutline junto a width/height", () => {
  const info = buildLocalImageInfo("garabato_local", 1024, 1024, {
    background: "transparent",
    note: "Recorte con trazo oscuro.",
    crop: { focusX: 0.5, focusY: 0.5, photoZoom: 1.2 },
    opaqueBounds: { left: 0.2, top: 0.1, right: 0.8, bottom: 0.9 },
    darkOutline: true,
    dominantColors: ["#f7eee1", "#010101"],
  });

  assert.equal(info.id, "garabato_local");
  assert.equal(info.width, 1024);
  assert.equal(info.height, 1024);
  assert.equal(info.aspectRatio, 1);
  assert.equal(info.orientation, "square");
  assert.equal(info.opaqueAspectRatio, 0.75);
  assert.equal(info.darkOutline, true);
  assert.deepEqual(info.dominantColors, ["#f7eee1", "#010101"]);
});

/** Crea un documento mínimo válido con una capa base `Fondo` oscura y capas adicionales para pruebas de oclusión. */
function makeBgDoc(extraLayers: Partial<LayerData>[]): TemplateDocument {
  const baseLayer: LayerData = {
    id: "bg-0",
    name: "Fondo",
    kind: "background",
    style: "plain",
    x: 0,
    y: 0,
    width: 1080,
    height: 1350,
    color: "#7c2d12",
    ink: "#7c2d12",
    opacity: 1,
    visible: true,
    locked: true,
    rotation: 0,
    text: "",
    font: "Inter Variable",
    fontSize: 24,
    bold: false,
    align: "left",
    assetId: null,
    maskId: null,
    enhanced: false,
    fit: "cover",
    focusX: 0.5,
    focusY: 0.5,
    reflection: false,
    clipTo: null,
    editable: [],
  };
  return documentSchema.parse({
    schemaVersion: 1,
    id: "fase16-lote2",
    type: "template",
    name: "Prueba Fondo Cubierto",
    revision: 1,
    source: null,
    width: 1080,
    height: 1350,
    palette: {
      colors: ["#f8fafc", "#ffffff", "#1e293b", "#0284c7"],
      fonts: ["Inter Variable"],
    },
    layers: [
      baseLayer,
      ...extraLayers.map((partial, idx) => ({
        ...baseLayer,
        id: `extra-${idx + 1}`,
        name: `Extra ${idx + 1}`,
        kind: "graphic" as const,
        locked: false,
        ...partial,
      })),
    ],
  });
}

test("Fase 16 · Lote 2: isBackgroundOccluded, paletteWarnings y suggestPalette omiten un Fondo 100 % cubierto", () => {
  // 1. Fondo oscuro tapado por un rectángulo claro opaco de pantalla completa: 0 PALETTE_COLOR sobre Fondo.
  const coveredByPlain = makeBgDoc([
    { name: "Fondo claro", kind: "graphic", style: "plain", x: 0, y: 0, width: 1080, height: 1350, color: "#f8fafc" },
  ]);
  assert.equal(isBackgroundOccluded(coveredByPlain, 0), true);
  assert.equal(paletteWarnings(coveredByPlain).length, 0);
  assert.equal(suggestPalette(coveredByPlain).colors.includes("#7c2d12"), false);

  // 2. Fondo oscuro tapado por un backgroundAurora de pantalla completa (todos sus colores en paleta): 0 avisos.
  const coveredByAurora = makeBgDoc([
    {
      name: "Aurora clara",
      kind: "background",
      style: "backgroundAurora",
      x: 0,
      y: 0,
      width: 1080,
      height: 1350,
      color: "#f8fafc",
      design: { middleColor: "#ffffff", endColor: "#0284c7", angle: 45, balance: 40 },
    },
  ]);
  assert.equal(isBackgroundOccluded(coveredByAurora, 0), true);
  assert.equal(paletteWarnings(coveredByAurora).length, 0);

  // 3. Si la capa superior tiene transparencia, radio de esquina, mezcla, handDrawn o no cubre todo, Fondo SÍ se vigila.
  const semiTransparent = makeBgDoc([
    { name: "Velo", kind: "graphic", style: "plain", x: 0, y: 0, width: 1080, height: 1350, color: "#f8fafc", opacity: 0.9 },
  ]);
  const rounded = makeBgDoc([
    { name: "Tarjeta", kind: "graphic", style: "plain", x: 0, y: 0, width: 1080, height: 1350, color: "#f8fafc", design: { cornerRadius: 24 } },
  ]);
  const blended = makeBgDoc([
    { name: "Multiply", kind: "graphic", style: "plain", x: 0, y: 0, width: 1080, height: 1350, color: "#f8fafc", blend: "multiply" },
  ]);
  const partial = makeBgDoc([
    { name: "Parcial", kind: "graphic", style: "plain", x: 40, y: 40, width: 1000, height: 1270, color: "#f8fafc" },
  ]);
  for (const visibleBgDoc of [semiTransparent, rounded, blended, partial]) {
    assert.equal(isBackgroundOccluded(visibleBgDoc, 0), false);
    assert.equal(
      paletteWarnings(visibleBgDoc).some((w) => w.code === "PALETTE_COLOR" && w.layer === "Fondo"),
      true,
    );
  }
});

test("Fase 16 · Lote 2: expandSeriesRecipe resuelve base.color con token $bg por tema y por lámina", () => {
  const expanded = expandSeriesRecipe({
    name: "Serie tokens fondo",
    base: { type: "blank", width: 1080, height: 1350, color: "$bg" },
    slides: [
      { name: "Oscura", theme: "dark", tokens: { bg: "#141923" }, changes: [] },
      { name: "Clara", theme: "light", tokens: { bg: "#f6f0e4" }, changes: [] },
    ],
  });
  assert.equal((expanded[0].recipe.base as { color?: string }).color, "#141923");
  assert.equal((expanded[1].recipe.base as { color?: string }).color, "#f6f0e4");
});

test("Fase 16 · Lote 3: resolveSeriesMotionDelivery, etiquetas y nombre de ZIP dual", () => {
  assert.equal(resolveSeriesMotionDelivery(undefined), "single");
  assert.equal(resolveSeriesMotionDelivery(false), "single");
  assert.equal(resolveSeriesMotionDelivery("single"), "single");
  assert.equal(resolveSeriesMotionDelivery(true), "perSlide");
  assert.equal(resolveSeriesMotionDelivery("perSlide"), "perSlide");
  assert.equal(resolveSeriesMotionDelivery("ambos"), "both");
  assert.equal(resolveSeriesMotionDelivery("both"), "both");
  assert.throws(() => resolveSeriesMotionDelivery("todos"), /porLamina inválido/);

  assert.equal(seriesBothZipFileName("El otro nombre del amor", "mp4"), "el-otro-nombre-del-amor-video-y-clips-mp4.zip");
  assert.equal(motionDeliveryActionLabel(true, "both", "MP4", false), "Descargar video y clips MP4 (.zip)");
  assert.equal(motionDeliveryActionLabel(true, "perSlide", "MP4", false), "Descargar clips MP4 (.zip)");
  assert.equal(motionDeliveryActionLabel(true, "single", "MP4", false), "Descargar MP4");
  assert.equal(motionDeliveryActionLabel(true, "both", "MP4", true), "Generando ZIP…");
});

test("Fase 16 · Lote 3: canShareRenderedSlideFrames reutiliza cuadros en láminas normales y separa casos borde", () => {
  // 1. Serie de 2 láminas con animación de entrada + progressSync: "slide": comparten el 100 % de los cuadros.
  const slideA = makeBgDoc([
    {
      name: "Titular A",
      kind: "text",
      style: "plain",
      x: 80,
      y: 200,
      width: 920,
      height: 120,
      text: "Lámina 1",
      color: "#ffffff",
      ink: "#f8fafc",
      motion: { entrance: "fadeUp", step: 0 },
    },
    {
      name: "Barra A",
      kind: "graphic",
      style: "progressBar",
      x: 80,
      y: 50,
      width: 920,
      height: 10,
      color: "#0284c7",
      design: { segments: 2, progress: 50 },
      motion: { entrance: "none", step: 0, progressSync: "slide" },
    },
  ]);
  const slideB = makeBgDoc([
    {
      name: "Titular B",
      kind: "text",
      style: "plain",
      x: 80,
      y: 200,
      width: 920,
      height: 120,
      text: "Lámina 2",
      color: "#ffffff",
      ink: "#f8fafc",
      motion: { entrance: "fadeUp", step: 0 },
    },
  ]);
  slideB.id = "fase16-slide-b";

  const bothNormal = planBothMotionSummary([slideA, slideB], {
    format: "mp4",
    fps: 12,
    maxDimension: 540,
    transition: "fade",
  });
  assert.equal(canShareRenderedSlideFrames(slideA, 0, bothNormal.fullPlan, bothNormal.perSlideSummary.clipPlans[0]), true);
  assert.equal(canShareRenderedSlideFrames(slideB, 1, bothNormal.fullPlan, bothNormal.perSlideSummary.clipPlans[1]), true);
  assert.equal(bothNormal.fullPlan.slides[1].transition, "fade");
  assert.equal(bothNormal.perSlideSummary.clipPlans[1].slides[0].transition, "none");

  // 2. Si una lámina usa progressSync: "series", el clip individual difiere de la serie y NO reutiliza el cuadro.
  const slideSeriesBar = makeBgDoc([
    {
      name: "Barra global",
      kind: "graphic",
      style: "progressBar",
      x: 80,
      y: 50,
      width: 920,
      height: 10,
      color: "#0284c7",
      motion: { entrance: "none", step: 0, progressSync: "series" },
    },
  ]);
  slideSeriesBar.id = "fase16-slide-series";
  const bothSeriesBar = planBothMotionSummary([slideSeriesBar, slideB], {
    format: "mp4",
    fps: 12,
    maxDimension: 540,
  });
  assert.equal(
    canShareRenderedSlideFrames(slideSeriesBar, 0, bothSeriesBar.fullPlan, bothSeriesBar.perSlideSummary.clipPlans[0]),
    false,
  );
  // La lámina hermana sin progressSync: "series" sí sigue reutilizando cuadros.
  assert.equal(
    canShareRenderedSlideFrames(slideB, 1, bothSeriesBar.fullPlan, bothSeriesBar.perSlideSummary.clipPlans[1]),
    true,
  );
});
