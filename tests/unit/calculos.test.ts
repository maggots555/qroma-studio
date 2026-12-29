import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseCliImageEntries } from "../../scripts/qroma-local-images.mjs";
import { readRecipeFile } from "../../scripts/qroma-recipe-file.mjs";
import { sourceFingerprint } from "../../scripts/qroma-source-stamp.mjs";
import { documentContract } from "../../src/editor/documentContract";
import { blank, copyTemplate, documentSchema, kinds, layer, layerSchema, paletteSchema, resizeCanvas, assetIds, type LayerData } from "../../src/editor/model";
import { remapLayerAssetRefs } from "../../src/editor/layerAssetRefs";
import {
  autoEdgeFraction, connectorBezier, connectorBounds, connectorDashArray, connectorFraction, connectorPathPoints,
  connectorPoints, connectorReportPath, connectorStroke, detachConnectorEnds, scaledConnector,
} from "../../src/editor/connectors";
import { patchConnectorStyle } from "../../src/editor/connectorStylePatch";
import { pointAlongPathFromEnd, trimPolylineFromEnd } from "../../src/editor/connectorRouting";
import { connectorMagneticSnap, connectorSideOfEndpoint, isInteriorEndpoint, resolveConnectChange } from "../../src/editor/connectorPorts";
import { movePhotoCrop, photoCropBox } from "../../src/editor/photoCrop";
import {
  contrastFixAdvice, contrastRatio, glyphSamplePoints, minimumReadableContrast, outlineHelps,
} from "../../src/editor/readability";
import { normalizeRecipe } from "../../src/editor/recipeShape";
import { expandSeriesRecipe, selectSeriesSlides, slideFileSlug } from "../../src/editor/seriesComposition";
import { acceptsWordStyles, resolveStyleWordIndex, resolveStyleWordIndices, resolveWordStyles, styleWord, textLineWordRanges, textWords } from "../../src/editor/wordStyles";
import { styleWordChangeSchema } from "../../src/editor/styleWordChange";
import { anchorChangeSchema } from "../../src/editor/anchorChange";
import { detachedUnitWarnings, joinDetachedUnitInText } from "../../src/editor/detachedUnitWarning";
import { wrongPaintFieldWarnings } from "../../src/editor/paintFieldWarning";
import {
  acceptsContainerPadding, badgeContentBounds, badgeCornerRadius, badgeOuterSizeForInner, badgeTextBox, innerTextLayer,
} from "../../src/editor/badgeLayout";
import { formatChangeError, formatSeriesSlideError } from "../../src/editor/recipeErrorContext";
import { acceptsBadgeBorder, badgeBorderProps, borderedGraphicStyles, isBorderedGraphicStyle, shapeBorderGeometry } from "../../src/editor/badgeBorder";
import { bubbleSizeForContent, findBubbleForText, findTextInsideBubble, fitBubbleAndTextPatches, fitBubblePatchToText, recommendBubbleForText } from "../../src/editor/bubbleFit";
import { bubbleOverlapWarnings, bubblePartBounds } from "../../src/editor/bubbleOverlapWarning";
import { connectorCrossingWarnings, optimizeConnectorPorts } from "../../src/editor/connectorClearance";
import { fitContainerGroupPatches, resolveFitContainerOperation } from "../../src/editor/containerGroupFit";
import { contactSheetLayout, seriesContactBadge, seriesContactSheetLayout } from "../../src/editor/contactSheet";
import {
  acceptsClipFrame, canClipLayer, clipFrameCandidates, clipFrameInset,
  detachClipTargets, effectiveLayerBounds, remapClipTarget, updateClipReferences,
} from "../../src/editor/layerClip";
import { acceptsLayerFlip, layerFlipState } from "../../src/editor/layerFlip";
import {
  contentBoxGraphicStyles, contentZoneOptionsFor, hasShapeContentBox, layerContentBounds, layerContentZones, shapeContentBounds,
} from "../../src/editor/shapeContentBox";
import { acceptsDecorativeText, decorativeTextPatch, isDecorativeText } from "../../src/editor/textDecorative";
import { anchorSpanTargetWidth, hasTextSpanSelector, resolveTextSpanLocalBox } from "../../src/editor/textAnchorSpan";
import { coveredTextWarnings } from "../../src/editor/textCoverageWarning";
import { captureLayerGroup, createLayerGroup, insertGroupBlock, removeLayerFromDocument, transformLayerGroup } from "../../src/editor/layerGroups";
import { anchorOrigin, edgeOrigin, insetBox } from "../../src/editor/layerLayout";
import { buildLocalImageInfo, imageOrientation } from "../../src/editor/localImageInfo";
import { speedLinesPath, speedLinesSettings } from "../../src/editor/speedLinesGeometry";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { framePath, frameThickness, isFrameStrokeStyle } from "../../src/editor/frameGeometry";
import { acceptsShapeShadow, defaultShapeShadowColor, shapeShadowProps } from "../../src/editor/shapeShadow";
import { stripReflectionDesign } from "../../src/editor/photoReflection";
import { designLimits, graphicStylePaint, techDesignOf } from "../../src/editor/designs";
import { acceptsLayerBlend, layerBlendProps } from "../../src/editor/layerBlend";
import { defaultTextShadowColor, textEffects, wordShadowCanvasColor } from "../../src/editor/textEffects";
import { isTextExtruded, textEffectsWithoutShadow, textExtrusionPlan } from "../../src/editor/textExtrusion";
import { decorativePhotoLayout, isDecorativePhotoFrame } from "../../src/editor/photoDecorativeFrames";
import { encodeQrMatrix, QR_MAX_BYTES, QR_MAX_BYTES_H } from "../../src/editor/qrEncoder";
import { VERSION_SPECS_H, VERSION_SPECS_M } from "../../src/editor/qrVersionSpecs";
import { isModuleInLogoHole, isQrCodeStyle, qrCodeGeometry, qrLogoDrawBox } from "../../src/editor/qrCodeGeometry";
import { decodeQrMatrix } from "./qrDecoder";
import { measureQrCode } from "../../src/editor/qrCodeWarnings";
import { paintedColors, paletteFromBrandColors, paletteWarnings, suggestPalette } from "../../src/editor/paletteAgreement";
import { matchesPalette, matchesPaletteColor } from "../../src/editor/colorHarmony";
import { orphanWordWarnings } from "../../src/editor/orphanWordWarning";
import { comicMemePoster, memePoster, quotePoster } from "../../src/editor/posterPresets";
import { concertPoster, eventInvitation, eventStory } from "../../src/editor/editorialPresets";
import { generalGraphicStyles } from "../../src/editor/generalGraphics";
import { editorialPatterns, grainUnit, halftoneProgress } from "../../src/editor/editorialPatterns";
import { beforeAfterMemePreset, expectationRealityMemePreset, faceOffMemePreset } from "../../src/editor/memePresets";
import { safeAreaForDocument } from "../../src/editor/safeArea";
import { normalizedRatio, photoVisibleBounds } from "../../src/editor/opaqueBounds";
import { resolveAddLayerIndex } from "../../src/editor/addLayerOrder";
import { borderDashPattern, clippedBorderDashPattern } from "../../src/editor/badgeBorder";
import { acceptsBadgeGradient, shapeFillProps } from "../../src/editor/gradientFill";
import { editorialGraphicStyles, isEditorialGraphicStyle } from "../../src/editor/editorialGraphics";
import { infographicGraphicStyles } from "../../src/editor/infographicGraphics";
import { arrangeLayerPositions } from "../../src/editor/layerLayout";
import { progressBarGeometry } from "../../src/editor/progressBarGeometry";
import {
  compactMeasurementReport, countWarningsBySeverity, isInfoWarning, orderMeasurementReport,
  sortWarningsBySeverity, warningsOnlyMeasurementReport,
} from "../../src/editor/compactMeasurement";
import { compactCatalogImages, compactCatalogSchema, compactCatalogStyles, compactStyleNote } from "../../src/editor/compactCatalog";
import {
  applyCatalogPhotoLimit, filterCompactSchemaOperations, filterFullSchemaOperations, validateCatalogQueryFilters,
} from "../../src/editor/catalogFilters";
import { missingGlyphWarnings, supportedSymbolsCatalog, unsupportedGlyphs } from "../../src/editor/glyphSupport";
import {
  analyzeCardContainer, fitContainerPatch, measuredCardInnerMargins,
} from "../../src/editor/containerFit";
import { containerEmptySpaceWarnings } from "../../src/editor/emptySpaceWarning";
import { canvasFontSpec, fontFamilyStack } from "../../src/editor/typography";
import {
  createDefaultOutputSubdir, downloadDirCandidates, obsoleteSlideFilenames, outputFolderPrefix, parseXdgDownloadDir, resolveDefaultOutputDirectory,
} from "../../scripts/qroma-output-dir.mjs";
import { maxPreviewSide, previewDimensions } from "../../src/editor/previewSize";
import { photoSampleGroups, photoSamples } from "../../src/editor/photoCatalog";
import {
  categoryForPhotoGroup,
  filterCatalogImagesByCategory,
  filterCatalogImagesByQuery,
  isPhotoCatalogCategory,
  photoCategoryCounts,
  photoCategoryOf,
  photoMatchesQuery,
} from "../../src/editor/photoCatalogFilter";
import { garabatoMetadata, memeMetadata, photoFacings, photoMetadataOf } from "../../src/editor/garabatoMetadata";
import { highlightSplitWarnings } from "../../src/editor/highlightSplitWarning";
import { wordBreakWarnings } from "../../src/editor/wordBreakWarning";
import { photoCanvasFilter, photoOverlayProps, photoStickerInset, photoStickerProps, photoToneAdjustments } from "../../src/editor/photoStyle";
import { measurePhotoMetrics, photoMetricWarnings } from "../../src/editor/photoMetrics";
import { buildHarmonyPaletteFromColors, extractDominantColors, okLabToHex } from "../../src/editor/photoPalette";
import { selectionTransformPatches, transformLayerSelection } from "../../src/editor/selectionTransform";
import {
  acceptsTextBalance, balanceParagraphText, computeBalancedBreaks, isTextBalanced, textBalancePatch, unbalancedLinesWarnings,
} from "../../src/editor/textBalance";
import { textLineWarnings } from "../../src/editor/textLineWarnings";
import {
  acceptsPhotoShadow, photoShadowDefaults, photoShadowKonvaProps, photoShadowNeedsFrameBuffer, photoShadowProps,
} from "../../src/editor/photoShadow";
import {
  acceptsTextGradient, hasTextGradient, localGlyphGradientEndpoints, sampleTextGradientHex,
  textFillProps, textGradientBox, textGradientEndpoints,
} from "../../src/editor/textGradient";
import { acceptsShapeBlur, photoUsesFramedBlur, shapeBlurCacheConfig, shapeBlurRadius } from "../../src/editor/shapeBlur";
import { acceptsBackdropBlur, backdropBlurRadius } from "../../src/editor/backdropBlur";
import { effectiveTextOpacity } from "../../src/editor/contrastProbes";
import {
  contrastInkOnHex,
  formatChartValue,
  parseChartColorsString,
  parseChartLabelsInput,
  seedChartColorsForSeries,
} from "../../src/editor/chartExtras";
import {
  barChartGeometry, effectiveChartValues, formatChartValuesInput, isChartStyle, isDonutChartStyle,
  parseChartValuesInput, sparklineGeometry,
} from "../../src/editor/chartGeometry";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry";
import { applyDuotoneToImageData, photoDuotoneProps } from "../../src/editor/photoDuotone";
import { acceptsPhotoFade, photoFadeProps } from "../../src/editor/photoFade";
import {
  borderGradientAngleOf,
  borderStrokePaintProps,
  hasBorderGradient,
  strokeLinearGradientEndpoints,
} from "../../src/editor/borderGradient";
import { handDrawnGraphicStyles, isHandDrawnGraphicStyle } from "../../src/editor/handDrawnGraphics";
import { auroraBackgroundGeometry, defaultAuroraAngle, defaultAuroraBalance, isAuroraStyle } from "../../src/editor/auroraBackground";
import {
  isRatingStarsStyle,
  progressFromRatingValue,
  ratingStarsGeometry,
  ratingValueFromProgress,
} from "../../src/editor/ratingStarsGeometry";
import { isTextRing, isTextRingStyle, textRingStartAngle } from "../../src/editor/textRing";
import { defaultTextShadowOffset } from "../../src/editor/textEffects";
import { photoFrameClip } from "../../src/editor/photoFrame";
import { acceptsPhotoVignette, photoVignetteProps } from "../../src/editor/photoVignette";
import { acceptsTextHollow, isTextHollow, textHollowStrokeColor, textHollowStrokeWidth } from "../../src/editor/textHollow";
import { acceptsTextClipFrame } from "../../src/editor/layerClip";
import { documentTextLayersForFonts } from "../../src/editor/fonts";
import { acceptsTextVerticalAlign, effectiveVerticalAlign, verticalTextOffset } from "../../src/editor/textVerticalAlign";
import {
  acceptsTextHighlight, groupHighlightRuns, highlightPillRect, textHighlightProps, wordHighlightPills, wordHighlightSidePadding,
} from "../../src/editor/textHighlight";
import { acceptsLineDash, formatRuleLinePx, measuredRuleLine, ruleLineGeometry, ruleLineThickness } from "../../src/editor/ruleLineGeometry";
import {
  applyAddRotationPivot, applyEditRotationPivot, normalizeRotationPivot, resolveRotateChange,
  rotateLayerPatch, rotationPivotPoint, rotationPivots,
} from "../../src/editor/layerRotation";
import { shapeNotes } from "../../src/editor/shapeNotes";
import { recipeValidationHint } from "../../src/editor/recipeValidationHints";
import {
  acceptsBubbleTail, bubbleContentBounds, bubbleContentBox, bubbleContentRatios, bubblePath, bubbleStyles, bubbleTailSides,
} from "../../src/editor/bubbleGeometry";
import { isReactionGraphicStyle, reactionGraphicStyles } from "../../src/editor/reactionGraphics";
import { graphics } from "../../src/editor/graphics";
import { scaledLayerDesign } from "../../src/editor/layerResize";
import { isPlainGraphicRect, rectBorderGeometry, rectContentBounds, rectCornerRadius } from "../../src/editor/rectDesign";
import { exportFileName, normalizedExportQuality } from "../../src/editor/exportFormat";
import {
  acceptsTextCurve, curveBaseRadius, curvePointAtAngle, effectiveTextCurve, hasCurvedText,
  rotatedGlyphBounds, unionBounds,
} from "../../src/editor/textCurve";
import { changeLayerFont } from "../../src/editor/typography";

test("el contraste usa 4.5 en el texto chico y 3 en un título grande", () => {
  assert.equal(minimumReadableContrast(12, false), 4.5);
  assert.equal(minimumReadableContrast(18, true), 4.5);
  assert.equal(minimumReadableContrast(18.66, true), 3);
  assert.equal(minimumReadableContrast(24, false), 3);
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 255, g: 255, b: 255 };
  assert.ok(Math.abs(contrastRatio(black, white) - 21) < 0.05);
  assert.ok(Math.abs(contrastRatio(black, black) - 1) < 0.001);
  assert.equal(outlineHelps(1, 20), false);
  assert.equal(outlineHelps(2, 10), true);
  assert.deepEqual(glyphSamplePoints({ x: 0, y: 0, width: 0, height: 10 }), []);
});

test("el encuadre de la foto no se sale del marco", () => {
  const frame = {
    width: 200, height: 100, fit: "contain" as const, focusX: 0.5, focusY: 0.5,
    reflection: false, photoZoom: 1,
  };
  const box = photoCropBox(frame, { width: 100, height: 100 });
  assert.equal(box.x, 50);
  assert.equal(box.y, 0);
  const moved = movePhotoCrop(frame, { width: 100, height: 100 }, { x: 1000, y: 0 });
  assert.equal(moved.focusX, 1);
  assert.equal(moved.focusY, 0.5);
  const reflected = photoCropBox({ ...frame, reflection: true, fit: "cover" }, { width: 100, height: 100 });
  assert.equal(reflected.height, 78);
  const customReflected = photoCropBox(
    { ...frame, reflection: true, fit: "cover", design: { reflectionHeight: 0.35 } },
    { width: 100, height: 100 },
  );
  assert.equal(customReflected.height, 65);
});

test("un extremo fijo sigue la caja de su capa, no la del conector", () => {
  const item = { connector: { start: { x: 0.5, y: 0.5, layerId: "foto" }, end: { x: 1, y: 0.5 } } } as LayerData;
  const points = connectorPoints(item, new Map([
    ["foto", { x: 100, y: 20, width: 200, height: 80, rotation: 0 }],
  ]));
  assert.deepEqual(points.start, { x: 200, y: 60 });
  const center = connectorFraction({ x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { x: 50, y: 25 });
  assert.deepEqual(center, { x: 0.5, y: 0.5 });
  const turned = connectorFraction({ x: 0, y: 0, width: 100, height: 100, rotation: 90 }, { x: 0, y: 100 });
  assert.ok(Math.abs(turned.x - 1) < 1e-9);
  assert.ok(Math.abs(turned.y) < 1e-9);
  const short = connectorStroke(
    { connector: { thickness: 20, startCap: "arrow", endCap: "arrow" } } as LayerData,
    { start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
  );
  assert.ok(short.pointerLength <= 10);
});

test("el estilo sigue a la palabra aunque se inserte otra en medio", () => {
  assert.deepEqual(textWords("Hola, mundo"), ["Hola,", "mundo"]);
  const styles = resolveWordStyles("Rojo verde azul", {
    text: "Rojo azul",
    words: [{ index: 0, ink: "#ff0000" }, { index: 1, ink: "#0000ff" }],
  });
  assert.equal(styles.get(0)?.ink, "#ff0000");
  assert.equal(styles.get(2)?.ink, "#0000ff");
  assert.equal(styles.has(1), false);
  const item = layer("text", "Titular", { text: "Uno dos", wordStyles: { text: "Uno dos", words: [{ index: 1, bold: true }] } });
  const cleared = styleWord(item, 1, null);
  assert.equal(cleared, undefined);
});

test("la receta de Gemini guarda fondo como background y la foto como assetId", () => {
  const recipe = normalizeRecipe({
    changes: [{ op: "agregar", kind: "fondo", photoId: "studio-laptop", opacity: 80 }],
  }) as { name: string; changes: Array<{ op: string; kind: string; set: { assetId?: string; opacity?: number } }> };
  assert.equal(recipe.name, "Anuncio");
  assert.equal(recipe.changes[0].op, "add");
  assert.equal(recipe.changes[0].kind, "background");
  assert.equal(recipe.changes[0].set.assetId, "studio-laptop");
  assert.equal(recipe.changes[0].set.opacity, 0.8);
});

test("un alias cae en un campo del documento y una clave ajena no se traduce", () => {
  // La lista de alias queda cerrada: el destino se importa del esquema, no se copia aquí.
  const recipe = normalizeRecipe({
    changes: [{
      op: "agregar", kind: "fondo", photoId: "studio-laptop", align: "izquierda", inventado: "no-es-campo",
    }],
  }) as {
    changes: Array<{ op: string; kind: string; inventado?: string; set: { assetId?: string; align?: string } }>;
  };
  const change = recipe.changes[0];
  assert.equal(change.op, "add");
  assert.equal(change.kind, "background");
  assert.ok((kinds as readonly string[]).includes(change.kind));
  assert.equal(change.set.assetId, "studio-laptop");
  assert.ok("assetId" in layerSchema.shape);
  assert.equal(change.set.align, "left");
  assert.ok(documentContract().align.includes(change.set.align));
  // Una clave que el documento no tiene sigue igual, para que el esquema estricto la rechace.
  assert.equal("inventado" in layerSchema.shape, false);
  assert.equal(change.inventado, "no-es-campo");

  // to ya es legal en un ancla o un conector. En un add no se convierte en otro campo.
  const misplaced = normalizeRecipe({
    changes: [{ op: "add", kind: "text", name: "Nota", to: "Placa" }],
  }) as { changes: Array<Record<string, unknown>> };
  const added = misplaced.changes[0];
  assert.equal(added.op, "add");
  assert.equal(added.to, "Placa");
  assert.equal(added.layer, undefined);
  assert.equal("x" in added, false);
});

test("el borde configurable solo se dibuja en distintivos rellenos y se apaga al pasar a marco", () => {
  const plate = layer("badge", "Precio", {
    style: "badgeCut",
    ink: "#f8fafc",
    design: { badgeBorderWidth: 2, badgeBorderColor: "#38d9c0" },
  });
  assert.equal(acceptsBadgeBorder(plate), true);
  assert.deepEqual(badgeBorderProps(plate), { stroke: "#38d9c0", strokeWidth: 2, lineJoin: "round" });
  // Si no se especifica color propio, el borde hereda la tinta del distintivo.
  assert.equal(badgeBorderProps({ ...plate, design: { badgeBorderWidth: 1.5 } }).stroke, "#f8fafc");
  const outline = { ...plate, style: "badgeOutline" as const };
  assert.equal(acceptsBadgeBorder(outline), false);
  assert.deepEqual(badgeBorderProps(outline), {});
  assert.equal(patchBadgeDesign(plate, { style: "badgeOutline" })?.badgeBorderWidth, 0);
});

test("los marcos vectoriales respetan design.stroke y el halo radial no admite sombra corta", () => {
  assert.equal(isFrameStrokeStyle("photoCorners"), true);
  assert.equal(isFrameStrokeStyle("frame"), true);
  assert.equal(isFrameStrokeStyle("ovalFrame"), true);
  assert.equal(isFrameStrokeStyle("spotlight"), false);
  const thin = frameThickness(300, 200, 30);
  const thick = frameThickness(300, 200, 200);
  assert.ok(thin < frameThickness(300, 200, 100));
  assert.ok(thick > frameThickness(300, 200, 100));
  assert.notEqual(framePath("photoCorners", 300, 200, { stroke: 30 }), framePath("photoCorners", 300, 200, { stroke: 150 }));
  assert.ok(framePath("frame", 300, 200, { stroke: 50 }).includes("M0 0H300V200H0Z"));
  assert.equal(acceptsShapeShadow({ kind: "graphic", style: "spotlight" }), false);
  assert.equal(acceptsShapeShadow({ kind: "graphic", style: "photoCorners" }), true);
});

test("los conectores con codo calculan vértices a 90° y 45° y su caja los incluye", () => {
  const endpoints = { start: { x: 0, y: 0 }, end: { x: 200, y: 100 } };
  const straight = connectorPathPoints({ connector: { route: "straight" } } as LayerData, endpoints);
  assert.deepEqual(straight, [{ x: 0, y: 0 }, { x: 200, y: 100 }]);

  const elbow = connectorPathPoints({ connector: { route: "elbow", bend: 0.5 } } as LayerData, endpoints);
  assert.deepEqual(elbow, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }]);

  // Con puertos right -> left, el codo respeta la salida horizontal incluso cuando la distancia vertical es mayor.
  const rightToLeft = connectorPathPoints(
    {
      connector: {
        route: "elbow",
        bend: 0.5,
        start: { x: 1, y: 0.5, layerId: "origen" },
        end: { x: 0, y: 0.5, layerId: "destino" },
      },
    } as LayerData,
    { start: { x: 100, y: 300 }, end: { x: 180, y: 100 } },
  );
  assert.deepEqual(rightToLeft, [
    { x: 100, y: 300 }, { x: 140, y: 300 }, { x: 140, y: 100 }, { x: 180, y: 100 },
  ]);

  // Con puertos bottom -> top, el codo respeta la salida vertical incluso cuando la distancia horizontal es mayor.
  const bottomToTop = connectorPathPoints(
    {
      connector: {
        route: "elbow",
        bend: 0.5,
        start: { x: 0.5, y: 1, layerId: "origen" },
        end: { x: 0.5, y: 0, layerId: "destino" },
      },
    } as LayerData,
    { start: { x: 100, y: 100 }, end: { x: 400, y: 180 } },
  );
  assert.deepEqual(bottomToTop, [
    { x: 100, y: 100 }, { x: 100, y: 140 }, { x: 400, y: 140 }, { x: 400, y: 180 },
  ]);

  // Con puertos perpendiculares (right -> top), traza una esquina limpia en L de un solo quiebre.
  const cornerL = connectorPathPoints(
    {
      connector: {
        route: "elbow",
        start: { x: 1, y: 0.5, layerId: "origen" },
        end: { x: 0.5, y: 0, layerId: "destino" },
      },
    } as LayerData,
    { start: { x: 100, y: 100 }, end: { x: 260, y: 220 } },
  );
  assert.deepEqual(cornerL, [{ x: 100, y: 100 }, { x: 260, y: 100 }, { x: 260, y: 220 }]);

  // Con connectorPoints y auto: true, también se preserva el eje elegido automáticamente.
  const autoConnector = {
    x: 0, y: 0, width: 100, height: 100, rotation: 0, kind: "graphic", style: "connector",
    connector: {
      route: "elbow",
      bend: 0.5,
      start: { x: 0.5, y: 0.5, layerId: "a", auto: true },
      end: { x: 0.5, y: 0.5, layerId: "b", auto: true },
    },
  } as LayerData;
  const frames = new Map([
    ["a", { x: 0, y: 200, width: 100, height: 100, rotation: 0 }],
    ["b", { x: 160, y: 20, width: 100, height: 300, rotation: 0 }],
  ]);
  const autoPoints = connectorPoints(autoConnector, frames);
  assert.equal(autoPoints.axes?.start, "horizontal");
  assert.equal(autoPoints.axes?.end, "horizontal");

  // Con dx=200 y dy=100, el tramo a 45° avanza 100 en X y 100 en Y; con bend=0.2, el tramo inicial mide 20 px.
  const chamfer = connectorPathPoints({ connector: { route: "chamfer", bend: 0.2 } } as LayerData, endpoints);
  assert.deepEqual(chamfer, [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 120, y: 100 }, { x: 200, y: 100 }]);

  const bounds = connectorBounds({ connector: { route: "elbow", thickness: 4, startCap: "dot", endCap: "none" } } as LayerData, endpoints);
  assert.ok(bounds.x <= -5 && bounds.width >= 207);
  assert.ok(bounds.y <= -5 && bounds.height >= 107);

  // En un codo con tramo inicial corto (bend=0.1 en chamfer de 120x100 -> tramo inicial de 2 px), la flecha no rebasa el primer quiebre.
  const tightArrow = connectorStroke(
    { connector: { route: "chamfer", bend: 0.1, thickness: 10, startCap: "arrow", endCap: "none" } } as LayerData,
    { start: { x: 0, y: 0 }, end: { x: 120, y: 100 } },
  );
  assert.ok(tightArrow.pointerLength <= 2.01);

  // En cajas diminutas y stroke al máximo, los marcos nunca invierten su hueco interior.
  assert.ok(frameThickness(4, 4, 300) < 2);
  assert.deepEqual(documentContract().connector.routes, ["straight", "elbow", "chamfer", "curve", "bracket"]);
  assert.deepEqual(stripReflectionDesign({ reflectionOpacity: 0.3, reflectionHeight: 0.2, symbolColor: "#ffffff" }), { symbolColor: "#ffffff" });
  assert.equal(stripReflectionDesign({ reflectionOpacity: 0.3 }), undefined);
});

test("la mezcla y la sombra de color no cambian el dibujo si no se eligen", () => {
  assert.equal(designLimits.textOutlineWidth.max, 64);
  assert.deepEqual(documentContract().blend, ["multiply", "screen", "overlay"]);
  assert.equal(acceptsLayerBlend({ kind: "background" }), false);
  assert.equal(acceptsLayerBlend({ kind: "photo" }), true);
  // Sin modo, el grupo no se aplana. Con modo, la capa se combina una sola vez.
  assert.deepEqual(layerBlendProps(undefined), {});
  assert.deepEqual(layerBlendProps("multiply"), { globalCompositeOperation: "multiply", isolated: true });

  assert.equal(textEffects(undefined, 80).shadowColor, undefined);
  assert.equal(textEffects({ textShadowOpacity: 1, textShadowColor: "#ff00aa" }, 80).shadowColor, "#ff00aa");
  assert.equal(textEffects({ textShadowOpacity: 0.4 }, 40).shadowColor, defaultTextShadowColor);
  assert.equal(shapeShadowProps(0.4, 100, 40).shadowColor, defaultShapeShadowColor);
  assert.equal(shapeShadowProps(0.4, 100, 40, { x: 1, y: 1 }, "#00ff00").shadowColor, "#00ff00");
  assert.deepEqual(shapeShadowProps(0, 100, 40), {});

  const recipe = normalizeRecipe({
    changes: [{
      op: "add", kind: "text", name: "Titular", blend: "screen",
      set: { text: "Hola", textShadowColor: "#ff00aa", shapeShadowColor: "#112233", textOutlineWidth: 64 },
    }],
  }) as {
    changes: Array<{ set: { blend?: string; design?: { textShadowColor?: string; shapeShadowColor?: string; textOutlineWidth?: number } } }>;
  };
  assert.equal(recipe.changes[0].set.blend, "screen");
  assert.equal(recipe.changes[0].set.design?.textShadowColor, "#ff00aa");
  assert.equal(recipe.changes[0].set.design?.shapeShadowColor, "#112233");
  assert.equal(recipe.changes[0].set.design?.textOutlineWidth, 64);
});

test("el acuerdo avisa el color o la fuente que se sale y no regaña si no existe", () => {
  const quiet = quotePoster();
  assert.equal(documentSchema.safeParse(quiet).success, true);
  assert.equal(documentSchema.safeParse(memePoster()).success, true);
  assert.deepEqual(paletteWarnings(quiet), []);
  assert.deepEqual(paletteWarnings(memePoster()), []);
  const stray = {
    ...quiet,
    layers: quiet.layers.map((item) => item.kind === "text" && item.name === "Firma"
      ? { ...item, font: "Georgia" as const, ink: "#00ff00" }
      : item),
  };
  const warnings = paletteWarnings(stray);
  assert.ok(warnings.some((warning) => warning.code === "PALETTE_COLOR" && warning.layer === "Firma" && warning.value === "#00ff00"));
  assert.ok(warnings.some((warning) => warning.code === "PALETTE_FONT" && warning.layer === "Firma" && warning.value === "Georgia"));
  const open = { ...quiet, palette: undefined };
  assert.deepEqual(paletteWarnings(open), []);
  const suggested = suggestPalette(memePoster());
  assert.ok(suggested.colors.length >= 2 && suggested.colors.length <= 8);
  assert.ok(suggested.fonts.length >= 1 && suggested.fonts.length <= 2);
  assert.deepEqual(paletteWarnings({ ...memePoster(), palette: suggested }), []);
  const empty = layer("text", "Vacío", { text: "", ink: "#ff00aa", font: "Georgia" });
  const quietDoc = { ...quiet, layers: [...quiet.layers, empty] };
  assert.equal(paletteWarnings(quietDoc).some((warning) => warning.layer === "Vacío"), false);
  const marked = layer("text", "Marcada", {
    text: "Hola mundo", ink: "#1f2933", font: "Fraunces",
    wordStyles: { text: "Hola mundo", words: [{ index: 1, ink: "#00ff00" }] },
  });
  assert.ok(paletteWarnings({ ...quiet, layers: [...quiet.layers, marked] })
    .some((warning) => warning.code === "PALETTE_COLOR" && warning.layer === "Marcada" && warning.value === "#00ff00"));
});

test("el acuerdo del kit toma hasta ocho colores y no inventa un logo", () => {
  const fromKit = paletteFromBrandColors(
    ["#0F172A", "#2563eb", "no-color", "#0f172a", "#38bdf8", "#10b981", "#f59e0b", "#f8fafc", "#e11d48", "#7c3aed", "#14b8a6"],
    ["Fraunces", "Fraunces", "Georgia"],
  );
  assert.deepEqual(fromKit, {
    colors: ["#0f172a", "#2563eb", "#38bdf8", "#10b981", "#f59e0b", "#f8fafc", "#e11d48", "#7c3aed"],
    fonts: ["Fraunces", "Georgia"],
  });
  assert.equal(paletteFromBrandColors([]), null);
  assert.deepEqual(paletteFromBrandColors(["#112233"]), {
    colors: ["#112233", "#111111"],
    fonts: ["Arial"],
  });
});

test("el acuerdo revisa symbolColor y resizeCanvas escala contornos y bordes", () => {
  const base = quotePoster();
  const logo = layer("logo", "Emblema", {
    style: "brandSpark", text: "ECO", font: "Fraunces", ink: "#1f2933",
    design: { symbolColor: "#00ff00" },
  });
  const warnings = paletteWarnings({ ...base, layers: [...base.layers, logo] });
  assert.ok(warnings.some((w) => w.code === "PALETTE_COLOR" && w.layer === "Emblema" && w.value === "#00ff00"));

  const doc = blank("Escalado", 1000, 1000);
  doc.layers.push(
    layer("text", "Título", { text: "Evento", x: 100, y: 100, width: 400, height: 100, fontSize: 60, design: { textOutlineWidth: 10 } }),
    layer("badge", "Pase", { style: "badgeSquare", text: "VIP", x: 100, y: 260, width: 200, height: 60, design: { badgeBorderWidth: 4, badgeBorderColor: "#ffffff" } }),
  );
  const halved = resizeCanvas(doc, 500, 500);
  assert.equal(halved.layers[1].design?.textOutlineWidth, 5);
  assert.equal(halved.layers[2].design?.badgeBorderWidth, 2);
  // Incluso al encoger drásticamente el lienzo, un contorno o borde activo no se apaga a cero.
  const tiny = resizeCanvas(doc, 10, 10);
  assert.equal(tiny.layers[1].design?.textOutlineWidth, 0.1);
  assert.equal(tiny.layers[2].design?.badgeBorderWidth, 0.1);
});

test("las nuevas plantillas editoriales, formas, tramas y zona segura flyer cumplen el contrato", () => {
  for (const preset of [eventInvitation(), concertPoster(), eventStory(), comicMemePoster()]) {
    assert.equal(documentSchema.safeParse(preset).success, true, `Falló esquema en ${preset.name}`);
    assert.deepEqual(paletteWarnings(preset), [], `Avisos de acuerdo en ${preset.name}`);
  }
  const styles = documentContract().styles;
  for (const style of generalGraphicStyles) assert.ok(styles.includes(style), `Falta forma ${style}`);
  for (const pattern of editorialPatterns) {
    assert.ok(styles.includes(pattern.id), `Falta trama ${pattern.id}`);
    assert.equal(techDesignOf(pattern.id)?.group, "Tramas");
    assert.equal(acceptsShapeShadow({ kind: "graphic", style: pattern.id }), false);
  }
  assert.deepEqual(safeAreaForDocument({ width: 1080, height: 1520 }), { x: 54, y: 68, width: 972, height: 1384 });
});

test("velo/acabados en foto, alineación vertical, rectángulo redondeado y exportación multi-formato", () => {
  // 1. Acabados y velo de color sobre foto + vigilancia en el acuerdo visual.
  assert.equal(photoCanvasFilter(false, "none"), "");
  assert.ok(photoCanvasFilter(false, "bw").includes("grayscale(1)"));
  assert.ok(photoCanvasFilter(true, "warm").includes("sepia(0.28)"));
  const photo = layer("photo", "Portada", {
    assetId: "studio-laptop",
    design: { photoOverlayColor: "#00ff00", photoOverlayOpacity: 0.4, photoFilter: "cool" },
  });
  assert.deepEqual(photoOverlayProps(photo), { fill: "#00ff00", opacity: 0.4 });
  const quiet = quotePoster();
  const warnings = paletteWarnings({ ...quiet, layers: [...quiet.layers, photo] });
  assert.ok(warnings.some((w) => w.code === "PALETTE_COLOR" && w.layer === "Portada" && w.value === "#00ff00"));

  // 2. Alineación vertical de texto.
  const heading = layer("text", "Cita", { text: "Hola", design: { verticalAlign: "bottom" } });
  assert.equal(acceptsTextVerticalAlign(heading), true);
  assert.equal(effectiveVerticalAlign(heading), "bottom");
  assert.equal(verticalTextOffset(200, 60, "top"), 0);
  assert.equal(verticalTextOffset(200, 60, "middle"), 70);
  assert.equal(verticalTextOffset(200, 60, "bottom"), 140);

  // 3. Rectángulo gráfico con esquinas redondeadas y borde (y apagado al cambiar a pincelada sin contorno).
  const card = layer("graphic", "Tarjeta", {
    style: "plain", width: 400, height: 200, color: "#0f172a", ink: "#f8fafc",
    design: { frameCut: 20, badgeBorderWidth: 4, badgeBorderColor: "#f59e0b" },
  });
  assert.equal(isPlainGraphicRect(card), true);
  assert.equal(acceptsBadgeBorder(card), true);
  assert.equal(rectCornerRadius(card), 40);
  assert.deepEqual(rectBorderGeometry(card), { strokeWidth: 4, inset: 2, stroke: "#f59e0b" });
  assert.equal(patchBadgeDesign(card, { style: "underline" })?.badgeBorderWidth, 0);

  // 4. Receta normaliza velo en porcentaje o cadena, traduce alias de alineación vertical y contrato expone los enums.
  const recipe = normalizeRecipe({
    changes: [
      {
        op: "add", kind: "photo", name: "Fondo",
        set: { assetId: "studio-laptop", photoFilter: "bw", photoOverlayOpacity: "45%", photoOverlayColor: "#0f172a" },
      },
      {
        op: "add", kind: "text", name: "Subtítulo",
        set: { text: "Hola", verticalAlign: "center" },
      },
    ],
  }) as {
    changes: Array<{ set: { design?: { photoFilter?: string; photoOverlayOpacity?: number; verticalAlign?: string } } }>;
  };
  assert.equal(recipe.changes[0].set.design?.photoFilter, "bw");
  assert.equal(recipe.changes[0].set.design?.photoOverlayOpacity, 0.45);
  assert.equal(recipe.changes[1].set.design?.verticalAlign, "middle");
  // Valida que los errores de photoOverlayColor en texto señalen la ruta exacta del campo.
  const invalidOverlay = documentSchema.safeParse({
    ...blank("Inválido", 400, 400),
    layers: [layer("text", "T", { text: "Hola", design: { photoOverlayColor: "#000000" } })],
  });
  assert.equal(invalidOverlay.success, false);
  assert.equal(invalidOverlay.error?.issues[0]?.path.at(-1), "photoOverlayColor");
  assert.deepEqual(documentContract().design.photoFilter, ["none", "bw", "warm", "cool", "contrast", "warmFilm", "pastelInstant", "editorialMatte", "duotone", "risograph"]);
  assert.deepEqual(documentContract().design.verticalAlign, ["top", "middle", "bottom"]);
  assert.equal(exportFileName("Cartel", "png"), "Cartel.png");
  assert.equal(exportFileName("Cartel", "jpeg"), "Cartel.jpg");
  assert.equal(exportFileName("Cartel", "webp"), "Cartel.webp");
  assert.equal(normalizedExportQuality(85), 0.85);
  assert.equal(normalizedExportQuality(10), 0.6);
});

test("borde sticker en foto, fuentes Anton/Bangers, resaltado por renglón, globos paramétricos y stickers de reacción", () => {
  // 1. Borde sticker en foto, escalado proporcional y vigilancia en acuerdo visual.
  const photo = layer("photo", "Batería", {
    assetId: "studio-bateria-hinchada",
    design: { photoStickerWidth: 12, photoStickerColor: "#00ff88" },
  });
  assert.deepEqual(photoStickerProps(photo), { width: 12, color: "#00ff88" });
  assert.equal(photoStickerInset(photo), 12);
  assert.equal(photoStickerInset({ ...photo, fit: "cover" }), 0);
  assert.equal(photoStickerInset({ ...photo, style: "photoRound" }), 0);
  assert.equal(scaledLayerDesign(photo.design, 2)?.photoStickerWidth, 24);
  assert.equal(scaledLayerDesign(photo.design, 10)?.photoStickerWidth, 40);
  const quiet = quotePoster();
  const stickerWarnings = paletteWarnings({ ...quiet, layers: [...quiet.layers, photo] });
  assert.ok(stickerWarnings.some((w) => w.code === "PALETTE_COLOR" && w.layer === "Batería" && w.value === "#00ff88"));

  // 2. Fuentes display Anton y Bangers + resaltado por renglón en texto.
  const contract = documentContract();
  assert.ok(contract.fonts.includes("Anton"));
  assert.ok(contract.fonts.includes("Bangers"));
  assert.deepEqual(contract.design.bubbleTailSide, [...bubbleTailSides]);
  const caption = layer("text", "Remate", {
    font: "Anton", text: "TODO BAJO CONTROL",
    design: { textHighlightColor: "#facc15", textHighlightOpacity: 0.9 },
  });
  assert.equal(acceptsTextHighlight(caption), true);
  assert.deepEqual(textHighlightProps(caption), { color: "#facc15", opacity: 0.9 });
  const pill = highlightPillRect({ x: 100, y: 40, width: 200, height: 50 }, 48, 500);
  assert.ok(pill && pill.x < 100 && pill.width > 200 && pill.radius > 0);
  assert.equal(highlightPillRect({ x: 0, y: 0, width: 0, height: 40 }, 40, 400), null);

  // 3. Globos paramétricos (speechBubble, thoughtBubble, shoutBubble) y limpieza al cambiar de forma.
  for (const style of bubbleStyles) {
    for (const side of bubbleTailSides) {
      const path = bubblePath(style, 320, 180, { bubbleTailSide: side, bubbleTailOffset: 60 }, 2);
      assert.ok(path.startsWith("M") && path.includes("Z"), `${style} (${side}) debe generar un trazado SVG cerrado`);
    }
  }
  const bubble = layer("graphic", "Globo", {
    style: "thoughtBubble", width: 320, height: 180, color: "#ffffff", ink: "#111827",
    design: { bubbleTailSide: "right", bubbleTailOffset: 65, badgeBorderWidth: 4, badgeBorderColor: "#111827" },
  });
  assert.equal(acceptsBubbleTail(bubble), true);
  assert.equal(acceptsBadgeBorder(bubble), true);
  const switched = patchBadgeDesign(bubble, { style: "underline" });
  assert.equal(switched?.badgeBorderWidth, 0);
  assert.equal(switched?.bubbleTailSide, undefined);
  assert.equal(switched?.bubbleTailOffset, undefined);

  // 4. Stickers de reacción en el catálogo y traducción de alias en recetas.
  for (const style of reactionGraphicStyles) {
    assert.equal(graphics[style].group, "Reacciones");
    assert.ok(graphics[style].path.startsWith("M"));
  }
  const recipe = normalizeRecipe({
    changes: [
      { op: "add", kind: "text", name: "Meme", set: { text: "UPS", font: "Bangers", textHighlightOpacity: "85%", textHighlightColor: "#facc15" } },
      { op: "add", kind: "graphic", name: "Diálogo", set: { style: "speechBubble", bubbleTailSide: "derecha", bubbleTailOffset: 70 } },
    ],
  }) as {
    changes: Array<{ set: { design?: { textHighlightOpacity?: number; bubbleTailSide?: string; bubbleTailOffset?: number } } }>;
  };
  assert.equal(recipe.changes[0].set.design?.textHighlightOpacity, 0.85);
  assert.equal(recipe.changes[1].set.design?.bubbleTailSide, "right");
  assert.equal(recipe.changes[1].set.design?.bubbleTailOffset, 70);
});

test("sourceFingerprint cambia cuando se agrega, modifica o borra un archivo vigilado", async () => {
  const dir = await mkdtemp(join(tmpdir(), "qroma-stamp-"));
  const nested = join(dir, "coleccion");
  const missing = join(dir, "no-existe");
  try {
    await mkdir(nested, { recursive: true });
    const file = join(nested, "sticker.txt");
    await writeFile(file, "v1");

    // Dos lecturas sin cambios deben producir exactamente la misma huella e ignorar carpetas inexistentes.
    const first = await sourceFingerprint([dir, missing]);
    const repeated = await sourceFingerprint([dir, missing]);
    assert.equal(first, repeated);

    // Modificar el contenido del archivo debe invalidar la huella del caché del MCP.
    await writeFile(file, "v2-modificado");
    const edited = await sourceFingerprint([dir, missing]);
    assert.notEqual(edited, first);

    // Agregar o eliminar un archivo en una subcarpeta también debe cambiar la huella.
    const extra = join(nested, "nuevo.txt");
    await writeFile(extra, "extra");
    const added = await sourceFingerprint([dir, missing]);
    assert.notEqual(added, edited);

    await rm(extra);
    const removed = await sourceFingerprint([dir, missing]);
    assert.notEqual(removed, added);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("contentBox de globos descuenta cola y picos, y stickers de reacción admiten borde cómic", () => {
  // 1. En globo de pensamiento con cola abajo, el centro vertical útil sube por encima del centro bruto de la caja.
  const bottomThought = bubbleContentBox("thoughtBubble", 400, 220, { bubbleTailSide: "bottom", bubbleTailOffset: 50 }, 2);
  assert.ok(bottomThought.y + bottomThought.height / 2 < 110, "La zona segura debe subir cuando la cola está abajo");
  assert.ok(bottomThought.width > 120 && bottomThought.height > 50);

  // En globo con cola a la izquierda, el centro horizontal útil se desplaza a la derecha del centro bruto.
  const leftSpeech = bubbleContentBox("speechBubble", 400, 200, { bubbleTailSide: "left", bubbleTailOffset: 50 }, 2);
  assert.ok(leftSpeech.x + leftSpeech.width / 2 > 200, "La zona segura debe correrse a la derecha si la cola sale por la izquierda");

  // En shoutBubble la caja segura queda inscrita dentro de los valles internos (<= 77 % de ancho y alto).
  const shout = bubbleContentBox("shoutBubble", 500, 300, { bubbleTailSide: "right", bubbleTailOffset: 50 }, 3);
  assert.ok(shout.width < 500 * 0.77 && shout.height < 300 * 0.77);

  // bubbleContentBounds traslada la caja útil al espacio del documento respetando la posición de la capa.
  const bubbleLayer = layer("graphic", "Globo", {
    style: "thoughtBubble", x: 100, y: 200, width: 400, height: 220,
    design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 4, badgeBorderColor: "#0f172a" },
  });
  const docBox = bubbleContentBounds(bubbleLayer);
  assert.ok(docBox.x > 100 && docBox.y > 200);
  assert.ok(docBox.y + docBox.height / 2 < 200 + 110);

  // 2. Los 8 stickers de reacción aceptan borde cómic y conservan el borde al cambiar entre sí, pero lo apagan en star.
  for (const style of reactionGraphicStyles) {
    assert.equal(isReactionGraphicStyle(style), true);
    const reaction = layer("graphic", "Reacción", {
      style, color: "#f43f5e", ink: "#0f172a",
      design: { badgeBorderWidth: 6, badgeBorderColor: "#0f172a" },
    });
    assert.equal(acceptsBadgeBorder(reaction), true);
    assert.equal(badgeBorderProps(reaction).strokeWidth, 6);
  }
  const fire = layer("graphic", "Fuego", {
    style: "fireIcon", color: "#f43f5e", ink: "#0f172a",
    design: { badgeBorderWidth: 6, badgeBorderColor: "#22d3ee" },
  });
  assert.equal(patchBadgeDesign(fire, { style: "boltComic" }), undefined);
  assert.equal(patchBadgeDesign(fire, { style: "underline" })?.badgeBorderWidth, 0);

  // El acuerdo de paleta también vigila el color del borde cómic en stickers de reacción.
  const doc = blank("Sticker borde", 1080, 1080);
  doc.palette = { colors: ["#0f172a", "#f43f5e"], fonts: ["Anton"] };
  doc.layers = [fire];
  const warnings = paletteWarnings(doc);
  assert.equal(warnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#22d3ee"), true);

  // Casos límite: forma chica acota el trazo al 20 % del lado menor, pincelada ignora borde y globo chico/girado mantiene caja válida.
  const tinyFire = layer("graphic", "Fuego chico", {
    style: "fireIcon", width: 20, height: 25, color: "#f43f5e", ink: "#0f172a",
    design: { badgeBorderWidth: 16, badgeBorderColor: "#0f172a" },
  });
  assert.equal(shapeBorderGeometry(tinyFire).strokeWidth, 4);
  const strokeOnly = layer("graphic", "Subrayado", {
    style: "underline", width: 100, height: 20, design: { badgeBorderWidth: 8, badgeBorderColor: "#0f172a" },
  });
  assert.equal(shapeBorderGeometry(strokeOnly).strokeWidth, 0);
  const tinyBubble = bubbleContentBox("speechBubble", 24, 20, { bubbleTailSide: "bottom" }, 2);
  assert.ok(tinyBubble.width >= 1 && tinyBubble.height >= 1 && tinyBubble.x >= 0 && tinyBubble.y >= 0);
  const rotatedBubble = bubbleContentBounds({ ...bubbleLayer, rotation: 30 });
  assert.ok(rotatedBubble.width > 0 && rotatedBubble.height > 0);
});

test("cola direccional en shoutBubble, gráfico radial speedLines y ajuste interior insetBox", () => {
  // 1. shoutBubble con cola a la derecha desplaza contentBox hacia la izquierda y proyecta una punta hasta el borde derecho.
  const shoutRight = bubbleContentBox("shoutBubble", 400, 220, { bubbleTailSide: "right", bubbleTailOffset: 45 }, 2);
  const shoutNone = bubbleContentBox("shoutBubble", 400, 220, { bubbleTailSide: "none" }, 2);
  assert.ok(shoutRight.x + shoutRight.width / 2 < shoutNone.x + shoutNone.width / 2, "La cola a la derecha debe desplazar el centro útil a la izquierda");
  const rightPath = bubblePath("shoutBubble", 400, 220, { bubbleTailSide: "right", bubbleTailOffset: 45 }, 2);
  assert.ok(rightPath.includes("398 "), "La punta de la cola derecha debe llegar hasta el borde interior derecho (400 - 2)");

  // 2. speedLines normaliza parámetros, genera tantos subpaths como density y respeta la caja sin aceptar sombra corta.
  assert.deepEqual(speedLinesSettings({ density: 200, balance: 2, angle: 400 }), { density: 60, balance: 10, angle: 360 });
  const rays = speedLinesPath(600, 400, { density: 24, balance: 50, angle: 12 });
  assert.equal(rays.match(/Z/g)?.length, 24);
  assert.equal(acceptsShapeShadow({ kind: "graphic", style: "speedLines" }), false);
  assert.equal(graphics.speedLines.group, "Gráficos");

  // 3. insetBox encaja width y height al rectángulo objetivo descontando gap por lado y mantiene mínimo 1 px.
  const textLayer = layer("text", "Globo texto", { x: 0, y: 0, width: 50, height: 20 });
  const fitted = insetBox(textLayer, { x: 100, y: 200, width: 300, height: 120 }, 10);
  assert.deepEqual(fitted, { x: 110, y: 210, width: 280, height: 100 });
  const clamped = insetBox(textLayer, { x: 100, y: 200, width: 10, height: 10 }, 50);
  assert.equal(clamped.width, 1);
  assert.equal(clamped.height, 1);

  // 4. normalizeRecipe también sube fit desde set cuando un modelo lo anida en una operación anchor.
  const normalizedAnchor = normalizeRecipe({
    changes: [{ op: "anchor", layer: "Frase", set: { to: "Grito", side: "centro", place: "dentro", gap: 4, fit: true } }],
  }) as { changes: Array<{ side?: string; place?: string; fit?: boolean; set?: unknown }> };
  assert.equal(normalizedAnchor.changes[0].side, "center");
  assert.equal(normalizedAnchor.changes[0].place, "inside");
  assert.equal(normalizedAnchor.changes[0].fit, true);
  assert.equal(normalizedAnchor.changes[0].set, undefined);
});

test("sombra dura cómic, resaltado por palabra, semitono patHalftone y 3 plantillas de meme", () => {
  // 1. shadowStyle "hard" produce sombra sin blur con desplazamiento diagonal en formas y texto.
  const hardShape = shapeShadowProps(0.9, 300, 200, { x: 1, y: 1 }, "#0f172a", "hard");
  assert.equal(hardShape.shadowBlur, 0);
  assert.ok((hardShape.shadowOffsetX ?? 0) > 0 && (hardShape.shadowOffsetY ?? 0) > 0);
  assert.equal(hardShape.shadowOpacity, 0.9);
  const hardText = textEffects({ textShadowOpacity: 0.85, textShadowColor: "#0f172a", shadowStyle: "hard" }, 64);
  assert.equal(hardText.shadowBlur, 0);
  assert.ok((hardText.shadowOffsetX ?? 0) > 0 && (hardText.shadowOffsetY ?? 0) > 0);
  const normalizedHard = normalizeRecipe({
    changes: [{ op: "add", kind: "text", name: "Meme", set: { text: "PUM", shadowStyle: "dura" } }],
  }) as { changes: Array<{ set: { design?: { shadowStyle?: string } } }> };
  assert.equal(normalizedHard.changes[0].set.design?.shadowStyle, "hard");
  assert.deepEqual(documentContract().design.shadowStyle, ["soft", "hard", "halftone"]);

  // 2. styleWord guarda y limpia highlight y shadowColor por palabra, changeLayerFont los conserva al retirar cursiva y paletteWarnings vigila sus colores.
  assert.equal(wordShadowCanvasColor("#111827", "#facc15", 0.8), "rgba(17, 24, 39, 0.8)");
  assert.equal(wordShadowCanvasColor(undefined, "#facc15", 0.5), "rgba(250, 204, 21, 0.5)");
  assert.equal(wordShadowCanvasColor("none", "#facc15", 0.8), "transparent");
  assert.equal(wordShadowCanvasColor("#111827", "#facc15", 0), "transparent");
  const title = layer("text", "Remate", {
    text: "SOLO HOY AQUÍ", font: "Anton", ink: "#111827",
    design: { textShadowOpacity: 0.85, textShadowColor: "#111827", shadowStyle: "hard" },
  });
  const styled = styleWord(title, 1, { highlight: "#facc15", ink: "#111827", shadowColor: "#ff3b6b" });
  assert.deepEqual(styled?.words, [{ index: 1, ink: "#111827", highlight: "#facc15", shadowColor: "#ff3b6b" }]);
  const styledNone = styleWord({ ...title, wordStyles: styled }, 2, { shadowColor: "none" });
  assert.deepEqual(styledNone?.words, [
    { index: 1, ink: "#111827", highlight: "#facc15", shadowColor: "#ff3b6b" },
    { index: 2, shadowColor: "none" },
  ]);
  const italicHighlighted = layer("text", "Subtítulo", {
    text: "SOLO HOY AQUÍ", font: "Inter Variable", ink: "#111827",
    wordStyles: {
      text: "SOLO HOY AQUÍ",
      words: [
        { index: 1, italic: true, highlight: "#facc15" },
        { index: 2, italic: true, shadowColor: "none" },
      ],
    },
  });
  assert.deepEqual(changeLayerFont(italicHighlighted, "Anton").wordStyles?.words, [
    { index: 1, highlight: "#facc15" },
    { index: 2, shadowColor: "none" },
  ]);
  const doc = blank("Palabra resaltada", 1080, 1080);
  doc.palette = { colors: ["#111827", "#ffffff"], fonts: ["Anton"] };
  doc.layers = [{ ...title, wordStyles: styledNone }];
  const wordWarnings = paletteWarnings(doc);
  assert.equal(wordWarnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#facc15"), true);
  assert.equal(wordWarnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#ff3b6b"), true);
  assert.equal(wordWarnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "none"), false);
  // Si la sombra de la capa está apagada, shadowColor de palabra no se pinta ni dispara PALETTE_COLOR.
  doc.layers = [{ ...title, design: { textShadowOpacity: 0 }, wordStyles: styledNone }];
  assert.equal(paletteWarnings(doc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#ff3b6b"), false);
  assert.equal(styleWord({ ...title, wordStyles: styled }, 1, { highlight: null, ink: null, shadowColor: null }), undefined);

  // 3. patHalftone está en el catálogo de tramas y halftoneProgress crece en la dirección del ángulo.
  assert.ok(editorialPatterns.some(({ id }) => id === "patHalftone"));
  assert.ok(halftoneProgress(50, 95, 100, 100, 90) > halftoneProgress(50, 5, 100, 100, 90));
  assert.ok(halftoneProgress(95, 50, 100, 100, 0) > halftoneProgress(5, 50, 100, 100, 0));

  // 4. Las 3 plantillas nuevas cumplen el contrato del documento v1 y cero avisos de paleta.
  for (const preset of [faceOffMemePreset(), beforeAfterMemePreset(), expectationRealityMemePreset()]) {
    assert.equal(documentSchema.safeParse(preset).success, true, `${preset.id} debe pasar documentSchema`);
    assert.deepEqual(paletteWarnings(preset), [], `${preset.id} debe respetar su propia paleta`);
  }
});

test("geometría pura, normalización y contrato de texto curvo (design.textCurve)", () => {
  // 1. Contrato y límites de textCurve (-100 a 100) y aceptación solo en capas de texto sin imagen.
  assert.deepEqual(documentContract().design.intervals.textCurve, [-100, 100]);
  assert.equal(acceptsTextCurve({ kind: "text", assetId: null }), true);
  assert.equal(acceptsTextCurve({ kind: "badge", assetId: null }), false);
  assert.equal(hasCurvedText({ kind: "text", assetId: null, design: { textCurve: 0 } }), false);
  assert.equal(hasCurvedText({ kind: "text", assetId: null, design: { textCurve: 45 } }), true);
  assert.equal(effectiveTextCurve({ kind: "text", assetId: null, design: { textCurve: -180 } }), -100);

  // 2. En ±100 % el radio base corresponde a un semicírculo (width / π) y en ±50 % al doble.
  const r100 = curveBaseRadius(600, 100);
  const r50 = curveBaseRadius(600, 50);
  assert.ok(Math.abs(r100 - 600 / Math.PI) < 0.01);
  assert.ok(Math.abs(r50 - r100 * 2) < 0.01);

  // 3. Arco hacia arriba (upward) sube al centro y rota +phi; arco hacia abajo (sonrisa) baja al centro y rota -phi.
  const topUp = curvePointAtAngle(0, 0, 200, 0, true);
  const rightUp = curvePointAtAngle(0, 0, 200, Math.PI / 4, true);
  assert.ok(topUp.y < rightUp.y, "En arco hacia arriba el centro debe quedar más alto que los extremos");
  assert.ok(rightUp.rotation > 0);
  const botDown = curvePointAtAngle(0, 0, 200, 0, false);
  const rightDown = curvePointAtAngle(0, 0, 200, Math.PI / 4, false);
  assert.ok(botDown.y > rightDown.y, "En arco hacia abajo el centro debe quedar más bajo que los extremos");
  assert.ok(rightDown.rotation < 0);

  // 4. rotatedGlyphBounds y unionBounds calculan cajas finitas que incluyen rotación y ancho/alto.
  const box = rotatedGlyphBounds(100, 50, 40, 30, 10, Math.PI / 6);
  assert.ok(box.width > 30 && box.height > 30);
  const merged = unionBounds([box, { x: 0, y: 0, width: 20, height: 20 }]);
  assert.equal(merged.x, 0);
  assert.equal(merged.y, 0);

  // 5. normalizeRecipe acepta textCurve suelto en set y lo mete en design.textCurve.
  const normalized = normalizeRecipe({
    changes: [{ op: "add", kind: "text", name: "Arco", set: { text: "SELLO", textCurve: -60 } }],
  }) as { changes: Array<{ set: { design?: { textCurve?: number } } }> };
  assert.equal(normalized.changes[0].set.design?.textCurve, -60);
});

test("hoja de contacto, borde cómic en formas rellenas y ajuste de globos al texto", () => {
  // 1. La hoja de contacto reparte 2 a 8 recursos en cuadrículas compactas sin traslapes.
  const two = contactSheetLayout(2);
  assert.equal(two.columns, 2);
  assert.equal(two.rows, 1);
  assert.equal(two.cells.length, 2);
  const four = contactSheetLayout(4);
  assert.equal(four.columns, 2);
  assert.equal(four.rows, 2);
  const six = contactSheetLayout(6);
  assert.equal(six.columns, 3);
  assert.equal(six.rows, 2);
  const eight = contactSheetLayout(8);
  assert.equal(eight.columns, 4);
  assert.equal(eight.rows, 2);
  assert.ok(eight.width <= 900 && eight.height <= 450);
  for (const cell of eight.cells) {
    assert.ok(cell.x >= 0 && cell.y >= 0);
    assert.ok(cell.x + cell.width <= eight.width && cell.y + cell.height <= eight.height);
    assert.ok(cell.imageBox.width > 100 && cell.imageBox.height > 100);
    assert.ok(cell.labelY > cell.imageBox.y + cell.imageBox.height);
  }

  // 2. Las formas vectoriales rellenas (circle, star, heart, etc.) aceptan borde cómic; pinceladas y tramas no.
  for (const style of borderedGraphicStyles) {
    assert.equal(isBorderedGraphicStyle(style), true);
    const shape = layer("graphic", "Forma", {
      style, width: 140, height: 140, color: "#fbbf24", ink: "#18181b",
      design: { badgeBorderWidth: 6, badgeBorderColor: "#18181b" },
    });
    assert.equal(acceptsBadgeBorder(shape), true);
    assert.equal(shapeBorderGeometry(shape).strokeWidth, 6);
  }
  for (const rejected of ["underline", "spotlight", "speedLines", "frame", "patPolka"] as const) {
    const shape = layer("graphic", "Sin borde", {
      style: rejected, width: 140, height: 140, design: { badgeBorderWidth: 6, badgeBorderColor: "#18181b" },
    });
    assert.equal(acceptsBadgeBorder(shape), false);
    assert.equal(shapeBorderGeometry(shape).strokeWidth, 0);
  }

  // 3. bubbleSizeForContent garantiza un contentBox mayor o igual al área pedida para los 3 globos y cualquier cola.
  for (const style of bubbleStyles) {
    for (const side of bubbleTailSides) {
      const targetW = 240;
      const targetH = 92;
      const design = { bubbleTailSide: side, bubbleTailOffset: 45 };
      const size = bubbleSizeForContent(style, targetW, targetH, design, 6);
      const inset = Math.min(6, Math.min(size.width, size.height) * 0.2) / 2;
      const content = bubbleContentBox(style, size.width, size.height, design, inset);
      assert.ok(
        content.width >= targetW && content.height >= targetH,
        `${style} (${side}) debe cubrir ${targetW}×${targetH}, obtuvo ${content.width}×${content.height}`,
      );
    }
  }

  // 4. findBubbleForText, findTextInsideBubble y fitBubblePatchToText localizan por id, ignoran texto bajo la cola y ajustan globo + texto.
  const bubble = layer("graphic", "Globo nube", {
    style: "thoughtBubble", x: 100, y: 120, width: 220, height: 120,
    design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 5, badgeBorderColor: "#18181b" },
  });
  const textLayer = layer("text", "Frase", {
    text: "Pensando en grande", x: 150, y: 148, width: 120, height: 42, fontSize: 32,
  });
  const outsideUnderTail = layer("text", "Pie", {
    text: "Debajo de la cola", x: 160, y: 222, width: 100, height: 24, fontSize: 18,
  });
  const layers = [bubble, textLayer, outsideUnderTail];
  // La búsqueda por id funciona aunque el objeto recibido sea una copia superficial.
  assert.equal(findBubbleForText({ ...textLayer }, layers)?.bubble.id, bubble.id);
  assert.equal(findBubbleForText(outsideUnderTail, layers), null);
  assert.equal(findTextInsideBubble({ ...bubble }, layers)?.id, textLayer.id);

  const patch = fitBubblePatchToText(bubble, textLayer, { width: 240, height: 84 }, 8);
  assert.ok(patch.width > bubble.width && patch.height > bubble.height);
  const resized = { ...bubble, ...patch };
  const resizedContent = bubbleContentBounds(resized);
  // El centro del contentBox del globo redimensionado queda alineado con el centro del texto interior.
  assert.ok(Math.abs((resizedContent.x + resizedContent.width / 2) - (textLayer.x + textLayer.width / 2)) < 0.6);
  assert.ok(Math.abs((resizedContent.y + resizedContent.height / 2) - (textLayer.y + textLayer.height / 2)) < 0.6);
  assert.ok(resizedContent.width >= 256 && resizedContent.height >= 100);

  // fitBubbleAndTextPatches amplía globo y texto juntos cuando está desbloqueado, pero respeta locked: true en el texto.
  const both = fitBubbleAndTextPatches(bubble, textLayer, { width: 240, height: 84 }, 8);
  assert.ok(both.text && both.text.id === textLayer.id && both.text.patch.width === 240 && both.text.patch.height === 84);
  const lockedFit = fitBubbleAndTextPatches(bubble, { ...textLayer, locked: true }, { width: 240, height: 84 }, 8);
  assert.equal(lockedFit.text, undefined);
});

test("recorte clipTo en marcos, rectContentBounds, grupos y copia de plantilla", () => {
  // 1. Marcos válidos vs inválidos y margen interior que descuenta el borde cómic.
  const panel = layer("graphic", "Viñeta", {
    style: "plain", x: 100, y: 100, width: 400, height: 300, color: "#fffbeb", ink: "#18181b",
    design: { frameCut: 10, badgeBorderWidth: 8, badgeBorderColor: "#18181b" },
  });
  const circle = layer("graphic", "Círculo", {
    style: "circle", x: 120, y: 120, width: 200, height: 200,
    design: { badgeBorderWidth: 6, badgeBorderColor: "#18181b" },
  });
  const stroke = layer("graphic", "Subrayado", { style: "underline", width: 200, height: 20 });
  const bg = layer("background", "Fondo", { width: 1080, height: 1080 });
  assert.equal(acceptsClipFrame(panel), true);
  assert.equal(acceptsClipFrame(circle), true);
  assert.equal(acceptsClipFrame(stroke), false);
  assert.equal(acceptsClipFrame(bg), false);
  assert.equal(canClipLayer(bg), false);
  assert.equal(canClipLayer(circle), true);
  assert.equal(clipFrameInset(panel), 8);
  assert.equal(clipFrameInset(circle), 6);
  assert.deepEqual(rectContentBounds(panel), { x: 108, y: 108, width: 384, height: 284 });

  // 2. Candidatos sin ciclos, caja visible recortada y limpieza al borrar o cambiar de estilo.
  const clippedPhoto = layer("photo", "Garabato", {
    assetId: "studio-garabato-susto", x: 380, y: 260, width: 220, height: 220, clipTo: panel.id,
  });
  const doc = { ...blank("Viñetas", 1080, 1080), layers: [bg, panel, clippedPhoto, circle, stroke] };
  assert.equal(documentSchema.safeParse(doc).success, true);

  // panel no puede recortarse dentro de clippedPhoto (no es marco) ni una capa dentro de sí misma; circle sí sirve.
  const panelCandidates = clipFrameCandidates(panel, doc.layers);
  assert.deepEqual(panelCandidates.map((entry) => entry.id), [circle.id]);

  // effectiveLayerBounds corta el desborde del garabato al límite derecho e inferior de la viñeta (500×400).
  const frameMap = new Map(doc.layers.map((entry) => [entry.id, entry]));
  assert.deepEqual(effectiveLayerBounds(clippedPhoto, frameMap), { x: 380, y: 260, width: 120, height: 140 });

  // Al cambiar el estilo del marco a una pincelada, updateClipReferences libera clipTo de sus hijas.
  const afterStyleChange = updateClipReferences(doc.layers, panel, { ...panel, style: "underline" });
  assert.equal(afterStyleChange.find((entry) => entry.id === clippedPhoto.id)?.clipTo, undefined);

  // Al borrar el marco, removeLayerFromDocument suelta clipTo.
  const afterRemove = removeLayerFromDocument(doc, panel.id);
  assert.equal(afterRemove.layers.find((entry) => entry.id === clippedPhoto.id)?.clipTo, undefined);

  // Al clonar la plantilla o duplicar un grupo, clipTo se remapea a la nueva clave del marco clonado.
  const cloned = copyTemplate(doc);
  const clonedPanel = cloned.layers.find((entry) => entry.name === "Viñeta");
  const clonedPhoto = cloned.layers.find((entry) => entry.name === "Garabato");
  assert.ok(clonedPanel && clonedPhoto && clonedPanel.id !== panel.id);
  assert.equal(clonedPhoto.clipTo, clonedPanel.id);

  const grouped = createLayerGroup(doc, [panel.id, clippedPhoto.id], "Panel 1");
  const block = captureLayerGroup(grouped.document, grouped.group);
  const inserted = insertGroupBlock(grouped.document, block, { x: 520, y: 100 });
  const copyPanel = inserted.document.layers.find((entry) => entry.name.startsWith("Viñeta ·"));
  const copyPhoto = inserted.document.layers.find((entry) => entry.name.startsWith("Garabato ·"));
  assert.ok(copyPanel && copyPhoto);
  assert.equal(copyPhoto.clipTo, copyPanel.id);
  assert.equal(detachClipTargets(clippedPhoto, new Set()).clipTo, undefined);
  assert.equal(remapClipTarget(clippedPhoto, new Map([[panel.id, "nuevo-id"]])).clipTo, "nuevo-id");

  // normalizeRecipe conserva clipTo dentro de set.
  const normalized = normalizeRecipe({
    changes: [{ op: "add", kind: "photo", name: "G", set: { assetId: "studio-garabato-susto", clipTo: "Viñeta" } }],
  }) as { changes: Array<{ set?: { clipTo?: string } }> };
  assert.equal(normalized.changes[0].set?.clipTo, "Viñeta");
});

test("espejo horizontal/vertical (flip/flipY) y caja interior contentBox en formas contenedor", () => {
  // 1. Contrato expone flip y flipY en design.booleans y normalizeRecipe acepta flipX como sinónimo de flip.
  assert.ok(documentContract().design.booleans.includes("flip"));
  assert.ok(documentContract().design.booleans.includes("flipY"));
  const normalized = normalizeRecipe({
    changes: [{ op: "add", kind: "graphic", name: "Flecha", set: { style: "curvedArrow", flipX: true, flipY: true } }],
  }) as { changes: Array<{ set?: { design?: { flip?: boolean; flipY?: boolean } } }> };
  assert.equal(normalized.changes[0].set?.design?.flip, true);
  assert.equal(normalized.changes[0].set?.design?.flipY, true);

  // 2. acceptsLayerFlip distingue fotos, diagonales dibujadas y formas vectoriales frente a capas no volteables.
  const photo = layer("photo", "Foto", { assetId: "studio-garabato-ok", design: { flip: true, flipY: true } });
  const arrow = layer("graphic", "Flecha", { style: "curvedArrow", design: { flip: true, flipY: false } });
  const diagonal = layer("graphic", "Diagonal", { style: "diagonalWide" });
  const bubble = layer("graphic", "Globo", { style: "speechBubble" });
  const plainRect = layer("graphic", "Caja", { style: "plain" });
  const logoImg = layer("logo", "Logo", { assetId: "studio-garabato-ok", design: { flip: true } });
  assert.equal(acceptsLayerFlip(photo), true);
  assert.equal(acceptsLayerFlip(arrow), true);
  assert.equal(acceptsLayerFlip(diagonal), true);
  assert.equal(acceptsLayerFlip(bubble), false);
  assert.equal(acceptsLayerFlip(plainRect), false);
  assert.equal(acceptsLayerFlip(logoImg), false);
  assert.deepEqual(layerFlipState(photo), { flipX: true, flipY: true });
  assert.deepEqual(layerFlipState(arrow), { flipX: true, flipY: false });
  assert.deepEqual(layerFlipState(logoImg), { flipX: false, flipY: false });

  // 3. shapeShadowProps conserva la dirección abajo-derecha de la sombra cuando la forma usa escala negativa (flip/flipY).
  const normalHard = shapeShadowProps(0.8, 200, 120, { x: 2, y: 2 }, "#0f172a", "hard");
  const flippedHard = shapeShadowProps(0.8, 200, 120, { x: -2, y: -2 }, "#0f172a", "hard");
  assert.equal(flippedHard.shadowOffsetX, -(normalHard.shadowOffsetX ?? 0));
  assert.equal(flippedHard.shadowOffsetY, -(normalHard.shadowOffsetY ?? 0));
  assert.equal(flippedHard.shadowBlur, normalHard.shadowBlur);

  // 4. Todas las formas contenedor devuelven una caja segura estrictamente interior que descuenta el borde cómic.
  assert.equal(contentBoxGraphicStyles.length, 19);
  for (const style of contentBoxGraphicStyles) {
    const shape = layer("graphic", style, {
      style, x: 100, y: 200, width: 200, height: 160,
      design: { badgeBorderWidth: 10, badgeBorderColor: "#0f172a" },
    });
    assert.equal(hasShapeContentBox(shape), true);
    const box = shapeContentBounds(shape);
    assert.ok(box.x >= 110 && box.y >= 210, `${style} debe respetar el borde izquierdo/superior`);
    assert.ok(box.x + box.width <= 290 && box.y + box.height <= 350, `${style} debe respetar el borde derecho/inferior`);
    assert.deepEqual(layerContentBounds(shape), box);
  }

  // 5. En formas asimétricas (priceTag y triangle), flip y flipY reflejan la caja interior al lado correcto.
  const tag = layer("graphic", "Etiqueta", { style: "priceTag", x: 0, y: 0, width: 200, height: 100 });
  const tagNormal = shapeContentBounds(tag);
  const tagFlipped = shapeContentBounds({ ...tag, design: { flip: true } });
  // Sin flip, evita el orificio izquierdo (x ≈ 58); con flip, el orificio pasa a la derecha y x queda cerca del borde izquierdo (≈ 12).
  assert.ok(tagNormal.x > 50);
  assert.ok(tagFlipped.x < 20);
  assert.equal(Math.round(tagNormal.width), Math.round(tagFlipped.width));

  const tri = layer("graphic", "Triángulo", { style: "triangle", x: 0, y: 0, width: 200, height: 200 });
  const triNormal = shapeContentBounds(tri);
  const triInverted = shapeContentBounds({ ...tri, design: { flipY: true } });
  // Triángulo normal aloja el texto abajo (y ≈ 88); invertido con flipY lo aloja arriba (y ≈ 24).
  assert.ok(triNormal.y > 80);
  assert.ok(triInverted.y < 30);

  // 6. Formas no contenedor (como underline o shield con paloma recortada) devuelven null en layerContentBounds.
  assert.equal(layerContentBounds(layer("graphic", "Subrayado", { style: "underline" })), null);
  assert.equal(layerContentBounds(layer("graphic", "Escudo", { style: "shield" })), null);

  // 7. documentSchema rechaza flip/flipY en capas incompatibles y patchBadgeDesign los limpia al cambiar de estilo.
  const invalidDoc = {
    ...blank("Inválido", 800, 600),
    layers: [layer("graphic", "Globo", { style: "speechBubble", design: { flip: true } })],
  };
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);
  const compatDoc = {
    ...blank("Compat", 800, 600),
    layers: [layer("text", "Texto", { text: "OK", design: { flip: false } })],
  };
  assert.equal(documentSchema.safeParse(compatDoc).success, true);
  const cleanedDesign = patchBadgeDesign(
    layer("graphic", "Flecha", { style: "curvedArrow", design: { flip: true, flipY: true, badgeBorderWidth: 4 } }),
    { style: "speechBubble" },
  );
  assert.equal(cleanedDesign?.flip, undefined);
  assert.equal(cleanedDesign?.flipY, undefined);
  assert.equal(cleanedDesign?.badgeBorderWidth, 4);
});

test("conectores inteligentes: borde automático dinámico, imán de puertos y operación connect con side", () => {
  const panelA = layer("graphic", "Viñeta A", { style: "plain", x: 100, y: 100, width: 200, height: 100 });
  const panelB = layer("graphic", "Viñeta B", { style: "plain", x: 420, y: 100, width: 200, height: 100 });
  const line = layer("graphic", "Flecha", {
    style: "connector",
    connector: {
      start: { x: 0.5, y: 0.5, layerId: panelA.id, auto: true },
      end: { x: 0.5, y: 0.5, layerId: panelB.id, auto: true },
      thickness: 6,
    },
  });

  // 1. Con B a la derecha de A, el borde automático conecta A.right (300, 150) -> B.left (420, 150).
  const horiz = connectorPoints(line, new Map([[panelA.id, panelA], [panelB.id, panelB]]));
  assert.deepEqual(horiz.start, { x: 300, y: 150 });
  assert.deepEqual(horiz.end, { x: 420, y: 150 });

  // 2. Al mover B debajo de A (incluso ligeramente corrido en X), cambia automáticamente a A.bottom -> B.top.
  const panelBBelow = { ...panelB, x: 140, y: 280 };
  const vert = connectorPoints(line, new Map([[panelA.id, panelA], [panelB.id, panelBBelow]]));
  assert.deepEqual(vert.start, { x: 200, y: 200 });
  assert.deepEqual(vert.end, { x: 240, y: 280 });

  // 3. En un panel ancho (960×310), un destino debajo pero desplazado 200 px en X igual elige el borde inferior (0.5, 1).
  assert.deepEqual(
    autoEdgeFraction({ x: 60, y: 200, width: 960, height: 310, rotation: 0 }, { x: 740, y: 700 }),
    { x: 0.5, y: 1 },
  );

  // 4. Con override (arrastre en vivo del extremo final hacia arriba de A), el inicio automático gira a A.top.
  const dragging = connectorPoints(line, new Map([[panelA.id, panelA], [panelB.id, panelB]]), line, {
    end: "end",
    point: { x: 200, y: 20 },
  });
  assert.deepEqual(dragging.start, { x: 200, y: 100 });
  assert.deepEqual(dragging.end, { x: 200, y: 20 });

  // 5. Imán de puertos: atrae cerca de bordes (incluso en halo exterior) y centro (auto), pero respeta puntos manuales.
  const snapRight = connectorMagneticSnap([panelA], { x: 306, y: 150 }, 1, false);
  assert.ok(snapRight && snapRight.snapped?.side === "right" && snapRight.auto === false);
  assert.deepEqual(snapRight.fraction, { x: 1, y: 0.5 });

  const snapAuto = connectorMagneticSnap([panelA], { x: 202, y: 149 }, 1, false);
  assert.ok(snapAuto && snapAuto.snapped?.side === "auto" && snapAuto.auto === true);

  const manualInside = connectorMagneticSnap([panelA], { x: 140, y: 125 }, 1, false);
  assert.ok(manualInside && manualInside.snapped === null && manualInside.auto === false);
  assert.deepEqual(manualInside.fraction, { x: 0.2, y: 0.25 });

  // Un punto fuera de la caja junto a una esquina (sin tocar un puerto) NO debe secuestrar el extremo libre.
  assert.equal(connectorMagneticSnap([panelA], { x: 92, y: 102 }, 1, false), null);
  assert.equal(connectorMagneticSnap([panelA], { x: 200, y: 150 }, 1, true), null);

  // normalizeRecipe traduce alias en español para connect.side ("automático", "abajo").
  const normalizedConnect = normalizeRecipe({
    changes: [
      { op: "connect", layer: "Flecha", end: "start", to: "Viñeta A", side: "automático" },
      { op: "connect", layer: "Flecha", end: "end", to: "Viñeta B", side: "abajo" },
    ],
  }) as { changes: Array<{ side?: string }> };
  assert.equal(normalizedConnect.changes[0].side, "auto");
  assert.equal(normalizedConnect.changes[1].side, "bottom");

  // 6. resolveConnectChange soporta side ("auto" y fijos), omisión de x/y con to, y rechaza side sin to.
  const autoPatch = resolveConnectChange(line, panelA, { end: "start", side: "auto" });
  assert.deepEqual(autoPatch.connector?.start, { x: 0.5, y: 0.5, layerId: panelA.id, auto: true });
  assert.equal(connectorSideOfEndpoint(autoPatch.connector!.start!), "auto");

  const defaultAutoPatch = resolveConnectChange(line, panelA, { end: "start" });
  assert.equal(defaultAutoPatch.connector?.start?.auto, true);

  const bottomPatch = resolveConnectChange(line, panelA, { end: "start", side: "bottom" });
  assert.deepEqual(bottomPatch.connector?.start, { x: 0.5, y: 1, layerId: panelA.id });
  assert.equal(connectorSideOfEndpoint(bottomPatch.connector!.start!), "bottom");
  assert.throws(() => resolveConnectChange(line, undefined, { end: "start", side: "top" }), /Usa side solo/);

  // 7. Clonar plantilla conserva auto: true remapeado; soltar referencia guarda el borde resuelto y quita auto.
  const doc = { ...blank("Diagrama", 800, 600), layers: [panelA, panelB, line] };
  assert.equal(documentSchema.safeParse(doc).success, true);
  const cloned = copyTemplate(doc);
  const clonedLine = cloned.layers.find((entry) => entry.style === "connector")!;
  const clonedA = cloned.layers.find((entry) => entry.name === "Viñeta A")!;
  assert.equal(clonedLine.connector?.start?.layerId, clonedA.id);
  assert.equal(clonedLine.connector?.start?.auto, true);

  const detached = detachConnectorEnds(line, new Map([[panelA.id, panelA], [panelB.id, panelB]]), new Set([panelB.id]));
  assert.equal(detached.connector?.start?.layerId, undefined);
  assert.equal(detached.connector?.start?.auto, undefined);
  assert.deepEqual(connectorPoints(detached, new Map([[panelB.id, panelB]])).start, { x: 300, y: 150 });

  // 8. Estilo opcional en conectores: patrón dash (solid/dashed/dotted), borde exterior en bounds, escalado y paleta.
  assert.deepEqual(documentContract().connector.dashes, ["solid", "dashed", "dotted"]);
  assert.deepEqual(documentContract().connector.outlineWidth, [0, 16]);
  assert.equal(connectorDashArray("solid", 8), undefined);
  const dashed = connectorDashArray("dashed", 8, 4)!;
  const dotted = connectorDashArray("dotted", 8, 4)!;
  assert.ok(dashed[0] > 0 && dashed[1] > 8);
  assert.ok(dotted[0] < 1 && dotted[1] > 16);

  const plainConn = layer("graphic", "C1", {
    style: "connector", x: 100, y: 100, width: 200, height: 10, color: "#facc15",
    connector: { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 }, thickness: 8, startCap: "dot", endCap: "none" },
  });
  const outlinedConn = {
    ...plainConn,
    connector: { ...plainConn.connector, dash: "dashed" as const, outlineWidth: 4, outlineColor: "#0f172a" },
  };
  const plainPts = connectorPoints(plainConn, new Map());
  const plainBounds = connectorBounds(plainConn, plainPts);
  const outlinedBounds = connectorBounds(outlinedConn, plainPts);
  // El borde exterior de 4 px expande la caja envolvente 4 px hacia cada lado (+8 px de ancho y alto).
  assert.equal(Math.round(outlinedBounds.width - plainBounds.width), 8);
  assert.equal(Math.round(outlinedBounds.height - plainBounds.height), 8);

  // scaledConnector escala tanto thickness como outlineWidth al cambiar de formato.
  const scaled = scaledConnector(outlinedConn, 0.5);
  assert.equal(scaled?.thickness, 4);
  assert.equal(scaled?.outlineWidth, 2);

  // paletteWarnings vigila outlineColor del conector dentro del acuerdo de paleta.
  const outOfPaletteDoc = {
    ...blank("Paleta conector", 800, 600),
    palette: { colors: ["#ffffff", "#facc15"], fonts: ["Arial" as const] },
    layers: [outlinedConn],
  };
  assert.ok(paletteWarnings(outOfPaletteDoc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#0f172a"));

  // normalizeRecipe traduce alias en español para connector.dash ("guiones", "punteada").
  const normalizedDash = normalizeRecipe({
    changes: [{ op: "add", kind: "graphic", name: "R", set: { style: "connector", connector: { dash: "guiones" } } }],
  }) as { changes: Array<{ set?: { connector?: { dash?: string } } }> };
  assert.equal(normalizedDash.changes[0].set?.connector?.dash, "dashed");
});

test("wordBreakWarnings detecta palabras partidas por falta de ancho sin falsos positivos", () => {
  // Saltos normales entre palabras completas no generan avisos.
  assert.deepEqual(
    wordBreakWarnings("Titular", 1, "Tu mejor amigo\nte espera hoy", [
      { text: "Tu mejor amigo" },
      { text: "te espera hoy" },
    ]),
    [],
  );

  // Una palabra dividida en dos renglones reporta índice de palabra, texto completo y fragmentos.
  assert.deepEqual(
    wordBreakWarnings("Sello", 4, "ADOPCIÓN\nCON AMOR", [
      { text: "ADOPCIÓ" },
      { text: "N" },
      { text: "CON" },
      { text: "AMOR" },
    ]),
    [{ layer: "Sello", index: 4, code: "WORD_BROKEN", word: 0, text: "ADOPCIÓN", parts: ["ADOPCIÓ", "N"] }],
  );

  // También detecta una palabra dividida en tres renglones y respeta las palabras intactas posteriores.
  assert.deepEqual(
    wordBreakWarnings("Etiqueta", 2, "Hola EXTRAORDINARIO fin", [
      { text: "Hola" },
      { text: "EXTRA" },
      { text: "ORDIN" },
      { text: "ARIO fin" },
    ]),
    [{ layer: "Etiqueta", index: 2, code: "WORD_BROKEN", word: 1, text: "EXTRAORDINARIO", parts: ["EXTRA", "ORDIN", "ARIO"] }],
  );

  // El texto truncado por falta de altura (TEXT_CLIPPED) no se confunde con una palabra partida.
  assert.deepEqual(
    wordBreakWarnings("Corto", 3, "Centro especializado en equipos", [{ text: "Centro" }]),
    [],
  );
});

test("los distintivos nacen centrados por defecto y respetan una alineación explícita", () => {
  assert.equal(layer("badge", "Oferta").align, "center");
  assert.equal(layer("badge", "Izquierda", { align: "left" }).align, "left");
  assert.equal(layer("text", "Titular").align, "left");
});

test("photoVisibleBounds proyecta la silueta opaca de un recorte con flip, sticker y clipTo", () => {
  assert.equal(normalizedRatio(0.1236), 0.124);
  assert.equal(normalizedRatio(-0.5), 0);
  assert.equal(normalizedRatio(1.4), 1);

  const photo = layer("photo", "Gato", {
    x: 100, y: 200, width: 200, height: 200, fit: "contain",
  });
  const opaque = { left: 0.1, top: 0.2, right: 0.8, bottom: 0.9 };
  // Imagen cuadrada 100x100 dentro de 200x200 -> escala 2x.
  assert.deepEqual(photoVisibleBounds(photo, { width: 100, height: 100 }, opaque), {
    x: 120, y: 240, width: 140, height: 140,
  });

  // Con flip horizontal, left=0.1..right=0.8 pasa a 0.2..0.9 -> x = 100 + 40 = 140.
  const flipped = { ...photo, design: { flip: true } };
  assert.deepEqual(photoVisibleBounds(flipped, { width: 100, height: 100 }, opaque), {
    x: 140, y: 240, width: 140, height: 140,
  });

  // Con focusX=0 en caja más ancha (300x200), flip refleja sobre el ancho de la capa igual que PhotoArtwork.
  const asymmetric = layer("photo", "Gato asimetrico", {
    x: 100, y: 200, width: 300, height: 200, fit: "contain", focusX: 0, focusY: 0,
    design: { flip: true, flipY: true },
  });
  assert.deepEqual(photoVisibleBounds(asymmetric, { width: 100, height: 100 }, opaque), {
    x: 240, y: 220, width: 140, height: 140,
  });

  // El recorte clipBounds limita la silueta visible al interior del marco padre.
  assert.deepEqual(
    photoVisibleBounds(photo, { width: 100, height: 100 }, opaque, { x: 100, y: 200, width: 200, height: 150 }),
    { x: 120, y: 240, width: 140, height: 110 },
  );
});

test("compactMeasurementReport omite text.words sin perder avisos, renglones ni cajas", () => {
  const full = {
    name: "Anuncio",
    width: 1080,
    height: 1350,
    warnings: [{ layer: "Titular", index: 1, code: "WORD_BROKEN", word: 0, text: "ADOPCIÓN", parts: ["ADOPCIÓ", "N"] }],
    layers: [
      { index: 0, name: "Fondo", kind: "background", bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
      {
        index: 1,
        name: "Titular",
        kind: "text",
        bounds: { x: 72, y: 100, width: 400, height: 80 },
        text: {
          fontFamily: "Fraunces",
          fontSize: 48,
          lines: [{ text: "Hola mundo", width: 220 }],
          words: [
            { index: 0, text: "Hola", line: 0, x: 72, y: 100, width: 90, height: 48 },
            { index: 1, text: "mundo", line: 0, x: 170, y: 100, width: 120, height: 48 },
          ],
        },
      },
    ],
  };

  const compact = compactMeasurementReport(full);
  // Conserva avisos, renglones y dimensiones; elimina solo el arreglo words sin mutar el objeto original.
  assert.deepEqual(compact.warnings, full.warnings);
  assert.equal("words" in compact.layers[1].text!, false);
  assert.deepEqual(compact.layers[1].text?.lines, [{ text: "Hola mundo", width: 220 }]);
  assert.equal(full.layers[1].text?.words.length, 2);
});

test("el catálogo nativo incluye los 20 nuevos recortes diversos con ids únicos", () => {
  const expectedIds = [
    "studio-hamburguesa-artesanal",
    "studio-rebanada-pizza",
    "studio-pastel-rebanada",
    "studio-tacos",
    "studio-cachorro-feliz",
    "studio-gatito-tierno",
    "studio-estetoscopio",
    "studio-mancuerna-fitness",
    "studio-ramo-flores",
    "studio-pila-libros",
    "studio-guitarra-acustica",
    "studio-camara-fotografica",
    "studio-tenis-deportivos",
    "studio-maleta-cabina",
    "studio-cactus-maceta",
    "studio-lampara-escritorio",
    "studio-smartphone",
    "studio-tableta",
    "studio-bocina-bluetooth",
    "studio-control-videojuego",
  ];
  const ids = photoSamples.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of expectedIds) {
    assert.ok(ids.includes(id), `Falta el recurso ${id} en photoCatalog.ts`);
  }
});

test("normalizeRecipe normaliza ángulos negativos y mayores a 360 en design.angle y design.arcStart", () => {
  const normalized = normalizeRecipe({
    changes: [
      { op: "add", kind: "graphic", name: "Ondas", set: { style: "patWaves", design: { angle: -18 } } },
      { op: "add", kind: "graphic", name: "Arco", set: { style: "arc", design: { arcStart: -45 } } },
      { op: "add", kind: "background", name: "Fondo", set: { style: "gradientLinear", design: { angle: 405 } } },
      { op: "add", kind: "background", name: "Exacto", set: { style: "gradientLinear", design: { angle: 360 } } },
    ],
  }) as { changes: Array<{ set?: { design?: { angle?: number; arcStart?: number } } }> };

  assert.equal(normalized.changes[0].set?.design?.angle, 342);
  assert.equal(normalized.changes[1].set?.design?.arcStart, 315);
  assert.equal(normalized.changes[2].set?.design?.angle, 45);
  assert.equal(normalized.changes[3].set?.design?.angle, 360);
});

test("orderMeasurementReport coloca warnings primero y warningsOnlyMeasurementReport omite capas", () => {
  const full = {
    name: "Infografía",
    width: 1080,
    height: 1920,
    safeArea: { left: 54, top: 96, right: 54, bottom: 96 },
    layers: [
      { index: 0, name: "Fondo", kind: "background" },
      { index: 1, name: "Titular", kind: "text" },
    ],
    warnings: [{ layer: "Titular", index: 1, code: "LOW_CONTRAST", ratio: 3.1, minimum: 4.5 }],
    preview: "abc123",
  };

  const ordered = orderMeasurementReport(full);
  assert.equal(Object.keys(ordered)[0], "warnings");

  const summary = warningsOnlyMeasurementReport(ordered);
  assert.equal(Object.keys(summary)[0], "warnings");
  assert.deepEqual(summary.warnings, full.warnings);
  assert.equal(summary.layerCount, 2);
  assert.equal("layers" in summary, false);
  assert.equal(summary.preview, "abc123");
});

test("previewDimensions conserva nitidez en formatos altos y respeta topes de lado, área y entradas inválidas", () => {
  assert.deepEqual(previewDimensions(1080, 1920), { width: 720, height: 1280 });
  assert.deepEqual(previewDimensions(1080, 1080), { width: 960, height: 960 });
  assert.deepEqual(previewDimensions(760, 360), { width: 760, height: 360 });
  const extraTall = previewDimensions(1080, 3000);
  assert.equal(extraTall.height, maxPreviewSide);
  assert.ok(extraTall.width > 500);
  assert.deepEqual(previewDimensions(0, -10), { width: 1, height: 1 });
  assert.deepEqual(previewDimensions(Number.NaN, Number.POSITIVE_INFINITY), { width: 1, height: 1 });
});

test("resolveStyleWordIndex resuelve por index, match con puntuación en bordes, mayúsculas y occurrence sin mezclar criterios", () => {
  const frase = "Cuida el agua, ahorra agua hoy.";
  assert.equal(resolveStyleWordIndex(frase, { index: 2 }), 2);
  // Sin puntuación en match, cuenta tanto "agua," como "agua" en orden natural.
  assert.equal(resolveStyleWordIndex(frase, { match: "agua", occurrence: 1 }), 2);
  assert.equal(resolveStyleWordIndex(frase, { match: "agua", occurrence: 2 }), 4);
  // Con puntuación explícita en match, busca esa forma exacta.
  assert.equal(resolveStyleWordIndex(frase, { match: "agua," }), 2);
  // Insensible a mayúsculas y puntuación en bordes cuando no existe la capitalización exacta.
  assert.equal(resolveStyleWordIndex(frase, { match: "HOY" }), 5);

  const repetida = "El agua cuida el agua y nuestra salud.";
  assert.equal(resolveStyleWordIndex(repetida, { match: "el", occurrence: 1 }), 3);
  assert.throws(() => resolveStyleWordIndex(repetida, { match: "el", occurrence: 2 }), /Solo hay 1 coincidencia/);
  assert.equal(resolveStyleWordIndex(repetida, { match: "EL", occurrence: 1 }), 0);
  assert.equal(resolveStyleWordIndex(repetida, { match: "EL", occurrence: 2 }), 3);
  assert.throws(() => resolveStyleWordIndex(repetida, { match: "fuego" }), /No se encontró/);
  assert.throws(() => resolveStyleWordIndex(repetida, { match: "agua", occurrence: 3 }), /Solo hay 2 coincidencias/);
  // También soporta frases consecutivas y ocurrencias repetidas de la misma frase.
  assert.deepEqual(resolveStyleWordIndices(repetida, { match: "el agua", occurrence: 1 }), [3, 4]);
  assert.deepEqual(resolveStyleWordIndices(repetida, { match: "EL AGUA", occurrence: 1 }), [0, 1]);
  assert.deepEqual(resolveStyleWordIndices(repetida, { match: "EL AGUA", occurrence: 2 }), [3, 4]);

  // Si se aplica sobre una capa que no es de texto, falla por tipo de capa antes que por palabra ausente.
  assert.throws(
    () => styleWord(layer("graphic", "Caja"), { match: "agua" }, { bold: true }),
    /capa de texto/,
  );
});

test("resolveAddLayerIndex ubica capas nuevas por defecto o relativas con before y after", () => {
  const stack = [{ kind: "background" as const }, { kind: "graphic" as const }, { kind: "text" as const }];
  assert.equal(resolveAddLayerIndex(stack, "background"), 1);
  assert.equal(resolveAddLayerIndex(stack, "graphic"), 3);
  assert.equal(resolveAddLayerIndex(stack, "graphic", 1, "before"), 1);
  assert.equal(resolveAddLayerIndex(stack, "graphic", 1, "after"), 2);
  assert.throws(() => resolveAddLayerIndex(stack, "graphic", 9, "before"), /fuera de la lista/);
});

test("los 28 gráficos de naturaleza, infografía, astronomía, datos, tablas y formas orgánicas están registrados en graphics y admiten borde", () => {
  assert.equal(infographicGraphicStyles.length, 28);
  for (const style of infographicGraphicStyles) {
    const entry = graphics[style];
    assert.ok(entry, `Falta el gráfico ${style}`);
    assert.equal(entry.group, "Infografía");
    assert.ok(entry.width > 0 && entry.height > 0 && entry.path.length > 10);
    assert.equal(acceptsBadgeBorder({ kind: "graphic", style, assetId: null }), true);
    // En `table`, `design.endColor` ya representa el fondo de las filas de datos, por lo que no activa degradado.
    assert.equal(acceptsBadgeGradient({ kind: "graphic", style, assetId: null }), style !== "table");
  }
  assert.equal(acceptsBadgeGradient({ kind: "graphic", style: "connector", assetId: null }), false);
  assert.equal(acceptsBadgeGradient({ kind: "graphic", style: "spotlight", assetId: null }), false);
  assert.equal(acceptsBadgeGradient({ kind: "badge", style: "badgeOutline", assetId: null }), false);
});

test("shapeFillProps, borderDashPattern y progressBarGeometry calculan degradados, bordes discontinuos y avance", () => {
  const leaf = layer("graphic", "Hoja", {
    style: "leafIcon", color: "#1b7a4e",
    design: { gradientFill: true, endColor: "#7ce6a4", angle: 45, badgeBorderWidth: 4, badgeBorderDash: "dashed" },
  });
  const fill = shapeFillProps(leaf, 92, 96);
  assert.ok("fillLinearGradientColorStops" in fill);
  assert.deepEqual(fill.fillLinearGradientColorStops, [0, "#1b7a4e", 1, "#7ce6a4"]);

  assert.equal(borderDashPattern("solid", 4), undefined);
  assert.ok((borderDashPattern("dashed", 4)?.length ?? 0) === 2);
  assert.ok((borderDashPattern("dotted", 4)?.length ?? 0) === 2);

  const half = progressBarGeometry(layer("graphic", "Progreso", {
    style: "progressBar", width: 200, height: 30,
    design: { progress: 50, trackColor: "#e2e8f0", badgeBorderWidth: 4, badgeBorderDash: "dotted" },
  }));
  assert.equal(half.progress, 50);
  assert.equal(half.trackColor, "#e2e8f0");
  assert.equal(half.strokeWidth, 4);
  assert.ok(half.dash && half.dash.length === 2);
  assert.equal(Math.round(half.fillWidth), Math.round((200 - 8) * 0.5));

  const empty = progressBarGeometry(layer("graphic", "Cero", {
    style: "progressBar", width: 200, height: 30, design: { progress: 0 },
  }));
  assert.equal(empty.fillWidth, 0);

  const tiny = progressBarGeometry(layer("graphic", "Mínimo", {
    style: "progressBar", width: 200, height: 30, design: { progress: 2, frameCut: 50 },
  }));
  assert.ok(tiny.fillWidth > 0 && tiny.fillRadius <= tiny.fillWidth / 2);

  const normalized = normalizeRecipe({
    changes: [
      { op: "add", kind: "graphic", name: "Cupón", set: { style: "plain", design: { badgeBorderWidth: 3, badgeBorderDash: "guiones" } } },
      { op: "add", kind: "graphic", name: "Sol", set: { style: "sunIcon", gradient: { from: "#f59e0b", to: "#ef4444" } } },
    ],
  }) as { changes: Array<{ set?: { design?: { badgeBorderDash?: string; gradientFill?: boolean } } }> };
  assert.equal(normalized.changes[0].set?.design?.badgeBorderDash, "dashed");
  assert.equal(normalized.changes[1].set?.design?.gradientFill, true);
});

test("wordHighlightPills fusiona palabras consecutivas del mismo color, patGrain es determinista y distribute respeta gap fijo", () => {
  const pills = wordHighlightPills({
    x: 20,
    y: 40,
    height: 36,
    words: [
      { x: 0, width: 60, fontSize: 30, highlight: "#facc15" },
      { x: 70, width: 80, fontSize: 30, highlight: "#facc15" },
      { x: 160, width: 50, fontSize: 30 },
      { x: 220, width: 60, fontSize: 30, highlight: "#7ce6a4" },
    ],
  }, 500);
  // Las dos primeras palabras del mismo color salen en 1 sola pastilla continua; la cuarta sale aparte.
  assert.equal(pills.length, 2);
  assert.equal(pills[0].color, "#facc15");
  assert.ok(pills[0].width > 150);
  assert.equal(pills[1].color, "#7ce6a4");

  assert.ok(editorialPatterns.some((pattern) => pattern.id === "patGrain"));
  assert.equal(grainUnit(42), grainUnit(42));
  assert.ok(grainUnit(42) >= 0 && grainUnit(42) < 1);

  const cards = [
    layer("graphic", "A", { x: 50, y: 100, width: 100, height: 80 }),
    layer("graphic", "B", { x: 400, y: 100, width: 120, height: 80 }),
    layer("graphic", "C", { x: 200, y: 100, width: 80, height: 80 }),
  ];
  const arranged = arrangeLayerPositions(cards, { kind: "distribute", axis: "x", gap: 24 });
  // Ordenadas por x inicial (A=50, C=200, B=400): A queda en 50, C pasa a 50+100+24=174, B pasa a 174+80+24=278.
  assert.deepEqual(arranged.map((pos) => ({ id: pos.id, x: pos.x })), [
    { id: cards[0].id, x: 50 },
    { id: cards[2].id, x: 174 },
    { id: cards[1].id, x: 278 },
  ]);
});

test("blank acepta color inicial de fondo y normalizeRecipe traduce alias en base.blank", () => {
  const coloredBlank = blank("Papel", 1080, 1350, "#f7f3eb");
  assert.equal(coloredBlank.layers[0]?.name, "Fondo");
  assert.equal(coloredBlank.layers[0]?.color, "#f7f3eb");
  assert.equal(blank("Default", 1080, 1080).layers[0]?.color, "#ffffff");

  const normalized = normalizeRecipe({
    name: "Carrusel",
    base: { type: "blank", width: 1080, height: 1350, backgroundColor: " #F7F3EB " },
    changes: [],
  }) as { base: { type: string; width: number; height: number; color?: string } };
  assert.deepEqual(normalized.base, { type: "blank", width: 1080, height: 1350, color: "#f7f3eb" });
});

test("expandSeriesRecipe combina base, palette y shared con cada lámina y genera slugs ordenados", () => {
  assert.equal(slideFileSlug("Lámina 01 - Portada & Guía", 0), "01-lamina-01-portada-guia");
  const expanded = expandSeriesRecipe({
    base: { type: "blank", width: 1080, height: 1350, backgroundColor: "#F7F3EB" },
    palette: { colors: ["#f7f3eb", "#1b2e2a"], fonts: ["Fraunces", "Inter Variable"] },
    shared: [
      { op: "add", kind: "graphic", name: "Barra", set: { style: "progressBar", x: 96, y: 76, width: 888, height: 18, color: "#1b2e2a" } },
    ],
    slides: [
      { name: "Portada", changes: [{ op: "edit", layer: "Barra", set: { design: { progress: 50 } } }] },
      { name: "Cierre", changes: [{ op: "edit", layer: "Barra", set: { design: { progress: 100 } } }] },
    ],
  });
  assert.equal(expanded.length, 2);
  assert.equal(expanded[0].slug, "01-portada");
  assert.equal(expanded[1].slug, "02-cierre");
  assert.deepEqual(expanded[0].recipe.base, { type: "blank", width: 1080, height: 1350, color: "#f7f3eb" });
  assert.equal((expanded[0].recipe.changes as unknown[]).length, 2);
  assert.equal((expanded[1].recipe.changes as unknown[]).length, 2);
  assert.throws(() => expandSeriesRecipe({ base: { type: "blank", width: 1080, height: 1350 }, slides: [{ name: "Solo una", changes: [] }] }));
  // Campos desconocidos en la raíz de una serie se rechazan con esquema estricto (no se ignoran en silencio).
  assert.throws(() => expandSeriesRecipe({
    base: { type: "blank", width: 1080, height: 1350 },
    compartido: [],
    slides: [{ name: "A", changes: [] }, { name: "B", changes: [] }],
  }));

  // Hoja de contacto de series adapta la proporción de cada celda al formato (4:5, 1:1, 9:16) y organiza de 2 a 12 láminas.
  const fiveSlides = seriesContactSheetLayout(5, 1080, 1350);
  assert.equal(fiveSlides.columns, 3);
  assert.equal(fiveSlides.rows, 2);
  assert.equal(fiveSlides.cells.length, 5);
  assert.equal(fiveSlides.cells[0].imageBox.width, 320);
  assert.equal(fiveSlides.cells[0].imageBox.height, 400);

  const tallSlides = seriesContactSheetLayout(8, 1080, 1920);
  assert.equal(tallSlides.columns, 4);
  assert.equal(tallSlides.rows, 2);
  assert.equal(tallSlides.cells[0].imageBox.height, 440);
  assert.ok(tallSlides.cells[0].imageBox.width < 320);

  // Series panorámicas (como banners 1200×450) conservan su proporción y aprovechan mayor nitidez en tandas cortas (≤ 4 láminas).
  const wideSlides = seriesContactSheetLayout(3, 1200, 450);
  assert.equal(wideSlides.columns, 3);
  assert.equal(wideSlides.rows, 1);
  assert.equal(wideSlides.cells[0].imageBox.width, 540);
  assert.equal(wideSlides.cells[0].imageBox.height, 203);
});

test("slideFileSlug evita duplicar prefijos numéricos que coinciden con el índice de la lámina", () => {
  // Cuando el nombre ya comienza con el número de la lámina actual, no genera 01-01-... ni 02-2-...
  assert.equal(slideFileSlug("01-portada-nihilismo", 0), "01-portada-nihilismo");
  assert.equal(slideFileSlug("1. Portada editorial", 0), "01-portada-editorial");
  assert.equal(slideFileSlug("02 · El sentido", 1), "02-el-sentido");
  assert.equal(slideFileSlug("01", 0), "01-lamina");
  // Si el prefijo numérico es otro (como un año o un capítulo distinto), se conserva intacto.
  assert.equal(slideFileSlug("2026-tendencias", 0), "01-2026-tendencias");
  assert.equal(slideFileSlug("01-el-sentido", 1), "02-01-el-sentido");
});

test("photoCatalogFilter clasifica todos los grupos de fotos y filtra por categoría sin pérdidas", () => {
  for (const group of photoSampleGroups) {
    assert.ok(categoryForPhotoGroup(group.label), `Falta asignar categoría al grupo "${group.label}"`);
  }
  const counts = photoCategoryCounts();
  const totalCounted = Object.values(counts).reduce((sum, count) => sum + count, 0);
  assert.equal(totalCounted, photoSamples.length);
  assert.equal(isPhotoCatalogCategory("garabatos"), true);
  assert.equal(isPhotoCatalogCategory("inexistente"), false);
  assert.equal(photoCategoryOf("studio-garabato-telescopio"), "garabatos");
  assert.equal(photoCategoryOf("studio-gato-sorprendido"), "memes");

  const garabatos = filterCatalogImagesByCategory(photoSamples, "garabatos");
  assert.equal(garabatos.length, counts.garabatos);
  assert.ok(garabatos.length > 0 && garabatos.length < photoSamples.length);
  assert.ok(garabatos.every((photo) => photoCategoryOf(photo.id) === "garabatos"));
});

test("highlightSplitWarnings detecta pastillas continuas partidas entre renglones y respeta saltos explícitos", () => {
  // Una pastilla continua en un solo renglón no genera aviso.
  assert.deepEqual(
    highlightSplitWarnings("Cuerpo", 3, "Vive sin guion", [
      { index: 0, text: "Vive", line: 0 },
      { index: 1, text: "sin", line: 0, highlight: "#e8c547" },
      { index: 2, text: "guion", line: 0, highlight: "#e8c547" },
    ]),
    [],
  );

  // Un salto de línea explícito (\n) escrito por la persona separa dos pastillas intencionales, no un corte por ancho.
  assert.deepEqual(
    highlightSplitWarnings("Titular", 4, "SOLO\nHOY", [
      { index: 0, text: "SOLO", line: 0, highlight: "#e8c547" },
      { index: 1, text: "HOY", line: 1, highlight: "#e8c547" },
    ]),
    [],
  );

  // Cuando la misma pastilla cruza del renglón 0 al renglón 1 por ajuste automático, reporta color, palabras, segmentos y renglones.
  assert.deepEqual(
    highlightSplitWarnings("Ficha 2", 8, "Momentos porque son finitos, no eternos.", [
      { index: 0, text: "Momentos", line: 0 },
      { index: 1, text: "porque", line: 0, highlight: "#e8c547" },
      { index: 2, text: "son", line: 0, highlight: "#e8c547" },
      { index: 3, text: "finitos,", line: 1, highlight: "#e8c547" },
      { index: 4, text: "no", line: 1 },
      { index: 5, text: "eternos.", line: 1, highlight: "#b84a2e" },
    ]),
    [
      {
        layer: "Ficha 2",
        index: 8,
        code: "HIGHLIGHT_SPLIT",
        highlight: "#e8c547",
        words: [1, 2, 3],
        text: "porque son finitos,",
        parts: ["porque son", "finitos,"],
        lines: [0, 1],
      },
    ],
  );
});

test("los 7 íconos editoriales conceptuales están registrados y progressBarGeometry soporta modo segmentado", () => {
  assert.equal(editorialGraphicStyles.length, 7);
  for (const style of editorialGraphicStyles) {
    assert.equal(isEditorialGraphicStyle(style), true);
    const entry = graphics[style];
    assert.ok(entry, `Falta el ícono editorial "${style}" en graphics`);
    assert.equal(entry.group, "Editorial");
    assert.ok(entry.width > 0 && entry.height > 0 && entry.path.length > 10);
    const sample = layer("graphic", entry.name, { style, x: 40, y: 40, width: 100, height: 100, color: "#1b1f2a" });
    assert.equal(acceptsBadgeBorder(sample), true);
    assert.equal(acceptsBadgeGradient(sample), true);
  }

  // En modo continuo (segments = 1 por defecto), segmentBoxes queda vacío.
  const continuous = progressBarGeometry({ width: 500, height: 16, ink: "#1b1f2a", design: { progress: 60 } });
  assert.equal(continuous.segments, 1);
  assert.deepEqual(continuous.segmentBoxes, []);

  // En modo segmentado (5 bloques al 50 %), los 2 primeros van al 100 %, el 3.° al 50 % y los 2 últimos al 0 %.
  const segmented = progressBarGeometry({
    width: 500,
    height: 16,
    ink: "#1b1f2a",
    design: { progress: 50, segments: 5, badgeBorderWidth: 2, trackColor: "#3b556e" },
  });
  assert.equal(segmented.segments, 5);
  assert.equal(segmented.segmentBoxes.length, 5);
  assert.deepEqual(
    segmented.segmentBoxes.map((segment) => Number(segment.fraction.toFixed(2))),
    [1, 1, 0.5, 0, 0],
  );
  const last = segmented.segmentBoxes[4];
  assert.ok(Math.abs((last.x + last.width) - 500) < 0.01);

  // Porcentajes enteros redondeados de `k/6` (17, 33, 67, 83) encajan al bloque entero sin astillas ni huecos;
  // avances parciales reales (25 %) o porcentajes mínimos (1 % en 12 bloques) conservan su fracción real.
  for (const [pct, filled] of [[17, 1], [33, 2], [50, 3], [67, 4], [83, 5]] as const) {
    const bar = progressBarGeometry({ width: 936, height: 14, ink: "#191c2b", design: { progress: pct, segments: 6 } });
    assert.deepEqual(
      bar.segmentBoxes.map((segment) => segment.fraction),
      Array.from({ length: 6 }, (_, i) => (i < filled ? 1 : 0)),
      `progress=${pct} en 6 segmentos debe llenar exactamente ${filled} bloques`,
    );
  }
  const quarterSix = progressBarGeometry({ width: 936, height: 14, ink: "#191c2b", design: { progress: 25, segments: 6 } });
  assert.deepEqual(quarterSix.segmentBoxes.map((segment) => Number(segment.fraction.toFixed(2))), [1, 0.5, 0, 0, 0, 0]);
  const tinyTwelve = progressBarGeometry({ width: 936, height: 14, ink: "#191c2b", design: { progress: 1, segments: 12 } });
  assert.ok(tinyTwelve.segmentBoxes[0].fillWidth > 0);

  // Incluso en barras muy angostas con muchos segmentos y borde grueso, nunca desborda el ancho ni anula el relleno.
  const cramped = progressBarGeometry({
    width: 24,
    height: 40,
    ink: "#1b1f2a",
    design: { progress: 100, segments: 12, badgeBorderWidth: 12 },
  });
  const lastCramped = cramped.segmentBoxes[11];
  assert.ok(Math.abs((lastCramped.x + lastCramped.width) - 24) < 0.01);
  assert.ok(cramped.strokeWidth <= lastCramped.width * 0.35 + 0.001);
  assert.ok(lastCramped.fillWidth > 0);

  // Contrato del documento v1: acepta compassIcon y progressBar con segments 1..12, y rechaza fuera de rango.
  const validDoc = blank("Carrusel", 1080, 1350);
  validDoc.layers.push(
    layer("graphic", "Brújula", { style: "compassIcon", x: 100, y: 200, width: 120, height: 120, color: "#1b1f2a" }),
    layer("graphic", "Barra", { style: "progressBar", x: 80, y: 70, width: 920, height: 16, color: "#e8c547", design: { progress: 40, segments: 5 } }),
  );
  assert.equal(documentSchema.safeParse(validDoc).success, true);

  const invalidSegmentsDoc = structuredClone(validDoc);
  invalidSegmentsDoc.layers[2].design = { progress: 40, segments: 13 };
  assert.equal(documentSchema.safeParse(invalidSegmentsDoc).success, false);
});

test("compactCatalog reduce fotos, formas y esquema sin perder notas ni reglas de combinación parcial", () => {
  const images = [
    { id: "studio-garabato-lupa", label: "Garabato con lupa", kind: "photo", background: "transparent", note: "transparente" },
    { id: "kit-logo-1", label: "Mi logo", kind: "logo", source: "brandKit" },
  ];
  assert.deepEqual(compactCatalogImages(images), [
    { id: "studio-garabato-lupa", label: "Garabato con lupa" },
    { id: "kit-logo-1", label: "Mi logo", kind: "logo", source: "brandKit" },
  ]);

  const styles = {
    background: [{ id: "plain", label: "Sólido" }, { id: "gradientLinear", label: "Lineal" }],
    photo: [{ id: "plain", label: "Rect" }],
    badge: [{ id: "plain", label: "Cápsula", note: "Admite degradado." }],
    logo: [{ id: "plain", label: "Imagen" }],
    text: [{ id: "plain", label: "Texto" }],
    graphic: [
      { id: "arrow", label: "Flecha", group: "Gráficos", note: "Apunta a la derecha." },
      { id: "arc", label: "Arco", group: "Gráficos", note: "Arco horario.", designDefaults: { arcSweep: 270 } },
      { id: "diagonalFine", label: "Bandas finas" },
    ],
  };
  const compactStyles = compactCatalogStyles(styles);
  assert.deepEqual(compactStyles.background, ["plain", "gradientLinear"]);
  assert.deepEqual(compactStyles.graphic, { Gráficos: ["arrow", "arc"], Diagonales: ["diagonalFine"] });
  assert.deepEqual(compactStyles.notes, {
    plain: { note: "Admite degradado." },
    arrow: { note: "Apunta a la derecha." },
    arc: { note: "Arco horario.", designDefaults: { arcSweep: 270 } },
  });

  // Simula un JSON Schema emitido por Zod 4 con `$defs` compartidos entre edit y add.
  const mockSchema = {
    type: "object",
    required: ["name", "base", "changes"],
    properties: {
      name: { type: "string" },
      base: {
        oneOf: [
          { type: "object", required: ["type", "width", "height"], properties: { type: { const: "blank" }, width: {}, height: {}, color: {} } },
          { type: "object", required: ["type"], properties: { type: { const: "current" } }, description: "Lienzo actual." },
        ],
      },
      changes: {
        type: "array",
        items: {
          oneOf: [
            {
              type: "object",
              description: "Edita una capa existente.",
              required: ["op", "layer", "set"],
              properties: { op: { const: "edit" }, layer: {}, set: { $ref: "#/$defs/layerSet" } },
            },
            {
              type: "object",
              required: ["op", "kind", "name"],
              properties: { op: { const: "add" }, kind: {}, name: {}, set: { $ref: "#/$defs/layerSet" }, before: {}, after: {} },
            },
          ],
        },
      },
      palette: {},
    },
    $defs: {
      layerSet: {
        type: "object",
        properties: {
          x: {},
          y: {},
          design: { type: "object", properties: { progress: {}, segments: {} } },
          connector: { type: "object", properties: { route: {}, dash: {} } },
        },
      },
    },
  };
  const compactSchema = compactCatalogSchema(mockSchema);
  assert.deepEqual(compactSchema.base.blank, { required: ["width", "height"], optional: ["color"] });
  assert.deepEqual(compactSchema.base.current, { required: [], optional: [], note: "Lienzo actual." });
  assert.deepEqual(compactSchema.operations.edit, {
    required: ["layer", "set"],
    optional: [],
    note: "Edita una capa existente.",
  });
  assert.deepEqual(compactSchema.layerSet.design, ["progress", "segments"]);
  assert.deepEqual(compactSchema.layerSet.connector, ["route", "dash"]);
  assert.deepEqual(compactSchema.layerSet.partialMergeInEdit, ["design", "connector", "motion"]);

  // Verifica que editar un solo campo de `design` o `connector` conserva el resto de propiedades actuales.
  const bar = layer("graphic", "Progreso", {
    style: "progressBar",
    x: 80,
    y: 70,
    width: 900,
    height: 12,
    color: "#1b2240",
    design: { progress: 20, segments: 5, trackColor: "#ffffff", frameCut: 50 },
  });
  const mergedDesign = patchBadgeDesign(bar, { design: { progress: 40 } });
  assert.deepEqual(mergedDesign, { progress: 40, segments: 5, trackColor: "#ffffff", frameCut: 50 });

  const line = layer("graphic", "Flecha", {
    style: "connector",
    x: 100,
    y: 100,
    width: 200,
    height: 80,
    ink: "#1b2240",
    connector: { thickness: 6, route: "elbow", dash: "solid", endCap: "arrow" },
  });
  const mergedConnector = patchConnectorStyle(line, { connector: { dash: "dashed" } });
  assert.deepEqual(mergedConnector.connector, { thickness: 6, route: "elbow", dash: "dashed", endCap: "arrow" });
});

test("qroma-output-dir resuelve Descargas en Linux (XDG/es/en), Windows y cae a tmpdir si no existe", async () => {
  // Linux con user-dirs.dirs en español ($HOME/Descargas).
  const xdgEs = '# Config\nXDG_DESKTOP_DIR="$HOME/Escritorio"\nXDG_DOWNLOAD_DIR="$HOME/Descargas"\n';
  assert.equal(parseXdgDownloadDir(xdgEs, "/home/ana"), "/home/ana/Descargas");
  // Si xdg-user-dirs deshabilitó Descargas apuntando a "$HOME/", se ignora para no escribir en la raíz del usuario.
  assert.equal(parseXdgDownloadDir('XDG_DOWNLOAD_DIR="$HOME/"\n', "/home/ana"), undefined);

  const linuxCandidates = downloadDirCandidates({
    platform: "linux",
    env: {},
    homeDir: "/home/ana",
    userDirsContent: xdgEs,
  });
  assert.deepEqual(linuxCandidates, ["/home/ana/Descargas", "/home/ana/Downloads"]);

  // Linux con XDG_DOWNLOAD_DIR explícito en entorno tiene prioridad sobre user-dirs.dirs.
  const linuxEnv = await resolveDefaultOutputDirectory({
    platform: "linux",
    env: { XDG_DOWNLOAD_DIR: "/mnt/datos/descargas" },
    homeDir: "/home/ana",
    userDirsContent: xdgEs,
    dirExists: (path) => path === "/mnt/datos/descargas",
    fallbackDir: "/tmp",
  });
  assert.equal(linuxEnv, "/mnt/datos/descargas");

  // Windows resuelve USERPROFILE/Downloads.
  const winCandidates = downloadDirCandidates({
    platform: "win32",
    env: { USERPROFILE: "C:\\Users\\Jorge" },
    homeDir: "C:\\Users\\Jorge",
  });
  assert.equal(winCandidates[0].endsWith("Downloads"), true);
  assert.equal(winCandidates[0].includes("Jorge"), true);

  // Si ninguna carpeta de Descargas existe (por ejemplo CI), cae de forma segura a fallbackDir.
  const fallback = await resolveDefaultOutputDirectory({
    platform: "linux",
    env: {},
    homeDir: "/home/ci",
    userDirsContent: "",
    dirExists: () => false,
    fallbackDir: "/tmp/fallback",
  });
  assert.equal(fallback, "/tmp/fallback");

  // Si Descargas existe pero falla al crear la subcarpeta (ej. solo lectura o permisos), cae a fallbackDir sin bloquear.
  const attempts: string[] = [];
  const safeSubdir = await createDefaultOutputSubdir("qroma-arte-", {
    resolveBase: async () => "/home/ana/Downloads",
    fallbackDir: "/tmp/fallback",
    makeTempDir: async (prefixPath) => {
      attempts.push(prefixPath);
      if (prefixPath.startsWith("/home/ana/Downloads")) {
        throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
      }
      return `${prefixPath}ok1234`;
    },
  });
  assert.equal(attempts.length, 2);
  assert.equal(safeSubdir, "/tmp/fallback/qroma-arte-ok1234");
});

test("glyphSupport cubre flechas y símbolos editoriales con Qroma Symbols y avisa en caracteres fuera de WOFF2", () => {
  // Flechas, viñetas, destellos, palomitas y taches están cubiertos por Qroma Symbols / Qroma Symbols 2.
  assert.deepEqual(unsupportedGlyphs("DESLIZA → ← ↑ ↓ • ✦ ★ ✓ ✕ ♥ ⚡ ⚠"), []);
  assert.equal(
    fontFamilyStack("Qroma Atkinson Hyperlegible Next"),
    '"Qroma Atkinson Hyperlegible Next", "Qroma Symbols", "Qroma Symbols 2", "Qroma Math"',
  );
  assert.equal(
    canvasFontSpec("Qroma Atkinson Hyperlegible Next", true, 24),
    '700 24px "Qroma Atkinson Hyperlegible Next", "Qroma Symbols", "Qroma Symbols 2", "Qroma Math"',
  );

  // Un emoji o un símbolo no presente en el cmap real de Qroma Symbols (como ⇒) genera aviso MISSING_GLYPH.
  assert.deepEqual(unsupportedGlyphs("A ⇒ B"), ["⇒"]);
  const doc = blank("Prueba glifos", 800, 600);
  doc.layers.push(
    layer("text", "Pie válido", { text: "DESLIZA → ✦", x: 60, y: 500, width: 680, height: 40 }),
    layer("text", "Con emoji", { text: "Lanzamiento 🚀 hoy 🚀", x: 60, y: 120, width: 680, height: 80 }),
  );
  const warnings = missingGlyphWarnings(doc);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "MISSING_GLYPH");
  assert.equal(warnings[0].layer, "Con emoji");
  assert.deepEqual(warnings[0].glyphs, ["🚀"]);
});

test("outputFolderPrefix genera prefijos legibles (qroma-cosmos-) y expandSeriesRecipe acepta name", () => {
  assert.equal(outputFolderPrefix("Cosmos", "serie"), "qroma-cosmos-");
  assert.equal(outputFolderPrefix("Qroma Cosmos", "serie"), "qroma-cosmos-");
  assert.equal(outputFolderPrefix("Cosmos y percepción", "serie"), "qroma-cosmos-y-percepcion-");
  assert.equal(outputFolderPrefix("   ", "serie"), "qroma-serie-");
  assert.equal(outputFolderPrefix("!!!", "arte"), "qroma-arte-");
  const longPrefix = outputFolderPrefix("Una guía súper larga sobre el universo y la luz en movimiento", "serie");
  assert.equal(longPrefix.startsWith("qroma-"), true);
  assert.equal(longPrefix.endsWith("-"), true);
  assert.equal(longPrefix.endsWith("--"), false);
  assert.ok(longPrefix.length <= "qroma-".length + 32 + 1);

  const slides = expandSeriesRecipe({
    name: "Cosmos",
    base: { type: "blank", width: 1080, height: 1350, color: "#0e1326" },
    shared: [],
    slides: [{ name: "01-portada", changes: [] }, { name: "02-cierre", changes: [] }],
  });
  assert.equal(slides.length, 2);
});

test("recommendBubbleForText respeta el margen real (gap) del texto anclado en thoughtBubble", () => {
  const bubble = layer("graphic", "Globo 4", {
    style: "thoughtBubble",
    x: 450,
    y: 888,
    width: 546,
    height: 285,
    color: "#1b2342",
    design: { bubbleTailSide: "left", bubbleTailOffset: 55, badgeBorderWidth: 4, badgeBorderColor: "#72d6c9" },
  });
  // Simula un texto anclado con place: "inside", fit: true y gap: 18 px dentro del thoughtBubble.
  const inner = bubbleContentBounds(bubble);
  const gap = 18;
  const textLayer = layer("text", "Texto globo 4", {
    x: inner.x + gap,
    y: inner.y + gap,
    width: inner.width - gap * 2,
    height: inner.height - gap * 2,
    text: "Tu presente es una transmisión en diferido.",
  });
  const recommendedBox = { width: textLayer.width, height: textLayer.height + 16 };
  const suggested = recommendBubbleForText(bubble, 16, textLayer, recommendedBox);
  assert.ok(suggested);
  // Al aplicar el tamaño sugerido y volver a descontar gap=18 por lado, el nuevo contentBox debe cubrir recommendedBox completo.
  const resized = { ...bubble, width: suggested.width, height: suggested.height };
  const resizedInner = bubbleContentBounds(resized);
  assert.ok(resizedInner.width - gap * 2 >= recommendedBox.width - 0.5);
  assert.ok(resizedInner.height - gap * 2 >= recommendedBox.height - 0.5);
});

test("compactCatalog expone valores permitidos (palette, kind, fit), paintByGroup y símbolos de Qroma Symbols", () => {
  // 1. paintByGroup indica color o ink por familia y solo emite paintOverrides si un estilo difiere de su grupo.
  const styles = compactCatalogStyles({
    background: [{ id: "plain" }],
    photo: [{ id: "plain" }],
    badge: [{ id: "plain" }],
    logo: [{ id: "plain" }],
    text: [{ id: "plain" }],
    graphic: [
      { id: "eyeIcon", group: "Editorial" },
      { id: "checkMark", group: "Reacciones" },
      { id: "techGrid", group: "Tecnología" },
      { id: "patHalftone", group: "Tramas" },
      { id: "diagonalWide" },
    ],
  });
  assert.deepEqual(styles.paintByGroup, {
    Editorial: "color",
    Reacciones: "color",
    Tecnología: "ink",
    Tramas: "ink",
    Diagonales: "color",
  });
  assert.equal("paintOverrides" in styles, false);
  assert.equal(graphicStylePaint("eyeIcon"), "color");
  assert.equal(graphicStylePaint("patHalftone"), "ink");
  assert.equal(graphicStylePaint("diagonalWide"), "color");

  // Si en un grupo aparece una excepción individual, paintOverrides la reporta aparte sin romper el arreglo.
  const mixed = compactCatalogStyles({
    background: [],
    photo: [],
    badge: [],
    logo: [],
    text: [],
    graphic: [
      { id: "eyeIcon", group: "Mixto", paint: "color" },
      { id: "brainIcon", group: "Mixto", paint: "color" },
      { id: "patGrain", group: "Mixto", paint: "ink" },
    ],
  });
  assert.equal(mixed.paintByGroup.Mixto, "color");
  assert.deepEqual(mixed.paintOverrides, { patGrain: "ink" });

  // Las diagonales se pintan con color (no con ink), así que el acuerdo de paleta vigila su color.
  const diagDoc = blank("Diagonal en paleta", 800, 600);
  diagDoc.palette = { colors: ["#ffffff", "#1b2240"], fonts: ["Inter Variable"] };
  diagDoc.layers.push(layer("graphic", "Diagonal", {
    style: "diagonalWide",
    x: 0,
    y: 0,
    width: 800,
    height: 600,
    color: "#1b2240",
    ink: "#ff00aa",
  }));
  assert.deepEqual(paletteWarnings(diagDoc), []);

  // 2. compactCatalogSchema extrae la estructura de palette y los enums cortos (omitiendo style y font).
  const schemaWithEnums = {
    type: "object",
    required: ["name", "base", "changes"],
    properties: {
      name: { type: "string" },
      base: { oneOf: [{ type: "object", required: ["type"], properties: { type: { const: "current" } } }] },
      palette: {
        anyOf: [
          { type: "object", required: ["colors", "fonts"], properties: { colors: { type: "array" }, fonts: { type: "array" } } },
          { type: "null" },
        ],
      },
      changes: {
        type: "array",
        items: {
          oneOf: [
            {
              type: "object",
              required: ["op", "kind", "name"],
              properties: {
                op: { const: "add" },
                kind: { type: "string", enum: [...kinds] },
                name: { type: "string" },
                set: { $ref: "#/$defs/layerSet" },
              },
            },
            {
              type: "object",
              required: ["op", "layers", "axis", "fraction"],
              properties: {
                op: { const: "align" },
                layers: { type: "array" },
                axis: { type: "string", enum: ["x", "y"] },
                fraction: { anyOf: [{ const: 0 }, { const: 0.5 }, { const: 1 }] },
              },
            },
            {
              type: "object",
              required: ["op", "layer", "set"],
              properties: {
                op: { const: "style-word" },
                layer: { type: "string" },
                index: { type: "integer" },
                set: {
                  anyOf: [
                    { type: "object", properties: { ink: {}, bold: {}, italic: {}, highlight: {} } },
                    { type: "null" },
                  ],
                },
              },
            },
            {
              type: "object",
              required: ["op", "layer", "actions"],
              properties: {
                op: { const: "retouch" },
                layer: { type: "string" },
                actions: {
                  type: "array",
                  items: {
                    oneOf: [
                      { type: "object", required: ["op", "tolerance"], properties: { op: { const: "clear-light" }, tolerance: {} } },
                      {
                        type: "object",
                        required: ["op", "mode", "diameter", "points"],
                        properties: { op: { const: "brush" }, mode: { type: "string", enum: ["erase", "restore"] }, diameter: {}, points: {} },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    },
    $defs: {
      layerSet: {
        type: "object",
        properties: {
          fit: { type: "string", enum: ["contain", "cover"] },
          align: { type: "string", enum: ["left", "center", "right"] },
          editable: { type: "array", items: { type: "string", enum: ["text", "asset", "crop"] } },
          style: { type: "string", enum: ["plain", "arrow"] },
          font: { type: "string", enum: ["Arial", "Inter Variable"] },
          design: {
            type: "object",
            properties: {
              shadowStyle: { type: "string", enum: ["soft", "hard"] },
            },
          },
          connector: {
            type: "object",
            properties: {
              route: { type: "string", enum: ["straight", "elbow", "chamfer"] },
            },
          },
        },
      },
    },
  };
  const compact = compactCatalogSchema(schemaWithEnums);
  assert.deepEqual(compact.palette.required, ["colors", "fonts"]);
  assert.equal(compact.palette.nullable, true);
  assert.deepEqual(compact.operations.add.values, { kind: [...kinds] });
  assert.deepEqual(compact.operations.align.values, { axis: ["x", "y"], fraction: [0, 0.5, 1] });
  assert.deepEqual(compact.operations["style-word"].setFields, ["ink", "bold", "italic", "highlight"]);
  assert.equal(compact.operations["style-word"].setNullable, true);
  assert.deepEqual(compact.operations.retouch.actionShapes, {
    "clear-light": { required: ["tolerance"], optional: [] },
    brush: { required: ["mode", "diameter", "points"], optional: [], values: { mode: ["erase", "restore"] } },
  });
  assert.deepEqual(compact.layerSet.values, {
    fit: ["contain", "cover"],
    align: ["left", "center", "right"],
    editable: ["text", "asset", "crop"],
    "design.shadowStyle": ["soft", "hard"],
    "connector.route": ["straight", "elbow", "chamfer"],
  });

  // 3. Cada símbolo publicado en supportedSymbolsCatalog está realmente cubierto por glyphSupport (en modo normal y compacto).
  const symbols = supportedSymbolsCatalog();
  const compactSymbols = supportedSymbolsCatalog(true);
  assert.deepEqual(symbols.families, ["Qroma Symbols", "Qroma Symbols 2", "Qroma Math"]);
  assert.equal(symbols.groups.arrows.includes("→"), true);
  assert.equal(typeof compactSymbols.groups.arrows, "string");
  assert.equal(compactSymbols.groups.arrows.includes("→"), true);
  assert.ok(JSON.stringify(compactSymbols).length < JSON.stringify(symbols).length - 300);
  for (const list of Object.values(symbols.groups)) {
    for (const symbol of list) {
      assert.deepEqual(unsupportedGlyphs(symbol), [], `El símbolo ${symbol} del catálogo debe estar cubierto`);
    }
  }
  assert.deepEqual(unsupportedGlyphs("⇒"), ["⇒"]);
});

test("selectSeriesSlides filtra láminas conservando numeración y readRecipeFile lee recetas y series desde disco", async () => {
  const expanded = expandSeriesRecipe({
    name: "Carrusel",
    base: { type: "blank", width: 800, height: 800 },
    shared: [],
    slides: [
      { name: "Portada", changes: [] },
      { name: "Idea uno", changes: [] },
      { name: "Idea dos", changes: [] },
      { name: "Cierre", changes: [] },
    ],
  });
  const picked = selectSeriesSlides(expanded, [4, 2]);
  assert.deepEqual(
    picked.map(({ index, slug }) => ({ index, slug })),
    [
      { index: 1, slug: "02-idea-uno" },
      { index: 3, slug: "04-cierre" },
    ],
  );
  assert.throws(() => selectSeriesSlides(expanded, []), /al menos una lámina/);
  assert.throws(() => selectSeriesSlides(expanded, [0]), /Lámina inválida/);
  assert.throws(() => selectSeriesSlides(expanded, [5]), /Lámina inválida/);
  assert.throws(() => selectSeriesSlides(expanded, [2, 2]), /repetida/);

  const dir = await mkdtemp(join(tmpdir(), "qroma-recipe-file-"));
  try {
    const singlePath = join(dir, "receta.json");
    const bomPath = join(dir, "receta-bom.json");
    const seriesPath = join(dir, "serie.json");
    const badSlidesPath = join(dir, "serie-mala.json");
    const brokenPath = join(dir, "roto.json");
    const arrayPath = join(dir, "lista.json");
    await Promise.all([
      writeFile(singlePath, JSON.stringify({ name: "Uno", base: { type: "blank", width: 400, height: 400 }, changes: [] })),
      writeFile(bomPath, "\uFEFF" + JSON.stringify({ name: "Con BOM", base: { type: "blank", width: 400, height: 400 }, changes: [] })),
      writeFile(seriesPath, JSON.stringify({ base: { type: "blank", width: 400, height: 400 }, slides: [{ changes: [] }, { changes: [] }] })),
      writeFile(badSlidesPath, JSON.stringify({ base: { type: "blank", width: 400, height: 400 }, slides: "no-es-lista" })),
      writeFile(brokenPath, "{ json invalido"),
      writeFile(arrayPath, "[1, 2, 3]"),
    ]);

    const single = await readRecipeFile(singlePath);
    assert.equal(single.isSeries, false);
    assert.equal(single.data.name, "Uno");

    const bom = await readRecipeFile(bomPath);
    assert.equal(bom.isSeries, false);
    assert.equal(bom.data.name, "Con BOM");

    const series = await readRecipeFile(seriesPath);
    assert.equal(series.isSeries, true);
    assert.equal(series.data.slides.length, 2);

    // Un archivo que declara `slides` mal formado se clasifica como serie para que el validador reporte el problema real.
    const badSlides = await readRecipeFile(badSlidesPath);
    assert.equal(badSlides.isSeries, true);

    await assert.rejects(() => readRecipeFile(join(dir, "inexistente.json")), /No se encontró/);
    await assert.rejects(() => readRecipeFile(join(dir, "nota.txt")), /archivo \.json/);
    await assert.rejects(() => readRecipeFile(brokenPath), /JSON válido/);
    await assert.rejects(() => readRecipeFile(arrayPath), /objeto JSON/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("containerEmptySpaceWarnings avisa en tarjetas y globos con mucha altura vacía sin falsos positivos", () => {
  const doc = blank("Prueba espacio vacío", 1080, 1350);
  // 1. Tarjeta demasiado alta (320 px) con un solo texto corto (50 px reales de renglones): debe avisar.
  const tallCard = layer("graphic", "Tarjeta 1", {
    style: "plain", x: 80, y: 120, width: 420, height: 320, color: "#1b2240",
    design: { badgeBorderWidth: 4, badgeBorderColor: "#72d6c9" },
  });
  const shortText = layer("text", "Texto 1", {
    x: 108, y: 150, width: 364, height: 260, text: "Idea breve",
  });
  // 2. Tarjeta equilibrada con ícono + título + párrafo que juntos ocupan > 65 % del alto: NO debe avisar.
  const balancedCard = layer("graphic", "Tarjeta 2", {
    style: "plain", x: 560, y: 120, width: 420, height: 320, color: "#1b2240",
  });
  const cardIcon = layer("graphic", "Ícono 2", {
    style: "eyeIcon", x: 588, y: 146, width: 48, height: 48, color: "#72d6c9",
  });
  const cardTitle = layer("text", "Título 2", {
    x: 588, y: 210, width: 364, height: 40, text: "Bloque completo",
  });
  const cardBody = layer("text", "Cuerpo 2", {
    x: 588, y: 264, width: 364, height: 140, text: "Varios renglones que llenan bien la tarjeta.",
  });
  // 3. Panel decorativo de fondo (> 70 % del lienzo): NO debe avisar aunque tenga poco texto encima.
  const fullPanel = layer("graphic", "Marco fondo", {
    style: "plain", x: 40, y: 40, width: 1000, height: 1270, color: "#0f172a",
  });
  // 4. Globo muy alto con un texto corto en el centro: debe avisar y sugerir un alto menor.
  const tallBubble = layer("graphic", "Globo 1", {
    style: "speechBubble", x: 80, y: 520, width: 500, height: 380, color: "#1b2240",
  });
  const bubbleText = layer("text", "Texto globo", {
    x: 140, y: 610, width: 380, height: 180, text: "Hola",
  });

  doc.layers.push(fullPanel, tallCard, shortText, balancedCard, cardIcon, cardTitle, cardBody, tallBubble, bubbleText);
  const measured = [
    { index: 0, name: doc.layers[0].name, kind: doc.layers[0].kind, bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    { index: 1, name: fullPanel.name, kind: fullPanel.kind, bounds: { x: 40, y: 40, width: 1000, height: 1270 } },
    {
      index: 2, name: tallCard.name, kind: tallCard.kind,
      bounds: { x: 80, y: 120, width: 420, height: 320 },
      contentBox: { x: 84, y: 124, width: 412, height: 312 },
    },
    {
      index: 3, name: shortText.name, kind: shortText.kind,
      bounds: { x: 108, y: 150, width: 364, height: 260 },
      text: { bounds: { x: 108, y: 150, width: 180, height: 50 } },
    },
    { index: 4, name: balancedCard.name, kind: balancedCard.kind, bounds: { x: 560, y: 120, width: 420, height: 320 } },
    { index: 5, name: cardIcon.name, kind: cardIcon.kind, bounds: { x: 588, y: 146, width: 48, height: 48 } },
    {
      index: 6, name: cardTitle.name, kind: cardTitle.kind,
      bounds: { x: 588, y: 210, width: 364, height: 40 },
      text: { bounds: { x: 588, y: 210, width: 280, height: 36 } },
    },
    {
      index: 7, name: cardBody.name, kind: cardBody.kind,
      bounds: { x: 588, y: 264, width: 364, height: 140 },
      text: { bounds: { x: 588, y: 264, width: 350, height: 120 } },
    },
    {
      index: 8, name: tallBubble.name, kind: tallBubble.kind,
      bounds: { x: 80, y: 520, width: 500, height: 380 },
      contentBox: { x: 120, y: 556, width: 420, height: 260 },
    },
    {
      index: 9, name: bubbleText.name, kind: bubbleText.kind,
      bounds: { x: 140, y: 610, width: 380, height: 180 },
      text: { bounds: { x: 260, y: 660, width: 120, height: 44 } },
    },
  ];

  const warnings = containerEmptySpaceWarnings(doc, measured);
  assert.deepEqual(warnings.map((w) => w.layer), ["Tarjeta 1", "Globo 1"]);
  assert.equal(warnings[0].code, "CONTAINER_EMPTY_SPACE");
  assert.equal(warnings[0].severity, "info");
  assert.equal(warnings[0].contentHeight, 50);
  assert.ok(warnings[0].emptyHeightPx >= 250);
  assert.ok(warnings[0].recommendedHeight < 320);
  assert.equal(warnings[1].code, "CONTAINER_EMPTY_SPACE");
  assert.ok(warnings[1].recommendedHeight < 380);

  // 5. No recomienda achicar cuando el contenedor está rotado o cuando su texto interior está encogido/recortado.
  const edgeDoc = blank("Bordes espacio vacío", 1080, 1080);
  const rotatedCard = layer("graphic", "Tarjeta girada", {
    style: "plain", x: 80, y: 120, width: 420, height: 320, rotation: 15, color: "#1b2240",
  });
  const rotatedText = layer("text", "Texto girado", {
    x: 120, y: 180, width: 320, height: 60, rotation: 15, text: "Nota",
  });
  const shrunkCard = layer("graphic", "Tarjeta apretada", {
    style: "plain", x: 560, y: 120, width: 420, height: 320, color: "#1b2240",
  });
  const shrunkText = layer("text", "Texto encogido", {
    x: 590, y: 150, width: 360, height: 50, text: "Texto largo encogido",
  });
  edgeDoc.layers.push(rotatedCard, rotatedText, shrunkCard, shrunkText);
  const edgeMeasured = [
    { index: 0, name: edgeDoc.layers[0].name, kind: edgeDoc.layers[0].kind, bounds: { x: 0, y: 0, width: 1080, height: 1080 } },
    { index: 1, name: rotatedCard.name, kind: rotatedCard.kind, bounds: { x: 50, y: 120, width: 480, height: 420 } },
    {
      index: 2, name: rotatedText.name, kind: rotatedText.kind,
      bounds: { x: 120, y: 180, width: 320, height: 60 },
      text: { bounds: { x: 120, y: 180, width: 120, height: 40 } },
    },
    { index: 3, name: shrunkCard.name, kind: shrunkCard.kind, bounds: { x: 560, y: 120, width: 420, height: 320 } },
    {
      index: 4, name: shrunkText.name, kind: shrunkText.kind,
      bounds: { x: 590, y: 150, width: 360, height: 50 },
      text: { bounds: { x: 590, y: 150, width: 340, height: 38 }, fontSize: 18, requestedFontSize: 32, clipped: false },
    },
  ];
  assert.deepEqual(containerEmptySpaceWarnings(edgeDoc, edgeMeasured), []);
});

test("paletteWarnings marca severidad info, ignora patGrain sutil y seriesContactBadge separa avisos críticos de info", () => {
  // 1. Grano de papel sutil (<= 0.25) no dispara PALETTE_COLOR; con opacidad alta sí avisa con severity: "info".
  const doc = blank("Grano y paleta", 1080, 1350);
  doc.palette = { colors: ["#fff4dc", "#1d1b2f"], fonts: ["Arial"] };
  doc.layers[0].color = "#fff4dc";
  doc.layers.push(
    layer("graphic", "Grano sutil", { style: "patGrain", x: 0, y: 0, width: 1080, height: 1350, ink: "#8a6d3b", opacity: 0.15 }),
    layer("text", "Título", { text: "Hola", x: 80, y: 80, width: 600, height: 80, font: "Arial", ink: "#1d1b2f" }),
  );
  assert.deepEqual(paletteWarnings(doc), []);

  doc.layers.push(
    layer("graphic", "Grano fuerte", { style: "patGrain", x: 0, y: 0, width: 1080, height: 1350, ink: "#8a6d3b", opacity: 0.5 }),
    layer("text", "Otra fuente", { text: "Nota", x: 80, y: 200, width: 600, height: 60, font: "Georgia", ink: "#1d1b2f" }),
  );
  const warnings = paletteWarnings(doc);
  assert.equal(warnings.length, 2);
  assert.equal(warnings[0].code, "PALETTE_COLOR");
  assert.equal(warnings[0].severity, "info");
  assert.equal(warnings[0].layer, "Grano fuerte");
  assert.equal(warnings[1].code, "PALETTE_FONT");
  assert.equal(warnings[1].severity, "info");

  // 2. countWarningsBySeverity distingue avisos accionables (contraste, texto encogido) de informativos (paleta, espacio vacío).
  assert.equal(isInfoWarning(warnings[0]), true);
  assert.equal(isInfoWarning({ code: "LOW_CONTRAST", ratio: 2.1, minimum: 3 }), false);
  const counts = countWarningsBySeverity([
    { code: "LOW_CONTRAST", ratio: 2.1, minimum: 3 },
    { code: "CONTAINER_EMPTY_SPACE", severity: "info" },
    ...warnings,
  ]);
  assert.deepEqual(counts, { total: 4, issueCount: 1, infoCount: 3 });

  // 3. seriesContactBadge muestra tono neutro sin avisos, ámbar solo con info y rojo cuando hay problemas accionables.
  assert.deepEqual(seriesContactBadge({ issueCount: 0, infoCount: 0 }), { tone: "ok", suffix: "" });
  assert.deepEqual(seriesContactBadge({ issueCount: 0, infoCount: 4 }), { tone: "info", suffix: " (4 info)" });
  assert.deepEqual(seriesContactBadge({ issueCount: 1, infoCount: 0 }), { tone: "warning", suffix: " (1 aviso)" });
  assert.deepEqual(seriesContactBadge({ issueCount: 2, infoCount: 3 }), { tone: "warning", suffix: " (2 avisos · 3 info)" });
  // Compatibilidad con llamadas que solo pasan warningCount.
  assert.deepEqual(seriesContactBadge({ warningCount: 2 }), { tone: "warning", suffix: " (2 avisos)" });

  // 4. expandSeriesRecipe permite sobreescribir la paleta en una lámina de contraste o quitarla con null.
  const expanded = expandSeriesRecipe({
    name: "Carrusel",
    base: { type: "blank", width: 1080, height: 1350, color: "#fff4dc" },
    palette: { colors: ["#fff4dc", "#1d1b2f"], fonts: ["Arial"] },
    shared: [],
    slides: [
      { name: "Clara", changes: [] },
      { name: "Oscura", palette: { colors: ["#1f2a44", "#fff4dc"], fonts: ["Arial"] }, changes: [] },
      { name: "Libre", palette: null, changes: [] },
    ],
  });
  assert.deepEqual(expanded[0].recipe.palette, { colors: ["#fff4dc", "#1d1b2f"], fonts: ["Arial"] });
  assert.deepEqual(expanded[1].recipe.palette, { colors: ["#1f2a44", "#fff4dc"], fonts: ["Arial"] });
  assert.equal(expanded[2].recipe.palette, null);

  // 5. sortWarningsBySeverity y orderMeasurementReport colocan avisos accionables antes que los informativos.
  const mixed = [
    { code: "PALETTE_COLOR", severity: "info", value: "#ff00aa" },
    { code: "LOW_CONTRAST", ratio: 2.2, minimum: 3 },
    { code: "CONTAINER_EMPTY_SPACE", severity: "info" },
    { code: "TEXT_SHRUNK", reductionPx: 4 },
  ];
  assert.deepEqual(
    sortWarningsBySeverity(mixed).map((item) => item.code),
    ["LOW_CONTRAST", "TEXT_SHRUNK", "PALETTE_COLOR", "CONTAINER_EMPTY_SPACE"],
  );
  const orderedReport = orderMeasurementReport({ name: "Prueba", warnings: mixed });
  assert.equal(Object.keys(orderedReport)[0], "warnings");
  assert.deepEqual(
    orderedReport.warnings.map((item) => (item as { code: string }).code),
    ["LOW_CONTRAST", "TEXT_SHRUNK", "PALETTE_COLOR", "CONTAINER_EMPTY_SPACE"],
  );

  // 6. obsoleteSlideFilenames limpia solo pares completos (.png + .qroma) de la lámina actualizada, nunca archivos sueltos ajenos.
  const stale = obsoleteSlideFilenames(
    [
      "01-portada.png",
      "01-portada.qroma",
      "04-viejo.png",
      "04-viejo.qroma",
      "04-nuevo.png",
      "04-nuevo.qroma",
      "04-recibo-personal.png",
      "04-respaldo-manual.qroma",
    ],
    [{ index: 4, slug: "04-nuevo" }],
  );
  assert.deepEqual(stale.sort(), ["04-viejo.png", "04-viejo.qroma"]);

  // 7. filterCatalogImagesByQuery busca sin acentos ni mayúsculas por todos los términos y compactStyleNote resume párrafos largos.
  const catalogSample = [
    { id: "studio-garabato-monito-helado", label: "Moñito perdiendo su helado" },
    { id: "studio-garabato-idea", label: "Garabato con una idea" },
    { id: "studio-garabato-monito-plantita", label: "Moñito regando una plantita" },
  ];
  assert.deepEqual(
    filterCatalogImagesByQuery(catalogSample, "moñito helado").map((item) => item.id),
    ["studio-garabato-monito-helado"],
  );
  assert.deepEqual(
    filterCatalogImagesByQuery(catalogSample, "MONITO").map((item) => item.id),
    ["studio-garabato-monito-helado", "studio-garabato-monito-plantita"],
  );
  // Una búsqueda con solo signos no debe volcar todo el catálogo.
  assert.deepEqual(filterCatalogImagesByQuery(catalogSample, "!!!"), []);
  assert.equal(compactStyleNote("Es solo el dibujo. El texto va en otra capa."), "Es solo el dibujo. El texto va en otra capa.");
  assert.equal(
    compactStyleNote("Globo de diálogo editable (el texto va en otra capa). Ajusta la cola con design.bubbleTailSide."),
    "Globo de diálogo editable (el texto va en otra capa).",
  );
  // No corta prematuramente en abreviaturas con minúscula como "p. ej.".
  assert.equal(
    compactStyleNote("Usa parámetros cortos, p. ej. color y opacidad para el efecto visual. El resto va aparte."),
    "Usa parámetros cortos, p. ej. color y opacidad para el efecto visual.",
  );
});

test("distintivos y tarjetas con padding, style-word, frameCut, verticalAlign y errores con contexto de serie", () => {
  // 1. style-word funciona en distintivos (badge) sin imagen y sigue rechazando gráficos sin texto.
  const badgeCard = layer("badge", "Consejo 1", {
    style: "plain", x: 72, y: 430, width: 610, height: 150, color: "#ffffff", ink: "#2b2340",
    font: "Bricolage Grotesque", fontSize: 28, bold: false, align: "left",
    text: "Separa datos de deseos\n¿Lo sabes o lo imaginas?",
    design: { frameCut: 12, padding: 20, badgeBorderWidth: 4, badgeBorderColor: "#2b2340", verticalAlign: "top" },
  });
  assert.equal(acceptsWordStyles(badgeCard), true);
  assert.equal(acceptsContainerPadding(badgeCard), true);
  assert.equal(acceptsTextVerticalAlign(badgeCard), true);
  assert.equal(effectiveVerticalAlign(badgeCard), "top");
  assert.equal(effectiveVerticalAlign(layer("badge", "Simple", { text: "Hola" })), "middle");

  const styled = styleWord(badgeCard, { match: "Separa datos" }, { bold: true, fontSize: 34, ink: "#6a4fc9" });
  assert.deepEqual(styled?.words, [
    { index: 0, ink: "#6a4fc9", bold: true, fontSize: 34 },
    { index: 1, ink: "#6a4fc9", bold: true, fontSize: 34 },
  ]);
  assert.throws(() => styleWord(layer("graphic", "Caja", { style: "plain" }), 0, { bold: true }), /distintivo sin imagen/);

  // 2. badgeTextBox, badgeCornerRadius, badgeContentBounds, badgeOuterSizeForInner e innerTextLayer respetan borde + padding.
  assert.equal(badgeCornerRadius(badgeCard), 150 * 0.12);
  assert.equal(badgeCornerRadius(layer("badge", "Cápsula", { style: "plain", width: 300, height: 60 })), 30);
  assert.equal(badgeCornerRadius(layer("badge", "Placa", { style: "badgeSquare", width: 300, height: 60, design: { frameCut: 15 } })), 0);
  assert.deepEqual(badgeTextBox(badgeCard), { x: 24, y: 24, width: 562, height: 102 });
  assert.deepEqual(innerTextLayer(badgeCard).width, 562);
  assert.deepEqual(innerTextLayer(badgeCard).height, 102);
  assert.deepEqual(badgeContentBounds(badgeCard), { x: 96, y: 454, width: 562, height: 102 });
  assert.deepEqual(layerContentBounds(badgeCard), { x: 96, y: 454, width: 562, height: 102 });
  assert.deepEqual(badgeOuterSizeForInner(badgeCard, 600, 140), { width: 648, height: 188 });

  // Un badge sin padding conserva su caja íntegra (sin romper diseños anteriores).
  const legacyBadge = layer("badge", "Clásico", { style: "plain", width: 300, height: 60, design: { badgeBorderWidth: 4 } });
  assert.deepEqual(badgeTextBox(legacyBadge), { x: 0, y: 0, width: 300, height: 60 });
  assert.equal(layerContentBounds(legacyBadge), null);

  // 3. Rectángulo gráfico plain con padding (incluso sin borde) expone contentBox y escala padding en resizeCanvas.
  const paddedCard = layer("graphic", "Tarjeta sin borde", {
    style: "plain", x: 100, y: 200, width: 500, height: 240, color: "#ffffff",
    design: { frameCut: 10, padding: 24 },
  });
  assert.equal(acceptsContainerPadding(paddedCard), true);
  assert.equal(acceptsContainerPadding(layer("graphic", "Flecha", { style: "arrow" })), false);
  assert.deepEqual(rectContentBounds(paddedCard), { x: 124, y: 224, width: 452, height: 192 });
  assert.deepEqual(layerContentBounds(paddedCard), { x: 124, y: 224, width: 452, height: 192 });

  // Al cambiar un rectángulo con padding a una flecha, patchBadgeDesign limpia padding para mantener el documento válido.
  const cleaned = patchBadgeDesign(paddedCard, { style: "arrow" });
  assert.equal(cleaned?.padding, undefined);

  // resizeCanvas escala design.padding junto con los bordes y el documento cumple el contrato.
  const doc = { ...blank("Tarjetas", 1000, 1000), layers: [{ ...badgeCard, wordStyles: styled }, paddedCard] };
  assert.equal(documentSchema.safeParse(doc).success, true);
  const resized = resizeCanvas(doc, 500, 500);
  assert.equal(resized.layers[0].design?.padding, 10);
  assert.equal(resized.layers[1].design?.padding, 12);

  // normalizeRecipe mueve padding suelto dentro de set.design y documentContract registra design.padding.
  const normalized = normalizeRecipe({
    name: "Normaliza padding",
    base: { type: "blank", width: 800, height: 800 },
    changes: [{ op: "add", kind: "badge", name: "Tarjeta", set: { text: "Hola", padding: 20 } }],
  }) as { changes: Array<{ set: { design?: { padding?: number } } }> };
  assert.equal(normalized.changes[0].set.design?.padding, 20);
  assert.deepEqual(documentContract().design.intervals.padding, [0, 400]);

  // containerEmptySpaceWarnings respeta design.padding al sugerir recommendedHeight.
  const tallPaddedCard = layer("graphic", "Tarjeta alta", {
    style: "plain", x: 80, y: 80, width: 500, height: 420, color: "#ffffff",
    design: { padding: 30 },
  });
  const innerTitle = layer("text", "Título", { x: 110, y: 110, width: 440, height: 60, text: "Corto" });
  const emptyWarnings = containerEmptySpaceWarnings(
    { ...blank("Espacio", 1080, 1350), layers: [tallPaddedCard, innerTitle] },
    [
      { index: 0, name: tallPaddedCard.name, kind: "graphic", bounds: { x: 80, y: 80, width: 500, height: 420 }, contentBox: rectContentBounds(tallPaddedCard) },
      { index: 1, name: innerTitle.name, kind: "text", bounds: { x: 110, y: 110, width: 440, height: 60 }, text: { bounds: { x: 110, y: 110, width: 200, height: 40 } } },
    ],
  );
  assert.equal(emptyWarnings.length, 1);
  // 40 px de contenido + 30 px de padding arriba y abajo = 100 px.
  assert.equal(emptyWarnings[0].recommendedHeight, 100);

  // 4. formatChangeError y formatSeriesSlideError nombran la capa, la lámina y separan shared vs cambios de la lámina.
  const changeErr = formatChangeError(17, { op: "style-word", layer: "Frase" }, Error("No se encontró la palabra."));
  assert.equal(changeErr, "Cambio 18 (style-word · capa «Frase»): No se encontró la palabra.");
  assert.equal(
    formatSeriesSlideError(2, "la-chispa", Error(`page.evaluate: Error: ${changeErr}`), 4),
    "Lámina 2 («la-chispa») · Cambio 14 de la lámina (paso 18 en total, style-word · capa «Frase»): No se encontró la palabra.",
  );
  const sharedErr = formatChangeError(2, { op: "edit", layer: "Progreso" }, Error("Propiedad inválida."));
  assert.equal(
    formatSeriesSlideError(1, "portada", Error(sharedErr), 4),
    "Lámina 1 («portada») · Cambio 3 de shared (edit · capa «Progreso»): Propiedad inválida.",
  );
  // También traduce rutas de validación Zod (`changes.N`) al índice real en `shared` o `slides[i].changes`.
  assert.equal(
    formatSeriesSlideError(2, "la-chispa", Error("changes.5.set.color: Color inválido"), 4),
    "Lámina 2 («la-chispa») · slides[1].changes[1].set.color: Color inválido",
  );
  assert.equal(
    formatSeriesSlideError(1, "portada", Error("changes.1.set.color: Color inválido"), 4),
    "Lámina 1 («portada») · shared[1].set.color: Color inválido",
  );
  const seriesSlides = expandSeriesRecipe({
    name: "Serie",
    base: { type: "blank", width: 800, height: 800 },
    shared: [{ op: "edit", layer: "Fondo", set: { color: "#ffffff" } }],
    slides: [{ name: "Uno", changes: [] }, { name: "Dos", changes: [] }],
  });
  assert.equal(seriesSlides[0].sharedCount, 1);
  assert.equal(seriesSlides[1].name, "Dos");
});

test("armonía perceptual de paleta (OKLab) y aviso informativo ORPHAN_WORD", () => {
  // 1. Tintes y sombras cercanos de la misma familia pasan el acuerdo; colores ajenos o pasteles cromáticos sobre blanco sí avisan.
  const palette = ["#fbf4ea", "#2b2340", "#6a4fc9", "#dcd0ff", "#ffffff"];
  assert.equal(matchesPalette("#e6dccb", palette), true); // pista beige cercana al crema #fbf4ea
  assert.equal(matchesPalette("#5b5470", palette), true); // pie gris-índigo cercano a #2b2340
  assert.equal(matchesPalette("#4a4360", palette), true); // cuerpo índigo apagado cercano a #2b2340
  assert.equal(matchesPalette("#e9e4f5", palette), true); // tinta clara cercana al lila #dcd0ff
  assert.equal(matchesPalette("#e2e8f0", ["#ffffff", "#0f172a"]), true); // gris muy suave cercano a blanco puro
  // Tintes pastel claros (fondos de tarjeta y halos) derivados de colores cromáticos presentes en la paleta sí pasan.
  const editorialPalette = ["#f6f0e4", "#18181b", "#2563eb", "#be123c", "#f59e0b"];
  assert.equal(matchesPalette("#dbeafe", editorialPalette), true); // azul pastel de #2563eb
  assert.equal(matchesPalette("#eff6ff", editorialPalette), true); // azul muy claro de #2563eb
  assert.equal(matchesPalette("#ffe4e6", editorialPalette), true); // rosa pastel de #be123c
  assert.equal(matchesPalette("#fef3c7", editorialPalette), true); // ámbar pastel de #f59e0b
  assert.equal(matchesPalette("#fffbeb", editorialPalette), true); // crema ámbar de #f59e0b
  assert.equal(matchesPaletteColor("#ffedd5", "#f97316"), true); // naranja pastel de naranja
  assert.equal(matchesPaletteColor("#ccfbf1", "#0d9488"), true); // verde agua pastel de teal
  assert.equal(matchesPaletteColor("#ede9fe", "#6a4fc9"), true); // lavanda pastel de morado

  assert.equal(matchesPalette("#dcfce7", ["#ffffff", "#0f172a"]), false); // pastel verde no es neutro de blanco
  assert.equal(matchesPalette("#fee2e2", ["#ffffff", "#0f172a"]), false); // pastel rojo no es neutro de blanco
  assert.equal(matchesPalette("#dcfce7", editorialPalette), false); // pastel verde no pertenece a azul/carmín/ámbar
  assert.equal(matchesPaletteColor("#ffedd5", "#dc2626"), false); // naranja pastel no pasa por rojo
  assert.equal(matchesPaletteColor("#ffe4e6", "#f97316"), false); // rosa pastel no pasa por naranja
  assert.equal(matchesPaletteColor("#f3e8ff", "#2563eb"), false); // morado pastel no pasa por azul
  assert.equal(matchesPaletteColor("#cffafe", "#2563eb"), false); // cian pastel no pasa por azul
  assert.equal(matchesPaletteColor("#f3f4f6", "#2563eb"), false); // gris neutro no pasa como pastel de azul
  assert.equal(matchesPaletteColor("#86efac", "#16a34a"), false); // verde neón saturado no es un pastel suave
  assert.equal(matchesPaletteColor("#1d4ed8", "#6a4fc9"), false); // azul distinto de morado
  assert.equal(matchesPaletteColor("#ef4444", "#f97316"), false); // rojo distinto de naranja
  assert.equal(matchesPalette("#8a6d3b", ["#fff4dc", "#1d1b2f"]), false); // salto grande de claridad

  const doc = blank("Armonía", 1080, 1350, "#fbf4ea");
  doc.palette = { colors: ["#fbf4ea", "#2b2340", "#6a4fc9", "#dcd0ff"], fonts: ["Arial"] };
  doc.layers.push(
    layer("graphic", "Progreso", {
      style: "progressBar", x: 72, y: 60, width: 936, height: 12,
      color: "#6a4fc9", design: { progress: 50, segments: 6, trackColor: "#e6dccb" },
    }),
    layer("text", "Cuerpo", { text: "Texto", x: 72, y: 200, width: 600, height: 80, font: "Arial", ink: "#4a4360" }),
    layer("text", "Pie", { text: "01 / 06", x: 72, y: 1200, width: 300, height: 40, font: "Arial", ink: "#5b5470" }),
  );
  assert.deepEqual(paletteWarnings(doc), []);

  // Un color ajeno al acuerdo sigue disparando PALETTE_COLOR informativo.
  doc.layers.push(layer("text", "Intruso", { text: "Verde", x: 72, y: 320, width: 200, height: 50, font: "Arial", ink: "#16a34a" }));
  assert.deepEqual(
    paletteWarnings(doc).map(({ layer: name, value }) => ({ name, value })),
    [{ name: "Intruso", value: "#16a34a" }],
  );

  // 2. orphanWordWarnings detecta palabras huérfanas reales y evita falsos positivos.
  const cardText = "LO QUE IMAGINÉ\n\nPerfecto, mágico y sin un solo detalle fuera de lugar";
  const orphans = orphanWordWarnings("Imaginé", 3, cardText, [
    { text: "LO QUE IMAGINÉ", width: 220 },
    { text: "", width: 0 },
    { text: "Perfecto, mágico y sin", width: 340 },
    { text: "un solo detalle fuera de", width: 350 },
    { text: "lugar", width: 78 },
  ]);
  assert.deepEqual(orphans, [{
    layer: "Imaginé",
    index: 3,
    code: "ORPHAN_WORD",
    severity: "info",
    word: 12,
    text: "lugar",
    line: 5,
    widthPercent: 22,
    suggestion: "de\u00a0lugar",
    hint: "Une las dos últimas palabras con \\u00a0 o activa design.textBalance: true para equilibrar los renglones.",
  }]);
  assert.equal(isInfoWarning(orphans[0]), true);
  assert.deepEqual(countWarningsBySeverity(orphans), { total: 1, issueCount: 0, infoCount: 1 });

  // Un salto explícito (\n) antes de la última palabra es intencional y no dispara ORPHAN_WORD.
  assert.deepEqual(
    orphanWordWarnings("Titular", 1, "La versión\ninventamos", [
      { text: "La versión", width: 300 },
      { text: "inventamos", width: 120 },
    ]),
    [],
  );

  // Una columna angosta con 1 palabra por renglón tampoco es huérfana.
  assert.deepEqual(
    orphanWordWarnings("Columna", 2, "UNO DOS TRES", [
      { text: "UNO", width: 120 },
      { text: "DOS", width: 120 },
      { text: "TRES", width: 120 },
    ]),
    [],
  );

  // Una palabra final ancha (> 50 % del párrafo) no se marca como cabo suelto.
  assert.deepEqual(
    orphanWordWarnings("Remate", 4, "Esto es extraordinariamente", [
      { text: "Esto es", width: 140 },
      { text: "extraordinariamente", width: 320 },
    ]),
    [],
  );

  // Si una palabra se partió por falta de ancho (WORD_BROKEN), no agrega un aviso falso de huérfana.
  assert.deepEqual(
    orphanWordWarnings("Partido", 5, "Hola extraordinario", [
      { text: "Hola extra", width: 200 },
      { text: "ordinario", width: 90 },
    ]),
    [],
  );
});

test("conectores claros, línea divisoria ruleLine y pastillas highlight que respetan palabras vecinas", () => {
  // 1. Pista de validación cuando una receta envía píxeles dentro de set.connector.start/end.
  const connectorHint = recipeValidationHint([
    { code: "too_big", path: ["changes", 2, "set", "connector", "start", "x"] },
  ]);
  assert.match(connectorHint, /proporciones de 0 a 1/);
  assert.match(connectorHint, /operación connect/);
  // Un error de rango en otro campo no dispara la pista de conectores.
  assert.equal(recipeValidationHint([{ code: "too_big", path: ["changes", 0, "set", "opacity"] }]), "");

  // Notas compactas de connector, divider y ruleLine conservan la pista clave en su primera oración.
  assert.match(compactStyleNote(shapeNotes.connector), /connect/);
  assert.match(compactStyleNote(shapeNotes.divider), /rombo|nodos/i);
  assert.match(compactStyleNote(shapeNotes.ruleLine), /horizontal o vertical/i);
  assert.match(compactStyleNote(shapeNotes.ruleLine), /porcentaje.*no píxeles/i);
  assert.equal(formatRuleLinePx(912, 12, 100), "3");
  assert.equal(formatRuleLinePx(912, 14, 140), "4.9");

  // 2. Geometría, contrato, normalización y limpieza de la línea divisoria ruleLine.
  assert.ok(documentContract().styles.includes("ruleLine"));
  assert.deepEqual(documentContract().design.lineDash, ["solid", "dashed", "dotted"]);

  const horizontalRule = ruleLineGeometry({ width: 912, height: 12, design: { stroke: 100, lineDash: "solid" } });
  assert.equal(horizontalRule.orientation, "horizontal");
  assert.equal(horizontalRule.strokeWidth, 3);
  assert.equal(horizontalRule.dash, undefined);
  assert.equal(horizontalRule.lineCap, "butt");
  assert.deepEqual(horizontalRule.points, [0, 6, 912, 6]);

  const verticalDotted = ruleLineGeometry({ width: 16, height: 320, design: { stroke: 150, lineDash: "dotted" } });
  assert.equal(verticalDotted.orientation, "vertical");
  assert.equal(verticalDotted.strokeWidth, 6);
  assert.equal(verticalDotted.lineCap, "round");
  assert.ok(Array.isArray(verticalDotted.dash) && verticalDotted.dash.length === 2);
  // Con remate redondo, los extremos se meten medio grosor para no sobresalir de la caja.
  assert.deepEqual(verticalDotted.points, [8, 3, 8, 317]);
  // El grosor siempre queda acotado al lado corto de la caja.
  assert.equal(ruleLineThickness(400, 4, 300), 4);

  const validDoc = blank("Regla editorial", 1080, 1350);
  const ruleLayer = layer("graphic", "Separador", {
    style: "ruleLine", x: 84, y: 1200, width: 912, height: 12, color: "#1a1926",
    design: { stroke: 120, lineDash: "dashed" },
  });
  validDoc.layers.push(ruleLayer);
  assert.doesNotThrow(() => documentSchema.parse(validDoc));
  assert.equal(acceptsLineDash(ruleLayer), true);
  assert.deepEqual(measuredRuleLine(ruleLayer), { orientation: "horizontal", strokeWidth: 3.6, dash: "dashed" });
  assert.equal(measuredRuleLine(layer("graphic", "Caja", { style: "plain", x: 0, y: 0, width: 100, height: 100 })), null);

  // lineDash en una forma distinta de ruleLine se rechaza en documentSchema.
  const invalidDoc = blank("Regla inválida", 1080, 1350);
  invalidDoc.layers.push(layer("graphic", "Círculo", {
    style: "circle", x: 100, y: 100, width: 120, height: 120,
    design: { lineDash: "dashed" },
  }));
  assert.throws(() => documentSchema.parse(invalidDoc), /lineDash/);

  // Al cambiar de ruleLine a otra forma (como divider), patchBadgeDesign limpia design.lineDash.
  const switched = patchBadgeDesign(ruleLayer, { style: "divider" });
  assert.equal(switched?.lineDash, undefined);

  // normalizeRecipe traduce alias en español para lineDash y lo mueve dentro de set.design.
  const normalized = normalizeRecipe({
    name: "Regla",
    base: { type: "blank", width: 800, height: 600 },
    changes: [{
      op: "add", kind: "graphic", name: "Divisor",
      set: { style: "ruleLine", x: 40, y: 300, width: 720, height: 12, lineDash: "guiones" },
    }],
  }) as { changes: Array<{ set?: { design?: { lineDash?: string } } }> };
  assert.equal(normalized.changes[0].set?.design?.lineDash, "dashed");

  // 3. Pastillas de style-word + highlight dejan aire limpio frente a palabras vecinas en títulos grandes y chicos.
  const headlinePills = wordHighlightPills({
    x: 0,
    y: 200,
    height: 82,
    words: [
      { x: 0, width: 130, fontSize: 76 },
      // Espacio real de 19 px entre "que" e "inventaste."
      { x: 149, width: 371, fontSize: 76, highlight: "#5846d6" },
    ],
  }, 912);
  assert.equal(headlinePills.length, 1);
  // Debe dejar al menos 7 px de aire limpio tras "que" (x=130) en vez de pegarse a menos de 1 px.
  assert.ok(headlinePills[0].x >= 137, `La pastilla quedó demasiado cerca de la palabra previa: x=${headlinePills[0].x}`);
  assert.ok(headlinePills[0].x < 149);

  // Dos palabras contiguas con distinto color de highlight nunca se enciman entre sí.
  const dualPills = wordHighlightPills({
    x: 0,
    y: 100,
    height: 60,
    words: [
      { x: 0, width: 140, fontSize: 56, highlight: "#f4b942" },
      { x: 156, width: 180, fontSize: 56, highlight: "#5846d6" },
    ],
  }, 800);
  assert.equal(dualPills.length, 2);
  assert.ok(dualPills[0].x + dualPills[0].width < dualPills[1].x, "Dos pastillas contiguas de distinto color no deben encimarse");

  // En texto pequeño con hueco estrecho (4 px), nunca invade la palabra anterior.
  assert.ok(wordHighlightSidePadding(18, 4, false) < 3);
  assert.ok(wordHighlightSidePadding(18, 4, true) < 2);

  // groupHighlightRuns fusiona palabras consecutivas con el mismo color incluso si difieren en mayúsculas/minúsculas.
  const runs = groupHighlightRuns([
    { text: "Arco" },
    { text: "con", highlight: "#F4B942" },
    { text: "dos", highlight: "#f4b942" },
    { text: "colores", highlight: "#5846D6" },
    { text: "reales" },
  ]);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0].words.map((w) => w.text), ["con", "dos"]);
  assert.deepEqual(runs[1].words.map((w) => w.text), ["colores"]);
});

test("garabatoMetadata cubre el 100 % de los garabatos y potencia la búsqueda por emoción y orientación visual", () => {
  const garabatos = filterCatalogImagesByCategory(photoSamples, "garabatos");
  assert.equal(garabatos.length, 76);

  // Cobertura total: cada garabato instalado tiene ficha válida y no hay claves huérfanas en garabatoMetadata.
  const installedIds = new Set(photoSamples.map((photo) => photo.id));
  for (const id of Object.keys(garabatoMetadata)) {
    assert.ok(installedIds.has(id), `Clave huérfana en garabatoMetadata: ${id}`);
    assert.equal(photoCategoryOf(id), "garabatos", `Metadato fuera de garabatos: ${id}`);
  }
  for (const item of garabatos) {
    const meta = photoMetadataOf(item.id);
    assert.ok(meta, `Falta metadato en garabatoMetadata para ${item.id}`);
    assert.ok((photoFacings as readonly string[]).includes(meta.facing), `facing inválido en ${item.id}`);
    assert.ok(meta.tags.length >= 3, `Muy pocas etiquetas en ${item.id}`);
    for (const tag of meta.tags) {
      assert.ok(tag.trim().length > 0, `Etiqueta vacía en ${item.id}`);
    }
  }

  // Búsqueda semántica por emoción + dirección visual (sin acentos ni mayúsculas).
  assert.deepEqual(
    filterCatalogImagesByQuery(garabatos, "decepción izquierda").map((item) => item.id),
    ["studio-garabato-lluvia"],
  );
  assert.deepEqual(
    filterCatalogImagesByQuery(garabatos, "decepcion mira derecha").map((item) => item.id),
    ["studio-garabato-monito-helado"],
  );
  assert.ok(
    filterCatalogImagesByQuery(garabatos, "asombro frente").some((item) => item.id === "studio-garabato-monito-estrellas"),
  );
  assert.ok(
    filterCatalogImagesByQuery(garabatos, "calma frente").some((item) => item.id === "studio-garabato-monito-meditando"),
  );
  assert.equal(photoMatchesQuery({ id: "studio-garabato-telescopio", label: "Garabato con telescopio" }, "idealizacion derecha"), true);
  assert.equal(photoMatchesQuery({ id: "studio-garabato-telescopio", label: "Garabato con telescopio" }, "idealizacion izquierda"), false);
  // Búsqueda por inicio de palabra evita falsos positivos ("ira" solo coincide con enojo, no con "estiramiento" ni "respirar").
  assert.deepEqual(
    filterCatalogImagesByQuery(garabatos, "ira").map((item) => item.id),
    ["studio-garabato-enojo"],
  );
  // Conectores de dirección ("mira", "hacia") funcionan junto a otro término sin romper buscar "mira" (mirada) aislado.
  assert.ok(filterCatalogImagesByQuery(garabatos, "hacia izquierda").every((item) => photoMetadataOf(item.id)?.facing === "left"));
  assert.ok(filterCatalogImagesByQuery(photoSamples, "mira").some((item) => item.id === "studio-perrito-mirada-lateral"));

  // Los nuevos garabatos de indicación y presentación aparecen al buscar por intención y dirección.
  assert.ok(filterCatalogImagesByQuery(garabatos, "senalar derecha").some((item) => item.id === "studio-garabato-senalando-derecha"));
  assert.ok(filterCatalogImagesByQuery(garabatos, "senalar derecha").some((item) => item.id === "studio-garabato-monito-senalando"));
  assert.ok(filterCatalogImagesByQuery(garabatos, "arriba frente").some((item) => item.id === "studio-garabato-alto-senalando-arriba"));
  // Los nuevos recortes de collage están en la categoría `collage` y se encuentran por nombre.
  const collage = filterCatalogImagesByCategory(photoSamples, "collage");
  for (const id of [
    "studio-cinta-kraft",
    "studio-nota-adhesiva",
    "studio-sello-lacre",
    "studio-clip-metalico",
    "studio-hoja-papel-cuadriculado",
  ]) {
    assert.ok(collage.some((item) => item.id === id), `Falta recorte de collage ${id}`);
  }

  // compactCatalogImages conserva facing y tags cuando vienen en la ficha sin inventarlos cuando faltan.
  const compacted = compactCatalogImages([
    {
      id: "studio-garabato-lluvia",
      label: "Garabato bajo la lluvia",
      kind: "photo",
      facing: "left",
      tags: ["decepcion", "realidad"],
    },
  ]);
  assert.deepEqual(compacted, [{
    id: "studio-garabato-lluvia",
    label: "Garabato bajo la lluvia",
    facing: "left",
    tags: ["decepcion", "realidad"],
  }]);
});

test("memeMetadata cubre todos los memes, buscar soporta cláusulas OR y los conectores admiten separación gap", () => {
  // 1. Cobertura del 100 % de los 16 recortes en "Memes y reacciones" sin claves huérfanas.
  const memes = filterCatalogImagesByCategory(photoSamples, "memes");
  assert.equal(memes.length, 16);
  const installedIds = new Set(photoSamples.map((photo) => photo.id));
  for (const id of Object.keys(memeMetadata)) {
    assert.ok(installedIds.has(id), `Clave huérfana en memeMetadata: ${id}`);
    assert.equal(photoCategoryOf(id), "memes", `Metadato fuera de memes: ${id}`);
  }
  for (const item of memes) {
    const meta = photoMetadataOf(item.id);
    assert.ok(meta, `Falta metadato en memeMetadata para ${item.id}`);
    assert.ok((photoFacings as readonly string[]).includes(meta.facing), `facing inválido en ${item.id}`);
    assert.ok(meta.tags.length >= 3, `Muy pocas etiquetas en ${item.id}`);
  }
  const suspiciousRight = filterCatalogImagesByQuery(memes, "sospecha derecha").map((item) => item.id);
  assert.ok(suspiciousRight.includes("studio-perrito-mirada-lateral"));
  assert.ok(suspiciousRight.includes("studio-mapache-sospechoso"));
  assert.ok(filterCatalogImagesByQuery(memes, "pena izquierda").some((item) => item.id === "studio-shiba-apenado"));

  // 2. Búsqueda multi-cláusula OR separada por coma o barra vertical, preservando orden y sin duplicados.
  const multi = filterCatalogImagesByQuery(photoSamples, "decepcion izquierda, sospecha derecha, calma frente");
  const multiIds = multi.map((item) => item.id);
  assert.equal(new Set(multiIds).size, multiIds.length, "No debe repetir ids entre cláusulas OR");
  const idxLluvia = multiIds.indexOf("studio-garabato-lluvia");
  const idxPerrito = multiIds.indexOf("studio-perrito-mirada-lateral");
  const idxMeditando = multiIds.indexOf("studio-garabato-monito-meditando");
  assert.ok(idxLluvia >= 0 && idxPerrito > idxLluvia && idxMeditando > idxPerrito);
  assert.equal(
    photoMatchesQuery({ id: "studio-perrito-mirada-lateral", label: "Perrito mirada lateral" }, "decepcion izquierda | sospecha derecha"),
    true,
  );
  assert.deepEqual(filterCatalogImagesByQuery(photoSamples, ",,, | "), []);
  assert.equal(photoMatchesQuery({ id: "studio-garabato-lluvia", label: "Garabato bajo la lluvia" }, ",,,"), false);
  assert.ok(filterCatalogImagesByQuery(photoSamples, "orgullo, , calma frente,").length >= 2);

  // 3. Separación exterior `gap` en extremos conectados del conector (contrato, geometría, giro, escala y validación).
  assert.deepEqual(documentContract().connector.gap, [0, 200]);

  const doc = blank("Prueba gap conector", 800, 600);
  const boxA = layer("graphic", "Caja A", { x: 100, y: 200, width: 120, height: 80, style: "plain" });
  const boxB = layer("graphic", "Caja B", { x: 400, y: 200, width: 120, height: 80, style: "plain" });
  const line = layer("graphic", "Flecha", { x: 220, y: 240, width: 180, height: 4, style: "connector" });

  // Conecta con side: "auto" y gap de 16 px en inicio y 20 px en final.
  const patchedStart = { ...line, ...resolveConnectChange(line, boxA, { end: "start", side: "auto", gap: 16 }) };
  const connected = { ...patchedStart, ...resolveConnectChange(patchedStart, boxB, { end: "end", side: "auto", gap: 20 }) };
  assert.equal(connected.connector?.start?.gap, 16);
  assert.equal(connected.connector?.end?.gap, 20);

  const frames = new Map([[boxA.id, boxA], [boxB.id, boxB]]);
  const pts = connectorPoints(connected, frames);
  // Caja A termina en x=220 (borde derecho) -> con gap 16 queda en x=236; Caja B empieza en x=400 -> con gap 20 queda en x=380.
  assert.ok(Math.abs(pts.start.x - 236) < 0.01);
  assert.ok(Math.abs(pts.start.y - 240) < 0.01);
  assert.ok(Math.abs(pts.end.x - 380) < 0.01);
  assert.ok(Math.abs(pts.end.y - 240) < 0.01);

  // Al girar Caja A 90°, su borde derecho apunta hacia abajo (+Y), por lo que gap desplaza en +Y.
  const rotatedA = { ...boxA, rotation: 90 };
  const fixedRight = { ...line, ...resolveConnectChange(line, rotatedA, { end: "start", side: "right", gap: 25 }) };
  const rotPts = connectorPoints(fixedRight, new Map([[rotatedA.id, rotatedA], [boxB.id, boxB]]));
  // Esquina superior derecha de Caja A girada 90° alrededor de (100, 200): local (120, 40) -> (100 - 40, 200 + 120) = (60, 320), +25 en +Y = (60, 345).
  assert.ok(Math.abs(rotPts.start.x - 60) < 0.01);
  assert.ok(Math.abs(rotPts.start.y - 345) < 0.01);

  // En puerto interior `center`, gap avanza hacia el otro extremo.
  const fromCenter = {
    ...line,
    ...resolveConnectChange(
      { ...line, ...resolveConnectChange(line, boxA, { end: "start", side: "center", gap: 30 }) },
      boxB,
      { end: "end", side: "left", gap: 0 },
    ),
  };
  const centerPts = connectorPoints(fromCenter, frames);
  // Centro de Caja A está en (160, 240); hacia (400, 240) avanza 30 px -> (190, 240).
  assert.ok(Math.abs(centerPts.start.x - 190) < 0.01);
  assert.equal(fromCenter.connector?.end?.gap, undefined);

  // Actualizar el lado sin enviar gap conserva el gap previo; gap: 0 lo elimina; sin `to` se rechaza.
  const switchedSide = { ...connected, ...resolveConnectChange(connected, boxA, { end: "start", side: "right" }) };
  assert.equal(switchedSide.connector?.start?.gap, 16);
  const clearedGap = { ...switchedSide, ...resolveConnectChange(switchedSide, boxA, { end: "start", side: "right", gap: 0 }) };
  assert.equal(clearedGap.connector?.start?.gap, undefined);
  assert.throws(() => resolveConnectChange(line, undefined, { end: "start", x: 100, y: 100, gap: 12 }), /Usa gap solo/);

  // normalizeRecipe sube gap si llegó dentro de set en una operación connect.
  const hoisted = normalizeRecipe({
    name: "Conector con gap",
    base: { type: "blank", width: 800, height: 600 },
    changes: [{ op: "connect", layer: "Flecha", end: "start", set: { to: "Caja A", side: "derecha", gap: 14 } }],
  }) as { changes: Array<{ to?: string; side?: string; gap?: number }> };
  assert.equal(hoisted.changes[0].to, "Caja A");
  assert.equal(hoisted.changes[0].side, "right");
  assert.equal(hoisted.changes[0].gap, 14);

  // documentSchema acepta gap con layerId y rechaza gap > 0 en un extremo libre.
  doc.layers.push(boxA, boxB, connected);
  assert.equal(documentSchema.safeParse(doc).success, true);
  const invalidDoc = structuredClone(doc);
  invalidDoc.layers[invalidDoc.layers.length - 1].connector = { start: { x: 0, y: 0.5, gap: 12 } };
  assert.equal(documentSchema.safeParse(invalidDoc).success, false);

  // scaledConnector escala gap proporcionalmente y detachConnectorEnds conserva la posición visible sin gap residual.
  const scaled = scaledConnector(connected, 1.5);
  assert.equal(scaled?.start?.gap, 24);
  assert.equal(scaled?.end?.gap, 30);
  const detached = detachConnectorEnds(connected, frames, new Set([boxB.id]));
  assert.equal(detached.connector?.start?.layerId, undefined);
  assert.equal(detached.connector?.start?.gap, undefined);
  const detachedPts = connectorPoints(detached, frames);
  assert.ok(Math.abs(detachedPts.start.x - 236) < 0.01);
});

test("conectores con curva suave (route: curve), trayectoria auditable y pistas accionables en LOW_CONTRAST", () => {
  // 1. Contrato de documento y normalización de recetas con alias en español y porcentajes de curve.
  assert.deepEqual(documentContract().connector.routes, ["straight", "elbow", "chamfer", "curve", "bracket"]);
  assert.deepEqual(documentContract().connector.curve, [-1, 1]);

  const normalized = normalizeRecipe({
    name: "Curva exponencial",
    base: { type: "blank", width: 800, height: 600 },
    changes: [
      {
        op: "add", kind: "graphic", name: "Curva",
        set: {
          style: "connector", color: "#d95d39",
          connector: { route: "curva", bend: 0.75, curve: "-60%", dash: "guiones" },
        },
      },
      {
        op: "add", kind: "graphic", name: "Bisel",
        set: { style: "connector", color: "#1d1b18", connector: { route: "chaflan", curve: 40 } },
      },
    ],
  }) as { changes: Array<{ set: { connector?: { route?: string; curve?: number; dash?: string } } }> };
  assert.equal(normalized.changes[0].set.connector?.route, "curve");
  assert.equal(normalized.changes[0].set.connector?.curve, -0.6);
  assert.equal(normalized.changes[0].set.connector?.dash, "dashed");
  assert.equal(normalized.changes[1].set.connector?.route, "chamfer");
  assert.equal(normalized.changes[1].set.connector?.curve, 0.4);

  // 2. Curva en S suave (curve = 0) respeta ejes de puertos conectados y bend.
  const sEndpoints = {
    start: { x: 100, y: 400 },
    end: { x: 500, y: 100 },
    axes: { start: "horizontal" as const, end: "horizontal" as const },
  };
  const sLayer = { connector: { route: "curve", bend: 0.5, curve: 0, thickness: 8, startCap: "none", endCap: "arrow" } } as LayerData;
  const sBezier = connectorBezier(sLayer, sEndpoints);
  assert.ok(sBezier);
  assert.deepEqual(sBezier.c1, { x: 300, y: 400 });
  assert.deepEqual(sBezier.c2, { x: 300, y: 100 });
  const sPath = connectorPathPoints(sLayer, sEndpoints);
  assert.equal(sPath.length, 29);
  assert.deepEqual(sPath[0], sEndpoints.start);
  assert.deepEqual(sPath[sPath.length - 1], sEndpoints.end);

  // En curvas muestreadas, la punta de flecha no se encoge al tamaño de un microsegmento.
  const sStroke = connectorStroke(sLayer, sEndpoints);
  assert.equal(sStroke.pointerLength, 28);

  // 3. Curva en L suave entre puertos perpendiculares (horizontal -> vertical).
  const lBezier = connectorBezier(
    { connector: { route: "curve", bend: 0.5, curve: 0 } } as LayerData,
    { start: { x: 0, y: 0 }, end: { x: 200, y: 200 }, axes: { start: "horizontal", end: "vertical" } },
  );
  assert.ok(lBezier);
  assert.equal(lBezier.c1.y, 0);
  assert.ok(lBezier.c1.x > 80 && lBezier.c1.x < 140);
  assert.equal(lBezier.c2.x, 200);
  assert.ok(lBezier.c2.y > 60 && lBezier.c2.y < 120);

  // 4. Modo arco (curve != 0): arquea incluso extremos alineados horizontalmente; positivo va arriba, negativo abajo.
  const flatEnds = { start: { x: 100, y: 300 }, end: { x: 500, y: 300 } };
  const archUp = { connector: { route: "curve", bend: 0.5, curve: 0.6, thickness: 4, startCap: "none", endCap: "none" } } as LayerData;
  const archDown = { connector: { route: "curve", bend: 0.5, curve: -0.6, thickness: 4, startCap: "none", endCap: "none" } } as LayerData;
  const upReport = connectorReportPath(archUp, flatEnds);
  const downReport = connectorReportPath(archDown, flatEnds);
  assert.equal(upReport.points.length, 9);
  assert.equal(upReport.controlPoints?.length, 2);
  // Punto medio (índice 4): arriba tiene y < 300 y abajo tiene y > 300.
  assert.ok(upReport.points[4].y < 250);
  assert.ok(downReport.points[4].y > 350);
  // La caja envolvente incluye el ápice del arco.
  const archBounds = connectorBounds(archUp, flatEnds);
  assert.ok(archBounds.y < 250);
  assert.ok(archBounds.height > 55);

  // En straight también reporta los dos extremos como trayectoria auditable sin controlPoints.
  const straightReport = connectorReportPath({ connector: { route: "straight" } } as LayerData, flatEnds);
  assert.deepEqual(straightReport, { points: [flatEnds.start, flatEnds.end] });

  // Recorte y punto a distancia sobre una polilínea muestreada avanzan correctamente varios segmentos.
  const trimmed = trimPolylineFromEnd(sPath, false, 40);
  const lastTrimmed = trimmed[trimmed.length - 1];
  assert.ok(Math.hypot(lastTrimmed.x - sEndpoints.end.x, lastTrimmed.y - sEndpoints.end.y) > 30);
  const tangentRef = pointAlongPathFromEnd(sPath, false, 28);
  assert.ok(tangentRef && tangentRef.x < sEndpoints.end.x);

  // 5. Diagnóstico accionable en LOW_CONTRAST (umbral WCAG de texto grande y opacidad baja).
  const nearBoldThreshold = contrastFixAdvice({
    ratio: 3.29, minimum: 4.5, fontSize: 18, bold: true, opacity: 1,
  });
  assert.equal(nearBoldThreshold.largeTextFontSize, 19);
  assert.equal(nearBoldThreshold.largeTextWithBold, undefined);
  assert.ok(nearBoldThreshold.hint?.includes("19 px"));

  const canUseBold = contrastFixAdvice({
    ratio: 3.4, minimum: 4.5, fontSize: 20, bold: false, opacity: 1,
  });
  assert.equal(canUseBold.largeTextFontSize, 24);
  assert.equal(canUseBold.largeTextWithBold, true);
  assert.ok(canUseBold.hint?.includes("bold: true"));

  const opacityIssue = contrastFixAdvice({
    ratio: 4.3, minimum: 4.5, fontSize: 22, bold: false, opacity: 0.82, fullOpacityPasses: true,
  });
  assert.equal(opacityIssue.recommendedOpacity, 1);
  assert.equal(opacityIssue.largeTextFontSize, 24);
  assert.ok(opacityIssue.hint?.includes("opacidad a 1"));

  const trulyLow = contrastFixAdvice({
    ratio: 2.1, minimum: 4.5, fontSize: 16, bold: false, opacity: 1,
  });
  assert.deepEqual(trulyLow, {});
});

test("analyzeCardContainer, fitContainerPatch y normalización de fit-container ajustan tarjetas y globos", () => {
  const doc = blank("Tarjetas simétricas", 1080, 1350);
  const card = layer("graphic", "Tarjeta", {
    style: "plain", x: 72, y: 200, width: 936, height: 240, color: "#e8a838",
    design: { badgeBorderWidth: 4, badgeBorderColor: "#1d1b18" },
  });
  const label = layer("text", "Etiqueta", { x: 108, y: 228, width: 864, height: 34, text: "RESUMEN" });
  const body = layer("text", "Cuerpo", { x: 108, y: 270, width: 864, height: 140, text: "Solo dos renglones." });
  doc.layers.push(card, label, body);

  // Simula los renglones reales dibujados (el cuerpo ocupa 66 px aunque su caja mida 140 px).
  const realBoxes = new Map([
    [label.id, { x: 108, y: 228, width: 160, height: 26 }],
    [body.id, { x: 108, y: 270, width: 720, height: 66 }],
  ]);
  const measureChild = (entry: LayerData) => realBoxes.get(entry.id) ?? null;

  // 1. analyzeCardContainer mide márgenes respecto al interior del borde (strokeWidth = 4 -> innerY = 204..436).
  // Contenido va de y=228 a y=336 (alto 108 px) -> top = 24, bottom = 100.
  const analysis = analyzeCardContainer(card, doc.layers, { canvasWidth: 1080, canvasHeight: 1350, measureChild });
  assert.ok(analysis);
  assert.equal(analysis.margins.top, 24);
  assert.equal(analysis.margins.bottom, 100);
  // Altura recomendada = 108 + 24*2 + 4*2 = 164 px.
  assert.equal(analysis.margins.recommendedHeight, 164);

  // 2. fitContainerPatch (axis: height) conserva ancho y deja margen superior = inferior = 24 px.
  const heightPatch = fitContainerPatch(card, doc.layers, { axis: "height", measureChild });
  assert.equal(heightPatch.x, undefined);
  assert.equal(heightPatch.width, undefined);
  assert.equal(heightPatch.y, 200);
  assert.equal(heightPatch.height, 164);

  // 3. Cuando la tarjeta tiene design.padding, fitContainerPatch respeta ese relleno arriba y abajo.
  const paddedCard = { ...card, design: { ...card.design, padding: 32 } };
  const paddedPatch = fitContainerPatch(paddedCard, [doc.layers[0], paddedCard, label, body], { measureChild });
  // y = 228 - 32 - 4 = 192; height = 108 + 32*2 + 4*2 = 180.
  assert.equal(paddedPatch.y, 192);
  assert.equal(paddedPatch.height, 180);

  // 4. Con axis: "both", padding explícito y explicitLayers envuelve exactamente X, Y, ancho y alto.
  const bothPatch = fitContainerPatch(card, doc.layers, {
    axis: "both", padding: 20, explicitLayers: [label, body], measureChild,
  });
  // Contenido: x=108..828 (w=720), y=228..336 (h=108); strokeWidth=4 -> x=84, y=204, w=768, h=156.
  assert.equal(bothPatch.x, 84);
  assert.equal(bothPatch.y, 204);
  assert.equal(bothPatch.width, 768);
  assert.equal(bothPatch.height, 156);

  // 5. También ajusta globos (speechBubble) manteniendo su cuerpo útil centrado sobre el texto interior.
  const bubble = layer("graphic", "Globo", {
    style: "speechBubble", x: 100, y: 100, width: 320, height: 220, color: "#ffffff",
    design: { bubbleTailSide: "bottom", badgeBorderWidth: 3 },
  });
  const bubbleText = layer("text", "Texto globo", { x: 140, y: 140, width: 200, height: 48, text: "Hola mundo" });
  const bubblePatch = fitContainerPatch(bubble, [bubble, bubbleText], {
    padding: 12, axis: "both",
    measureChild: (entry) => entry.id === bubbleText.id ? { x: 140, y: 140, width: 200, height: 48 } : null,
  });
  assert.ok(bubblePatch.height < bubble.height);
  assert.ok(typeof bubblePatch.x === "number" && typeof bubblePatch.width === "number");

  // 6. Validaciones de seguridad: bloqueado, girado, estilo no contenedor o vacío.
  assert.throws(() => fitContainerPatch({ ...card, locked: true }, doc.layers, { measureChild }), /Desbloquea/);
  assert.throws(() => fitContainerPatch({ ...card, rotation: 15 }, doc.layers, { measureChild }), /girado/);
  assert.throws(() => fitContainerPatch(layer("graphic", "Flecha", { style: "arrow" }), doc.layers), /rectángulo gráfico plain o un globo/);
  const emptyCard = layer("graphic", "Vacía", { style: "plain", x: 50, y: 900, width: 200, height: 120 });
  assert.throws(() => fitContainerPatch(emptyCard, [emptyCard]), /No hay capas visibles/);

  // 7. measuredCardInnerMargins usa text.bounds y opaqueBounds de la medición real; emptySpaceWarning expone top/bottom.
  const snapshots = [
    { index: 0, name: doc.layers[0].name, kind: "background" as const, bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    { index: 1, name: card.name, kind: "graphic" as const, bounds: { x: 72, y: 200, width: 936, height: 240 } },
    { index: 2, name: label.name, kind: "text" as const, bounds: { x: 108, y: 228, width: 864, height: 34 }, text: { bounds: realBoxes.get(label.id)! } },
    { index: 3, name: body.name, kind: "text" as const, bounds: { x: 108, y: 270, width: 864, height: 140 }, text: { bounds: realBoxes.get(body.id)! } },
  ];
  const marginsMap = measuredCardInnerMargins(doc, snapshots);
  assert.deepEqual(marginsMap.get(1), { top: 24, bottom: 100, left: 32, right: 176, recommendedHeight: 164 });

  const tallCardDoc = { ...doc, layers: [doc.layers[0], { ...card, height: 340 }, label, body] };
  const emptyList = containerEmptySpaceWarnings(tallCardDoc, [
    snapshots[0],
    { ...snapshots[1], bounds: { x: 72, y: 200, width: 936, height: 340 } },
    snapshots[2],
    snapshots[3],
  ]);
  assert.equal(emptyList.length, 1);
  assert.equal(emptyList[0].topMarginPx, 28);
  assert.equal(emptyList[0].bottomMarginPx, 204);

  // 8. normalizeRecipe traduce alias en español para fit-container y sube padding/axis/layers desde set.
  const normalized = normalizeRecipe({
    name: "Ajuste tarjeta",
    base: { type: "blank", width: 800, height: 600 },
    changes: [
      { op: "ajustar-contenedor", name: "Tarjeta", set: { padding: 20, axis: "ambos", layers: ["Etiqueta", "Cuerpo"] } },
      { op: "fit-container", layer: "Tarjeta", axis: "altura" },
    ],
  }) as { changes: Array<{ op?: string; layer?: string; padding?: number; axis?: string; layers?: string[] }> };
  assert.equal(normalized.changes[0].op, "fit-container");
  assert.equal(normalized.changes[0].layer, "Tarjeta");
  assert.equal(normalized.changes[0].padding, 20);
  assert.equal(normalized.changes[0].axis, "both");
  assert.deepEqual(normalized.changes[0].layers, ["Etiqueta", "Cuerpo"]);
  assert.equal(normalized.changes[1].axis, "height");
});

test("layerRotation gira capas alrededor de cualquier pivote sin desplazar ese punto y normaliza rotate", () => {
  const base = { x: 200, y: 100, width: 120, height: 60, rotation: 0 };

  // 1. Los 9 pivotes permanecen exactamente en el mismo punto tras girar a ángulos arbitrarios y encadenados.
  for (const pivot of rotationPivots) {
    const before = rotationPivotPoint(base, pivot);
    const first = { ...base, ...rotateLayerPatch(base, -27, pivot) };
    const afterFirst = rotationPivotPoint(first, pivot);
    assert.ok(Math.abs(afterFirst.x - before.x) <= 0.02, `pivot ${pivot} x movió tras primer giro`);
    assert.ok(Math.abs(afterFirst.y - before.y) <= 0.02, `pivot ${pivot} y movió tras primer giro`);

    const second = { ...first, ...rotateLayerPatch(first, 63, pivot) };
    const afterSecond = rotationPivotPoint(second, pivot);
    assert.ok(Math.abs(afterSecond.x - before.x) <= 0.02, `pivot ${pivot} x movió tras segundo giro`);
    assert.ok(Math.abs(afterSecond.y - before.y) <= 0.02, `pivot ${pivot} y movió tras segundo giro`);
  }

  // 2. Giro de 90° sobre el centro de (200, 100, 120×60) deja enteros exactos (290, 70) con centro inmóvil en (260, 130).
  const centered90 = rotateLayerPatch(base, 90, "center");
  assert.deepEqual(centered90, { x: 290, y: 70, rotation: 90 });
  assert.deepEqual(rotationPivotPoint({ ...base, ...centered90 }, "center"), { x: 260, y: 130 });

  // 3. top-left conserva el origen exacto (x, y) sin desplazarlo.
  assert.deepEqual(rotateLayerPatch(base, 45, "top-left"), { x: 200, y: 100, rotation: 45 });

  // 4. applyAddRotationPivot, applyEditRotationPivot y resolveRotateChange (absoluto y relative) usan el mismo cálculo.
  const rect = layer("graphic", "Nota", { style: "musicNote", x: 200, y: 100, width: 120, height: 60, rotation: 90 });
  const added = applyAddRotationPivot(rect, "center");
  assert.equal(added.x, 290);
  assert.equal(added.y, 70);
  assert.equal(added.rotation, 90);

  const editedBack = applyEditRotationPivot(added, { rotation: 0 }, "center");
  assert.deepEqual(editedBack, { x: 200, y: 100, rotation: 0 });

  const relativeTurn = resolveRotateChange(added, { angle: -90, relative: true });
  assert.deepEqual(relativeTurn, { x: 200, y: 100, rotation: 0 });

  const connectorLayer = layer("graphic", "Flecha", { style: "connector", x: 0, y: 0, width: 100, height: 100 });
  assert.throws(() => resolveRotateChange(connectorLayer, { angle: 30 }), /connect/);

  // 5. Normalización de alias en español/inglés para pivotes y operación rotate en normalizeRecipe.
  assert.equal(normalizeRotationPivot("centro"), "center");
  assert.equal(normalizeRotationPivot("topLeft"), "top-left");
  assert.equal(normalizeRotationPivot("base"), "bottom");

  const normalized = normalizeRecipe({
    name: "Giros",
    base: { type: "blank", width: 800, height: 600 },
    changes: [
      { op: "add", kind: "graphic", name: "Llave", set: { style: "keyIcon", x: 100, y: 100, width: 80, height: 80, rotation: -18, pivot: "centro" } },
      { op: "girar", name: "Llave", grados: "45°", pivot: "base" },
    ],
  }) as { changes: Array<{ op?: string; layer?: string; angle?: number; pivot?: string; set?: Record<string, unknown> }> };
  assert.equal(normalized.changes[0].pivot, "center");
  assert.equal(normalized.changes[0].set?.pivot, undefined);
  assert.equal(normalized.changes[1].op, "rotate");
  assert.equal(normalized.changes[1].layer, "Llave");
  assert.equal(normalized.changes[1].angle, 45);
  assert.equal(normalized.changes[1].pivot, "bottom");
});

test("style-word por renglón (line), DETACHED_UNIT y proporciones reales de área útil en globos", () => {
  // 1. textLineWordRanges y style-word con line estilizan todo un renglón escrito y validan bordes.
  const multi = "2 · El oxígeno casi borra todo\n\nMicrobios llenaron el aire.";
  const lineRanges = textLineWordRanges(multi);
  assert.equal(lineRanges.length, 3);
  assert.deepEqual(lineRanges[0].indices, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(lineRanges[1].indices, []);
  assert.deepEqual(lineRanges[2].indices, [7, 8, 9, 10]);

  assert.deepEqual(resolveStyleWordIndices(multi, { line: 0 }), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(resolveStyleWordIndices(multi, { line: 2 }), [7, 8, 9, 10]);
  assert.throws(() => resolveStyleWordIndices(multi, { line: 1 }), /vacío/);
  assert.throws(() => resolveStyleWordIndices(multi, { line: 5 }), /solo tiene 3 renglones/);

  const cardText = layer("text", "Ficha", { text: multi });
  const styledLine = styleWord(cardText, { line: 0 }, { bold: true, highlight: "#e7b944" });
  assert.deepEqual(styledLine?.words.map((entry) => entry.index), [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(styledLine?.words.every((entry) => entry.bold === true && entry.highlight === "#e7b944"));

  // styleWord también acepta un arreglo directo de índices (rango del Inspector).
  const styledRange = styleWord(cardText, [7, 8], { ink: "#2c8c8e" });
  assert.deepEqual(styledRange?.words.map((entry) => entry.index), [7, 8]);

  // El esquema Zod de style-word exige exactamente uno de index, match o line, y occurrence solo con match.
  const changeSchema = styleWordChangeSchema(layerSchema.shape.name);
  assert.equal(changeSchema.safeParse({ op: "style-word", layer: "Ficha", line: 0, set: { bold: true } }).success, true);
  assert.equal(changeSchema.safeParse({ op: "style-word", layer: "Ficha", line: 0, index: 0, set: { bold: true } }).success, false);
  assert.equal(changeSchema.safeParse({ op: "style-word", layer: "Ficha", line: 0, match: "aire", set: { bold: true } }).success, false);
  assert.equal(changeSchema.safeParse({ op: "style-word", layer: "Ficha", line: 0, occurrence: 2, set: { bold: true } }).success, false);
  assert.equal(changeSchema.safeParse({ op: "style-word", layer: "Ficha", set: { bold: true } }).success, false);

  // 2. detachedUnitWarnings detecta unidades, monedas y signos separados entre renglones envueltos.
  const percentText = "Esto consumió más del 80 % de la historia y costó $ 199 hace 3,800 Ma.";
  const percentWarnings = detachedUnitWarnings("Cuerpo", 2, percentText, [
    { text: "Esto consumió más del 80" },
    { text: "% de la historia y costó $" },
    { text: "199 hace 3,800" },
    { text: "Ma." },
  ]);
  assert.deepEqual(percentWarnings, [
    { layer: "Cuerpo", index: 2, code: "DETACHED_UNIT", severity: "info", word: 5, pair: "80 %", line: 2, suggestion: "80\u00a0%" },
    { layer: "Cuerpo", index: 2, code: "DETACHED_UNIT", severity: "info", word: 12, pair: "$ 199", line: 3, suggestion: "$\u00a0199" },
    { layer: "Cuerpo", index: 2, code: "DETACHED_UNIT", severity: "info", word: 15, pair: "3,800 Ma.", line: 4, suggestion: "3,800\u00a0Ma." },
  ]);
  assert.equal(isInfoWarning(percentWarnings[0]), true);

  // Respeta saltos de línea escritos a mano y no dispara falsos positivos con preposiciones ("a", "o", "y").
  assert.deepEqual(
    detachedUnitWarnings("Poema", 0, "80\n%", [{ text: "80" }, { text: "%" }]),
    [],
  );
  assert.deepEqual(
    detachedUnitWarnings("Rango", 0, "Tarda de 5 a 10 minutos o 2 o 3 días", [
      { text: "Tarda de 5" },
      { text: "a 10 minutos o 2" },
      { text: "o 3 días" },
    ]),
    [],
  );

  // joinDetachedUnitInText une solo el par reportado con espacio inseparable y nunca borra saltos explícitos.
  assert.equal(
    joinDetachedUnitInText("Más del 80 % de historia", 3),
    "Más del 80\u00a0% de historia",
  );
  assert.equal(joinDetachedUnitInText("80\n%", 1), "80\n%");

  // 3. bubbleContentRatios deriva de la geometría real y shapeNotes conserva la pista en modo compacto.
  const shoutRatios = bubbleContentRatios("shoutBubble");
  assert.equal(shoutRatios.widthPercent, 57);
  assert.equal(shoutRatios.heightWithTailPercent, 41);
  assert.equal(shoutRatios.heightWithoutTailPercent, 52);

  const thoughtRatios = bubbleContentRatios("thoughtBubble");
  assert.ok(thoughtRatios.widthPercent > shoutRatios.widthPercent);
  assert.ok(thoughtRatios.heightWithoutTailPercent > thoughtRatios.heightWithTailPercent);

  const compactShoutNote = compactStyleNote(shapeNotes.shoutBubble);
  assert.match(compactShoutNote, /57 %/);
  assert.match(compactShoutNote, /41–52 %/);
  assert.match(compactStyleNote(shapeNotes.thoughtBubble), /área interior útil/);
});

test("anchor con offsetX/offsetY, íconos astronómicos (planetIcon, cometIcon) y aviso accionable WRONG_PAINT_FIELD", () => {
  // 1. anchorChangeSchema acepta offsetX y offsetY positivos/negativos y valida límites.
  const anchorSchema = anchorChangeSchema(layerSchema.shape.name);
  assert.equal(
    anchorSchema.safeParse({ op: "anchor", layer: "A", to: "B", side: "center", place: "inside", gap: 0, offsetX: -24, offsetY: 16 }).success,
    true,
  );
  assert.equal(
    anchorSchema.safeParse({ op: "anchor", layer: "A", to: "B", side: "right", gap: 8, offsetX: 9000 }).success,
    false,
  );

  // 2. planetIcon y cometIcon están registrados con geometría válida, borde, degradado y nota de orientación.
  assert.ok(graphics.planetIcon.width > 0 && graphics.planetIcon.path.includes("A"));
  assert.ok(graphics.cometIcon.width > 0 && graphics.cometIcon.path.includes("Q"));
  assert.match(shapeNotes.cometIcon, /abajo a la izquierda/i);

  // 3. wrongPaintFieldWarnings detecta color en tramas (ink) e ink en formas rellenas (color), con casos borde reales.
  const doc = blank("Prueba pintura", 900, 700, "#f7f2e8");
  const grain = layer("graphic", "Grano renombrado", { style: "patGrain", x: 0, y: 0, width: 900, height: 700, ink: "#14192b" });
  const rule = layer("graphic", "Regla", { style: "ruleLine", x: 80, y: 120, width: 400, height: 8, color: "#14192b" });
  const corrected = layer("graphic", "Puntos corregidos", { style: "patPolka", x: 0, y: 0, width: 900, height: 700, ink: "#2c8c8e" });
  const comicComet = layer("graphic", "Cometa con borde", {
    style: "cometIcon", x: 100, y: 200, width: 140, height: 114, color: "#e7b944", ink: "#14192b",
    design: { badgeBorderWidth: 4 },
  });
  doc.layers.push(grain, rule, corrected, comicComet);

  const recipe = {
    name: "Prueba pintura",
    base: { type: "blank", width: 900, height: 700 },
    changes: [
      { op: "add", kind: "graphic", name: "Grano", set: { style: "patGrain", color: "#2c8c8e" } },
      { op: "edit", layer: "Grano", set: { name: "Grano renombrado" } },
      { op: "add", kind: "graphic", name: "Regla", set: { style: "ruleLine", ink: "#d9584f" } },
      // Primero manda color por error en patPolka, pero luego otro paso corrige con ink -> no debe avisar.
      { op: "add", kind: "graphic", name: "Puntos corregidos", set: { style: "patPolka", color: "#ff0000" } },
      { op: "edit", layer: "Puntos corregidos", set: { ink: "#2c8c8e" } },
      // En un gráfico con borde cómic sin badgeBorderColor, ink pinta el borde -> no es falso positivo.
      { op: "add", kind: "graphic", name: "Cometa con borde", set: { style: "cometIcon", ink: "#14192b", design: { badgeBorderWidth: 4 } } },
    ],
  };

  const warnings = wrongPaintFieldWarnings(recipe, doc);
  assert.equal(warnings.length, 2);
  assert.deepEqual(
    warnings.map(({ layer: name, code, style, sentField, expectedField, ignoredValue }) => ({
      layer: name, code, style, sentField, expectedField, ignoredValue,
    })),
    [
      { layer: "Grano renombrado", code: "WRONG_PAINT_FIELD", style: "patGrain", sentField: "color", expectedField: "ink", ignoredValue: "#2c8c8e" },
      { layer: "Regla", code: "WRONG_PAINT_FIELD", style: "ruleLine", sentField: "ink", expectedField: "color", ignoredValue: "#d9584f" },
    ],
  );
  // Es un aviso accionable (no info), porque el color solicitado se perdió silenciosamente.
  assert.equal(isInfoWarning(warnings[0]), false);
  assert.match(warnings[0].hint, /ink: "#2c8c8e"/);
});

test("bubblePartBounds y bubbleOverlapWarnings detectan roces de cola y cuerpo contra opaqueBounds sin falsos positivos", () => {
  const doc = blank("Prueba colisión globo", 1080, 1350, "#f4ede0");
  // Globo con cola inferior al 50 % cuya punta llega a y = 482.
  const bubble = layer("graphic", "Globo Creencia", {
    style: "speechBubble", x: 700, y: 398, width: 256, height: 84, color: "#1f5c63",
    design: { bubbleTailSide: "bottom", bubbleTailOffset: 50, badgeBorderWidth: 3, badgeBorderColor: "#1c1b18" },
  });
  // Garabato cuya silueta visible empieza en y = 474 (la cola invade 8 px en vertical).
  const garabato = layer("photo", "Garabato Meditando", {
    x: 690, y: 458, width: 256, height: 220, assetId: "studio-garabato-monito-meditando", fit: "contain",
  });
  // Recorte colocado en el aire vacío a la izquierda de la cola (dentro de bounds externos del globo pero fuera de body y tail).
  const sideCutout = layer("photo", "Recorte lateral", {
    x: 702, y: 468, width: 44, height: 40, assetId: "studio-garabato-idea", fit: "contain",
  });
  // Sticker pequeño colocado intencionalmente dentro del contentBox del globo: no debe disparar aviso.
  const innerSticker = layer("photo", "Sticker interno", {
    x: 780, y: 416, width: 32, height: 32, assetId: "studio-garabato-ok", fit: "contain",
  });
  doc.layers.push(bubble, garabato, sideCutout, innerSticker);

  const parts = bubblePartBounds(bubble);
  assert.ok(parts.tail !== null);
  assert.ok(parts.body.y + parts.body.height < bubble.y + bubble.height);
  assert.ok(parts.tail!.y + parts.tail!.height >= bubble.y + bubble.height - 1);

  const buildMeasured = (currentBubble: LayerData) => [
    { index: 0, name: doc.layers[0].name, kind: doc.layers[0].kind, bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    {
      index: 1, name: currentBubble.name, kind: currentBubble.kind,
      bounds: { x: currentBubble.x, y: currentBubble.y, width: currentBubble.width, height: currentBubble.height },
      contentBox: { x: currentBubble.x + 18, y: currentBubble.y + 12, width: currentBubble.width - 36, height: 44 },
    },
    {
      index: 2, name: garabato.name, kind: garabato.kind,
      bounds: { x: garabato.x, y: garabato.y, width: garabato.width, height: garabato.height },
      opaqueBounds: { x: 730, y: 474, width: 180, height: 180 },
    },
    {
      index: 3, name: sideCutout.name, kind: sideCutout.kind,
      bounds: { x: sideCutout.x, y: sideCutout.y, width: sideCutout.width, height: sideCutout.height },
      opaqueBounds: { x: 704, y: 470, width: 36, height: 36 },
    },
    {
      index: 4, name: innerSticker.name, kind: innerSticker.kind,
      bounds: { x: innerSticker.x, y: innerSticker.y, width: innerSticker.width, height: innerSticker.height },
      opaqueBounds: { x: 782, y: 418, width: 28, height: 28 },
    },
  ];

  const warnings = bubbleOverlapWarnings(doc, buildMeasured(bubble));
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "BUBBLE_OVERLAP");
  assert.equal(warnings[0].severity, "info");
  assert.equal(isInfoWarning(warnings[0]), true);
  assert.equal(warnings[0].part, "tail");
  assert.equal(warnings[0].target, "Garabato Meditando");
  assert.ok(warnings[0].suggestedShift.dy < 0);

  // Aplicar suggestedShift despeja el globo por completo y deja cero avisos BUBBLE_OVERLAP.
  const shiftedBubble = {
    ...bubble,
    x: bubble.x + warnings[0].suggestedShift.dx,
    y: bubble.y + warnings[0].suggestedShift.dy,
  };
  doc.layers[1] = shiftedBubble;
  assert.deepEqual(bubbleOverlapWarnings(doc, buildMeasured(shiftedBubble)), []);
});

test("fitContainerGroupPatches iguala tarjetas gemelas y containerEmptySpaceWarnings evita falsos positivos en fila igualada", () => {
  const doc = blank("Columnas gemelas", 1080, 1350, "#f4ede0");
  const cardA = layer("graphic", "Columna Ciencia", {
    style: "plain", x: 86, y: 380, width: 438, height: 500, color: "#ffffff",
    design: { frameCut: 14, badgeBorderWidth: 3, badgeBorderColor: "#1f5c63" },
  });
  const textA = layer("text", "Texto Ciencia", {
    x: 116, y: 410, width: 378, height: 300, text: "Seis renglones largos de evidencia verificable.",
  });
  const cardB = layer("graphic", "Columna Cultura", {
    style: "plain", x: 556, y: 380, width: 438, height: 500, color: "#ffffff",
    design: { frameCut: 14, badgeBorderWidth: 3, badgeBorderColor: "#c44536" },
  });
  const textB = layer("text", "Texto Cultura", {
    x: 586, y: 410, width: 378, height: 90, text: "Texto breve.",
  });
  doc.layers.push(cardA, textA, cardB, textB);

  const updates = fitContainerGroupPatches([cardA, cardB], doc.layers, {
    padding: 24,
    axis: "height",
    match: "height",
    align: "top",
  });
  assert.equal(updates.length, 2);
  // Ambas tarjetas deben terminar con la misma altura (la que necesita Columna Ciencia: 300 + 24*2 + 3*2 = 354 px).
  assert.equal(updates[0].patch.height, 354);
  assert.equal(updates[1].patch.height, 354);
  assert.equal(updates[0].patch.y, updates[1].patch.y);

  // Con align: "center", la tarjeta más corta reparte el aire extra mitad arriba y mitad abajo.
  const centered = fitContainerGroupPatches([cardA, cardB], doc.layers, {
    padding: 24,
    axis: "height",
    match: "height",
    align: "center",
  });
  assert.equal(centered[1].patch.height, 354);
  assert.ok(centered[1].patch.y < updates[1].patch.y);

  // Valida errores semánticos en resolveFitContainerOperation (ambos layer y containers, o layers en modo grupal).
  const byName = (name: string) => {
    const found = doc.layers.find((entry) => entry.name === name);
    if (!found) throw Error(`No existe ${name}`);
    return found;
  };
  assert.throws(
    () => resolveFitContainerOperation(doc.layers, { layer: "Columna Ciencia", containers: ["Columna Ciencia", "Columna Cultura"] }, byName, () => null),
    /no ambos/i,
  );
  assert.throws(
    () => resolveFitContainerOperation(doc.layers, { containers: ["Columna Ciencia", "Columna Cultura"], layers: ["Texto Ciencia"] }, byName, () => null),
    /omite layers/i,
  );

  // Al aplicar los parches igualados, Columna Cultura (poco texto) NO debe disparar CONTAINER_EMPTY_SPACE
  // porque comparte fila, altura y estilo de marco con Columna Ciencia, que sí necesita esa altura.
  Object.assign(cardA, updates[0].patch);
  Object.assign(cardB, updates[1].patch);
  const measured = [
    { index: 0, name: doc.layers[0].name, kind: doc.layers[0].kind, bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    {
      index: 1, name: cardA.name, kind: cardA.kind,
      bounds: { x: cardA.x, y: cardA.y, width: cardA.width, height: cardA.height },
      contentBox: { x: cardA.x + 3, y: cardA.y + 3, width: cardA.width - 6, height: cardA.height - 6 },
    },
    {
      index: 2, name: textA.name, kind: textA.kind,
      bounds: { x: textA.x, y: textA.y, width: textA.width, height: textA.height },
      text: { bounds: { x: textA.x, y: textA.y, width: 340, height: 300 } },
    },
    {
      index: 3, name: cardB.name, kind: cardB.kind,
      bounds: { x: cardB.x, y: cardB.y, width: cardB.width, height: cardB.height },
      contentBox: { x: cardB.x + 3, y: cardB.y + 3, width: cardB.width - 6, height: cardB.height - 6 },
    },
    {
      index: 4, name: textB.name, kind: textB.kind,
      bounds: { x: textB.x, y: textB.y, width: textB.width, height: textB.height },
      text: { bounds: { x: textB.x, y: textB.y, width: 140, height: 90 } },
    },
  ];
  assert.deepEqual(containerEmptySpaceWarnings(doc, measured), []);
});

test("connectorCrossingWarnings y optimizeConnectorPorts detectan cruces y eligen puertos limpios", () => {
  const doc = blank("Conectores con obstáculo", 1080, 900, "#f4ede0");
  const cardStart = layer("graphic", "Origen", { style: "plain", x: 80, y: 120, width: 240, height: 140, color: "#ffffff" });
  const obstacle = layer("graphic", "Obstáculo", { style: "plain", x: 420, y: 140, width: 220, height: 120, color: "#e8b439" });
  const cardEnd = layer("graphic", "Destino", { style: "plain", x: 760, y: 120, width: 240, height: 140, color: "#ffffff" });
  // Conector recto de derecha de Origen a izquierda de Destino: atraviesa de lleno a Obstáculo.
  const conn = layer("graphic", "Flecha flujo", {
    style: "connector", x: 320, y: 180, width: 440, height: 20, color: "#c44536",
    connector: {
      start: { x: 1, y: 0.5, layerId: cardStart.id },
      end: { x: 0, y: 0.5, layerId: cardEnd.id },
      thickness: 6, startCap: "dot", endCap: "arrow", route: "curve", bend: 0.5, curve: 0.45,
    },
  });
  doc.layers.push(cardStart, obstacle, cardEnd, conn);

  const buildMeasured = () => doc.layers.map((entry, index) => ({
    index, name: entry.name, kind: entry.kind,
    bounds: { x: entry.x, y: entry.y, width: entry.width, height: entry.height },
  }));

  // Con arco hacia abajo o recto cruza el obstáculo; primero probamos ruta recta directa.
  conn.connector!.route = "straight";
  const warnings = connectorCrossingWarnings(doc, buildMeasured());
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, "CONNECTOR_CROSSING");
  assert.equal(warnings[0].severity, "info");
  assert.equal(isInfoWarning(warnings[0]), true);
  assert.equal(warnings[0].crossed, "Obstáculo");
  assert.equal(warnings[0].relation, "obstacle");
  assert.ok(warnings[0].penetrationPx >= 20);

  // Con route: "curve" (arco positivo arquea hacia arriba), optimizeConnectorPorts encuentra puertos con 0 cruces.
  conn.connector!.route = "curve";
  conn.connector!.curve = 0.7;
  // Fuerza primero un anclaje inferior que cruza el obstáculo y luego optimiza con resolveConnectChange(avoidObstacles).
  conn.connector!.start = { x: 0.5, y: 1, layerId: cardStart.id };
  conn.connector!.end = { x: 0.5, y: 1, layerId: cardEnd.id };
  const optimized = optimizeConnectorPorts(conn, doc.layers);
  assert.ok(optimized !== null);
  assert.equal(optimized!.crossings, 0);

  const resolvedPatch = resolveConnectChange(
    conn,
    cardEnd,
    { end: "end", side: "bottom", avoidObstacles: true },
    doc.layers,
  );
  Object.assign(conn, resolvedPatch);
  assert.deepEqual(connectorCrossingWarnings(doc, buildMeasured()), []);

  // Un conector tipo llamada anclado a un punto interior (0.25, 0.4) atraviesa su propia placa al salir: no es falso positivo.
  const calloutDoc = blank("Llamada interior", 680, 330);
  const plate = layer("graphic", "Placa", { style: "plain", x: 110, y: 80, width: 100, height: 80, color: "#1f5c63" });
  const callout = layer("graphic", "Llamada", {
    style: "connector", x: 135, y: 112, width: 175, height: 148, color: "#c44536",
    connector: { start: { x: 0.25, y: 0.4, layerId: plate.id }, end: { x: 1, y: 1 }, thickness: 8, startCap: "dot" },
  });
  calloutDoc.layers.push(plate, callout);
  const calloutMeasured = calloutDoc.layers.map((entry, index) => ({
    index, name: entry.name, kind: entry.kind,
    bounds: { x: entry.x, y: entry.y, width: entry.width, height: entry.height },
  }));
  assert.deepEqual(connectorCrossingWarnings(calloutDoc, calloutMeasured), []);
});

test("catalogFilters y compactCatalog optimizan fotos (facing/tags/limite), notas de formas y operaciones de esquema", () => {
  // 1. compactCatalogImages omite facing="front" (valor por defecto), conserva left/right y respeta omitTags.
  const sample = [
    { id: "studio-garabato-ok", label: "Garabato de acuerdo", kind: "photo", facing: "front", tags: ["acuerdo", "alegria"] },
    { id: "studio-garabato-lluvia", label: "Garabato bajo la lluvia", kind: "photo", facing: "left", tags: ["decepcion", "realidad"] },
  ];
  assert.deepEqual(compactCatalogImages(sample), [
    { id: "studio-garabato-ok", label: "Garabato de acuerdo", tags: ["acuerdo", "alegria"] },
    { id: "studio-garabato-lluvia", label: "Garabato bajo la lluvia", facing: "left", tags: ["decepcion", "realidad"] },
  ]);
  assert.deepEqual(compactCatalogImages(sample, { omitTags: true }), [
    { id: "studio-garabato-ok", label: "Garabato de acuerdo" },
    { id: "studio-garabato-lluvia", label: "Garabato bajo la lluvia", facing: "left" },
  ]);

  // 2. applyCatalogPhotoLimit recorta e informa total/truncated únicamente cuando hay excedente.
  const limited = applyCatalogPhotoLimit([1, 2, 3, 4, 5], 2);
  assert.deepEqual(limited, { images: [1, 2], total: 5, truncated: true });
  assert.deepEqual(applyCatalogPhotoLimit([1, 2], 5), { images: [1, 2], total: 2, truncated: false });

  // 3. filterCompactSchemaOperations filtra operaciones y omite layerSet si no pide add ni edit.
  const compactSchema = {
    note: "Esquema compacto",
    operations: {
      add: { required: ["kind", "name"], optional: ["set"] },
      edit: { required: ["layer", "set"], optional: [] },
      connect: { required: ["layer", "end"], optional: ["to", "avoidObstacles"] },
      "fit-container": { required: [], optional: ["layer", "containers"] },
    },
    layerSet: { fields: ["x", "y"] },
  };
  const withoutLayerSet = filterCompactSchemaOperations(compactSchema, ["connect", "fit-container"]);
  assert.deepEqual(Object.keys(withoutLayerSet.operations), ["connect", "fit-container"]);
  assert.equal("layerSet" in withoutLayerSet, false);

  const withLayerSet = filterCompactSchemaOperations(compactSchema, ["edit"]);
  assert.deepEqual(Object.keys(withLayerSet.operations), ["edit"]);
  assert.deepEqual(withLayerSet.layerSet, { fields: ["x", "y"] });

  assert.throws(
    () => filterCompactSchemaOperations(compactSchema, ["inexistente"]),
    /Operación desconocida en esquema/,
  );

  // 4. validateCatalogQueryFilters rechaza limite/operaciones fuera de su sección o fuera de rango.
  assert.throws(() => validateCatalogQueryFilters({ part: "formas", limit: 10 }), /sección fotos/);
  assert.throws(() => validateCatalogQueryFilters({ part: "fotos", limit: 0 }), /entre 1 y 100/);
  assert.throws(() => validateCatalogQueryFilters({ part: "fotos", operations: ["connect"] }), /sección esquema/);
  assert.throws(() => validateCatalogQueryFilters({ resource: "arrow", operations: ["connect"] }), /sección esquema/);

  // 5. Todas las notas de shapeNotes compactadas caben bajo 2200 bytes (1978 B previos + 4 formas de collage); el catálogo compacto real sigue < 2000 B gracias a selfExplanatoryCompactNotes.
  const compactNotes: Record<string, { note: string }> = {};
  for (const [key, note] of Object.entries(shapeNotes)) {
    compactNotes[key] = { note: compactStyleNote(note) };
  }
  const notesBytes = Buffer.byteLength(JSON.stringify(compactNotes), "utf8");
  assert.ok(notesBytes < 2200, `shapeNotes compacto pesó ${notesBytes} B (límite 2200 B)`);

  // 6. filterFullSchemaOperations resuelve $defs/$ref de Zod 4, poda definiciones huérfanas y valida operaciones desconocidas.
  const fullZodSchema = {
    type: "object",
    properties: {
      changes: { type: "array", items: { $ref: "#/$defs/__changes" } },
    },
    $defs: {
      __changes: {
        oneOf: [
          { type: "object", properties: { op: { $ref: "#/$defs/__opConnect" }, extra: { $ref: "#/$defs/__used" } } },
          { type: "object", properties: { op: { const: "remove" }, extra: { $ref: "#/$defs/__unused" } } },
        ],
      },
      __opConnect: { const: "connect" },
      __used: { type: "string" },
      __unused: { type: "number" },
    },
  };
  const filteredFull = filterFullSchemaOperations(fullZodSchema, ["connect"]) as {
    $defs: Record<string, { oneOf?: unknown[] }>;
  };
  assert.equal(filteredFull.$defs.__changes.oneOf?.length, 1);
  assert.deepEqual(Object.keys(filteredFull.$defs).sort(), ["__changes", "__opConnect", "__used"]);
  assert.throws(
    () => filterFullSchemaOperations(fullZodSchema, ["desconocida"]),
    /Operación desconocida en esquema/,
  );
});

test("zonas seguras en formas compuestas (ticket, polaroidFrame, blobs), anchor con zone y bandas de fondo", () => {
  // 1. ticket expone dos zonas seguras (main y stub) sin invadir muescas laterales ni perforaciones (~74 %).
  const ticket = layer("graphic", "Boleto", {
    style: "ticket", x: 100, y: 900, width: 900, height: 240,
    design: { badgeBorderWidth: 6, badgeBorderColor: "#111111" },
  });
  const ticketZones = layerContentZones(ticket);
  assert.ok(ticketZones?.main && ticketZones?.stub);
  assert.deepEqual(layerContentBounds(ticket, "main"), ticketZones!.main);
  assert.deepEqual(layerContentBounds(ticket, "stub"), ticketZones!.stub);
  // main queda a la izquierda de la línea perforada (x ≈ 100 + 6 + 0.733*888 ≈ 757) y stub a la derecha, antes de la muesca.
  assert.ok(ticketZones!.main.x >= 190);
  assert.ok(ticketZones!.main.x + ticketZones!.main.width < 755);
  assert.ok(ticketZones!.stub.x > 770);
  assert.ok(ticketZones!.stub.x + ticketZones!.stub.width < 915);

  // Con flip horizontal, stub y main intercambian sus posiciones horizontales.
  const flippedTicket = layerContentZones({ ...ticket, design: { ...ticket.design, flip: true } });
  assert.ok(flippedTicket?.main && flippedTicket?.stub);
  assert.ok(flippedTicket!.stub.x < flippedTicket!.main.x);

  // 2. polaroidFrame expone window (arriba) y caption (abajo); flipY las invierte verticalmente.
  const polaroid = layer("graphic", "Marco", { style: "polaroidFrame", x: 50, y: 100, width: 400, height: 464 });
  const polaroidZones = layerContentZones(polaroid);
  assert.ok(polaroidZones?.window && polaroidZones?.caption);
  assert.ok(polaroidZones!.window.y + polaroidZones!.window.height < polaroidZones!.caption.y);
  const flippedPolaroid = layerContentZones({ ...polaroid, design: { flipY: true } });
  assert.ok(flippedPolaroid!.caption!.y < flippedPolaroid!.window!.y);
  assert.deepEqual(contentZoneOptionsFor(polaroid).map((o) => o.id), ["window", "caption"]);

  // 3. Formas sin zonas nombradas rechazan zone con un mensaje claro; formas orgánicas exponen contentBox.
  assert.throws(() => layerContentBounds(layer("graphic", "Círculo", { style: "circle" }), "stub"), /no define zonas/);
  assert.throws(() => layerContentBounds(ticket, "caption"), /Zonas disponibles: main, stub/);
  for (const blobStyle of ["blobSoft", "blobPebble", "blobWave"] as const) {
    const blob = layer("graphic", blobStyle, { style: blobStyle, x: 0, y: 0, width: 400, height: 300 });
    const box = layerContentBounds(blob);
    assert.ok(box && box.x > 40 && box.width < 320 && box.height < 240);
  }

  // 4. anchorChangeSchema y normalizeRecipe aceptan zone (con alias en español) y rechazan combinaciones inválidas.
  const anchorSchema = anchorChangeSchema(layerSchema.shape.name.min(1));
  const normalized = normalizeRecipe({
    name: "Boleto",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      { op: "anchor", layer: "Folio", set: { to: "Boleto", place: "dentro", zone: "talon", side: "centro", gap: 6, fit: true } },
    ],
  }) as { changes: unknown[] };
  const parsed = anchorSchema.parse(normalized.changes[0]);
  assert.equal(parsed.zone, "stub");
  assert.equal(parsed.place, "inside");
  assert.throws(() => anchorSchema.parse({ op: "anchor", layer: "A", to: "B", place: "outside", side: "right", gap: 8, zone: "stub" }));
  assert.throws(() => anchorSchema.parse({ op: "anchor", layer: "A", to: "B", place: "inside", side: "center", gap: 8, word: 0, zone: "stub" }));

  // 5. containerEmptySpaceWarnings omite bandas de fondo de borde a borde sin borde ni frameCut.
  const bandDoc = blank("Cartel", 1080, 1350, "#faf1e2");
  const bottomBand = layer("graphic", "Base inferior", { style: "plain", x: 0, y: 1110, width: 1080, height: 240, color: "#1e4d3b" });
  const footer = layer("text", "Pie", { x: 80, y: 1230, width: 920, height: 34, text: "TEXTO PIE", fontSize: 18, ink: "#faf1e2" });
  bandDoc.layers.push(bottomBand, footer);
  const bandMeasured = [
    { index: 0, name: "Fondo", kind: "background" as const, bounds: { x: 0, y: 0, width: 1080, height: 1350 } },
    { index: 1, name: "Base inferior", kind: "graphic" as const, bounds: { x: 0, y: 1110, width: 1080, height: 240 } },
    { index: 2, name: "Pie", kind: "text" as const, bounds: { x: 80, y: 1230, width: 920, height: 34 }, text: { bounds: { x: 240, y: 1232, width: 600, height: 20 } } },
  ];
  assert.deepEqual(containerEmptySpaceWarnings(bandDoc, bandMeasured), []);
  // La misma banda de borde a borde tampoco reporta innerMargins de tarjeta flotante.
  assert.equal(analyzeCardContainer(bottomBand, bandDoc.layers, { canvasWidth: 1080, canvasHeight: 1350 }), null);
});

test("texto decorativo de fondo (design.decorative): helpers, contrato, normalización y cobertura", () => {
  const txt = layer("text", "Agua", { text: "AURA X", fontSize: 220, ink: "#1e3a8a", opacity: 0.45 });
  const badge = layer("badge", "Chip", { text: "NUEVO", fontSize: 20 });
  assert.equal(acceptsDecorativeText(txt), true);
  assert.equal(acceptsDecorativeText(badge), false);
  assert.equal(isDecorativeText(txt), false);

  const onPatch = decorativeTextPatch(txt, true);
  assert.deepEqual(onPatch, { design: { decorative: true } });
  const decorativeTxt = { ...txt, ...onPatch };
  assert.equal(isDecorativeText(decorativeTxt), true);
  assert.deepEqual(decorativeTextPatch(decorativeTxt, false), { design: undefined });

  // normalizeRecipe sube decorative desde set hacia set.design.decorative.
  const norm = normalizeRecipe({
    name: "Estudio",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [{ op: "add", kind: "text", name: "Fondo texto", set: { text: "AURA", decorative: true } }],
  }) as { changes: Array<{ set: { design?: { decorative?: boolean }; decorative?: boolean } }> };
  assert.equal(norm.changes[0].set.decorative, undefined);
  assert.equal(norm.changes[0].set.design?.decorative, true);

  // coveredTextWarnings ignora texto marcado como decorative: true pero sigue avisando en texto normal.
  const warnings = coveredTextWarnings([
    {
      index: 1, name: "Fondo texto", bounds: { x: 100, y: 200, width: 800, height: 260 }, decorative: true,
      text: { words: [{ index: 0, x: 200, y: 240, width: 400, height: 180 }] },
    },
    {
      index: 2, name: "Titular normal", bounds: { x: 100, y: 500, width: 400, height: 80 },
      text: { words: [{ index: 0, x: 200, y: 510, width: 200, height: 60 }] },
    },
    {
      index: 3, name: "Producto", bounds: { x: 180, y: 220, width: 320, height: 360 },
    },
  ], new Map());
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].layer, "Titular normal");
  assert.equal(warnings[0].code, "TEXT_COVERED");
});

test("callouts técnicos en conectores: pines interiores fijos al optimizar, llamadas libres y omisión de tramas", () => {
  const doc = blank("Blueprint", 1080, 1350, "#0b1628");
  const scope = layer("graphic", "Mira técnica", { style: "techScope", x: 240, y: 400, width: 600, height: 420, ink: "#38d9a9", opacity: 0.2 });
  const placa = layer("photo", "Placa base", { x: 220, y: 460, width: 640, height: 320, assetId: "studio-tarjeta-madre-laptop" });
  const nodo = layer("graphic", "Nodo CPU", { style: "plain", x: 590, y: 260, width: 360, height: 100, color: "#132440" });
  const bloqueo = layer("graphic", "Chip bloqueo", { style: "plain", x: 640, y: 390, width: 220, height: 55, color: "#132440" });
  // Conector fijado a un punto interior exacto de la placa (0.52, 0.44) y al borde inferior del nodo (cruzando bloqueo).
  const calloutPin = layer("graphic", "Callout CPU", {
    style: "connector", x: 500, y: 360, width: 250, height: 220, color: "#38d9a9",
    connector: {
      start: { x: 0.5, y: 1, layerId: nodo.id, gap: 4 },
      end: { x: 0.52, y: 0.44, layerId: placa.id },
      thickness: 3, startCap: "dot", endCap: "dot", route: "straight",
    },
  });
  // Conector libre en píxeles apuntando al interior de la placa (sin atravesarla de lado a lado).
  const calloutLibre = layer("graphic", "Callout libre", {
    style: "connector", x: 200, y: 360, width: 180, height: 200, color: "#60a5fa",
    connector: {
      start: { x: 0, y: 0 },
      end: { x: 1, y: 1 },
      thickness: 3, startCap: "dot", endCap: "arrow", route: "chamfer", bend: 0.4,
    },
  });
  doc.layers.push(scope, placa, nodo, bloqueo, calloutPin, calloutLibre);

  assert.equal(isInteriorEndpoint(calloutPin.connector!.end!), true);
  assert.equal(isInteriorEndpoint(calloutPin.connector!.start!), false);
  assert.equal(connectorSideOfEndpoint(calloutPin.connector!.end!), "inside");
  assert.equal(connectorSideOfEndpoint({ x: 0.25, y: 0, layerId: nodo.id }), "custom");

  const measured = doc.layers.map((entry, index) => ({
    index, name: entry.name, kind: entry.kind,
    bounds: { x: entry.x, y: entry.y, width: entry.width, height: entry.height },
  }));

  // 1. Mira técnica (techScope) y la llamada libre dentro de Placa base NO producen falsos CONNECTOR_CROSSING.
  const warnings = connectorCrossingWarnings(doc, measured);
  assert.equal(warnings.some((w) => w.crossed === "Mira técnica"), false);
  assert.equal(warnings.some((w) => w.layer === "Callout libre"), false);
  // El callout sí avisa únicamente el obstáculo intermedio real ("Chip bloqueo"), nunca Placa base.
  const pinWarnings = warnings.filter((w) => w.layer === "Callout CPU");
  assert.equal(pinWarnings.length, 1);
  assert.equal(pinWarnings[0].crossed, "Chip bloqueo");

  // 2. optimizeConnectorPorts conserva EXACTAMENTE el pin interior (0.52, 0.44) y solo mueve el borde de Nodo CPU.
  const optimized = optimizeConnectorPorts(calloutPin, doc.layers);
  assert.ok(optimized !== null);
  assert.equal(optimized!.end.side, "inside");
  assert.equal(optimized!.end.x, 0.52);
  assert.equal(optimized!.end.y, 0.44);
  assert.equal(optimized!.patch.connector?.end?.x, 0.52);
  assert.equal(optimized!.patch.connector?.end?.y, 0.44);
  assert.equal(optimized!.crossings, 0);
});

test("anclaje por frase, renglón y fitWidth: resolución pura, rotación compartida y esquema de receta", () => {
  const title = layer("text", "Titular", {
    x: 80, y: 140, width: 920, height: 150, rotation: -4,
    text: "De la chispa al cartel\nen tres pasos claros",
  });
  // Simula las cajas locales medidas de las 9 palabras del titular (5 en renglón 0 y 4 en renglón 1).
  const mockWords = [
    { index: 0, text: "De", line: 0, x: 0, y: 0, width: 70, height: 60 },
    { index: 1, text: "la", line: 0, x: 84, y: 0, width: 52, height: 60 },
    { index: 2, text: "chispa", line: 0, x: 150, y: 0, width: 170, height: 60 },
    { index: 3, text: "al", line: 0, x: 334, y: 0, width: 50, height: 60 },
    { index: 4, text: "cartel", line: 0, x: 398, y: 0, width: 152, height: 60 },
    { index: 5, text: "en", line: 1, x: 0, y: 68, width: 66, height: 60 },
    { index: 6, text: "tres", line: 1, x: 80, y: 68, width: 108, height: 60 },
    { index: 7, text: "pasos", line: 1, x: 202, y: 68, width: 154, height: 60 },
    { index: 8, text: "claros", line: 1, x: 370, y: 68, width: 162, height: 60 },
  ];

  // 1. match resuelve la unión exacta de las 3 palabras consecutivas ("tres pasos claros": x 80..532, width 452).
  assert.equal(hasTextSpanSelector({ match: "tres pasos claros" }), true);
  assert.equal(hasTextSpanSelector({}), false);
  const phraseBox = resolveTextSpanLocalBox(title, mockWords, { match: "TRES PASOS CLAROS" });
  assert.deepEqual(phraseBox, { x: 80, y: 68, width: 452, height: 60 });

  // 2. line: 1 resuelve todo el segundo renglón ("en tres pasos claros": x 0..532, width 532).
  const lineBox = resolveTextSpanLocalBox(title, mockWords, { line: 1 });
  assert.deepEqual(lineBox, { x: 0, y: 68, width: 532, height: 60 });

  // 3. anchorSpanTargetWidth usa el ancho local exacto si la pincelada comparte inclinación con el texto,
  //    descuenta gap*2 en inside+center y usa el AABB cuando la rotación difiere.
  const sameAngleWidth = anchorSpanTargetWidth({
    item: { rotation: -4 },
    target: { rotation: -4 },
    targetBox: { x: 150, y: 200, width: 490, height: 90 },
    localSpanWidth: 452,
    place: "outside",
    side: "bottom",
    gap: 6,
  });
  assert.equal(sameAngleWidth, 452);

  const insideHighlightWidth = anchorSpanTargetWidth({
    item: { rotation: 0 },
    target: { rotation: 0 },
    targetBox: { x: 150, y: 200, width: 452, height: 60 },
    localSpanWidth: 452,
    place: "inside",
    side: "center",
    gap: 10,
  });
  assert.equal(insideHighlightWidth, 432);

  const diffAngleWidth = anchorSpanTargetWidth({
    item: { rotation: 0 },
    target: { rotation: -4 },
    targetBox: { x: 150, y: 200, width: 490, height: 90 },
    localSpanWidth: 452,
    place: "outside",
    side: "bottom",
    gap: 4,
  });
  assert.equal(diffAngleWidth, 490);

  // 4. Esquema Zod y normalización de alias (frase, renglon, ajustarAncho) y rechazos por mezcla de selectores.
  const schema = anchorChangeSchema(layerSchema.shape.name.min(1));
  const norm = normalizeRecipe({
    name: "Subrayado frase",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      { op: "anchor", layer: "Trazo", set: { to: "Titular", frase: "tres pasos claros", side: "abajo", gap: 4, ajustarAncho: true } },
    ],
  }) as { changes: unknown[] };
  const parsed = schema.parse(norm.changes[0]);
  assert.equal(parsed.match, "tres pasos claros");
  assert.equal(parsed.side, "bottom");
  assert.equal(parsed.fitWidth, true);

  assert.throws(() => schema.parse({ op: "anchor", layer: "A", to: "B", side: "center", place: "inside", gap: 0, fit: true, fitWidth: true }));
  assert.throws(() => schema.parse({ op: "anchor", layer: "A", to: "B", side: "bottom", gap: 4, word: 0, match: "tres" }));
  assert.throws(() => schema.parse({ op: "anchor", layer: "A", to: "B", side: "bottom", gap: 4, occurrence: 2 }));
});

test("sombra de silueta en fotos, degradado en texto y desenfoque en formas: contrato, escala, paleta y normalización", () => {
  const contract = documentContract();
  assert.deepEqual(contract.design.intervals.photoShadowOpacity, [0, 1]);
  assert.deepEqual(contract.design.intervals.photoShadowBlur, [0, 80]);
  assert.deepEqual(contract.design.intervals.photoShadowOffsetX, [-80, 80]);
  assert.deepEqual(contract.design.intervals.photoShadowOffsetY, [-80, 80]);
  assert.deepEqual(contract.design.intervals.blur, [0, 120]);

  // 1. Sombra de silueta en fotos: defaults, Konva, buffer de marco, escala, paleta y porcentaje en receta.
  assert.equal(acceptsPhotoShadow({ kind: "photo" }), true);
  assert.equal(acceptsPhotoShadow({ kind: "text" }), false);
  const photo = layer("photo", "Taza", {
    assetId: "studio-taza-cafe",
    design: { photoShadowOpacity: 0.6, photoShadowBlur: 20, photoShadowOffsetX: 6, photoShadowOffsetY: 14 },
  });
  const shadow = photoShadowProps(photo);
  assert.deepEqual(shadow, {
    opacity: 0.6,
    color: photoShadowDefaults.color,
    blur: 20,
    offsetX: 6,
    offsetY: 14,
  });
  assert.equal(photoShadowKonvaProps(shadow).shadowBlur, 20);
  assert.equal(photoShadowNeedsFrameBuffer(photo), false);
  assert.equal(photoShadowNeedsFrameBuffer({ ...photo, style: "photoArch" }), true);
  assert.equal(photoShadowNeedsFrameBuffer({ ...photo, fit: "cover" }), true);
  assert.equal(photoShadowNeedsFrameBuffer({ ...photo, photoZoom: 1.5 }), true);
  assert.equal(photoShadowNeedsFrameBuffer({ ...photo, design: { ...photo.design, flip: true } }), true);
  assert.equal(photoShadowNeedsFrameBuffer({ ...photo, design: { ...photo.design, flipY: true } }), true);
  // Sin photoShadowColor explícito, la sombra negra implícita no ensucia paintedColors; si se elige color, sí entra.
  assert.deepEqual(paintedColors(photo), []);
  assert.deepEqual(
    paintedColors({ ...photo, design: { ...photo.design, photoShadowColor: "#1f1b18" } }),
    ["#1f1b18"],
  );
  const scaledPhoto = scaledLayerDesign(photo.design, 0.5);
  assert.equal(scaledPhoto?.photoShadowBlur, 10);
  assert.equal(scaledPhoto?.photoShadowOffsetX, 3);
  assert.equal(scaledPhoto?.photoShadowOffsetY, 7);

  const normalizedPhoto = normalizeRecipe({
    name: "Foto sombra",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      { op: "add", kind: "photo", name: "Recorte", set: { assetId: "studio-taza-cafe", photoShadowOpacity: "55%", photoShadowBlur: 24 } },
    ],
  }) as { changes: Array<{ set: { design?: { photoShadowOpacity?: number; photoShadowBlur?: number } } }> };
  assert.equal(normalizedPhoto.changes[0].set.design?.photoShadowOpacity, 0.55);
  assert.equal(normalizedPhoto.changes[0].set.design?.photoShadowBlur, 24);

  // 2. Degradado en texto: proyección, relleno Konva, transformación local en curva, muestreo WCAG y paleta.
  const gradText = layer("text", "Titular", {
    text: "SONIDO",
    ink: "#ffffff",
    width: 400,
    height: 100,
    design: { gradientFill: true, endColor: "#000000", angle: 0 },
  });
  assert.equal(acceptsTextGradient(gradText), true);
  assert.equal(hasTextGradient(gradText), true);
  const box = textGradientBox([{ x: 20, y: 10, width: 200, height: 80 }], 400, 100);
  assert.deepEqual(box, { x: 20, y: 10, width: 200, height: 80 });
  const endpoints = textGradientEndpoints(box, 0);
  assert.deepEqual(endpoints, { start: { x: 20, y: 50 }, end: { x: 220, y: 50 } });
  const fill = textFillProps(gradText, box);
  assert.deepEqual("fillLinearGradientColorStops" in fill ? fill.fillLinearGradientColorStops : null, [0, "#ffffff", 1, "#000000"]);
  assert.equal(sampleTextGradientHex(gradText, box, { x: 20, y: 50 }), "#ffffff");
  assert.equal(sampleTextGradientHex(gradText, box, { x: 120, y: 50 }), "#808080");
  assert.equal(sampleTextGradientHex(gradText, box, { x: 220, y: 50 }), "#000000");
  // En un glifo trasladado a (120, 50) y rotado 90°, el inicio (20, 50) pasa a (0, 100) en coordenadas locales.
  const localEnds = localGlyphGradientEndpoints(endpoints, 120, 50, Math.PI / 2);
  assert.ok(Math.abs(localEnds.start.x - 0) < 0.001);
  assert.ok(Math.abs(localEnds.start.y - 100) < 0.001);
  assert.deepEqual(paintedColors(gradText), ["#ffffff", "#000000"]);

  // 3. Desenfoque en formas: aceptación, caché con 3*blur y tope de memoria, escala y limpieza al pasar a conector.
  const circle = layer("graphic", "Halo", { style: "circle", width: 400, height: 400, design: { blur: 40 } });
  assert.equal(acceptsShapeBlur(circle), true);
  assert.equal(acceptsShapeBlur(layer("graphic", "Flecha", { style: "connector" })), false);
  assert.equal(acceptsShapeBlur(gradText), false);
  assert.equal(shapeBlurRadius(circle), 40);
  const cache = shapeBlurCacheConfig(400, 400, 40);
  assert.equal(cache.offset, 120);
  assert.equal(cache.pixelRatio, 1);
  const hugeCache = shapeBlurCacheConfig(2000, 2000, 100);
  assert.ok(hugeCache.pixelRatio < 1);
  assert.equal(scaledLayerDesign(circle.design, 0.5)?.blur, 20);
  const cleaned = patchBadgeDesign(circle, { style: "connector" });
  assert.equal(cleaned?.blur, undefined);
});

test("vidrio esmerilado backdropBlur, texto como máscara clipTo y gráficas paramétricas barChart/sparkline", () => {
  const contract = documentContract();
  assert.deepEqual(contract.design.intervals.backdropBlur, [0, 60]);
  assert.deepEqual(contract.design.intervals.chartHighlightIndex, [0, 11]);
  assert.deepEqual(contract.design.arrays.chartValues, { value: [0, 1_000_000] });
  assert.ok(contract.design.booleans.includes("chartShowArea"));
  assert.ok(contract.design.booleans.includes("chartShowDots"));
  assert.ok(contract.design.booleans.includes("chartSmooth"));

  // 1. Vidrio esmerilado (backdropBlur): aceptación, radio efectivo, escala al redimensionar y limpieza al cambiar de estilo.
  const glassCard = layer("graphic", "Tarjeta cristal", {
    style: "plain", x: 100, y: 100, width: 400, height: 260, color: "#ffffff", opacity: 0.25,
    design: { backdropBlur: 24, frameCut: 24 },
  });
  const glassBadge = layer("badge", "Cápsula cristal", {
    style: "plain", x: 100, y: 400, width: 220, height: 64, color: "#ffffff", opacity: 0.28,
    design: { backdropBlur: 18 },
  });
  assert.equal(acceptsBackdropBlur(glassCard), true);
  assert.equal(acceptsBackdropBlur(glassBadge), true);
  assert.equal(acceptsBackdropBlur(layer("graphic", "Barras", { style: "barChart" })), false);
  assert.equal(acceptsBackdropBlur(layer("graphic", "Flecha", { style: "connector" })), false);
  assert.equal(acceptsBackdropBlur(layer("text", "Texto", { text: "Hola" })), false);
  assert.equal(backdropBlurRadius(glassCard), 24);
  assert.equal(effectiveTextOpacity(glassBadge), 1);
  assert.equal(effectiveTextOpacity(layer("badge", "Normal", { style: "plain", opacity: 0.28 })), 0.28);
  assert.equal(scaledLayerDesign(glassCard.design, 0.5)?.backdropBlur, 12);
  assert.equal(patchBadgeDesign(glassCard, { style: "connector" })?.backdropBlur, undefined);

  // 2. Texto como máscara (clipTo): aceptación en layerClip y omisión de falso positivo TEXT_COVERED.
  const textMask = layer("text", "Máscara", {
    x: 80, y: 200, width: 800, height: 180, text: "QROMA", font: "Anton", fontSize: 140, bold: true, visible: false,
  });
  const fillShape = layer("graphic", "Relleno", {
    style: "plain", x: 60, y: 180, width: 840, height: 220, color: "#38bdf8", clipTo: textMask.id,
  });
  const unusedHiddenText = layer("text", "Oculto sin uso", { text: "NO", font: "Bangers", visible: false });
  assert.deepEqual(
    documentTextLayersForFonts({ layers: [textMask, fillShape, unusedHiddenText] }).map((entry) => entry.id),
    [textMask.id],
  );
  assert.equal(acceptsTextClipFrame(textMask), true);
  assert.equal(acceptsClipFrame(textMask), true);
  assert.equal(acceptsClipFrame(layer("graphic", "Barras", { style: "barChart" })), false);
  assert.equal(acceptsClipFrame(layer("graphic", "Línea", { style: "sparkline" })), false);
  assert.deepEqual(clipFrameCandidates(fillShape, [textMask, fillShape]).map((item) => item.id), [textMask.id]);
  assert.deepEqual(clipFrameCandidates(textMask, [textMask, fillShape]), []);
  const textProbe = {
    index: 1, name: "Máscara", bounds: { x: 80, y: 200, width: 800, height: 180 },
    text: { words: [{ index: 0, x: 140, y: 210, width: 680, height: 150 }] },
  };
  assert.deepEqual(
    coveredTextWarnings([textProbe, { index: 2, name: "Relleno", bounds: { x: 60, y: 180, width: 840, height: 220 }, clipToIndex: 1 }], new Map()),
    [],
  );
  assert.equal(
    coveredTextWarnings([textProbe, { index: 2, name: "Tapa", bounds: { x: 60, y: 180, width: 840, height: 220 } }], new Map()).length,
    1,
  );

  // 3. Gráficas paramétricas (barChart y sparkline): parseo, geometría, paleta, normalización de receta y limpieza.
  assert.equal(isChartStyle("barChart"), true);
  assert.equal(isChartStyle("sparkline"), true);
  assert.equal(isChartStyle("progressBar"), false);
  assert.deepEqual(parseChartValuesInput("20, 45.5, 80, 62"), { values: [20, 45.5, 80, 62] });
  assert.ok("error" in parseChartValuesInput("10"));
  assert.ok("error" in parseChartValuesInput("10, -5, 20"));
  assert.equal(formatChartValuesInput([20, 45.5, 80]), "20, 45.5, 80");

  const bars = layer("graphic", "Ventas", {
    style: "barChart", x: 80, y: 120, width: 600, height: 240, color: "#38bdf8",
    design: { chartValues: [25, 50, 100, 75], chartHighlightIndex: 2, endColor: "#f43f5e", trackColor: "#334155" },
  });
  assert.deepEqual(effectiveChartValues(bars), [25, 50, 100, 75]);
  const barGeom = barChartGeometry(bars);
  assert.equal(barGeom.bars.length, 4);
  assert.equal(barGeom.bars[2].highlighted, true);
  assert.ok(barGeom.bars[2].height > barGeom.bars[1].height && barGeom.bars[1].height > barGeom.bars[0].height);
  assert.deepEqual(paintedColors(bars), ["#38bdf8", "#334155", "#f43f5e"]);

  const line = layer("graphic", "Tendencia", {
    style: "sparkline", x: 80, y: 400, width: 600, height: 220, color: "#22c55e",
    design: { chartValues: [10, 40, 25, 80], chartShowArea: true, chartShowDots: true, chartSmooth: true, chartHighlightIndex: 3, endColor: "#f59e0b" },
  });
  const lineGeom = sparklineGeometry(line);
  assert.equal(lineGeom.points.length, 4);
  assert.equal(lineGeom.points[3].highlighted, true);
  assert.ok(lineGeom.points[3].y < lineGeom.points[0].y);
  assert.equal(lineGeom.gridYs.length, 3);
  assert.equal(lineGeom.showArea, true);
  assert.equal(lineGeom.smooth, true);
  assert.deepEqual(paintedColors(line), ["#22c55e", "#f59e0b"]);

  const normalizedChart = normalizeRecipe({
    name: "Gráfica texto",
    base: { type: "blank", width: 800, height: 600 },
    changes: [
      { op: "add", kind: "graphic", name: "Barras", set: { style: "barChart", chartValues: "15, 35, 70, 50", chartHighlightIndex: 2 } },
    ],
  }) as { changes: Array<{ set: { design?: { chartValues?: number[]; chartHighlightIndex?: number } } }> };
  assert.deepEqual(normalizedChart.changes[0].set.design?.chartValues, [15, 35, 70, 50]);
  assert.equal(normalizedChart.changes[0].set.design?.chartHighlightIndex, 2);

  const clearedChart = patchBadgeDesign(bars, { style: "circle" });
  assert.equal(clearedChart?.chartValues, undefined);
  assert.equal(clearedChart?.chartHighlightIndex, undefined);
});

test("bloque 3: desvanecimiento, duotono y blur en fotos, gráfica de dona donutChart y texto hueco textHollow", () => {
  const contract = documentContract();
  assert.deepEqual(contract.design.intervals.photoFadeAmount, [0, 100]);
  assert.ok(contract.design.photoFadeSide.includes("radial"));
  assert.ok(contract.design.photoFilter.includes("duotone"));
  assert.ok(contract.design.booleans.includes("textHollow"));

  // 1. Desvanecimiento suave de bordes en fotos + normalización de alias en español.
  const photo = layer("photo", "Retrato", {
    assetId: "studio-taza-cafe", fit: "cover",
    design: { photoFadeSide: "bottom", photoFadeAmount: 60, photoFilter: "duotone", photoOverlayColor: "#0f172a", endColor: "#38bdf8", blur: 16 },
  });
  assert.equal(acceptsPhotoFade(photo), true);
  assert.equal(acceptsPhotoFade(layer("text", "T")), false);
  assert.deepEqual(photoFadeProps(photo), { side: "bottom", amount: 60, fraction: 0.6 });
  assert.equal(photoFadeProps(layer("photo", "Sin fade", { design: { photoFadeSide: "none" } })), null);

  const normalizedFade = normalizeRecipe({
    name: "Foto fade",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      { op: "add", kind: "photo", name: "Fondo foto", set: { assetId: "studio-taza-cafe", photoFadeSide: "abajo", photoFadeAmount: "55%" } },
    ],
  }) as { changes: Array<{ set: { design?: { photoFadeSide?: string; photoFadeAmount?: number } } }> };
  assert.equal(normalizedFade.changes[0].set.design?.photoFadeSide, "bottom");
  assert.equal(normalizedFade.changes[0].set.design?.photoFadeAmount, 55);

  // 2. Duotono editorial por luminancia y blur en fotos (cover enmarcado vs recorte contain abierto).
  const duotone = photoDuotoneProps(photo);
  assert.deepEqual(duotone, { dark: "#0f172a", light: "#38bdf8" });
  // Píxel negro -> dark, píxel blanco -> light, píxel transparente -> intacto.
  const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 120, 80, 40, 0]);
  applyDuotoneToImageData(pixels, duotone!);
  assert.deepEqual(Array.from(pixels.slice(0, 4)), [15, 23, 42, 255]);
  assert.deepEqual(Array.from(pixels.slice(4, 8)), [56, 189, 248, 255]);
  assert.deepEqual(Array.from(pixels.slice(8, 12)), [120, 80, 40, 0]);
  assert.deepEqual(paintedColors(photo), ["#0f172a", "#38bdf8"]);
  assert.equal(acceptsShapeBlur(photo), true);
  assert.equal(photoUsesFramedBlur(photo), true);
  assert.equal(photoUsesFramedBlur(layer("photo", "Recorte", { fit: "contain", design: { blur: 12 } })), false);

  // 3. Texto hueco (solo contorno): grosor automático, herencia de ink, propiedades Konva y paleta.
  const hollowText = layer("text", "Eco", {
    text: "IMPACTO", fontSize: 120, ink: "#38bdf8", design: { textHollow: true },
  });
  assert.equal(acceptsTextHollow(hollowText), true);
  assert.equal(acceptsTextHollow(layer("graphic", "Círculo", { style: "circle" })), false);
  assert.equal(isTextHollow(hollowText), true);
  assert.equal(textHollowStrokeColor(hollowText), "#38bdf8");
  assert.ok(textHollowStrokeWidth(hollowText.design, 120) >= 5);
  const fx = textEffects(hollowText.design, 120, hollowText.ink);
  assert.equal(fx.stroke, "#38bdf8");
  assert.equal(fx.fillAfterStrokeEnabled, false);
  assert.deepEqual(paintedColors(hollowText), ["#38bdf8"]);

  // 4. Gráfica de dona paramétrica (donutChart): sectores, sector destacado desplazado, vuelta completa y ceros.
  const donut = layer("graphic", "Dona", {
    style: "donutChart", width: 400, height: 400, color: "#38bdf8",
    design: { chartValues: [50, 30, 20], chartHighlightIndex: 0, endColor: "#f43f5e", trackColor: "#334155", arcThickness: 40, angle: 0 },
  });
  assert.equal(isDonutChartStyle(donut.style), true);
  assert.equal(isChartStyle(donut.style), true);
  assert.equal(acceptsClipFrame(donut), false);
  assert.equal(acceptsBackdropBlur(donut), false);
  const geo = donutChartGeometry(donut);
  assert.equal(geo.slices.length, 3);
  assert.equal(geo.slices[0].highlighted, true);
  assert.equal(geo.slices[0].color, "#f43f5e");
  assert.ok(Math.hypot(geo.slices[0].offsetX, geo.slices[0].offsetY) > 10);
  assert.equal(geo.slices[1].offsetX, 0);
  // Todos ceros no produce NaN y conserva la pista anular de fondo.
  const zeroDonut = donutChartGeometry(layer("graphic", "Dona vacía", { style: "donutChart", width: 200, height: 200, design: { chartValues: [0, 0, 0] } }));
  assert.equal(zeroDonut.slices.length, 0);
  assert.ok(zeroDonut.trackPath.length > 20);
  // Un solo valor positivo cierra la vuelta completa con dos arcos de 180° sin degenerar.
  const fullDonut = donutChartGeometry(layer("graphic", "Dona 100%", { style: "donutChart", width: 200, height: 200, design: { chartValues: [100, 0] } }));
  assert.equal(fullDonut.slices.length, 1);
  assert.ok(fullDonut.slices[0].path.length > 40);
});

test("mejoras fotográficas: borde/sombra de tarjeta, intensidad/tono, giro de grupo y métricas de foto", () => {
  // 1. Borde de tarjeta y sombra corta aceptados directamente en capas photo y vigilados por la paleta.
  const cardPhoto = layer("photo", "Retrato", {
    assetId: "studio-taza-cafe",
    style: "photoRounded",
    width: 400,
    height: 500,
    fit: "cover",
    shapeShadow: 0.4,
    design: {
      frameCut: 6,
      badgeBorderWidth: 4,
      badgeBorderColor: "#2a1d24",
      badgeBorderDash: "dashed",
      shapeShadowColor: "#4e3f47",
      shadowStyle: "hard",
      photoFilter: "warm",
      photoFilterIntensity: 0.5,
      photoBrightness: 15,
      photoContrast: -10,
      photoSaturation: 20,
    },
  });
  assert.equal(acceptsBadgeBorder(cardPhoto), true);
  assert.equal(acceptsShapeShadow(cardPhoto), true);
  assert.equal(shapeBorderGeometry(cardPhoto).strokeWidth, 4);
  assert.ok(Array.isArray(shapeBorderGeometry(cardPhoto).dash));
  // En marcos geométricos con clipFunc el trazo doble necesita un hueco > 2 * strokeWidth para que las tapas redondas no lo cierren.
  const clippedDash = clippedBorderDashPattern("dashed", 5)!;
  assert.ok(clippedDash[1] > 5 * 2);
  const clippedDot = clippedBorderDashPattern("dotted", 5)!;
  assert.ok(clippedDot[1] > 5 * 2);
  assert.deepEqual(paintedColors(cardPhoto), ["#2a1d24", "#4e3f47"]);

  // 2. Intensidad del acabado fotográfico y ajustes básicos de brillo, contraste y saturación.
  const tone = photoToneAdjustments(cardPhoto);
  assert.deepEqual(tone, { filterIntensity: 0.5, brightness: 15, contrast: -10, saturation: 20 });
  const css = photoCanvasFilter(false, "warm", tone);
  assert.ok(css.includes("sepia(0.14)"));
  assert.ok(css.includes("brightness(1.15)"));
  assert.ok(css.includes("contrast(0.9)"));
  assert.ok(css.includes("saturate(1.2)"));
  // Intensidad 0 apaga el filtro cálido sin alterar ajustes neutros.
  assert.equal(photoCanvasFilter(false, "warm", { filterIntensity: 0 }), "");

  // Duotono con intensidad 0.5 mezcla a mitad de camino entre original y mapa duotono; con 0 se desactiva.
  const halfDuotone = photoDuotoneProps(layer("photo", "Mitad", {
    design: { photoFilter: "duotone", photoFilterIntensity: 0.5, photoOverlayColor: "#000000", endColor: "#ffffff" },
  }));
  assert.deepEqual(halfDuotone, { dark: "#000000", light: "#ffffff", intensity: 0.5 });
  const duoPixels = new Uint8ClampedArray([200, 100, 50, 255]);
  applyDuotoneToImageData(duoPixels, halfDuotone!);
  assert.ok(duoPixels[0] < 200 && duoPixels[0] > 100);
  assert.equal(photoDuotoneProps(layer("photo", "Cero", {
    design: { photoFilter: "duotone", photoFilterIntensity: 0 },
  })), null);

  // Normalización de porcentajes y alias en receta (photoFilterIntensity, tono y transform-group).
  const normalized = normalizeRecipe({
    name: "Foto y grupo",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      {
        op: "add", kind: "photo", name: "Foto",
        set: { assetId: "studio-taza-cafe", photoFilter: "warm", photoFilterIntensity: "50%", photoBrightness: "+15%", photoSaturation: "-20%" },
      },
      { op: "transform-group", group: "Polaroid", grados: "-12°", pivot: "centro" },
    ],
  }) as {
    changes: [
      { set: { design?: { photoFilterIntensity?: number; photoBrightness?: number; photoSaturation?: number } } },
      { angle?: number; pivot?: string },
    ];
  };
  assert.equal(normalized.changes[0].set.design?.photoFilterIntensity, 0.5);
  assert.equal(normalized.changes[0].set.design?.photoBrightness, 15);
  assert.equal(normalized.changes[0].set.design?.photoSaturation, -20);
  assert.equal(normalized.changes[1].angle, -12);
  assert.equal(normalized.changes[1].pivot, "center");

  // 3. Rotación rígida de grupo: girar +15° y luego -15° sobre center preserva distancias exactas y vuelve al origen.
  const baseDoc = blank("Polaroid", 1080, 1350);
  const frame = layer("graphic", "Marco", { x: 200, y: 300, width: 400, height: 500 });
  const inner = layer("photo", "Foto", { x: 220, y: 320, width: 360, height: 380, assetId: "studio-taza-cafe" });
  const caption = layer("text", "Pie", { x: 220, y: 720, width: 360, height: 60, text: "recuerdo" });
  const grouped = createLayerGroup({ ...baseDoc, layers: [...baseDoc.layers, frame, inner, caption] }, [frame.id, inner.id, caption.id], "Polaroid");
  const rotated = transformLayerGroup(grouped.document, grouped.group, { angle: 15, pivot: "center" });
  const rotFrame = rotated.layers.find((entry) => entry.id === frame.id)!;
  const rotInner = rotated.layers.find((entry) => entry.id === inner.id)!;
  const rotCaption = rotated.layers.find((entry) => entry.id === caption.id)!;
  assert.equal(rotFrame.rotation, 15);
  assert.equal(rotInner.rotation, 15);
  assert.equal(rotCaption.rotation, 15);
  // La distancia entre los orígenes de Marco y Pie (20, 420) permanece invariante bajo rotación rígida.
  assert.ok(Math.abs(Math.hypot(rotCaption.x - rotFrame.x, rotCaption.y - rotFrame.y) - Math.hypot(20, 420)) < 0.05);
  const restored = transformLayerGroup(rotated, grouped.group, { angle: -15, pivot: "center" });
  const backInner = restored.layers.find((entry) => entry.id === inner.id)!;
  assert.ok(Math.abs(backInner.x - inner.x) < 0.05);
  assert.ok(Math.abs(backInner.y - inner.y) < 0.05);
  assert.equal(backInner.rotation, 0);

  // 4. Métricas de resolución y recorte efectivo de fotos + avisos informativos sin falsos positivos en garabatos.
  const balanced = measurePhotoMetrics(
    layer("photo", "Bien", { width: 480, height: 854, fit: "cover" }),
    { width: 576, height: 1024 },
  )!;
  assert.equal(balanced.naturalWidth, 576);
  assert.equal(balanced.naturalHeight, 1024);
  assert.ok(balanced.scaleFactor < 1);
  assert.ok(balanced.croppedPercent < 5);
  assert.deepEqual(photoMetricWarnings({ name: "Bien", fit: "cover", photoZoom: 1 }, 1, balanced), []);

  // Foto vertical 576×1024 forzada en caja ancha 1000×400 con cover dispara PHOTO_HEAVY_CROP y PHOTO_LOW_RES.
  const stretched = measurePhotoMetrics(
    layer("photo", "Estirada", { width: 1000, height: 400, fit: "cover" }),
    { width: 576, height: 1024 },
  )!;
  assert.ok(stretched.croppedPercent > 70);
  assert.ok(stretched.scaleFactor > 1.7);
  const warnings = photoMetricWarnings({ name: "Estirada", fit: "cover", photoZoom: 1 }, 2, stretched);
  assert.deepEqual(warnings.map((w) => w.code), ["PHOTO_HEAVY_CROP", "PHOTO_LOW_RES"]);
  assert.equal(warnings.every((w) => isInfoWarning(w)), true);

  // Garabato transparente con photoZoom 1.25 recorta solo aire transparente fuera de opaqueBounds -> 0 avisos.
  const doodle = measurePhotoMetrics(
    layer("photo", "Garabato", { width: 240, height: 240, fit: "contain", photoZoom: 1.25 }),
    { width: 512, height: 512 },
    { left: 0.15, top: 0.12, right: 0.85, bottom: 0.88 },
  )!;
  assert.equal(doodle.croppedPercent, 0);
  assert.deepEqual(photoMetricWarnings({ name: "Garabato", fit: "contain", photoZoom: 1.25 }, 3, doodle), []);
});

test("paquete 1: paleta OKLab desde fotos, transform-layers sin agrupar y equilibrio de renglones con UNBALANCED_LINES", () => {
  // 1. Extracción de colores dominantes en OKLab (ignora píxeles transparentes) y paleta armónica WCAG >= 7:1.
  const width = 40;
  const height = 20;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (x < 10) {
        // Borde transparente: no debe aparecer en los colores dominantes.
        pixels[i] = 0; pixels[i + 1] = 255; pixels[i + 2] = 0; pixels[i + 3] = 0;
      } else if (x < 25) {
        // Rosa terracota cálido.
        pixels[i] = 198; pixels[i + 1] = 88; pixels[i + 2] = 112; pixels[i + 3] = 255;
      } else if (x < 34) {
        // Azul noche profundo.
        pixels[i] = 36; pixels[i + 1] = 54; pixels[i + 2] = 118; pixels[i + 3] = 255;
      } else {
        // Dorado suave.
        pixels[i] = 224; pixels[i + 1] = 176; pixels[i + 2] = 74; pixels[i + 3] = 255;
      }
    }
  }
  const dominant = extractDominantColors({ data: pixels, width, height }, 4);
  assert.ok(dominant.length >= 3, `Se esperaban al menos 3 colores dominantes, llegaron: ${dominant.join(", ")}`);
  assert.equal(dominant.every((hex) => /^#[0-9a-f]{6}$/.test(hex)), true);
  // Ningún píxel verde transparente (#00ff00) debe colarse.
  assert.equal(dominant.some((hex) => hex === "#00ff00"), false);

  // Un sujeto con degradado orgánico de luz (disperso en varios cubos RGB) sobre un fondo gris plano
  // debe agruparse en OKLab y aparecer como color dominante líder en vez de perder ante el gris.
  const gradW = 40;
  const gradH = 20;
  const gradPixels = new Uint8ClampedArray(gradW * gradH * 4);
  for (let y = 0; y < gradH; y++) {
    for (let x = 0; x < gradW; x++) {
      const i = (y * gradW + x) * 4;
      if (x < 24) {
        // Fondo gris uniforme concentrado en un solo cubo RGB (60 % del área).
        gradPixels[i] = 148; gradPixels[i + 1] = 146; gradPixels[i + 2] = 145; gradPixels[i + 3] = 255;
      } else {
        // Sujeto naranja con gradiente continuo de luz/sombra repartido en múltiples cubos RGB (40 % del área).
        const t = (x - 24) / 15;
        gradPixels[i] = Math.round(195 + t * 55);
        gradPixels[i + 1] = Math.round(70 + t * 65);
        gradPixels[i + 2] = Math.round(28 + t * 32);
        gradPixels[i + 3] = 255;
      }
    }
  }
  const gradDominant = extractDominantColors({ data: gradPixels, width: gradW, height: gradH }, 3);
  const leadR = Number.parseInt(gradDominant[0]!.slice(1, 3), 16);
  const leadG = Number.parseInt(gradDominant[0]!.slice(3, 5), 16);
  const leadB = Number.parseInt(gradDominant[0]!.slice(5, 7), 16);
  assert.ok(leadR > 195 && leadG > 80 && leadG < 150 && leadB < 75, `El líder debió ser el naranja agrupado, llegó ${gradDominant[0]}`);

  const roundtrip = okLabToHex({ L: 0.5, a: 0.1, b: -0.05 });
  assert.match(roundtrip, /^#[0-9a-f]{6}$/);

  const harmony = buildHarmonyPaletteFromColors(dominant, ["Fraunces", "Inter Variable"]);
  assert.ok(harmony);
  assert.equal(paletteSchema.safeParse(harmony).success, true);
  assert.deepEqual(harmony.fonts, ["Fraunces", "Inter Variable"]);
  // Contraste WCAG entre fondo (colors[0]) y tinta (colors[1]) debe ser >= 7:1.
  const parseRgb = (hex: string) => ({
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  });
  assert.ok(contrastRatio(parseRgb(harmony.colors[1]), parseRgb(harmony.colors[0])) >= 7);
  assert.equal(buildHarmonyPaletteFromColors([]), null);

  // measurePhotoMetrics incluye dominantColors cuando se proporcionan.
  const withColors = measurePhotoMetrics(
    layer("photo", "Retrato", { width: 400, height: 400, fit: "cover" }),
    { width: 800, height: 800 },
    undefined,
    dominant,
  );
  assert.deepEqual(withColors?.dominantColors, dominant);

  // 2. Escala y giro rígido de selección múltiple sin agrupar (selectionTransform + normalizeRecipe).
  const doc = blank("Selección libre", 1080, 1350);
  const frame = layer("graphic", "Marco", { x: 180, y: 240, width: 320, height: 400 });
  const badge = layer("badge", "Sello", { x: 220, y: 560, width: 240, height: 60, text: "Nuevo", fontSize: 24 });
  doc.layers.push(frame, badge);

  const patches = selectionTransformPatches([frame, badge], doc.layers, { scale: 1.25, angle: 15, pivot: "center" });
  assert.equal(patches.length, 2);
  const transformed = transformLayerSelection(doc, [frame.id, badge.id], { scale: 1.25, angle: 15, pivot: "center" });
  const nextFrame = transformed.layers.find((entry) => entry.id === frame.id)!;
  const nextBadge = transformed.layers.find((entry) => entry.id === badge.id)!;
  assert.equal(nextFrame.width, 400);
  assert.equal(nextFrame.height, 500);
  assert.equal(nextBadge.width, 300);
  assert.equal(nextBadge.fontSize, 30);
  assert.equal(nextFrame.rotation, 15);
  assert.equal(nextBadge.rotation, 15);
  // La distancia entre orígenes (40, 320) escala exactamente por 1.25 y se conserva bajo giro rígido.
  assert.ok(Math.abs(Math.hypot(nextBadge.x - nextFrame.x, nextBadge.y - nextFrame.y) - Math.hypot(40, 320) * 1.25) < 0.1);
  // No crea ningún grupo en el documento.
  assert.equal(transformed.groups, undefined);

  // Rechaza si alguna capa de la selección está bloqueada.
  const lockedDoc = { ...doc, layers: [doc.layers[0], { ...frame, locked: true }, badge] };
  assert.throws(() => transformLayerSelection(lockedDoc, [frame.id, badge.id], { angle: 10 }), /Desbloquea/);

  // Normaliza transform-layers con alias en español dentro y fuera de set.
  const normSel = normalizeRecipe({
    name: "Giro múltiple",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      { op: "transform-layers", layers: ["Marco", "Sello"], set: { grados: "-18°", pivot: "centro" }, scale: 1.1 },
    ],
  }) as { changes: [{ angle?: number; pivot?: string; scale?: number }] };
  assert.equal(normSel.changes[0].angle, -18);
  assert.equal(normSel.changes[0].pivot, "center");
  assert.equal(normSel.changes[0].scale, 1.1);

  // 3. Equilibrio automático de renglones (`design.textBalance`) y aviso informativo `UNBALANCED_LINES`.
  const subtitle = layer("text", "Subtítulo", {
    x: 80, y: 120, width: 640, height: 140, text: "Cada paso que damos juntos hace bonito el camino",
  });
  assert.equal(acceptsTextBalance(subtitle), true);
  assert.equal(acceptsTextBalance(layer("badge", "Placa", { text: "Oferta" })), true);
  assert.equal(acceptsTextBalance(layer("graphic", "Caja", { style: "plain" })), false);
  assert.equal(isTextBalanced(subtitle), false);
  const patchedBalance = { ...subtitle, ...textBalancePatch(subtitle, true) };
  assert.equal(isTextBalanced(patchedBalance), true);
  assert.equal(isTextBalanced({ ...patchedBalance, ...textBalancePatch(patchedBalance, false) }), false);

  // computeBalancedBreaks mantiene exacto el número de renglones y equilibra las longitudes (sin dejar cola corta).
  const words = ["Historias", "bonitas", "que", "viven", "en", "casa", "hoy"];
  const measureWidth = (text: string) => text.length * 10;
  // Con ancho 350: voraz deja "Historias bonitas que viven en casa" (350) + "hoy" (30); DP parte en [2] -> 170 vs 210.
  const breaks = computeBalancedBreaks(
    words.map((word) => measureWidth(word)),
    new Array<number>(words.length - 1).fill(measureWidth(" ")),
    350,
  );
  assert.deepEqual(breaks, [2]);

  // balanceParagraphText respeta espacios inseparables (\u00a0) y conserva las palabras intactas.
  const withNbsp = balanceParagraphText("Descuento real del 80\u00a0% hoy mismo", 220, measureWidth);
  assert.ok(withNbsp.includes("80\u00a0%"), "El equilibrio no debe partir una unidad unida con espacio inseparable");
  assert.equal(withNbsp.replace(/\s+/g, " "), "Descuento real del 80 % hoy mismo");

  // unbalancedLinesWarnings dispara cuando el último renglón de 2-4 líneas envueltas tiene >= 2 palabras y <= 45 % del ancho.
  const unbalanced = unbalancedLinesWarnings(
    "Subtítulo",
    2,
    "Cada momento contigo se vuelve un recuerdo muy especial de verdad",
    [
      { text: "Cada momento contigo se vuelve un recuerdo muy", width: 520 },
      { text: "especial de verdad", width: 170 },
    ],
  );
  assert.equal(unbalanced.length, 1);
  assert.equal(unbalanced[0].code, "UNBALANCED_LINES");
  assert.equal(unbalanced[0].severity, "info");
  assert.equal(isInfoWarning(unbalanced[0]), true);
  assert.equal(unbalanced[0].lastLineWidthPercent, 33);

  // No dispara si ya está activado textBalance, si es 1 sola palabra (eso lo cubre ORPHAN_WORD) o si hubo \n explícito.
  assert.deepEqual(
    unbalancedLinesWarnings("Subtítulo", 2, "Cada momento contigo se vuelve un recuerdo muy especial de verdad", [
      { text: "Cada momento contigo se vuelve un recuerdo muy", width: 520 },
      { text: "especial de verdad", width: 170 },
    ], true),
    [],
  );
  assert.deepEqual(
    unbalancedLinesWarnings("Huérfana", 2, "Cada momento contigo se vuelve un recuerdo especial", [
      { text: "Cada momento contigo se vuelve un recuerdo", width: 520 },
      { text: "especial", width: 90 },
    ]),
    [],
  );
  assert.deepEqual(
    unbalancedLinesWarnings("Explícito", 2, "Primera línea larga de ejemplo\nsegunda corta", [
      { text: "Primera línea larga de ejemplo", width: 500 },
      { text: "segunda corta", width: 140 },
    ]),
    [],
  );
  // textLineWarnings omite UNBALANCED_LINES cuando alreadyBalanced = true.
  const combinedBalanced = textLineWarnings(
    "Subtítulo",
    2,
    "Cada momento contigo se vuelve un recuerdo muy especial de verdad",
    {
      lines: [
        { text: "Cada momento contigo se vuelve un recuerdo muy", width: 520 },
        { text: "especial de verdad", width: 170 },
      ],
      words: [],
      clipped: false,
    },
    true,
  );
  assert.equal(combinedBalanced.some((w) => w.code === "UNBALANCED_LINES"), false);
});

test("anchor con place edge, gap negativo en outside/edge e inspección previa de imágenes locales", () => {
  // 1. edgeOrigin centra la capa sobre cada borde de target, acepta gap positivo/negativo y respeta rotación.
  const target = { x: 200, y: 300, width: 400, height: 500 };
  const tape = { x: 10, y: 10, width: 120, height: 40, rotation: 0 };
  // Borde superior con gap 0: centro horizontal 200 + (400 - 120)/2 = 340, centro vertical en y = 300 -> top = 280.
  assert.deepEqual(edgeOrigin(tape, target, "top", 0), { x: 340, y: 280 });
  // Borde inferior con gap +10 (hacia afuera): y = 300 + 500 - 20 + 10 = 790.
  assert.deepEqual(edgeOrigin(tape, target, "bottom", 10), { x: 340, y: 790 });
  // Borde izquierdo con gap -6 (hacia adentro): x = 200 - 60 - (-6) = 146; centro Y = 300 + (500 - 40)/2 = 530.
  assert.deepEqual(edgeOrigin(tape, target, "left", -6), { x: 146, y: 530 });
  // Borde derecho con gap 0: x = 200 + 400 - 60 = 540.
  assert.deepEqual(edgeOrigin(tape, target, "right", 0), { x: 540, y: 530 });

  // 2. anchorOrigin en outside con gap negativo acerca/traslapa la capa hacia la referencia.
  const underline = { x: 0, y: 0, width: 200, height: 16, rotation: 0 };
  // Debajo de target (y=800) con gap -4 -> y = 796.
  assert.deepEqual(anchorOrigin(underline, target, "bottom", -4), { x: 300, y: 796 });
  // Arriba de target (y=300) con gap -6 -> y = 300 - (-6) - 16 = 290.
  assert.deepEqual(anchorOrigin(underline, target, "top", -6), { x: 300, y: 290 });

  // 3. anchorChangeSchema y normalizeRecipe aceptan place edge (con alias en español), gap opcional y gap negativo en outside/edge,
  //    pero rechazan gap negativo en inside y center/fit/zone en edge.
  const schema = anchorChangeSchema(layerSchema.shape.name.min(1));
  assert.equal(schema.safeParse({ op: "anchor", layer: "Cinta", to: "Foto", place: "edge", side: "top" }).success, true);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Subrayado", to: "Titulo", side: "bottom", gap: -4, fitWidth: true }).success, true);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Cinta", to: "Foto", place: "edge", side: "top", gap: -3 }).success, true);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Texto", to: "Tarjeta", place: "inside", side: "left", gap: -4 }).success, false);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Cinta", to: "Foto", place: "edge", side: "center" }).success, false);
  assert.equal(schema.safeParse({ op: "anchor", layer: "Cinta", to: "Foto", place: "edge", side: "top", zone: "window" }).success, false);

  const normalized = normalizeRecipe({
    name: "Ancla borde",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      { op: "anchor", layer: "Cinta", set: { to: "Marco", place: "borde", side: "arriba" } },
      { op: "anchor", layer: "Subrayado", set: { to: "Titular", side: "abajo", gap: -4, igualarAncho: true } },
    ],
  }) as { changes: Array<Record<string, unknown>> };
  assert.equal(normalized.changes[0].place, "edge");
  assert.equal(normalized.changes[0].side, "top");
  assert.equal(normalized.changes[1].gap, -4);
  assert.equal(normalized.changes[1].fitWidth, true);

  // 4. imageOrientation y buildLocalImageInfo clasifican orientación y conservan métricas y colores dominantes.
  assert.equal(imageOrientation(576, 1024), "portrait");
  assert.equal(imageOrientation(1024, 768), "landscape");
  assert.equal(imageOrientation(1000, 1020), "square");
  const info = buildLocalImageInfo("foto_playa", 1024, 768, {
    background: "mixed",
    note: "El borde no tiene un solo color.",
    crop: { focusX: 0.5, focusY: 0.45, photoZoom: 1 },
    dominantColors: ["#24588a", "#f4d3a1"],
  });
  assert.deepEqual(info, {
    id: "foto_playa",
    width: 1024,
    height: 768,
    aspectRatio: 1.33,
    orientation: "landscape",
    background: "mixed",
    note: "El borde no tiene un solo color.",
    crop: { focusX: 0.5, focusY: 0.45, photoZoom: 1 },
    dominantColors: ["#24588a", "#f4d3a1"],
  });

  // 5. parseCliImageEntries interpreta pares id=ruta y rechaza formatos o identificadores inválidos.
  assert.deepEqual(parseCliImageEntries(["foto_1=/tmp/uno.jpg", "foto-2=dos.png"]), [
    { id: "foto_1", ruta: "/tmp/uno.jpg" },
    { id: "foto-2", ruta: "dos.png" },
  ]);
  assert.throws(() => parseCliImageEntries(["sin-igual.jpg"]), /id=ruta/);
  assert.throws(() => parseCliImageEntries(["clave inválida=/tmp/a.jpg"]), /inválido/);
});

test("mejoras creativas: chartColors/chartLabels/chartShowValues, marcos photoStamp/photoTorn/photoBlob y photoVignette", () => {
  // 1. Contrato v1 publica los 3 marcos nuevos, photoVignette y los campos de colores/etiquetas en gráficas.
  const contract = documentContract();
  assert.ok(contract.styles.includes("photoStamp"));
  assert.ok(contract.styles.includes("photoTorn"));
  assert.ok(contract.styles.includes("photoBlob"));
  assert.deepEqual(contract.design.intervals.photoVignette, [0, 1]);
  assert.deepEqual(contract.design.arrays.chartColors, { string: {} });
  assert.deepEqual(contract.design.arrays.chartLabels, { string: { maxLength: 36 } });
  assert.ok(contract.design.booleans.includes("chartShowValues"));
  assert.ok(contract.design.colors.includes("chartLabelColor"));

  // 2. Utilidades puras de gráficas: formato numérico compacto, contraste WCAG y parseo de etiquetas/colores.
  assert.equal(formatChartValue(42), "42");
  assert.equal(formatChartValue(1250), "1.3k");
  assert.equal(formatChartValue(12500), "13k");
  assert.equal(formatChartValue(2_500_000), "2.5M");
  assert.equal(contrastInkOnHex("#14111c"), "#ffffff");
  assert.equal(contrastInkOnHex("#f6f1e9"), "#0f172a");
  assert.deepEqual(parseChartLabelsInput("Ene, Feb, Mar"), { labels: ["Ene", "Feb", "Mar"] });
  assert.deepEqual(parseChartLabelsInput("   "), { labels: [] });
  assert.ok("error" in parseChartLabelsInput("Una etiqueta excesivamente larga para caber en la columna"));
  assert.deepEqual(parseChartColorsString("#bc91be, #634161 #74814e"), ["#bc91be", "#634161", "#74814e"]);
  assert.equal(parseChartColorsString("no-es-hex"), null);
  assert.deepEqual(seedChartColorsForSeries(4, "#111111", "#222222", ["#aa0000", "#00aa00"]), [
    "#aa0000", "#00aa00", "#aa0000", "#00aa00",
  ]);

  // 3. Geometría de barChart, donutChart y sparkline con chartColors, chartLabels y chartShowValues.
  const barPlain = barChartGeometry(layer("graphic", "Barras base", {
    style: "barChart", width: 420, height: 260, color: "#7a5280",
    design: { chartValues: [44, 24, 18, 14] },
  }));
  const barRich = barChartGeometry(layer("graphic", "Barras ricas", {
    style: "barChart", width: 420, height: 260, color: "#7a5280",
    design: {
      chartValues: [44, 24, 18, 14],
      chartColors: ["#bc91be", "#634161", "#74814e", "#d66250"],
      chartLabels: ["Lavanda", "Ciruela", "Salvia", "Coral"],
      chartShowValues: true,
      chartLabelColor: "#1d2d26",
    },
  }));
  assert.deepEqual(barRich.bars.map((b) => b.solidColor), ["#bc91be", "#634161", "#74814e", "#d66250"]);
  assert.deepEqual(barRich.bars.map((b) => b.label), ["Lavanda", "Ciruela", "Salvia", "Coral"]);
  assert.deepEqual(barRich.bars.map((b) => b.valueText), ["44", "24", "18", "14"]);
  assert.equal(barRich.textColor, "#1d2d26");
  // Al activar valores y etiquetas, la altura de trazado se reserva dentro de la caja para que nada se desborde.
  assert.ok(barRich.bars[0].trackHeight < barPlain.bars[0].trackHeight);
  assert.ok(barRich.labelY < 260);

  const donutRich = donutChartGeometry(layer("graphic", "Dona rica", {
    style: "donutChart", width: 360, height: 280, color: "#7a5280",
    design: {
      chartValues: [44, 24, 18, 14],
      chartColors: ["#bc91be", "#634161", "#74814e", "#d66250"],
      chartLabels: ["Lavanda", "Ciruela", "Salvia", "Coral"],
      chartShowValues: true,
      chartHighlightIndex: 0,
      chartLabelColor: "#1d2d26",
    },
  }));
  assert.deepEqual(donutRich.slices.map((s) => s.color), ["#bc91be", "#634161", "#74814e", "#d66250"]);
  assert.equal(donutRich.slices[0].highlighted, true);
  assert.ok(Math.hypot(donutRich.slices[0].offsetX, donutRich.slices[0].offsetY) > 0);
  assert.equal(donutRich.slices[0].outsideText, "Lavanda 44%");

  const donutValuesOnly = donutChartGeometry(layer("graphic", "Dona valores", {
    style: "donutChart", width: 260, height: 260, color: "#7a5280",
    design: {
      chartValues: [60, 40],
      chartColors: ["#14111c", "#f6f1e9"],
      chartShowValues: true,
    },
  }));
  assert.equal(donutValuesOnly.slices[0].insideText, "60%");
  assert.equal(donutValuesOnly.slices[0].insideColor, "#ffffff");
  assert.equal(donutValuesOnly.slices[1].insideText, "40%");
  assert.equal(donutValuesOnly.slices[1].insideColor, "#0f172a");

  const sparkRich = sparklineGeometry(layer("graphic", "Tendencia rica", {
    style: "sparkline", width: 420, height: 220, color: "#5a7a52",
    design: {
      chartValues: [12, 35, 28, 64],
      chartColors: ["#5a7a52", "#7a5280", "#d66250", "#1d2d26"],
      chartLabels: ["T1", "T2", "T3", "T4"],
      chartShowValues: true,
    },
  }));
  assert.deepEqual(sparkRich.points.map((p) => p.solidColor), ["#5a7a52", "#7a5280", "#d66250", "#1d2d26"]);
  assert.deepEqual(sparkRich.points.map((p) => p.label), ["T1", "T2", "T3", "T4"]);
  assert.deepEqual(sparkRich.points.map((p) => p.valueText), ["12", "35", "28", "64"]);

  // 4. Acuerdo de paleta vigila chartColors y chartLabelColor, y patchBadgeDesign los limpia al salir de gráfica.
  const chartDoc = blank("Paleta gráfica", 800, 600, "#ffffff");
  chartDoc.palette = { colors: ["#ffffff", "#1d2d26", "#7a5280"], fonts: ["Montserrat"] };
  chartDoc.layers.push(layer("graphic", "Dona paleta", {
    style: "donutChart", width: 240, height: 240, color: "#7a5280",
    design: {
      chartValues: [50, 50],
      chartColors: ["#7a5280", "#00ff00"],
      chartShowValues: true,
      chartLabelColor: "#1d2d26",
    },
  }));
  const chartPaletteWarnings = paletteWarnings(chartDoc);
  assert.equal(chartPaletteWarnings.some((w) => w.code === "PALETTE_COLOR" && w.value === "#00ff00"), true);

  const cleared = patchBadgeDesign(chartDoc.layers[1], { style: "circle" });
  assert.equal(cleared?.chartColors, undefined);
  assert.equal(cleared?.chartLabels, undefined);
  assert.equal(cleared?.chartShowValues, undefined);
  assert.equal(cleared?.chartLabelColor, undefined);

  // 5. Viñeteado y marcos creativos (photoStamp, photoTorn, photoBlob).
  const photo = layer("photo", "Flor", {
    width: 300, height: 360, style: "photoStamp",
    design: { photoVignette: 0.65, blur: 6 },
  });
  assert.equal(acceptsPhotoVignette(photo), true);
  assert.equal(acceptsPhotoVignette(layer("text", "Txt")), false);
  assert.deepEqual(photoVignetteProps(photo), { strength: 0.65 });
  assert.equal(photoVignetteProps(layer("photo", "Sin viñeta", { design: { photoVignette: 0 } })), null);
  assert.equal(photoUsesFramedBlur(layer("photo", "Blur + viñeta", { fit: "contain", design: { blur: 8, photoVignette: 0.4 } })), true);

  for (const frameStyle of ["photoStamp", "photoTorn", "photoBlob"] as const) {
    const clip = photoFrameClip(layer("photo", frameStyle, { width: 240, height: 300, style: frameStyle }));
    assert.ok(clip, `photoFrameClip debía devolver un trazado para ${frameStyle}`);
    let ops = 0;
    const fakeCtx = {
      moveTo: () => { ops += 1; },
      lineTo: () => { ops += 1; },
      bezierCurveTo: () => { ops += 1; },
      arc: () => { ops += 1; },
      closePath: () => { ops += 1; },
    };
    clip(fakeCtx as unknown as Parameters<NonNullable<typeof clip>>[0]);
    assert.ok(ops >= 5, `Se esperaban varios trazos en ${frameStyle}, llegaron ${ops}`);
  }

  // 6. normalizeRecipe traduce cadenas para chartColors/chartLabels y porcentajes en photoVignette.
  const normalized = normalizeRecipe({
    name: "Normaliza mejoras",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      {
        op: "add", kind: "graphic", name: "Barras",
        set: {
          style: "barChart",
          chartValues: "20, 40, 80",
          chartColors: "#bc91be, #634161, #74814e",
          chartLabels: "Uno, Dos, Tres",
          chartShowValues: true,
        },
      },
      {
        op: "add", kind: "photo", name: "Foto",
        set: { assetId: "studio-taza-cafe", style: "photoStamp", photoVignette: "55%" },
      },
    ],
  }) as { changes: Array<{ set: { design?: Record<string, unknown> } }> };
  assert.deepEqual(normalized.changes[0].set.design?.chartColors, ["#bc91be", "#634161", "#74814e"]);
  assert.deepEqual(normalized.changes[0].set.design?.chartLabels, ["Uno", "Dos", "Tres"]);
  assert.equal(normalized.changes[0].set.design?.chartShowValues, true);
  assert.equal(normalized.changes[1].set.design?.photoVignette, 0.55);
});

test("bloque 2 mejoras: borde degradado (badgeBorderEndColor), 4 trazos hechos a mano y sombra desplazada en texto", () => {
  // 1. Contrato v1 expone los 4 trazos a mano, badgeBorderEndColor y los intervalos de desplazamiento de sombra de texto.
  const contract = documentContract();
  for (const style of handDrawnGraphicStyles) {
    assert.ok(contract.styles.includes(style), `Falta el estilo ${style} en el contrato`);
    assert.equal(isHandDrawnGraphicStyle(style), true);
    assert.ok(graphics[style], `Falta la definición de ${style} en graphics`);
  }
  assert.ok(contract.design.colors.includes("badgeBorderEndColor"));
  assert.deepEqual(contract.design.intervals.textShadowOffsetX, [-80, 80]);
  assert.deepEqual(contract.design.intervals.textShadowOffsetY, [-80, 80]);

  // 2. Borde degradado: cálculo de extremos, propiedades Konva, paleta y limpieza al cambiar de forma.
  const card = layer("graphic", "Tarjeta vidrio", {
    style: "plain", width: 400, height: 200, color: "#1e1229", ink: "#ffffff",
    design: { badgeBorderWidth: 3, badgeBorderColor: "#ffffff", badgeBorderEndColor: "#f0c27b" },
  });
  assert.equal(hasBorderGradient(card), true);
  assert.equal(borderGradientAngleOf(card), 45);
  const endpoints = strokeLinearGradientEndpoints(400, 200, 90);
  assert.ok(endpoints.end.y > endpoints.start.y);
  const paint = borderStrokePaintProps(card, 400, 200);
  assert.deepEqual(paint.strokeLinearGradientColorStops, [0, "#ffffff", 1, "#f0c27b"]);
  assert.equal(paint.stroke, undefined);

  const solidCard = layer("graphic", "Tarjeta sólida", {
    style: "plain", width: 400, height: 200, color: "#1e1229", ink: "#ffffff",
    design: { badgeBorderWidth: 3, badgeBorderColor: "#ffffff" },
  });
  assert.equal(hasBorderGradient(solidCard), false);
  assert.deepEqual(borderStrokePaintProps(solidCard, 400, 200), { stroke: "#ffffff" });

  const borderDoc = blank("Paleta borde degradado", 800, 600, "#1e1229");
  borderDoc.palette = { colors: ["#1e1229", "#ffffff"], fonts: ["Arial"] };
  borderDoc.layers.push({ ...card, design: { ...card.design, badgeBorderEndColor: "#00ff00" } });
  assert.equal(
    paletteWarnings(borderDoc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#00ff00"),
    true,
  );
  const clearedBorder = patchBadgeDesign(card, { style: "ruleLine" });
  assert.equal(clearedBorder?.badgeBorderEndColor, undefined);

  // 3. Trazos hechos a mano: admiten espejo, degradado, borde y handCircle ofrece contentBox seguro.
  const handCircle = layer("graphic", "Círculo mano", { style: "handCircle", x: 100, y: 120, width: 200, height: 100 });
  const circleContent = layerContentBounds(handCircle);
  assert.ok(circleContent && circleContent.width > 120 && circleContent.height > 45);
  assert.equal(acceptsLayerFlip(handCircle), true);
  assert.equal(acceptsBadgeBorder(handCircle), true);
  assert.equal(acceptsBadgeGradient(handCircle), true);
  assert.ok(shapeNotes.handArrow && shapeNotes.handCircle && shapeNotes.handBracket);

  // 4. Sombra desplazada de texto: respeta offsets explícitos, conserva defaults, escala con resizeCanvas y normaliza "px".
  const softDefault = defaultTextShadowOffset({ textShadowOpacity: 0.6 }, 80);
  assert.equal(softDefault.x, 0);
  assert.ok(softDefault.y > 0);
  const customFx = textEffects({
    textShadowOpacity: 0.85,
    textShadowColor: "#d66250",
    shadowStyle: "hard",
    textShadowOffsetX: -12,
    textShadowOffsetY: 18,
  }, 80);
  assert.equal(customFx.shadowOffsetX, -12);
  assert.equal(customFx.shadowOffsetY, 18);
  assert.equal(customFx.shadowBlur, 0);

  const scaled = scaledLayerDesign({ textShadowOffsetX: -12, textShadowOffsetY: 18 }, 0.5);
  assert.equal(scaled?.textShadowOffsetX, -6);
  assert.equal(scaled?.textShadowOffsetY, 9);

  const normalized = normalizeRecipe({
    name: "Normaliza bloque 2",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      {
        op: "add", kind: "text", name: "Titular",
        set: { text: "HOLA", textShadowOpacity: 0.8, textShadowOffsetX: "-8px", textShadowOffsetY: "12px" },
      },
      {
        op: "add", kind: "graphic", name: "Vidrio",
        set: { style: "plain", badgeBorderWidth: 3, badgeBorderColor: "#ffffff", badgeBorderEndColor: "#f0c27b" },
      },
    ],
  }) as { changes: Array<{ set: { design?: Record<string, unknown> } }> };
  assert.equal(normalized.changes[0].set.design?.textShadowOffsetX, -8);
  assert.equal(normalized.changes[0].set.design?.textShadowOffsetY, 12);
  assert.equal(normalized.changes[1].set.design?.badgeBorderEndColor, "#f0c27b");

  // 5. Cambiar un logo tipográfico con sombra desplazada a logo de imagen limpia los offsets para mantener el documento válido.
  const typoLogo = layer("logo", "Marca", {
    style: "wordmark",
    design: { textShadowOpacity: 0.7, textShadowOffsetX: 10, textShadowOffsetY: -6 },
  });
  const strippedLogoDesign = patchBadgeDesign(typoLogo, { style: "plain", assetId: null });
  assert.equal(strippedLogoDesign?.textShadowOffsetX, undefined);
  assert.equal(strippedLogoDesign?.textShadowOffsetY, undefined);
  assert.equal(strippedLogoDesign?.textShadowOpacity, 0.7);
  // Si la capa no tenía offsets que limpiar, patchBadgeDesign devuelve undefined sin tocar el diseño previo.
  const untouchedLogo = layer("logo", "Marca simple", { style: "wordmark", design: { textShadowOpacity: 0.5 } });
  assert.equal(patchBadgeDesign(untouchedLogo, { style: "plain", assetId: null }), undefined);
});

test("bloque 3 mejoras: sello circular textRing, fondo backgroundAurora y estrellas ratingStars", () => {
  // 1. Contrato v1 incluye los tres nuevos estilos y notas compactas dentro del presupuesto.
  const contract = documentContract();
  assert.ok(contract.styles.includes("textRing"));
  assert.ok(contract.styles.includes("backgroundAurora"));
  assert.ok(contract.styles.includes("ratingStars"));
  assert.equal(isTextRingStyle("textRing"), true);
  assert.equal(isAuroraStyle("backgroundAurora"), true);
  assert.equal(isRatingStarsStyle("ratingStars"), true);
  assert.ok(graphics.ratingStars);
  assert.ok(shapeNotes.ratingStars);

  // 2. Sello tipográfico circular textRing: ángulo inicial, detección curva y contentBox central.
  const ring = layer("text", "Sello 360", {
    style: "textRing",
    x: 100,
    y: 120,
    width: 300,
    height: 300,
    fontSize: 28,
    text: "★ HECHO A MANO · EDICIÓN 2026 ·",
    design: { angle: -30 },
  });
  assert.equal(isTextRing(ring), true);
  assert.equal(hasCurvedText(ring), true);
  assert.equal(textRingStartAngle(ring.design), 330);
  const ringContent = layerContentBounds(ring);
  assert.ok(ringContent && ringContent.width > 120 && ringContent.height > 120);
  // Centrado dentro de la caja 100..400, 120..420.
  assert.ok(Math.abs((ringContent.x + ringContent.width / 2) - 250) < 1);
  assert.ok(Math.abs((ringContent.y + ringContent.height / 2) - 270) < 1);

  // 3. Fondo backgroundAurora: 4 halos deterministas, rotación por angle, difusión por balance y revisión de paleta.
  const aurora = layer("background", "Fondo aurora", {
    style: "backgroundAurora",
    width: 1080,
    height: 1350,
    color: "#120c22",
    design: { middleColor: "#a855f7", endColor: "#f472b6", angle: 90, balance: 70 },
  });
  const geoA = auroraBackgroundGeometry(aurora);
  assert.equal(geoA.halos.length, 4);
  assert.equal(geoA.angle, 90);
  assert.equal(geoA.balance, 70);
  const geoDefault = auroraBackgroundGeometry(layer("background", "Aurora base", { style: "backgroundAurora", width: 800, height: 800, color: "#0f172a" }));
  assert.equal(geoDefault.angle, defaultAuroraAngle);
  assert.equal(geoDefault.balance, defaultAuroraBalance);
  const auroraDoc = blank("Paleta aurora", 800, 600, "#120c22");
  auroraDoc.palette = { colors: ["#120c22", "#f472b6"], fonts: ["Arial"] };
  auroraDoc.layers[0] = aurora;
  assert.equal(
    paletteWarnings(auroraDoc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#a855f7"),
    true,
  );

  // 4. Estrellas paramétricas ratingStars: fracciones exactas con medias estrellas, conversión bidireccional, paleta y sin backdropBlur.
  assert.equal(ratingValueFromProgress(90, 5), 4.5);
  assert.equal(progressFromRatingValue(4.5, 5), 90);
  assert.equal(progressFromRatingValue(3.5, 5), 70);
  const stars = layer("graphic", "Reseña", {
    style: "ratingStars",
    x: 0,
    y: 0,
    width: 340,
    height: 60,
    color: "#fbbf24",
    design: { segments: 5, progress: 70, trackColor: "#334155" },
  });
  const starsGeo = ratingStarsGeometry(stars);
  assert.equal(starsGeo.segments, 5);
  assert.equal(starsGeo.rating, 3.5);
  assert.deepEqual(starsGeo.stars.map((s) => Number(s.fraction.toFixed(2))), [1, 1, 1, 0.5, 0]);
  assert.equal(acceptsBackdropBlur(stars), false);
  const starsDoc = blank("Paleta estrellas", 800, 600, "#ffffff");
  starsDoc.palette = { colors: ["#ffffff", "#fbbf24"], fonts: ["Arial"] };
  starsDoc.layers.push(stars);
  assert.equal(
    paletteWarnings(starsDoc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#334155"),
    true,
  );

  // 5. coveredTextWarnings usa las cajas de glifos en palabras curvas para evitar falsos positivos con el centro del anillo.
  const curvedLayers = [
    {
      index: 1,
      name: "Sello 360",
      bounds: { x: 0, y: 0, width: 320, height: 320 },
      text: { words: [{ index: 0, x: 180, y: 20, width: 120, height: 120 }] },
    },
    {
      index: 2,
      name: "Centro sello",
      bounds: { x: 110, y: 110, width: 100, height: 100 },
    },
  ];
  const glyphMap = new Map([
    // Glifos reales sobre el arco exterior (lejos del cuadrado central 110..210).
    ["1:0", [{ x: 240, y: 24, width: 22, height: 24 }, { x: 274, y: 60, width: 22, height: 24 }]],
  ]);
  assert.deepEqual(coveredTextWarnings(curvedLayers, new Map(), glyphMap), []);
  // Si una capa sí pisa un glifo real del arco, sigue avisando TEXT_COVERED.
  const overlappingCenter = [
    curvedLayers[0],
    { index: 2, name: "Tapa real", bounds: { x: 230, y: 20, width: 50, height: 50 } },
  ];
  assert.equal(coveredTextWarnings(overlappingCenter, new Map(), glyphMap).length, 1);
});

test("bloque 4 mejoras: código QR vectorial nativo, marcos photoPolaroid/photoFilm y extrusión 3D en texto", () => {
  // 1. Contrato v1 incluye qrCode, photoPolaroid, photoFilm y design.textExtrude.
  const contract = documentContract();
  assert.ok(contract.styles.includes("qrCode"));
  assert.ok(contract.styles.includes("photoPolaroid"));
  assert.ok(contract.styles.includes("photoFilm"));
  assert.ok(contract.design.booleans.includes("textExtrude"));
  assert.equal(isQrCodeStyle("qrCode"), true);
  assert.equal(isDecorativePhotoFrame("photoPolaroid"), true);
  assert.equal(isDecorativePhotoFrame("photoFilm"), true);
  assert.ok(graphics.qrCode);
  assert.ok(shapeNotes.qrCode);

  // 2. Codificador ISO/IEC 18004 puro: versión 1 (21×21), versión 7+ (45×45), patrones de búsqueda/sincronización y UTF-8.
  const shortQr = encodeQrMatrix("https://qroma.studio");
  assert.equal(shortQr.version, 2);
  assert.equal(shortQr.size, 25);
  assert.equal(shortQr.truncated, false);
  // Verifica el patrón de búsqueda 7×7 en la esquina superior izquierda (borde oscuro, anillo claro, núcleo 3×3 oscuro).
  assert.equal(shortQr.modules[0][0], true);
  assert.equal(shortQr.modules[1][1], false);
  assert.equal(shortQr.modules[3][3], true);
  // Módulo oscuro fijo (size - 8, 8) y separador claro en (7, 0..7).
  assert.equal(shortQr.modules[shortQr.size - 8][8], true);
  assert.equal(shortQr.modules[7][0], false);
  // Patrón de sincronización alternante en fila 6 y columna 6.
  for (let i = 8; i < shortQr.size - 8; i += 1) {
    assert.equal(shortQr.modules[6][i], i % 2 === 0);
    assert.equal(shortQr.modules[i][6], i % 2 === 0);
  }
  const tinyQr = encodeQrMatrix("HI");
  assert.equal(tinyQr.version, 1);
  assert.equal(tinyQr.size, 21);
  const longText = "https://qroma.studio/catalogo/" + "a".repeat(120);
  const v7Qr = encodeQrMatrix(longText);
  assert.ok(v7Qr.version >= 7 && v7Qr.size >= 45);
  const utf8Qr = encodeQrMatrix("https://qroma.studio/café-ñ");
  assert.equal(utf8Qr.truncated, false);
  // Al superar QR_MAX_BYTES acorta en frontera UTF-8 sin romper y marca truncated: true.
  const overQr = encodeQrMatrix("é".repeat(150));
  assert.equal(overQr.truncated, true);
  assert.ok(overQr.byteLength <= QR_MAX_BYTES);

  // 3. Geometría, capacidades y auditoría de escaneabilidad del QR (`measureQrCode`, paleta, sin flip/backdropBlur).
  const qrLayer = layer("graphic", "QR contacto", {
    style: "qrCode",
    x: 80,
    y: 80,
    width: 240,
    height: 240,
    color: "#111827",
    text: "https://qroma.studio/menu",
    design: { trackColor: "#ffffff", frameCut: 10 },
  });
  const qrGeom = qrCodeGeometry(qrLayer);
  assert.ok(qrGeom.modulePx > 6);
  assert.equal(acceptsLayerFlip(qrLayer), false);
  assert.equal(acceptsBadgeBorder(qrLayer), true);
  assert.equal(acceptsBackdropBlur(qrLayer), false);
  const okAudit = measureQrCode(qrLayer, 1)!;
  assert.equal(okAudit.qr.scannable, true);
  assert.equal(okAudit.warnings.length, 0);
  assert.ok(okAudit.qr.contrastRatio > 15);

  // Contraste invertido (módulos claros sobre fondo oscuro) y tamaño diminuto disparan avisos claros.
  const badQr = layer("graphic", "QR malo", {
    style: "qrCode",
    width: 40,
    height: 40,
    color: "#ffffff",
    text: "https://qroma.studio/promo-larga-de-prueba",
    design: { trackColor: "#111827" },
  });
  const badAudit = measureQrCode(badQr, 2)!;
  assert.equal(badAudit.qr.scannable, false);
  assert.ok(badAudit.warnings.some((w) => w.code === "QR_LOW_CONTRAST" && w.inverted));
  assert.ok(badAudit.warnings.some((w) => w.code === "QR_TOO_SMALL"));

  // Paleta vigila también design.trackColor del QR.
  const qrDoc = blank("Paleta QR", 800, 800, "#111827");
  qrDoc.palette = { colors: ["#111827", "#f59e0b"], fonts: ["Arial"] };
  qrDoc.layers.push({ ...qrLayer, design: { trackColor: "#dbeafe" } });
  assert.equal(paletteWarnings(qrDoc).some((w) => w.code === "PALETTE_COLOR" && w.value === "#dbeafe"), true);

  // 4. Marcos fotográficos photoPolaroid (ventana + barbilla + contentZones) y photoFilm (perforaciones orientables).
  const polaroidLayout = decorativePhotoLayout("photoPolaroid", 400, 500);
  assert.ok(polaroidLayout.window.x > 0 && polaroidLayout.window.width < 360);
  assert.ok(polaroidLayout.caption && polaroidLayout.caption.y > polaroidLayout.window.y + polaroidLayout.window.height);
  const polaroidLayer = layer("photo", "Recuerdo", {
    style: "photoPolaroid", x: 100, y: 120, width: 400, height: 500, assetId: "studio-taza-cafe", fit: "cover",
  });
  const polaroidZones = layerContentZones(polaroidLayer);
  assert.ok(polaroidZones?.window && polaroidZones?.caption);
  assert.ok(polaroidZones.caption.y > polaroidZones.window.y + polaroidZones.window.height);
  assert.deepEqual(contentZoneOptionsFor(polaroidLayer).map((o) => o.id), ["window", "caption"]);
  // measurePhotoMetrics usa la ventana interior real del Polaroid (menor que 400 px), no la caja exterior.
  const polaroidMetrics = measurePhotoMetrics(polaroidLayer, { width: 800, height: 800 })!;
  assert.equal(
    polaroidMetrics.renderedWidth,
    Number(Math.max(polaroidLayout.window.width, polaroidLayout.window.height).toFixed(2)),
  );
  assert.ok(polaroidMetrics.renderedWidth < 400);

  const filmPortrait = decorativePhotoLayout("photoFilm", 360, 500);
  assert.equal(filmPortrait.filmOrientation, "sides");
  assert.ok((filmPortrait.sprockets?.length ?? 0) >= 8);
  const filmLandscape = decorativePhotoLayout("photoFilm", 640, 360);
  assert.equal(filmLandscape.filmOrientation, "edges");
  assert.ok((filmLandscape.sprockets?.length ?? 0) >= 8);

  // 5. Extrusión 3D larga en texto: plan de pasos, desplazamiento por defecto, limpieza al cambiar logo y normalización.
  assert.equal(isTextExtruded({ textExtrude: true, textShadowOpacity: 0 }), false);
  assert.equal(isTextExtruded({ textExtrude: true, textShadowOpacity: 0.9 }), true);
  const defaultOffset = defaultTextShadowOffset({ textExtrude: true }, 100);
  assert.equal(defaultOffset.x, 11);
  assert.equal(defaultOffset.y, 11);
  const plan = textExtrusionPlan({
    textExtrude: true, textShadowOpacity: 0.85, textShadowColor: "#e11d48", textShadowOffsetX: 16, textShadowOffsetY: 12,
  }, 96)!;
  assert.equal(plan.steps.length, 20);
  assert.equal(plan.color, "#e11d48");
  assert.deepEqual(plan.steps[0], { x: 16, y: 12 });
  assert.ok(Math.abs(plan.steps[plan.steps.length - 1].x - 0.8) < 0.01);
  const strippedEffects = textEffectsWithoutShadow(textEffects({ textShadowOpacity: 1, textOutlineWidth: 4 }, 80));
  assert.equal("shadowOpacity" in strippedEffects, false);
  assert.equal(strippedEffects.strokeWidth, 4);

  // Cambiar logo tipográfico con extrusión a imagen limpia textExtrude.
  const extrudeLogo = layer("logo", "Logo 3D", {
    style: "wordmark",
    design: { textShadowOpacity: 1, textExtrude: true, textShadowOffsetX: 12, textShadowOffsetY: 12 },
  });
  const cleanedLogo = patchBadgeDesign(extrudeLogo, { style: "plain", assetId: null });
  assert.equal(cleanedLogo?.textExtrude, undefined);
  assert.equal(cleanedLogo?.textShadowOffsetX, undefined);

  // normalizeRecipe pliega textExtrude dentro de design.
  const normExtrude = normalizeRecipe({
    name: "Extrusión",
    base: { type: "blank", width: 800, height: 800 },
    changes: [
      { op: "add", kind: "text", name: "T", set: { text: "3D", textShadowOpacity: 1, textExtrude: true, textShadowOffsetX: 12 } },
    ],
  }) as { changes: Array<{ set: { design?: Record<string, unknown> } }> };
  assert.equal(normExtrude.changes[0].set.design?.textExtrude, true);
  assert.equal(normExtrude.changes[0].set.design?.textShadowOffsetX, 12);
});

test("QR personalizado: nivel H automático con logo central, estilos rounded/dots y empaquetado de assets", () => {
  // 1. Contrato v1 publica los nuevos enums y límites de logo y estilo de módulos.
  const contract = documentContract();
  assert.deepEqual(contract.design.qrDotStyle, ["square", "rounded", "dots"]);
  assert.deepEqual(contract.design.qrLogoShape, ["rounded", "circle"]);
  assert.deepEqual(contract.design.qrLogoFit, ["contain", "cover"]);
  assert.deepEqual(contract.design.intervals.qrLogoSize, [12, 28]);
  assert.ok(contract.design.colors.includes("qrLogoAssetId"));

  // 2. Verifica que el total de codewords (datos + EC) en nivel H coincida exactamente con nivel M en versiones 1 a 10.
  for (let i = 0; i < 10; i += 1) {
    const m = VERSION_SPECS_M[i];
    const h = VERSION_SPECS_H[i];
    const totalM = m.g1Blocks * (m.g1Data + m.ecPerBlock) + m.g2Blocks * (m.g2Data + m.ecPerBlock);
    const totalH = h.g1Blocks * (h.g1Data + h.ecPerBlock) + h.g2Blocks * (h.g2Data + h.ecPerBlock);
    assert.equal(totalH, totalM, `Total de codewords distinto en versión ${m.version}`);
  }

  // 3. Nivel H automático con qrLogoAssetId, truncamiento en QR_MAX_BYTES_H y protección de patrones de búsqueda.
  const matrixH = encodeQrMatrix("https://qroma.studio/café", { ecLevel: "H" });
  assert.equal(matrixH.ecLevel, "H");
  assert.equal(matrixH.truncated, false);
  const overH = encodeQrMatrix("a".repeat(QR_MAX_BYTES_H + 30), { ecLevel: "H" });
  assert.equal(overH.ecLevel, "H");
  assert.equal(overH.truncated, true);
  assert.equal(overH.byteLength, QR_MAX_BYTES_H);

  const logoQr = layer("graphic", "QR marca", {
    style: "qrCode",
    x: 100,
    y: 100,
    width: 300,
    height: 300,
    color: "#111827",
    text: "https://qroma.studio",
    design: {
      trackColor: "#ffffff",
      qrDotStyle: "dots",
      qrLogoAssetId: "studio-taza-cafe",
      qrLogoShape: "circle",
      qrLogoSize: 22,
    },
  });
  const geom = qrCodeGeometry(logoQr);
  assert.equal(geom.ecLevel, "H");
  assert.equal(geom.dotStyle, "dots");
  assert.ok(geom.logo && geom.logo.clearedModules > 0 && !geom.logo.exceedsSafeSize);
  // Los 3 patrones de búsqueda 7×7 nunca deben despejarse.
  assert.equal(isModuleInLogoHole(0, 0, geom.matrix.size, geom.originX, geom.originY, geom.modulePx, geom.logo), false);
  assert.equal(isModuleInLogoHole(3, geom.matrix.size - 4, geom.matrix.size, geom.originX, geom.originY, geom.modulePx, geom.logo), false);
  assert.equal(isModuleInLogoHole(geom.matrix.size - 4, 3, geom.matrix.size, geom.originX, geom.originY, geom.modulePx, geom.logo), false);

  const auditOk = measureQrCode(logoQr, 1)!;
  assert.equal(auditOk.qr.ecLevel, "H");
  assert.equal(auditOk.qr.dotStyle, "dots");
  assert.equal(auditOk.qr.logo?.shape, "circle");
  assert.equal(auditOk.qr.logo?.fit, "contain");
  assert.equal(auditOk.qr.scannable, true);

  // qrLogoDrawBox: contain conserva toda la foto dentro del respiro interior; cover llena toda la ventana.
  const containBox = qrLogoDrawBox(576, 1024, geom.logo!);
  assert.ok(containBox.width < containBox.height);
  assert.ok(containBox.height <= geom.logo!.logoSize + 0.01);
  const coverQr = { ...logoQr, design: { ...logoQr.design, qrLogoFit: "cover" as const } };
  const coverGeom = qrCodeGeometry(coverQr);
  const coverBox = qrLogoDrawBox(576, 1024, coverGeom.logo!);
  assert.equal(Math.round(coverBox.width * 100), Math.round(coverGeom.logo!.holeSize * 100));
  assert.ok(coverBox.height > coverGeom.logo!.holeSize);
  assert.equal(measureQrCode(coverQr, 1)!.qr.logo?.fit, "cover");

  // Logo > 24 % dispara QR_LOGO_TOO_LARGE y marca scannable: false.
  const largeLogoQr = { ...logoQr, design: { ...logoQr.design, qrLogoSize: 27 } };
  const auditLarge = measureQrCode(largeLogoQr, 1)!;
  assert.equal(auditLarge.qr.scannable, false);
  assert.ok(auditLarge.warnings.some((w) => w.code === "QR_LOGO_TOO_LARGE"));

  // 4. Empaquetado (.qroma): assetIds incluye design.qrLogoAssetId y remapLayerAssetRefs actualiza su clave.
  const doc = blank("Doc QR logo", 800, 800, "#ffffff");
  doc.layers.push(logoQr);
  assert.deepEqual(assetIds(doc), ["studio-taza-cafe"]);
  const remapped = remapLayerAssetRefs(logoQr, new Map([["studio-taza-cafe", "nuevo-id-logo"]]));
  assert.equal(remapped.design?.qrLogoAssetId, "nuevo-id-logo");

  // 5. Cambiar qrCode a otro estilo gráfico limpia qrDotStyle y qrLogo*.
  const stripped = patchBadgeDesign(logoQr, { style: "plain" });
  assert.equal(stripped?.qrDotStyle, undefined);
  assert.equal(stripped?.qrLogoAssetId, undefined);
  assert.equal(stripped?.qrLogoShape, undefined);
  assert.equal(stripped?.qrLogoFit, undefined);
  assert.equal(stripped?.qrLogoSize, undefined);

  // 6. normalizeRecipe traduce alias en español para estilo de módulos y forma/tamaño del logo.
  const norm = normalizeRecipe({
    name: "QR personalizado",
    base: { type: "blank", width: 800, height: 800 },
    changes: [{
      op: "add",
      kind: "graphic",
      name: "QR",
      set: {
        style: "qrCode",
        text: "https://qroma.studio",
        qrDotStyle: "puntos",
        qrLogoShape: "circular",
        qrLogoFit: "llenar",
        qrLogoSize: "20%",
      },
    }],
  }) as { changes: Array<{ set: { design?: Record<string, unknown> } }> };
  assert.equal(norm.changes[0].set.design?.qrDotStyle, "dots");
  assert.equal(norm.changes[0].set.design?.qrLogoShape, "circle");
  assert.equal(norm.changes[0].set.design?.qrLogoFit, "cover");
  assert.equal(norm.changes[0].set.design?.qrLogoSize, 20);
});

test("resolveKind reconoce style qrCode aunque lleve text y omite kind", () => {
  // Sin kind (o con type erróneo), un estilo exclusivo como qrCode debe resolverse como graphic y no como text.
  const qrNorm = normalizeRecipe({
    name: "QR sin kind",
    base: { type: "blank", width: 600, height: 600 },
    changes: [{
      op: "add",
      name: "QR directo",
      set: {
        style: "qrCode",
        text: "https://qroma.studio/directo",
        qrDotStyle: "dots",
      },
    }],
  }) as { changes: Array<{ kind: string; set: { design?: Record<string, unknown> } }> };
  assert.equal(qrNorm.changes[0].kind, "graphic");
  assert.equal(qrNorm.changes[0].set.design?.qrDotStyle, "dots");

  // Una capa de texto normal (sin estilo exclusivo) sigue infiriéndose como text.
  const textNorm = normalizeRecipe({
    name: "Texto sin kind",
    base: { type: "blank", width: 600, height: 600 },
    changes: [{
      op: "add",
      name: "Titular",
      set: { text: "Hola mundo" },
    }],
  }) as { changes: Array<{ kind: string }> };
  assert.equal(textNorm.changes[0].kind, "text");
});

test("Decodificación real ISO/IEC 18004: recupera M y H (versiones 1..10) incluso con hueco de logo al 24 %", () => {
  // 1. Verifica todas las versiones 1..10 tanto en nivel M como en nivel H (UTF-8 con acentos).
  const samples = [
    "https://qroma.studio",
    "https://qroma.studio/café/otoño",
    "https://qroma.studio/catalogo?coleccion=botanica&edicion=2026&origen=qr-nativo",
    "https://qroma.studio/" + "x".repeat(95),
  ];
  for (const text of samples) {
    for (const ecLevel of ["M", "H"] as const) {
      const encoded = encodeQrMatrix(text, { ecLevel });
      const decoded = decodeQrMatrix(encoded.modules);
      assert.equal(decoded.text, text);
      assert.equal(decoded.ecLevel, ecLevel);
      assert.equal(decoded.version, encoded.version);
      assert.equal(decoded.correctedCodewords, 0);
    }
  }
  // Carga máxima nivel M (213 bytes) y nivel H (119 bytes).
  const maxM = "M".repeat(QR_MAX_BYTES);
  assert.equal(decodeQrMatrix(encodeQrMatrix(maxM, { ecLevel: "M" }).modules).text, maxM);
  const maxH = "H".repeat(QR_MAX_BYTES_H);
  assert.equal(decodeQrMatrix(encodeQrMatrix(maxH, { ecLevel: "H" }).modules).text, maxH);

  // 2. Simula el hueco real del logo central (módulos puestos en blanco) en 22 % y 24 % (rounded y circle).
  for (const shape of ["rounded", "circle"] as const) {
    for (const sizePercent of [22, 24] as const) {
      const qrLayer = layer("graphic", "QR prueba RS", {
        style: "qrCode",
        width: 300,
        height: 300,
        color: "#111827",
        text: "https://casamalva.mx/otono",
        design: {
          trackColor: "#ffffff",
          qrDotStyle: "dots",
          qrLogoAssetId: "studio-sello-lacre",
          qrLogoShape: shape,
          qrLogoSize: sizePercent,
        },
      });
      const geom = qrCodeGeometry(qrLayer);
      const damaged = geom.matrix.modules.map((row, r) =>
        row.map((dark, c) =>
          isModuleInLogoHole(r, c, geom.matrix.size, geom.originX, geom.originY, geom.modulePx, geom.logo)
            ? false
            : dark,
        ),
      );
      const decoded = decodeQrMatrix(damaged);
      assert.equal(decoded.text, "https://casamalva.mx/otono");
      assert.equal(decoded.ecLevel, "H");
      assert.ok(decoded.correctedCodewords > 0, `Debe haber reconstruido codewords con logo ${shape} ${sizePercent}%`);
    }
  }
});
