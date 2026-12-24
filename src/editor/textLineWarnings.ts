import { detachedUnitWarnings, type DetachedUnitWarning } from "./detachedUnitWarning";
import { highlightSplitWarnings, type HighlightSplitWarning } from "./highlightSplitWarning";
import {
  lineGlyphCollisionWarnings,
  type LineGlyphCollisionWarning,
  type LineGlyphTypography,
} from "./lineGlyphCollisionWarning";
import { orphanWordWarnings, type OrphanWordWarning } from "./orphanWordWarning";
import { unbalancedLinesWarnings, type UnbalancedLinesWarning } from "./textBalance";
import { wordBreakWarnings, type WordBreakWarning } from "./wordBreakWarning";

/** Unión de avisos tipográficos que analizan renglones y saltos de palabra ya medidos. */
export type TextLineWarning =
  | WordBreakWarning
  | HighlightSplitWarning
  | OrphanWordWarning
  | DetachedUnitWarning
  | UnbalancedLinesWarning
  | LineGlyphCollisionWarning;

type MeasuredTextForLineWarnings = {
  clipped: boolean;
  lines: readonly { text: string; width: number }[];
  words: readonly { index: number; text: string; line: number; highlight?: string }[];
};

/**
 * Ejecuta las revisiones tipográficas de renglón sobre una capa de texto o distintivo ya medida:
 * palabras partidas (`WORD_BROKEN`), pastillas partidas (`HIGHLIGHT_SPLIT`),
 * palabras huérfanas (`ORPHAN_WORD`), renglones desbalanceados (`UNBALANCED_LINES`),
 * unidades/símbolos separados (`DETACHED_UNIT`) y choque vertical de acentos (`LINE_GLYPH_COLLISION`).
 */
export function textLineWarnings(
  layer: string,
  index: number,
  originalText: string,
  measured: MeasuredTextForLineWarnings,
  balanced = false,
  typography?: LineGlyphTypography,
): TextLineWarning[] {
  const warnings: TextLineWarning[] = [
    ...wordBreakWarnings(layer, index, originalText, measured.lines),
    ...highlightSplitWarnings(layer, index, originalText, measured.words),
  ];
  if (!measured.clipped) {
    warnings.push(...orphanWordWarnings(layer, index, originalText, measured.lines));
    warnings.push(...unbalancedLinesWarnings(layer, index, originalText, measured.lines, balanced));
    warnings.push(...detachedUnitWarnings(layer, index, originalText, measured.lines));
    warnings.push(...lineGlyphCollisionWarnings(layer, index, measured.lines, typography));
  }
  return warnings;
}
