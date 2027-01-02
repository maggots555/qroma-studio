import { acceptsBadgeBorder } from "./badgeBorder";
import { acceptsCardAccentBar } from "./cardAccentBar";
import { hasChartTextAnnotations } from "./chartExtras";
import { isChartStyle } from "./chartGeometry";
import { isDimensionLineStyle } from "./dimensionLineGeometry";
import { isQrCodeStyle } from "./qrCodeGeometry";
import { isRatingStarsStyle } from "./ratingStarsGeometry";
import { isTableStyle, tableFontNames } from "./tableGeometry";
import { isTimelineStyle } from "./timelineGeometry";
import { matchesPalette } from "./colorHarmony";
import { defaultConnectorOutlineColor, isConnector } from "./connectors";
import {
  graphicStylePaint, hasBrandArtwork, hasBrandSymbol, isGradientStyle, defaultGradientEnd, defaultGradientMiddle,
} from "./designs";
import { acceptsBadgeGradient } from "./gradientFill";
import {
  paletteColorLimits, paletteFontLimits, type LayerData, type PaletteAgreement, type TemplateDocument,
} from "./model";
import { photoDuotoneProps } from "./photoDuotone";
import { photoFramePaperColor, photoWindowColor } from "./photoFramePaper";
import { photoOverlayProps, photoStickerProps } from "./photoStyle";
import { photoShadowDefaults } from "./photoShadow";
import { defaultTextOutlineColor } from "./textEffects";
import { hasTextGradient } from "./textGradient";
import { textHighlightProps } from "./textHighlight";
import { isTextHollow, textHollowStrokeColor } from "./textHollow";

export type PaletteWarning = {
  code: "PALETTE_COLOR" | "PALETTE_FONT";
  severity: "info";
  layer: string;
  index: number;
  value: string;
};

/**
 * Paleta de evaluación para una capa individual (por ejemplo, la unión de paletas de las láminas
 * que cruza una capa panorámica puente). No modifica `doc.palette` ni el tope de 8 colores / 2 fuentes.
 */
export type PaletteCheckAgreement = {
  colors: readonly string[];
  fonts: readonly string[];
};

/** Opciones de evaluación del acuerdo visual (sin alterar el contrato del documento v1). */
export type PaletteWarningOptions = {
  /** Overrides por nombre de capa; `null` omite la revisión cuando una lámina puenteada no tiene paleta. */
  layerPaletteOverrides?: ReadonlyMap<string, PaletteCheckAgreement | null>;
  /** Colores hex adicionales permitidos en esta lámina de una serie (`paletteExtend`) sin mutar `doc.palette`. */
  extendedColors?: readonly string[];
};

/**
 * Deja el acuerdo en el documento o lo quita.
 * null borra el campo para que un archivo viejo y uno sin acuerdo se vean igual.
 */
export function documentWithPalette(doc: TemplateDocument, palette: PaletteAgreement | null): TemplateDocument {
  const next = { ...doc };
  if (palette) next.palette = palette;
  else delete next.palette;
  return next;
}

/**
 * Aplica el acuerdo que llegó en la receta.
 * Si se omite, conserva el que ya tenía el lienzo. null lo quita.
 */
export function rememberPalette(doc: TemplateDocument, palette: PaletteAgreement | null | undefined) {
  if (palette === undefined) return;
  if (palette) doc.palette = palette;
  else delete doc.palette;
}

/** Compara colores sin distinguir mayúsculas. El documento acepta las dos formas. */
function sameColor(left: string, right: string) {
  return left.toLowerCase() === right.toLowerCase();
}

/**
 * Reúne los colores que la capa realmente pinta.
 * Una foto no cuenta: su imagen no es un color del acuerdo. La sombra negra implícita tampoco,
 * porque no se eligió; si la persona guardó un color de sombra o de contorno, sí entra.
 */
export function paintedColors(item: LayerData): string[] {
  if (!item.visible || item.opacity === 0) return [];
  if (item.kind === "logo" && item.assetId) return [];
  // El grano y la fibra de papel sutiles (opacidad <= 0.25) actúan como textura atmosférica, no como un color nuevo del acuerdo.
  if (item.kind === "graphic" && (item.style === "patGrain" || item.style === "patPaperFiber") && item.opacity <= 0.25) return [];
  const colors: string[] = [];
  const add = (value?: string) => {
    if (value && !colors.some((color) => sameColor(color, value))) colors.push(value.toLowerCase());
  };
  if (item.kind === "photo") {
    // Una foto por sí sola no entra al acuerdo; si activa fondo de papel, duotono, velo, borde, sticker o sombras con color, sí se vigilan.
    const paper = photoFramePaperColor(item);
    if (paper) add(paper);
    const windowBg = photoWindowColor(item);
    if (windowBg) add(windowBg);
    const duotone = photoDuotoneProps(item);
    if (duotone) {
      add(duotone.dark);
      add(duotone.light);
    }
    const overlay = photoOverlayProps(item);
    if (overlay) add(overlay.fill);
    const sticker = photoStickerProps(item);
    if (sticker) add(sticker.color);
    if ((item.design?.badgeBorderWidth ?? 0) > 0 && acceptsBadgeBorder(item)) {
      add(item.design?.badgeBorderColor ?? item.ink);
      add(item.design?.badgeBorderEndColor);
    }
    if (acceptsCardAccentBar(item) && item.design?.accentBarSide) {
      add(item.design?.accentBarColor ?? item.design?.badgeBorderColor ?? item.ink);
      add(item.design?.accentBarEndColor);
    }
    // La sombra negra neutra por defecto no representa un color creativo del acuerdo; una sombra tintada sí se vigila.
    if ((item.design?.photoShadowOpacity ?? 0) > 0) {
      const shadowColor = item.design?.photoShadowColor;
      if (shadowColor && !sameColor(shadowColor, photoShadowDefaults.color)) add(shadowColor);
    }
    if ((item.shapeShadow ?? 0) > 0) add(item.design?.shapeShadowColor);
    return colors;
  }
  if (item.kind === "background") {
    add(item.color);
    // El degradado pinta el segundo color aunque no se haya guardado. Espectro mezcla paradas fijas que no son una elección.
    if (isGradientStyle(item.style) && item.style !== "spectrum") {
      add(item.design?.endColor ?? defaultGradientEnd);
      if (item.style === "gradientTrio" || item.style === "backgroundAurora") {
        add(item.design?.middleColor ?? defaultGradientMiddle);
      }
    }
  } else if (item.kind === "text" || hasBrandArtwork(item)) {
    // Sin letras no hay tinta que vigilar. Una capa vacía no debe avisar.
    if (item.text.trim()) {
      add(item.ink);
      if (hasTextGradient(item)) add(item.design?.endColor ?? defaultGradientEnd);
    }
    // Un logo con símbolo dibuja su emblema con symbolColor (o hereda ink si no se cambió).
    if (hasBrandArtwork(item) && hasBrandSymbol(item.style)) {
      add(item.design?.symbolColor ?? item.ink);
    }
  } else if (item.kind === "badge") {
    add(item.color);
    if (item.text.trim()) add(item.ink);
    if (item.design?.gradientFill && acceptsBadgeGradient(item)) add(item.design.endColor ?? defaultGradientEnd);
    if ((item.design?.badgeBorderWidth ?? 0) > 0 && acceptsBadgeBorder(item)) {
      add(item.design?.badgeBorderColor ?? item.ink);
      add(item.design?.badgeBorderEndColor);
    }
    if (acceptsCardAccentBar(item) && item.design?.accentBarSide) {
      add(item.design?.accentBarColor ?? item.design?.badgeBorderColor ?? item.ink);
      add(item.design?.accentBarEndColor);
    }
  } else {
    // Las tramas y patrones tecnológicos pintan con tinta (`ink`); íconos, formas y diagonales pintan con relleno (`color`).
    add(graphicStylePaint(item.style) === "ink" ? item.ink : item.color);
    if (item.design?.gradientFill && acceptsBadgeGradient(item)) add(item.design.endColor ?? defaultGradientEnd);
    if ((item.style === "progressBar" || isRatingStarsStyle(item.style) || isChartStyle(item.style) || isQrCodeStyle(item.style)) && item.design?.trackColor) {
      add(item.design.trackColor);
    }
    if (item.style === "progressBar" && (item.design?.segments ?? 1) >= 2 && item.design?.activeSegmentColor) {
      add(item.design.activeSegmentColor);
    }
    if (isChartStyle(item.style) && item.design?.chartHighlightIndex !== undefined && !item.design?.chartColors?.length) {
      add(item.design.endColor ?? defaultGradientEnd);
    }
    if (isChartStyle(item.style) && item.design?.chartColors?.length) {
      for (const chartColor of item.design.chartColors) add(chartColor);
    }
    if ((item.style === "groupedBar" || item.style === "multiLine" || item.style === "dumbbellChart") && item.design?.chartSeries?.length) {
      for (const entry of item.design.chartSeries) {
        if (entry.color) add(entry.color);
      }
    }
    if (isChartStyle(item.style) && hasChartTextAnnotations(item) && item.design?.chartLabelColor) {
      add(item.design.chartLabelColor);
    }
    if ((item.style === "donutChart" || item.style === "stackedBar" || item.style === "pictogramChart" || item.style === "groupedBar" || item.style === "multiLine" || item.style === "waffleChart" || item.style === "dumbbellChart") && item.design?.chartLegendColor) {
      add(item.design.chartLegendColor);
    }
    if ((item.style === "barChart" || item.style === "sparkline" || item.style === "multiLine") && item.design?.chartCallouts?.length) {
      for (const callout of item.design.chartCallouts) {
        if (callout.color) add(callout.color);
      }
    }
    if (isTimelineStyle(item.style)) {
      if (item.design?.trackColor) add(item.design.trackColor);
      if (item.design?.chartLabelColor) add(item.design.chartLabelColor);
      for (const entry of item.design?.timelineItems ?? []) {
        if (entry.color) add(entry.color);
      }
    }
    if (isTableStyle(item.style)) {
      if (item.design?.endColor) add(item.design.endColor);
      if (item.design?.trackColor) add(item.design.trackColor);
      if (item.design?.chartLabelColor) add(item.design.chartLabelColor);
      if (item.design?.tableData?.headerInk) add(item.design.tableData.headerInk);
      for (const badge of item.design?.tableData?.badges ?? []) {
        add(badge.color);
        if (badge.ink) add(badge.ink);
      }
      for (const cellStyle of item.design?.tableData?.cellStyles ?? []) {
        if (cellStyle.color) add(cellStyle.color);
        if (cellStyle.ink) add(cellStyle.ink);
      }
    }
    if (isDimensionLineStyle(item.style) && item.text.trim()) {
      add(item.ink);
    }
    if (item.style === "ticket" && item.design?.symbolColor) {
      add(item.design.symbolColor);
    }
    if ((item.design?.badgeBorderWidth ?? 0) > 0 && acceptsBadgeBorder(item)) {
      add(item.design?.badgeBorderColor ?? item.ink);
      add(item.design?.badgeBorderEndColor);
    }
    if (acceptsCardAccentBar(item) && item.design?.accentBarSide) {
      add(item.design?.accentBarColor ?? item.design?.badgeBorderColor ?? item.ink);
      add(item.design?.accentBarEndColor);
    }
    if (isConnector(item) && (item.connector?.outlineWidth ?? 0) > 0) {
      add(item.connector?.outlineColor ?? defaultConnectorOutlineColor);
    }
    if (isConnector(item) && item.text.trim() && item.design?.trackColor) {
      add(item.design.trackColor);
    }
  }
  const drawsLetters = item.kind === "text" || item.kind === "badge" || hasBrandArtwork(item);
  if (drawsLetters && item.text.trim()) {
    if (isTextHollow(item)) {
      add(textHollowStrokeColor(item));
    } else if ((item.design?.textOutlineWidth ?? 0) > 0) {
      add(item.design?.textOutlineColor ?? defaultTextOutlineColor);
    }
  }
  const highlight = item.text.trim() ? textHighlightProps(item) : null;
  if (highlight) add(highlight.color);
  // El color, la pastilla y la sombra propia de una palabra se ven igual que la tinta de la capa y deben caber en el acuerdo.
  const hasTextShadow = (item.design?.textShadowOpacity ?? 0) > 0;
  for (const word of item.wordStyles?.words ?? []) {
    add(word.ink);
    add(word.highlight);
    add(word.underlineColor);
    if (hasTextShadow && word.shadowColor && word.shadowColor !== "none") add(word.shadowColor);
  }
  if (hasTextShadow) add(item.design?.textShadowColor);
  if ((item.shapeShadow ?? 0) > 0) add(item.design?.shapeShadowColor);
  return colors;
}

/** Devuelve la fuente solo si la capa dibuja letras (incluye etiquetas de líneas de cota `dimensionLine`). */
export function paintedFont(item: LayerData) {
  if (!item.visible || !item.text.trim()) return undefined;
  if (item.kind === "text" || item.kind === "badge" || hasBrandArtwork(item) || isDimensionLineStyle(item.style) || isConnector(item)) {
    return item.font;
  }
  return undefined;
}

/**
 * Arma un acuerdo con los colores del Kit de diseño, hasta ocho, y las fuentes que ya usa el diseño.
 * Devuelve null si el kit no tiene ningún color válido. Un solo color se completa con negro o blanco.
 */
export function paletteFromBrandColors(
  hexes: readonly string[],
  fonts: PaletteAgreement["fonts"] = ["Arial"],
): PaletteAgreement | null {
  const colors: string[] = [];
  for (const hex of hexes) {
    const normalized = hex.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(normalized) || colors.some((color) => sameColor(color, normalized))) continue;
    if (colors.length < paletteColorLimits.max) colors.push(normalized);
  }
  if (!colors.length) return null;
  if (colors.length < paletteColorLimits.min) {
    colors.push(colors.some((color) => sameColor(color, "#111111")) ? "#ffffff" : "#111111");
  }
  const chosen = fonts.filter((font, index) => fonts.indexOf(font) === index).slice(0, paletteFontLimits.max);
  return { colors, fonts: chosen.length ? chosen : ["Arial"] };
}

/**
 * Indica si una capa cubre por completo el rectángulo del lienzo de forma totalmente opaca,
 * sin transparencia, modo de mezcla, rotación, recorte, desenfoque ni esquinas recortadas.
 * Se usa para saber cuándo una capa de fondo inferior queda 100 % oculta visualmente.
 */
function isFullCanvasOpaqueCover(item: LayerData, docWidth: number, docHeight: number): boolean {
  if (!item.visible || item.opacity < 0.999) return false;
  if (item.blend) return false;
  if (Math.abs(item.rotation ?? 0) >= 0.01) return false;
  if (item.clipTo) return false;
  if ((item.design?.blur ?? 0) > 0 || (item.design?.backdropBlur ?? 0) > 0) return false;
  // Tolera hasta 0.5 px por redondeos al comparar contra las dimensiones completas del lienzo.
  const coversCanvas = item.x <= 0.5
    && item.y <= 0.5
    && item.x + item.width >= docWidth - 0.5
    && item.y + item.height >= docHeight - 0.5;
  if (!coversCanvas) return false;
  // Cualquier capa `background` pinta su rectángulo completo de forma opaca al 100 % cuando opacity === 1.
  if (item.kind === "background") return true;
  // Un rectángulo gráfico simple sin imagen, sin radio de esquina, sin chaflán ni trazo a mano también cubre al 100 %.
  if (item.kind === "graphic" && !item.assetId && item.style === "plain") {
    if ((item.design?.cornerRadius ?? 0) > 0) return false;
    if ((item.design?.frameCut ?? 0) > 0) return false;
    if (item.design?.handDrawn) return false;
    return true;
  }
  return false;
}

/**
 * Devuelve `true` cuando la capa en `index` es un fondo (`kind: "background"`) completamente
 * cubierto por otra capa opaca de pantalla completa colocada encima (`j > index`).
 * Evita falsos positivos de `PALETTE_COLOR` (y colores fantasmas en `suggestPalette`) en series
 * multi-tema donde una lámina añade `backgroundAurora` o un fondo sólido sobre la capa base `"Fondo"`.
 */
export function isBackgroundOccluded(doc: TemplateDocument, index: number): boolean {
  const target = doc.layers[index];
  if (!target || target.kind !== "background") return false;
  for (let upper = index + 1; upper < doc.layers.length; upper += 1) {
    if (isFullCanvasOpaqueCover(doc.layers[upper], doc.width, doc.height)) return true;
  }
  return false;
}

/**
 * Arma un acuerdo con lo que el lienzo ya pinta, sin pasarse de ocho colores ni de tres fuentes.
 * Ignora fondos inferiores cubiertos al 100 % por otra capa opaca de pantalla completa.
 * Si falta un segundo color, agrega negro o blanco para que el acuerdo se pueda guardar.
 */
export function suggestPalette(doc: TemplateDocument): PaletteAgreement {
  const colors: string[] = [];
  const fonts: PaletteAgreement["fonts"] = [];
  doc.layers.forEach((item, index) => {
    if (isBackgroundOccluded(doc, index)) return;
    for (const color of paintedColors(item)) {
      if (colors.length < paletteColorLimits.max && !colors.some((known) => sameColor(known, color))) colors.push(color);
    }
    const font = paintedFont(item);
    if (font && fonts.length < paletteFontLimits.max && !fonts.includes(font)) fonts.push(font);
  });
  if (colors.length < paletteColorLimits.min) {
    const spare = colors.some((color) => sameColor(color, "#111111")) ? "#ffffff" : "#111111";
    colors.push(spare);
  }
  if (!fonts.length) fonts.push("Arial");
  return { colors, fonts };
}

/**
 * Avisa qué capa se salió del acuerdo.
 * Acepta coincidencias exactas y tintes o sombras cercanos de la misma familia perceptual (OKLab).
 * Omite capas de fondo cubiertas al 100 % por otra capa opaca de pantalla completa (`isBackgroundOccluded`).
 * Sin acuerdo no hay aviso: los documentos anteriores siguen siendo válidos y no se regañan.
 * Cuando `options.layerPaletteOverrides` incluye el nombre de una capa puente panorámica, evalúa
 * esa capa contra la unión de paletas de las láminas que cruza (sin relajar el acuerdo de las demás).
 */
export function paletteWarnings(doc: TemplateDocument, options?: PaletteWarningOptions): PaletteWarning[] {
  const palette = doc.palette;
  if (!palette) return [];
  const overrides = options?.layerPaletteOverrides;
  const extendedColors = options?.extendedColors;
  const warnings: PaletteWarning[] = [];
  doc.layers.forEach((item, index) => {
    // Si una capa de fondo está totalmente tapada por otro fondo o rectángulo opaco, no pinta píxeles visibles.
    if (isBackgroundOccluded(doc, index)) return;
    const hasOverride = overrides?.has(item.name) ?? false;
    const effective = hasOverride ? overrides!.get(item.name) : palette;
    // Si una lámina puenteada no define paleta (`null`), esa capa de transición no se marca como fuera de acuerdo.
    if (!effective) return;
    const allowedColors = extendedColors?.length && !hasOverride
      ? [...effective.colors, ...extendedColors]
      : [...effective.colors];
    for (const color of paintedColors(item)) {
      if (!matchesPalette(color, allowedColors)) {
        warnings.push({ code: "PALETTE_COLOR", severity: "info", layer: item.name, index, value: color });
      }
    }
    const font = paintedFont(item);
    if (font && !effective.fonts.includes(font)) {
      warnings.push({ code: "PALETTE_FONT", severity: "info", layer: item.name, index, value: font });
    }
    if (item.visible && item.kind === "graphic" && !item.assetId && isTableStyle(item.style)) {
      for (const tableFont of tableFontNames(item)) {
        if (!effective.fonts.includes(tableFont)) {
          warnings.push({ code: "PALETTE_FONT", severity: "info", layer: item.name, index, value: tableFont });
        }
      }
    }
  });
  return warnings;
}
