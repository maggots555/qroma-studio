import assert from "node:assert/strict";
import test from "node:test";
import { documentSchema, type LayerData, type TemplateDocument } from "../../src/editor/model.ts";
import { anchorChangeSchema } from "../../src/editor/anchorChange.ts";
import { projectRotatedAnchorPatch, rotateLocalPointToWorld, unrotatedLocalTarget } from "../../src/editor/anchorRotation.ts";
import { acceptsBackdropBlur } from "../../src/editor/backdropBlur.ts";
import { acceptsBadgeBorder } from "../../src/editor/badgeBorder.ts";
import { formatChartValue, largestRemainderPercents } from "../../src/editor/chartExtras.ts";
import { barChartGeometry, sparklineGeometry } from "../../src/editor/chartGeometry.ts";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry.ts";
import { acceptsBadgeGradient, patchBadgeDesign } from "../../src/editor/gradientFill.ts";
import { graphics } from "../../src/editor/graphics.ts";
import { paintedColors } from "../../src/editor/paletteAgreement.ts";
import { photoFrameBodyLayer } from "../../src/editor/photoFrame.ts";
import { acceptsPhotoFramePaper, photoFramePaperColor } from "../../src/editor/photoFramePaper.ts";
import { reflectionDrawFrame } from "../../src/editor/photoReflection.ts";
import { contrastFixAdvice, minimumOutlineWidth, outlineHelps } from "../../src/editor/readability.ts";
import { normalizeRecipe } from "../../src/editor/recipeShape.ts";
import { hasShapeContentBox, shapeContentBounds } from "../../src/editor/shapeContentBox.ts";

/** Construye una capa mínima válida para probar cálculos y reglas Zod del documento v1. */
function makeLayer(kind: LayerData["kind"], name: string, overrides: Partial<LayerData> = {}): LayerData {
  return {
    id: `id-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    kind,
    name,
    x: 0,
    y: 0,
    width: 300,
    height: 300,
    rotation: 0,
    visible: true,
    locked: false,
    opacity: 1,
    color: "#2563eb",
    ink: "#0f172a",
    text: "",
    fontSize: 32,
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
    style: "plain",
    editable: [],
    ...overrides,
  };
}

/** Envuelve capas dentro de una plantilla mínima 1080×1350 para pasar por documentSchema. */
function makeDoc(layers: LayerData[]): TemplateDocument {
  return {
    schemaVersion: 1,
    id: "test-paquete-mejoras",
    type: "template",
    name: "Prueba mejoras",
    revision: 1,
    source: null,
    width: 1080,
    height: 1350,
    layers,
  };
}

test("Mejora 1: fondo de papel en marcos fotográficos recortados y forma vectorial arch", () => {
  const stamp = makeLayer("photo", "Estampilla flores", {
    style: "photoStamp",
    assetId: "studio-ramo-flores",
    design: { trackColor: "#f6f1e7" },
  });
  assert.equal(acceptsPhotoFramePaper(stamp), true);
  assert.equal(photoFramePaperColor(stamp), "#f6f1e7");
  assert.equal(documentSchema.safeParse(makeDoc([stamp])).success, true);
  assert.deepEqual(paintedColors(stamp), ["#f6f1e7"]);

  // Los marcos decorativos photoPolaroid y photoFilm ahora aceptan trackColor para teñir su cartulina o celuloide.
  for (const tintedStyle of ["photoPolaroid", "photoFilm"] as const) {
    const tinted = makeLayer("photo", `Foto ${tintedStyle}`, {
      style: tintedStyle,
      assetId: "studio-taza-cafe",
      design: { trackColor: tintedStyle === "photoFilm" ? "#2d2420" : "#f7e8e4" },
    });
    assert.equal(acceptsPhotoFramePaper(tinted), true);
    assert.equal(photoFramePaperColor(tinted), tinted.design?.trackColor ?? null);
    assert.equal(documentSchema.safeParse(makeDoc([tinted])).success, true);
  }

  // Solo el marco plain rechaza trackColor como fondo de papel.
  for (const rejectedStyle of ["plain"] as const) {
    const invalid = makeLayer("photo", `Foto ${rejectedStyle}`, {
      style: rejectedStyle,
      assetId: "studio-taza-cafe",
      design: { trackColor: "#f6f1e7" },
    });
    assert.equal(acceptsPhotoFramePaper(invalid), false);
    assert.equal(photoFramePaperColor(invalid), null);
    assert.equal(documentSchema.safeParse(makeDoc([invalid])).success, false);
    // Cambiar desde un marco con fondo de papel a plain limpia trackColor automáticamente.
    const cleanedPaper = patchBadgeDesign(stamp, { style: rejectedStyle });
    assert.equal(cleanedPaper?.trackColor, undefined);
    const nextStamp = makeLayer("photo", `Foto limpia ${rejectedStyle}`, {
      style: rejectedStyle,
      assetId: "studio-taza-cafe",
      ...(cleanedPaper && Object.keys(cleanedPaper).length ? { design: cleanedPaper } : {}),
    });
    assert.equal(documentSchema.safeParse(makeDoc([nextStamp])).success, true);
  }
  // Cambiar entre dos marcos compatibles conserva el fondo de papel elegido.
  assert.equal(patchBadgeDesign(stamp, { style: "photoArch" })?.trackColor, undefined); // patchBadgeDesign no duplica design cuando no limpia nada.
  assert.equal(patchBadgeDesign(stamp, { style: "photoArch", design: stamp.design })?.trackColor, "#f6f1e7");

  // La forma vectorial arch está registrada y comparte borde, degradado, vidrio y caja interior segura.
  assert.ok(graphics.arch);
  assert.equal(graphics.arch.group, "Editorial");
  const arch = makeLayer("graphic", "Arco galería", {
    style: "arch",
    x: 100,
    y: 120,
    width: 300,
    height: 360,
    design: { gradientFill: true, endColor: "#f3d5a5", badgeBorderWidth: 4, badgeBorderColor: "#0f172a", backdropBlur: 12 },
  });
  assert.equal(acceptsBadgeBorder(arch), true);
  assert.equal(acceptsBadgeGradient(arch), true);
  assert.equal(acceptsBackdropBlur(arch), true);
  assert.equal(hasShapeContentBox(arch), true);
  const archBox = shapeContentBounds(arch);
  assert.ok(archBox.y > arch.y + 70, "La caja interior del arco debe despejar la cúpula semicircular superior");
  assert.equal(documentSchema.safeParse(makeDoc([arch])).success, true);
});

test("Mejora 2: porcentajes exactos al 100 % en donutChart, chartFontSize y chartFormat", () => {
  // Hamilton / mayor resto: 76/198=38.38, 58/198=29.29, 64/198=32.32 -> el resto mayor (.38) va a 76 -> 39+29+32 = 100.
  assert.deepEqual(largestRemainderPercents([76, 58, 64]), [39, 29, 32]);
  assert.equal(largestRemainderPercents([76, 58, 64]).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(largestRemainderPercents([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(largestRemainderPercents([0, 50, 0]), [0, 100, 0]);
  assert.deepEqual(largestRemainderPercents([0, 0]), [0, 0]);

  const donut = makeLayer("graphic", "Dona exacta", {
    style: "donutChart",
    width: 400,
    height: 260,
    design: { chartValues: [76, 58, 64], chartShowValues: true, chartFontSize: 18 },
  });
  const donutGeo = donutChartGeometry(donut);
  const donutSum = donutGeo.slices.reduce((sum, slice) => sum + Number.parseInt(slice.percentText, 10), 0);
  assert.equal(donutSum, 100);
  assert.equal(donutGeo.valueFontSize, 18);
  assert.equal(documentSchema.safeParse(makeDoc([donut])).success, true);

  // Formatos numéricos compactos.
  assert.equal(formatChartValue(42, "number"), "42");
  assert.equal(formatChartValue(42, "percent"), "42%");
  assert.equal(formatChartValue(1500, "currency"), "$1.5k");
  assert.equal(formatChartValue(-20, "currency"), "-$20");

  const bars = makeLayer("graphic", "Barras moneda", {
    style: "barChart",
    width: 500,
    height: 260,
    design: {
      chartValues: [120, 1500],
      chartLabels: ["Ene", "Feb"],
      chartShowValues: true,
      chartFontSize: 20,
      chartFormat: "currency",
    },
  });
  const barGeo = barChartGeometry(bars);
  assert.equal(barGeo.valueFontSize, 20);
  assert.equal(barGeo.bars[0].valueText, "$120");
  assert.equal(barGeo.bars[1].valueText, "$1.5k");
  assert.equal(documentSchema.safeParse(makeDoc([bars])).success, true);

  const spark = makeLayer("graphic", "Tendencia %", {
    style: "sparkline",
    width: 400,
    height: 200,
    design: { chartValues: [12, 48], chartShowValues: true, chartFontSize: 16, chartFormat: "percent" },
  });
  const sparkGeo = sparklineGeometry(spark);
  assert.equal(sparkGeo.valueFontSize, 16);
  assert.equal(sparkGeo.points[1].valueText, "48%");

  // Rechaza chartFontSize / chartFormat en formas no gráficas y los limpia al cambiar estilo.
  const invalidShape = makeLayer("graphic", "Círculo inválido", {
    style: "circle",
    design: { chartFormat: "currency" },
  });
  assert.equal(documentSchema.safeParse(makeDoc([invalidShape])).success, false);
  const cleaned = patchBadgeDesign(bars, { style: "circle" });
  assert.equal(cleaned?.chartFontSize, undefined);
  assert.equal(cleaned?.chartFormat, undefined);
});

test("Mejora 3: anchor con matchRotation y contraste consciente del contorno", () => {
  // Proyección afín exacta de un punto local sobre un objetivo girado 90° horarios.
  const rotated90 = rotateLocalPointToWorld({ x: 100, y: 200 }, 90, 50, 0);
  assert.ok(Math.abs(rotated90.x - 100) < 1e-6);
  assert.ok(Math.abs(rotated90.y - 250) < 1e-6);

  const tiltedPatch = projectRotatedAnchorPatch({ x: 80, y: 300, rotation: -5 }, { x: 20, y: 350, width: 200, height: 40 });
  assert.equal(tiltedPatch.rotation, -5);
  assert.equal(tiltedPatch.width, 200);
  assert.equal(tiltedPatch.height, 40);
  const local = unrotatedLocalTarget({ x: 80, y: 300, width: 400, height: 480, rotation: -5 });
  assert.equal(local.x, 0);
  assert.equal(local.y, 0);
  assert.equal(local.rotation, 0);

  // Esquema de receta y alias en español para matchRotation.
  const schema = anchorChangeSchema(documentSchema.shape.name);
  assert.equal(schema.safeParse({
    op: "anchor", layer: "Pie", to: "Polaroid", side: "center", place: "inside", zone: "caption", matchRotation: true,
  }).success, true);
  const normalized = normalizeRecipe({
    name: "Ancla inclinada",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [{
      op: "anchor", layer: "Pie", to: "Polaroid", side: "center", place: "inside", zone: "caption", heredarRotacion: true,
    }],
  }) as { changes: Array<{ matchRotation?: boolean }> };
  assert.equal(normalized.changes[0].matchRotation, true);

  // Contorno grueso de cómic (7 px sobre 104 px >= 6.24 px) sí protege el contraste; 5 px sigue fallando.
  assert.ok(Math.abs(minimumOutlineWidth(104) - 6.24) < 1e-6);
  assert.equal(outlineHelps(7, 104), true);
  assert.equal(outlineHelps(5, 104), false);

  const advice = contrastFixAdvice({
    ratio: 1.44,
    minimum: 3,
    fontSize: 104,
    bold: false,
    opacity: 1,
    outlineFixesContrast: true,
    minOutlineWidth: minimumOutlineWidth(104),
  });
  assert.equal(advice.recommendedOutlineWidth, 7);
  assert.match(advice.hint ?? "", /textOutlineWidth/);
});

test("Reflejo en marcos recortados: bodyHeight separa el marco del reflejo y reflectionDrawFrame no duplica flipY", () => {
  const stamp = makeLayer("photo", "Estampilla reflejada", {
    style: "photoStamp",
    width: 300,
    height: 400,
    reflection: true,
    design: { trackColor: "#f6f1e7", badgeBorderWidth: 3, badgeBorderColor: "#9c3d2d" },
  });
  // Sin reflejo (alto igual), reutiliza la misma referencia de capa.
  assert.equal(photoFrameBodyLayer(stamp, 400), stamp);
  // Con franja de reflejo (cuerpo de 312 px), el marco solo usa 312 px y nunca invade los 88 px del reflejo.
  const body = photoFrameBodyLayer(stamp, 312);
  assert.equal(body.height, 312);
  assert.equal(body.width, 300);

  // Cuando usa el lienzo auxiliar ya recortado y volteado (`usesFramedBody: true`), el reflejo toma `(0, bodyHeight)` y apaga flipY.
  const framedRefl = reflectionDrawFrame({
    width: 300, reflectionHeight: 88, bodyHeight: 312,
    drawX: 20, drawY: 15, drawWidth: 260, drawHeight: 280,
    opacity: 0.4, flipY: true, usesFramedBody: true,
  });
  assert.deepEqual(framedRefl, {
    width: 300, height: 88, x: 0, y: 312, imageWidth: 300, imageHeight: 312, opacity: 0.4, flipY: false,
  });

  // En la ruta directa sin buffer conserva el encuadre de la imagen y el indicador flipY.
  const directRefl = reflectionDrawFrame({
    width: 300, reflectionHeight: 88, bodyHeight: 312,
    drawX: 20, drawY: 15, drawWidth: 260, drawHeight: 280,
    opacity: 0.4, flipY: false, usesFramedBody: false,
  });
  assert.deepEqual(directRefl, {
    width: 300, height: 88, x: 20, y: 297, imageWidth: 260, imageHeight: 280, opacity: 0.4, flipY: false,
  });
});
