import { isArcStyle } from "./arcGeometry";
import { defaultGradientEnd, gradientAngleOf } from "./designs";
import { acceptsBackdropBlur } from "./backdropBlur";
import { acceptsBadgeBorder, isBorderedGraphicStyle } from "./badgeBorder";
import { acceptsContainerPadding } from "./badgeLayout";
import { acceptsCardAccentBar } from "./cardAccentBar";
import { acceptsCornerRadius } from "./cornerRadius";
import { acceptsBubbleTail, isBubbleStyle } from "./bubbleGeometry";
import { firstChartDesignField, stripChartDesignFields } from "./chartExtras";
import { acceptsChartAxisTitles } from "./chartAxisTitles";
import { acceptsChartFootnote } from "./chartFootnote";
import { isChartStyle } from "./chartGeometry";
import { acceptsLayerFlip } from "./layerFlip";
import type { LayerData } from "./model";
import { acceptsPhotoFramePaper, acceptsPhotoWindowColor } from "./photoFramePaper";
import { isQrCodeStyle } from "./qrCodeGeometry";
import { isTableStyle } from "./tableGeometry";
import { isPlainGraphicRect } from "./rectDesign";
import { acceptsLineDash } from "./ruleLineGeometry";
import { acceptsShapeBlur } from "./shapeBlur";
import { acceptsTextShadowOffsets } from "./textEffects";
import { acceptsTextGradient } from "./textGradient";
import { isTextRing } from "./textRing";

// Estos dos distintivos tienen un contorno simple que puede pintar el degradado completo.
export const badgeGradientStyles = ["plain", "badgeSquare"] as const satisfies readonly LayerData["style"][];

/**
 * Identifica las capas sin imagen que admiten relleno degradado lineal de dos colores:
 * distintivos (`plain`, `badgeSquare`) y formas vectoriales rellenas (tarjetas `plain`, globos,
 * formas geométricas/editoriales, stickers de reacción, íconos de infografía, barras de progreso y arcos).
 */
export function acceptsBadgeGradient(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  if (item.assetId) return false;
  if (item.kind === "badge") return badgeGradientStyles.some((style) => style === item.style);
  if (item.kind === "graphic") {
    if (isTableStyle(item.style)) return false;
    return isPlainGraphicRect(item)
      || isBubbleStyle(item.style)
      || isBorderedGraphicStyle(item.style)
      || isArcStyle(item.style);
  }
  return false;
}

/** Proyecta la caja sobre el ángulo en grados y reparte las paradas de color de borde a borde. */
export function linearGradientProps(width: number, height: number, angle: number, stops: (string | number)[]) {
  const radians = angle * Math.PI / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  // Los dos lados aportan al recorrido. Así el cambio de color alcanza las esquinas al girarlo.
  const reach = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  return {
    fillLinearGradientStartPoint: { x: width / 2 - dx * reach, y: height / 2 - dy * reach },
    fillLinearGradientEndPoint: { x: width / 2 + dx * reach, y: height / 2 + dy * reach },
    fillLinearGradientColorStops: stops,
  };
}

/**
 * Devuelve las propiedades de relleno Konva (sólido o degradado lineal en `width × height`)
 * para cualquier distintivo o forma vectorial que admita `design.gradientFill`.
 */
export function shapeFillProps(
  item: LayerData,
  width: number,
  height: number,
) {
  if (!item.design?.gradientFill || !acceptsBadgeGradient(item)) return { fill: item.color };
  return linearGradientProps(width, height, gradientAngleOf(item), [
    0, item.color, 1, item.design.endColor ?? defaultGradientEnd,
  ]);
}

/** Devuelve el relleno que se pinta dentro de la cápsula o placa, conservando sus colores al apagarlo. */
export function badgeFillProps(item: LayerData) {
  return shapeFillProps(item, item.width, item.height);
}

/** Combina los ajustes y apaga el degradado o el borde al cambiar a una forma que no los admite. */
export function patchBadgeDesign(item: LayerData, patch: Partial<LayerData>) {
  let design = patch.design && { ...item.design, ...patch.design };
  const target = { ...item, ...patch };
  // Una solicitud explícita se valida contra la forma elegida. Solo se apaga el efecto que ya estaba puesto.
  if (item.design?.gradientFill && patch.design?.gradientFill === undefined && !acceptsBadgeGradient(target) && !acceptsTextGradient(target)) {
    design = { ...item.design, ...design, gradientFill: false };
  }
  if (((item.design?.badgeBorderWidth ?? 0) > 0 || item.design?.badgeBorderEndColor !== undefined) && patch.design?.badgeBorderWidth === undefined && patch.design?.badgeBorderEndColor === undefined && !acceptsBadgeBorder(target)) {
    const { badgeBorderDash: _dash, badgeBorderEndColor: _end, ...rest } = { ...item.design, ...design };
    design = { ...rest, badgeBorderWidth: 0 };
  }
  if (
    (item.design?.bubbleTailSide !== undefined || item.design?.bubbleTailOffset !== undefined)
    && patch.design?.bubbleTailSide === undefined
    && patch.design?.bubbleTailOffset === undefined
    && !acceptsBubbleTail(target)
  ) {
    const { bubbleTailSide: _side, bubbleTailOffset: _offset, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al pasar de una forma volteable a otra que no admite espejo (como un globo o rectángulo), limpia flip y flipY.
  if (
    (item.design?.flip !== undefined || item.design?.flipY !== undefined)
    && patch.design?.flip === undefined
    && patch.design?.flipY === undefined
    && !acceptsLayerFlip(target)
  ) {
    const { flip: _flip, flipY: _flipY, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar un rectángulo plain con relleno a una forma que no usa padding, limpia el campo para mantener el documento válido.
  if (
    item.design?.padding !== undefined
    && patch.design?.padding === undefined
    && !acceptsContainerPadding(target)
  ) {
    const { padding: _padding, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar una línea divisoria a otra forma que no usa lineDash, limpia el patrón para mantener el documento válido.
  if (
    item.design?.lineDash !== undefined
    && patch.design?.lineDash === undefined
    && !acceptsLineDash(target)
  ) {
    const { lineDash: _lineDash, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar una forma con desenfoque a un estilo que no lo admite (como un conector), limpia blur.
  if (
    item.design?.blur !== undefined
    && patch.design?.blur === undefined
    && !acceptsShapeBlur(target)
  ) {
    const { blur: _blur, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar una capa con vidrio esmerilado a un estilo incompatible, limpia backdropBlur.
  if (
    item.design?.backdropBlur !== undefined
    && patch.design?.backdropBlur === undefined
    && !acceptsBackdropBlur(target)
  ) {
    const { backdropBlur: _backdropBlur, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar una gráfica paramétrica a otra forma que no usa datos de serie, limpia los campos chart*.
  const hasChartField = firstChartDesignField(item.design) !== null;
  const patchHasChartField = firstChartDesignField(patch.design) !== null;
  if (hasChartField && !patchHasChartField && (target.kind !== "graphic" || Boolean(target.assetId) || !isChartStyle(target.style))) {
    design = stripChartDesignFields({ ...item.design, ...design });
  }
  // Al pasar una capa de texto/distintivo/logo tipográfico a una variante sin texto, limpia desplazamientos y extrusión 3D.
  if (
    (item.design?.textShadowOffsetX !== undefined || item.design?.textShadowOffsetY !== undefined || item.design?.textExtrude !== undefined)
    && patch.design?.textShadowOffsetX === undefined
    && patch.design?.textShadowOffsetY === undefined
    && patch.design?.textExtrude === undefined
    && !acceptsTextShadowOffsets(target)
  ) {
    const { textShadowOffsetX: _tx, textShadowOffsetY: _ty, textExtrude: _te, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar una foto con fondo de papel a plain, photoPolaroid o photoFilm, limpia trackColor para mantener válido el documento.
  if (
    item.kind === "photo"
    && item.design?.trackColor !== undefined
    && patch.design?.trackColor === undefined
    && !acceptsPhotoFramePaper(target)
  ) {
    const { trackColor: _paper, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar un código QR a otro estilo gráfico, limpia sus opciones de puntos y logo central.
  if (
    (item.design?.qrDotStyle !== undefined || item.design?.qrLogoAssetId !== undefined
      || item.design?.qrLogoSize !== undefined || item.design?.qrLogoShape !== undefined || item.design?.qrLogoFit !== undefined)
    && patch.design?.qrDotStyle === undefined && patch.design?.qrLogoAssetId === undefined
    && patch.design?.qrLogoSize === undefined && patch.design?.qrLogoShape === undefined && patch.design?.qrLogoFit === undefined
    && (target.kind !== "graphic" || Boolean(target.assetId) || !isQrCodeStyle(target.style))
  ) {
    const { qrDotStyle: _qd, qrLogoAssetId: _qa, qrLogoSize: _qs, qrLogoShape: _qh, qrLogoFit: _qf, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al cambiar de textRing a otro estilo de texto o capa, limpia sus campos exclusivos para mantener válido el documento.
  if (
    (item.design?.textRingUprightBottom !== undefined
      || item.design?.textRingShape !== undefined
      || item.design?.textRingRepeat !== undefined)
    && patch.design?.textRingUprightBottom === undefined
    && patch.design?.textRingShape === undefined
    && patch.design?.textRingRepeat === undefined
    && !isTextRing(target)
  ) {
    const { textRingUprightBottom: _r1, textRingShape: _r2, textRingRepeat: _r3, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Limpia tapePattern al salir de washiTape y filmLabel al salir de photoFilm para conservar documentos válidos.
  if (item.design?.tapePattern !== undefined && patch.design?.tapePattern === undefined && target.style !== "washiTape") {
    const { tapePattern: _tp, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  if (item.design?.filmLabel !== undefined && patch.design?.filmLabel === undefined && target.style !== "photoFilm") {
    const { filmLabel: _fl, ...rest } = { ...(design ?? item.design) };
    design = rest;
  }
  // Limpia photoWindowColor al salir de photoPolaroid o photoFilm para conservar documentos válidos.
  if (item.design?.photoWindowColor !== undefined && patch.design?.photoWindowColor === undefined && !acceptsPhotoWindowColor(target)) {
    const { photoWindowColor: _pw, ...rest } = { ...(design ?? item.design) };
    design = rest;
  }
  if (item.design?.chartFootnote !== undefined && patch.design?.chartFootnote === undefined && !acceptsChartFootnote(target)) {
    const { chartFootnote: _cf, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  if ((item.design?.chartXTitle !== undefined || item.design?.chartYTitle !== undefined) && !acceptsChartAxisTitles(target)) {
    const merged = { ...item.design, ...design };
    if (patch.design?.chartXTitle === undefined) delete merged.chartXTitle;
    if (patch.design?.chartYTitle === undefined) delete merged.chartYTitle;
    design = merged;
  }
  // Al cambiar entre tipos de gráfica paramétrica, limpia campos exclusivos del tipo anterior.
  if (target.kind === "graphic" && !target.assetId && isChartStyle(target.style)) {
    const base = { ...item.design, ...design };
    let changed = false;
    if (base.chartOrientation !== undefined && patch.design?.chartOrientation === undefined && target.style !== "barChart") {
      delete base.chartOrientation;
      changed = true;
    }
    if (base.patternFill !== undefined && patch.design?.patternFill === undefined && target.style !== "barChart") {
      delete base.patternFill;
      changed = true;
    }
    if (base.chartShowPeaks !== undefined && patch.design?.chartShowPeaks === undefined && target.style !== "sparkline") {
      delete base.chartShowPeaks;
      changed = true;
    }
    if (base.chartCenterText !== undefined || base.chartCenterSubtext !== undefined) {
      if (target.style !== "donutChart" && target.style !== "progressRing") {
        if (patch.design?.chartCenterText === undefined) {
          delete base.chartCenterText;
          changed = true;
        }
        if (patch.design?.chartCenterSubtext === undefined) {
          delete base.chartCenterSubtext;
          changed = true;
        }
      }
    }
    if (base.chartLegendColor !== undefined && patch.design?.chartLegendColor === undefined
      && target.style !== "donutChart" && target.style !== "stackedBar" && target.style !== "pictogramChart"
      && target.style !== "groupedBar" && target.style !== "multiLine" && target.style !== "waffleChart" && target.style !== "dumbbellChart") {
      delete base.chartLegendColor;
      changed = true;
    }
    if (base.chartShowLegend !== undefined && patch.design?.chartShowLegend === undefined
      && target.style !== "donutChart" && target.style !== "stackedBar"
      && target.style !== "groupedBar" && target.style !== "multiLine" && target.style !== "waffleChart" && target.style !== "dumbbellChart") {
      delete base.chartShowLegend;
      changed = true;
    }
    if (base.stackedRows !== undefined && patch.design?.stackedRows === undefined
      && target.style !== "stackedBar") {
      delete base.stackedRows;
      changed = true;
    }
    if (base.chartValueMode !== undefined && patch.design?.chartValueMode === undefined
      && target.style !== "stackedBar") {
      delete base.chartValueMode;
      changed = true;
    }
    if (base.chartMax !== undefined && patch.design?.chartMax === undefined
      && target.style !== "barChart") {
      delete base.chartMax;
      changed = true;
    }
    if (base.chartTickStep !== undefined && patch.design?.chartTickStep === undefined
      && target.style !== "barChart" && target.style !== "groupedBar" && target.style !== "multiLine" && target.style !== "dumbbellChart") {
      delete base.chartTickStep;
      changed = true;
    }
    if (base.chartCompact !== undefined && patch.design?.chartCompact === undefined
      && target.style !== "barChart" && target.style !== "sparkline" && target.style !== "funnelChart"
      && target.style !== "stackedBar" && target.style !== "groupedBar" && target.style !== "multiLine" && target.style !== "dumbbellChart") {
      delete base.chartCompact;
      changed = true;
    }
    if (base.chartSeries !== undefined && patch.design?.chartSeries === undefined
      && target.style !== "groupedBar" && target.style !== "multiLine" && target.style !== "dumbbellChart") {
      delete base.chartSeries;
      changed = true;
    }
    if (base.chartScale !== undefined && patch.design?.chartScale === undefined
      && target.style !== "barChart" && target.style !== "sparkline"
      && target.style !== "groupedBar" && target.style !== "multiLine"
      && target.style !== "funnelChart") {
      delete base.chartScale;
      changed = true;
    }
    if (base.chartCallouts !== undefined && patch.design?.chartCallouts === undefined
      && target.style !== "barChart" && target.style !== "sparkline" && target.style !== "multiLine") {
      delete base.chartCallouts;
      changed = true;
    }
    if (changed) design = base;
  }
  // Al cambiar de plain a otro estilo o adjuntar imagen, limpia accentBar* para mantener válido el documento.
  if (
    (item.design?.accentBarSide !== undefined
      || item.design?.accentBarWidth !== undefined
      || item.design?.accentBarColor !== undefined
      || item.design?.accentBarEndColor !== undefined)
    && patch.design?.accentBarSide === undefined
    && patch.design?.accentBarWidth === undefined
    && patch.design?.accentBarColor === undefined
    && patch.design?.accentBarEndColor === undefined
    && !acceptsCardAccentBar(target)
  ) {
    const { accentBarSide: _s, accentBarWidth: _w, accentBarColor: _c, accentBarEndColor: _e, ...rest } = design ?? item.design;
    design = rest;
  }
  // Al cambiar de plain/table/photoRounded a un estilo que no admite radio fijo en píxeles, limpia cornerRadius.
  if (item.design?.cornerRadius !== undefined && patch.design?.cornerRadius === undefined && !acceptsCornerRadius(target)) {
    const { cornerRadius: _corner, ...rest } = design ?? item.design;
    design = rest;
  }
  // Al cambiar una tabla nativa a otra forma, limpia tableData para mantener válido el documento.
  if (item.design?.tableData !== undefined && patch.design?.tableData === undefined && (target.kind !== "graphic" || Boolean(target.assetId) || !isTableStyle(target.style))) {
    const { tableData: _table, ...rest } = design ?? item.design;
    design = rest;
  }
  return design;
}
