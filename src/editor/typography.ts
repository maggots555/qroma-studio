import { symbolFallbackFamilies } from "./glyphSupport";
import type { LayerData } from "./model";

// Familias del documento que Qroma sirve con cursiva auténtica en pesos 400 y 700.
export const italicFontNames = ["Arial", "Inter Variable", "Barlow Condensed"] as const satisfies readonly LayerData["font"][];
// El inspector y ambos validadores limitan la cursiva a estas capas de texto nativo.
export const italicLayerKinds = ["text", "badge"] as const satisfies readonly LayerData["kind"][];

/** Indica si la familia guardada tiene archivos propios para cursiva regular y negrita. */
export function hasItalicFace(font: LayerData["font"]) {
  return italicFontNames.some((available) => available === font);
}

/** Indica si la capa se dibuja como texto y puede usar la cursiva de su familia. */
export function acceptsItalic(item: Pick<LayerData, "kind" | "assetId" | "font">) {
  return !item.assetId && italicLayerKinds.some((kind) => kind === item.kind) && hasItalicFace(item.font);
}

/** Devuelve el cambio de familia. Si falta cursiva, retira ese ajuste y conserva el resto de estilos. */
export function changeLayerFont(item: LayerData, font: LayerData["font"]): Partial<LayerData> {
  if (hasItalicFace(font)) return { font };
  const patch: Partial<LayerData> = { font };
  if (item.italic) patch.italic = false;
  if (item.wordStyles?.words.some(({ italic }) => italic !== undefined)) {
    // Una entrada que solo guardaba cursiva deja de aportar un estilo propio; las que conservan otro ajuste se mantienen.
    const words = item.wordStyles.words
      .map(({ italic: _italic, ...word }) => word)
      .filter(({ ink, bold, fontSize, highlight, shadowColor, underline, strike }) =>
        ink !== undefined || bold !== undefined || fontSize !== undefined || highlight !== undefined
        || shadowColor !== undefined || underline !== undefined || strike !== undefined,
      );
    patch.wordStyles = words.length ? { ...item.wordStyles, words } : undefined;
  }
  return patch;
}

/** Combina los dos controles independientes en el formato que Konva usa para medir y dibujar. */
export function konvaFontStyle(bold: boolean, italic = false) {
  if (italic) return bold ? "italic bold" : "italic";
  return bold ? "bold" : "normal";
}

/**
 * Construye la pila de familias CSS/Canvas con respaldo controlado a `Qroma Symbols` y `Qroma Symbols 2`,
 * evitando que flechas o símbolos editoriales caigan en silencio a una fuente del sistema operativo.
 */
export function fontFamilyStack(family: string) {
  return [`"${family}"`, ...symbolFallbackFamilies.map((fallback) => `"${fallback}"`)].join(", ");
}

/** Describe la variante exacta para cargarla y medirla con la API de fuentes de Chromium. */
export function canvasFontSpec(family: string, bold: boolean, size: number, italic = false) {
  return `${italic ? "italic " : ""}${bold ? 700 : 400} ${Math.max(0.000001, size)}px ${fontFamilyStack(family)}`;
}
