import type { LayerData, TemplateDocument } from "./model";
import { hasBrandArtwork } from "./designs";
import { publicUrl } from "./publicUrl";
import { canvasFontSpec, hasItalicFace } from "./typography";

// Cada nombre del JSON indica qué familia registra el lienzo y con qué prefijo busca sus archivos WOFF2.
// Las primeras cuatro conservan sus medidas. Las nuevas usan nombres propios de Qroma para evitar fuentes del sistema.
const canvasFamilies = {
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
} satisfies Record<LayerData["font"], { family: string; filePrefix: string }>;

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

/** Describe la variante con que se dibuja la capa, con el tamaño en píxeles del anuncio. */
function faceOf(layer: LayerData): string {
  if (layer.style === "wordmark") {
    return canvasFontSpec(wordmarkFont(), true, Math.max(1, layer.height * 0.69));
  }
  return canvasFontSpec(canvasFont(layer.font), layer.bold, layer.fontSize, layer.italic);
}

let loading: Promise<void> | null = null;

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

/** Registra cada variante desde los archivos del proyecto antes de que Qroma dibuje o mida texto. */
async function register() {
  await Promise.all(
    (Object.keys(canvasFamilies) as LayerData["font"][]).flatMap((font) => {
      // Las familias sin archivos de cursiva solo registran sus dos variantes rectas.
      const styles = hasItalicFace(font) ? ["normal", "italic"] : ["normal"];
      return styles.flatMap((style) => ["400", "700"].map((weight) => registerFace(font, weight, style)));
    }),
  );
}

/** Carga el archivo correspondiente al peso y al estilo. Un error evita que el navegador cambie la tipografía. */
async function registerFace(font: LayerData["font"], weight: string, style: string) {
  const { family, filePrefix } = canvasFamilies[font];
  // publicUrl conserva la ruta cuando Qroma se publica bajo /diseno/.
  const suffix = style === "italic" ? "-italic" : "";
  const url = publicUrl(`/assets/fonts/${filePrefix}-${weight}${suffix}.woff2`);
  const face = new FontFace(family, `url(${url})`, { weight, style });
  try {
    await face.load();
  } catch {
    throw Error(`No se pudo cargar ${family} (${weight}, ${style}). El texto no se dibuja con una fuente del sistema, para no cambiar los renglones.`);
  }
  document.fonts.add(face);
}

/**
 * Espera a que el navegador tenga lista la fuente de cada texto visible.
 * Si falta alguna, lanza un error y quien exporta no genera el PNG.
 */
export async function ensureDocumentFonts(doc: TemplateDocument) {
  await loadCanvasFonts();
  await Promise.all(
    doc.layers.filter(drawsText).map(async (layer) => {
      const loaded = await document.fonts.load(faceOf(layer), layer.text);
      if (!loaded.length) {
        throw Error(
          `La fuente ${canvasFont(layer.font)} no está lista. No se exporta el PNG para no cambiar los renglones.`,
        );
      }
    }),
  );
}
