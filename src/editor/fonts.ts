import type { LayerData, TemplateDocument } from "./model";
import { hasBrandArtwork } from "./designs";
import { publicUrl } from "./publicUrl";
import { isTableStyle, tableFontNames } from "./tableGeometry";
import { canvasFontSpec, hasItalicFace } from "./typography";

type CanvasFamily = {
  family: string;
  filePrefix: string;
  /** Cuando la fuente display trae un solo archivo WOFF2 (peso 400), se reutiliza también al pedir negrita. */
  singleWeight?: "400";
};

// Cada nombre del JSON indica qué familia registra el lienzo y con qué prefijo busca sus archivos WOFF2.
// Las primeras cuatro conservan sus medidas. Las nuevas usan nombres propios de Qroma para evitar fuentes del sistema.
const canvasFamilies: Record<LayerData["font"], CanvasFamily> = {
  Arial: { family: "Arimo", filePrefix: "arimo" },
  "Inter Variable": { family: "Inter", filePrefix: "inter" },
  Georgia: { family: "Gelasio", filePrefix: "gelasio" },
  "Courier New": { family: "Cousine", filePrefix: "cousine" },
  "Barlow Condensed": { family: "Qroma Barlow Condensed", filePrefix: "barlow-condensed" },
  Montserrat: { family: "Qroma Montserrat", filePrefix: "montserrat" },
  Lora: { family: "Qroma Lora", filePrefix: "lora" },
  Oxanium: { family: "Qroma Oxanium", filePrefix: "oxanium" },
  "Atkinson Hyperlegible Next": {
    family: "Qroma Atkinson Hyperlegible Next",
    filePrefix: "atkinson-hyperlegible-next",
  },
  "Bricolage Grotesque": { family: "Qroma Bricolage Grotesque", filePrefix: "bricolage-grotesque" },
  Fraunces: { family: "Qroma Fraunces", filePrefix: "fraunces" },
  "IBM Plex Mono": { family: "Qroma IBM Plex Mono", filePrefix: "ibm-plex-mono" },
  Anton: { family: "Qroma Anton", filePrefix: "anton", singleWeight: "400" },
  Bangers: { family: "Qroma Bangers", filePrefix: "bangers", singleWeight: "400" },
  Caveat: { family: "Qroma Caveat", filePrefix: "caveat" },
};

/** Traduce el nombre guardado en el anuncio a la familia instalada por Qroma. */
export function canvasFont(stored: LayerData["font"]): string {
  return canvasFamilies[stored].family;
}

/** El trazo de señal original usa la sustituta de Arial para conservar sus medidas. */
export function wordmarkFont(): string {
  return canvasFont("Arial");
}

/** Identifica las capas visibles con texto que necesitan una fuente antes de exportar. */
function drawsText(layer: LayerData): boolean {
  return (
    layer.visible &&
    layer.text.length > 0 &&
    (hasBrandArtwork(layer) ||
      layer.kind === "text" ||
      layer.kind === "badge")
  );
}

/**
 * Devuelve todas las capas del documento cuya tipografía debe estar cargada antes de dibujar o exportar.
 * Además de los textos visibles, incluye capas `text` ocultas cuando actúan como máscara tipográfica (`clipTo`)
 * de alguna capa visible, para evitar que el lienzo caiga a una fuente de respaldo del sistema.
 */
export function documentTextLayersForFonts(doc: Pick<TemplateDocument, "layers">): LayerData[] {
  const activeMaskIds = new Set<string>();
  for (const layer of doc.layers) {
    if (layer.visible && layer.clipTo) activeMaskIds.add(layer.clipTo);
  }
  return doc.layers.filter((layer) =>
    drawsText(layer)
    || (layer.kind === "text" && !layer.assetId && layer.text.length > 0 && activeMaskIds.has(layer.id)),
  );
}

/** Describe la variante con que se dibuja la capa, con el tamaño en píxeles del anuncio. */
function faceOf(layer: LayerData): string {
  if (layer.style === "wordmark") {
    return canvasFontSpec(wordmarkFont(), true, Math.max(1, layer.height * 0.69));
  }
  return canvasFontSpec(canvasFont(layer.font), layer.bold, layer.fontSize, layer.italic);
}

// Limita las descargas paralelas al tope habitual de HTTP/1.1 para evitar saturar dev/preview o el Service Worker.
const maxParallelFaces = 6;
// Pausas en milisegundos antes de reintentar una fuente que falló por un corte breve de red.
const retryDelaysMs = [150, 350] as const;

let loading: Promise<void> | null = null;
// Recuerda cada variante ya registrada en document.fonts para no volver a descargarla en reintentos.
const loadedFaces = new Set<string>();
const pendingFaces = new Map<string, Promise<void>>();

/** Espera un breve intervalo antes de reintentar la carga de una fuente que falló transitoriamente. */
function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Devuelve la lista de variantes (peso y estilo) disponibles para una familia del catálogo. */
function facesForFont(font: LayerData["font"]) {
  const styles = hasItalicFace(font) ? (["normal", "italic"] as const) : (["normal"] as const);
  return styles.flatMap((style) => (["400", "700"] as const).map((weight) => ({ font, weight, style })));
}

/**
 * Ejecuta una lista de cargas respetando un máximo de peticiones simultáneas.
 * Evita disparar 30 descargas WOFF2 de golpe sobre la misma conexión local.
 */
async function loadInBatches(tasks: readonly (() => Promise<void>)[]) {
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const next = tasks[cursor++];
      await next();
    }
  }
  const workers = Array.from({ length: Math.min(maxParallelFaces, tasks.length) }, () => worker());
  await Promise.all(workers);
}

/** Comparte la carga del catálogo entre el editor y la exportación. Si falla, permite reintentar. */
export function loadCanvasFonts(): Promise<void> {
  if (!loading) {
    loading = register().catch((error: unknown) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

// Caras de respaldo tipográfico para flechas, símbolos editoriales y operadores matemáticos (−, ≈, ≠, ≤, ≥, ∞, √).
const symbolFallbackFaces = [
  { family: "Qroma Symbols", weight: "400", style: "normal", file: "qroma-symbols-400.woff2" },
  { family: "Qroma Symbols", weight: "700", style: "normal", file: "qroma-symbols-700.woff2" },
  { family: "Qroma Symbols 2", weight: "400", style: "normal", file: "qroma-symbols-2-400.woff2" },
  { family: "Qroma Symbols 2", weight: "700", style: "normal", file: "qroma-symbols-2-400.woff2" },
  { family: "Qroma Math", weight: "400", style: "normal", file: "qroma-math-400.woff2" },
  { family: "Qroma Math", weight: "700", style: "normal", file: "qroma-math-700.woff2" },
] as const;

/** Registra una cara WOFF2 arbitraria en `document.fonts` con caché y reintentos breves. */
function registerFontFile(family: string, weight: string, style: string, file: string): Promise<void> {
  const key = `${family}|${weight}|${style}`;
  if (loadedFaces.has(key)) return Promise.resolve();
  const existing = pendingFaces.get(key);
  if (existing) return existing;

  const task = (async () => {
    // publicUrl conserva la ruta cuando Qroma se publica bajo /diseno/.
    const url = publicUrl(`/assets/fonts/${file}`);
    let lastError: unknown;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      if (attempt > 0) await pause(retryDelaysMs[attempt - 1]);
      const face = new FontFace(family, `url(${url})`, { weight, style });
      try {
        await face.load();
        document.fonts.add(face);
        loadedFaces.add(key);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    void lastError;
    throw Error(`No se pudo cargar ${family} (${weight}, ${style}). El texto no se dibuja con una fuente del sistema, para no cambiar los renglones.`);
  })().finally(() => {
    pendingFaces.delete(key);
  });

  pendingFaces.set(key, task);
  return task;
}

/** Registra las fuentes WOFF2 de respaldo de símbolos (`Qroma Symbols` y `Qroma Symbols 2`). */
async function registerSymbolFallbacks() {
  await loadInBatches(
    symbolFallbackFaces.map(({ family, weight, style, file }) => () => registerFontFile(family, weight, style, file)),
  );
}

/** Registra cada variante desde los archivos del proyecto antes de que Qroma dibuje o mida texto. */
async function register() {
  const entries = (Object.keys(canvasFamilies) as LayerData["font"][]).flatMap(facesForFont);
  await loadInBatches([
    ...symbolFallbackFaces.map(({ family, weight, style, file }) => () => registerFontFile(family, weight, style, file)),
    ...entries.map(({ font, weight, style }) => () => registerFace(font, weight, style)),
  ]);
}

/**
 * Carga una variante WOFF2 con reintentos breves y la registra en `document.fonts`.
 * Si ya está cargada o en curso, reutiliza el resultado. Un error definitivo evita sustituir por una fuente del sistema.
 */
function registerFace(font: LayerData["font"], weight: string, style: string): Promise<void> {
  const { family, filePrefix, singleWeight } = canvasFamilies[font];
  const suffix = style === "italic" ? "-italic" : "";
  const fileWeight = singleWeight ?? weight;
  return registerFontFile(family, weight, style, `${filePrefix}-${fileWeight}${suffix}.woff2`);
}

/**
 * Espera a que el navegador tenga lista la fuente de cada texto visible, máscara tipográfica activa
 * o tabla nativa `table` (incluida cada fuente declarada en `tableData.columnFonts`).
 * Carga únicamente las familias usadas por esas capas (más Arial si hay wordmark) para que una familia
 * ajena no bloquee el diseño. Si falta alguna fuente usada, lanza error y no se genera el PNG.
 */
export async function ensureDocumentFonts(doc: TemplateDocument) {
  const textLayers = documentTextLayersForFonts(doc);
  const tableLayers = doc.layers.filter((layer) => layer.visible && layer.kind === "graphic" && !layer.assetId && isTableStyle(layer.style));
  if (!textLayers.length && !tableLayers.length) return;
  const requiredFonts = new Set<LayerData["font"]>();
  for (const layer of textLayers) {
    requiredFonts.add(layer.style === "wordmark" ? "Arial" : layer.font);
  }
  const tableFontRequests: { font: LayerData["font"]; bold: boolean; size: number; sample: string }[] = [];
  for (const layer of tableLayers) {
    for (const fontName of tableFontNames(layer, Object.keys(canvasFamilies))) {
      requiredFonts.add(fontName);
      tableFontRequests.push({ font: fontName, bold: false, size: layer.design?.chartFontSize ?? 18, sample: "Aa0" });
      tableFontRequests.push({ font: fontName, bold: true, size: layer.design?.chartFontSize ?? 18, sample: "Aa0" });
    }
  }
  const entries = [...requiredFonts].flatMap(facesForFont);
  await registerSymbolFallbacks();
  await loadInBatches(entries.map(({ font, weight, style }) => () => registerFace(font, weight, style)));
  await Promise.all([
    ...textLayers.map(async (layer) => {
      const loaded = await document.fonts.load(faceOf(layer), layer.text);
      if (!loaded.length) {
        throw Error(
          `La fuente ${canvasFont(layer.font)} no está lista. No se exporta el PNG para no cambiar los renglones.`,
        );
      }
    }),
    ...tableFontRequests.map(async (req) => {
      const loaded = await document.fonts.load(canvasFontSpec(canvasFont(req.font), req.bold, req.size), req.sample);
      if (!loaded.length) {
        throw Error(
          `La fuente ${canvasFont(req.font)} no está lista. No se exporta el PNG para no cambiar la tabla.`,
        );
      }
    }),
  ]);
}
